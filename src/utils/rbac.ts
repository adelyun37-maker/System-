import type {
  ApprovalRequest,
  AttendanceDevice,
  AttendancePhoto,
  AttendanceRecord,
  Department,
  Employee,
  EmployeeAdvance,
  LeaveBalance,
  LeaveRequest,
  ModuleKey,
  OvertimeRequest,
  PayrollRun,
  PermissionAction,
  Role,
  RoleCode,
  RollCallRecord,
  RollCallSession,
  UserAccount,
  UserPermissionOverride,
  WorkLocation,
} from '../types/hrms';

export const CORE_RBAC_ROLE_ORDER: RoleCode[] = [
  'super_admin',
  'system_admin',
  'hr_manager',
  'hr_officer',
  'unit_commander',
  'supervisor',
  'employee',
];

export interface HrCapabilities {
  canViewEmployees: boolean;
  canCreateEmployee: boolean;
  canEditEmployee: boolean;
  canDeleteEmployee: boolean;
  canSuspendAccount: boolean;
  canManageEmpNumber: boolean;
  canManageRanks: boolean;
  canViewSalary: boolean;
  canPrepareReports: boolean;
  canExportData: boolean;
}

export function isFullAuthorityRole(roleCode?: RoleCode | null): boolean {
  return (
    roleCode === 'super_admin' ||
    roleCode === 'system_admin' ||
    roleCode === 'camp_manager' ||
    roleCode === 'admin'
  );
}

export function isGlobalHrReaderRole(roleCode?: RoleCode | null): boolean {
  return (
    isFullAuthorityRole(roleCode) ||
    roleCode === 'hr_manager' ||
    roleCode === 'hr_officer' ||
    roleCode === 'payroll_officer' ||
    roleCode === 'reviewer' ||
    roleCode === 'report_viewer'
  );
}

export function isScopedLeadershipRole(roleCode?: RoleCode | null): boolean {
  return (
    roleCode === 'unit_commander' ||
    roleCode === 'department_manager' ||
    roleCode === 'supervisor' ||
    roleCode === 'attendance_officer'
  );
}

export function isRegularEmployeeRole(roleCode?: RoleCode | null): boolean {
  return !roleCode || roleCode === 'employee';
}

export function hasUserPermission(
  user: UserAccount | null,
  roles: Role[],
  overrides: UserPermissionOverride[],
  moduleKey: ModuleKey,
  action: PermissionAction
): boolean {
  if (!user || !user.isActive || user.isLocked) return false;
  if (user.approvalStatus === 'pending_approval' || user.approvalStatus === 'rejected') {
    return false;
  }

  const override = overrides.find(
    (o) => o.userId === user.id && o.module === moduleKey && o.action === action
  );
  if (override && override.effect === 'grant') return true;
  if (override && override.effect === 'revoke') return false;

  const role = roles.find((r) => r.code === user.roleCode);
  if (!role) return false;
  const actions = role.permissions[moduleKey];
  return Array.isArray(actions) && actions.includes(action);
}

/**
 * Computes all 9 independent HR capabilities WITHOUT cross-granting or bundling:
 * granting one permission never automatically unlocks another.
 */
export function getHrCapabilities(
  user: UserAccount | null,
  roles: Role[],
  overrides: UserPermissionOverride[]
): HrCapabilities {
  if (!user || !user.isActive || user.isLocked) {
    return {
      canViewEmployees: false,
      canCreateEmployee: false,
      canEditEmployee: false,
      canDeleteEmployee: false,
      canSuspendAccount: false,
      canManageEmpNumber: false,
      canManageRanks: false,
      canViewSalary: false,
      canPrepareReports: false,
      canExportData: false,
    };
  }

  const check = (mod: ModuleKey, action: PermissionAction) =>
    hasUserPermission(user, roles, overrides, mod, action);

  return {
    canViewEmployees: check('employees', 'view'),
    canCreateEmployee: check('employees', 'create'),
    canEditEmployee: check('employees', 'edit'),
    canDeleteEmployee: check('employees', 'delete'),
    canSuspendAccount: check('hr_suspend_account', 'edit'),
    canManageEmpNumber: check('hr_manage_emp_number', 'edit'),
    canManageRanks: check('hr_manage_ranks', 'edit'),
    canViewSalary: check('hr_view_salary', 'view'),
    canPrepareReports: check('reports', 'view'),
    canExportData: check('reports', 'export') || check('employees', 'export'),
  };
}

