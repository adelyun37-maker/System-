import { desc, eq, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  attendanceRecords,
  attendanceSessions,
  auditLogs,
  departments,
  employees,
  leaveRequests,
  sites,
  users,
} from './schema.ts';

export const OFFICIAL_UNITS_MAP: Record<string, { ar: string; en: string }> = {
  unit_ops_alpha: { ar: 'وحدة العمليات المركزية أ', en: 'Central Ops Unit A' },
  unit_hr_records: { ar: 'شعبة شؤون الأفراد والملفات', en: 'Personnel & Records Section' },
  unit_rapid_1: { ar: 'فصيل التدخل السريع الأول', en: 'Rapid Response Platoon 1' },
  unit_log_1: { ar: 'وحدة الإمداد والتموين الميداني', en: 'Field Logistics Unit' },
};

const OFFICIAL_DEPARTMENTS_SEED = [
  { id: 'dept_ops', branchId: 'br_hq', parentDepartmentId: null, level: 'directorate', code: 'OPS', nameAr: 'إدارة العمليات الميدانية', nameEn: 'Field Operations Directorate' },
  { id: 'dept_hr', branchId: 'br_hq', parentDepartmentId: null, level: 'directorate', code: 'HR', nameAr: 'شؤون الأفراد والموارد البشرية', nameEn: 'Personnel & HR Directorate' },
  { id: 'dept_rapid', branchId: 'br_north', parentDepartmentId: null, level: 'directorate', code: 'RRT', nameAr: 'سرية التدخل السريع', nameEn: 'Rapid Response Company' },
  { id: 'dept_fin', branchId: 'br_hq', parentDepartmentId: null, level: 'directorate', code: 'FIN', nameAr: 'الشؤون المالية والرواتب', nameEn: 'Finance & Payroll Unit' },
  { id: 'dept_log_sec', branchId: 'br_hq', parentDepartmentId: 'dept_ops', level: 'section', code: 'OPS-LOG', nameAr: 'قسم الإمداد والتموين الميداني', nameEn: 'Field Logistics Section' },
];

const OFFICIAL_SITES_SEED = [
  { id: 'loc_hq', branchId: 'br_hq', departmentId: 'dept_ops', code: 'SITE-HQ', nameAr: 'مقر قيادة الفرقة الثالثة — البوابة الرئيسية', nameEn: '3rd Division Command HQ — Main Gate', latitude: 24.713552, longitude: 46.675296, radiusMeters: 180, isActive: true },
  { id: 'loc_north_cp', branchId: 'br_north', departmentId: 'dept_rapid', code: 'SITE-N1', nameAr: 'نقطة الارتكاز الشمالية — القطاع أ', nameEn: 'Northern Checkpoint — Sector A', latitude: 24.774265, longitude: 46.738586, radiusMeters: 150, isActive: true },
  { id: 'loc_logistics', branchId: 'br_hq', departmentId: 'dept_log_sec', code: 'SITE-LOG', nameAr: 'مركز الإمداد والتموين الميداني', nameEn: 'Field Logistics & Supply Depot', latitude: 24.687731, longitude: 46.72185, radiusMeters: 200, isActive: true },
];

