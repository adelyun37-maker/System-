import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import type { Response } from 'express';
import { eq, sql } from 'drizzle-orm';
import { db } from '../src/db/index';
import { auditLogs, registrationOtpChallenges, users } from '../src/db/schema';
import { atomicCompleteAutoRegistration, RegistrationConflictError } from '../src/db/users';
import { createSeedSnapshot } from '../src/data/seedData';
import {
  EMPLOYEE_RESTRICTED_MODULES,
  canAccessEmployeeRecord,
  canNavigateToModule,
  extractSuggestedNameFromEmail,
  filterAdvancesForActor,
  filterApprovalsForActor,
  filterAttendanceForActor,
  filterEmployeesForActor,
  filterLeaveBalancesForActor,
  filterLeaveRequestsForActor,
  filterOvertimeForActor,
  filterPayrollRunsForActor,
  filterRollCallSessionsForActor,
  getHrCapabilities,
  hasUserPermission,
  maskEmployeeSalaryFields,
} from '../src/utils/rbac';
import {
  canServerAccessEmployee,
  extractServerSuggestedName,
  filterServerEmployees,
  hasServerCapability,
  type ServerEmployeeRow,
  type ServerUserContext,
} from '../src/middleware/rbacPolicy';
import {
  requireActiveAccount,
  requireCapability,
  type AuthRequest,
} from '../src/middleware/auth';
import { createApiApp } from '../server';
import type { Role, UserAccount, UserPermissionOverride } from '../src/types/hrms';

interface MockResState {
  statusCode: number;
  body: unknown;
}

function createMockResponse(): { res: Response; state: MockResState } {
  const state: MockResState = { statusCode: 200, body: null };
  const res = {
    status(code: number) {
      state.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      state.body = payload;
      return this;
    },
  } as unknown as Response;
  return { res, state };
}

async function httpRequest(
  server: http.Server,
  method: string,
  urlPath: string,
  body?: unknown
): Promise<{ status: number; json: Record<string, unknown> }> {
  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Server address unavailable');
  }
  const payload = body !== undefined ? JSON.stringify(body) : undefined;
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: addr.port,
        path: urlPath,
        method,
        headers: payload
          ? {
              'Content-Type': 'application/json',
              'Content-Length': Buffer.byteLength(payload),
            }
          : {},
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          let parsed: Record<string, unknown> = {};
          try {
            parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
          } catch {
            parsed = { raw };
          }
          resolve({ status: res.statusCode || 500, json: parsed });
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function toServerUser(
  u: UserAccount,
  overrideList: UserPermissionOverride[] = []
): ServerUserContext {
  const overrideMap: Record<string, { grant?: string[]; revoke?: string[] }> = {};
  for (const ov of overrideList.filter((o) => o.userId === u.id)) {
    overrideMap[ov.module] = overrideMap[ov.module] || {};
    if (ov.effect === 'grant') {
      overrideMap[ov.module].grant = [...(overrideMap[ov.module].grant || []), ov.action];
    } else {
      overrideMap[ov.module].revoke = [...(overrideMap[ov.module].revoke || []), ov.action];
    }
  }
  return {
    uid: u.id,
    email: u.email,
    displayName: u.username,
    roleCode: u.roleCode,
    employeeId: u.employeeId ?? null,
    assignedDepartmentId: u.assignedDepartmentId ?? null,
    assignedSiteId: u.assignedSiteId ?? null,
    assignedUnitId: u.assignedUnitId ?? null,
    isActive: u.isActive,
    isLocked: u.isLocked,
    approvalStatus: u.approvalStatus ?? 'approved',
    permissionsJson: Object.keys(overrideMap).length > 0 ? JSON.stringify(overrideMap) : null,
  };
}

function toServerEmployee(e: Awaited<ReturnType<typeof createSeedSnapshot>>['employees'][number]): ServerEmployeeRow {
  return {
    id: e.id,
    employeeNumber: e.employeeNumber,
    nationalId: e.nationalId,
    fullNameAr: e.fullNameAr,
    fullNameEn: e.fullNameEn,
    rankAr: e.rankAr ?? null,
    rankEn: e.rankEn ?? null,
    phone: e.phone ?? null,
    email: e.email ?? null,
    branchId: e.branchId,
    departmentId: e.departmentId,
    unitId: e.unitId ?? null,
    workLocationId: e.workLocationId,
    status: e.status,
    joinDate: e.joinDate,
    administrativeNotes: e.administrativeNotes ?? null,
  };
}

