import {
  Department,
  Employee,
  LeaveRequest,
  OfflineRollCallMutation,
  PeriodScheduleConfig,
  RoleCode,
  RollCallPeriod,
  RollCallRecord,
  RollCallSession,
  RollCallStatus,
  SessionWorkflowStatus,
  UserAccount,
  WorkLocation,
} from '../types/hrms';
import { DEFAULT_PERIOD_SCHEDULES } from '../data/seedData';

export interface RollCallStatusMeta {
  code: RollCallStatus;
  labelAr: string;
  labelEn: string;
  textClass: string;
  dotClass: string;
}

export const ROLLCALL_STATUS_LIST: RollCallStatusMeta[] = [
  {
    code: 'PRESENT',
    labelAr: 'حاضر',
    labelEn: 'Present',
    textClass: 'text-emerald-700 dark:text-emerald-400',
    dotClass: 'bg-emerald-600',
  },
  {
    code: 'ABSENT',
    labelAr: 'غائب',
    labelEn: 'Absent',
    textClass: 'text-red-700 dark:text-red-400',
    dotClass: 'bg-red-600',
  },
  {
    code: 'LEAVE',
    labelAr: 'إجازة',
    labelEn: 'On Leave',
    textClass: 'text-amber-700 dark:text-amber-400',
    dotClass: 'bg-amber-500',
  },
  {
    code: 'SICK',
    labelAr: 'مرضي',
    labelEn: 'Sick',
    textClass: 'text-rose-700 dark:text-rose-400',
    dotClass: 'bg-rose-500',
  },
  {
    code: 'OFFICIAL_ASSIGNMENT',
    labelAr: 'مهمة إدارية',
    labelEn: 'Official Assignment',
    textClass: 'text-sky-700 dark:text-sky-400',
    dotClass: 'bg-sky-600',
  },
  {
    code: 'SUSPENDED',
    labelAr: 'موقوف إدارياً',
    labelEn: 'Suspended',
    textClass: 'text-purple-700 dark:text-purple-400',
    dotClass: 'bg-purple-600',
  },
  {
    code: 'NOT_RECORDED',
    labelAr: 'لم يتم التحضير',
    labelEn: 'Not Recorded',
    textClass: 'text-slate-500 dark:text-slate-400',
    dotClass: 'bg-slate-400',
  },
];

export const WORKFLOW_STATUS_LABELS: Record<
  SessionWorkflowStatus,
  { ar: string; en: string; colorClass: string }
> = {
  DRAFT: {
    ar: 'مسودة',
    en: 'Draft',
    colorClass: 'text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700 bg-slate-100/70 dark:bg-slate-800/60',
  },
  SUBMITTED: {
    ar: 'مرسل للمراجعة',
    en: 'Submitted',
    colorClass: 'text-sky-700 dark:text-sky-300 border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40',
  },
  UNDER_REVIEW: {
    ar: 'قيد المراجعة',
    en: 'Under Review',
    colorClass: 'text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40',
  },
  APPROVED: {
    ar: 'معتمد',
    en: 'Approved',
    colorClass: 'text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40',
  },
  REJECTED: {
    ar: 'مرفوض — معاد للتعديل',
    en: 'Rejected — Returned',
    colorClass: 'text-red-700 dark:text-red-300 border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40',
  },
  CLOSED: {
    ar: 'معتمد ومغلق نهائياً',
    en: 'Closed & Locked',
    colorClass: 'text-teal-800 dark:text-teal-300 border-teal-400 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/50',
  },
};

export interface RollCallMetrics {
  total: number;
  present: number;
  absent: number;
  leave: number;
  sick: number;
  officialAssignment: number;
  suspended: number;
  notRecorded: number;
  completedCount: number;
  completionPercent: number;
  attendancePercentOverCompleted: number;
}

/**
 * Pure metrics calculator:
 * - Never auto-converts NOT_RECORDED into ABSENT.
 * - Completion % = completedCount / total.
 * - Attendance % = PRESENT / completedCount (denominator = Total - NOT_RECORDED).
 */
