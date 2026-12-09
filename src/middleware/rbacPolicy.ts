export interface ServerUserContext {
  uid: string;
  email: string;
  displayName?: string | null;
  roleCode: string;
  employeeId?: string | null;
  assignedDepartmentId?: string | null;
  assignedSiteId?: string | null;
  assignedUnitId?: string | null;
  isActive: boolean;
  isLocked: boolean;
  approvalStatus: string;
  permissionsJson?: string | null;
}

export interface ServerEmployeeRow {
  id: string;
  employeeNumber: string;
  nationalId?: string | null;
  fullNameAr: string;
  fullNameEn: string;
  rankAr?: string | null;
  rankEn?: string | null;
  phone?: string | null;
  email?: string | null;
  branchId: string;
  departmentId: string;
  unitId?: string | null;
  workLocationId: string;
  status: string;
  joinDate: string;
  administrativeNotes?: string | null;
}

export type ServerPermissionMatrix = Record<string, string[]>;

export const SERVER_ROLE_PERMISSIONS: Record<string, ServerPermissionMatrix> = {
  super_admin: {
    '*': ['*'],
  },
  system_admin: {
    dashboard: ['view', 'export'],
    employees: ['view', 'create', 'edit'],
    hr_suspend_account: ['view', 'edit'],
    hr_manage_emp_number: ['view', 'edit'],
    hr_manage_ranks: ['view', 'edit'],
    departments: ['view', 'create', 'edit', 'delete'],
    locations: ['view', 'create', 'edit', 'delete'],
    accounts: ['view', 'create', 'edit', 'delete', 'approve', 'reject'],
    roles: ['view', 'create', 'edit', 'delete'],
    reports: ['view', 'export', 'print'],
    audit: ['view', 'export', 'print'],
    settings: ['view', 'edit'],
    attendance_log: ['view', 'export', 'print'],
  },
  camp_manager: {
    dashboard: ['view', 'export'],
    employees: ['view', 'create', 'edit', 'delete', 'export'],
    hr_suspend_account: ['view', 'edit'],
    hr_manage_ranks: ['view', 'edit'],
    leaves: ['view', 'approve', 'reject', 'export'],
    approvals: ['view', 'approve', 'reject'],
    reports: ['view', 'export', 'print'],
    audit: ['view', 'export'],
    attendance_log: ['view', 'edit', 'approve', 'export'],
  },
  admin: {
    dashboard: ['view', 'export'],
    employees: ['view', 'create', 'edit', 'delete', 'export'],
    hr_suspend_account: ['view', 'edit'],
    hr_manage_emp_number: ['view', 'edit'],
    hr_manage_ranks: ['view', 'edit'],
    leaves: ['view', 'create', 'approve', 'reject'],
    approvals: ['view', 'approve', 'reject'],
    accounts: ['view', 'create', 'edit', 'approve', 'reject'],
    reports: ['view', 'export', 'print'],
    audit: ['view'],
    attendance_log: ['view', 'edit', 'approve', 'export'],
  },
  hr_manager: {
    dashboard: ['view', 'export'],
    employees: ['view', 'create', 'edit', 'delete', 'export'],
    hr_suspend_account: ['view', 'edit'],
    hr_manage_emp_number: ['view', 'edit'],
    hr_manage_ranks: ['view', 'edit'],
    hr_view_salary: ['view'],
    leaves: ['view', 'create', 'approve', 'reject', 'export'],
    payroll: ['view', 'export'],
    approvals: ['view', 'approve', 'reject'],
    accounts: ['view', 'approve', 'reject'],
    reports: ['view', 'export', 'print'],
    attendance_log: ['view', 'edit', 'approve', 'export'],
  },
  hr_officer: {
    dashboard: ['view'],
    employees: ['view', 'create', 'edit'],
    hr_manage_ranks: ['view', 'edit'],
    leaves: ['view', 'create'],
    reports: ['view'],
    attendance_log: ['view'],
  },
  unit_commander: {
    dashboard: ['view'],
    employees: ['view'],
    leaves: ['view', 'approve', 'reject'],
    approvals: ['view', 'approve', 'reject'],
    reports: ['view'],
    attendance_log: ['view'],
  },
  department_manager: {
    dashboard: ['view'],
    employees: ['view'],
    leaves: ['view', 'approve', 'reject'],
    approvals: ['view', 'approve', 'reject'],
    reports: ['view'],
    attendance_log: ['view', 'export'],
  },
  attendance_officer: {
    dashboard: ['view'],
    employees: ['view'],
    leaves: ['view'],
    attendance_log: ['view'],
  },
  reviewer: {
    dashboard: ['view'],
    employees: ['view'],
    leaves: ['view'],
    reports: ['view', 'export', 'print'],
    audit: ['view'],
    attendance_log: ['view', 'export'],
  },
  report_viewer: {
    dashboard: ['view', 'export'],
    employees: ['view', 'export'],
    leaves: ['view'],
    reports: ['view', 'export', 'print'],
    attendance_log: ['view', 'export'],
  },
  supervisor: {
    dashboard: ['view'],
    employees: ['view'],
    leaves: ['view', 'create', 'approve', 'reject'],
    approvals: ['view', 'approve', 'reject'],
    attendance_log: ['view'],
  },
  payroll_officer: {
    dashboard: ['view'],
    employees: ['view'],
    hr_view_salary: ['view'],
    payroll: ['view', 'create', 'edit', 'approve', 'export', 'print'],
    approvals: ['view', 'approve', 'reject'],
    reports: ['view', 'export', 'print'],
    attendance_log: ['view', 'export'],
  },
  employee: {
    dashboard: ['view'],
    leaves: ['view', 'create'],
    attendance_self: ['view', 'create'],
    attendance_log: ['view'],
    profile: ['view', 'edit'],
  },
};