/**
 * Checks whether the actor has permission to read a specific employee record.
 * - Employees can ONLY access their own linked employee record.
 * - Unit commanders & supervisors can access ONLY employees in their assigned unit / dept / site.
 * - Global HR / Admins with employees:view (or payroll:view for payroll_officer) can access records.
 */
export function canAccessEmployeeRecord(params: {
  actor: UserAccount | null;
  actorEmployee: Employee | null;
  targetEmployee: Employee;
  roles: Role[];
  overrides: UserPermissionOverride[];
}): boolean {
  const { actor, actorEmployee, targetEmployee, roles, overrides } = params;
  if (!actor || !actor.isActive || actor.isLocked) return false;
  if (actor.approvalStatus === 'pending_approval' || actor.approvalStatus === 'rejected') {
    return false;
  }

  // Own profile is always accessible by the employee themselves
  if (actor.employeeId && targetEmployee.id === actor.employeeId) {
    return true;
  }

  // Regular employee NEVER sees colleagues
  if (isRegularEmployeeRole(actor.roleCode)) {
    return false;
  }

  const canViewPersonnel =
    hasUserPermission(actor, roles, overrides, 'employees', 'view') ||
    hasUserPermission(actor, roles, overrides, 'rollcall_sessions', 'view') ||
    hasUserPermission(actor, roles, overrides, 'attendance_batch', 'view') ||
    hasUserPermission(actor, roles, overrides, 'payroll', 'view');

  if (!canViewPersonnel) {
    return false;
  }

  if (isGlobalHrReaderRole(actor.roleCode)) {
    return true;
  }

  const scopedUnitId = actor.assignedUnitId || actorEmployee?.unitId;
  const scopedDeptId = actor.assignedDepartmentId || actorEmployee?.departmentId;
  const scopedSiteId = actor.assignedSiteId || actorEmployee?.workLocationId;

  if (actor.roleCode === 'unit_commander' || actor.roleCode === 'department_manager') {
    if (actor.assignedUnitId && targetEmployee.unitId !== actor.assignedUnitId) return false;
    if (scopedDeptId && targetEmployee.departmentId !== scopedDeptId) return false;
    if (actor.assignedSiteId && targetEmployee.workLocationId !== actor.assignedSiteId) return false;
    return Boolean(actor.assignedUnitId || scopedDeptId || actor.assignedSiteId || !scopedUnitId);
  }

  if (actor.roleCode === 'supervisor' || actor.roleCode === 'attendance_officer') {
    if (actor.assignedUnitId && targetEmployee.unitId !== actor.assignedUnitId) return false;
    if (scopedSiteId && targetEmployee.workLocationId !== scopedSiteId) return false;
    if (actor.assignedDepartmentId && targetEmployee.departmentId !== actor.assignedDepartmentId) {
      return false;
    }
    return true;
  }

  return false;
}

export function maskEmployeeSalaryFields(
  emp: Employee,
  canViewSalary: boolean,
  isSelf: boolean,
  actorCanViewOwnSalary: boolean
): Employee {
  const allowSalary = canViewSalary || (isSelf && actorCanViewOwnSalary);
  if (allowSalary) return emp;
  return {
    ...emp,
    baseSalary: 0,
    housingAllowance: 0,
    transportAllowance: 0,
    fieldAllowance: 0,
  };
}