export function calculateRollCallMetrics(records: RollCallRecord[]): RollCallMetrics {
  const counts: RollCallMetrics = {
    total: records.length,
    present: 0,
    absent: 0,
    leave: 0,
    sick: 0,
    officialAssignment: 0,
    suspended: 0,
    notRecorded: 0,
    completedCount: 0,
    completionPercent: 0,
    attendancePercentOverCompleted: 0,
  };

  for (const r of records) {
    switch (r.status) {
      case 'PRESENT':
        counts.present += 1;
        break;
      case 'ABSENT':
        counts.absent += 1;
        break;
      case 'LEAVE':
        counts.leave += 1;
        break;
      case 'SICK':
        counts.sick += 1;
        break;
      case 'OFFICIAL_ASSIGNMENT':
        counts.officialAssignment += 1;
        break;
      case 'SUSPENDED':
        counts.suspended += 1;
        break;
      case 'NOT_RECORDED':
      default:
        counts.notRecorded += 1;
        break;
    }
  }

  counts.completedCount = Math.max(0, counts.total - counts.notRecorded);
  counts.completionPercent =
    counts.total > 0 ? Math.round((counts.completedCount / counts.total) * 100) : 0;
  counts.attendancePercentOverCompleted =
    counts.completedCount > 0 ? Math.round((counts.present / counts.completedCount) * 100) : 0;

  return counts;
}

export function getRollCallStatusLabel(status: RollCallStatus, lang: 'ar' | 'en'): string {
  const found = ROLLCALL_STATUS_LIST.find((s) => s.code === status);
  return found ? (lang === 'ar' ? found.labelAr : found.labelEn) : status;
}

export function getPeriodSchedule(
  period: RollCallPeriod,
  schedules?: PeriodScheduleConfig[]
): PeriodScheduleConfig {
  const list = schedules && schedules.length > 0 ? schedules : DEFAULT_PERIOD_SCHEDULES;
  return list.find((p) => p.period === period) || DEFAULT_PERIOD_SCHEDULES[0];
}

export function canViewMedicalNotes(roleCode?: RoleCode | null): boolean {
  return (
    roleCode === 'super_admin' ||
    roleCode === 'system_admin' ||
    roleCode === 'camp_manager' ||
    roleCode === 'admin' ||
    roleCode === 'hr_manager' ||
    roleCode === 'reviewer'
  );
}

export function canApproveOrCloseRollCall(roleCode?: RoleCode | null): boolean {
  return (
    roleCode === 'super_admin' ||
    roleCode === 'system_admin' ||
    roleCode === 'camp_manager' ||
    roleCode === 'admin' ||
    roleCode === 'hr_manager' ||
    roleCode === 'unit_commander' ||
    roleCode === 'department_manager'
  );
}

export function canReviewRollCall(roleCode?: RoleCode | null): boolean {
  return canApproveOrCloseRollCall(roleCode) || roleCode === 'reviewer';
}

export function canExceptionalOverride(roleCode?: RoleCode | null): boolean {
  return (
    roleCode === 'super_admin' ||
    roleCode === 'system_admin' ||
    roleCode === 'camp_manager' ||
    roleCode === 'admin' ||
    roleCode === 'hr_manager'
  );
}

export function canDuplicateSessionOverride(roleCode?: RoleCode | null): boolean {
  return (
    roleCode === 'super_admin' ||
    roleCode === 'system_admin' ||
    roleCode === 'camp_manager' ||
    roleCode === 'admin'
  );
}

export function isUnrestrictedScopeRole(roleCode?: RoleCode | null): boolean {
  return (
    roleCode === 'super_admin' ||
    roleCode === 'system_admin' ||
    roleCode === 'camp_manager' ||
    roleCode === 'admin' ||
    roleCode === 'hr_manager' ||
    roleCode === 'hr_officer' ||
    roleCode === 'reviewer' ||
    roleCode === 'report_viewer' ||
    roleCode === 'payroll_officer'
  );
}

export function filterScopedEmployees(
  employees: Employee[],
  currentUser: UserAccount | null,
  currentEmployee: Employee | null
): Employee[] {
  if (!currentUser || !currentUser.isActive || currentUser.isLocked) return [];
  const activeEmployees = employees.filter((e) => !e.isDeleted);
  if (isUnrestrictedScopeRole(currentUser.roleCode)) return activeEmployees;

  if (currentUser.roleCode === 'employee') {
    return currentEmployee ? activeEmployees.filter((e) => e.id === currentEmployee.id) : [];
  }

  const scopedDeptId = currentUser.assignedDepartmentId || currentEmployee?.departmentId;
  const scopedSiteId = currentUser.assignedSiteId || currentEmployee?.workLocationId;
  const scopedUnitId = currentUser.assignedUnitId;

  if (currentUser.roleCode === 'unit_commander' || currentUser.roleCode === 'department_manager') {
    return activeEmployees.filter((e) => {
      if (scopedUnitId && e.unitId !== scopedUnitId) return false;
      if (scopedDeptId && e.departmentId !== scopedDeptId) return false;
      if (currentUser.assignedSiteId && e.workLocationId !== currentUser.assignedSiteId) return false;
      return true;
    });
  }

  if (currentUser.roleCode === 'attendance_officer' || currentUser.roleCode === 'supervisor') {
    return activeEmployees.filter((e) => {
      if (scopedUnitId && e.unitId !== scopedUnitId) return false;
      if (scopedSiteId && e.workLocationId !== scopedSiteId) return false;
      if (currentUser.assignedDepartmentId && e.departmentId !== currentUser.assignedDepartmentId) {
        return false;
      }
      return true;
    });
  }

  return [];
}