export function isServerFullAuthority(roleCode: string): boolean {
  return (
    roleCode === 'super_admin' ||
    roleCode === 'system_admin' ||
    roleCode === 'camp_manager' ||
    roleCode === 'admin'
  );
}

export function isServerGlobalHrReader(roleCode: string): boolean {
  return (
    isServerFullAuthority(roleCode) ||
    roleCode === 'hr_manager' ||
    roleCode === 'hr_officer' ||
    roleCode === 'payroll_officer' ||
    roleCode === 'reviewer' ||
    roleCode === 'report_viewer'
  );
}

export function parseUserOverrideMap(
  permissionsJson?: string | null
): Record<string, { grant?: string[]; revoke?: string[] }> {
  if (!permissionsJson) return {};
  try {
    const parsed = JSON.parse(permissionsJson);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function hasServerCapability(
  user: ServerUserContext | null | undefined,
  moduleKey: string,
  action: string
): boolean {
  if (!user || !user.isActive || user.isLocked) return false;
  if (user.approvalStatus === 'pending_approval' || user.approvalStatus === 'rejected') {
    return false;
  }

  const overrides = parseUserOverrideMap(user.permissionsJson);
  const modOverride = overrides[moduleKey];
  if (modOverride?.grant?.includes(action)) return true;
  if (modOverride?.revoke?.includes(action)) return false;

  const matrix = SERVER_ROLE_PERMISSIONS[user.roleCode];
  if (!matrix) return false;
  if (matrix['*']?.includes('*')) return true;
  const actions = matrix[moduleKey];
  return Array.isArray(actions) && actions.includes(action);
}

export function canServerAccessEmployee(
  actor: ServerUserContext | null | undefined,
  actorEmployee: ServerEmployeeRow | null | undefined,
  target: ServerEmployeeRow
): boolean {
  if (!actor || !actor.isActive || actor.isLocked) return false;
  if (actor.approvalStatus === 'pending_approval' || actor.approvalStatus === 'rejected') {
    return false;
  }

  if (actor.employeeId && target.id === actor.employeeId) {
    return true;
  }

  if (actor.roleCode === 'employee') {
    return false;
  }

  if (!hasServerCapability(actor, 'employees', 'view') && !hasServerCapability(actor, 'payroll', 'view')) {
    return false;
  }

  if (isServerGlobalHrReader(actor.roleCode)) {
    return true;
  }

  const scopedDeptId = actor.assignedDepartmentId || actorEmployee?.departmentId;
  const scopedSiteId = actor.assignedSiteId || actorEmployee?.workLocationId;
  const scopedUnitId = actor.assignedUnitId || actorEmployee?.unitId;

  if (actor.roleCode === 'unit_commander' || actor.roleCode === 'department_manager') {
    if (actor.assignedUnitId && target.unitId !== actor.assignedUnitId) return false;
    if (scopedDeptId && target.departmentId !== scopedDeptId) return false;
    if (actor.assignedSiteId && target.workLocationId !== actor.assignedSiteId) return false;
    return Boolean(actor.assignedUnitId || scopedDeptId || actor.assignedSiteId || scopedUnitId);
  }

  if (actor.roleCode === 'supervisor' || actor.roleCode === 'attendance_officer') {
    if (actor.assignedUnitId && target.unitId !== actor.assignedUnitId) return false;
    if (scopedSiteId && target.workLocationId !== scopedSiteId) return false;
    if (actor.assignedDepartmentId && target.departmentId !== actor.assignedDepartmentId) {
      return false;
    }
    return true;
  }

  return false;
}

export function filterServerEmployees(
  actor: ServerUserContext,
  actorEmployee: ServerEmployeeRow | null,
  allEmployees: ServerEmployeeRow[]
): ServerEmployeeRow[] {
  return allEmployees.filter((emp) => canServerAccessEmployee(actor, actorEmployee, emp));
}

export function extractServerSuggestedName(email: string): {
  suggestedName: string;
  suggestedUsername: string;
} {
  const local = (email || '').trim().split('@')[0] || '';
  const suggestedUsername = local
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
    suggestedUsername,
  };
}
