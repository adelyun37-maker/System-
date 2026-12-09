import React, { useMemo } from 'react';
import { Calendar, CheckCircle2, ClipboardCheck, FileText, Printer, Users } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { useHrms } from '../store/hrmsStore';
import { RequestStatus, RollCallPeriod } from '../types/hrms';
import {
  filterAttendanceForActor,
  filterEmployeesForActor,
  filterLeaveRequestsForActor,
  filterRollCallRecordsForActor,
  isRegularEmployeeRole,
} from '../utils/rbac';
import {
  calculateRollCallMetrics,
  getPeriodSchedule,
  getRollCallStatusLabel,
  resolveRollCallPersonnel,
} from '../utils/rollCallEngine';

export function triggerPrintPdf(suggestedTitle: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const prevTitle = document.title;
  document.title = suggestedTitle;
  const restore = () => {
    document.title = prevTitle;
    window.removeEventListener('afterprint', restore);
  };
  window.addEventListener('afterprint', restore);
  window.print();
  window.setTimeout(() => {
    if (document.title === suggestedTitle) {
      document.title = prevTitle;
    }
  }, 1500);
}

export function getMonthDateBounds(monthIso: string): { from: string; to: string } {
  const [yStr, mStr] = monthIso.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  if (!year || !month || month < 1 || month > 12) {
    const today = new Date().toISOString().slice(0, 10);
    return { from: `${today.slice(0, 7)}-01`, to: today };
  }
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const paddedMonth = String(month).padStart(2, '0');
  return {
    from: `${year}-${paddedMonth}-01`,
    to: `${year}-${paddedMonth}-${String(lastDay).padStart(2, '0')}`,
  };
}

export interface MonthlyAttendanceLeavePdfReportProps {
  dateFrom: string;
  dateTo: string;
  employeeId: string;
  departmentId?: string;
  siteId?: string;
  periodFilter?: 'all' | RollCallPeriod;
  attendanceStatusFilter?: 'all' | 'accepted' | 'rejected';
  leaveStatusFilter?: 'all' | RequestStatus;
  includeRollCall?: boolean;
  includeGpsLogs?: boolean;
  includeLeaves?: boolean;
  mode?: 'preview' | 'print-only';
  customTitleAr?: string;
  customTitleEn?: string;
}