export function filterScopedSites(
  sites: WorkLocation[],
  currentUser: UserAccount | null,
  currentEmployee: Employee | null
): WorkLocation[] {
  if (!currentUser || !currentUser.isActive || currentUser.isLocked) return [];
  const activeSites = sites.filter((s) => !s.isDeleted);
  if (isUnrestrictedScopeRole(currentUser.roleCode)) return activeSites;

  const scopedSiteId = currentUser.assignedSiteId || currentEmployee?.workLocationId;
  if (currentUser.roleCode === 'employee') {
    return scopedSiteId ? activeSites.filter((s) => s.id === scopedSiteId) : [];
  }
  if (scopedSiteId) {
    return activeSites.filter((s) => s.id === scopedSiteId);
  }
  return activeSites;
}

export function filterScopedDepartments(
  departments: Department[],
  currentUser: UserAccount | null,
  currentEmployee: Employee | null
): Department[] {
  if (!currentUser || !currentUser.isActive || currentUser.isLocked) return [];
  const activeDepts = departments.filter((d) => !d.isDeleted);
  if (isUnrestrictedScopeRole(currentUser.roleCode)) return activeDepts;

  const scopedDeptId = currentUser.assignedDepartmentId || currentEmployee?.departmentId;
  if (
    (currentUser.roleCode === 'department_manager' ||
      currentUser.roleCode === 'unit_commander' ||
      currentUser.roleCode === 'supervisor' ||
      currentUser.roleCode === 'employee') &&
    scopedDeptId
  ) {
    return activeDepts.filter((d) => d.id === scopedDeptId || d.parentDepartmentId === scopedDeptId);
  }
  return activeDepts;
}

export function buildSessionDeterministicId(
  attendanceDate: string,
  period: RollCallPeriod,
  siteId: string,
  overrideSuffix?: string
): string {
  const safeSite = siteId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const base = `rcsess_${attendanceDate}_${period}_${safeSite}`;
  return overrideSuffix ? `${base}_ov_${overrideSuffix}` : base;
}

export function buildRecordDeterministicId(sessionId: string, employeeId: string): string {
  const safeSess = sessionId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeEmp = employeeId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `rcrec_${safeSess}_${safeEmp}`;
}

export function validateSessionApproval(records: RollCallRecord[]): {
  ok: boolean;
  incompleteCount: number;
} {
  if (records.length === 0) {
    return { ok: false, incompleteCount: 0 };
  }
  const incompleteCount = records.filter((r) => r.status === 'NOT_RECORDED').length;
  return {
    ok: incompleteCount === 0,
    incompleteCount,
  };
}

export function isDateWithinRange(dateIso: string, startIso: string, endIso: string): boolean {
  return dateIso >= startIso && dateIso <= endIso;
}

export function applyApprovedLeaveToRollCallRecords(params: {
  leave: LeaveRequest;
  sessions: RollCallSession[];
  records: RollCallRecord[];
  actorName: string;
}): { updatedRecords: RollCallRecord[]; affectedCount: number } {
  const { leave, sessions, records, actorName } = params;
  if (leave.status !== 'approved') {
    return { updatedRecords: records, affectedCount: 0 };
  }

  const sessionMap = new Map(sessions.map((s) => [s.id, s]));
  let affectedCount = 0;
  const nowIso = new Date().toISOString();

  const updatedRecords = records.map((rec) => {
    if (rec.employeeId !== leave.employeeId) return rec;
    if (!isDateWithinRange(rec.attendanceDate, leave.startDate, leave.endDate)) return rec;

    const sess = sessionMap.get(rec.sessionId);
    if (!sess) return rec;
    // Never overwrite APPROVED / CLOSED sheets implicitly from leave approval
    if (sess.workflowStatus === 'APPROVED' || sess.workflowStatus === 'CLOSED') {
      return rec;
    }

    if (rec.status === 'LEAVE') return rec;
    affectedCount += 1;
    return {
      ...rec,
      status: 'LEAVE' as RollCallStatus,
      notes: rec.notes
        ? `${rec.notes} · إجازة معتمدة (${leave.startDate} → ${leave.endDate})`
        : `إجازة معتمدة (${leave.startDate} → ${leave.endDate})`,
      recordedByName: actorName,
      recordedAt: nowIso,
    };
  });

  return { updatedRecords, affectedCount };
}