export function filterEmployeesForActor(params: {
  employees: Employee[];
  actor: UserAccount | null;
  actorEmployee: Employee | null;
  roles: Role[];
  overrides: UserPermissionOverride[];
  includeSelfForEmployee?: boolean;
  includeDeleted?: boolean;
}): Employee[] {
  const {
    employees,
    actor,
    actorEmployee,
    roles,
    overrides,
    includeSelfForEmployee = true,
    includeDeleted = false,
  } = params;
  if (!actor || !actor.isActive || actor.isLocked) return [];

  const caps = getHrCapabilities(actor, roles, overrides);
  const canViewOwnSalary = caps.canViewSalary || hasUserPermission(actor, roles, overrides, 'payroll', 'view');

  return employees
    .filter((emp) => {
      if (!includeDeleted && emp.isDeleted) return false;
      const isSelf = actor.employeeId === emp.id;
      if (isRegularEmployeeRole(actor.roleCode)) {
        return includeSelfForEmployee && isSelf;
      }
      return canAccessEmployeeRecord({
        actor,
        actorEmployee,
        targetEmployee: emp,
        roles,
        overrides,
      });
    })
    .map((emp) =>
      maskEmployeeSalaryFields(
        emp,
        caps.canViewSalary,
        actor.employeeId === emp.id,
        canViewOwnSalary
      )
    );
}

export function getAllowedEmployeeIdSet(params: {
  employees: Employee[];
  actor: UserAccount | null;
  actorEmployee: Employee | null;
  roles: Role[];
  overrides: UserPermissionOverride[];
}): Set<string> {
  const filtered = filterEmployeesForActor(params);
  return new Set(filtered.map((e) => e.id));
}

export function filterSitesForActor(
  sites: WorkLocation[],
  actor: UserAccount | null,
  actorEmployee: Employee | null,
  options?: { includeDeleted?: boolean }
): WorkLocation[] {
  if (!actor || !actor.isActive || actor.isLocked) return [];
  const activeSites = options?.includeDeleted ? sites : sites.filter((s) => !s.isDeleted);
  if (isGlobalHrReaderRole(actor.roleCode)) return activeSites;

  const scopedSiteId = actor.assignedSiteId || actorEmployee?.workLocationId;
  if (isRegularEmployeeRole(actor.roleCode)) {
    return scopedSiteId ? activeSites.filter((s) => s.id === scopedSiteId) : [];
  }
  if (scopedSiteId) {
    return activeSites.filter((s) => s.id === scopedSiteId);
  }
  const scopedDeptId = actor.assignedDepartmentId || actorEmployee?.departmentId;
  if (scopedDeptId) {
    return activeSites.filter((s) => !s.departmentId || s.departmentId === scopedDeptId);
  }
  return activeSites;
}

export function filterDepartmentsForActor(
  departments: Department[],
  actor: UserAccount | null,
  actorEmployee: Employee | null,
  options?: { includeDeleted?: boolean }
): Department[] {
  if (!actor || !actor.isActive || actor.isLocked) return [];
  const activeDepts = options?.includeDeleted
    ? departments
    : departments.filter((d) => !d.isDeleted);
  if (isGlobalHrReaderRole(actor.roleCode)) return activeDepts;

  const scopedDeptId = actor.assignedDepartmentId || actorEmployee?.departmentId;
  if (scopedDeptId) {
    return activeDepts.filter((d) => d.id === scopedDeptId || d.parentDepartmentId === scopedDeptId);
  }
  return activeDepts;
}

export function filterAttendanceForActor(
  records: AttendanceRecord[],
  allowedEmployeeIds: Set<string>,
  actor: UserAccount | null
): AttendanceRecord[] {
  if (!actor) return [];
  if (isRegularEmployeeRole(actor.roleCode)) {
    return records.filter((r) => r.employeeId === actor.employeeId);
  }
  if (isGlobalHrReaderRole(actor.roleCode)) return records;
  return records.filter((r) => allowedEmployeeIds.has(r.employeeId));
}

export function filterPhotosForActor(
  photos: AttendancePhoto[],
  allowedEmployeeIds: Set<string>,
  actor: UserAccount | null
): AttendancePhoto[] {
  if (!actor) return [];
  if (isRegularEmployeeRole(actor.roleCode)) {
    return photos.filter((p) => p.employeeId === actor.employeeId);
  }
  if (isGlobalHrReaderRole(actor.roleCode)) return photos;
  return photos.filter((p) => allowedEmployeeIds.has(p.employeeId));
}

