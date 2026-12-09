# Security Specification & Threat Model — HRMS RBAC & Privacy Hardening

## Core Privacy & Access Invariants
1. **Employee Directory Isolation (`employees`)**:
   - Regular employees (`roleCode == 'employee'`) CANNOT list `/employees`, CANNOT query colleagues, and CANNOT read `/employees/{otherEmpId}` even if knowing the document ID.
   - Regular employees may ONLY read their own linked record `/employees/{ownEmployeeId}`.
   - Scoped leaders (`unit_commander`, `supervisor`, `department_manager`, `attendance_officer`) may ONLY read employees matching their assigned unit/department/site and NEVER write official employee records (`/employees`).
   - Only `super_admin`, `system_admin`, `camp_manager`, `admin`, `hr_manager`, and `hr_officer` may write employee records (with employee deletion restricted to non-officer HR/admin authorities).
2. **Account Self-Mutation & Privilege Escalation Prevention (`users`)**:
   - Self-registration forces `roleCode: 'employee'` and blocks non-employee creation.
   - Owners updating `/users/{uid}` CANNOT change `roleCode`, `employeeId`, `employeeNumber`, `assignedDepartmentId`, `assignedSiteId`, `assignedUnitId`, `approvalStatus`, `isActive`, or `isLocked`. Only `super_admin` / `system_admin` / `admin` may approve accounts or elevate roles.
3. **Attendance, Leave Balances & Payroll Isolation**:
   - `/payroll_runs` is accessible ONLY to HR/Payroll/Admin authorities (NEVER regular employees or field supervisors).
   - `/leave_balances`, `/attendance_sessions`, and `/attendance_records` disallow broad collection listing by regular employees (`employee` is restricted strictly to `employeeId == ownEmployeeId`).
4. **Immutable Audit Trail (`audit_logs`)**:
   - Authenticated users may append entries with `actorUid == request.auth.uid` and `createdAt == request.time`.
   - Updating or deleting `/audit_logs` is unconditionally denied (`allow update, delete: if false`).

## Red-Team Attack Payloads Blocked
- Employee calling `list` on `/employees` -> **DENIED** (`403` / Firestore `PERMISSION_DENIED`).
- Employee calling `get` on `/employees/emp_2` while `userDoc.employeeId == 'emp_5'` -> **DENIED**.
- Employee attempting `update` on `/users/{uid}` with `{ roleCode: 'super_admin' }` or `{ employeeNumber: 'EF3-1001' }` -> **DENIED**.
- Supervisor attempting `update` on `/employees/{empId}` or `list` on `/payroll_runs` -> **DENIED**.
- Regular employee attempting `delete` on `/audit_logs/{logId}` -> **DENIED**.