export function evaluateOfflineMutationConflict(params: {
  mutation: OfflineRollCallMutation;
  serverSession: RollCallSession | null;
  actorRole?: RoleCode | null;
}): { conflict: boolean; reasonAr?: string; reasonEn?: string } {
  const { mutation, serverSession, actorRole } = params;
  if (!serverSession) return { conflict: false };

  const isLockedOnServer =
    serverSession.workflowStatus === 'APPROVED' || serverSession.workflowStatus === 'CLOSED';

  if (isLockedOnServer) {
    if (mutation.type === 'EXCEPTIONAL_EDIT' && canExceptionalOverride(actorRole)) {
      return { conflict: false };
    }
    return {
      conflict: true,
      reasonAr: `تم اعتماد أو إغلاق الكشف (${serverSession.workflowStatus}) مسبقاً على الخادم؛ لا يمكن الكتابة فوقه من المسودة غير المتصلة دون تصحيح استثنائي مخوّل.`,
      reasonEn: `Session is already ${serverSession.workflowStatus} on cloud; stale offline draft cannot overwrite locked records without authorized override.`,
    };
  }

  if (
    typeof mutation.expectedLockVersion === 'number' &&
    serverSession.lockVersion > mutation.expectedLockVersion &&
    mutation.type === 'SUBMIT_SESSION'
  ) {
    return {
      conflict: true,
      reasonAr: `تعارض نسخة الكشف (المتوقع v${mutation.expectedLockVersion}، الحالي v${serverSession.lockVersion}). يرجى المراجعة قبل الإرسال.`,
      reasonEn: `Version conflict (expected v${mutation.expectedLockVersion}, server v${serverSession.lockVersion}). Please review before re-submitting.`,
    };
  }

  return { conflict: false };
}

export function isRecordDeduplicated(records: RollCallRecord[], sessionId: string): boolean {
  const seen = new Set<string>();
  for (const r of records) {
    if (r.sessionId !== sessionId) continue;
    if (seen.has(r.employeeId)) return false;
    seen.add(r.employeeId);
  }
  return true;
}

export function resolveRollCallPersonnel(
  rec: Pick<RollCallRecord, 'employeeId' | 'employeeNumber' | 'employeeNameAr' | 'employeeNameEn'>,
  employees: Employee[]
): {
  employeeNumber: string;
  fullNameAr: string;
  fullNameEn: string;
} {
  const upperNo = (rec.employeeNumber || '').trim().toUpperCase();
  const emp =
    employees.find((e) => e.id === rec.employeeId) ||
    (upperNo
      ? employees.find((e) => e.employeeNumber.trim().toUpperCase() === upperNo)
      : undefined);

  if (!emp) {
    return {
      employeeNumber: rec.employeeNumber,
      fullNameAr: rec.employeeNameAr,
      fullNameEn: rec.employeeNameEn || rec.employeeNameAr,
    };
  }

  return {
    employeeNumber: emp.employeeNumber || rec.employeeNumber,
    fullNameAr: emp.fullNameAr || rec.employeeNameAr,
    fullNameEn: emp.fullNameEn || emp.fullNameAr || rec.employeeNameEn,
  };
}

export function resolveRollCallPersonnelName(
  rec: Pick<RollCallRecord, 'employeeId' | 'employeeNumber' | 'employeeNameAr' | 'employeeNameEn'>,
  employees: Employee[],
  lang: 'ar' | 'en'
): string {
  const info = resolveRollCallPersonnel(rec, employees);
  return lang === 'ar' ? info.fullNameAr : info.fullNameEn;
}

export function harmonizeRollCallRecordWithEmployee(
  rec: RollCallRecord,
  empById: Map<string, Employee>,
  empByNo: Map<string, Employee>
): RollCallRecord {
  const emp =
    empById.get(rec.employeeId) ||
    empByNo.get((rec.employeeNumber || '').trim().toUpperCase());
  if (!emp) return rec;
  const targetAr = emp.fullNameAr || rec.employeeNameAr;
  const targetEn = emp.fullNameEn || emp.fullNameAr || rec.employeeNameEn;
  const targetNo = emp.employeeNumber || rec.employeeNumber;
  if (
    rec.employeeNameAr === targetAr &&
    rec.employeeNameEn === targetEn &&
    rec.employeeNumber === targetNo
  ) {
    return rec;
  }
  return {
    ...rec,
    employeeNumber: targetNo,
    employeeNameAr: targetAr,
    employeeNameEn: targetEn,
  };
}