export const MonthlyAttendanceLeavePdfReport: React.FC<MonthlyAttendanceLeavePdfReportProps> = ({
  dateFrom,
  dateTo,
  employeeId,
  departmentId = 'all',
  siteId = 'all',
  periodFilter = 'all',
  attendanceStatusFilter = 'all',
  leaveStatusFilter = 'all',
  includeRollCall = true,
  includeGpsLogs = true,
  includeLeaves = true,
  mode = 'preview',
  customTitleAr,
  customTitleEn,
}) => {
  const { t, lang } = useI18n();
  const { db, currentUser, currentEmployee } = useHrms();

  const isEmployeeOnly = isRegularEmployeeRole(currentUser?.roleCode);
  const effectiveEmployeeId = isEmployeeOnly
    ? currentEmployee?.id || '__none__'
    : employeeId;

  const rbacEmployees = useMemo(
    () =>
      filterEmployeesForActor({
        employees: db.employees,
        actor: currentUser,
        actorEmployee: currentEmployee,
        roles: db.roles,
        overrides: db.userPermissionOverrides,
        includeSelfForEmployee: true,
      }),
    [db.employees, currentUser, currentEmployee, db.roles, db.userPermissionOverrides]
  );

  const rbacAllowedEmpIds = useMemo(
    () => new Set(rbacEmployees.map((e) => e.id)),
    [rbacEmployees]
  );

  const selectedEmp = useMemo(
    () =>
      effectiveEmployeeId !== 'all'
        ? rbacEmployees.find((e) => e.id === effectiveEmployeeId) || null
        : null,
    [rbacEmployees, effectiveEmployeeId]
  );

  const scopedEmployees = useMemo(() => {
    return rbacEmployees.filter((e) => {
      if (effectiveEmployeeId !== 'all' && e.id !== effectiveEmployeeId) return false;
      if (departmentId !== 'all' && e.departmentId !== departmentId) return false;
      if (siteId !== 'all' && e.workLocationId !== siteId) return false;
      return true;
    });
  }, [rbacEmployees, effectiveEmployeeId, departmentId, siteId]);

  const scopedEmpIds = useMemo(() => new Set(scopedEmployees.map((e) => e.id)), [scopedEmployees]);

  const filteredRollCall = useMemo(() => {
    if (!includeRollCall) return [];
    return filterRollCallRecordsForActor(db.rollCallRecords || [], rbacAllowedEmpIds, currentUser)
      .filter((r) => {
        if (effectiveEmployeeId !== 'all' && r.employeeId !== effectiveEmployeeId) return false;
        if (departmentId !== 'all' && r.departmentId !== departmentId) return false;
        if (siteId !== 'all' && r.siteId !== siteId) return false;
        if (periodFilter !== 'all' && r.period !== periodFilter) return false;
        if (dateFrom && r.attendanceDate < dateFrom) return false;
        if (dateTo && r.attendanceDate > dateTo) return false;
        return true;
      })
      .sort((a, b) => b.attendanceDate.localeCompare(a.attendanceDate));
  }, [
    db.rollCallRecords,
    rbacAllowedEmpIds,
    currentUser,
    includeRollCall,
    effectiveEmployeeId,
    departmentId,
    siteId,
    periodFilter,
    dateFrom,
    dateTo,
  ]);

  const filteredGpsLogs = useMemo(() => {
    if (!includeGpsLogs) return [];
    return filterAttendanceForActor(db.attendanceRecords, rbacAllowedEmpIds, currentUser)
      .filter((rec) => {
        if (effectiveEmployeeId !== 'all' && rec.employeeId !== effectiveEmployeeId) return false;
        if ((departmentId !== 'all' || siteId !== 'all') && !scopedEmpIds.has(rec.employeeId)) {
          if (siteId !== 'all' && rec.workLocationId !== siteId) return false;
          if (departmentId !== 'all' && !scopedEmpIds.has(rec.employeeId)) return false;
        }
        if (attendanceStatusFilter !== 'all' && rec.status !== attendanceStatusFilter) return false;
        if (dateFrom && rec.attendanceDate < dateFrom) return false;
        if (dateTo && rec.attendanceDate > dateTo) return false;
        return true;
      })
      .sort((a, b) => b.punchedAt.localeCompare(a.punchedAt));
  }, [
    db.attendanceRecords,
    rbacAllowedEmpIds,
    currentUser,
    includeGpsLogs,
    effectiveEmployeeId,
    departmentId,
    siteId,
    scopedEmpIds,
    attendanceStatusFilter,
    dateFrom,
    dateTo,
  ]);

  const filteredLeaves = useMemo(() => {
    if (!includeLeaves) return [];
    return filterLeaveRequestsForActor(db.leaveRequests, rbacAllowedEmpIds, currentUser)
      .filter((lr) => {
        if (effectiveEmployeeId !== 'all' && lr.employeeId !== effectiveEmployeeId) return false;
        if ((departmentId !== 'all' || siteId !== 'all') && !scopedEmpIds.has(lr.employeeId)) {
          return false;
        }
        if (leaveStatusFilter !== 'all' && lr.status !== leaveStatusFilter) return false;
        if (dateFrom && lr.endDate < dateFrom) return false;
        if (dateTo && lr.startDate > dateTo) return false;
        return true;
      })
      .sort((a, b) => b.startDate.localeCompare(a.startDate));
  }, [
    db.leaveRequests,
    rbacAllowedEmpIds,
    currentUser,
    includeLeaves,
    effectiveEmployeeId,
    departmentId,
    siteId,
    scopedEmpIds,
    leaveStatusFilter,
    dateFrom,
    dateTo,
  ]);

  const rollMetrics = useMemo(() => calculateRollCallMetrics(filteredRollCall), [filteredRollCall]);

  const approvedLeaveDaysTotal = useMemo(
    () =>
      filteredLeaves
        .filter((l) => l.status === 'approved')
        .reduce((acc, l) => acc + (l.totalDays || 0), 0),
    [filteredLeaves]
  );

  const pendingLeavesCount = useMemo(
    () => filteredLeaves.filter((l) => l.status === 'pending').length,
    [filteredLeaves]
  );

  const employeeSummaryRows = useMemo(() => {
    return scopedEmployees.map((emp) => {
      const empRoll = filteredRollCall.filter((r) => r.employeeId === emp.id);
      const rm = calculateRollCallMetrics(empRoll);
      const empGpsAccepted = filteredGpsLogs.filter(
        (g) => g.employeeId === emp.id && g.punchType === 'check_in' && g.status === 'accepted'
      ).length;
      const empLeaves = filteredLeaves.filter((l) => l.employeeId === emp.id);
      const empApprovedDays = empLeaves
        .filter((l) => l.status === 'approved')
        .reduce((sum, l) => sum + (l.totalDays || 0), 0);
      const balance = db.leaveBalances.find((b) => b.employeeId === emp.id);
      const dept = db.departments.find((d) => d.id === emp.departmentId);
      return {
        emp,
        deptName: dept ? (lang === 'ar' ? dept.nameAr : dept.nameEn) : emp.departmentId,
        present: rm.present,
        absent: rm.absent,
        sick: rm.sick,
        official: rm.officialAssignment,
        gpsCheckIns: empGpsAccepted,
        approvedLeaveDays: empApprovedDays,
        remainingBalance: balance?.remainingDays ?? 0,
        attendancePct: rm.completedCount > 0 ? `${rm.attendancePercentOverCompleted}%` : '—',
      };
    });
  }, [
    scopedEmployees,
    filteredRollCall,
    filteredGpsLogs,
    filteredLeaves,
    db.leaveBalances,
    db.departments,
    lang,
  ]);

  const unifiedAttendanceRows = useMemo(() => {
    const rows: Array<{
      id: string;
      date: string;
      sortKey: string;
      sourceLabel: string;
      employeeNumber: string;
      employeeName: string;
      siteName: string;
      statusLabel: string;
      statusTone: 'emerald' | 'red' | 'amber' | 'sky' | 'slate';
      detail: string;
    }> = [];

    for (const r of filteredRollCall) {
      const empInfo = resolveRollCallPersonnel(r, db.employees);
      const sched = getPeriodSchedule(r.period, db.settings.periodSchedules);
      const site = db.workLocations.find((w) => w.id === r.siteId);
      const tone =
        r.status === 'PRESENT'
          ? 'emerald'
          : r.status === 'ABSENT' || r.status === 'SUSPENDED'
          ? 'red'
          : r.status === 'LEAVE' || r.status === 'SICK'
          ? 'amber'
          : r.status === 'OFFICIAL_ASSIGNMENT'
          ? 'sky'
          : 'slate';
      rows.push({
        id: `rc_${r.id}`,
        date: r.attendanceDate,
        sortKey: `${r.attendanceDate}_1_${r.period}`,
        sourceLabel: lang === 'ar' ? sched.labelAr : sched.labelEn,
        employeeNumber: empInfo.employeeNumber,
        employeeName: lang === 'ar' ? empInfo.fullNameAr : empInfo.fullNameEn,
        siteName: site ? (lang === 'ar' ? site.nameAr : site.nameEn) : r.siteId,
        statusLabel: getRollCallStatusLabel(r.status, lang),
        statusTone: tone,
        detail: r.notes || (r.recordedByName ? `${t('المسجل:', 'By:')} ${r.recordedByName}` : '—'),
      });
    }

    for (const g of filteredGpsLogs) {
      const emp = db.employees.find((e) => e.id === g.employeeId);
      const site = db.workLocations.find((w) => w.id === g.workLocationId);
      rows.push({
        id: `gps_${g.id}`,
        date: g.attendanceDate,
        sortKey: `${g.punchedAt}_0`,
        sourceLabel:
          g.punchType === 'check_in'
            ? t('بصمة حضور GPS', 'GPS Check-In')
            : t('بصمة انصراف GPS', 'GPS Check-Out'),
        employeeNumber: emp?.employeeNumber || g.employeeId,
        employeeName: emp ? (lang === 'ar' ? emp.fullNameAr : emp.fullNameEn) : g.employeeId,
        siteName: site ? (lang === 'ar' ? site.nameAr : site.nameEn) : g.workLocationId,
        statusLabel: g.status === 'accepted' ? t('مقبول', 'Accepted') : t('مرفوض', 'Rejected'),
        statusTone: g.status === 'accepted' ? 'emerald' : 'red',
        detail:
          g.status === 'accepted'
            ? `${g.punchedAt.slice(11, 16)} · ${g.distanceMeters}m`
            : `${g.punchedAt.slice(11, 16)} · ${
                (lang === 'ar' ? g.rejectionReasonAr : g.rejectionReasonEn) || `${g.distanceMeters}m`
              }`,
      });
    }

    return rows.sort((a, b) => b.sortKey.localeCompare(a.sortKey));
  }, [filteredRollCall, filteredGpsLogs, db.employees, db.settings.periodSchedules, db.workLocations, lang, t]);

  const titleAr = customTitleAr || 'التقرير الشهري المنظم لسجلات الحضور والإجازات';
  const titleEn = customTitleEn || 'Monthly Attendance & Leave Records Official Report';
  const preparedBy = currentEmployee
    ? lang === 'ar'
      ? currentEmployee.fullNameAr
      : currentEmployee.fullNameEn
    : currentUser?.username || 'HRMS';
  const printedAt = new Date().toISOString().slice(0, 16).replace('T', ' ');

  const statusBadgeClass = (tone: 'emerald' | 'red' | 'amber' | 'sky' | 'slate') => {
    if (tone === 'emerald') return 'text-emerald-800 bg-emerald-50 border-emerald-200';
    if (tone === 'red') return 'text-red-800 bg-red-50 border-red-200';
    if (tone === 'amber') return 'text-amber-800 bg-amber-50 border-amber-200';
    if (tone === 'sky') return 'text-sky-800 bg-sky-50 border-sky-200';
    return 'text-slate-700 bg-slate-100 border-slate-200';
  };

  const leaveStatusLabel = (status: RequestStatus) => {
    if (status === 'approved') return t('معتمد', 'Approved');
    if (status === 'rejected') return t('مرفوض', 'Rejected');
    return t('قيد المراجعة', 'Pending');
  };

  const suggestedPdfName = useMemo(() => {
    const empTag = selectedEmp ? `-${selectedEmp.employeeNumber}` : '-All';
    const rangeTag = dateFrom && dateTo ? `-${dateFrom}_to_${dateTo}` : '';
    return `EF3-Attendance-Leaves${empTag}${rangeTag}`;
  }, [selectedEmp, dateFrom, dateTo]);

  return (
    <div
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      className={`${
        mode === 'print-only' ? 'print-only' : ''
      } print-sheet bg-white text-slate-900 rounded-xl border border-slate-200 p-5 md:p-7 space-y-5 shadow-sm`}
    >
      {/* Institutional Letterhead */}
      <div className="border-b-2 border-slate-800 pb-4 flex flex-wrap items-start justify-between gap-4 print-avoid-break">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-teal-800">
            <FileText className="w-4 h-4" />
            <span>{db.settings.divisionCode || 'EF-DIV-03'}</span>
          </div>
          <h2 className="text-lg font-bold text-slate-900">
            {lang === 'ar' ? db.settings.orgNameAr : db.settings.orgNameEn}
          </h2>
          <p className="text-sm font-semibold text-teal-800">{t(titleAr, titleEn)}</p>
        </div>

        <div className="flex flex-col items-end gap-2">
          {mode === 'preview' && (
            <button
              type="button"
              onClick={() => triggerPrintPdf(suggestedPdfName)}
              className="no-print px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm"
            >
              <Printer className="w-4 h-4" />
              {t('تصدير / طباعة PDF', 'Export / Print PDF')}
            </button>
          )}
          <div className="text-[11px] font-mono text-end text-slate-600 space-y-0.5">
            <p>
              {t('نطاق التاريخ:', 'Date Range:')}{' '}
              <strong className="text-slate-900">
                {dateFrom || '—'} → {dateTo || '—'}
              </strong>
            </p>
            <p>
              {t('أُعد بواسطة:', 'Prepared by:')} <span className="text-slate-900">{preparedBy}</span>
            </p>
            <p>
              {t('تاريخ الإصدار:', 'Generated:')} {printedAt}
            </p>
          </div>
        </div>
      </div>

      {/* Selected Scope & Employee Profile Banner */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs print-avoid-break">
        <div>
          <span className="text-[11px] text-slate-500 block">{t('نطاق الأفراد', 'Personnel Scope')}</span>
          <strong className="text-slate-900">
            {selectedEmp
              ? `${selectedEmp.employeeNumber} · ${
                  lang === 'ar' ? selectedEmp.fullNameAr : selectedEmp.fullNameEn
                }`
              : t(
                  `كافة الأفراد ضمن التصفية (${scopedEmployees.length})`,
                  `All Filtered Personnel (${scopedEmployees.length})`
                )}
          </strong>
        </div>
        <div>
          <span className="text-[11px] text-slate-500 block">{t('الإدارة / الموقع', 'Department / Site')}</span>
          <strong className="text-slate-900">
            {selectedEmp
              ? (() => {
                  const d = db.departments.find((x) => x.id === selectedEmp.departmentId);
                  const s = db.workLocations.find((x) => x.id === selectedEmp.workLocationId);
                  return `${d ? (lang === 'ar' ? d.nameAr : d.nameEn) : '—'} · ${
                    s ? (lang === 'ar' ? s.nameAr : s.nameEn) : '—'
                  }`;
                })()
              : `${
                  departmentId === 'all'
                    ? t('كل الإدارات', 'All Departments')
                    : (() => {
                        const d = db.departments.find((x) => x.id === departmentId);
                        return d ? (lang === 'ar' ? d.nameAr : d.nameEn) : departmentId;
                      })()
                } · ${
                  siteId === 'all'
                    ? t('كل المواقع', 'All Sites')
                    : (() => {
                        const s = db.workLocations.find((x) => x.id === siteId);
                        return s ? (lang === 'ar' ? s.nameAr : s.nameEn) : siteId;
                      })()
                }`}
          </strong>
        </div>
        <div>
          <span className="text-[11px] text-slate-500 block">{t('حجم السجلات المصدّرة', 'Records Summary')}</span>
          <strong className="text-slate-900 font-mono">
            {t(
              `${unifiedAttendanceRows.length} سجل حضور · ${filteredLeaves.length} طلب إجازة`,
              `${unifiedAttendanceRows.length} Attendance · ${filteredLeaves.length} Leaves`
            )}
          </strong>
        </div>
      </div>

      {/* Executive KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs print-avoid-break">
        <div className="p-3 rounded-lg border border-slate-200 bg-white">
          <span className="text-[11px] text-slate-500 block">{t('عدد الأفراد', 'Personnel')}</span>
          <span className="text-lg font-bold font-mono text-slate-900">{scopedEmployees.length}</span>
        </div>
        {(includeRollCall || includeGpsLogs) && (
          <>
            <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50/50">
              <span className="text-[11px] text-emerald-800 block">
                {t('سجلات الحضور / المقبول', 'Present / Accepted')}
              </span>
              <span className="text-lg font-bold font-mono text-emerald-800">
                {rollMetrics.present + filteredGpsLogs.filter((g) => g.status === 'accepted').length}
              </span>
            </div>
            <div className="p-3 rounded-lg border border-red-200 bg-red-50/50">
              <span className="text-[11px] text-red-800 block">
                {t('الغياب / المرفوض', 'Absent / Rejected')}
              </span>
              <span className="text-lg font-bold font-mono text-red-800">
                {rollMetrics.absent + filteredGpsLogs.filter((g) => g.status === 'rejected').length}
              </span>
            </div>
            <div className="p-3 rounded-lg border border-teal-200 bg-teal-50/50">
              <span className="text-[11px] text-teal-800 block">{t('نسبة الانضباط', 'Attendance %')}</span>
              <span className="text-lg font-bold font-mono text-teal-800">
                {rollMetrics.completedCount > 0 ? `${rollMetrics.attendancePercentOverCompleted}%` : '—'}
              </span>
            </div>
          </>
        )}
        {includeLeaves && (
          <>
            <div className="p-3 rounded-lg border border-amber-200 bg-amber-50/50">
              <span className="text-[11px] text-amber-800 block">
                {t('أيام الإجازات المعتمدة', 'Approved Leave Days')}
              </span>
              <span className="text-lg font-bold font-mono text-amber-800">{approvedLeaveDaysTotal}</span>
            </div>
            <div className="p-3 rounded-lg border border-sky-200 bg-sky-50/50">
              <span className="text-[11px] text-sky-800 block">
                {t('إجمالي طلبات الإجازة', 'Leave Requests')}
              </span>
              <span className="text-lg font-bold font-mono text-sky-800">
                {filteredLeaves.length}{' '}
                <span className="text-[11px] font-normal">
                  ({pendingLeavesCount} {t('معلق', 'pend')})
                </span>
              </span>
            </div>
          </>
        )}
      </div>

      {/* Section 1: Personnel Monthly Summary */}
      <div className="space-y-2">
        <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5 border-b border-slate-200 pb-1.5">
          <Users className="w-3.5 h-3.5 text-teal-700" />
          {t('1. الملخص الشهري للموظفين والأفراد', '1. Monthly Personnel Summary')}
        </h3>
        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-[11px]">
            <thead className="bg-slate-100 text-slate-700">
              <tr>
                <th className="py-2 px-2.5 text-start">{t('الرقم الوظيفي', 'Code')}</th>
                <th className="py-2 px-2.5 text-start">{t('الاسم الكامل', 'Full Name')}</th>
                <th className="py-2 px-2.5 text-start">{t('الإدارة', 'Department')}</th>
                {includeRollCall && (
                  <>
                    <th className="py-2 px-2 text-center">{t('حاضر', 'Pres')}</th>
                    <th className="py-2 px-2 text-center">{t('غائب', 'Abs')}</th>
                    <th className="py-2 px-2 text-center">{t('مرضي', 'Sick')}</th>
                    <th className="py-2 px-2 text-center">{t('مهمة', 'Task')}</th>
                  </>
                )}
                {includeGpsLogs && <th className="py-2 px-2 text-center">{t('بصمة حضور', 'GPS In')}</th>}
                {includeLeaves && (
                  <>
                    <th className="py-2 px-2 text-center">{t('إجازة معتمدة (يوم)', 'Appr. Days')}</th>
                    <th className="py-2 px-2 text-center">{t('الرصيد المتبقي', 'Rem. Bal.')}</th>
                  </>
                )}
                {includeRollCall && <th className="py-2 px-2 text-center">{t('النسبة', 'Rate')}</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {employeeSummaryRows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-4 text-center text-slate-500">
                    {t('لا يوجد أفراد ضمن نطاق التصفية.', 'No personnel match the selected filters.')}
                  </td>
                </tr>
              ) : (
                employeeSummaryRows.map((row) => (
                  <tr key={row.emp.id}>
                    <td className="py-1.5 px-2.5 font-mono font-semibold whitespace-nowrap">
                      {row.emp.employeeNumber}
                    </td>
                    <td className="py-1.5 px-2.5 font-semibold">
                      {lang === 'ar' ? row.emp.fullNameAr : row.emp.fullNameEn}
                    </td>
                    <td className="py-1.5 px-2.5 text-slate-600">{row.deptName}</td>
                    {includeRollCall && (
                      <>
                        <td className="py-1.5 px-2 text-center font-mono text-emerald-700 font-semibold">
                          {row.present}
                        </td>
                        <td className="py-1.5 px-2 text-center font-mono text-red-700 font-semibold">
                          {row.absent}
                        </td>
                        <td className="py-1.5 px-2 text-center font-mono text-amber-700">{row.sick}</td>
                        <td className="py-1.5 px-2 text-center font-mono text-sky-700">{row.official}</td>
                      </>
                    )}
                    {includeGpsLogs && (
                      <td className="py-1.5 px-2 text-center font-mono">{row.gpsCheckIns}</td>
                    )}
                    {includeLeaves && (
                      <>
                        <td className="py-1.5 px-2 text-center font-mono font-semibold text-amber-800">
                          {row.approvedLeaveDays}
                        </td>
                        <td className="py-1.5 px-2 text-center font-mono text-teal-800 font-semibold">
                          {row.remainingBalance}
                        </td>
                      </>
                    )}
                    {includeRollCall && (
                      <td className="py-1.5 px-2 text-center font-mono font-bold">{row.attendancePct}</td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Section 2: Detailed Attendance Records */}
      {(includeRollCall || includeGpsLogs) && (
        <div className="space-y-2">
          <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5 border-b border-slate-200 pb-1.5">
            <ClipboardCheck className="w-3.5 h-3.5 text-teal-700" />
            {t('2. سجل تفاصيل الحضور اليومي والميداني', '2. Detailed Roll-Call & GPS Attendance Records')}
          </h3>
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-[11px]">
              <thead className="bg-slate-100 text-slate-700">
                <tr>
                  <th className="py-2 px-2.5 text-start">{t('التاريخ', 'Date')}</th>
                  <th className="py-2 px-2.5 text-start">{t('الفترة / النوع', 'Period / Type')}</th>
                  <th className="py-2 px-2.5 text-start">{t('الرقم الوظيفي', 'Code')}</th>
                  <th className="py-2 px-2.5 text-start">{t('اسم الفرد', 'Personnel Name')}</th>
                  <th className="py-2 px-2.5 text-start">{t('الموقع', 'Site')}</th>
                  <th className="py-2 px-2.5 text-start">{t('الحالة', 'Status')}</th>
                  <th className="py-2 px-2.5 text-start">{t('الوقت / الملاحظات', 'Time / Notes')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {unifiedAttendanceRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-4 text-center text-slate-500">
                      {t('لا توجد سجلات حضور خلال الفترة المحددة.', 'No attendance records in selected date range.')}
                    </td>
                  </tr>
                ) : (
                  unifiedAttendanceRows.map((row) => (
                    <tr key={row.id}>
                      <td className="py-1.5 px-2.5 font-mono whitespace-nowrap">{row.date}</td>
                      <td className="py-1.5 px-2.5 whitespace-nowrap">{row.sourceLabel}</td>
                      <td className="py-1.5 px-2.5 font-mono font-semibold whitespace-nowrap">
                        {row.employeeNumber}
                      </td>
                      <td className="py-1.5 px-2.5 font-semibold">{row.employeeName}</td>
                      <td className="py-1.5 px-2.5 text-slate-600">{row.siteName}</td>
                      <td className="py-1.5 px-2.5">
                        <span
                          className={`inline-block px-1.5 py-0.5 rounded border text-[10px] font-semibold ${statusBadgeClass(
                            row.statusTone
                          )}`}
                        >
                          {row.statusLabel}
                        </span>
                      </td>
                      <td className="py-1.5 px-2.5 text-slate-600">{row.detail}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Section 3: Monthly Leave Requests */}
      {includeLeaves && (
        <div className="space-y-2">
          <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5 border-b border-slate-200 pb-1.5">
            <Calendar className="w-3.5 h-3.5 text-teal-700" />
            {t('3. سجل الإجازات الشهرية والأرصدة', '3. Monthly Leave Requests & Entitlements')}
          </h3>
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-[11px]">
              <thead className="bg-slate-100 text-slate-700">
                <tr>
                  <th className="py-2 px-2.5 text-start">{t('الرقم الوظيفي', 'Code')}</th>
                  <th className="py-2 px-2.5 text-start">{t('اسم الموظف', 'Employee Name')}</th>
                  <th className="py-2 px-2.5 text-start">{t('نوع الإجازة', 'Leave Type')}</th>
                  <th className="py-2 px-2.5 text-start">{t('تاريخ البداية', 'Start Date')}</th>
                  <th className="py-2 px-2.5 text-start">{t('تاريخ النهاية', 'End Date')}</th>
                  <th className="py-2 px-2.5 text-center">{t('الأيام', 'Days')}</th>
                  <th className="py-2 px-2.5 text-start">{t('الحالة', 'Status')}</th>
                  <th className="py-2 px-2.5 text-start">{t('السبب / الملاحظات', 'Reason')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredLeaves.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-4 text-center text-slate-500">
                      {t('لا توجد إجازات مسجلة خلال هذه الفترة.', 'No leave records in selected date range.')}
                    </td>
                  </tr>
                ) : (
                  filteredLeaves.map((lr) => {
                    const emp = db.employees.find((e) => e.id === lr.employeeId);
                    const lt = db.leaveTypes.find((x) => x.id === lr.leaveTypeId);
                    const tone =
                      lr.status === 'approved'
                        ? 'emerald'
                        : lr.status === 'rejected'
                        ? 'red'
                        : 'amber';
                    return (
                      <tr key={lr.id}>
                        <td className="py-1.5 px-2.5 font-mono font-semibold whitespace-nowrap">
                          {emp?.employeeNumber || lr.employeeId}
                        </td>
                        <td className="py-1.5 px-2.5 font-semibold">
                          {emp ? (lang === 'ar' ? emp.fullNameAr : emp.fullNameEn) : lr.employeeId}
                        </td>
                        <td className="py-1.5 px-2.5">
                          {lt ? (lang === 'ar' ? lt.nameAr : lt.nameEn) : lr.leaveTypeId}
                        </td>
                        <td className="py-1.5 px-2.5 font-mono whitespace-nowrap">{lr.startDate}</td>
                        <td className="py-1.5 px-2.5 font-mono whitespace-nowrap">{lr.endDate}</td>
                        <td className="py-1.5 px-2.5 text-center font-mono font-semibold">
                          {lr.totalDays}
                        </td>
                        <td className="py-1.5 px-2.5">
                          <span
                            className={`inline-block px-1.5 py-0.5 rounded border text-[10px] font-semibold ${statusBadgeClass(
                              tone
                            )}`}
                          >
                            {leaveStatusLabel(lr.status)}
                          </span>
                        </td>
                        <td className="py-1.5 px-2.5 text-slate-600">{lr.reason || '—'}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Institutional Approval Signatures Footer */}
      <div className="pt-4 border-t border-slate-300 grid grid-cols-3 gap-4 text-[11px] text-slate-700 print-avoid-break">
        <div className="space-y-4">
          <p className="font-semibold flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5 text-teal-700" />
            {t('مسؤول التحضير والمتابعة', 'Attendance Officer')}
          </p>
          <div className="border-b border-dashed border-slate-400 pt-4" />
        </div>
        <div className="space-y-4">
          <p className="font-semibold">{t('مدير شؤون الأفراد والموارد البشرية', 'HR & Personnel Director')}</p>
          <div className="border-b border-dashed border-slate-400 pt-4" />
        </div>
        <div className="space-y-4">
          <p className="font-semibold">{t('الختم والاعتماد الإداري', 'Command Approval & Seal')}</p>
          <div className="border-b border-dashed border-slate-400 pt-4" />
        </div>
      </div>
    </div>
  );
};
