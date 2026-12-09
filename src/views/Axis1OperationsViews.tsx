import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarClock,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Crosshair,
  Download,
  FileCheck2,
  MapPin,
  Printer,
  RefreshCw,
  ScanFace,
  ShieldAlert,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  AttendanceTrendChart,
  DepartmentWorkforceChart,
  GeoPresenceBarChart,
  LeaveStatusDonutChart,
  PeriodComparisonChart,
  PeriodComparisonItem,
} from '../components/DashboardCharts';
import { EmployeeAvatar } from '../components/EmployeeAvatar';
import { GoogleEarthMap } from '../components/GoogleEarthMap';
import {
  getMonthDateBounds,
  MonthlyAttendanceLeavePdfReport,
  triggerPrintPdf,
} from '../components/MonthlyAttendanceLeavePdfReport';
import { useI18n } from '../contexts/I18nContext';
import { useHrms, isNotificationVisibleToUser } from '../store/hrmsStore';
import { FaceVerificationResult, ModuleKey, PunchType, RollCallPeriod } from '../types/hrms';
import { downloadCsvWithBom } from '../utils/csvExport';
import { haversineDistanceMeters, simulateCoordinateAround } from '../utils/haversine';
import {
  filterApprovalsForActor,
  filterAttendanceForActor,
  filterDepartmentsForActor,
  filterEmployeesForActor,
  filterLeaveBalancesForActor,
  filterLeaveRequestsForActor,
  filterPhotosForActor,
  filterRollCallRecordsForActor,
  filterRollCallSessionsForActor,
  filterSitesForActor,
  isGlobalHrReaderRole,
  isRegularEmployeeRole,
} from '../utils/rbac';
import { calculateRollCallMetrics, getPeriodSchedule } from '../utils/rollCallEngine';
import { VerificationPhase, verifySelfieAgainstProfile } from '../utils/selfieVerification';

