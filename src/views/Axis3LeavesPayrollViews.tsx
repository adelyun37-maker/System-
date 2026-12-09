import React, { useMemo, useState } from 'react';
import { Calendar, CheckCircle2, Clock3, DollarSign, Fingerprint, Inbox, Lock, Plus, Printer, RefreshCw, ShieldCheck, Wallet, XCircle } from 'lucide-react';
import { LeaveCalendarView } from '../components/LeaveCalendarView';
import { LeaveConflictAlert } from '../components/LeaveConflictAlert';
import {
  getMonthDateBounds,
  MonthlyAttendanceLeavePdfReport,
  triggerPrintPdf,
} from '../components/MonthlyAttendanceLeavePdfReport';
import { useI18n } from '../contexts/I18nContext';
import { useHrms } from '../store/hrmsStore';
import { RequestStatus } from '../types/hrms';
import { checkLeaveConflicts } from '../utils/leaveConflicts';
import {
  filterAdvancesForActor,
  filterApprovalsForActor,
  filterDepartmentsForActor,
  filterEmployeesForActor,
  filterLeaveBalancesForActor,
  filterLeaveRequestsForActor,
  filterOvertimeForActor,
  filterPayrollRunsForActor,
  getAllowedEmployeeIdSet,
  isRegularEmployeeRole,
} from '../utils/rbac';