const OFFICIAL_EMPLOYEES_SEED = [
  { id: 'emp_1', employeeNumber: 'EF3-1001', nationalId: '1048291034', fullNameAr: 'العقيد خالد بن فهد الدوسري', fullNameEn: 'Col. Khalid Fahad Al-Dosari', rankAr: 'عقيد', rankEn: 'Colonel', phone: '+966501110001', email: 'k.aldosari@ef3.gov.sa', branchId: 'br_hq', departmentId: 'dept_ops', unitId: 'unit_ops_alpha', workLocationId: 'loc_hq', status: 'active', joinDate: '2019-03-15' },
  { id: 'emp_2', employeeNumber: 'EF3-1002', nationalId: '1064829105', fullNameAr: 'المقدم سعد بن ناصر القحطاني', fullNameEn: 'Lt. Col. Saad Nasser Al-Qahtani', rankAr: 'مقدم', rankEn: 'Lt. Colonel', phone: '+966501110002', email: 's.alqahtani@ef3.gov.sa', branchId: 'br_hq', departmentId: 'dept_hr', unitId: 'unit_hr_records', workLocationId: 'loc_hq', status: 'active', joinDate: '2020-01-10' },
  { id: 'emp_3', employeeNumber: 'EF3-1003', nationalId: '1073910482', fullNameAr: 'الرقيب أول فهد بن تركي الحربي', fullNameEn: 'Sgt. 1st Class Fahad Turki Al-Harbi', rankAr: 'رقيب أول', rankEn: 'Sgt. First Class', phone: '+966501110003', email: 'f.alharbi@ef3.gov.sa', branchId: 'br_north', departmentId: 'dept_rapid', unitId: 'unit_rapid_1', workLocationId: 'loc_north_cp', status: 'active', joinDate: '2021-05-01' },
  { id: 'emp_4', employeeNumber: 'EF3-1004', nationalId: '1084920174', fullNameAr: 'الملازم أول عبدالله بن محمد الشمري', fullNameEn: '1st Lt. Abdullah Mohammed Al-Shammari', rankAr: 'ملازم أول', rankEn: 'First Lieutenant', phone: '+966501110004', email: 'a.alshammari@ef3.gov.sa', branchId: 'br_hq', departmentId: 'dept_fin', unitId: 'unit_ops_alpha', workLocationId: 'loc_hq', status: 'active', joinDate: '2021-09-12' },
  { id: 'emp_5', employeeNumber: 'EF3-1005', nationalId: '1092837461', fullNameAr: 'العريف سلطان بن عبدالعزيز العتيبي', fullNameEn: 'Cpl. Sultan Abdulaziz Al-Otaibi', rankAr: 'عريف', rankEn: 'Corporal', phone: '+966501110005', email: 's.alotaibi@ef3.gov.sa', branchId: 'br_north', departmentId: 'dept_rapid', unitId: 'unit_rapid_1', workLocationId: 'loc_north_cp', status: 'active', joinDate: '2022-02-20' },
  { id: 'emp_6', employeeNumber: 'EF3-1006', nationalId: '1095512840', fullNameAr: 'الجندي أول ماجد بن سلمان الغامدي', fullNameEn: 'Pfc. Majed Salman Al-Ghamdi', rankAr: 'جندي أول', rankEn: 'Private First Class', phone: '+966501110006', email: 'm.alghamdi@ef3.gov.sa', branchId: 'br_north', departmentId: 'dept_rapid', unitId: 'unit_rapid_1', workLocationId: 'loc_north_cp', status: 'active', joinDate: '2023-01-08' },
  { id: 'emp_7', employeeNumber: 'EF3-1007', nationalId: '1098841209', fullNameAr: 'الجندي فيصل بن راشد المطيري', fullNameEn: 'Pvt. Faisal Rashid Al-Mutairi', rankAr: 'جندي', rankEn: 'Private', phone: '+966501110007', email: 'f.almutairi@ef3.gov.sa', branchId: 'br_hq', departmentId: 'dept_ops', unitId: 'unit_log_1', workLocationId: 'loc_logistics', status: 'active', joinDate: '2023-07-15' },
  { id: 'emp_8', employeeNumber: 'EF3-1008', nationalId: '1099123456', fullNameAr: 'الجندي طارق بن يوسف الزهراني', fullNameEn: 'Pvt. Tariq Youssef Al-Zahrani', rankAr: 'جندي', rankEn: 'Private', phone: '+966501110008', email: 't.alzahrani@ef3.gov.sa', branchId: 'br_hq', departmentId: 'dept_ops', unitId: 'unit_ops_alpha', workLocationId: 'loc_hq', status: 'on_leave', joinDate: '2024-03-01' },
  { id: 'emp_9', employeeNumber: 'EPT-677', nationalId: '1097654321', fullNameAr: 'يونس عادل محمد', fullNameEn: 'Yunis Adel Mohammed', rankAr: 'جندي', rankEn: 'Private', phone: '+966501110677', email: 'yunis.adel@example.com', branchId: 'br_hq', departmentId: 'dept_ops', unitId: 'unit_ops_alpha', workLocationId: 'loc_hq', status: 'active', joinDate: '2024-05-10' },
];

