import { and, eq, isNull, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { employees, registrationOtpChallenges, users } from './schema.ts';

export const BOOTSTRAPPED_SUPER_ADMIN_EMAIL = 'adelyun37@gmail.com';

export class RegistrationConflictError extends Error {
  status: number;
  reasonCode: string;
  messageAr: string;
  messageEn: string;

  constructor(
    status: number,
    reasonCode: string,
    messageAr: string,
    messageEn: string
  ) {
    super(messageEn);
    this.status = status;
    this.reasonCode = reasonCode;
    this.messageAr = messageAr;
    this.messageEn = messageEn;
  }
}

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string
) {
  try {
    const normalizedEmail = (email || '').trim().toLowerCase();
    const isBootstrapAdmin = normalizedEmail === BOOTSTRAPPED_SUPER_ADMIN_EMAIL;

    const existing = await db.select().from(users).where(eq(users.uid, uid));
    if (existing[0]) {
      const updates: Partial<typeof users.$inferInsert> = {
        email: normalizedEmail || existing[0].email,
        updatedAt: new Date(),
      };
      if (displayName && !existing[0].displayName) {
        updates.displayName = displayName;
      }
      if (isBootstrapAdmin && existing[0].roleCode !== 'super_admin') {
        updates.roleCode = 'super_admin';
        updates.isActive = true;
        updates.isLocked = false;
        updates.emailVerified = true;
        updates.approvalStatus = 'approved';
        updates.registrationStatus = 'approved';
      }
      const updated = await db
        .update(users)
        .set(updates)
        .where(eq(users.uid, uid))
        .returning();
      return updated[0];
    }

    const result = await db
      .insert(users)
      .values({
        uid,
        email: normalizedEmail,
        displayName: displayName ?? null,
        roleCode: isBootstrapAdmin ? 'super_admin' : 'employee',
        isActive: true,
        isLocked: false,
        emailVerified: isBootstrapAdmin,
        approvalStatus: 'approved',
        registrationStatus: 'approved',
        profileCompleted: isBootstrapAdmin,
        profileCompletedAt: isBootstrapAdmin ? new Date() : null,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: normalizedEmail,
          ...(displayName ? { displayName } : {}),
          updatedAt: new Date(),
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Failed to upsert user record:', error);
    throw new Error('Failed to synchronize user account. Please try again later.', {
      cause: error,
    });
  }
}

export async function createPendingRegisteredUser(input: {
  uid: string;
  email: string;
  displayName: string;
  employeeId: string;
  employeeNumber?: string | null;
  assignedDepartmentId?: string | null;
  assignedSiteId?: string | null;
  assignedUnitId?: string | null;
  emailVerified?: boolean;
}) {
  try {
    const normalizedEmail = input.email.trim().toLowerCase();
    const result = await db
      .insert(users)
      .values({
        uid: input.uid,
        email: normalizedEmail,
        displayName: input.displayName,
        roleCode: 'employee',
        employeeId: input.employeeId,
        employeeNumber: input.employeeNumber ?? null,
        assignedDepartmentId: input.assignedDepartmentId ?? null,
        assignedSiteId: input.assignedSiteId ?? null,
        assignedUnitId: input.assignedUnitId ?? null,
        isActive: false,
        isLocked: false,
        emailVerified: Boolean(input.emailVerified),
        approvalStatus: 'pending_approval',
        registrationStatus: 'pending_approval',
        profileCompleted: false,
        profileCompletedAt: null,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: normalizedEmail,
          displayName: input.displayName,
          employeeId: input.employeeId,
          employeeNumber: input.employeeNumber ?? null,
          assignedDepartmentId: input.assignedDepartmentId ?? null,
          assignedSiteId: input.assignedSiteId ?? null,
          assignedUnitId: input.assignedUnitId ?? null,
          roleCode: 'employee',
          isActive: false,
          emailVerified: Boolean(input.emailVerified),
          approvalStatus: 'pending_approval',
          registrationStatus: 'pending_approval',
          profileCompleted: false,
          profileCompletedAt: null,
          updatedAt: new Date(),
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Failed to create pending user registration:', error);
    throw new Error('Failed to register user account.', { cause: error });
  }
}

export async function atomicCompleteAutoRegistration(input: {
  uid: string;
  email: string;
  challengeId: string;
  verificationTokenHash: string;
}) {
  const normalizedEmail = input.email.trim().toLowerCase();

  return await db.transaction(async (tx) => {
    const challengeRows = await tx
      .select()
      .from(registrationOtpChallenges)
      .where(eq(registrationOtpChallenges.id, input.challengeId));
    const challenge = challengeRows[0];

    if (
      !challenge ||
      !challenge.verified ||
      !challenge.employeeId ||
      challenge.email.trim().toLowerCase() !== normalizedEmail ||
      challenge.verificationTokenHash !== input.verificationTokenHash
    ) {
      throw new RegistrationConflictError(
        403,
        'OTP_PROOF_REQUIRED',
        'يجب إثبات ملكية البريد الإلكتروني برمز التحقق قبل إنشاء الحساب.',
        'Valid verified email OTP proof is required before account creation.'
      );
    }

    if (challenge.consumedAt) {
      throw new RegistrationConflictError(
        409,
        'CHALLENGE_ALREADY_USED',
        'تم استخدام جلسة التحقق هذه مسبقاً.',
        'This verification session has already been consumed.'
      );
    }

    const verifiedAtMs = challenge.verifiedAt ? challenge.verifiedAt.getTime() : 0;
    if (!verifiedAtMs || Date.now() - verifiedAtMs > 15 * 60 * 1000) {
      throw new RegistrationConflictError(
        410,
        'VERIFICATION_EXPIRED',
        'انتهت صلاحية جلسة التحقق. يرجى طلب رمز تحقق جديد.',
        'Verification session expired. Please request a new OTP.'
      );
    }

    const empRows = await tx
      .select()
      .from(employees)
      .where(eq(employees.id, challenge.employeeId));
    const officialEmployee = empRows[0];
    if (
      !officialEmployee ||
      (officialEmployee.email || '').trim().toLowerCase() !== normalizedEmail
    ) {
      throw new RegistrationConflictError(
        404,
        'EMPLOYEE_NOT_FOUND',
        'يرجى مراجعة الموارد البشرية والتحقق من بيانات التسجيل.',
        'Please contact HR to verify your official employee registration record.'
      );
    }

    const normalizedEmpNum = officialEmployee.employeeNumber.trim().toUpperCase();
    const conflicts = await tx
      .select()
      .from(users)
      .where(
        or(
          eq(users.uid, input.uid),
          sql`lower(trim(${users.email})) = ${normalizedEmail}`,
          eq(users.employeeId, officialEmployee.id),
          sql`upper(trim(coalesce(${users.employeeNumber}, ''))) = ${normalizedEmpNum}`
        )
      );

    if (conflicts.length > 0) {
      throw new RegistrationConflictError(
        409,
        'ALREADY_REGISTERED',
        'الموظف أو البريد أو الرقم الوظيفي مرتبط بحساب مسجل مسبقاً. يرجى استخدام استعادة الحساب.',
        'Employee, email, or employee number is already linked to an existing account. Please use account recovery.'
      );
    }

    const consumedRows = await tx
      .update(registrationOtpChallenges)
      .set({ consumedAt: new Date() })
      .where(
        and(
          eq(registrationOtpChallenges.id, challenge.id),
          isNull(registrationOtpChallenges.consumedAt)
        )
      )
      .returning();

    if (consumedRows.length === 0) {
      throw new RegistrationConflictError(
        409,
        'CONCURRENT_REGISTRATION',
        'تم تنفيذ طلب تسجيل متزامن لنفس الموظف. يرجى استخدام استعادة الحساب.',
        'Concurrent registration blocked for this employee.'
      );
    }

    const inserted = await tx
      .insert(users)
      .values({
        uid: input.uid,
        email: normalizedEmail,
        displayName: officialEmployee.fullNameAr,
        roleCode: 'employee',
        employeeId: officialEmployee.id,
        employeeNumber: officialEmployee.employeeNumber,
        assignedDepartmentId: officialEmployee.departmentId,
        assignedSiteId: officialEmployee.workLocationId,
        assignedUnitId: officialEmployee.unitId ?? null,
        isActive: false,
        isLocked: false,
        emailVerified: true,
        approvalStatus: 'pending_approval',
        registrationStatus: 'pending_approval',
        profileCompleted: false,
        profileCompletedAt: null,
      })
      .returning();

    return {
      user: inserted[0],
      employee: officialEmployee,
    };
  });
}

export async function getUsers() {
  try {
    return await db.select().from(users);
  } catch (error) {
    console.error('Failed to fetch users:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}

export async function getUserByUid(uid: string) {
  try {
    const rows = await db.select().from(users).where(eq(users.uid, uid));
    return rows[0] ?? null;
  } catch (error) {
    console.error('Failed to fetch user by UID:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}

export async function getUserByEmail(email: string) {
  try {
    const normalized = email.trim().toLowerCase();
    const rows = await db
      .select()
      .from(users)
      .where(sql`lower(trim(${users.email})) = ${normalized}`);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Failed to fetch user by email:', error);
    throw new Error('Database query failed.', { cause: error });
  }
}

export async function getUserByEmployeeId(employeeId: string) {
  try {
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.employeeId, employeeId));
    return rows[0] ?? null;
  } catch (error) {
    console.error('Failed to fetch user by employeeId:', error);
    throw new Error('Database query failed.', { cause: error });
  }
}

export async function getUserByEmployeeNumber(employeeNumber: string) {
  try {
    const normalized = employeeNumber.trim().toUpperCase();
    const rows = await db
      .select()
      .from(users)
      .where(sql`upper(trim(coalesce(${users.employeeNumber}, ''))) = ${normalized}`);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Failed to fetch user by employeeNumber:', error);
    throw new Error('Database query failed.', { cause: error });
  }
}

export async function updateUserByAdmin(
  uid: string,
  updates: {
    roleCode?: string;
    employeeId?: string | null;
    employeeNumber?: string | null;
    assignedDepartmentId?: string | null;
    assignedSiteId?: string | null;
    assignedUnitId?: string | null;
    isActive?: boolean;
    isLocked?: boolean;
    emailVerified?: boolean;
    approvalStatus?: string;
    registrationStatus?: string;
    permissionsJson?: string | null;
  }
) {
  try {
    const finalUpdates = {
      ...updates,
      ...(updates.approvalStatus && !updates.registrationStatus
        ? { registrationStatus: updates.approvalStatus }
        : {}),
      updatedAt: new Date(),
    };
    const result = await db
      .update(users)
      .set(finalUpdates)
      .where(eq(users.uid, uid))
      .returning();
    return result[0] ?? null;
  } catch (error) {
    console.error('Failed to update user record:', error);
    throw new Error('Failed to update user account.', { cause: error });
  }
}

export async function completeUserOnboarding(input: {
  uid: string;
  displayName: string;
  fullNameAr: string;
  fullNameEn?: string;
  phone: string;
  nationalId?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  addressAr?: string;
}) {
  return await db.transaction(async (tx) => {
    const rows = await tx.select().from(users).where(eq(users.uid, input.uid));
    const current = rows[0];
    if (!current) {
      throw new Error('User account not found.');
    }

    const now = new Date();
    const updatedUsers = await tx
      .update(users)
      .set({
        displayName: input.displayName.trim().slice(0, 120),
        phone: input.phone.trim().slice(0, 32),
        emergencyContactName: input.emergencyContactName?.trim().slice(0, 120) || null,
        emergencyContactPhone: input.emergencyContactPhone?.trim().slice(0, 32) || null,
        addressAr: input.addressAr?.trim().slice(0, 240) || null,
        profileCompleted: true,
        profileCompletedAt: current.profileCompletedAt ?? now,
        updatedAt: now,
      })
      .where(eq(users.uid, input.uid))
      .returning();

    let updatedEmployee = null;
    if (current.employeeId) {
      const empRows = await tx
        .select()
        .from(employees)
        .where(eq(employees.id, current.employeeId));
      const existingEmp = empRows[0];
      if (existingEmp) {
        const empUpdated = await tx
          .update(employees)
          .set({
            fullNameAr: input.fullNameAr.trim().slice(0, 160) || existingEmp.fullNameAr,
            fullNameEn:
              input.fullNameEn && input.fullNameEn.trim()
                ? input.fullNameEn.trim().slice(0, 160)
                : existingEmp.fullNameEn,
            phone: input.phone.trim().slice(0, 32) || existingEmp.phone,
            nationalId:
              input.nationalId && input.nationalId.trim()
                ? input.nationalId.trim().slice(0, 32)
                : existingEmp.nationalId,
            updatedAt: now,
          })
          .where(eq(employees.id, existingEmp.id))
          .returning();
        updatedEmployee = empUpdated[0] ?? null;
      }
    }

    return {
      user: updatedUsers[0],
      employee: updatedEmployee,
    };
  });
}