// 11. Leaves View
export const LeavesView: React.FC = () => {
  const { t, lang } = useI18n();
  const { db, currentUser, currentEmployee, hrCapabilities, submitLeaveRequest, recordSecurityAudit } = useHrms();
  const isEmployeeOnly = isRegularEmployeeRole(currentUser?.roleCode);
  const canExport = isEmployeeOnly || hrCapabilities.canExportData;

  const scopedEmployees = useMemo(
    () =>
      filterEmployeesForActor({
        employees: db.employees,
        actor: currentUser,
        actorEmployee: currentEmployee,
        roles: db.roles,
        overrides: db.userPermissionOverrides,
      }),
    [db.employees, currentUser, currentEmployee, db.roles, db.userPermissionOverrides]
  );
  const allowedEmpIds = useMemo(() => new Set(scopedEmployees.map((e) => e.id)), [scopedEmployees]);
  const scopedDepts = useMemo(
    () => filterDepartmentsForActor(db.departments, currentUser, currentEmployee),
    [db.departments, currentUser, currentEmployee]
  );
  const scopedLeaveRequests = useMemo(
    () => filterLeaveRequestsForActor(db.leaveRequests, allowedEmpIds, currentUser),
    [db.leaveRequests, allowedEmpIds, currentUser]
  );
  const scopedLeaveBalances = useMemo(
    () => filterLeaveBalancesForActor(db.leaveBalances, allowedEmpIds, currentUser),
    [db.leaveBalances, allowedEmpIds, currentUser]
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [employeeId, setEmployeeId] = useState(currentEmployee?.id || scopedEmployees[0]?.id || '');
  const [leaveTypeId, setLeaveTypeId] = useState(db.leaveTypes[0]?.id || '');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(new Date().toISOString().slice(0, 10));
  const [reason, setReason] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [filterEmployeeId, setFilterEmployeeId] = useState<string>(
    isEmployeeOnly ? currentEmployee?.id || '__none__' : 'all'
  );
  const [filterMonth, setFilterMonth] = useState<string>('');
  const [filterDateFrom, setFilterDateFrom] = useState<string>('');
  const [filterDateTo, setFilterDateTo] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<'all' | RequestStatus>('all');

  const activeEmployeeId = isEmployeeOnly ? currentEmployee?.id || '' : employeeId;
  const activeFilterEmployeeId = isEmployeeOnly
    ? currentEmployee?.id || '__none__'
    : filterEmployeeId;

  const filteredLeaveRequests = useMemo(() => {
    return scopedLeaveRequests.filter((r) => {
      if (activeFilterEmployeeId !== 'all' && r.employeeId !== activeFilterEmployeeId) return false;
      if (filterStatus !== 'all' && r.status !== filterStatus) return false;
      if (filterDateFrom && r.endDate < filterDateFrom) return false;
      if (filterDateTo && r.startDate > filterDateTo) return false;
      return true;
    });
  }, [scopedLeaveRequests, activeFilterEmployeeId, filterStatus, filterDateFrom, filterDateTo]);

  const filteredLeaveBalances = useMemo(() => {
    if (activeFilterEmployeeId === 'all') return scopedLeaveBalances;
    return scopedLeaveBalances.filter((b) => b.employeeId === activeFilterEmployeeId);
  }, [scopedLeaveBalances, activeFilterEmployeeId]);

  const conflictReport = useMemo(
    () =>
      checkLeaveConflicts({
        employeeId: activeEmployeeId,
        startDate,
        endDate,
        employees: scopedEmployees,
        leaveRequests: scopedLeaveRequests,
      }),
    [activeEmployeeId, startDate, endDate, scopedEmployees, scopedLeaveRequests]
  );

  const handleQuickCreateDay = (dateStr: string) => {
    setStartDate(dateStr);
    setEndDate(dateStr);
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (conflictReport.hasBlockingConflict || !conflictReport.isValidRange) return;
    const res = submitLeaveRequest({
      employeeId: activeEmployeeId,
      leaveTypeId,
      startDate,
      endDate,
      reason,
    });
    setMsg(t(res.messageAr, res.messageEn));
    if (res.ok) {
      setModalOpen(false);
      setReason('');
    }
  };

  const handleExportPdf = () => {
    if (!canExport) {
      recordSecurityAudit({
        action: 'export_leaves_pdf',
        entity: 'leaves',
        entityId: activeFilterEmployeeId,
        outcome: 'denied',
        detailsAr: 'محاولة غير مصرح بها لتصدير سجل الإجازات PDF',
        detailsEn: 'Unauthorized attempt to export leave records PDF',
      });
      setMsg(t('ليست لديك صلاحية تصدير التقارير.', 'You do not have permission to export reports.'));
      return;
    }
    recordSecurityAudit({
      action: 'export_leaves_pdf',
      entity: 'leaves',
      entityId: activeFilterEmployeeId,
      outcome: 'allowed',
      detailsAr: `تصدير تقرير الإجازات PDF (${filteredLeaveRequests.length} سجل)`,
      detailsEn: `Exported leaves PDF report (${filteredLeaveRequests.length} rows)`,
    });
    triggerPrintPdf(`EF3-Leaves-Attendance-${filterMonth || filterDateFrom || todayIso}`);
  };

  const todayIso = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-6">
      <MonthlyAttendanceLeavePdfReport
        mode="print-only"
        dateFrom={filterDateFrom}
        dateTo={filterDateTo}
        employeeId={activeFilterEmployeeId}
        leaveStatusFilter={filterStatus}
        includeRollCall
        includeGpsLogs
        includeLeaves
        customTitleAr="التقرير المنظم للإجازات وسجلات الحضور الشهرية"
        customTitleEn="Monthly Leaves & Attendance Records Official Report"
      />

      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold">
            {t('تقويم الإجازات التفاعلي وكشف التعارضات', 'Interactive Leave Calendar & Conflict Engine')}
          </h3>
          <p className="text-xs text-slate-500">
            {t(
              'فحص التداخل الذاتي والقسمي فورياً مع تصفية الإجازات وتصدير ملف PDF منظم للطباعة.',
              'Real-time conflict validation with employee/date filters and print-ready PDF export.'
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canExport && (
            <button
              type="button"
              onClick={handleExportPdf}
              className="px-3.5 py-2 rounded-lg border border-teal-700/40 bg-teal-50/70 dark:bg-teal-950/30 hover:bg-teal-100 dark:hover:bg-teal-900/40 text-teal-800 dark:text-teal-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Printer className="w-4 h-4" />
              {t('تصدير PDF للطباعة', 'Export PDF')}
            </button>
          )}
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            {t('طلب إجازة جديد', 'New Leave Request')}
          </button>
        </div>
      </div>

      {msg && (
        <div className="no-print p-3 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-xs text-emerald-800 dark:text-emerald-300">
          {msg}
        </div>
      )}

      <div className="no-print">
        <LeaveCalendarView
          leaveRequests={scopedLeaveRequests}
          holidays={db.holidays}
          employees={scopedEmployees}
          departments={scopedDepts}
          onQuickCreateDay={handleQuickCreateDay}
        />
      </div>

      {/* Filters Toolbar for Leave Balances, Leave Requests & PDF Export */}
      <div className="no-print p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-2.5 text-xs">
          {!isEmployeeOnly && (
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">{t('الموظف', 'Employee')}</label>
              <select
                value={filterEmployeeId}
                onChange={(e) => setFilterEmployeeId(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 max-w-[200px]"
              >
                <option value="all">{t('كل الموظفين والأفراد', 'All Authorized Personnel')}</option>
                {scopedEmployees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.employeeNumber} — {lang === 'ar' ? emp.fullNameAr : emp.fullNameEn}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">{t('الشهر', 'Month')}</label>
            <input
              type="month"
              dir="ltr"
              value={filterMonth}
              onChange={(e) => {
                const val = e.target.value;
                setFilterMonth(val);
                if (val) {
                  const b = getMonthDateBounds(val);
                  setFilterDateFrom(b.from);
                  setFilterDateTo(b.to);
                } else {
                  setFilterDateFrom('');
                  setFilterDateTo('');
                }
              }}
              className="px-2.5 py-1.5 font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">{t('من تاريخ', 'From Date')}</label>
            <input
              type="date"
              dir="ltr"
              value={filterDateFrom}
              onChange={(e) => setFilterDateFrom(e.target.value)}
              className="px-2.5 py-1.5 font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">{t('إلى تاريخ', 'To Date')}</label>
            <input
              type="date"
              dir="ltr"
              value={filterDateTo}
              onChange={(e) => setFilterDateTo(e.target.value)}
              className="px-2.5 py-1.5 font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">{t('الحالة', 'Status')}</label>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as 'all' | RequestStatus)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="all">{t('كل الحالات', 'All Statuses')}</option>
              <option value="approved">{t('معتمد', 'Approved')}</option>
              <option value="pending">{t('قيد الانتظار', 'Pending')}</option>
              <option value="rejected">{t('مرفوض', 'Rejected')}</option>
            </select>
          </div>
          {((!isEmployeeOnly && filterEmployeeId !== 'all') ||
            filterMonth ||
            filterDateFrom ||
            filterDateTo ||
            filterStatus !== 'all') && (
            <button
              type="button"
              onClick={() => {
                if (!isEmployeeOnly) setFilterEmployeeId('all');
                setFilterMonth('');
                setFilterDateFrom('');
                setFilterDateTo('');
                setFilterStatus('all');
              }}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 inline-flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {t('ضبط', 'Reset')}
            </button>
          )}
        </div>
        {canExport && (
          <button
            type="button"
            onClick={handleExportPdf}
            className="px-3.5 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            {t(`تصدير PDF (${filteredLeaveRequests.length})`, `Export PDF (${filteredLeaveRequests.length})`)}
          </button>
        )}
      </div>

      {/* Leave Balances & Requests List */}
      <div className="no-print grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
          <h4 className="text-sm font-semibold">
            {t('أرصدة الإجازات السنوية (remaining_days)', 'Annual Leave Balances (remaining_days)')}
          </h4>
          <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
            {filteredLeaveBalances.map((b) => {
              const emp = scopedEmployees.find((e) => e.id === b.employeeId);
              return (
                <div key={b.id} className="py-2.5 flex items-center justify-between gap-2">
                  <span className="font-medium truncate">
                    {emp ? (lang === 'ar' ? emp.fullNameAr : emp.fullNameEn) : b.employeeId}
                  </span>
                  <div className="font-mono tabular-nums text-end shrink-0">
                    <span className="font-bold text-teal-700 dark:text-teal-400">
                      {b.remainingDays}d
                    </span>{' '}
                    <span className="text-slate-400">
                      ({t('مستخدم', 'used')}: {b.usedDays} · {t('معلق', 'pend')}: {b.pendingDays})
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-7 p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
          <h4 className="text-sm font-semibold">
            {t('سجل طلبات الإجازات', 'Leave Requests')} ({filteredLeaveRequests.length})
          </h4>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60">
                <tr>
                  <th className="py-2 px-3 text-start">{t('الفرد', 'Personnel')}</th>
                  <th className="py-2 px-3 text-start">{t('النوع', 'Type')}</th>
                  <th className="py-2 px-3 text-start">{t('الفترة', 'Dates')}</th>
                  <th className="py-2 px-3 text-end">{t('الأيام', 'Days')}</th>
                  <th className="py-2 px-3 text-start">{t('الحالة', 'Status')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredLeaveRequests.map((r) => {
                  const emp = scopedEmployees.find((e) => e.id === r.employeeId);
                  const lt = db.leaveTypes.find((x) => x.id === r.leaveTypeId);
                  return (
                    <tr key={r.id}>
                      <td className="py-2 px-3 font-medium">
                        {emp ? (lang === 'ar' ? emp.fullNameAr : emp.fullNameEn) : r.employeeId}
                      </td>
                      <td className="py-2 px-3">{lt ? (lang === 'ar' ? lt.nameAr : lt.nameEn) : ''}</td>
                      <td className="py-2 px-3 font-mono tabular-nums">
                        {r.startDate} → {r.endDate}
                      </td>
                      <td className="py-2 px-3 text-end font-mono tabular-nums">{r.totalDays}</td>
                      <td className="py-2 px-3 font-semibold">
                        <span
                          className={
                            r.status === 'approved'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : r.status === 'rejected'
                              ? 'text-red-700 dark:text-red-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }
                        >
                          {r.status}
                        </span>
                      </td>
                    </tr>
                  );
                })}
                {filteredLeaveRequests.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-500">
                      {t('لا توجد إجازات مطابقة لمعايير التصفية.', 'No leave requests match selected filters.')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Quick Leave Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmit}
            className="max-w-lg w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">{t('تقديم طلب إجازة', 'Submit Leave Request')}</h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-xs text-slate-500 hover:text-slate-900"
              >
                {t('إغلاق', 'Close')}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">{t('الفرد', 'Employee')}</label>
                {isEmployeeOnly ? (
                  <div className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-medium">
                    {currentEmployee
                      ? lang === 'ar'
                        ? currentEmployee.fullNameAr
                        : currentEmployee.fullNameEn
                      : t('حسابي الشخصي', 'My Personal Account')}
                  </div>
                ) : (
                  <select
                    value={activeEmployeeId}
                    onChange={(e) => setEmployeeId(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {scopedEmployees.map((e) => (
                      <option key={e.id} value={e.id}>
                        {lang === 'ar' ? e.fullNameAr : e.fullNameEn}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">{t('نوع الإجازة', 'Leave Type')}</label>
                <select
                  value={leaveTypeId}
                  onChange={(e) => setLeaveTypeId(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {db.leaveTypes.map((lt) => (
                    <option key={lt.id} value={lt.id}>
                      {lang === 'ar' ? lt.nameAr : lt.nameEn}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">{t('من تاريخ', 'Start Date')}</label>
                <input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">{t('إلى تاريخ', 'End Date')}</label>
                <input
                  type="date"
                  required
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>

            <LeaveConflictAlert report={conflictReport} />

            <div>
              <label className="block text-xs text-slate-500 mb-1">{t('السبب / الملاحظات', 'Reason')}</label>
              <input
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={t('اذكر سبب الإجازة...', 'Specify reason...')}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs"
              >
                {t('إلغاء', 'Cancel')}
              </button>
              <button
                type="submit"
                disabled={conflictReport.hasBlockingConflict || !conflictReport.isValidRange}
                className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold disabled:opacity-50"
              >
                {t('إرسال للموافقة', 'Submit Request')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

// 12. Holidays View
export const HolidaysView: React.FC = () => {
  const { t, lang } = useI18n();
  const { db, addHoliday, hasPermission } = useHrms();
  const canCreate = hasPermission('holidays', 'create');
  const [nameAr, setNameAr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(new Date().toISOString().slice(0, 10));

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    addHoliday({ nameAr, nameEn: nameEn || nameAr, date, endDate: endDate || date, isOfficial: true });
    setNameAr('');
    setNameEn('');
  };

  return (
    <div className="space-y-5">
      {canCreate && (
        <form
          onSubmit={handleAdd}
          className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 grid grid-cols-1 sm:grid-cols-5 gap-3"
        >
          <input
            required
            placeholder={t('اسم العطلة (عربي)', 'Holiday Name (AR)')}
            value={nameAr}
            onChange={(e) => setNameAr(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <input
            placeholder={t('اسم العطلة (إنجليزي)', 'Holiday Name (EN)')}
            value={nameEn}
            onChange={(e) => setNameEn(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <input
            type="date"
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <input
            type="date"
            required
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <button
            type="submit"
            className="py-2 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
          >
            {t('إضافة عطلة رسمية', 'Add Official Holiday')}
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {db.holidays.map((h) => (
          <div
            key={h.id}
            className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-start gap-3"
          >
            <Calendar className="w-5 h-5 text-sky-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold">{lang === 'ar' ? h.nameAr : h.nameEn}</p>
              <p className="text-xs font-mono tabular-nums text-slate-500 mt-1">
                {h.date} {h.endDate !== h.date ? `→ ${h.endDate}` : ''}
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

// 13. Overtime View
export const OvertimeView: React.FC = () => {
  const { t, lang } = useI18n();
  const { db, currentUser, currentEmployee, submitOvertimeRequest } = useHrms();
  const isEmployeeOnly = isRegularEmployeeRole(currentUser?.roleCode);
  const scopedEmployees = useMemo(
    () =>
      filterEmployeesForActor({
        employees: db.employees,
        actor: currentUser,
        actorEmployee: currentEmployee,
        roles: db.roles,
        overrides: db.userPermissionOverrides,
      }),
    [db.employees, currentUser, currentEmployee, db.roles, db.userPermissionOverrides]
  );
  const allowedEmpIds = useMemo(() => new Set(scopedEmployees.map((e) => e.id)), [scopedEmployees]);
  const scopedOvertime = useMemo(
    () => filterOvertimeForActor(db.overtimeRequests, allowedEmpIds, currentUser),
    [db.overtimeRequests, allowedEmpIds, currentUser]
  );

  const [empId, setEmpId] = useState(currentEmployee?.id || scopedEmployees[0]?.id || '');
  const [workDate, setWorkDate] = useState(new Date().toISOString().slice(0, 10));
  const [hours, setHours] = useState(3);
  const [multiplier, setMultiplier] = useState(db.settings.defaultOvertimeMultiplier);
  const [reason, setReason] = useState('');

  const activeEmpId = isEmployeeOnly ? currentEmployee?.id || '' : empId;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitOvertimeRequest({
      employeeId: activeEmpId,
      workDate,
      hours: Number(hours),
      multiplier: Number(multiplier),
      reason,
    });
    setReason('');
  };

  return (
    <div className="space-y-5">
      <form
        onSubmit={handleSubmit}
        className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 grid grid-cols-1 sm:grid-cols-5 gap-3"
      >
        {isEmployeeOnly ? (
          <div className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-medium flex items-center">
            {currentEmployee
              ? lang === 'ar'
                ? currentEmployee.fullNameAr
                : currentEmployee.fullNameEn
              : t('حسابي الشخصي', 'My Account')}
          </div>
        ) : (
          <select
            value={activeEmpId}
            onChange={(e) => setEmpId(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            {scopedEmployees.map((e) => (
              <option key={e.id} value={e.id}>
                {lang === 'ar' ? e.fullNameAr : e.fullNameEn}
              </option>
            ))}
          </select>
        )}
        <input
          type="date"
          required
          value={workDate}
          onChange={(e) => setWorkDate(e.target.value)}
          className="px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
        />
        <input
          type="number"
          min={1}
          max={16}
          step={0.5}
          value={hours}
          onChange={(e) => setHours(Number(e.target.value))}
          className="px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
        />
        <input
          type="number"
          step={0.25}
          min={1}
          max={3}
          value={multiplier}
          onChange={(e) => setMultiplier(Number(e.target.value))}
          className="px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
        />
        <div className="flex gap-2">
          <input
            required
            placeholder={t('المهمة', 'Reason')}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <button
            type="submit"
            className="px-3 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold shrink-0"
          >
            {t('رفع', 'Submit')}
          </button>
        </div>
      </form>

      <div className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/60">
            <tr>
              <th className="py-2.5 px-3 text-start">{t('الفرد', 'Personnel')}</th>
              <th className="py-2.5 px-3 text-start">{t('التاريخ', 'Date')}</th>
              <th className="py-2.5 px-3 text-end">{t('الساعات', 'Hours')}</th>
              <th className="py-2.5 px-3 text-end">{t('المعامل', 'Multiplier')}</th>
              <th className="py-2.5 px-3 text-start">{t('السبب', 'Reason')}</th>
              <th className="py-2.5 px-3 text-start">{t('الحالة', 'Status')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {scopedOvertime.map((o) => {
              const emp = scopedEmployees.find((e) => e.id === o.employeeId);
              return (
                <tr key={o.id}>
                  <td className="py-2.5 px-3 font-medium">
                    {emp ? (lang === 'ar' ? emp.fullNameAr : emp.fullNameEn) : o.employeeId}
                  </td>
                  <td className="py-2.5 px-3 font-mono tabular-nums">{o.workDate}</td>
                  <td className="py-2.5 px-3 text-end font-mono tabular-nums">{o.hours}h</td>
                  <td className="py-2.5 px-3 text-end font-mono tabular-nums">{o.multiplier}x</td>
                  <td className="py-2.5 px-3">{o.reason}</td>
                  <td className="py-2.5 px-3 font-semibold">{o.status}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// 14. Payroll View
export const PayrollView: React.FC = () => {
  const { t, lang } = useI18n();
  const {
    db,
    currentUser,
    currentEmployee,
    hrCapabilities,
    recordSecurityAudit,
    generatePayrollRun,
    approveAndPayPayroll,
    hasPermission,
    isBiometricStepUpUnlocked,
    biometricStepUpSecondsLeft,
    requestBiometricStepUp,
    lockBiometricStepUp,
  } = useHrms();
  const canViewPayroll = hrCapabilities.canViewSalary || hasPermission('payroll', 'view');
  const canCreate = hasPermission('payroll', 'create');
  const canApprove = hasPermission('payroll', 'approve');
  const scopedEmployees = useMemo(
    () =>
      filterEmployeesForActor({
        employees: db.employees,
        actor: currentUser,
        actorEmployee: currentEmployee,
        roles: db.roles,
        overrides: db.userPermissionOverrides,
      }),
    [db.employees, currentUser, currentEmployee, db.roles, db.userPermissionOverrides]
  );
  const scopedRuns = useMemo(
    () =>
      filterPayrollRunsForActor(
        db.payrollRuns,
        currentUser,
        db.roles,
        db.userPermissionOverrides
      ),
    [db.payrollRuns, currentUser, db.roles, db.userPermissionOverrides]
  );

  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [selectedRunId, setSelectedRunId] = useState<string>(scopedRuns[0]?.id || '');
  const [msg, setMsg] = useState<string | null>(null);

  if (!canViewPayroll) {
    return (
      <div className="p-6 rounded-xl border border-red-200 dark:border-red-900 bg-red-50/70 dark:bg-red-950/30 text-xs text-red-800 dark:text-red-200 flex items-center gap-3">
        <Lock className="w-5 h-5 shrink-0" />
        <div>
          <p className="font-bold">
            {t('الوصول إلى بيانات الرواتب محظور', 'Access to Payroll & Salary Data Restricted')}
          </p>
          <p className="mt-1">
            {t(
              'لا يملك حسابك صلاحية الاطلاع على الرواتب والمستحقات المالية.',
              'Your account does not hold explicit salary/payroll viewing permission.'
            )}
          </p>
        </div>
      </div>
    );
  }

  const selectedRun = scopedRuns.find((p) => p.id === selectedRunId) || scopedRuns[0];
  const maskSar = (amount: number, prefix = '') =>
    isBiometricStepUpUnlocked ? `${prefix}${amount.toLocaleString()}` : '••••••';

  const handleUnlockSalaries = async () => {
    const ok = await requestBiometricStepUp({
      action: 'salary_view',
      titleAr: 'كشف بيانات الرواتب والمستحقات المالية',
      titleEn: 'Reveal Salary & Payroll Breakdown',
      descriptionAr:
        'بيانات الرواتب والبدلات والاستقطاعات مصنفة سرية. يرجى التحقق ببصمة الجهاز لعرض القيم الفعلية.',
      descriptionEn:
        'Salary, allowance, and deduction figures are classified. Verify your device biometric to reveal amounts.',
    });
    if (!ok) {
      setMsg(t('تم إلغاء التحقق البيومتري؛ تبقى بيانات الرواتب محجوبة.', 'Biometric verification cancelled; salaries remain masked.'));
    } else {
      recordSecurityAudit({
        action: 'view_sensitive_salary',
        entity: 'payroll',
        entityId: selectedRun?.id || 'personal',
        outcome: 'allowed',
        detailsAr: 'تم كشف بيانات الرواتب والمستحقات بعد اجتياز التحقق البيومتري',
        detailsEn: 'Unlocked sensitive salary breakdown after biometric verification',
      });
    }
  };

  const handleGenerate = async () => {
    const ok = await requestBiometricStepUp({
      action: 'payroll_approve',
      titleAr: 'توليد مسير رواتب جديد',
      titleEn: 'Generate Monthly Payroll Run',
      descriptionAr: `يرجى تأكيد الهوية ببصمة الجهاز لتوليد مسير رواتب شهر ${month}.`,
      descriptionEn: `Verify your device biometric to generate the payroll run for ${month}.`,
    });
    if (!ok) {
      setMsg(t('يتطلب توليد مسير الرواتب اجتياز التحقق البيومتري.', 'Biometric step-up verification is required to generate payroll.'));
      return;
    }
    const res = generatePayrollRun(month);
    setMsg(t(res.messageAr, res.messageEn));
  };

  const handlePay = async (id: string) => {
    const ok = await requestBiometricStepUp({
      action: 'payroll_approve',
      titleAr: 'اعتماد وصرف مسير الرواتب النهائي',
      titleEn: 'Approve & Disburse Final Payroll',
      descriptionAr:
        'إجراء مالي حرج: اعتماد وصرف الرواتب وترحيل أقساط السلف يتطلب التحقق بالبصمة.',
      descriptionEn:
        'Critical financial action: approving payroll disbursement and deducting advance installments requires biometric verification.',
    });
    if (!ok) {
      setMsg(t('تم إيقاف صرف الرواتب لعدم اكتمال التحقق البيومتري.', 'Payroll disbursement blocked until biometric verification succeeds.'));
      return;
    }
    const res = approveAndPayPayroll(id);
    setMsg(t(res.messageAr, res.messageEn));
  };

  return (
    <div className="space-y-5">
      <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <DollarSign className="w-5 h-5 text-teal-700 dark:text-teal-400" />
          <div>
            <h3 className="text-sm font-semibold">{t('توليد وصرف مسيرات الرواتب', 'Payroll Generation & Disbursement')}</h3>
            <p className="text-xs text-slate-500">
              {t(
                'صافي الراتب = الأساسي + البدلات + الإضافي المعتمد - أقساط السلف المستحقة.',
                'Net = Base + Allowances + Approved Overtime - Active Advance Installments.'
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {db.settings.biometricStepUpRequired !== false && (
            !isBiometricStepUpUnlocked ? (
              <button
                type="button"
                onClick={handleUnlockSalaries}
                className="px-3.5 py-2 rounded-lg border border-amber-400 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/40 text-amber-900 dark:text-amber-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Fingerprint className="w-4 h-4" />
                {t('التحقق بالبصمة لعرض الرواتب', 'Verify Biometric to View Salaries')}
              </button>
            ) : (
              <button
                type="button"
                onClick={lockBiometricStepUp}
                className="px-3 py-2 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {t('الرواتب مكشوفة', 'Unlocked')} ({Math.floor(biometricStepUpSecondsLeft / 60)}:
                  {String(biometricStepUpSecondsLeft % 60).padStart(2, '0')})
                </span>
                <Lock className="w-3.5 h-3.5" />
              </button>
            )
          )}

          {canCreate && (
            <>
              <input
                type="month"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                className="px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <button
                type="button"
                onClick={handleGenerate}
                className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                {t('توليد مسير الشهر', 'Generate Payroll')}
              </button>
            </>
          )}
        </div>
      </div>

      {!isBiometricStepUpUnlocked && db.settings.biometricStepUpRequired !== false && (
        <div className="p-4 rounded-lg border border-amber-300 dark:border-amber-900 bg-amber-50/80 dark:bg-amber-950/25 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5 text-amber-900 dark:text-amber-200">
            <Lock className="w-4 h-4 shrink-0" />
            <span>
              {t(
                'تم إخفاء تفاصيل الرواتب والمبالغ المالية مؤقتاً بموجب سياسة الحماية البيومترية (WebAuthn).',
                'Salary figures are masked under Biometric Step-Up Protection (WebAuthn).'
              )}
            </span>
          </div>
          <button
            type="button"
            onClick={handleUnlockSalaries}
            className="px-3.5 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white font-semibold inline-flex items-center gap-1.5 shrink-0"
          >
            <Fingerprint className="w-3.5 h-3.5" />
            {t('كشف الرواتب بالبصمة', 'Unlock with Biometric')}
          </button>
        </div>
      )}

      {msg && (
        <div className="p-3 rounded-lg border border-teal-200 dark:border-teal-900 bg-teal-50 dark:bg-teal-950/30 text-xs text-teal-900 dark:text-teal-200">
          {msg}
        </div>
      )}

      {/* Runs List */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {scopedRuns.map((run) => (
          <div
            key={run.id}
            onClick={() => setSelectedRunId(run.id)}
            className={`p-4 rounded-lg border cursor-pointer transition-colors bg-white dark:bg-slate-900 ${
              selectedRun?.id === run.id
                ? 'border-teal-600'
                : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-sm font-bold">{run.month}</span>
              <span
                className={`text-xs font-semibold ${
                  run.status === 'paid'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {run.status === 'paid' ? t('مصروف (paid)', 'Paid') : t('مسودة (draft)', 'Draft')}
              </span>
            </div>
            <p className="mt-2 text-lg font-bold tabular-nums font-mono">
              {maskSar(run.totalNet)} <span className="text-xs font-normal text-slate-500">SAR</span>
            </p>
            <p className="text-xs text-slate-500 mt-1 tabular-nums">
              {run.employeeCount} {t('موظف', 'staff')} · {t('استرداد سلف:', 'Advances:')}{' '}
              <span className="font-mono">{maskSar(run.totalAdvanceRecovered)}</span>
            </p>
            {canApprove && run.status === 'draft' && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void handlePay(run.id);
                }}
                className="mt-3 w-full py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Fingerprint className="w-3.5 h-3.5" />
                {t('اعتماد وصرف المسير وخصم السلف', 'Approve, Pay & Deduct Advances')}
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Selected Run Items */}
      {selectedRun && (
        <div className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 overflow-x-auto">
          <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h4 className="text-sm font-semibold">
              {t(`تفاصيل مسير ${selectedRun.month}`, `Payroll Breakdown — ${selectedRun.month}`)}
            </h4>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {selectedRun.items.length} {t('سجل', 'rows')}
            </span>
          </div>
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60">
              <tr>
                <th className="py-2.5 px-3 text-start">{t('الفرد', 'Personnel')}</th>
                <th className="py-2.5 px-3 text-end">{t('الأساسي', 'Base')}</th>
                <th className="py-2.5 px-3 text-end">{t('البدلات', 'Allowances')}</th>
                <th className="py-2.5 px-3 text-end">{t('الإضافي', 'Overtime')}</th>
                <th className="py-2.5 px-3 text-end">{t('قسط السلفة', 'Advance')}</th>
                <th className="py-2.5 px-3 text-end">{t('الصافي', 'Net Salary')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {selectedRun.items.map((item) => {
                const emp = scopedEmployees.find((e) => e.id === item.employeeId);
                return (
                  <tr key={item.id}>
                    <td className="py-2.5 px-3 font-medium">
                      {emp ? (lang === 'ar' ? emp.fullNameAr : emp.fullNameEn) : item.employeeId}
                    </td>
                    <td className="py-2.5 px-3 text-end font-mono tabular-nums">
                      {maskSar(item.baseSalary)}
                    </td>
                    <td className="py-2.5 px-3 text-end font-mono tabular-nums">
                      {maskSar(item.allowances)}
                    </td>
                    <td className="py-2.5 px-3 text-end font-mono tabular-nums text-teal-700 dark:text-teal-400">
                      {maskSar(item.overtimePay, '+')}
                    </td>
                    <td className="py-2.5 px-3 text-end font-mono tabular-nums text-red-700 dark:text-red-400">
                      {maskSar(item.advanceDeduction, '-')}
                    </td>
                    <td className="py-2.5 px-3 text-end font-mono tabular-nums font-bold">
                      {maskSar(item.netSalary)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

// 15. Advances & Installments View
export const AdvancesView: React.FC = () => {
  const { t, lang } = useI18n();
  const { db, currentUser, currentEmployee, submitAdvanceRequest } = useHrms();
  const isEmployeeOnly = isRegularEmployeeRole(currentUser?.roleCode);
  const scopedEmployees = useMemo(
    () =>
      filterEmployeesForActor({
        employees: db.employees,
        actor: currentUser,
        actorEmployee: currentEmployee,
        roles: db.roles,
        overrides: db.userPermissionOverrides,
      }),
    [db.employees, currentUser, currentEmployee, db.roles, db.userPermissionOverrides]
  );
  const allowedEmpIds = useMemo(() => new Set(scopedEmployees.map((e) => e.id)), [scopedEmployees]);
  const scopedAdvances = useMemo(
    () => filterAdvancesForActor(db.advances, allowedEmpIds, currentUser),
    [db.advances, allowedEmpIds, currentUser]
  );

  const [empId, setEmpId] = useState(currentEmployee?.id || scopedEmployees[0]?.id || '');
  const [amount, setAmount] = useState(3000);
  const [installmentsCount, setInstallmentsCount] = useState(3);
  const [reason, setReason] = useState('');

  const activeEmpId = isEmployeeOnly ? currentEmployee?.id || '' : empId;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitAdvanceRequest({
      employeeId: activeEmpId,
      amount: Number(amount),
      installmentsCount: Number(installmentsCount),
      reason,
    });
    setReason('');
  };

  return (
    <div className="space-y-5">
      <form
        onSubmit={handleSubmit}
        className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 grid grid-cols-1 sm:grid-cols-5 gap-3"
      >
        {isEmployeeOnly ? (
          <div className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-medium flex items-center">
            {currentEmployee
              ? lang === 'ar'
                ? currentEmployee.fullNameAr
                : currentEmployee.fullNameEn
              : t('حسابي الشخصي', 'My Account')}
          </div>
        ) : (
          <select
            value={activeEmpId}
            onChange={(e) => setEmpId(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            {scopedEmployees.map((e) => (
              <option key={e.id} value={e.id}>
                {lang === 'ar' ? e.fullNameAr : e.fullNameEn}
              </option>
            ))}
          </select>
        )}
        <input
          type="number"
          min={500}
          step={100}
          value={amount}
          onChange={(e) => setAmount(Number(e.target.value))}
          placeholder={t('المبلغ', 'Amount')}
          className="px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
        />
        <input
          type="number"
          min={1}
          max={24}
          value={installmentsCount}
          onChange={(e) => setInstallmentsCount(Number(e.target.value))}
          placeholder={t('الأقساط', 'Installments')}
          className="px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
        />
        <input
          required
          placeholder={t('سبب السلفة', 'Advance Reason')}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
        />
        <button
          type="submit"
          className="py-2 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
        >
          {t('طلب سلفة مالية', 'Request Advance')}
        </button>
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {scopedAdvances.map((adv) => {
          const emp = scopedEmployees.find((e) => e.id === adv.employeeId);
          const paidCount = adv.installments.filter((i) => i.isPaid).length;
          return (
            <div
              key={adv.id}
              className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                  <div>
                    <p className="text-sm font-semibold">
                      {emp ? (lang === 'ar' ? emp.fullNameAr : emp.fullNameEn) : adv.employeeId}
                    </p>
                    <p className="text-xs text-slate-500">{adv.reason}</p>
                  </div>
                </div>
                <span className="text-xs font-semibold">{adv.status}</span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs pt-2 border-t border-slate-200 dark:border-slate-800 tabular-nums">
                <div>
                  <span className="text-slate-500 block">{t('إجمالي السلفة', 'Total')}</span>
                  <span className="font-mono font-semibold">{adv.amount.toLocaleString()}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">{t('المسدد', 'Paid')}</span>
                  <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                    {adv.paidAmount.toLocaleString()} ({paidCount}/{adv.installmentsCount})
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">{t('المتبقي', 'Remaining')}</span>
                  <span className="font-mono font-semibold text-amber-700 dark:text-amber-400">
                    {adv.remainingAmount.toLocaleString()}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// 16. Unified Approval Center View
export const ApprovalsView: React.FC = () => {
  const { t, lang } = useI18n();
  const {
    db,
    currentUser,
    currentEmployee,
    decideApproval,
    hasPermission,
    isBiometricStepUpUnlocked,
    biometricStepUpSecondsLeft,
    requestBiometricStepUp,
    lockBiometricStepUp,
  } = useHrms();
  const isEmployeeOnly = isRegularEmployeeRole(currentUser?.roleCode);
  const canApprove = !isEmployeeOnly && hasPermission('approvals', 'approve');
  const scopedEmployees = useMemo(
    () =>
      filterEmployeesForActor({
        employees: db.employees,
        actor: currentUser,
        actorEmployee: currentEmployee,
        roles: db.roles,
        overrides: db.userPermissionOverrides,
      }),
    [db.employees, currentUser, currentEmployee, db.roles, db.userPermissionOverrides]
  );
  const allowedEmpIds = useMemo(
    () =>
      getAllowedEmployeeIdSet({
        employees: db.employees,
        actor: currentUser,
        actorEmployee: currentEmployee,
        roles: db.roles,
        overrides: db.userPermissionOverrides,
      }),
    [db.employees, currentUser, currentEmployee, db.roles, db.userPermissionOverrides]
  );
  const scopedApprovals = useMemo(
    () => filterApprovalsForActor(db.approvals, allowedEmpIds, currentUser),
    [db.approvals, allowedEmpIds, currentUser]
  );
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('pending');
  const [approvalMsg, setApprovalMsg] = useState<string | null>(null);

  const items = scopedApprovals.filter((a) => (filter === 'all' ? true : a.status === filter));

  const handleBiometricDecision = async (
    ticketId: string,
    entityType: string,
    titleLabel: string,
    decision: 'approved' | 'rejected'
  ) => {
    const isLeave = entityType === 'leave';
    const actionLabelAr =
      decision === 'approved'
        ? isLeave
          ? 'اعتماد طلب الإجازة'
          : 'اعتماد الطلب الإداري'
        : isLeave
        ? 'رفض طلب الإجازة'
        : 'رفض الطلب الإداري';
    const actionLabelEn =
      decision === 'approved'
        ? isLeave
          ? 'Approve Leave Request'
          : 'Approve Request'
        : isLeave
        ? 'Reject Leave Request'
        : 'Reject Request';

    const ok = await requestBiometricStepUp({
      action: 'leave_approve',
      titleAr: `${actionLabelAr}: ${titleLabel}`,
      titleEn: `${actionLabelEn}: ${titleLabel}`,
      descriptionAr:
        'تتطلب قرارات الموافقة والرفض للإجازات والسلف والمستحقات التحقق الإضافي ببصمة الجهاز (WebAuthn).',
      descriptionEn:
        'Approving or rejecting leave, advance, overtime, or device requests requires device biometric step-up verification.',
    });
    if (!ok) {
      setApprovalMsg(
        t(
          'لم يكتمل التحقق البيومتري — تم إلغاء تنفيذ القرار.',
          'Biometric step-up verification was cancelled — decision not recorded.'
        )
      );
      return;
    }

    const res = decideApproval(ticketId, decision);
    setApprovalMsg(t(res.messageAr, res.messageEn));
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          {(['pending', 'approved', 'rejected', 'all'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                filter === f
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {f === 'pending'
                ? t('المعلقة', 'Pending')
                : f === 'approved'
                ? t('المعتمدة', 'Approved')
                : f === 'rejected'
                ? t('المرفوضة', 'Rejected')
                : t('الكل', 'All')}
            </button>
          ))}
        </div>

        {db.settings.biometricStepUpRequired !== false && (
          <div className="flex items-center gap-2 text-xs">
            {isBiometricStepUpUnlocked ? (
              <button
                type="button"
                onClick={lockBiometricStepUp}
                className="px-3 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 font-semibold inline-flex items-center gap-1.5"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>
                  {t('تحقق البصمة نشط', 'Biometric Verified')} (
                  {Math.floor(biometricStepUpSecondsLeft / 60)}:
                  {String(biometricStepUpSecondsLeft % 60).padStart(2, '0')})
                </span>
                <Lock className="w-3 h-3" />
              </button>
            ) : (
              <span className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 font-medium inline-flex items-center gap-1.5">
                <Fingerprint className="w-3.5 h-3.5" />
                {t('يتطلب بصمة الجهاز عند الاعتماد', 'Biometric step-up enforced on approval')}
              </span>
            )}
          </div>
        )}
      </div>

      {approvalMsg && (
        <div className="p-3 rounded-lg border border-teal-200 dark:border-teal-900 bg-teal-50 dark:bg-teal-950/30 text-xs text-teal-900 dark:text-teal-200">
          {approvalMsg}
        </div>
      )}

      <div className="space-y-3">
        {items.map((ticket) => {
          const emp = scopedEmployees.find((e) => e.id === ticket.requesterEmployeeId);
          return (
            <div
              key={ticket.id}
              className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-4"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <Inbox className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                  <span className="font-mono">{ticket.entityType}</span>
                  <span>·</span>
                  <span>{emp ? (lang === 'ar' ? emp.fullNameAr : emp.fullNameEn) : ''}</span>
                  <span>·</span>
                  <span className="font-mono tabular-nums">{ticket.createdAt.slice(0, 10)}</span>
                </div>
                <h4 className="text-sm font-semibold">
                  {lang === 'ar' ? ticket.titleAr : ticket.titleEn}
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {lang === 'ar' ? ticket.summaryAr : ticket.summaryEn}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {ticket.status === 'pending' && canApprove ? (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        void handleBiometricDecision(
                          ticket.id,
                          ticket.entityType,
                          lang === 'ar' ? ticket.titleAr : ticket.titleEn,
                          'approved'
                        )
                      }
                      className="px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {t('اعتماد', 'Approve')}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void handleBiometricDecision(
                          ticket.id,
                          ticket.entityType,
                          lang === 'ar' ? ticket.titleAr : ticket.titleEn,
                          'rejected'
                        )
                      }
                      className="px-3.5 py-2 rounded-lg border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      {t('رفض', 'Reject')}
                    </button>
                  </>
                ) : (
                  <span className="text-xs font-semibold inline-flex items-center gap-1 text-slate-600 dark:text-slate-300">
                    <Clock3 className="w-3.5 h-3.5" />
                    {ticket.status}
                  </span>
                )}
              </div>
            </div>
          );
        })}

        {items.length === 0 && (
          <div className="p-8 text-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-500">
            {t('لا توجد تذاكر في هذا التصنيف.', 'No approval tickets in this filter.')}
          </div>
        )}
      </div>
    </div>
  );
};