const OFFICIAL_BASELINE_USERS_SEED = [
  { uid: 'usr_1', email: 'k.aldosari@ef3.gov.sa', displayName: 'العقيد خالد بن فهد الدوسري', roleCode: 'super_admin', employeeId: 'emp_1', employeeNumber: 'EF3-1001', assignedDepartmentId: 'dept_ops', assignedSiteId: 'loc_hq', assignedUnitId: 'unit_ops_alpha', isActive: true, isLocked: false, emailVerified: true, approvalStatus: 'approved', registrationStatus: 'approved' },
  { uid: 'usr_2', email: 's.alqahtani@ef3.gov.sa', displayName: 'المقدم سعد بن ناصر القحطاني', roleCode: 'hr_manager', employeeId: 'emp_2', employeeNumber: 'EF3-1002', assignedDepartmentId: 'dept_hr', assignedSiteId: 'loc_hq', assignedUnitId: 'unit_hr_records', isActive: true, isLocked: false, emailVerified: true, approvalStatus: 'approved', registrationStatus: 'approved' },
  { uid: 'usr_3', email: 'f.alharbi@ef3.gov.sa', displayName: 'الرقيب أول فهد بن تركي الحربي', roleCode: 'supervisor', employeeId: 'emp_3', employeeNumber: 'EF3-1003', assignedDepartmentId: 'dept_rapid', assignedSiteId: 'loc_north_cp', assignedUnitId: 'unit_rapid_1', isActive: true, isLocked: false, emailVerified: true, approvalStatus: 'approved', registrationStatus: 'approved' },
  { uid: 'usr_4', email: 'a.alshammari@ef3.gov.sa', displayName: 'الملازم أول عبدالله بن محمد الشمري', roleCode: 'payroll_officer', employeeId: 'emp_4', employeeNumber: 'EF3-1004', assignedDepartmentId: 'dept_fin', assignedSiteId: 'loc_hq', assignedUnitId: null, isActive: true, isLocked: false, emailVerified: true, approvalStatus: 'approved', registrationStatus: 'approved' },
  { uid: 'usr_5', email: 's.alotaibi@ef3.gov.sa', displayName: 'العريف سلطان بن عبدالعزيز العتيبي', roleCode: 'employee', employeeId: 'emp_5', employeeNumber: 'EF3-1005', assignedDepartmentId: 'dept_rapid', assignedSiteId: 'loc_north_cp', assignedUnitId: 'unit_rapid_1', isActive: true, isLocked: false, emailVerified: true, approvalStatus: 'approved', registrationStatus: 'approved' },
];

let registrySeedPromise: Promise<void> | null = null;

export function ensureOfficialRegistrySeeded(): Promise<void> {
  if (!registrySeedPromise) {
    registrySeedPromise = (async () => {
      try {
        await db.insert(departments).values(OFFICIAL_DEPARTMENTS_SEED).onConflictDoNothing();
        await db.insert(sites).values(OFFICIAL_SITES_SEED).onConflictDoNothing();
        await db.insert(employees).values(OFFICIAL_EMPLOYEES_SEED).onConflictDoNothing();
        for (const seedUser of OFFICIAL_BASELINE_USERS_SEED) {
          const existing = await db
            .select({ uid: users.uid })
            .from(users)
            .where(
              or(
                eq(users.uid, seedUser.uid),
                sql`lower(${users.email}) = ${seedUser.email.toLowerCase()}`,
                eq(users.employeeId, seedUser.employeeId)
              )
            );
          if (existing.length === 0) {
            await db.insert(users).values(seedUser).onConflictDoNothing();
          }
        }
      } catch (error) {
        registrySeedPromise = null;
        throw error;
      }
    })();
  }
  return registrySeedPromise;
}