export function filterDevicesForActor(
  devices: AttendanceDevice[],
  allowedEmployeeIds: Set<string>,
  actor: UserAccount | null
): AttendanceDevice[] {
  if (!actor) return [];
  if (isRegularEmployeeRole(actor.roleCode)) {
    return devices.filter((d) => d.employeeId === actor.employeeId);
  }
  if (isGlobalHrReaderRole(actor.roleCode)) return devices;
  return devices.filter((d) => allowedEmployeeIds.has(d.employeeId));
}

export function filterLeaveRequestsForActor(
  leaves: LeaveRequest[],
  allowedEmployeeIds: Set<string>,
  actor: UserAccount | null
): LeaveRequest[] {
  if (!actor) return [];
  if (isRegularEmployeeRole(actor.roleCode)) {
    return leaves.filter((l) => l.employeeId === actor.employeeId);
  }
  if (isGlobalHrReaderRole(actor.roleCode)) return leaves;
  return leaves.filter((l) => allowedEmployeeIds.has(l.employeeId));
}

export function filterLeaveBalancesForActor(
  balances: LeaveBalance[],
  allowedEmployeeIds: Set<string>,
  actor: UserAccount | null
): LeaveBalance[] {
  if (!actor) return [];
  if (isRegularEmployeeRole(actor.roleCode)) {
    return balances.filter((b) => b.employeeId === actor.employeeId);
  }
  if (isGlobalHrReaderRole(actor.roleCode)) return balances;
  return balances.filter((b) => allowedEmployeeIds.has(b.employeeId));
}

export function filterOvertimeForActor(
  overtime: OvertimeRequest[],
  allowedEmployeeIds: Set<string>,
  actor: UserAccount | null
): OvertimeRequest[] {
  if (!actor) return [];
  if (isRegularEmployeeRole(actor.roleCode)) {
    return overtime.filter((o) => o.employeeId === actor.employeeId);
  }
  if (isGlobalHrReaderRole(actor.roleCode)) return overtime;
  return overtime.filter((o) => allowedEmployeeIds.has(o.employeeId));
}

export function filterAdvancesForActor(
  advances: EmployeeAdvance[],
  allowedEmployeeIds: Set<string>,
  actor: UserAccount | null
): EmployeeAdvance[] {
  if (!actor) return [];
  if (isRegularEmployeeRole(actor.roleCode)) {
    return advances.filter((a) => a.employeeId === actor.employeeId);
  }
  if (isGlobalHrReaderRole(actor.roleCode)) return advances;
  return advances.filter((a) => allowedEmployeeIds.has(a.employeeId));
}

export function filterApprovalsForActor(
  approvals: ApprovalRequest[],
  allowedEmployeeIds: Set<string>,
  actor: UserAccount | null
): ApprovalRequest[] {
  if (!actor) return [];
  if (isRegularEmployeeRole(actor.roleCode)) {
    return approvals.filter((a) => a.requesterEmployeeId === actor.employeeId);
  }
  if (isGlobalHrReaderRole(actor.roleCode)) return approvals;
  return approvals.filter((a) => allowedEmployeeIds.has(a.requesterEmployeeId));
}

export function filterPayrollRunsForActor(
  runs: PayrollRun[],
  actor: UserAccount | null,
  roles: Role[],
  overrides: UserPermissionOverride[]
): PayrollRun[] {
  if (!actor) return [];
  const caps = getHrCapabilities(actor, roles, overrides);
  const canPayroll = hasUserPermission(actor, roles, overrides, 'payroll', 'view');

  if (!caps.canViewSalary && !canPayroll) {
    return [];
  }

  if (
    isFullAuthorityRole(actor.roleCode) ||
    actor.roleCode === 'hr_manager' ||
    actor.roleCode === 'payroll_officer'
  ) {
    return runs;
  }

  // Regular employees or scoped roles ONLY ever see their own payslip line
  return runs
    .map((run) => {
      const ownItems = run.items.filter((i) => i.employeeId === actor.employeeId);
      if (ownItems.length === 0) return null;
      const ownNet = ownItems.reduce((s, i) => s + i.netSalary, 0);
      const ownGross = ownItems.reduce(
        (s, i) => s + i.baseSalary + i.allowances + i.overtimePay,
        0
      );
      const ownDed = ownItems.reduce(
        (s, i) => s + i.deductions + i.advanceDeduction,
        0
      );
      return {
        ...run,
        items: ownItems,
        employeeCount: ownItems.length,
        totalGross: ownGross,
        totalDeductions: ownDed,
        totalNet: ownNet,
      } satisfies PayrollRun;
    })
    .filter((r): r is PayrollRun => r !== null);
}