// 1. Dashboard View
export const DashboardView: React.FC<{
  onNavigate?: (module: ModuleKey) => void;
}> = ({ onNavigate }) => {
  const { t, lang } = useI18n();
  const { db, currentUser, currentEmployee, hrCapabilities, hasPermission } = useHrms();
  const [branchFilter, setBranchFilter] = useState<string>('all');
  const [opsTab, setOpsTab] = useState<'attendance' | 'pending_leaves'>('attendance');

  const today = new Date().toISOString().slice(0, 10);
  const isEmployeeOnly = isRegularEmployeeRole(currentUser?.roleCode);
  const isGlobalReader = isGlobalHrReaderRole(currentUser?.roleCode);
  const effectiveBranchFilter = isGlobalReader ? branchFilter : 'all';

  const canManageEmployees = hrCapabilities.canViewEmployees && !isEmployeeOnly;
  const canViewLeaves = hasPermission('leaves', 'view');
  const canViewAttendance = hasPermission('attendance_log', 'view');

  // Strict RBAC-scoped base datasets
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

  const rbacAllowedIds = useMemo(
    () => new Set(rbacEmployees.map((e) => e.id)),
    [rbacEmployees]
  );

  const rbacLocations = useMemo(
    () => filterSitesForActor(db.workLocations, currentUser, currentEmployee),
    [db.workLocations, currentUser, currentEmployee]
  );

  const rbacDepartments = useMemo(
    () => filterDepartmentsForActor(db.departments, currentUser, currentEmployee),
    [db.departments, currentUser, currentEmployee]
  );

  const rbacAttendance = useMemo(
    () => filterAttendanceForActor(db.attendanceRecords, rbacAllowedIds, currentUser),
    [db.attendanceRecords, rbacAllowedIds, currentUser]
  );

  const rbacLeaveRequests = useMemo(
    () => filterLeaveRequestsForActor(db.leaveRequests, rbacAllowedIds, currentUser),
    [db.leaveRequests, rbacAllowedIds, currentUser]
  );

  const rbacLeaveBalances = useMemo(
    () => filterLeaveBalancesForActor(db.leaveBalances, rbacAllowedIds, currentUser),
    [db.leaveBalances, rbacAllowedIds, currentUser]
  );

  const rbacApprovals = useMemo(
    () => filterApprovalsForActor(db.approvals, rbacAllowedIds, currentUser),
    [db.approvals, rbacAllowedIds, currentUser]
  );

  const rbacRollCallSessions = useMemo(
    () => filterRollCallSessionsForActor(db.rollCallSessions || [], currentUser, currentEmployee),
    [db.rollCallSessions, currentUser, currentEmployee]
  );

  const rbacRollCallRecords = useMemo(
    () => filterRollCallRecordsForActor(db.rollCallRecords || [], rbacAllowedIds, currentUser),
    [db.rollCallRecords, rbacAllowedIds, currentUser]
  );

  const personalUnreadNotifications = useMemo(
    () =>
      db.notifications.filter(
        (n) => !n.isRead && isNotificationVisibleToUser(n, currentUser, currentEmployee)
      ),
    [db.notifications, currentUser, currentEmployee]
  );

  // Branch-scoped datasets (branch filter applies only for global readers)
  const filteredEmployees = useMemo(
    () =>
      effectiveBranchFilter === 'all'
        ? rbacEmployees
        : rbacEmployees.filter((e) => e.branchId === effectiveBranchFilter),
    [rbacEmployees, effectiveBranchFilter]
  );

  const filteredEmployeeIds = useMemo(
    () => new Set(filteredEmployees.map((e) => e.id)),
    [filteredEmployees]
  );

  const filteredLocations = useMemo(
    () =>
      effectiveBranchFilter === 'all'
        ? rbacLocations
        : rbacLocations.filter((l) => l.branchId === effectiveBranchFilter),
    [rbacLocations, effectiveBranchFilter]
  );

  const filteredDepartments = useMemo(
    () =>
      effectiveBranchFilter === 'all'
        ? rbacDepartments
        : rbacDepartments.filter((d) => d.branchId === effectiveBranchFilter),
    [rbacDepartments, effectiveBranchFilter]
  );

  const filteredAttendance = useMemo(
    () => rbacAttendance.filter((r) => filteredEmployeeIds.has(r.employeeId)),
    [rbacAttendance, filteredEmployeeIds]
  );

  const filteredLeaveRequests = useMemo(
    () => rbacLeaveRequests.filter((lr) => filteredEmployeeIds.has(lr.employeeId)),
    [rbacLeaveRequests, filteredEmployeeIds]
  );

  // Workforce status breakdown
  const totalPersonnel = filteredEmployees.length;
  const activeCount = filteredEmployees.filter((e) => e.status === 'active').length;
  const onLeaveCount = filteredEmployees.filter((e) => e.status === 'on_leave').length;
  const suspendedCount = filteredEmployees.filter((e) => e.status === 'suspended').length;
  const syncedPhotosCount = filteredEmployees.filter((e) => Boolean(e.photoUrl)).length;

  // Currently present employees today based on latest accepted geo-punch
  const todayRecords = useMemo(
    () => filteredAttendance.filter((r) => r.attendanceDate === today),
    [filteredAttendance, today]
  );

  const currentGeoPresenceMap = useMemo(() => {
    const sorted = [...todayRecords]
      .filter((r) => r.status === 'accepted')
      .sort((a, b) => a.punchedAt.localeCompare(b.punchedAt));

    const latestByEmployee = new Map<
      string,
      { employeeId: string; workLocationId: string; punchType: PunchType; punchedAt: string }
    >();
    for (const rec of sorted) {
      latestByEmployee.set(rec.employeeId, {
        employeeId: rec.employeeId,
        workLocationId: rec.workLocationId,
        punchType: rec.punchType,
        punchedAt: rec.punchedAt,
      });
    }

    const activeCheckedIn = new Map<string, string>();
    for (const [empId, info] of latestByEmployee.entries()) {
      if (info.punchType === 'check_in') {
        activeCheckedIn.set(empId, info.workLocationId);
      }
    }
    return activeCheckedIn;
  }, [todayRecords]);

  const currentlyPresentCount = currentGeoPresenceMap.size;
  const presentShareOfActive =
    activeCount > 0 ? Math.round((currentlyPresentCount / activeCount) * 100) : 0;

  const acceptedToday = todayRecords.filter((r) => r.status === 'accepted').length;
  const rejectedToday = todayRecords.filter((r) => r.status === 'rejected').length;

  // Leave status metrics
  const pendingLeavesList = useMemo(
    () => filteredLeaveRequests.filter((l) => l.status === 'pending'),
    [filteredLeaveRequests]
  );
  const approvedLeavesList = useMemo(
    () => filteredLeaveRequests.filter((l) => l.status === 'approved'),
    [filteredLeaveRequests]
  );
  const rejectedLeavesList = useMemo(
    () => filteredLeaveRequests.filter((l) => l.status === 'rejected'),
    [filteredLeaveRequests]
  );
  const pendingLeaveDays = pendingLeavesList.reduce((s, l) => s + l.totalDays, 0);

  const pendingApprovalsCount = rbacApprovals.filter((a) => a.status === 'pending').length;

  // Geo-Presence chart items per Work Location
  const geoChartItems = useMemo(() => {
    return filteredLocations.map((loc) => {
      const br = db.branches.find((b) => b.id === loc.branchId);
      const assignedAtSite = filteredEmployees.filter((e) => e.workLocationId === loc.id).length;
      const presentEmpIds: string[] = [];
      for (const [empId, locId] of currentGeoPresenceMap.entries()) {
        if (locId === loc.id) presentEmpIds.push(empId);
      }
      const presentNames = presentEmpIds.map((id) => {
        const emp = db.employees.find((e) => e.id === id);
        return emp ? (lang === 'ar' ? emp.fullNameAr : emp.fullNameEn) : id;
      });
      const rejectedAtSite = todayRecords.filter(
        (r) => r.workLocationId === loc.id && r.status === 'rejected'
      ).length;

      return {
        id: loc.id,
        label: lang === 'ar' ? loc.nameAr : loc.nameEn,
        subLabel: br ? (lang === 'ar' ? br.nameAr : br.nameEn) : undefined,
        radiusMeters: loc.radiusMeters,
        presentCount: presentEmpIds.length,
        assignedCount: assignedAtSite,
        rejectedCount: rejectedAtSite,
        presentNames,
      };
    });
  }, [filteredLocations, db.branches, db.employees, filteredEmployees, currentGeoPresenceMap, todayRecords, lang]);

  const activeSitesCovered = geoChartItems.filter((g) => g.presentCount > 0).length;

  // Leave Donut chart segments
  const leaveSegments = useMemo(
    () => [
      {
        key: 'pending' as const,
        label: t('إجازات معلقة', 'Pending Leaves'),
        count: pendingLeavesList.length,
        days: pendingLeaveDays,
        color: '#D97706',
      },
      {
        key: 'approved' as const,
        label: t('إجازات معتمدة', 'Approved Leaves'),
        count: approvedLeavesList.length,
        days: approvedLeavesList.reduce((s, l) => s + l.totalDays, 0),
        color: '#16A34A',
      },
      {
        key: 'rejected' as const,
        label: t('إجازات مرفوضة', 'Rejected Leaves'),
        count: rejectedLeavesList.length,
        days: rejectedLeavesList.reduce((s, l) => s + l.totalDays, 0),
        color: '#DC2626',
      },
    ],
    [t, pendingLeavesList, pendingLeaveDays, approvedLeavesList, rejectedLeavesList]
  );

  // Pending leaves grouped by leave type
  const pendingByLeaveType = useMemo(() => {
    return db.leaveTypes
      .map((lt) => {
        const matched = pendingLeavesList.filter((l) => l.leaveTypeId === lt.id);
        return {
          id: lt.id,
          name: lang === 'ar' ? lt.nameAr : lt.nameEn,
          count: matched.length,
          days: matched.reduce((s, l) => s + l.totalDays, 0),
        };
      })
      .filter((x) => x.count > 0);
  }, [db.leaveTypes, pendingLeavesList, lang]);

  // Department workforce composition chart
  const departmentStackItems = useMemo(() => {
    return filteredDepartments.map((dept) => {
      const deptEmps = filteredEmployees.filter((e) => e.departmentId === dept.id);
      const present = deptEmps.filter((e) => currentGeoPresenceMap.has(e.id)).length;
      const activeNotPunched = deptEmps.filter(
        (e) => e.status === 'active' && !currentGeoPresenceMap.has(e.id)
      ).length;
      const onLeaveOrSuspended = deptEmps.filter((e) => e.status !== 'active').length;

      return {
        id: dept.id,
        code: dept.code,
        name: lang === 'ar' ? dept.nameAr : dept.nameEn,
        present,
        activeNotPunched,
        onLeaveOrSuspended,
      };
    });
  }, [filteredDepartments, filteredEmployees, currentGeoPresenceMap, lang]);

  // Last 7 days attendance trend
  const trendDays = useMemo(() => {
    const arr = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const iso = d.toISOString().slice(0, 10);
      const dayRecs = filteredAttendance.filter((r) => r.attendanceDate === iso);
      arr.push({
        date: iso,
        shortLabel: iso.slice(5),
        accepted: dayRecs.filter((r) => r.status === 'accepted').length,
        rejected: dayRecs.filter((r) => r.status === 'rejected').length,
      });
    }
    return arr;
  }, [filteredAttendance]);

  // Supervisor / GPS quality metrics
  const batchToday = todayRecords.filter((r) => r.isBatch).length;
  const avgAccuracy = todayRecords.length
    ? Math.round(
        (todayRecords.reduce((s, r) => s + r.gpsAccuracyMeters, 0) / todayRecords.length) * 10
      ) / 10
    : 0;
  const avgDistance = todayRecords.length
    ? Math.round(
        (todayRecords.reduce((s, r) => s + r.distanceMeters, 0) / todayRecords.length) * 10
      ) / 10
    : 0;
  const onTimeRatio = todayRecords.length
    ? Math.round(
        (todayRecords.filter((r) => r.isOnTime && r.status === 'accepted').length /
          todayRecords.length) *
          100
      )
    : 100;

  // Daily 3-Period Roll-Call Metrics
  const scopedRollCallSessions = useMemo(() => {
    const locIds = new Set(filteredLocations.map((l) => l.id));
    return rbacRollCallSessions.filter(
      (s) => effectiveBranchFilter === 'all' || locIds.has(s.siteId)
    );
  }, [rbacRollCallSessions, filteredLocations, effectiveBranchFilter]);

  const scopedRollCallRecords = useMemo(() => {
    const sessIds = new Set(scopedRollCallSessions.map((s) => s.id));
    return rbacRollCallRecords.filter(
      (r) =>
        filteredEmployeeIds.has(r.employeeId) &&
        (effectiveBranchFilter === 'all' || sessIds.has(r.sessionId))
    );
  }, [rbacRollCallRecords, scopedRollCallSessions, filteredEmployeeIds, effectiveBranchFilter]);

  const rollCallSummary = useMemo(
    () => calculateRollCallMetrics(scopedRollCallRecords),
    [scopedRollCallRecords]
  );

  const openRollCallSessionsCount = scopedRollCallSessions.filter(
    (s) => s.workflowStatus === 'DRAFT' || s.workflowStatus === 'REJECTED'
  ).length;
  const pendingApprovalSessionsCount = scopedRollCallSessions.filter(
    (s) => s.workflowStatus === 'SUBMITTED' || s.workflowStatus === 'UNDER_REVIEW'
  ).length;

  const periodComparisonItems: PeriodComparisonItem[] = useMemo(() => {
    const periods: RollCallPeriod[] = ['morning', 'evening', 'night'];
    return periods.map((p) => {
      const sched = getPeriodSchedule(p, db.settings.periodSchedules);
      const recs = scopedRollCallRecords.filter((r) => r.period === p);
      const m = calculateRollCallMetrics(recs);
      return {
        period: p,
        label: lang === 'ar' ? sched.labelAr : sched.labelEn,
        timeRange: `${sched.startTime} - ${sched.endTime}`,
        present: m.present,
        absent: m.absent,
        leaveOrSick: m.leave + m.sick,
        notRecorded: m.notRecorded,
        attendancePercent: m.attendancePercentOverCompleted,
      };
    });
  }, [scopedRollCallRecords, db.settings.periodSchedules, lang]);

  const canViewRollCall = hasPermission('rollcall_sessions', 'view');
  const canReviewRollCallSheets = hasPermission('rollcall_review', 'view');

  // Strict Personal Employee Dashboard (zero colleague / unit / payroll leakage)
  if (isEmployeeOnly) {
    const myDept = currentEmployee
      ? db.departments.find((d) => d.id === currentEmployee.departmentId)
      : undefined;
    const mySite = currentEmployee
      ? db.workLocations.find((l) => l.id === currentEmployee.workLocationId)
      : undefined;
    const myAnnualBalance =
      rbacLeaveBalances.find((b) => b.leaveTypeId === 'lt_annual') || rbacLeaveBalances[0];
    const latestTodayPunch = [...todayRecords]
      .sort((a, b) => b.punchedAt.localeCompare(a.punchedAt))[0];

    return (
      <div className="space-y-6">
        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <EmployeeAvatar
              employee={currentEmployee}
              fallbackName={currentUser?.username || 'Employee'}
              size="lg"
              showStatusDot
            />
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-teal-700 dark:text-teal-400">
                {t('لوحة الموظف الشخصية', 'Personal Employee Portal')}
              </p>
              <h2 className="text-base font-bold text-slate-900 dark:text-white truncate">
                {currentEmployee
                  ? lang === 'ar'
                    ? currentEmployee.fullNameAr
                    : currentEmployee.fullNameEn
                  : currentUser?.username}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {currentEmployee && (
                  <>
                    <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                      {currentEmployee.employeeNumber}
                    </span>
                    {' · '}
                    <span>{lang === 'ar' ? currentEmployee.rankAr : currentEmployee.rankEn}</span>
                  </>
                )}
                {myDept && ` · ${lang === 'ar' ? myDept.nameAr : myDept.nameEn}`}
                {mySite && ` · ${lang === 'ar' ? mySite.nameAr : mySite.nameEn}`}
              </p>
            </div>
          </div>

          {onNavigate && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('attendance_self')}
                className="min-h-[38px] px-3.5 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <MapPin className="w-3.5 h-3.5" />
                {t('تسجيل الحضور والانصراف', 'Geo Check-In / Out')}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('leaves')}
                className="min-h-[38px] px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5"
              >
                <CalendarClock className="w-3.5 h-3.5 text-amber-600" />
                {t('طلباتي وإجازاتي', 'My Leaves')}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('profile')}
                className="min-h-[38px] px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5"
              >
                <UserCheck className="w-3.5 h-3.5 text-teal-700" />
                {t('ملفي الشخصي', 'My Profile')}
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t('حالة الحضور اليوم', "Today's Attendance Status")}
            </p>
            <p className="mt-2 text-lg font-bold text-slate-900 dark:text-white">
              {latestTodayPunch
                ? latestTodayPunch.punchType === 'check_in'
                  ? t('مسجل حضور', 'Checked In')
                  : t('مسجل انصراف', 'Checked Out')
                : t('لم يسجل بعد', 'Not Checked In')}
            </p>
            <p className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
              {latestTodayPunch ? `${latestTodayPunch.punchedAt.slice(11, 16)} · ${latestTodayPunch.distanceMeters}m` : today}
            </p>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t('رصيد الإجازات السنوية', 'Annual Leave Balance')}
            </p>
            <p className="mt-2 text-2xl font-bold tabular-nums text-teal-700 dark:text-teal-400">
              {myAnnualBalance?.remainingDays ?? 0}{' '}
              <span className="text-xs font-normal text-slate-500">{t('يوم', 'days')}</span>
            </p>
            <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
              {t('المستخدم:', 'Used:')} {myAnnualBalance?.usedDays ?? 0}
            </p>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t('طلباتي المعلقة', 'My Pending Requests')}
            </p>
            <p className="mt-2 text-2xl font-bold tabular-nums text-amber-700 dark:text-amber-400">
              {pendingLeavesList.length}
            </p>
            <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
              {t('معتمد:', 'Approved:')} {approvedLeavesList.length}
            </p>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t('التنبيهات غير المقروءة', 'Unread Personal Alerts')}
            </p>
            <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
              {personalUnreadNotifications.length}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              {t('إشعارات تخص حسابك فقط', 'Private to your account')}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                {t('سجل حضوري وموقع عملي', 'My Attendance & Assigned Geofence')}
              </h3>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('attendance_log')}
                  className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline"
                >
                  {t('عرض السجل الكامل', 'Full Log')}
                </button>
              )}
            </div>
            <GoogleEarthMap
              locations={mySite ? [mySite] : filteredLocations}
              attendanceRecords={filteredAttendance}
              employees={filteredEmployees}
              heightClass="h-64"
              defaultMode="hybrid"
            />
            <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-56 overflow-y-auto">
              {filteredAttendance.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">
                  {t('لا توجد حركات حضور مسجلة لحسابك بعد.', 'No personal attendance records yet.')}
                </p>
              ) : (
                filteredAttendance.slice(0, 8).map((rec) => {
                  const loc = db.workLocations.find((l) => l.id === rec.workLocationId);
                  return (
                    <div key={rec.id} className="py-2 flex items-center justify-between text-xs gap-2">
                      <div>
                        <p className="font-medium text-slate-900 dark:text-white">
                          {rec.punchType === 'check_in' ? t('حضور', 'Check-In') : t('انصراف', 'Check-Out')} ·{' '}
                          {loc ? (lang === 'ar' ? loc.nameAr : loc.nameEn) : rec.workLocationId}
                        </p>
                        <p className="text-[11px] font-mono text-slate-500">
                          {rec.attendanceDate} · {rec.punchedAt.slice(11, 16)} · {rec.distanceMeters}m
                        </p>
                      </div>
                      <span
                        className={`font-semibold ${
                          rec.status === 'accepted'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-700 dark:text-red-400'
                        }`}
                      >
                        {rec.status === 'accepted' ? t('مقبول', 'Accepted') : t('مرفوض', 'Rejected')}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="lg:col-span-5 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              {t('طلباتي وإشعاراتي الشخصية', 'My Leave Requests & Notifications')}
            </h3>
            <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-52 overflow-y-auto">
              {filteredLeaveRequests.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-500">
                  {t('لم تقم برفع أي طلب إجازة بعد.', 'No personal leave requests submitted.')}
                </p>
              ) : (
                filteredLeaveRequests.slice(0, 5).map((lr) => {
                  const lt = db.leaveTypes.find((x) => x.id === lr.leaveTypeId);
                  return (
                    <div key={lr.id} className="py-2 flex items-center justify-between text-xs gap-2">
                      <div>
                        <p className="font-medium text-slate-900 dark:text-white">
                          {lt ? (lang === 'ar' ? lt.nameAr : lt.nameEn) : lr.leaveTypeId}
                        </p>
                        <p className="text-[11px] font-mono text-slate-500">
                          {lr.startDate} → {lr.endDate} ({lr.totalDays}d)
                        </p>
                      </div>
                      <span
                        className={`font-semibold ${
                          lr.status === 'approved'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : lr.status === 'rejected'
                            ? 'text-red-700 dark:text-red-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {lr.status === 'approved'
                          ? t('معتمد', 'Approved')
                          : lr.status === 'rejected'
                          ? t('مرفوض', 'Rejected')
                          : t('معلق', 'Pending')}
                      </span>
                    </div>
                  );
                })
              )}
            </div>

            {personalUnreadNotifications.length > 0 && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t('أحدث التنبيهات الخاصة بك', 'Recent Personal Alerts')}
                </p>
                {personalUnreadNotifications.slice(0, 3).map((n) => (
                  <div
                    key={n.id}
                    className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 text-xs"
                  >
                    <p className="font-semibold text-slate-900 dark:text-white">
                      {lang === 'ar' ? n.titleAr : n.titleEn}
                    </p>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                      {lang === 'ar' ? n.bodyAr : n.bodyEn}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Toolbar: Scope Filter & Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            {t('لوحة معلومات الموارد البشرية والحضور الجغرافي', 'HR & Geo-Attendance Executive Dashboard')}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {today} · {t(`${filteredLocations.length} مواقع جغرافية نشطة`, `${filteredLocations.length} active geofence sites`)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isGlobalReader && (
            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              aria-label={t('تصفية حسب الفرع', 'Filter by Branch')}
              className="min-h-[38px] px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
            >
              <option value="all">{t('كافة القطاعات والفروع', 'All Branches & Sectors')}</option>
              {db.branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {lang === 'ar' ? b.nameAr : b.nameEn}
                </option>
              ))}
            </select>
          )}

          {canViewLeaves && onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('leaves')}
              className="min-h-[38px] px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <CalendarClock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              {t('إدارة الإجازات', 'Leave Requests')}
              {pendingLeavesList.length > 0 && (
                <span className="font-mono tabular-nums text-amber-700 dark:text-amber-400 font-bold">
                  ({pendingLeavesList.length})
                </span>
              )}
            </button>
          )}
        </div>
      </div>

      {/* 4 Primary HR KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t('إجمالي عدد الأفراد', 'Total Personnel')}
            </p>
            <Users className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {totalPersonnel}
          </p>
          <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            <span className="text-emerald-700 dark:text-emerald-400 font-medium">
              {activeCount} {t('نشط', 'active')}
            </span>
            {' · '}
            <span className="text-amber-700 dark:text-amber-400 font-medium">
              {onLeaveCount} {t('إجازة', 'leave')}
            </span>
            {suspendedCount > 0 && (
              <>
                {' · '}
                <span className="text-red-700 dark:text-red-400 font-medium">
                  {suspendedCount} {t('موقوف', 'suspended')}
                </span>
              </>
            )}
          </p>
        </div>

        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t('الحاضرون حالياً جغرافياً', 'Currently Present (Geo-Verified)')}
            </p>
            <MapPin className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
            {currentlyPresentCount}
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400 ms-1.5">
              ({presentShareOfActive}% {t('من النشطين', 'of active')})
            </span>
          </p>
          <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {t(
              `موزعون على ${activeSitesCovered} من ${filteredLocations.length} مواقع`,
              `Across ${activeSitesCovered} of ${filteredLocations.length} sites`
            )}
          </p>
        </div>

        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t('الإجازات المعلقة', 'Pending Leaves')}
            </p>
            <CalendarClock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-amber-700 dark:text-amber-400">
            {pendingLeavesList.length}
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400 ms-1.5">
              ({pendingLeaveDays} {t('يوم مطلوب', 'days')})
            </span>
          </p>
          <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {t('معتمدة:', 'Approved:')} {approvedLeavesList.length} · {t('مرفوضة:', 'Rejected:')}{' '}
            {rejectedLeavesList.length}
          </p>
        </div>

        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t('الالتزام الجغرافي والموافقات', 'Geofence & Approvals')}
            </p>
            <ShieldAlert className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {onTimeRatio}%
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400 ms-1.5">
              {t('انضباط اليوم', 'on-time')}
            </span>
          </p>
          <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            <span className="text-red-700 dark:text-red-400 font-medium">
              {rejectedToday} {t('رفض جغرافي', 'geo-rejected')}
            </span>
            {' · '}
            <span>
              {pendingApprovalsCount} {t('اعتماد معلق', 'approvals')}
            </span>
          </p>
        </div>
      </div>

      {/* Daily 3-Period Roll-Call Overview & Period Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <ClipboardCheck className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                {t('ملخص التحضير اليومي (الصباحي / المسائي / الليلي)', 'Daily 3-Period Roll-Call Summary')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {t(
                  `نسبة الإكمال: ${rollCallSummary.completionPercent}% (${rollCallSummary.completedCount} من ${rollCallSummary.total} سجل) · الحضور من المكتمل: ${rollCallSummary.attendancePercentOverCompleted}%`,
                  `Completion: ${rollCallSummary.completionPercent}% (${rollCallSummary.completedCount}/${rollCallSummary.total}) · Attendance over completed: ${rollCallSummary.attendancePercentOverCompleted}%`
                )}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {canViewRollCall && onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('rollcall_sessions')}
                  className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap"
                >
                  {t('جلسات التحضير', 'Roll-Call Sessions')}
                </button>
              )}
              {canReviewRollCallSheets && onNavigate && pendingApprovalSessionsCount > 0 && (
                <button
                  type="button"
                  onClick={() => onNavigate('rollcall_review')}
                  className="text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline whitespace-nowrap"
                >
                  {t(`اعتماد (${pendingApprovalSessionsCount})`, `Review (${pendingApprovalSessionsCount})`)}
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40">
              <p className="text-[11px] text-slate-500">{t('إجمالي الحاضرين', 'Roll-Call Present')}</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                {rollCallSummary.present}
              </p>
            </div>
            <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40">
              <p className="text-[11px] text-slate-500">{t('إجمالي الغياب', 'Absent')}</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-red-700 dark:text-red-400">
                {rollCallSummary.absent}
              </p>
            </div>
            <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40">
              <p className="text-[11px] text-slate-500">{t('إجازات / مرضي', 'Leave / Sick')}</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-amber-700 dark:text-amber-400">
                {rollCallSummary.leave} / {rollCallSummary.sick}
              </p>
            </div>
            <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40">
              <p className="text-[11px] text-slate-500">{t('جلسات مفتوحة', 'Open Sessions')}</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                {openRollCallSessionsCount}
              </p>
            </div>
            <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40">
              <p className="text-[11px] text-slate-500">{t('بانتظار الاعتماد', 'Awaiting Approval')}</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-sky-700 dark:text-sky-400">
                {pendingApprovalSessionsCount}
              </p>
            </div>
            <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40">
              <p className="text-[11px] text-slate-500">{t('سجلات غير محضرة', 'Not Recorded')}</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-slate-600 dark:text-slate-300">
                {rollCallSummary.notRecorded}
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <FileCheck2 className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                {t('مقارنة فترات التحضير (الصباحي / المسائي / الليلي)', 'Period Comparison (Morning / Evening / Night)')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t(
                  'توزيع حالات الأفراد ونسبة الحضور المحسوبة على السجلات المكتملة فقط',
                  'Distribution and attendance rate calculated strictly over completed records'
                )}
              </p>
            </div>
          </div>
          <PeriodComparisonChart
            items={periodComparisonItems}
            labels={{
              present: t('حاضر', 'Present'),
              absent: t('غائب', 'Absent'),
              leaveOrSick: t('إجازة / مرضي', 'Leave / Sick'),
              notRecorded: t('لم يتم التحضير', 'Not Recorded'),
            }}
          />
        </div>
      </div>

      {/* Primary Charts Row: Geographic Attendance Distribution + Leave Status Donut */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                {t(
                  'توزيع الحضور الفعلي بناءً على الموقع الجغرافي',
                  'Real-Time Presence by Geographic Site'
                )}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t(
                  'مقارنة الحاضرين حالياً داخل النطاق الجغرافي مقابل المعينين والمحاولات المرفوضة',
                  'Currently checked-in personnel inside geofence vs. assigned headcount & rejections'
                )}
              </p>
            </div>
            {canViewAttendance && onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('attendance_log')}
                className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap shrink-0"
              >
                {t('سجل الحضور', 'Attendance Log')}
              </button>
            )}
          </div>

          <GeoPresenceBarChart
            items={geoChartItems}
            labels={{
              present: t('حاضر حالياً', 'Present Now'),
              assigned: t('المعينون بالموقع', 'Assigned Capacity'),
              rejected: t('محاولات مرفوضة اليوم', 'Geo-Rejected Today'),
              empty: t('لا توجد مواقع مسجلة لهذا القطاع.', 'No geofence sites in this sector.'),
              occupancy: t('نسبة التواجد', 'Occupancy'),
              radius: t('نطاق الجيوفنس', 'Geofence Radius'),
              staffPresentList: t('الحاضرون بالموقع المحدد', 'Currently on-site'),
              noOnePresent: t('لا يوجد حضور مسجل حالياً في هذا الموقع', 'No one currently checked in'),
            }}
          />
        </div>

        <div className="lg:col-span-5 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                {t('حالة الإجازات المعلقة والمعتمدة', 'Leave Requests & Pending Status')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t(
                  'توزيع طلبات الإجازة حسب الحالة وإجمالي الأيام المطلوبة',
                  'Breakdown of leave requests by approval status and total days'
                )}
              </p>
            </div>
            {canViewLeaves && onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('leaves')}
                className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap shrink-0"
              >
                {t('مراجعة الطلبات', 'Review All')}
              </button>
            )}
          </div>

          <LeaveStatusDonutChart
            segments={leaveSegments}
            totalLabel={t('إجمالي الطلبات', 'Total Requests')}
            daysSuffix={t('يوم', 'days')}
            emptyLabel={t('لا توجد طلبات إجازة مسجلة.', 'No leave requests recorded.')}
            onSelectSegment={() => {
              if (canViewLeaves && onNavigate) {
                onNavigate('leaves');
              }
            }}
          />

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400">
              {t('تفصيل الإجازات المعلقة حسب النوع:', 'Pending by leave type:')}
            </span>
            {pendingByLeaveType.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2 text-slate-800 dark:text-slate-200 font-medium tabular-nums">
                {pendingByLeaveType.map((item, i) => (
                  <React.Fragment key={item.id}>
                    {i > 0 && <span className="text-slate-400">·</span>}
                    <span>
                      {item.name}: {item.count} ({item.days} {t('أيام', 'd')})
                    </span>
                  </React.Fragment>
                ))}
              </div>
            ) : (
              <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                {t('لا توجد طلبات معلقة حالياً', 'Zero pending requests')}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Secondary Charts Row: Department Workforce Composition + 7-Day Trend */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              {t('توزيع القوى العاملة والحضور حسب الأقسام', 'Department Workforce & Attendance Split')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {t(
                'مقارنة الأفراد الحاضرين، النشطين دون بصمة اليوم، والمجازين في كل وحدة',
                'Present today vs. active awaiting check-in vs. on-leave personnel per department'
              )}
            </p>
          </div>
          <DepartmentWorkforceChart
            items={departmentStackItems}
            labels={{
              present: t('حاضر اليوم', 'Present Today'),
              notPunched: t('نشط / لم يبصم', 'Active / Not Punched'),
              unavailable: t('إجازة / موقوف', 'On Leave / Suspended'),
              empty: t('لا توجد أقسام في هذا النطاق.', 'No departments in selected branch.'),
            }}
          />
        </div>

        <div className="lg:col-span-5 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                {t('حركة الحضور الجغرافي (آخر 7 أيام)', '7-Day Geo-Attendance Trend')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t(
                  'مقارنة البصمات المقبولة مقابل المرفوضة يومياً',
                  'Daily accepted check-ins vs. geo-rejected attempts'
                )}
              </p>
            </div>
            <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
              {acceptedToday} / {todayRecords.length}
            </span>
          </div>

          <AttendanceTrendChart
            days={trendDays}
            labels={{
              accepted: t('بصمة مقبولة', 'Accepted'),
              rejected: t('مرفوضة جغرافياً', 'Rejected'),
              total: t('الإجمالي', 'Total'),
            }}
          />
        </div>
      </div>

      {/* Supervisor Performance Panel */}
      <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            {t('مؤشرات الدقة الجغرافية والتحضير الميداني', 'Geofence Precision & Field Operations')}
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">{today}</span>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 divide-y sm:divide-y-0 sm:divide-x rtl:sm:divide-x-reverse divide-slate-200 dark:divide-slate-800">
          <div className="pt-2 sm:pt-0 sm:px-3 first:px-0">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('عمليات الحضور الجماعي اليوم', 'Batch Punches Today')}
            </p>
            <p className="mt-1 text-lg font-bold tabular-nums">{batchToday}</p>
          </div>
          <div className="pt-2 sm:pt-0 sm:px-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('متوسط دقة GPS', 'Average GPS Accuracy')}
            </p>
            <p className="mt-1 text-lg font-bold tabular-nums">{avgAccuracy}m</p>
          </div>
          <div className="pt-2 sm:pt-0 sm:px-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('متوسط البعد عن الموقع', 'Average Distance from Site')}
            </p>
            <p className="mt-1 text-lg font-bold tabular-nums">{avgDistance}m</p>
          </div>
          <div className="pt-2 sm:pt-0 sm:px-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('نسبة الانضباط في الموعد', 'On-Time Compliance')}
            </p>
            <p className="mt-1 text-lg font-bold tabular-nums text-teal-700 dark:text-teal-400">
              {onTimeRatio}%
            </p>
          </div>
        </div>
      </div>

      {/* Interactive Geofence Map + Recent Operations / Pending Leaves Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">
              {t('خريطة النطاق الجغرافي ونقاط الحضور', 'Geofence Perimeter & Attendance Map')}
            </h3>
            <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
                {t('مقبول', 'Accepted')}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-red-500 inline-block" />
                {t('مرفوض', 'Rejected')}
              </span>
            </div>
          </div>
          <GoogleEarthMap
            locations={filteredLocations}
            attendanceRecords={filteredAttendance}
            employees={filteredEmployees}
            heightClass="h-96"
            defaultMode="3d_hybrid"
          />
        </div>

        <div className="lg:col-span-5 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => setOpsTab('attendance')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  opsTab === 'attendance'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t('آخر الحضور', 'Recent Punches')}
              </button>
              <button
                type="button"
                onClick={() => setOpsTab('pending_leaves')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  opsTab === 'pending_leaves'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t('الإجازات المعلقة', 'Pending Leaves')} ({pendingLeavesList.length})
              </button>
            </div>
          </div>

          {opsTab === 'attendance' ? (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-80 overflow-y-auto">
              {filteredAttendance.length === 0 ? (
                <p className="py-10 text-center text-xs text-slate-500">
                  {t('لا توجد سجلات حضور مسجلة.', 'No attendance records found.')}
                </p>
              ) : (
                filteredAttendance.slice(0, 8).map((rec) => {
                  const emp = db.employees.find((e) => e.id === rec.employeeId);
                  const loc = db.workLocations.find((l) => l.id === rec.workLocationId);
                  const isOk = rec.status === 'accepted';
                  return (
                    <div
                      key={rec.id}
                      className="py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <EmployeeAvatar employee={emp} fallbackName={rec.employeeId} size="xs" />
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {emp ? (lang === 'ar' ? emp.fullNameAr : emp.fullNameEn) : rec.employeeId}
                          </p>
                          <p className="text-slate-500 dark:text-slate-400 truncate">
                            {loc ? (lang === 'ar' ? loc.nameAr : loc.nameEn) : rec.workLocationId} ·{' '}
                            <span className="tabular-nums">{rec.distanceMeters}m</span>
                          </p>
                        </div>
                      </div>
                      <div className="text-end shrink-0">
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            isOk
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-red-700 dark:text-red-400'
                          }`}
                        >
                          {isOk ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <ShieldAlert className="w-3.5 h-3.5" />
                          )}
                          {isOk ? t('مقبول', 'Accepted') : t('مرفوض', 'Rejected')}
                        </span>
                        <p className="text-[11px] text-slate-400 font-mono tabular-nums">
                          {rec.punchedAt.slice(11, 16)}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-80 overflow-y-auto">
              {pendingLeavesList.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 space-y-1">
                  <p className="font-medium text-slate-700 dark:text-slate-300">
                    {t('لا توجد طلبات إجازة معلقة', 'No pending leave requests')}
                  </p>
                  <p>{t('جميع الطلبات تمت مراجعتها.', 'All leave requests have been reviewed.')}</p>
                </div>
              ) : (
                pendingLeavesList.map((lr) => {
                  const emp = db.employees.find((e) => e.id === lr.employeeId);
                  const lt = db.leaveTypes.find((x) => x.id === lr.leaveTypeId);
                  return (
                    <div
                      key={lr.id}
                      className="py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <EmployeeAvatar employee={emp} fallbackName={lr.employeeId} size="xs" />
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {emp ? (lang === 'ar' ? emp.fullNameAr : emp.fullNameEn) : lr.employeeId}
                          </p>
                          <p className="text-slate-500 dark:text-slate-400 truncate">
                            {lt ? (lang === 'ar' ? lt.nameAr : lt.nameEn) : lr.leaveTypeId} ·{' '}
                            <span className="font-mono tabular-nums">
                              {lr.startDate} → {lr.endDate}
                            </span>
                          </p>
                        </div>
                      </div>
                      <div className="text-end shrink-0">
                        <span className="font-semibold text-amber-700 dark:text-amber-400 tabular-nums">
                          {lr.totalDays} {t('أيام', 'days')}
                        </span>
                        <p className="text-[11px] text-slate-400">{t('بانتظار الاعتماد', 'Pending')}</p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>

      {/* Personnel Directory & Profile Photos Card (Authorized HR / Scoped Leaders Only) */}
      {canManageEmployees && (
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                {t('كشف الأفراد والصور الشخصية المربوطة سحابياً', 'Personnel Roster & Cloud Profile Photos')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t(
                  `الصور المربوطة والمزامنة سحابياً: ${syncedPhotosCount} من أصل ${filteredEmployees.length}`,
                  `Cloud-synced profile photos: ${syncedPhotosCount} of ${filteredEmployees.length}`
                )}
              </p>
            </div>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('employees')}
                className="px-3.5 py-2 rounded-lg border border-teal-700 text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/30 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Camera className="w-3.5 h-3.5" />
                {t('إدارة الموظفين والصور', 'Manage Employees & Photos')}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {filteredEmployees.map((emp) => {
              const dept = db.departments.find((d) => d.id === emp.departmentId);
              const loc = db.workLocations.find((l) => l.id === emp.workLocationId);
              return (
                <div
                  key={emp.id}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex items-center gap-3 min-w-0"
                >
                  <EmployeeAvatar employee={emp} size="lg" showStatusDot />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {lang === 'ar' ? emp.fullNameAr : emp.fullNameEn}
                    </p>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                      {lang === 'ar' ? emp.rankAr : emp.rankEn} ·{' '}
                      <span className="font-mono">{emp.employeeNumber}</span>
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {dept ? (lang === 'ar' ? dept.nameAr : dept.nameEn) : ''}
                      {loc ? ` · ${lang === 'ar' ? loc.nameAr : loc.nameEn}` : ''}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

// 2. Self GPS & Camera Profile-Verified Attendance Workflow
type CheckInStep = 'location' | 'camera' | 'verify';

export const AttendanceSelfView: React.FC = () => {
  const { t, lang } = useI18n();
  const { db, currentEmployee, isOnline, firebaseSyncStats, punchSelf } = useHrms();
  const defaultLoc =
    db.workLocations.find((l) => l.id === currentEmployee?.workLocationId) || db.workLocations[0];

  const [activeStep, setActiveStep] = useState<CheckInStep>('location');
  const [workLocationId, setWorkLocationId] = useState<string>(defaultLoc?.id || '');
  const [punchType, setPunchType] = useState<PunchType>('check_in');
  const [lat, setLat] = useState<number>(defaultLoc?.latitude || 24.713552);
  const [lng, setLng] = useState<number>(defaultLoc?.longitude || 46.675296);
  const [accuracy, setAccuracy] = useState<number>(12);
  const [selfieDataUrl, setSelfieDataUrl] = useState<string>('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [verifyingPhase, setVerifyingPhase] = useState<VerificationPhase | null>(null);
  const [verificationResult, setVerificationResult] = useState<FaceVerificationResult | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const selectedLocation = db.workLocations.find((l) => l.id === workLocationId) || defaultLoc;
  const liveDistance = selectedLocation
    ? haversineDistanceMeters(lat, lng, selectedLocation.latitude, selectedLocation.longitude)
    : 0;
  const withinRadius = selectedLocation ? liveDistance <= selectedLocation.radiusMeters : false;
  const accuracyOk = accuracy <= db.settings.gpsMaxAccuracyMeters;

  const stopCameraStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
    };
  }, []);

  const runProfileVerification = useCallback(
    async (imageDataUrl: string, simulateMismatch = false) => {
      if (!currentEmployee || !imageDataUrl) return;
      setVerificationResult(null);
      setFeedback(null);
      setVerifyingPhase('analyzing_frame');
      const result = await verifySelfieAgainstProfile({
        selfieDataUrl: imageDataUrl,
        employee: currentEmployee,
        simulateMismatch,
        onPhaseChange: (phase) => setVerifyingPhase(phase),
      });
      setVerifyingPhase(null);
      setVerificationResult(result);
    },
    [currentEmployee]
  );

  const handleGetBrowserGps = () => {
    setFeedback(null);
    if (!navigator.geolocation) {
      setFeedback({
        ok: false,
        text: t(
          'المتصفح لا يدعم Geolocation API. استخدم المحاكاة أدناه.',
          'Browser Geolocation unavailable. Use simulation below.'
        ),
      });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(Number(pos.coords.latitude.toFixed(6)));
        setLng(Number(pos.coords.longitude.toFixed(6)));
        setAccuracy(Math.round(pos.coords.accuracy * 10) / 10);
      },
      () => {
        setFeedback({
          ok: false,
          text: t(
            'تعذر الوصول لإحداثيات المتصفح. يمكنك محاكاة نقطة داخل أو خارج النطاق.',
            'Could not read browser GPS. You can simulate in-range or out-of-range coordinates.'
          ),
        });
      },
      { enableHighAccuracy: true, timeout: 6000 }
    );
  };

  const handleSimulatePoint = (inside: boolean) => {
    if (!selectedLocation) return;
    const offset = inside
      ? Math.max(10, Math.round(selectedLocation.radiusMeters * 0.3))
      : selectedLocation.radiusMeters + 320;
    const pt = simulateCoordinateAround(selectedLocation.latitude, selectedLocation.longitude, offset, 55);
    setLat(pt.latitude);
    setLng(pt.longitude);
    setAccuracy(11.5);
  };

  const handleStartCamera = async () => {
    setCameraError(null);
    setFeedback(null);
    setActiveStep('camera');
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      setCameraError(
        t(
          'واجهة الكاميرا غير مدعومة في هذا المتصفح. يمكنك استخدام خيار الالتقاط التجريبي.',
          'Camera API is unavailable in this browser. Use the simulated snapshot option below.'
        )
      );
      return;
    }
    try {
      stopCameraStream();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 640 } },
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      }, 60);
    } catch {
      setCameraError(
        t(
          'تعذر تشغيل الكاميرا (قد تكون الأذونات مرفوضة أو لا توجد كاميرا). استخدم الالتقاط التجريبي للتحقق.',
          'Could not access camera (permission denied or no hardware). Use the simulated snapshot below.'
        )
      );
    }
  };

  const handleCaptureCameraFrame = () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const vw = video.videoWidth || 480;
    const vh = video.videoHeight || 480;
    const side = Math.min(vw, vh);
    const sx = Math.max(0, Math.floor((vw - side) / 2));
    const sy = Math.max(0, Math.floor((vh - side) / 2));

    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 480;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      // Mirror horizontally to match live selfie preview
      ctx.translate(480, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(video, sx, sy, side, side, 0, 0, 480, 480);
      const capturedUrl = canvas.toDataURL('image/jpeg', 0.88);
      setSelfieDataUrl(capturedUrl);
      stopCameraStream();
      setActiveStep('verify');
      void runProfileVerification(capturedUrl);
    } else {
      stopCameraStream();
    }
  };

  const handleFallbackSelfie = () => {
    stopCameraStream();
    setCameraError(null);
    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 480;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createLinearGradient(0, 0, 480, 480);
      grad.addColorStop(0, '#0f172a');
      grad.addColorStop(1, '#115e59');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 480, 480);

      // Head & shoulders biometric silhouette so brightness/contrast analysis succeeds cleanly
      ctx.fillStyle = 'rgba(248, 250, 252, 0.16)';
      ctx.beginPath();
      ctx.arc(240, 175, 68, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(240, 340, 118, 92, 0, Math.PI, 0, false);
      ctx.fill();

      ctx.strokeStyle = 'rgba(45, 212, 191, 0.7)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(240, 210, 140, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 22px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(currentEmployee?.employeeNumber || 'EF3-SELFIE', 240, 405);
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '14px monospace';
      ctx.fillText(`${lat.toFixed(5)}, ${lng.toFixed(5)} · ${new Date().toISOString().slice(11, 19)}`, 240, 438);

      const capturedUrl = canvas.toDataURL('image/jpeg', 0.88);
      setSelfieDataUrl(capturedUrl);
      setActiveStep('verify');
      void runProfileVerification(capturedUrl);
    }
  };

  const handleRetakeSelfie = () => {
    setSelfieDataUrl('');
    setVerificationResult(null);
    setVerifyingPhase(null);
    setFeedback(null);
    setActiveStep('camera');
  };

  const handlePunchSubmit = () => {
    const res = punchSelf({
      workLocationId,
      punchType,
      latitude: lat,
      longitude: lng,
      accuracyMeters: accuracy,
      selfieDataUrl: selfieDataUrl || undefined,
      faceMatchStatus: verificationResult?.status,
      faceMatchScore: verificationResult?.confidenceScore,
    });
    setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
  };

  const verificationPassed =
    verificationResult !== null &&
    (verificationResult.status === 'verified' || verificationResult.status === 'no_profile_photo');
  const verificationMismatch = verificationResult?.status === 'mismatch';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
      {/* Left: 3-Step Guided Check-In Workflow */}
      <div className="lg:col-span-7 p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              {t('مسار الحضور المعزز بالكاميرا والتحقق', 'Camera & Profile-Verified Check-In')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {t(
                'تحقق جغرافي GPS · التقاط سيلفي حي · مطابقة محاكاة مع ملف الموظف',
                'GPS geofence check · live camera selfie · simulated profile verification'
              )}
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {liveDistance}m / {selectedLocation?.radiusMeters ?? 0}m
          </span>
        </div>

        {(!isOnline || firebaseSyncStats.hasPendingWrites) && (
          <div
            className={`p-2.5 rounded-lg border text-xs flex items-center gap-2 ${
              !isOnline
                ? 'border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200'
                : 'border-teal-200 dark:border-teal-900 bg-teal-50 dark:bg-teal-950/30 text-teal-800 dark:text-teal-200'
            }`}
          >
            <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${firebaseSyncStats.hasPendingWrites && isOnline ? 'animate-spin' : ''}`} />
            <span>
              {!isOnline
                ? t(
                    'التخزين الدائم (IndexedDB) نشط: سيتم حفظ بصمة الحضور محلياً ومزامنتها تلقائياً عند عودة الإنترنت.',
                    'IndexedDB Offline Persistence Active: Attendance punches are cached locally and synced automatically when online.'
                  )
                : t(
                    'جارٍ مزامنة سجلات الحضور المعلقة من الذاكرة الدائمة إلى السحابة...',
                    'Syncing pending attendance writes from IndexedDB to cloud...'
                  )}
            </span>
          </div>
        )}

        {/* 3-Step Progress Bar */}
        <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          <button
            type="button"
            onClick={() => setActiveStep('location')}
            className={`px-2.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap truncate ${
              activeStep === 'location'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t('01. الموقع والنطاق', '01. Location & GPS')}
          </button>
          <button
            type="button"
            onClick={() => setActiveStep('camera')}
            className={`px-2.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap truncate ${
              activeStep === 'camera'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t('02. الكاميرا والسيلفي', '02. Camera Selfie')}
          </button>
          <button
            type="button"
            onClick={() => setActiveStep('verify')}
            className={`px-2.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap truncate ${
              activeStep === 'verify'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t('03. التحقق والتسجيل', '03. Verify & Submit')}
          </button>
        </div>

        {/* STEP 1: LOCATION & GPS */}
        {activeStep === 'location' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t('مقر العمل المستهدف', 'Target Work Location')}
                </label>
                <select
                  value={workLocationId}
                  onChange={(e) => setWorkLocationId(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {db.workLocations.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {lang === 'ar' ? loc.nameAr : loc.nameEn} ({loc.radiusMeters}m)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t('نوع الحركة', 'Punch Type')}
                </label>
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setPunchType('check_in')}
                    className={`py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                      punchType === 'check_in'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {t('حضور', 'Check-In')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPunchType('check_out')}
                    className={`py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                      punchType === 'check_out'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {t('انصراف', 'Check-Out')}
                  </button>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t('إحداثيات GPS الحالية', 'Current GPS Coordinates')}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={handleGetBrowserGps}
                    className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <Crosshair className="w-3.5 h-3.5" />
                    {t('جلب GPS المتصفح', 'Get Browser GPS')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSimulatePoint(true)}
                    className="px-2.5 py-1.5 rounded border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 text-xs whitespace-nowrap shrink-0"
                  >
                    {t('محاكاة داخل النطاق', 'Sim In-Range')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSimulatePoint(false)}
                    className="px-2.5 py-1.5 rounded border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-300 text-xs whitespace-nowrap shrink-0"
                  >
                    {t('محاكاة خارج النطاق', 'Sim Out-of-Range')}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 text-xs">
                <div>
                  <span className="text-slate-500 block">{t('خط العرض', 'Latitude')}</span>
                  <span className="font-mono tabular-nums font-semibold">{lat}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">{t('خط الطول', 'Longitude')}</span>
                  <span className="font-mono tabular-nums font-semibold">{lng}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">{t('دقة الإشارة', 'GPS Accuracy')}</span>
                  <span
                    className={`font-mono tabular-nums font-semibold ${
                      accuracyOk ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600'
                    }`}
                  >
                    ±{accuracy}m
                  </span>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                <span className="text-slate-600 dark:text-slate-400">
                  {t('حالة النطاق الجغرافي (Haversine):', 'Geofence Status (Haversine):')}
                </span>
                <span
                  className={`font-semibold inline-flex items-center gap-1 tabular-nums ${
                    withinRadius ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
                  }`}
                >
                  {withinRadius ? <CheckCircle2 className="w-3.5 h-3.5" /> : <ShieldAlert className="w-3.5 h-3.5" />}
                  {withinRadius
                    ? t(`داخل النطاق (${liveDistance}م)`, `In Range (${liveDistance}m)`)
                    : t(`خارج النطاق (${liveDistance}م)`, `Out of Range (${liveDistance}m)`)}
                </span>
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setActiveStep('camera');
                  if (!cameraActive && !selfieDataUrl) {
                    void handleStartCamera();
                  }
                }}
                className="px-4 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <Camera className="w-4 h-4" />
                {t('التالي: التقاط صورة السيلفي', 'Next: Capture Selfie')}
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: LIVE CAMERA SELFIE */}
        {activeStep === 'camera' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-slate-900 dark:text-white">
                  {t('التقاط صورة التحقق الحية بالكاميرا', 'Live Camera Verification Capture')}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t(
                    'التقط صورة واضحة للوجه لمقارنتها مع ملفك الشخصي قبل الاعتماد.',
                    'Capture a clear front-facing photo to validate against your stored employee profile.'
                  )}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {!cameraActive && (
                  <button
                    type="button"
                    onClick={handleStartCamera}
                    className="px-3 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    {t('تشغيل الكاميرا', 'Start Camera')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleFallbackSelfie}
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium whitespace-nowrap shrink-0 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {t('التقاط تجريبي (بدون كاميرا)', 'Simulated Snapshot')}
                </button>
              </div>
            </div>

            {cameraError && (
              <div className="p-3 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-300">
                {cameraError}
              </div>
            )}

            {cameraActive ? (
              <div className="space-y-3">
                <div className="relative w-full aspect-[4/3] max-h-80 rounded-lg overflow-hidden bg-slate-950 border border-slate-800">
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover -scale-x-100"
                  />
                  {/* Biometric face alignment guide overlay */}
                  <svg
                    viewBox="0 0 400 300"
                    className="absolute inset-0 w-full h-full pointer-events-none"
                    aria-hidden="true"
                  >
                    <ellipse
                      cx="200"
                      cy="142"
                      rx="68"
                      ry="88"
                      fill="none"
                      stroke="rgba(45, 212, 191, 0.85)"
                      strokeWidth="2.5"
                      strokeDasharray="8 6"
                    />
                  </svg>
                  <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/80 via-black/40 to-transparent text-center">
                    <p className="text-xs text-white font-medium">
                      {t('ضع الوجه داخل الإطار المواجه للكاميرا واضغط التقاط', 'Align your face inside the oval guide and capture')}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCaptureCameraFrame}
                    className="flex-1 py-2.5 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap"
                  >
                    <Camera className="w-4 h-4" />
                    {t('التقاط الصورة والمتابعة للتحقق', 'Capture Selfie & Verify Profile')}
                  </button>
                  <button
                    type="button"
                    onClick={stopCameraStream}
                    className="px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium whitespace-nowrap shrink-0"
                  >
                    {t('إيقاف', 'Stop')}
                  </button>
                </div>
              </div>
            ) : selfieDataUrl ? (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <img
                    src={selfieDataUrl}
                    alt={t('معاينة السيلفي الملتقط', 'Captured selfie preview')}
                    referrerPolicy="no-referrer"
                    className="w-16 h-16 rounded-lg object-cover border border-slate-200 dark:border-slate-700"
                  />
                  <div className="text-xs">
                    <p className="font-semibold text-slate-900 dark:text-white">
                      {t('يوجد سيلفي جاهز للتحقق', 'Selfie frame captured')}
                    </p>
                    <p className="text-slate-500 dark:text-slate-400">
                      {t('يمكنك المتابعة لخطوة المطابقة أو إعادة الالتقاط.', 'Proceed to profile verification or retake.')}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveStep('verify')}
                  className="px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  {t('الانتقال للتحقق', 'Go to Verify')}
                </button>
              </div>
            ) : (
              <div className="py-10 px-4 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-2">
                <Camera className="w-8 h-8 mx-auto text-slate-400" />
                <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t('اضغط "تشغيل الكاميرا" لالتقاط صورة الحضور أو استخدم الالتقاط التجريبي.', 'Click "Start Camera" to capture your check-in selfie or use Simulated Snapshot.')}
                </p>
              </div>
            )}
          </div>
        )}

        {/* STEP 3: SIMULATED PROFILE VERIFICATION & SUBMIT */}
        {activeStep === 'verify' && (
          <div className="space-y-4">
            {!selfieDataUrl ? (
              <div className="py-8 px-4 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-3">
                <ScanFace className="w-8 h-8 mx-auto text-slate-400" />
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {t('لم يتم التقاط صورة سيلفي بعد لإتمام التحقق مع الملف الشخصي.', 'No selfie captured yet for profile verification.')}
                </p>
                <button
                  type="button"
                  onClick={() => setActiveStep('camera')}
                  className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Camera className="w-3.5 h-3.5" />
                  {t('الانتقال لالتقاط السيلفي', 'Capture Selfie')}
                </button>
              </div>
            ) : (
              <>
                {/* Side-by-side comparison: Stored Employee Profile vs Captured Selfie */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
                  <div className="flex items-center gap-3">
                    <EmployeeAvatar employee={currentEmployee} size="xl" />
                    <div className="min-w-0 text-xs space-y-0.5">
                      <p className="text-slate-500 dark:text-slate-400">
                        {t('الملف الشخصي المخزن', 'Stored Employee Profile')}
                      </p>
                      <p className="font-semibold text-slate-900 dark:text-white truncate">
                        {currentEmployee
                          ? lang === 'ar'
                            ? currentEmployee.fullNameAr
                            : currentEmployee.fullNameEn
                          : '—'}
                      </p>
                      <p className="font-mono tabular-nums text-slate-500">
                        {currentEmployee?.employeeNumber} ·{' '}
                        {currentEmployee?.photoUrl
                          ? t('صورة مرجعية مرفوعة', 'Photo on file')
                          : t('بدون صورة مرجعية', 'No photo on file')}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <img
                      src={selfieDataUrl}
                      alt={t('صورة السيلفي الملتقطة', 'Captured live selfie')}
                      referrerPolicy="no-referrer"
                      className="w-20 h-20 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                    />
                    <div className="min-w-0 text-xs space-y-1">
                      <p className="text-slate-500 dark:text-slate-400">
                        {t('اللقطة الحية الملتقطة', 'Captured Live Selfie')}
                      </p>
                      <p className="font-semibold text-slate-900 dark:text-white">
                        {t('محرك التخزين:', 'Driver:')}{' '}
                        {db.dbConfig.storageDriver === 'local'
                          ? t('التخزين المحلي', 'Local Storage')
                          : t('التخزين السحابي', 'Cloud Storage')}
                      </p>
                      <button
                        type="button"
                        onClick={handleRetakeSelfie}
                        className="text-teal-700 dark:text-teal-400 hover:underline font-medium inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <RefreshCw className="w-3 h-3" />
                        {t('إعادة التقاط السيلفي', 'Retake Selfie')}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Simulated Verification Progress & Result */}
                {verifyingPhase ? (
                  <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center gap-2">
                        <ScanFace className="w-4 h-4 text-teal-600" />
                        {verifyingPhase === 'analyzing_frame'
                          ? t('المرحلة 1/2: تحليل الإضاءة ووضوح اللقطة...', 'Step 1/2: Inspecting frame brightness & detail...')
                          : t('المرحلة 2/2: مقارنة السمات مع الملف الشخصي المخزن...', 'Step 2/2: Comparing against stored employee profile...')}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500">
                        {verifyingPhase === 'analyzing_frame' ? '45%' : '88%'}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full bg-teal-600 transition-all duration-300 ${
                          verifyingPhase === 'analyzing_frame' ? 'w-5/12' : 'w-10/12'
                        }`}
                      />
                    </div>
                  </div>
                ) : verificationResult ? (
                  <div
                    className={`p-3.5 rounded-lg border space-y-2.5 text-xs ${
                      verificationMismatch
                        ? 'border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-red-900 dark:text-red-200'
                        : 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold inline-flex items-center gap-1.5">
                        {verificationMismatch ? (
                          <ShieldAlert className="w-4 h-4 text-red-600 dark:text-red-400" />
                        ) : (
                          <UserCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        )}
                        {verificationMismatch
                          ? t('فشل التحقق والمطابقة (محاكاة)', 'Verification Mismatch (Simulated)')
                          : verificationResult.status === 'no_profile_photo'
                          ? t('تم التحقق عبر بيانات الملف (محاكاة)', 'Verified via Profile Record (Simulated)')
                          : t('تمت مطابقة الصورة مع الملف الشخصي (محاكاة)', 'Profile Photo Matched (Simulated)')}
                      </span>
                      <span className="font-mono font-bold tabular-nums">
                        {t('نسبة الثقة:', 'Confidence:')} {verificationResult.confidenceScore}%
                      </span>
                    </div>

                    <p>{lang === 'ar' ? verificationResult.notesAr : verificationResult.notesEn}</p>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-black/10 dark:border-white/10">
                      <span className="text-[11px] opacity-80 tabular-nums">
                        {t('فحص الحيوية:', 'Frame Check:')}{' '}
                        {verificationResult.livenessPassed ? t('ناجح', 'Passed') : t('غير واضح', 'Low Detail')} ·{' '}
                        {verificationResult.checkedAt.slice(11, 19)}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void runProfileVerification(selfieDataUrl, false)}
                          className="px-2.5 py-1 rounded border border-current/25 bg-white/70 dark:bg-slate-900/60 text-[11px] font-medium whitespace-nowrap"
                        >
                          {t('إعادة المطابقة', 'Re-verify')}
                        </button>
                        <button
                          type="button"
                          onClick={() => void runProfileVerification(selfieDataUrl, true)}
                          className="px-2.5 py-1 rounded border border-current/25 bg-white/70 dark:bg-slate-900/60 text-[11px] font-medium whitespace-nowrap"
                        >
                          {t('محاكاة عدم تطابق', 'Simulate Mismatch')}
                        </button>
                      </div>
                    </div>
                  </div>
                ) : null}

                {/* Submit / Retake Controls */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={Boolean(verifyingPhase) || !verificationPassed}
                    onClick={handlePunchSubmit}
                    className="flex-1 py-2.5 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors whitespace-nowrap"
                  >
                    {punchType === 'check_in'
                      ? t('تأكيد وتسجيل الحضور الآن', 'Submit Check-In Now')
                      : t('تأكيد وتسجيل الانصراف الآن', 'Submit Check-Out Now')}
                  </button>

                  {verificationMismatch && (
                    <button
                      type="button"
                      onClick={handlePunchSubmit}
                      className="px-3.5 py-2.5 rounded-lg border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 text-xs font-semibold whitespace-nowrap shrink-0"
                    >
                      {t('تسجيل كمحاولة مرفوضة', 'Log Rejected Attempt')}
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {feedback && (
          <div
            className={`p-3 rounded-lg border text-xs ${
              feedback.ok
                ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                : 'border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-300'
            }`}
          >
            {feedback.text}
          </div>
        )}
      </div>

      {/* Right: Employee Profile Reference & Live Geofence Map */}
      <div className="lg:col-span-5 p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <EmployeeAvatar employee={currentEmployee} size="md" showStatusDot />
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                {currentEmployee
                  ? lang === 'ar'
                    ? currentEmployee.fullNameAr
                    : currentEmployee.fullNameEn
                  : t('موظف غير محدد', 'Unlinked Personnel')}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {currentEmployee ? (lang === 'ar' ? currentEmployee.rankAr : currentEmployee.rankEn) : ''} ·{' '}
                <span className="font-mono">{currentEmployee?.employeeNumber}</span>
              </p>
            </div>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500 shrink-0">
            {punchType === 'check_in' ? t('حضور', 'IN') : t('انصراف', 'OUT')}
          </span>
        </div>

        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
          {t('الموقع المختار ونقطة الفرد الحالية', 'Target Geofence & Live Pin')}
        </h3>

        <div className="flex-1 min-h-[340px]">
          <GoogleEarthMap
            locations={selectedLocation ? [selectedLocation] : db.workLocations}
            selectedPosition={{ latitude: lat, longitude: lng }}
            selectedRadiusMeters={15}
            focusLocation={
              selectedLocation
                ? { latitude: selectedLocation.latitude, longitude: selectedLocation.longitude, zoom: 15 }
                : null
            }
            heightClass="h-[380px]"
            defaultMode="hybrid"
          />
        </div>
      </div>
    </div>
  );
};

// 3. Supervisor Batch Attendance
export const AttendanceBatchView: React.FC = () => {
  const { t, lang } = useI18n();
  const { db, currentUser, currentEmployee, isOnline, firebaseSyncStats, punchBatchSupervisor } = useHrms();
  const scopedSites = useMemo(
    () => filterSitesForActor(db.workLocations, currentUser, currentEmployee),
    [db.workLocations, currentUser, currentEmployee]
  );
  const [workLocationId, setWorkLocationId] = useState(scopedSites[0]?.id || db.workLocations[0]?.id || '');
  const [punchType, setPunchType] = useState<PunchType>('check_in');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const loc = scopedSites.find((l) => l.id === workLocationId) || scopedSites[0];
  const [supLat, setSupLat] = useState<number>(loc?.latitude || 24.713552);
  const [supLng, setSupLng] = useState<number>(loc?.longitude || 46.675296);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const dist = loc ? haversineDistanceMeters(supLat, supLng, loc.latitude, loc.longitude) : 0;
  const supInRange = loc ? dist <= loc.radiusMeters : false;

  const activeEmps = useMemo(
    () =>
      filterEmployeesForActor({
        employees: db.employees,
        actor: currentUser,
        actorEmployee: currentEmployee,
        roles: db.roles,
        overrides: db.userPermissionOverrides,
        includeSelfForEmployee: false,
      }).filter((e) => e.status === 'active'),
    [db.employees, currentUser, currentEmployee, db.roles, db.userPermissionOverrides]
  );

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleBatchSubmit = () => {
    const res = punchBatchSupervisor({
      workLocationId,
      punchType,
      supervisorLat: supLat,
      supervisorLng: supLng,
      accuracyMeters: 10,
      employeeIds: selectedIds,
    });
    setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
    if (res.ok) setSelectedIds([]);
  };

  return (
    <div className="space-y-5">
      <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-teal-700 dark:text-teal-400" />
            <h3 className="text-base font-semibold">
              {t('التحضير الجماعي للمشرف الميداني', 'Supervisor Batch Attendance')}
            </h3>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                if (!loc) return;
                const pt = simulateCoordinateAround(loc.latitude, loc.longitude, 25);
                setSupLat(pt.latitude);
                setSupLng(pt.longitude);
              }}
              className="px-3 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-medium"
            >
              {t('موقع المشرف داخل النطاق', 'Place Supervisor In-Range')}
            </button>
            <button
              type="button"
              onClick={() => {
                if (!loc) return;
                const pt = simulateCoordinateAround(loc.latitude, loc.longitude, loc.radiusMeters + 400);
                setSupLat(pt.latitude);
                setSupLng(pt.longitude);
              }}
              className="px-3 py-1.5 rounded-lg border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 text-xs font-medium"
            >
              {t('موقع المشرف خارج النطاق', 'Place Supervisor Out-of-Range')}
            </button>
          </div>
        </div>

        {(!isOnline || firebaseSyncStats.hasPendingWrites) && (
          <div
            className={`p-2.5 rounded-lg border text-xs flex items-center gap-2 ${
              !isOnline
                ? 'border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200'
                : 'border-teal-200 dark:border-teal-900 bg-teal-50 dark:bg-teal-950/30 text-teal-800 dark:text-teal-200'
            }`}
          >
            <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${firebaseSyncStats.hasPendingWrites && isOnline ? 'animate-spin' : ''}`} />
            <span>
              {!isOnline
                ? t(
                    'تعمل شاشة التحضير الجماعي حالياً من ذاكرة IndexedDB الدائمة دون اتصال؛ تُحفظ جميع السجلات وتُرفع فور استعادة الاتصال.',
                    'Batch attendance is operating offline via persistent IndexedDB cache; records will auto-sync once reconnected.'
                  )
                : t(
                    'جارٍ مزامنة سجلات التحضير الجماعي من الذاكرة الدائمة...',
                    'Syncing queued batch attendance records from IndexedDB...'
                  )}
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs text-slate-500 mb-1">{t('موقع العمل', 'Work Location')}</label>
            <select
              value={loc?.id || ''}
              onChange={(e) => {
                const nextLoc = scopedSites.find((l) => l.id === e.target.value);
                setWorkLocationId(e.target.value);
                if (nextLoc) {
                  setSupLat(nextLoc.latitude);
                  setSupLng(nextLoc.longitude);
                }
              }}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              {scopedSites.map((l) => (
                <option key={l.id} value={l.id}>
                  {lang === 'ar' ? l.nameAr : l.nameEn}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs text-slate-500 mb-1">{t('نوع الحركة', 'Punch Type')}</label>
            <select
              value={punchType}
              onChange={(e) => setPunchType(e.target.value as PunchType)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="check_in">{t('حضور جماعي', 'Batch Check-In')}</option>
              <option value="check_out">{t('انصراف جماعي', 'Batch Check-Out')}</option>
            </select>
          </div>

          <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
            <span>{t('تحقق موقع المشرف:', 'Supervisor Geofence:')}</span>
            <span className={`font-bold tabular-nums ${supInRange ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
              {dist}m ({supInRange ? t('داخل النطاق', 'Inside') : t('خارج النطاق', 'Outside')})
            </span>
          </div>
        </div>

        <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60">
              <tr>
                <th className="py-2.5 px-3 text-start w-10">
                  <input
                    type="checkbox"
                    checked={selectedIds.length === activeEmps.length && activeEmps.length > 0}
                    onChange={(e) =>
                      setSelectedIds(e.target.checked ? activeEmps.map((x) => x.id) : [])
                    }
                  />
                </th>
                <th className="py-2.5 px-3 text-start">{t('الرقم الوظيفي', 'ID')}</th>
                <th className="py-2.5 px-3 text-start">{t('الاسم والرتبة', 'Name & Rank')}</th>
                <th className="py-2.5 px-3 text-start">{t('القسم', 'Department')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {activeEmps.map((emp) => {
                const dept = db.departments.find((d) => d.id === emp.departmentId);
                return (
                  <tr key={emp.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2 px-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(emp.id)}
                        onChange={() => toggleSelect(emp.id)}
                      />
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums">{emp.employeeNumber}</td>
                    <td className="py-2 px-3 font-medium">
                      {lang === 'ar' ? emp.fullNameAr : emp.fullNameEn}
                    </td>
                    <td className="py-2 px-3 text-slate-500">
                      {dept ? (lang === 'ar' ? dept.nameAr : dept.nameEn) : ''}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-slate-500 tabular-nums">
            {t('المحددون:', 'Selected:')} {selectedIds.length}
          </span>
          <button
            type="button"
            onClick={handleBatchSubmit}
            className="px-5 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
          >
            {t('تنفيذ التحضير الجماعي', 'Execute Batch Punch')}
          </button>
        </div>

        {feedback && (
          <div
            className={`p-3 rounded-lg border text-xs ${
              feedback.ok
                ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                : 'border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-300'
            }`}
          >
            {feedback.text}
          </div>
        )}
      </div>
    </div>
  );
};

// 4. Attendance & Rejections Log
export const AttendanceLogView: React.FC = () => {
  const { t, lang } = useI18n();
  const {
    db,
    currentUser,
    currentEmployee,
    hrCapabilities,
    hasPermission,
    updateAttendanceStatus,
    recordSecurityAudit,
  } = useHrms();
  const isEmployeeOnly = isRegularEmployeeRole(currentUser?.roleCode);
  const canExport = hrCapabilities.canExportData || hasPermission('attendance_log', 'export');
  const canExportCsv = canExport && !isEmployeeOnly;
  const canExportPdf = isEmployeeOnly || canExport;
  const canUpdateStatus =
    !isEmployeeOnly &&
    (hasPermission('attendance_log', 'edit') || hasPermission('attendance_log', 'approve'));
  const [statusFilter, setStatusFilter] = useState<'all' | 'accepted' | 'rejected'>('all');
  const [employeeFilter, setEmployeeFilter] = useState<string>('all');
  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [monthFilter, setMonthFilter] = useState<string>('');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [exportMsg, setExportMsg] = useState<string | null>(null);

  const scopedEmployees = useMemo(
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

  const allowedEmpIds = useMemo(
    () => new Set(scopedEmployees.map((e) => e.id)),
    [scopedEmployees]
  );

  const scopedDepts = useMemo(
    () => filterDepartmentsForActor(db.departments, currentUser, currentEmployee),
    [db.departments, currentUser, currentEmployee]
  );

  const scopedAttendance = useMemo(
    () => filterAttendanceForActor(db.attendanceRecords, allowedEmpIds, currentUser),
    [db.attendanceRecords, allowedEmpIds, currentUser]
  );

  const effectiveEmployeeFilter = isEmployeeOnly ? currentEmployee?.id || '__none__' : employeeFilter;
  const effectiveDeptFilter = isEmployeeOnly ? 'all' : deptFilter;

  const filtered = useMemo(() => {
    return scopedAttendance.filter((rec) => {
      if (statusFilter !== 'all' && rec.status !== statusFilter) return false;
      if (effectiveEmployeeFilter !== 'all' && rec.employeeId !== effectiveEmployeeFilter) return false;
      if (effectiveDeptFilter !== 'all') {
        const emp = scopedEmployees.find((e) => e.id === rec.employeeId);
        if (emp?.departmentId !== effectiveDeptFilter) return false;
      }
      if (dateFrom && rec.attendanceDate < dateFrom) return false;
      if (dateTo && rec.attendanceDate > dateTo) return false;
      return true;
    });
  }, [
    scopedAttendance,
    scopedEmployees,
    statusFilter,
    effectiveEmployeeFilter,
    effectiveDeptFilter,
    dateFrom,
    dateTo,
  ]);

  const handleExportFilteredAttendanceCsv = () => {
    if (!canExportCsv) {
      recordSecurityAudit({
        action: 'EXPORT_ATTENDANCE_LOG',
        entity: 'attendance_records',
        entityId: 'collection',
        outcome: 'denied',
        detailsAr: 'محاولة تصدير سجل الحضور CSV دون تصريح التصدير',
        detailsEn: 'Unauthorized attempt to export attendance log CSV',
      });
      return;
    }
    const headers = [
      t('الرقم الوظيفي', 'Employee #'),
      t('اسم الفرد', 'Personnel Name'),
      t('الرتبة', 'Rank'),
      t('القسم', 'Department'),
      t('موقع العمل', 'Work Location'),
      t('التاريخ', 'Date'),
      t('الوقت', 'Time'),
      t('نوع الحركة', 'Punch Type'),
      t('نمط التسجيل', 'Mode'),
      t('خط العرض', 'Latitude'),
      t('خط الطول', 'Longitude'),
      t('دقة GPS (م)', 'GPS Accuracy (m)'),
      t('المسافة عن الموقع (م)', 'Distance (m)'),
      t('الحالة', 'Status'),
      t('سبب الرفض', 'Rejection Reason'),
    ];

    const rows = filtered.map((rec) => {
      const emp = scopedEmployees.find((e) => e.id === rec.employeeId);
      const dept = emp ? db.departments.find((d) => d.id === emp.departmentId) : undefined;
      const loc = db.workLocations.find((l) => l.id === rec.workLocationId);
      return [
        emp?.employeeNumber || rec.employeeId,
        emp ? (lang === 'ar' ? emp.fullNameAr : emp.fullNameEn) : rec.employeeId,
        emp ? (lang === 'ar' ? emp.rankAr : emp.rankEn) : '',
        dept ? (lang === 'ar' ? dept.nameAr : dept.nameEn) : '',
        loc ? (lang === 'ar' ? loc.nameAr : loc.nameEn) : rec.workLocationId,
        rec.attendanceDate,
        rec.punchedAt.slice(11, 19),
        rec.punchType === 'check_in' ? t('حضور', 'Check-In') : t('انصراف', 'Check-Out'),
        rec.isBatch ? t('جماعي', 'Batch') : t('فردي', 'Individual'),
        rec.latitude,
        rec.longitude,
        rec.gpsAccuracyMeters,
        rec.distanceMeters,
        rec.status === 'accepted' ? t('مقبول', 'Accepted') : t('مرفوض', 'Rejected'),
        lang === 'ar' ? rec.rejectionReasonAr || '' : rec.rejectionReasonEn || '',
      ];
    });

    const today = new Date().toISOString().slice(0, 10);
    downloadCsvWithBom(`ef3-attendance-log-${today}.csv`, headers, rows);
    recordSecurityAudit({
      action: 'EXPORT_ATTENDANCE_LOG',
      entity: 'attendance_records',
      entityId: effectiveEmployeeFilter || 'collection',
      outcome: 'allowed',
      changesSummary: `Exported ${filtered.length} rows to CSV`,
      detailsAr: `تصدير ${filtered.length} سجل حضور إلى CSV`,
      detailsEn: `Exported ${filtered.length} attendance records to CSV`,
    });
    setExportMsg(
      t(
        `تم تصدير ${filtered.length} سجل حضور إلى ملف CSV بترميز UTF-8-BOM.`,
        `Exported ${filtered.length} attendance records to UTF-8-BOM CSV.`
      )
    );
  };

  const todayIso = new Date().toISOString().slice(0, 10);
  const effectivePdfFrom = dateFrom || `${todayIso.slice(0, 7)}-01`;
  const effectivePdfTo = dateTo || todayIso;

  return (
    <>
      <MonthlyAttendanceLeavePdfReport
        mode="print-only"
        dateFrom={dateFrom}
        dateTo={dateTo}
        employeeId={effectiveEmployeeFilter}
        departmentId={effectiveDeptFilter}
        attendanceStatusFilter={statusFilter}
        includeRollCall
        includeGpsLogs
        includeLeaves
        customTitleAr="تقرير سجلات الحضور والإجازات الشهرية (PDF)"
        customTitleEn="Monthly Attendance & Leave Records PDF Export"
      />
      <div className="no-print p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {(['all', 'accepted', 'rejected'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                  statusFilter === st
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {st === 'all'
                  ? t('الكل', 'All')
                  : st === 'accepted'
                  ? t('المقبولة', 'Accepted')
                  : t('المرفوضة جغرافياً', 'Geo-Rejected')}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isEmployeeOnly && (
              <>
                <select
                  value={employeeFilter}
                  onChange={(e) => setEmployeeFilter(e.target.value)}
                  className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 max-w-[200px]"
                >
                  <option value="all">{t('كل الموظفين والأفراد', 'All Personnel')}</option>
                  {scopedEmployees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.employeeNumber} — {lang === 'ar' ? e.fullNameAr : e.fullNameEn}
                    </option>
                  ))}
                </select>
                <select
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value)}
                  className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="all">{t('كل الأقسام', 'All Departments')}</option>
                  {scopedDepts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {lang === 'ar' ? d.nameAr : d.nameEn}
                    </option>
                  ))}
                </select>
              </>
            )}
            <input
              type="month"
              value={monthFilter}
              title={t('تصفية حسب الشهر', 'Filter by Month')}
              onChange={(e) => {
                const val = e.target.value;
                setMonthFilter(val);
                if (val) {
                  const b = getMonthDateBounds(val);
                  setDateFrom(b.from);
                  setDateTo(b.to);
                } else {
                  setDateFrom('');
                  setDateTo('');
                }
              }}
              className="px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            {(dateFrom || dateTo || monthFilter || employeeFilter !== 'all' || deptFilter !== 'all' || statusFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('all');
                  setEmployeeFilter('all');
                  setDeptFilter('all');
                  setMonthFilter('');
                  setDateFrom('');
                  setDateTo('');
                }}
                className="px-2.5 py-1.5 text-xs text-slate-600 hover:text-slate-900 dark:text-slate-400"
                aria-label={t('إعادة ضبط الفلاتر', 'Reset filters')}
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            )}
            {canExportCsv && (
              <button
                type="button"
                onClick={handleExportFilteredAttendanceCsv}
                disabled={filtered.length === 0}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                {t(`تصدير CSV (${filtered.length})`, `Export CSV (${filtered.length})`)}
              </button>
            )}
            {canExportPdf && (
              <button
                type="button"
                onClick={() => {
                  recordSecurityAudit({
                    action: 'EXPORT_ATTENDANCE_PDF',
                    entity: 'attendance_records',
                    entityId: effectiveEmployeeFilter || 'collection',
                    outcome: 'allowed',
                    changesSummary: `PDF export for scope ${effectiveEmployeeFilter}`,
                    detailsAr: `تصدير سجل الحضور PDF للنطاق (${effectiveEmployeeFilter})`,
                    detailsEn: `Exported attendance PDF for scope (${effectiveEmployeeFilter})`,
                  });
                  triggerPrintPdf(`EF3-Attendance-${effectivePdfFrom}_to_${effectivePdfTo}`);
                }}
                className="px-3.5 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Printer className="w-3.5 h-3.5" />
                {t('تصدير PDF للطباعة', 'Export PDF')}
              </button>
            )}
          </div>
        </div>

      {exportMsg && (
        <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{exportMsg}</span>
        </div>
      )}

      <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/60">
            <tr>
              <th className="py-2.5 px-3 text-start">{t('الفرد', 'Personnel')}</th>
              <th className="py-2.5 px-3 text-start">{t('الموقع', 'Location')}</th>
              <th className="py-2.5 px-3 text-start">{t('التاريخ والوقت', 'Date & Time')}</th>
              <th className="py-2.5 px-3 text-start">{t('الحركة', 'Type')}</th>
              <th className="py-2.5 px-3 text-end">{t('المسافة', 'Distance')}</th>
              <th className="py-2.5 px-3 text-start">{t('الحالة / السبب', 'Status / Reason')}</th>
              {canUpdateStatus && (
                <th className="py-2.5 px-3 text-end">{t('تحديث الحالة وإشعار فوري', 'Status & Push Alert')}</th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {filtered.map((rec) => {
              const emp = db.employees.find((e) => e.id === rec.employeeId);
              const loc = db.workLocations.find((l) => l.id === rec.workLocationId);
              const isOk = rec.status === 'accepted';
              return (
                <tr key={rec.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 px-3 font-medium">
                    {emp ? (lang === 'ar' ? emp.fullNameAr : emp.fullNameEn) : rec.employeeId}
                  </td>
                  <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                    {loc ? (lang === 'ar' ? loc.nameAr : loc.nameEn) : rec.workLocationId}
                  </td>
                  <td className="py-2.5 px-3 font-mono tabular-nums">
                    {rec.attendanceDate} · {rec.punchedAt.slice(11, 16)}
                  </td>
                  <td className="py-2.5 px-3">
                    {rec.punchType === 'check_in' ? t('حضور', 'Check-In') : t('انصراف', 'Check-Out')}
                    {rec.isBatch ? ` (${t('جماعي', 'Batch')})` : ''}
                  </td>
                  <td className="py-2.5 px-3 text-end font-mono tabular-nums">
                    {rec.distanceMeters}m
                  </td>
                  <td className="py-2.5 px-3">
                    <span
                      className={`font-semibold ${
                        isOk ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
                      }`}
                    >
                      {isOk
                        ? t('مقبول', 'Accepted')
                        : lang === 'ar'
                        ? rec.rejectionReasonAr
                        : rec.rejectionReasonEn}
                    </span>
                    {typeof rec.faceMatchScore === 'number' && (
                      <span className="block text-[11px] font-mono tabular-nums text-slate-500">
                        {t('مطابقة الملف:', 'Profile match:')} {rec.faceMatchScore}%
                      </span>
                    )}
                  </td>
                  {canUpdateStatus && (
                    <td className="py-2.5 px-3 text-end">
                      <div className="inline-flex items-center gap-1.5">
                        {rec.status !== 'accepted' && (
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await updateAttendanceStatus(rec.id, 'accepted');
                              setExportMsg(t(res.messageAr, res.messageEn));
                            }}
                            className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold whitespace-nowrap"
                          >
                            {t('اعتماد', 'Accept')}
                          </button>
                        )}
                        {rec.status !== 'rejected' && (
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await updateAttendanceStatus(
                                rec.id,
                                'rejected',
                                'تم رفض سجل الحضور بعد مراجعة المشرف.',
                                'Attendance record rejected after supervisor review.'
                              );
                              setExportMsg(t(res.messageAr, res.messageEn));
                            }}
                            className="px-2 py-1 rounded bg-red-600 hover:bg-red-700 text-white text-[11px] font-semibold whitespace-nowrap"
                          >
                            {t('رفض', 'Reject')}
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={canUpdateStatus ? 7 : 6} className="py-8 text-center text-slate-500">
                  {t('لا توجد سجلات مطابقة لمعايير التصفية.', 'No attendance records match current filters.')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
    </>
  );
};

// 5. Selfie Archive View
export const AttendancePhotosView: React.FC = () => {
  const { t, lang } = useI18n();
  const { db, currentUser, currentEmployee } = useHrms();
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const allowedEmpIds = useMemo(
    () =>
      new Set(
        filterEmployeesForActor({
          employees: db.employees,
          actor: currentUser,
          actorEmployee: currentEmployee,
          roles: db.roles,
          overrides: db.userPermissionOverrides,
          includeSelfForEmployee: true,
        }).map((e) => e.id)
      ),
    [db.employees, currentUser, currentEmployee, db.roles, db.userPermissionOverrides]
  );

  const scopedPhotos = useMemo(
    () => filterPhotosForActor(db.attendancePhotos, allowedEmpIds, currentUser),
    [db.attendancePhotos, allowedEmpIds, currentUser]
  );

  return (
    <div className="space-y-4">
      {scopedPhotos.length === 0 && (
        <div className="p-8 rounded-lg border border-dashed border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
          {t('لا توجد صور تحضير متاحة ضمن نطاق صلاحياتك.', 'No attendance selfies available within your scope.')}
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {scopedPhotos.map((ph) => {
          const emp = db.employees.find((e) => e.id === ph.employeeId);
          return (
            <div
              key={ph.id}
              onClick={() => setPreviewUrl(ph.imageUrl)}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden cursor-pointer hover:border-teal-600 transition-colors"
            >
              <div className="aspect-square bg-slate-100 dark:bg-slate-800 relative">
                <img
                  src={ph.imageUrl}
                  alt={emp ? emp.fullNameEn : ph.employeeId}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-3 space-y-1">
                <p className="text-sm font-semibold truncate">
                  {emp ? (lang === 'ar' ? emp.fullNameAr : emp.fullNameEn) : ph.employeeId}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {ph.attendanceDate} · {ph.capturedAt.slice(11, 16)} · {ph.distanceMeters}m
                </p>
                <p className="text-[11px] font-mono tabular-nums text-teal-700 dark:text-teal-400">
                  {ph.storageDriver === 'local' ? 'local' : 'cloud_storage'}
                  {typeof ph.faceMatchScore === 'number' ? ` · match ${ph.faceMatchScore}%` : ''}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      {previewUrl && (
        <div
          onClick={() => setPreviewUrl(null)}
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
        >
          <div className="max-w-lg w-full bg-white dark:bg-slate-900 rounded-xl overflow-hidden border border-slate-700">
            <img src={previewUrl} alt="Selfie zoomed" className="w-full max-h-[75vh] object-contain bg-black" />
            <div className="p-3 flex justify-end">
              <button
                type="button"
                onClick={() => setPreviewUrl(null)}
                className="px-4 py-1.5 rounded-lg bg-slate-900 text-white text-xs"
              >
                {t('إغلاق', 'Close')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