export interface OfficialEmployeeProfileDto {
  employeeId: string;
  employeeNumber: string;
  fullNameAr: string;
  fullNameEn: string;
  rankAr: string;
  rankEn: string;
  departmentId: string;
  departmentNameAr: string;
  departmentNameEn: string;
  sectionNameAr: string;
  sectionNameEn: string;
  unitId: string | null;
  unitNameAr: string;
  unitNameEn: string;
  workLocationId: string;
  siteNameAr: string;
  siteNameEn: string;
  status: string;
  email: string;
}

export async function getOfficialEmployeeProfileByEmail(
  rawEmail: string
): Promise<OfficialEmployeeProfileDto | null> {
  try {
    await ensureOfficialRegistrySeeded();
    const normalizedEmail = rawEmail.trim().toLowerCase();
    if (!normalizedEmail) return null;

    const empRows = await db
      .select()
      .from(employees)
      .where(sql`lower(trim(${employees.email})) = ${normalizedEmail}`);
    const emp = empRows[0];
    if (!emp) return null;

    const [deptRows, siteRows] = await Promise.all([
      db.select().from(departments),
      db.select().from(sites).where(eq(sites.id, emp.workLocationId)),
    ]);

    const dept = deptRows.find((d) => d.id === emp.departmentId);
    const parentDept = dept?.parentDepartmentId
      ? deptRows.find((d) => d.id === dept.parentDepartmentId)
      : null;
    const site = siteRows[0];
    const unitMeta = emp.unitId ? OFFICIAL_UNITS_MAP[emp.unitId] : undefined;

    return {
      employeeId: emp.id,
      employeeNumber: emp.employeeNumber,
      fullNameAr: emp.fullNameAr,
      fullNameEn: emp.fullNameEn,
      rankAr: emp.rankAr || 'فرد',
      rankEn: emp.rankEn || 'Personnel',
      departmentId: emp.departmentId,
      departmentNameAr: parentDept ? parentDept.nameAr : dept?.nameAr || emp.departmentId,
      departmentNameEn: parentDept ? parentDept.nameEn : dept?.nameEn || emp.departmentId,
      sectionNameAr: parentDept ? dept?.nameAr || '' : unitMeta?.ar || dept?.nameAr || '',
      sectionNameEn: parentDept ? dept?.nameEn || '' : unitMeta?.en || dept?.nameEn || '',
      unitId: emp.unitId ?? null,
      unitNameAr: unitMeta?.ar || dept?.nameAr || '',
      unitNameEn: unitMeta?.en || dept?.nameEn || '',
      workLocationId: emp.workLocationId,
      siteNameAr: site?.nameAr || emp.workLocationId,
      siteNameEn: site?.nameEn || emp.workLocationId,
      status: emp.status,
      email: (emp.email || normalizedEmail).trim().toLowerCase(),
    };
  } catch (error) {
    console.error('Failed to query official employee by email:', error);
    throw new Error('Database query failed.', { cause: error });
  }
}