export function filterRollCallSessionsForActor(
  sessions: RollCallSession[],
  actor: UserAccount | null,
  actorEmployee: Employee | null
): RollCallSession[] {
  if (!actor) return [];
  if (isRegularEmployeeRole(actor.roleCode)) return [];
  if (isGlobalHrReaderRole(actor.roleCode)) return sessions;

  const scopedSiteId = actor.assignedSiteId || actorEmployee?.workLocationId;
  const scopedDeptId = actor.assignedDepartmentId || actorEmployee?.departmentId;
  const scopedUnitId = actor.assignedUnitId;

  return sessions.filter((s) => {
    if (scopedUnitId && s.unitId && s.unitId !== scopedUnitId) return false;
    if (actor.roleCode === 'unit_commander' || actor.roleCode === 'department_manager') {
      if (scopedDeptId && s.departmentId && s.departmentId !== scopedDeptId) return false;
      if (actor.assignedSiteId && s.siteId !== actor.assignedSiteId) return false;
      return true;
    }
    if (scopedSiteId && s.siteId !== scopedSiteId) return false;
    return true;
  });
}

export function filterRollCallRecordsForActor(
  records: RollCallRecord[],
  allowedEmployeeIds: Set<string>,
  actor: UserAccount | null
): RollCallRecord[] {
  if (!actor) return [];
  if (isRegularEmployeeRole(actor.roleCode)) {
    return records.filter((r) => r.employeeId === actor.employeeId);
  }
  if (isGlobalHrReaderRole(actor.roleCode)) return records;
  return records.filter((r) => allowedEmployeeIds.has(r.employeeId));
}

export const EMPLOYEE_RESTRICTED_MODULES: readonly ModuleKey[] = [
  'employees',
  'departments',
  'locations',
  'shifts',
  'devices',
  'rollcall_sessions',
  'rollcall_morning',
  'rollcall_evening',
  'rollcall_night',
  'rollcall_review',
  'rollcall_history',
  'attendance_batch',
  'attendance_photos',
  'approvals',
  'accounts',
  'roles',
  'reports',
  'audit',
  'settings',
  'php_bridge',
];

export function canNavigateToModule(
  user: UserAccount | null,
  roles: Role[],
  overrides: UserPermissionOverride[],
  moduleKey: ModuleKey
): boolean {
  if (!user) return false;
  if (moduleKey === 'auth_portal') return true;

  // Regular employees are strictly blocked from personnel directory & admin modules
  if (isRegularEmployeeRole(user.roleCode) && EMPLOYEE_RESTRICTED_MODULES.includes(moduleKey)) {
    return false;
  }

  return hasUserPermission(user, roles, overrides, moduleKey, 'view');
}

/**
 * Extracts a clean suggested display name and username from an email address.
 * Example: "ahmed.alharbi@ef3.gov.sa" -> { suggestedName: "Ahmed Alharbi", suggestedUsername: "ahmed.alharbi" }
 */
export function extractSuggestedNameFromEmail(email: string): {
  suggestedName: string;
  suggestedUsername: string;
} {
  const local = (email || '').trim().split('@')[0] || '';
  const cleanedUsername = local
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 40);
  const words = local
    .replace(/[._-]+/g, ' ')
    .replace(/\d+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const suggestedName = words
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
  return {
    suggestedName: suggestedName || local,
    suggestedUsername: cleanedUsername,
  };
}