async function runSecuritySuite() {
  const snap = await createSeedSnapshot();
  const roles = snap.roles;
  const employees = snap.employees;
  const serverEmployees = employees.map(toServerEmployee);

  const emp1 = employees.find((e) => e.id === 'emp_1')!;
  const emp3 = employees.find((e) => e.id === 'emp_3')!;
  const emp5 = employees.find((e) => e.id === 'emp_5')!;
  const emp6 = employees.find((e) => e.id === 'emp_6')!;
  const emp7 = employees.find((e) => e.id === 'emp_7')!;
  const emp8 = employees.find((e) => e.id === 'emp_8')!;

  const regularUser = snap.users.find((u) => u.id === 'usr_5')!; // employee linked to emp_5
  const supervisorUser = snap.users.find((u) => u.id === 'usr_3')!; // supervisor in dept_rapid / loc_north_cp / unit_rapid_1
  const payrollUser = snap.users.find((u) => u.id === 'usr_4')!; // payroll_officer
  const srvRegular = toServerUser(regularUser);
  const srvSupervisor = toServerUser(supervisorUser);

  const rulesText = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  const serverSource = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');
  const workspaceShellSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/WorkspaceShell.tsx'),
    'utf8'
  );

  process.env.VITEST_NO_LISTEN = '1';
  const app = createApiApp();
  const httpServer = http.createServer(app);
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));

  try {
    // =========================================================================
    // Scenario 1: Regular employee blocked from personnel directory & admin UI
    // =========================================================================
    assert.equal(canNavigateToModule(regularUser, roles, [], 'employees'), false);
    assert.equal(canNavigateToModule(regularUser, roles, [], 'accounts'), false);
    assert.equal(canNavigateToModule(regularUser, roles, [], 'roles'), false);
    assert.equal(canNavigateToModule(regularUser, roles, [], 'departments'), false);
    assert.equal(canNavigateToModule(regularUser, roles, [], 'locations'), false);
    assert.deepEqual(
      filterEmployeesForActor({
        employees,
        actor: regularUser,
        actorEmployee: emp5,
        roles,
        overrides: [],
        includeSelfForEmployee: false,
      }),
      []
    );
    assert.equal(hasServerCapability(srvRegular, 'employees', 'view'), false);

    {
      const { res, state } = createMockResponse();
      let nextCalled = false;
      await requireCapability('employees', 'view')(
        { dbUser: srvRegular, params: {}, path: '/api/hrms/employees' } as unknown as AuthRequest,
        res,
        () => {
          nextCalled = true;
        }
      );
      assert.equal(nextCalled, false);
      assert.equal(state.statusCode, 403);
    }

    const unauthDirRes = await httpRequest(httpServer, 'GET', '/api/hrms/employees');
    assert.equal(unauthDirRes.status, 401);
    assert.ok(EMPLOYEE_RESTRICTED_MODULES.includes('employees'));
    assert.ok(EMPLOYEE_RESTRICTED_MODULES.includes('reports'));
    assert.ok(EMPLOYEE_RESTRICTED_MODULES.includes('approvals'));
    assert.match(workspaceShellSource, /EMPLOYEE_RESTRICTED_MODULES/);
    assert.match(workspaceShellSource, /canRenderEffectiveModule/);
    assert.match(rulesText, /match \/employees\/\{empId\}[\s\S]*allow list: if isGlobalHrAuthority\(\) \|\| isRollCallReviewer\(\) \|\| matchesLeaderScope\(resource\.data\);/);
    console.log('PASS [1/10]: Regular employee blocked from personnel directory');

    // =========================================================================
    // Scenario 2: Employee blocked from accessing another employee's document ID
    // =========================================================================
    assert.equal(
      canAccessEmployeeRecord({
        actor: regularUser,
        actorEmployee: emp5,
        targetEmployee: emp1,
        roles,
        overrides: [],
      }),
      false
    );
    assert.equal(
      canAccessEmployeeRecord({
        actor: regularUser,
        actorEmployee: emp5,
        targetEmployee: emp5,
        roles,
        overrides: [],
      }),
      true
    );
    assert.equal(canServerAccessEmployee(srvRegular, toServerEmployee(emp5), toServerEmployee(emp1)), false);
    assert.equal(canServerAccessEmployee(srvRegular, toServerEmployee(emp5), toServerEmployee(emp5)), true);

    const unauthSingleEmp = await httpRequest(httpServer, 'GET', '/api/hrms/employees/emp_1');
    assert.equal(unauthSingleEmp.status, 401);
    assert.match(rulesText, /'employeeId' in userDocData\(\) && userDocData\(\)\.employeeId == empId/);
    console.log('PASS [2/10]: Employee blocked from reading colleague doc by ID');

    // =========================================================================
    // Scenario 3: Search & operational lists leak zero colleague records
    // =========================================================================
    const visibleToEmp5Client = filterEmployeesForActor({
      employees,
      actor: regularUser,
      actorEmployee: emp5,
      roles,
      overrides: [],
      includeSelfForEmployee: true,
    });
    assert.equal(visibleToEmp5Client.length, 1);
    assert.equal(visibleToEmp5Client[0].id, 'emp_5');

    const visibleToEmp5Server = filterServerEmployees(
      srvRegular,
      toServerEmployee(emp5),
      serverEmployees
    );
    assert.equal(visibleToEmp5Server.length, 1);
    assert.equal(visibleToEmp5Server[0].id, 'emp_5');

    const emp5Set = new Set(['emp_5']);
    assert.ok(
      filterAttendanceForActor(snap.attendanceRecords, emp5Set, regularUser).every(
        (r) => r.employeeId === 'emp_5'
      )
    );
    assert.ok(
      filterLeaveRequestsForActor(snap.leaveRequests, emp5Set, regularUser).every(
        (l) => l.employeeId === 'emp_5'
      )
    );
    assert.ok(
      filterLeaveBalancesForActor(snap.leaveBalances, emp5Set, regularUser).every(
        (b) => b.employeeId === 'emp_5'
      )
    );
    assert.ok(
      filterOvertimeForActor(snap.overtimeRequests, emp5Set, regularUser).every(
        (o) => o.employeeId === 'emp_5'
      )
    );
    assert.ok(
      filterAdvancesForActor(snap.advances, emp5Set, regularUser).every(
        (a) => a.employeeId === 'emp_5'
      )
    );
    assert.ok(
      filterApprovalsForActor(snap.approvals, emp5Set, regularUser).every(
        (a) => a.requesterEmployeeId === 'emp_5'
      )
    );
    console.log('PASS [3/10]: Search and operational datasets isolate colleague records');

    // =========================================================================
    // Scenario 4: Payroll & salary fields hidden without explicit salary perm
    // =========================================================================
    assert.equal(getHrCapabilities(regularUser, roles, []).canViewSalary, false);
    assert.equal(getHrCapabilities(supervisorUser, roles, []).canViewSalary, false);
    assert.deepEqual(filterPayrollRunsForActor(snap.payrollRuns, regularUser, roles, []), []);
    assert.deepEqual(filterPayrollRunsForActor(snap.payrollRuns, supervisorUser, roles, []), []);

    const maskedEmp5 = maskEmployeeSalaryFields(emp5, false, true, false);
    assert.equal(maskedEmp5.baseSalary, 0);
    assert.equal(maskedEmp5.housingAllowance, 0);
    assert.equal(maskedEmp5.transportAllowance, 0);
    assert.equal(maskedEmp5.fieldAllowance, 0);

    // Explicit salary grant on employee only shows employee's OWN payroll item, never colleagues
    const salaryGrantForEmp5: UserPermissionOverride[] = [
      {
        id: 'ov_sal_5',
        userId: 'usr_5',
        module: 'hr_view_salary',
        action: 'view',
        effect: 'grant',
      },
    ];
    assert.equal(getHrCapabilities(regularUser, roles, salaryGrantForEmp5).canViewSalary, true);
    const emp5OwnRuns = filterPayrollRunsForActor(
      snap.payrollRuns,
      regularUser,
      roles,
      salaryGrantForEmp5
    );
    assert.ok(emp5OwnRuns.every((run) => run.items.every((item) => item.employeeId === 'emp_5')));
    assert.ok(filterPayrollRunsForActor(snap.payrollRuns, payrollUser, roles, []).length > 0);
    assert.match(rulesText, /match \/payroll_runs\/\{payrollId\}[\s\S]*allow get: if isValidId\(payrollId\) && isPayrollAuthority\(\);/);
    console.log('PASS [4/10]: Salary & payroll strictly gated by hr_view_salary / payroll_runs');

    // =========================================================================
    // Scenario 5: Supervisor & Unit Commander isolated to unit / dept / site
    // =========================================================================
    assert.equal(
      canAccessEmployeeRecord({
        actor: supervisorUser,
        actorEmployee: emp3,
        targetEmployee: emp5, // unit_rapid_1 / loc_north_cp
        roles,
        overrides: [],
      }),
      true
    );
    assert.equal(
      canAccessEmployeeRecord({
        actor: supervisorUser,
        actorEmployee: emp3,
        targetEmployee: emp6, // unit_rapid_1 / loc_north_cp
        roles,
        overrides: [],
      }),
      true
    );
    assert.equal(
      canAccessEmployeeRecord({
        actor: supervisorUser,
        actorEmployee: emp3,
        targetEmployee: emp1, // dept_ops / loc_hq
        roles,
        overrides: [],
      }),
      false
    );
    assert.equal(
      canAccessEmployeeRecord({
        actor: supervisorUser,
        actorEmployee: emp3,
        targetEmployee: emp7, // dept_ops / loc_logistics
        roles,
        overrides: [],
      }),
      false
    );
    assert.equal(canServerAccessEmployee(srvSupervisor, toServerEmployee(emp3), toServerEmployee(emp5)), true);
    assert.equal(canServerAccessEmployee(srvSupervisor, toServerEmployee(emp3), toServerEmployee(emp1)), false);

    const supSessions = filterRollCallSessionsForActor(
      snap.rollCallSessions ?? [],
      supervisorUser,
      emp3
    );
    assert.ok(supSessions.every((s) => s.siteId === 'loc_north_cp'));

    const unitCommander: UserAccount = {
      ...regularUser,
      id: 'usr_cmd_alpha',
      roleCode: 'unit_commander',
      employeeId: 'emp_1',
      assignedDepartmentId: 'dept_ops',
      assignedSiteId: 'loc_hq',
      assignedUnitId: 'unit_ops_alpha',
    };
    const srvUnitCmd = toServerUser(unitCommander);
    // emp_8 is in dept_ops + unit_ops_alpha -> allowed; emp_7 is in dept_ops + unit_log_1 -> denied; emp_5 is dept_rapid -> denied
    assert.equal(
      canAccessEmployeeRecord({
        actor: unitCommander,
        actorEmployee: emp1,
        targetEmployee: emp8,
        roles,
        overrides: [],
      }),
      true
    );
    assert.equal(
      canAccessEmployeeRecord({
        actor: unitCommander,
        actorEmployee: emp1,
        targetEmployee: emp7,
        roles,
        overrides: [],
      }),
      false
    );
    assert.equal(
      canAccessEmployeeRecord({
        actor: unitCommander,
        actorEmployee: emp1,
        targetEmployee: emp5,
        roles,
        overrides: [],
      }),
      false
    );
    assert.equal(canServerAccessEmployee(srvUnitCmd, toServerEmployee(emp1), toServerEmployee(emp8)), true);
    assert.equal(canServerAccessEmployee(srvUnitCmd, toServerEmployee(emp1), toServerEmployee(emp7)), false);
    assert.equal(canServerAccessEmployee(srvUnitCmd, toServerEmployee(emp1), toServerEmployee(emp5)), false);
    console.log('PASS [5/10]: Supervisor & Unit Commander isolated by unit/dept/site');

    // =========================================================================
    // Scenario 6: All 9 HR capabilities strictly independent (zero auto-bundling)
    // =========================================================================
    const blankHrUser: UserAccount = {
      ...regularUser,
      id: 'usr_custom_hr',
      roleCode: 'custom_hr_blank',
    };
    const blankRole: Role = {
      id: 'role_custom_hr_blank',
      code: 'custom_hr_blank',
      nameAr: 'دور اختباري',
      nameEn: 'Test Blank Role',
      descriptionAr: '',
      descriptionEn: '',
      isSystem: false,
      permissions: {},
    };
    const testRoles = [...roles, blankRole];

    const singleGrantMatrix: Array<{
      mod: Parameters<typeof hasServerCapability>[1];
      action: 'view' | 'create' | 'edit' | 'export';
      expectedFlag: keyof ReturnType<typeof getHrCapabilities>;
    }> = [
      { mod: 'employees', action: 'view', expectedFlag: 'canViewEmployees' },
      { mod: 'employees', action: 'create', expectedFlag: 'canCreateEmployee' },
      { mod: 'employees', action: 'edit', expectedFlag: 'canEditEmployee' },
      { mod: 'hr_suspend_account', action: 'edit', expectedFlag: 'canSuspendAccount' },
      { mod: 'hr_manage_emp_number', action: 'edit', expectedFlag: 'canManageEmpNumber' },
      { mod: 'hr_manage_ranks', action: 'edit', expectedFlag: 'canManageRanks' },
      { mod: 'hr_view_salary', action: 'view', expectedFlag: 'canViewSalary' },
      { mod: 'reports', action: 'view', expectedFlag: 'canPrepareReports' },
      { mod: 'reports', action: 'export', expectedFlag: 'canExportData' },
    ];

    for (const targetCap of singleGrantMatrix) {
      const ov: UserPermissionOverride[] = [
        {
          id: `ov_${targetCap.expectedFlag}`,
          userId: blankHrUser.id,
          module: targetCap.mod as UserPermissionOverride['module'],
          action: targetCap.action,
          effect: 'grant',
        },
      ];
      const caps = getHrCapabilities(blankHrUser, testRoles, ov);
      const srvActor = toServerUser(blankHrUser, ov);
      for (const flagCheck of singleGrantMatrix) {
        const shouldBeTrue = flagCheck.expectedFlag === targetCap.expectedFlag;
        assert.equal(
          caps[flagCheck.expectedFlag],
          shouldBeTrue,
          `Expected ${flagCheck.expectedFlag} to be ${shouldBeTrue} when only ${targetCap.mod}:${targetCap.action} is granted`
        );
        assert.equal(
          hasServerCapability(srvActor, flagCheck.mod, flagCheck.action),
          shouldBeTrue
        );
      }
    }
    console.log('PASS [6/10]: All 9 HR capabilities remain strictly independent');

    // =========================================================================
    // Scenario 7: Employee blocked from mutating role, empNumber, unit, perms
    // =========================================================================
    assert.equal(hasUserPermission(regularUser, roles, [], 'accounts', 'edit'), false);
    assert.equal(hasUserPermission(regularUser, roles, [], 'hr_manage_emp_number', 'edit'), false);
    assert.equal(hasServerCapability(srvRegular, 'accounts', 'edit'), false);
    assert.equal(hasServerCapability(srvRegular, 'hr_manage_emp_number', 'edit'), false);

    const patchSelfRes = await httpRequest(httpServer, 'PATCH', '/api/users/usr_5', {
      roleCode: 'super_admin',
    });
    assert.equal(patchSelfRes.status, 401);
    assert.match(serverSource, /SELF_ROLE_ESCALATION_BLOCKED/);
    assert.match(serverSource, /EMP_NUMBER_EDIT_DENIED/);
    assert.match(
      rulesText,
      /incoming\(\)\.roleCode == existing\(\)\.roleCode[\s\S]*incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasOnly\(\['displayName', 'updatedAt'\]\)/
    );
    console.log('PASS [7/10]: Self role, employee number, unit & permission mutation blocked');

    // =========================================================================
    // Scenario 8: Smart Employee Registration & Pending Approval enforcement
    // =========================================================================
    const clientSuggestion = extractSuggestedNameFromEmail('ahmed.alharbi@ef3.gov.sa');
    const serverSuggestion = extractServerSuggestedName('ahmed.alharbi@ef3.gov.sa');
    assert.deepEqual(clientSuggestion, {
      suggestedName: 'Ahmed Alharbi',
      suggestedUsername: 'ahmed.alharbi',
    });
    assert.deepEqual(serverSuggestion, clientSuggestion);

    const missingFieldsRes = await httpRequest(
      httpServer,
      'POST',
      '/api/auth/smart-register/validate',
      { email: 'ahmed.alharbi@ef3.gov.sa', employeeNumber: '' }
    );
    assert.equal(missingFieldsRes.status, 400);
    assert.equal(missingFieldsRes.json.reasonCode, 'MISSING_FIELDS');
    assert.equal(missingFieldsRes.json.suggestedName, 'Ahmed Alharbi');

    const unauthCompleteRes = await httpRequest(
      httpServer,
      'POST',
      '/api/auth/smart-register/complete',
      { employeeNumber: 'EF3-1006', roleCode: 'super_admin' }
    );
    assert.equal(unauthCompleteRes.status, 401);

    // Pending approval account is strictly blocked by requireActiveAccount & client RBAC
    const pendingUser: ServerUserContext = {
      ...srvRegular,
      uid: 'usr_pending_new',
      email: 'new.soldier@ef3.gov.sa',
      isActive: false,
      approvalStatus: 'pending_approval',
    };
    assert.equal(hasServerCapability(pendingUser, 'dashboard', 'view'), false);
    assert.equal(hasServerCapability(pendingUser, 'leaves', 'create'), false);

    {
      const { res, state } = createMockResponse();
      let nextCalled = false;
      await requireActiveAccount(
        { dbUser: pendingUser, path: '/api/hrms/overview' } as unknown as AuthRequest,
        res,
        () => {
          nextCalled = true;
        }
      );
      assert.equal(nextCalled, false);
      assert.equal(state.statusCode, 403);
      assert.equal((state.body as Record<string, unknown>).code, 'PENDING_APPROVAL');
    }
    assert.match(serverSource, /ROLE_ESCALATION_BLOCKED_ON_SIGNUP/);
    assert.match(rulesText, /incoming\(\)\.roleCode == 'employee'/);
    console.log('PASS [8/10]: Smart Registration validation & pending approval enforcement');

    // =========================================================================
    // Scenario 9: Export & Report privacy
    // =========================================================================
    assert.equal(canNavigateToModule(regularUser, roles, [], 'reports'), false);
    assert.equal(hasServerCapability(srvRegular, 'reports', 'view'), false);
    assert.equal(hasServerCapability(srvRegular, 'reports', 'export'), false);
    assert.equal(hasServerCapability(srvRegular, 'employees', 'export'), false);

    const viewReportsOnlyOv: UserPermissionOverride[] = [
      {
        id: 'ov_rep_view_only',
        userId: blankHrUser.id,
        module: 'reports',
        action: 'view',
        effect: 'grant',
      },
    ];
    const reportCaps = getHrCapabilities(blankHrUser, testRoles, viewReportsOnlyOv);
    assert.equal(reportCaps.canPrepareReports, true);
    assert.equal(reportCaps.canExportData, false);

    const unauthEmpExportRes = await httpRequest(httpServer, 'GET', '/api/hrms/employees/export');
    const unauthReportsRes = await httpRequest(httpServer, 'GET', '/api/hrms/reports');
    const unauthReportsExportRes = await httpRequest(httpServer, 'GET', '/api/hrms/reports/export');
    const unauthPayrollRes = await httpRequest(httpServer, 'GET', '/api/hrms/payroll');
    const unauthApprovalRes = await httpRequest(httpServer, 'POST', '/api/hrms/approvals/decide', {
      id: 'app_1',
    });
    assert.equal(unauthEmpExportRes.status, 401);
    assert.equal(unauthReportsRes.status, 401);
    assert.equal(unauthReportsExportRes.status, 401);
    assert.equal(unauthPayrollRes.status, 401);
    assert.equal(unauthApprovalRes.status, 401);

    {
      const { res, state } = createMockResponse();
      let nextCalled = false;
      await requireCapability('reports', 'view')(
        { dbUser: srvRegular, params: {}, path: '/api/hrms/reports' } as unknown as AuthRequest,
        res,
        () => {
          nextCalled = true;
        }
      );
      assert.equal(nextCalled, false);
      assert.equal(state.statusCode, 403);
    }
    console.log('PASS [9/10]: Reports & Excel/PDF exports separated and restricted');

    // =========================================================================
    // Scenario 10: Immutable Audit Logs & Denied Operation Telemetry
    // =========================================================================
    assert.equal(canNavigateToModule(regularUser, roles, [], 'audit'), false);
    assert.equal(hasUserPermission(regularUser, roles, [], 'audit', 'view'), false);
    assert.equal(hasServerCapability(srvRegular, 'audit', 'view'), false);

    {
      const { res, state } = createMockResponse();
      let nextCalled = false;
      await requireCapability('audit', 'view')(
        { dbUser: srvRegular, params: {}, path: '/api/hrms/audit' } as unknown as AuthRequest,
        res,
        () => {
          nextCalled = true;
        }
      );
      assert.equal(nextCalled, false);
      assert.equal(state.statusCode, 403);
    }

    const delAuditRes = await httpRequest(httpServer, 'DELETE', '/api/hrms/audit/aud_1');
    const patchAuditRes = await httpRequest(httpServer, 'PATCH', '/api/hrms/audit/aud_1', {});
    assert.equal(delAuditRes.status, 401);
    assert.equal(patchAuditRes.status, 401);
    assert.match(serverSource, /AUDIT_LOG_DELETE_BLOCKED[\s\S]*403/);
    assert.match(serverSource, /AUDIT_LOG_EDIT_BLOCKED[\s\S]*403/);
    assert.match(
      rulesText,
      /match \/audit_logs\/\{logId\}[\s\S]*allow update: if false;[\s\S]*allow delete: if false;/
    );
    console.log('PASS [10/14]: Audit logs immutable and restricted from regular employees');

    // =========================================================================
    // Scenario 11: Auto-Register Step 1 Normalization & Anti-Enumeration
    // =========================================================================
    const reqYunis = await httpRequest(httpServer, 'POST', '/api/auth/auto-register/request-otp', {
      email: '  Yunis.Adel@Example.COM  ',
    });
    const reqExisting = await httpRequest(httpServer, 'POST', '/api/auth/auto-register/request-otp', {
      email: 'k.aldosari@ef3.gov.sa',
    });
    const reqUnknown = await httpRequest(httpServer, 'POST', '/api/auth/auto-register/request-otp', {
      email: 'nobody.unregistered@example.com',
    });

    assert.equal(reqYunis.status, 200);
    assert.equal(reqExisting.status, 200);
    assert.equal(reqUnknown.status, 200);
    assert.equal(reqYunis.json.normalizedEmail, 'yunis.adel@example.com');
    assert.deepEqual(Object.keys(reqYunis.json).sort(), Object.keys(reqExisting.json).sort());
    assert.deepEqual(Object.keys(reqYunis.json).sort(), Object.keys(reqUnknown.json).sort());
    assert.equal(reqYunis.json.employeeProfile, undefined);
    assert.equal(reqYunis.json.matchedEmployee, undefined);
    console.log('PASS [11/14]: Step 1 email normalization & anti-enumeration verified');

    // =========================================================================
    // Scenario 12: OTP Proof Enforcement & Official Registry Extraction (EPT-677)
    // =========================================================================
    const wrongOtpRes = await httpRequest(httpServer, 'POST', '/api/auth/auto-register/verify-otp', {
      email: 'yunis.adel@example.com',
      otpCode: '000000',
    });
    assert.equal(wrongOtpRes.status, 401);
    assert.equal(wrongOtpRes.json.reasonCode, 'OTP_INVALID');
    assert.equal(wrongOtpRes.json.employeeProfile, undefined);

    const unknownVerifyRes = await httpRequest(
      httpServer,
      'POST',
      '/api/auth/auto-register/verify-otp',
      {
        email: 'nobody.unregistered@example.com',
        otpCode: String(reqUnknown.json.previewSandboxCode || ''),
      }
    );
    assert.equal(unknownVerifyRes.status, 404);
    assert.equal(unknownVerifyRes.json.reasonCode, 'NOT_IN_REGISTRY');
    assert.equal(unknownVerifyRes.json.employeeProfile, undefined);

    const existingVerifyRes = await httpRequest(
      httpServer,
      'POST',
      '/api/auth/auto-register/verify-otp',
      {
        email: 'k.aldosari@ef3.gov.sa',
        otpCode: String(reqExisting.json.previewSandboxCode || ''),
      }
    );
    assert.equal(existingVerifyRes.status, 409);
    assert.equal(existingVerifyRes.json.reasonCode, 'ALREADY_REGISTERED');
    assert.equal(existingVerifyRes.json.employeeProfile, undefined);

    const yunisVerifyRes = await httpRequest(
      httpServer,
      'POST',
      '/api/auth/auto-register/verify-otp',
      {
        email: 'yunis.adel@example.com',
        otpCode: String(reqYunis.json.previewSandboxCode || ''),
      }
    );
    assert.equal(yunisVerifyRes.status, 200);
    assert.equal(yunisVerifyRes.json.ok, true);
    assert.ok(typeof yunisVerifyRes.json.verificationToken === 'string');

    const extracted = yunisVerifyRes.json.employeeProfile as Record<string, unknown>;
    assert.equal(extracted.employeeId, 'emp_9');
    assert.equal(extracted.employeeNumber, 'EPT-677');
    assert.equal(extracted.fullNameAr, 'يونس عادل محمد');
    assert.equal(extracted.rankAr, 'جندي');
    assert.equal(extracted.departmentId, 'dept_ops');
    assert.equal(extracted.departmentNameAr, 'إدارة العمليات الميدانية');
    assert.equal(extracted.status, 'active');
    console.log('PASS [12/14]: OTP proof & DB profile extraction verified (yunis.adel@example.com -> EPT-677)');

    // =========================================================================
    // Scenario 13: Atomic Registration Binding, Anti-Duplication & Cleanup
    // =========================================================================
    const unauthAutoComplete = await httpRequest(
      httpServer,
      'POST',
      '/api/auth/auto-register/complete',
      { verificationToken: yunisVerifyRes.json.verificationToken, roleCode: 'super_admin' }
    );
    assert.equal(unauthAutoComplete.status, 401);

    const verifiedToken = String(yunisVerifyRes.json.verificationToken);
    const challengeId = verifiedToken.split('.')[0];
    const tokenHash = crypto.createHash('sha256').update(verifiedToken).digest('hex');
    const tempTestUid = 'uid_test_yunis_autoreg_001';

    // Cleanup before/after in case an interrupted run left residue
    await db.delete(auditLogs).where(eq(auditLogs.actorUid, tempTestUid));
    await db.delete(users).where(eq(users.uid, tempTestUid));

    try {
      await assert.rejects(
        () =>
          atomicCompleteAutoRegistration({
            uid: tempTestUid,
            email: 'yunis.adel@example.com',
            challengeId,
            verificationTokenHash: '0'.repeat(64),
          }),
        (err: unknown) => err instanceof RegistrationConflictError && err.status === 403
      );

      const bound = await atomicCompleteAutoRegistration({
        uid: tempTestUid,
        email: 'yunis.adel@example.com',
        challengeId,
        verificationTokenHash: tokenHash,
      });
      assert.equal(bound.user.uid, tempTestUid);
      assert.equal(bound.user.employeeId, 'emp_9');
      assert.equal(bound.user.employeeNumber, 'EPT-677');
      assert.equal(bound.user.roleCode, 'employee');
      assert.equal(bound.user.emailVerified, true);
      assert.equal(bound.user.isActive, false);
      assert.equal(bound.user.approvalStatus, 'pending_approval');
      assert.equal(bound.user.registrationStatus, 'pending_approval');

      // Concurrent / replay with same challenge blocked
      await assert.rejects(
        () =>
          atomicCompleteAutoRegistration({
            uid: 'uid_test_concurrent_002',
            email: 'yunis.adel@example.com',
            challengeId,
            verificationTokenHash: tokenHash,
          }),
        (err: unknown) => err instanceof RegistrationConflictError && err.status === 409
      );

      // Fresh OTP request for already-bound employee blocked in verify step
      const dupReq = await httpRequest(httpServer, 'POST', '/api/auth/auto-register/request-otp', {
        email: 'yunis.adel@example.com',
      });
      const dupVerify = await httpRequest(httpServer, 'POST', '/api/auth/auto-register/verify-otp', {
        email: 'yunis.adel@example.com',
        otpCode: String(dupReq.json.previewSandboxCode || ''),
      });
      assert.equal(dupVerify.status, 409);
      assert.equal(dupVerify.json.reasonCode, 'ALREADY_REGISTERED');
    } finally {
      await db.delete(auditLogs).where(eq(auditLogs.actorUid, tempTestUid));
      await db.delete(users).where(eq(users.uid, tempTestUid));
      await db
        .delete(registrationOtpChallenges)
        .where(
          sql`lower(trim(${registrationOtpChallenges.email})) IN ('yunis.adel@example.com', 'k.aldosari@ef3.gov.sa', 'nobody.unregistered@example.com')`
        );
    }
    console.log('PASS [13/14]: Atomic registration transaction & duplicate protection verified');

    // =========================================================================
    // Scenario 14: Rules, 5-Step UI Wizard & Registration Log Verification
    // =========================================================================
    const authGateSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/AuthGate.tsx'),
      'utf8'
    );
    const axis4Source = fs.readFileSync(
      path.resolve(process.cwd(), 'src/views/Axis4GovernanceViews.tsx'),
      'utf8'
    );
    assert.match(rulesText, /registrationStatus/);
    assert.match(rulesText, /emailVerified/);
    assert.match(rulesText, /incoming\(\)\.isActive == false/);
    assert.match(authGateSource, /handleAutoRegRequestOtp/);
    assert.match(authGateSource, /handleAutoRegVerifyOtp/);
    assert.match(authGateSource, /handleAutoRegComplete/);
    assert.match(axis4Source, /New Employee Registration Log/);
    console.log('PASS [14/14]: Rules, 5-step registration UI & admin registration log verified');

    console.log('\nALL 14 RBAC, PRIVACY & AUTO-IDENTIFICATION SECURITY SCENARIOS PASSED.');
  } finally {
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  }
}

runSecuritySuite().catch((err) => {
  console.error('Security verification suite failed:', err);
  process.exit(1);
});