export async function getHrmsOverview() {
  try {
    await ensureOfficialRegistrySeeded();
    const [deptRows, siteRows, employeeRows, sessionRows, recordRows, leaveRows] =
      await Promise.all([
        db.select().from(departments),
        db.select().from(sites),
        db.select().from(employees),
        db.select().from(attendanceSessions),
        db.select().from(attendanceRecords),
        db.select().from(leaveRequests),
      ]);

    return {
      departments: deptRows,
      sites: siteRows,
      employees: employeeRows,
      attendanceSessions: sessionRows,
      attendanceRecords: recordRows,
      leaveRequests: leaveRows,
    };
  } catch (error) {
    console.error('Failed to fetch HRMS overview:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}

export async function getEmployees() {
  try {
    await ensureOfficialRegistrySeeded();
    return await db.select().from(employees).orderBy(employees.employeeNumber);
  } catch (error) {
    console.error('Failed to fetch employees:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}

export async function getEmployeeById(id: string) {
  try {
    await ensureOfficialRegistrySeeded();
    const rows = await db.select().from(employees).where(eq(employees.id, id));
    return rows[0] ?? null;
  } catch (error) {
    console.error('Failed to fetch employee by id:', error);
    throw new Error('Database query failed.', { cause: error });
  }
}

export async function getEmployeeByNumber(employeeNumber: string) {
  try {
    await ensureOfficialRegistrySeeded();
    const normalized = employeeNumber.trim().toUpperCase();
    const rows = await db
      .select()
      .from(employees)
      .where(sql`upper(${employees.employeeNumber}) = ${normalized}`);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Failed to fetch employee by number:', error);
    throw new Error('Database query failed.', { cause: error });
  }
}

export async function upsertEmployee(input: {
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
  status?: string;
  joinDate: string;
  administrativeNotes?: string | null;
  createdByUid?: string | null;
}) {
  try {
    const result = await db
      .insert(employees)
      .values({
        id: input.id,
        employeeNumber: input.employeeNumber,
        nationalId: input.nationalId ?? null,
        fullNameAr: input.fullNameAr,
        fullNameEn: input.fullNameEn,
        rankAr: input.rankAr ?? null,
        rankEn: input.rankEn ?? null,
        phone: input.phone ?? null,
        email: input.email ?? null,
        branchId: input.branchId,
        departmentId: input.departmentId,
        unitId: input.unitId ?? null,
        workLocationId: input.workLocationId,
        status: input.status ?? 'active',
        joinDate: input.joinDate,
        administrativeNotes: input.administrativeNotes ?? null,
        createdByUid: input.createdByUid ?? null,
      })
      .onConflictDoUpdate({
        target: employees.id,
        set: {
          employeeNumber: input.employeeNumber,
          nationalId: input.nationalId ?? null,
          fullNameAr: input.fullNameAr,
          fullNameEn: input.fullNameEn,
          rankAr: input.rankAr ?? null,
          rankEn: input.rankEn ?? null,
          phone: input.phone ?? null,
          email: input.email ?? null,
          branchId: input.branchId,
          departmentId: input.departmentId,
          unitId: input.unitId ?? null,
          workLocationId: input.workLocationId,
          status: input.status ?? 'active',
          joinDate: input.joinDate,
          administrativeNotes: input.administrativeNotes ?? null,
          updatedAt: new Date(),
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Failed to upsert employee:', error);
    throw new Error('Failed to save employee record. Please try again later.', {
      cause: error,
    });
  }
}

export async function getAttendanceRecords() {
  try {
    return await db
      .select()
      .from(attendanceRecords)
      .orderBy(desc(attendanceRecords.recordedAt));
  } catch (error) {
    console.error('Failed to fetch attendance records:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}

export async function upsertAttendanceRecord(input: {
  id: string;
  sessionId?: string | null;
  employeeId: string;
  siteId: string;
  attendanceDate: string;
  period: string;
  status: string;
  notes?: string | null;
  recordedByUid?: string | null;
  approvalStatus?: string;
}) {
  try {
    const result = await db
      .insert(attendanceRecords)
      .values({
        id: input.id,
        sessionId: input.sessionId ?? null,
        employeeId: input.employeeId,
        siteId: input.siteId,
        attendanceDate: input.attendanceDate,
        period: input.period,
        status: input.status,
        notes: input.notes ?? null,
        recordedByUid: input.recordedByUid ?? null,
        approvalStatus: input.approvalStatus ?? 'pending',
      })
      .onConflictDoUpdate({
        target: attendanceRecords.id,
        set: {
          status: input.status,
          notes: input.notes ?? null,
          recordedByUid: input.recordedByUid ?? null,
          approvalStatus: input.approvalStatus ?? 'pending',
          recordedAt: new Date(),
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Failed to save attendance record:', error);
    throw new Error('Failed to save attendance record. Please try again later.', {
      cause: error,
    });
  }
}

export async function getLeaveRequests() {
  try {
    return await db
      .select()
      .from(leaveRequests)
      .orderBy(desc(leaveRequests.createdAt));
  } catch (error) {
    console.error('Failed to fetch leave requests:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}

export async function upsertLeaveRequest(input: {
  id: string;
  employeeId: string;
  leaveTypeId: string;
  startDate: string;
  endDate: string;
  totalDays: number;
  reason: string;
  status?: string;
  reviewedByUid?: string | null;
}) {
  try {
    const result = await db
      .insert(leaveRequests)
      .values({
        id: input.id,
        employeeId: input.employeeId,
        leaveTypeId: input.leaveTypeId,
        startDate: input.startDate,
        endDate: input.endDate,
        totalDays: input.totalDays,
        reason: input.reason,
        status: input.status ?? 'pending',
        reviewedByUid: input.reviewedByUid ?? null,
      })
      .onConflictDoUpdate({
        target: leaveRequests.id,
        set: {
          startDate: input.startDate,
          endDate: input.endDate,
          totalDays: input.totalDays,
          reason: input.reason,
          status: input.status ?? 'pending',
          reviewedByUid: input.reviewedByUid ?? null,
          reviewedAt: input.reviewedByUid ? new Date() : null,
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Failed to save leave request:', error);
    throw new Error('Failed to save leave request. Please try again later.', {
      cause: error,
    });
  }
}

export async function getAuditLogs() {
  try {
    return await db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt));
  } catch (error) {
    console.error('Failed to fetch audit logs:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}

export async function createAuditLog(input: {
  id: string;
  actorUid?: string | null;
  actorName: string;
  action: string;
  entity: string;
  entityId: string;
  outcome?: 'allowed' | 'denied';
  changesJson?: string | null;
  detailsAr: string;
  detailsEn: string;
}) {
  const buildValues = (resolvedActorUid: string | null) => ({
    id: input.id,
    actorUid: resolvedActorUid,
    actorName: input.actorName.slice(0, 120),
    action: input.action.slice(0, 80),
    entity: input.entity.slice(0, 80),
    entityId: input.entityId.slice(0, 128),
    outcome: input.outcome ?? 'allowed',
    changesJson: input.changesJson ?? null,
    detailsAr: input.detailsAr.slice(0, 500),
    detailsEn: input.detailsEn.slice(0, 500),
  });

  try {
    const result = await db
      .insert(auditLogs)
      .values(buildValues(input.actorUid ?? null))
      .onConflictDoNothing()
      .returning();

    return result[0] ?? null;
  } catch (error: unknown) {
    const pgCode =
      typeof error === 'object' && error !== null
        ? ((error as { code?: string; cause?: { code?: string } }).code ??
          (error as { cause?: { code?: string } }).cause?.code)
        : undefined;
    if (pgCode === '23503' && input.actorUid) {
      try {
        const retryResult = await db
          .insert(auditLogs)
          .values(buildValues(null))
          .onConflictDoNothing()
          .returning();
        return retryResult[0] ?? null;
      } catch (retryErr) {
        console.error('Failed to persist fallback audit log:', retryErr);
      }
    }
    console.error('Failed to persist audit log:', error);
    throw new Error('Failed to record audit entry. Please try again later.', {
      cause: error,
    });
  }
}
