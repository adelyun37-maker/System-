import 'dotenv/config';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import { registrationOtpChallenges } from './src/db/schema.ts';
import {
  recordServerSecurityAudit,
  requireActiveAccount,
  requireAuth,
  requireCapability,
} from './src/middleware/auth.ts';
import type { AuthRequest } from './src/middleware/auth.ts';
import {
  canServerAccessEmployee,
  extractServerSuggestedName,
  filterServerEmployees,
  hasServerCapability,
  isServerFullAuthority,
  isServerGlobalHrReader,
} from './src/middleware/rbacPolicy.ts';
import {
  atomicCompleteAutoRegistration,
  completeUserOnboarding,
  createPendingRegisteredUser,
  getOrCreateUser,
  getUserByEmail,
  getUserByEmployeeId,
  getUserByEmployeeNumber,
  getUserByUid,
  getUsers,
  RegistrationConflictError,
  updateUserByAdmin,
} from './src/db/users.ts';
import {
  createAuditLog,
  getAttendanceRecords,
  getAuditLogs,
  getEmployeeById,
  getEmployeeByNumber,
  getEmployees,
  getHrmsOverview,
  getLeaveRequests,
  getOfficialEmployeeProfileByEmail,
  upsertAttendanceRecord,
  upsertEmployee,
  upsertLeaveRequest,
} from './src/db/hrmsRepository.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const EPHEMERAL_OTP_SECRET = crypto.randomBytes(32).toString('hex');

function getOtpHmacSecret(): string {
  return process.env.OTP_HMAC_SECRET || EPHEMERAL_OTP_SECRET;
}

function hashOtpCode(challengeId: string, normalizedEmail: string, otpCode: string): string {
  return crypto
    .createHmac('sha256', getOtpHmacSecret())
    .update(`${challengeId}:${normalizedEmail}:${otpCode}`)
    .digest('hex');
}

function signVerificationToken(challengeId: string, normalizedEmail: string): {
  token: string;
  tokenHash: string;
} {
  const nonce = crypto.randomBytes(16).toString('hex');
  const payload = `${challengeId}.${nonce}`;
  const sig = crypto
    .createHmac('sha256', getOtpHmacSecret())
    .update(`${payload}.${normalizedEmail}`)
    .digest('hex');
  const token = `${payload}.${sig}`;
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  return { token, tokenHash };
}

function parseAndVerifyToken(
  token: string,
  normalizedEmail: string
): { valid: boolean; challengeId?: string; tokenHash?: string } {
  const parts = token.split('.');
  if (parts.length !== 3) return { valid: false };
  const [challengeId, nonce, sig] = parts;
  if (!challengeId || !nonce || !sig) return { valid: false };
  const expectedSig = crypto
    .createHmac('sha256', getOtpHmacSecret())
    .update(`${challengeId}.${nonce}.${normalizedEmail}`)
    .digest('hex');
  if (sig.length !== expectedSig.length) return { valid: false };
  try {
    const match = crypto.timingSafeEqual(
      Buffer.from(sig, 'hex'),
      Buffer.from(expectedSig, 'hex')
    );
    if (!match) return { valid: false };
  } catch {
    return { valid: false };
  }
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  return { valid: true, challengeId, tokenHash };
}

function timingSafeHexMatch(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

export function createApiApp() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.user?.uid) {
        return res.status(401).json({ error: 'Unauthorized' });
      }
      const userRecord = await getOrCreateUser(
        req.user.uid,
        req.user.email || '',
        req.user.name || undefined
      );
      const ownEmployee = userRecord.employeeId
        ? await getEmployeeById(userRecord.employeeId)
        : null;
      return res.json({ user: userRecord, employee: ownEmployee });
    } catch (error: unknown) {
      console.error('Failed to resolve current user:', error);
      const message = error instanceof Error ? error.message : 'Failed to load profile';
      return res.status(500).json({ error: message });
    }
  });

  app.post(
    '/api/me/complete-onboarding',
    requireAuth,
    requireActiveAccount,
    async (req: AuthRequest, res) => {
      try {
        const uid = req.user?.uid;
        const actor = req.dbUser;
        if (!uid || !actor) {
          return res.status(401).json({ error: 'Unauthorized' });
        }

        const body = req.body as Record<string, unknown>;
        // Strictly reject privilege or administrative field tampering
        if (
          typeof body?.roleCode === 'string' &&
          body.roleCode !== actor.roleCode
        ) {
          await recordServerSecurityAudit({
            actorUid: uid,
            actorName: actor.displayName || actor.email,
            action: 'ONBOARDING_PRIVILEGE_ESCALATION_DENIED',
            entity: 'users',
            entityId: uid,
            outcome: 'denied',
            changes: { attemptedRoleCode: body.roleCode },
            detailsAr: `رفض محاولة تعديل الصلاحية (${String(body.roleCode)}) أثناء استكمال البيانات الشخصية`,
            detailsEn: `Blocked privilege modification (${String(body.roleCode)}) during first-time onboarding`,
          });
          return res.status(403).json({ error: 'Forbidden: Cannot alter role or official assignments' });
        }

        const fullNameAr =
          typeof body?.fullNameAr === 'string' ? body.fullNameAr.trim() : '';
        const fullNameEn =
          typeof body?.fullNameEn === 'string' ? body.fullNameEn.trim() : '';
        const phone = typeof body?.phone === 'string' ? body.phone.trim() : '';
        const nationalId =
          typeof body?.nationalId === 'string' ? body.nationalId.trim() : '';
        const emergencyContactName =
          typeof body?.emergencyContactName === 'string'
            ? body.emergencyContactName.trim()
            : '';
        const emergencyContactPhone =
          typeof body?.emergencyContactPhone === 'string'
            ? body.emergencyContactPhone.trim()
            : '';
        const addressAr =
          typeof body?.addressAr === 'string' ? body.addressAr.trim() : '';

        if (!fullNameAr || fullNameAr.length < 2) {
          return res.status(400).json({
            error: 'Full name is required',
            messageAr: 'الاسم الكامل مطلوب لإكمال التسجيل.',
            messageEn: 'Full name is required.',
          });
        }
        if (!phone || phone.length < 6) {
          return res.status(400).json({
            error: 'Valid phone number is required',
            messageAr: 'يرجى إدخال رقم جوال صالح.',
            messageEn: 'A valid phone number is required.',
          });
        }

        const completed = await completeUserOnboarding({
          uid,
          displayName: fullNameAr,
          fullNameAr,
          fullNameEn: fullNameEn || undefined,
          phone,
          nationalId: nationalId || undefined,
          emergencyContactName: emergencyContactName || undefined,
          emergencyContactPhone: emergencyContactPhone || undefined,
          addressAr: addressAr || undefined,
        });

        await recordServerSecurityAudit({
          actorUid: uid,
          actorName: fullNameAr,
          action: 'FIRST_TIME_ONBOARDING_COMPLETED',
          entity: 'users',
          entityId: uid,
          outcome: 'allowed',
          changes: { profileCompleted: true },
          detailsAr: `استكمال البيانات الشخصية وإنشاء كلمة المرور لأول مرة للمستخدم ${actor.email}`,
          detailsEn: `Completed one-time personal onboarding & password setup for ${actor.email}`,
        });

        return res.json({
          ok: true,
          user: completed.user,
          employee: completed.employee,
        });
      } catch (error: unknown) {
        console.error('Failed to complete user onboarding:', error);
        return res.status(500).json({ error: 'Failed to complete onboarding' });
      }
    }
  );

  // Smart Employee Registration — server-side validation WITHOUT exposing employee directory
  app.post('/api/auth/smart-register/validate', async (req, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
      const employeeNumber =
        typeof body?.employeeNumber === 'string' ? body.employeeNumber.trim().toUpperCase() : '';

      const suggestion = extractServerSuggestedName(email);
      if (!email || !employeeNumber) {
        return res.status(400).json({
          valid: false,
          reasonCode: 'MISSING_FIELDS',
          ...suggestion,
        });
      }

      const existingEmailUser = await getUserByEmail(email);
      if (existingEmailUser) {
        await recordServerSecurityAudit({
          actorUid: null,
          actorName: email,
          action: 'SMART_REGISTER_DUPLICATE_EMAIL',
          entity: 'registration',
          entityId: email,
          outcome: 'denied',
          detailsAr: `محاولة تسجيل مكررة للبريد الإلكتروني ${email}`,
          detailsEn: `Duplicate registration attempt blocked for email ${email}`,
        });
        return res.status(409).json({
          valid: false,
          reasonCode: 'DUPLICATE_EMAIL',
          ...suggestion,
        });
      }

      const officialEmployee = await getEmployeeByNumber(employeeNumber);
      if (!officialEmployee) {
        await recordServerSecurityAudit({
          actorUid: null,
          actorName: email,
          action: 'SMART_REGISTER_EMP_NOT_FOUND',
          entity: 'registration',
          entityId: employeeNumber,
          outcome: 'denied',
          detailsAr: `محاولة تسجيل برقم وظيفي غير مسجل (${employeeNumber})`,
          detailsEn: `Registration rejected for unknown employee number ${employeeNumber}`,
        });
        return res.status(404).json({
          valid: false,
          reasonCode: 'EMPLOYEE_NOT_FOUND',
          ...suggestion,
        });
      }

      const existingEmpUser = await getUserByEmployeeId(officialEmployee.id);
      if (existingEmpUser) {
        await recordServerSecurityAudit({
          actorUid: null,
          actorName: email,
          action: 'SMART_REGISTER_DUPLICATE_EMP_NO',
          entity: 'registration',
          entityId: employeeNumber,
          outcome: 'denied',
          detailsAr: `الرقم الوظيفي ${employeeNumber} مرتبط مسبقاً بحساب آخر`,
          detailsEn: `Duplicate employee number registration blocked for ${employeeNumber}`,
        });
        return res.status(409).json({
          valid: false,
          reasonCode: 'DUPLICATE_EMPLOYEE_NUMBER',
          ...suggestion,
        });
      }

      await recordServerSecurityAudit({
        actorUid: null,
        actorName: email,
        action: 'SMART_REGISTER_VALIDATED',
        entity: 'registration',
        entityId: officialEmployee.id,
        outcome: 'allowed',
        detailsAr: `تم التحقق من الرقم الوظيفي ${employeeNumber} تمهيداً لطلب الاعتماد`,
        detailsEn: `Validated official employee number ${employeeNumber} for pending registration`,
      });

      return res.json({
        valid: true,
        reasonCode: 'OK',
        ...suggestion,
        matchedEmployee: {
          id: officialEmployee.id,
          employeeNumber: officialEmployee.employeeNumber,
          fullNameAr: officialEmployee.fullNameAr,
          fullNameEn: officialEmployee.fullNameEn,
          departmentId: officialEmployee.departmentId,
          workLocationId: officialEmployee.workLocationId,
          unitId: officialEmployee.unitId ?? null,
        },
      });
    } catch (error: unknown) {
      console.error('Smart registration validation failed:', error);
      return res.status(500).json({ valid: false, error: 'Validation failed' });
    }
  });

  // Smart Employee Registration — completion bound to authenticated user & strictly forced to pending employee
  app.post('/api/auth/smart-register/complete', requireAuth, async (req: AuthRequest, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      const uid = req.user?.uid;
      const tokenEmail = (req.user?.email || '').trim().toLowerCase();
      if (!uid || !tokenEmail) {
        return res.status(401).json({ error: 'Authenticated email required' });
      }

      // Block privilege escalation attempts during registration
      if (
        typeof body?.roleCode === 'string' &&
        body.roleCode !== 'employee'
      ) {
        await recordServerSecurityAudit({
          actorUid: uid,
          actorName: tokenEmail,
          action: 'ROLE_ESCALATION_BLOCKED_ON_SIGNUP',
          entity: 'users',
          entityId: uid,
          outcome: 'denied',
          changes: { attemptedRoleCode: body.roleCode },
          detailsAr: `منع محاولة تصعيد صلاحية (${body.roleCode}) أثناء التسجيل الذكي`,
          detailsEn: `Blocked role escalation (${body.roleCode}) during smart registration`,
        });
        return res.status(403).json({
          error: 'Self-registration cannot assign privileged roles',
        });
      }

      const employeeNumber =
        typeof body?.employeeNumber === 'string' ? body.employeeNumber.trim().toUpperCase() : '';
      if (!employeeNumber) {
        return res.status(400).json({ error: 'Employee number is required' });
      }

      const officialEmployee = await getEmployeeByNumber(employeeNumber);
      if (!officialEmployee) {
        return res.status(404).json({ error: 'Employee number not found in official registry' });
      }

      const existingLinked = await getUserByEmployeeId(officialEmployee.id);
      if (existingLinked && existingLinked.uid !== uid) {
        return res.status(409).json({ error: 'Employee number already linked to another account' });
      }

      const suggestion = extractServerSuggestedName(tokenEmail);
      const displayName =
        typeof body?.displayName === 'string' && body.displayName.trim()
          ? body.displayName.trim()
          : suggestion.suggestedName;

      const created = await createPendingRegisteredUser({
        uid,
        email: tokenEmail,
        displayName,
        employeeId: officialEmployee.id,
        employeeNumber: officialEmployee.employeeNumber,
        assignedDepartmentId: officialEmployee.departmentId,
        assignedSiteId: officialEmployee.workLocationId,
        assignedUnitId: officialEmployee.unitId ?? null,
      });

      await recordServerSecurityAudit({
        actorUid: uid,
        actorName: displayName || tokenEmail,
        action: 'SMART_REGISTER_PENDING_CREATED',
        entity: 'users',
        entityId: uid,
        outcome: 'allowed',
        changes: {
          employeeNumber: officialEmployee.employeeNumber,
          roleCode: 'employee',
          approvalStatus: 'pending_approval',
        },
        detailsAr: `إنشاء طلب تسجيل موظف جديد بانتظار اعتماد المسؤول (${officialEmployee.employeeNumber})`,
        detailsEn: `Created pending employee registration (${officialEmployee.employeeNumber})`,
      });

      return res.json({ user: created, matchedEmployee: officialEmployee });
    } catch (error: unknown) {
      console.error('Failed to complete smart registration:', error);
      return res.status(500).json({ error: 'Failed to complete registration' });
    }
  });

  // Step 1: Automatic Employee Identification — Normalize Email & Dispatch OTP (Anti-Enumeration)
  app.post('/api/auth/auto-register/request-otp', async (req, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      const normalizedEmail =
        typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';

      if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        return res.status(400).json({
          ok: false,
          reasonCode: 'INVALID_EMAIL',
          messageAr: 'يرجى إدخال البريد الإلكتروني الرسمي بصيغة صحيحة.',
          messageEn: 'Please enter a valid official email address.',
        });
      }

      // Internal-only lookup; NEVER disclose existence or employee details before OTP verification
      const officialProfile = await getOfficialEmployeeProfileByEmail(normalizedEmail);
      const challengeId = `otp_${crypto.randomBytes(12).toString('hex')}`;
      const otpCode = String(crypto.randomInt(100000, 1000000));
      const otpHash = hashOtpCode(challengeId, normalizedEmail, otpCode);
      const now = Date.now();
      const expiresAt = new Date(now + 5 * 60 * 1000);
      const resendAvailableAt = new Date(now + 60 * 1000);

      // Invalidate any older unverified & unconsumed challenges for this email
      await db
        .update(registrationOtpChallenges)
        .set({ expiresAt: new Date(now - 1000) })
        .where(
          and(
            sql`lower(trim(${registrationOtpChallenges.email})) = ${normalizedEmail}`,
            eq(registrationOtpChallenges.verified, false),
            isNull(registrationOtpChallenges.consumedAt)
          )
        );

      await db.insert(registrationOtpChallenges).values({
        id: challengeId,
        email: normalizedEmail,
        otpHash,
        employeeId: officialProfile?.employeeId ?? null,
        expiresAt,
        attempts: 0,
        maxAttempts: 5,
        resendAvailableAt,
        verified: false,
      });

      await recordServerSecurityAudit({
        actorUid: null,
        actorName: normalizedEmail,
        action: 'AUTO_REGISTER_OTP_REQUESTED',
        entity: 'registration_otp',
        entityId: challengeId,
        outcome: 'allowed',
        detailsAr: `طلب إرسال رمز التحقق OTP للبريد ${normalizedEmail}`,
        detailsEn: `Dispatched registration OTP challenge for ${normalizedEmail}`,
      });

      const hasSmtp = Boolean(process.env.SMTP_HOST);
      // Anti-enumeration: identical HTTP 200 status & payload schema regardless of registry state
      return res.json({
        ok: true,
        normalizedEmail,
        expiresInSeconds: 300,
        resendCooldownSeconds: 60,
        deliveryMode: hasSmtp ? 'email' : 'preview',
        messageAr:
          'إذا كان البريد الإلكتروني مؤهلاً في السجل الرسمي، فقد تم إرسال رمز التحقق المكون من 6 أرقام.',
        messageEn:
          'If this email matches an eligible official record, a 6-digit verification code has been dispatched.',
        ...(hasSmtp ? {} : { previewSandboxCode: otpCode }),
      });
    } catch (error: unknown) {
      console.error('Failed to dispatch auto-register OTP:', error);
      return res.status(500).json({
        ok: false,
        reasonCode: 'OTP_DISPATCH_FAILED',
        messageAr: 'تعذر إرسال رمز التحقق حالياً. يرجى المحاولة لاحقاً.',
        messageEn: 'Failed to dispatch verification code. Please try again later.',
      });
    }
  });

  // Step 2 & 3: Verify OTP Proof & Return Verified Read-Only Official Employee Profile
  app.post('/api/auth/auto-register/verify-otp', async (req, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      const normalizedEmail =
        typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
      const otpCode = typeof body?.otpCode === 'string' ? body.otpCode.trim() : '';

      if (!normalizedEmail || !/^\d{6}$/.test(otpCode)) {
        return res.status(400).json({
          ok: false,
          reasonCode: 'INVALID_OTP_FORMAT',
          messageAr: 'يرجى إدخال البريد الإلكتروني ورمز التحقق المكون من 6 أرقام.',
          messageEn: 'Email and 6-digit verification code are required.',
        });
      }

      const challenges = await db
        .select()
        .from(registrationOtpChallenges)
        .where(
          and(
            sql`lower(trim(${registrationOtpChallenges.email})) = ${normalizedEmail}`,
            isNull(registrationOtpChallenges.consumedAt)
          )
        )
        .orderBy(desc(registrationOtpChallenges.createdAt))
        .limit(1);

      const challenge = challenges[0];
      if (!challenge || challenge.verified) {
        return res.status(401).json({
          ok: false,
          reasonCode: 'OTP_NOT_FOUND',
          messageAr: 'لا يوجد رمز تحقق نشط لهذا البريد. يرجى طلب رمز جديد.',
          messageEn: 'No active verification code found. Please request a new OTP.',
        });
      }

      if (challenge.expiresAt.getTime() <= Date.now()) {
        return res.status(410).json({
          ok: false,
          reasonCode: 'OTP_EXPIRED',
          messageAr: 'انتهت صلاحية رمز التحقق. يرجى إرسال رمز جديد.',
          messageEn: 'Verification code has expired. Please request a new one.',
        });
      }

      if (challenge.attempts >= challenge.maxAttempts) {
        return res.status(429).json({
          ok: false,
          reasonCode: 'OTP_MAX_ATTEMPTS',
          messageAr: 'تم تجاوز الحد الأقصى لمحاولات التحقق. يرجى طلب رمز جديد.',
          messageEn: 'Maximum verification attempts exceeded. Please request a new OTP.',
        });
      }

      const expectedHash = hashOtpCode(challenge.id, normalizedEmail, otpCode);
      if (!timingSafeHexMatch(expectedHash, challenge.otpHash)) {
        await db
          .update(registrationOtpChallenges)
          .set({ attempts: challenge.attempts + 1 })
          .where(eq(registrationOtpChallenges.id, challenge.id));

        await recordServerSecurityAudit({
          actorUid: null,
          actorName: normalizedEmail,
          action: 'AUTO_REGISTER_OTP_FAILED',
          entity: 'registration_otp',
          entityId: challenge.id,
          outcome: 'denied',
          detailsAr: `إدخال رمز تحقق غير صحيح للبريد ${normalizedEmail}`,
          detailsEn: `Invalid registration OTP entered for ${normalizedEmail}`,
        });

        return res.status(401).json({
          ok: false,
          reasonCode: 'OTP_INVALID',
          messageAr: 'رمز التحقق غير صحيح. يرجى التأكد والمحاولة مرة أخرى.',
          messageEn: 'Invalid verification code. Please check and try again.',
        });
      }

      // Proof of email ownership succeeded -> now inspect registry and uniqueness safely
      const officialProfile = await getOfficialEmployeeProfileByEmail(normalizedEmail);
      if (!officialProfile) {
        await db
          .update(registrationOtpChallenges)
          .set({ verified: true, verifiedAt: new Date(), consumedAt: new Date() })
          .where(eq(registrationOtpChallenges.id, challenge.id));

        await recordServerSecurityAudit({
          actorUid: null,
          actorName: normalizedEmail,
          action: 'AUTO_REGISTER_NOT_IN_REGISTRY',
          entity: 'registration',
          entityId: normalizedEmail,
          outcome: 'denied',
          detailsAr: `فشل مطابقة البريد ${normalizedEmail} في قاعدة بيانات الموظفين الرسمية`,
          detailsEn: `Verified email ${normalizedEmail} has no matching official employee record`,
        });

        return res.status(404).json({
          ok: false,
          reasonCode: 'NOT_IN_REGISTRY',
          messageAr: 'يرجى مراجعة الموارد البشرية والتحقق من بيانات التسجيل.',
          messageEn: 'Please contact HR to verify your official employee registration record.',
        });
      }

      const [existingByEmail, existingByEmpId, existingByEmpNum] = await Promise.all([
        getUserByEmail(normalizedEmail),
        getUserByEmployeeId(officialProfile.employeeId),
        getUserByEmployeeNumber(officialProfile.employeeNumber),
      ]);

      if (existingByEmail || existingByEmpId || existingByEmpNum) {
        await db
          .update(registrationOtpChallenges)
          .set({ verified: true, verifiedAt: new Date(), consumedAt: new Date() })
          .where(eq(registrationOtpChallenges.id, challenge.id));

        await recordServerSecurityAudit({
          actorUid: null,
          actorName: normalizedEmail,
          action: 'AUTO_REGISTER_ALREADY_LINKED',
          entity: 'registration',
          entityId: officialProfile.employeeId,
          outcome: 'denied',
          detailsAr: `منع إعادة تسجيل الموظف المرتبط مسبقاً (${officialProfile.employeeNumber})`,
          detailsEn: `Blocked duplicate signup for already registered employee ${officialProfile.employeeNumber}`,
        });

        return res.status(409).json({
          ok: false,
          reasonCode: 'ALREADY_REGISTERED',
          messageAr:
            'هذا الموظف مرتبط بحساب مسجل مسبقاً. يرجى استخدام استعادة الحساب بدلاً من إنشاء حساب جديد.',
          messageEn:
            'This employee is already linked to an existing account. Please use account recovery instead.',
        });
      }

      const { token, tokenHash } = signVerificationToken(challenge.id, normalizedEmail);
      await db
        .update(registrationOtpChallenges)
        .set({
          verified: true,
          verifiedAt: new Date(),
          employeeId: officialProfile.employeeId,
          verificationTokenHash: tokenHash,
        })
        .where(eq(registrationOtpChallenges.id, challenge.id));

      await recordServerSecurityAudit({
        actorUid: null,
        actorName: officialProfile.fullNameAr,
        action: 'AUTO_REGISTER_EMAIL_VERIFIED',
        entity: 'registration',
        entityId: officialProfile.employeeId,
        outcome: 'allowed',
        changes: {
          employeeNumber: officialProfile.employeeNumber,
          departmentId: officialProfile.departmentId,
        },
        detailsAr: `تم التحقق من البريد واستخراج البيانات الرسمية للموظف (${officialProfile.employeeNumber})`,
        detailsEn: `Verified email ownership and extracted official profile for ${officialProfile.employeeNumber}`,
      });

      return res.json({
        ok: true,
        verificationToken: token,
        employeeProfile: officialProfile,
      });
    } catch (error: unknown) {
      console.error('Failed to verify auto-register OTP:', error);
      return res.status(500).json({
        ok: false,
        reasonCode: 'VERIFY_FAILED',
        messageAr: 'تعذر إتمام التحقق حالياً.',
        messageEn: 'Verification failed. Please try again.',
      });
    }
  });

  // Step 5: Atomic Employee Binding & Account Registration (Requires Firebase Auth + Verified OTP Token)
  app.post('/api/auth/auto-register/complete', requireAuth, async (req: AuthRequest, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      const uid = req.user?.uid;
      const tokenEmail = (req.user?.email || '').trim().toLowerCase();

      if (!uid || !tokenEmail) {
        return res.status(401).json({
          ok: false,
          reasonCode: 'AUTH_REQUIRED',
          messageAr: 'يلزم مصادقة الحساب أولاً.',
          messageEn: 'Authenticated Firebase credential is required.',
        });
      }

      if (typeof body?.roleCode === 'string' && body.roleCode !== 'employee') {
        await recordServerSecurityAudit({
          actorUid: uid,
          actorName: tokenEmail,
          action: 'ROLE_ESCALATION_BLOCKED_ON_SIGNUP',
          entity: 'users',
          entityId: uid,
          outcome: 'denied',
          changes: { attemptedRoleCode: body.roleCode },
          detailsAr: `منع تمرير دور (${body.roleCode}) أثناء التسجيل التلقائي`,
          detailsEn: `Blocked role escalation (${body.roleCode}) during auto-registration`,
        });
        return res.status(403).json({
          ok: false,
          reasonCode: 'ROLE_OVERRIDE_FORBIDDEN',
          messageAr: 'غير مسموح بتحديد أو تغيير الصلاحية أثناء التسجيل.',
          messageEn: 'Cannot assign or modify role during registration.',
        });
      }

      const verificationToken =
        typeof body?.verificationToken === 'string' ? body.verificationToken.trim() : '';
      const parsedToken = parseAndVerifyToken(verificationToken, tokenEmail);

      if (!parsedToken.valid || !parsedToken.challengeId || !parsedToken.tokenHash) {
        await recordServerSecurityAudit({
          actorUid: uid,
          actorName: tokenEmail,
          action: 'AUTO_REGISTER_UNVERIFIED_TOKEN_DENIED',
          entity: 'users',
          entityId: uid,
          outcome: 'denied',
          detailsAr: `رفض إتمام التسجيل بدون رمز تحقق بريد صالح (${tokenEmail})`,
          detailsEn: `Rejected auto-registration without valid signed email proof token`,
        });
        return res.status(403).json({
          ok: false,
          reasonCode: 'INVALID_VERIFICATION_TOKEN',
          messageAr: 'انتهت جلسة التحقق أو أن رمز إثبات البريد غير صالح.',
          messageEn: 'Email verification token is missing or invalid.',
        });
      }

      const completed = await atomicCompleteAutoRegistration({
        uid,
        email: tokenEmail,
        challengeId: parsedToken.challengeId,
        verificationTokenHash: parsedToken.tokenHash,
      });

      // Prevent spoofed employeeId / employeeNumber mismatch if caller attempted to supply different IDs
      if (
        (typeof body?.employeeId === 'string' &&
          body.employeeId.trim() &&
          body.employeeId.trim() !== completed.employee.id) ||
        (typeof body?.employeeNumber === 'string' &&
          body.employeeNumber.trim().toUpperCase() !==
            completed.employee.employeeNumber.trim().toUpperCase())
      ) {
        await recordServerSecurityAudit({
          actorUid: uid,
          actorName: tokenEmail,
          action: 'AUTO_REGISTER_SPOOF_ATTEMPT_LOGGED',
          entity: 'users',
          entityId: uid,
          outcome: 'denied',
          detailsAr: `تم تجاهل محاولة تمرير معرف موظف مخالف وربط السجل الرسمي الموثق فقط`,
          detailsEn: `Client-supplied employee override ignored; bound strictly to verified official record`,
        });
      }

      await recordServerSecurityAudit({
        actorUid: uid,
        actorName: completed.employee.fullNameAr,
        action: 'AUTO_REGISTER_COMPLETED',
        entity: 'users',
        entityId: uid,
        outcome: 'allowed',
        changes: {
          employeeId: completed.employee.id,
          employeeNumber: completed.employee.employeeNumber,
          roleCode: 'employee',
          emailVerified: true,
          registrationStatus: 'pending_approval',
        },
        detailsAr: `إنشاء حساب الموظف ${completed.employee.fullNameAr} (${completed.employee.employeeNumber}) وربطه بالسجل الرسمي بانتظار الاعتماد`,
        detailsEn: `Bound UID ${uid} atomically to ${completed.employee.employeeNumber} (pending approval)`,
      });

      return res.json({
        ok: true,
        user: completed.user,
        employee: completed.employee,
      });
    } catch (error: unknown) {
      if (error instanceof RegistrationConflictError) {
        await recordServerSecurityAudit({
          actorUid: req.user?.uid ?? null,
          actorName: req.user?.email || 'unknown',
          action: 'AUTO_REGISTER_CONFLICT_BLOCKED',
          entity: 'users',
          entityId: req.user?.uid || 'unknown',
          outcome: 'denied',
          changes: { reasonCode: error.reasonCode },
          detailsAr: error.messageAr,
          detailsEn: error.messageEn,
        });
        return res.status(error.status).json({
          ok: false,
          reasonCode: error.reasonCode,
          error: error.messageEn,
          messageAr: error.messageAr,
          messageEn: error.messageEn,
        });
      }
      console.error('Failed to complete auto registration:', error);
      return res.status(500).json({
        ok: false,
        reasonCode: 'REGISTRATION_FAILED',
        error: 'Failed to complete registration',
      });
    }
  });

  app.get(
    '/api/users',
    requireAuth,
    requireActiveAccount,
    requireCapability('accounts', 'view'),
    async (_req: AuthRequest, res) => {
      try {
        const rows = await getUsers();
        return res.json(rows);
      } catch (error: unknown) {
        console.error('Failed to fetch users:', error);
        const message = error instanceof Error ? error.message : 'Failed to fetch users';
        return res.status(500).json({ error: message });
      }
    }
  );

  app.patch('/api/users/:uid', requireAuth, requireActiveAccount, async (req: AuthRequest, res) => {
    try {
      const targetUid = req.params.uid;
      const actor = req.dbUser;
      if (!actor) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      const body = req.body as Record<string, unknown>;
      const isTargetSelf = actor.uid === targetUid;
      const canManageAccounts = hasServerCapability(actor, 'accounts', 'edit');
      const canApproveAccounts = hasServerCapability(actor, 'accounts', 'approve');
      const canSuspend = hasServerCapability(actor, 'hr_suspend_account', 'edit');

      if (!canManageAccounts && !canApproveAccounts && !canSuspend) {
        await recordServerSecurityAudit({
          actorUid: actor.uid,
          actorName: actor.displayName || actor.email,
          action: isTargetSelf ? 'SELF_PRIVILEGE_ESCALATION_DENIED' : 'USER_UPDATE_DENIED',
          entity: 'users',
          entityId: targetUid,
          outcome: 'denied',
          changes: body,
          detailsAr: `منع تعديل الحساب أو الصلاحيات للمستخدم ${targetUid} بواسطة ${actor.email}`,
          detailsEn: `Blocked unauthorized account/role mutation on ${targetUid} by ${actor.email}`,
        });
        return res.status(403).json({
          error: 'Forbidden: Insufficient permissions to modify account or role',
        });
      }

      if (isTargetSelf && body.roleCode && body.roleCode !== actor.roleCode && !isServerFullAuthority(actor.roleCode)) {
        await recordServerSecurityAudit({
          actorUid: actor.uid,
          actorName: actor.displayName || actor.email,
          action: 'SELF_ROLE_ESCALATION_BLOCKED',
          entity: 'users',
          entityId: targetUid,
          outcome: 'denied',
          changes: { from: actor.roleCode, to: body.roleCode },
          detailsAr: `رفض محاولة رفع الصلاحية الذاتية إلى ${String(body.roleCode)}`,
          detailsEn: `Blocked self role escalation attempt to ${String(body.roleCode)}`,
        });
        return res.status(403).json({ error: 'Forbidden: Cannot escalate own role' });
      }

      const existing = await getUserByUid(targetUid);
      if (!existing) {
        return res.status(404).json({ error: 'User not found' });
      }

      const updates: Parameters<typeof updateUserByAdmin>[1] = {};
      if (typeof body.roleCode === 'string' && canManageAccounts) updates.roleCode = body.roleCode;
      if (typeof body.employeeId === 'string' && canManageAccounts) updates.employeeId = body.employeeId;
      if (typeof body.assignedDepartmentId === 'string' && canManageAccounts)
        updates.assignedDepartmentId = body.assignedDepartmentId || null;
      if (typeof body.assignedSiteId === 'string' && canManageAccounts)
        updates.assignedSiteId = body.assignedSiteId || null;
      if (typeof body.assignedUnitId === 'string' && canManageAccounts)
        updates.assignedUnitId = body.assignedUnitId || null;
      if (typeof body.isActive === 'boolean' && (canSuspend || canManageAccounts || canApproveAccounts))
        updates.isActive = body.isActive;
      if (typeof body.isLocked === 'boolean' && (canSuspend || canManageAccounts))
        updates.isLocked = body.isLocked;
      if (typeof body.approvalStatus === 'string' && (canApproveAccounts || canManageAccounts))
        updates.approvalStatus = body.approvalStatus;
      if (typeof body.permissionsJson === 'string' && canManageAccounts)
        updates.permissionsJson = body.permissionsJson;

      const updated = await updateUserByAdmin(targetUid, updates);
      await recordServerSecurityAudit({
        actorUid: actor.uid,
        actorName: actor.displayName || actor.email,
        action: 'USER_ACCOUNT_UPDATED',
        entity: 'users',
        entityId: targetUid,
        outcome: 'allowed',
        changes: updates,
        detailsAr: `تحديث بيانات/صلاحيات الحساب ${existing.email}`,
        detailsEn: `Updated account/RBAC metadata for ${existing.email}`,
      });

      return res.json({ user: updated });
    } catch (error: unknown) {
      console.error('Failed to update user:', error);
      return res.status(500).json({ error: 'Failed to update user' });
    }
  });

  app.get('/api/hrms/overview', requireAuth, requireActiveAccount, async (req: AuthRequest, res) => {
    try {
      const actor = req.dbUser!;
      const actorEmp = req.dbEmployee ?? null;
      const overview = await getHrmsOverview();

      const scopedEmployees = filterServerEmployees(actor, actorEmp, overview.employees);
      const allowedIds = new Set(scopedEmployees.map((e) => e.id));

      const scopedRecords =
        actor.roleCode === 'employee'
          ? overview.attendanceRecords.filter((r) => r.employeeId === actor.employeeId)
          : isServerGlobalHrReader(actor.roleCode)
          ? overview.attendanceRecords
          : overview.attendanceRecords.filter((r) => allowedIds.has(r.employeeId));

      const scopedLeaves =
        actor.roleCode === 'employee'
          ? overview.leaveRequests.filter((l) => l.employeeId === actor.employeeId)
          : isServerGlobalHrReader(actor.roleCode)
          ? overview.leaveRequests
          : overview.leaveRequests.filter((l) => allowedIds.has(l.employeeId));

      const scopedSessions =
        actor.roleCode === 'employee'
          ? []
          : isServerGlobalHrReader(actor.roleCode)
          ? overview.attendanceSessions
          : overview.attendanceSessions.filter(
              (s) =>
                (!actor.assignedSiteId || s.siteId === actor.assignedSiteId) &&
                (!actor.assignedDepartmentId || s.departmentId === actor.assignedDepartmentId)
            );

      return res.json({
        departments: overview.departments,
        sites: overview.sites,
        employees: scopedEmployees,
        attendanceSessions: scopedSessions,
        attendanceRecords: scopedRecords,
        leaveRequests: scopedLeaves,
      });
    } catch (error: unknown) {
      console.error('Failed to fetch HRMS overview:', error);
      const message = error instanceof Error ? error.message : 'Failed to load overview';
      return res.status(500).json({ error: message });
    }
  });

  app.get('/api/hrms/employees', requireAuth, requireActiveAccount, async (req: AuthRequest, res) => {
    try {
      const actor = req.dbUser!;
      const actorEmp = req.dbEmployee ?? null;

      if (
        actor.roleCode === 'employee' ||
        (!hasServerCapability(actor, 'employees', 'view') &&
          !hasServerCapability(actor, 'payroll', 'view'))
      ) {
        await recordServerSecurityAudit({
          actorUid: actor.uid,
          actorName: actor.displayName || actor.email,
          action: 'DIRECTORY_LIST_DENIED',
          entity: 'employees',
          entityId: 'collection',
          outcome: 'denied',
          detailsAr: `منع استدعاء قائمة جميع الموظفين من حساب ${actor.email} (${actor.roleCode})`,
          detailsEn: `Blocked unauthorized GET /api/hrms/employees by ${actor.email} (${actor.roleCode})`,
        });
        return res.status(403).json({
          error: 'Forbidden: Directory access is denied for your role',
        });
      }

      const rows = await getEmployees();
      const scoped = filterServerEmployees(actor, actorEmp, rows);
      return res.json(scoped);
    } catch (error: unknown) {
      console.error('Failed to fetch employees:', error);
      const message = error instanceof Error ? error.message : 'Failed to load employees';
      return res.status(500).json({ error: message });
    }
  });

  app.get('/api/hrms/employees/export', requireAuth, requireActiveAccount, async (req: AuthRequest, res) => {
    try {
      const actor = req.dbUser!;
      const actorEmp = req.dbEmployee ?? null;
      if (actor.roleCode === 'employee' || !hasServerCapability(actor, 'employees', 'export')) {
        await recordServerSecurityAudit({
          actorUid: actor.uid,
          actorName: actor.displayName || actor.email,
          action: 'EMPLOYEE_EXPORT_DENIED',
          entity: 'employees',
          entityId: 'export',
          outcome: 'denied',
          detailsAr: `منع تصدير بيانات الموظفين من حساب ${actor.email} (${actor.roleCode})`,
          detailsEn: `Blocked unauthorized GET /api/hrms/employees/export by ${actor.email} (${actor.roleCode})`,
        });
        return res.status(403).json({
          error: 'Forbidden: Missing employees:export permission',
        });
      }
      const rows = await getEmployees();
      const scoped = filterServerEmployees(actor, actorEmp, rows);
      await recordServerSecurityAudit({
        actorUid: actor.uid,
        actorName: actor.displayName || actor.email,
        action: 'EMPLOYEE_EXPORT_ALLOWED',
        entity: 'employees',
        entityId: 'export',
        outcome: 'allowed',
        changes: { count: scoped.length },
        detailsAr: `تصدير قائمة الموظفين (${scoped.length}) عبر الخادم`,
        detailsEn: `Exported ${scoped.length} scoped employees via server`,
      });
      return res.json({ employees: scoped });
    } catch (error: unknown) {
      console.error('Failed to export employees:', error);
      return res.status(500).json({ error: 'Failed to export employees' });
    }
  });

  app.get('/api/hrms/reports', requireAuth, requireActiveAccount, async (req: AuthRequest, res) => {
    try {
      const actor = req.dbUser!;
      const actorEmp = req.dbEmployee ?? null;
      if (actor.roleCode === 'employee' || !hasServerCapability(actor, 'reports', 'view')) {
        await recordServerSecurityAudit({
          actorUid: actor.uid,
          actorName: actor.displayName || actor.email,
          action: 'ADMIN_REPORTS_ACCESS_DENIED',
          entity: 'reports',
          entityId: 'overview',
          outcome: 'denied',
          detailsAr: `منع عرض التقارير الإدارية من حساب ${actor.email} (${actor.roleCode})`,
          detailsEn: `Blocked unauthorized GET /api/hrms/reports by ${actor.email} (${actor.roleCode})`,
        });
        return res.status(403).json({
          error: 'Forbidden: Administrative reports require reports:view permission',
        });
      }
      const overview = await getHrmsOverview();
      const scopedEmployees = filterServerEmployees(actor, actorEmp, overview.employees);
      const allowedIds = new Set(scopedEmployees.map((e) => e.id));
      return res.json({
        employees: scopedEmployees,
        attendanceRecords: isServerGlobalHrReader(actor.roleCode)
          ? overview.attendanceRecords
          : overview.attendanceRecords.filter((r) => allowedIds.has(r.employeeId)),
        leaveRequests: isServerGlobalHrReader(actor.roleCode)
          ? overview.leaveRequests
          : overview.leaveRequests.filter((l) => allowedIds.has(l.employeeId)),
      });
    } catch (error: unknown) {
      console.error('Failed to load administrative reports:', error);
      return res.status(500).json({ error: 'Failed to load reports' });
    }
  });

  app.get('/api/hrms/reports/export', requireAuth, requireActiveAccount, async (req: AuthRequest, res) => {
    try {
      const actor = req.dbUser!;
      if (actor.roleCode === 'employee' || !hasServerCapability(actor, 'reports', 'export')) {
        await recordServerSecurityAudit({
          actorUid: actor.uid,
          actorName: actor.displayName || actor.email,
          action: 'ADMIN_REPORTS_EXPORT_DENIED',
          entity: 'reports',
          entityId: 'export',
          outcome: 'denied',
          detailsAr: `منع تصدير التقارير الإدارية من حساب ${actor.email} (${actor.roleCode})`,
          detailsEn: `Blocked unauthorized GET /api/hrms/reports/export by ${actor.email} (${actor.roleCode})`,
        });
        return res.status(403).json({
          error: 'Forbidden: Report export requires reports:export permission',
        });
      }
      await recordServerSecurityAudit({
        actorUid: actor.uid,
        actorName: actor.displayName || actor.email,
        action: 'ADMIN_REPORTS_EXPORT_ALLOWED',
        entity: 'reports',
        entityId: 'export',
        outcome: 'allowed',
        detailsAr: `تصدير التقارير الإدارية بواسطة ${actor.email}`,
        detailsEn: `Exported administrative reports by ${actor.email}`,
      });
      return res.json({ ok: true, exportedAt: new Date().toISOString() });
    } catch (error: unknown) {
      console.error('Failed to export administrative report:', error);
      return res.status(500).json({ error: 'Failed to export report' });
    }
  });

  app.get('/api/hrms/payroll', requireAuth, requireActiveAccount, async (req: AuthRequest, res) => {
    try {
      const actor = req.dbUser!;
      const canSalary =
        hasServerCapability(actor, 'hr_view_salary', 'view') ||
        hasServerCapability(actor, 'payroll', 'view');
      if (!canSalary) {
        await recordServerSecurityAudit({
          actorUid: actor.uid,
          actorName: actor.displayName || actor.email,
          action: 'PAYROLL_ACCESS_DENIED',
          entity: 'payroll',
          entityId: 'collection',
          outcome: 'denied',
          detailsAr: `منع الوصول إلى بيانات الرواتب من حساب ${actor.email} (${actor.roleCode})`,
          detailsEn: `Blocked unauthorized GET /api/hrms/payroll by ${actor.email} (${actor.roleCode})`,
        });
        return res.status(403).json({
          error: 'Forbidden: Missing hr_view_salary:view or payroll:view permission',
        });
      }
      return res.json({
        scope:
          isServerFullAuthority(actor.roleCode) ||
          actor.roleCode === 'hr_manager' ||
          actor.roleCode === 'payroll_officer'
            ? 'organization'
            : 'self',
        employeeId: actor.employeeId ?? null,
      });
    } catch (error: unknown) {
      console.error('Failed to check payroll access:', error);
      return res.status(500).json({ error: 'Failed to load payroll' });
    }
  });

  app.post('/api/hrms/approvals/decide', requireAuth, requireActiveAccount, async (req: AuthRequest, res) => {
    try {
      const actor = req.dbUser!;
      if (actor.roleCode === 'employee' || !hasServerCapability(actor, 'approvals', 'approve')) {
        await recordServerSecurityAudit({
          actorUid: actor.uid,
          actorName: actor.displayName || actor.email,
          action: 'APPROVAL_DECISION_DENIED',
          entity: 'approvals',
          entityId: typeof req.body?.id === 'string' ? req.body.id : 'unknown',
          outcome: 'denied',
          detailsAr: `منع اعتماد أو رفض طلب من حساب ${actor.email} (${actor.roleCode})`,
          detailsEn: `Blocked approval decision by ${actor.email} (${actor.roleCode})`,
        });
        return res.status(403).json({
          error: 'Forbidden: Missing approvals:approve permission',
        });
      }
      return res.json({ ok: true });
    } catch (error: unknown) {
      console.error('Failed to process approval check:', error);
      return res.status(500).json({ error: 'Failed to process approval' });
    }
  });

  app.get('/api/hrms/employees/:id', requireAuth, requireActiveAccount, async (req: AuthRequest, res) => {
    try {
      const actor = req.dbUser!;
      const actorEmp = req.dbEmployee ?? null;
      const targetId = req.params.id;
      const target = await getEmployeeById(targetId);

      if (!target) {
        return res.status(404).json({ error: 'Employee not found' });
      }

      if (!canServerAccessEmployee(actor, actorEmp, target)) {
        await recordServerSecurityAudit({
          actorUid: actor.uid,
          actorName: actor.displayName || actor.email,
          action: 'EMPLOYEE_RECORD_ACCESS_DENIED',
          entity: 'employees',
          entityId: targetId,
          outcome: 'denied',
          detailsAr: `رفض وصول مباشر لملف الموظف ${targetId} من الحساب ${actor.email}`,
          detailsEn: `Blocked direct API access to employee ${targetId} by ${actor.email}`,
        });
        return res.status(403).json({
          error: 'Forbidden: You are not authorized to access this employee record',
        });
      }

      return res.json(target);
    } catch (error: unknown) {
      console.error('Failed to fetch employee by id:', error);
      return res.status(500).json({ error: 'Failed to load employee' });
    }
  });

  app.post('/api/hrms/employees', requireAuth, requireActiveAccount, async (req: AuthRequest, res) => {
    try {
      const actor = req.dbUser!;
      const body = req.body as Record<string, unknown>;
      if (
        typeof body?.id !== 'string' ||
        typeof body?.employeeNumber !== 'string' ||
        typeof body?.fullNameAr !== 'string' ||
        typeof body?.fullNameEn !== 'string' ||
        typeof body?.branchId !== 'string' ||
        typeof body?.departmentId !== 'string' ||
        typeof body?.workLocationId !== 'string' ||
        typeof body?.joinDate !== 'string'
      ) {
        return res.status(400).json({ error: 'Invalid employee payload' });
      }

      const existing = await getEmployeeById(body.id);
      const requiredAction = existing ? 'edit' : 'create';
      if (!hasServerCapability(actor, 'employees', requiredAction)) {
        await recordServerSecurityAudit({
          actorUid: actor.uid,
          actorName: actor.displayName || actor.email,
          action: 'EMPLOYEE_WRITE_DENIED',
          entity: 'employees',
          entityId: body.id,
          outcome: 'denied',
          detailsAr: `منع تعديل أو إضافة موظف (${body.id}) بدون صلاحية`,
          detailsEn: `Blocked employee ${requiredAction} by ${actor.email} (${actor.roleCode})`,
        });
        return res.status(403).json({ error: `Forbidden: Missing employees:${requiredAction}` });
      }

      if (existing) {
        if (
          existing.employeeNumber !== body.employeeNumber &&
          !hasServerCapability(actor, 'hr_manage_emp_number', 'edit')
        ) {
          await recordServerSecurityAudit({
            actorUid: actor.uid,
            actorName: actor.displayName || actor.email,
            action: 'EMP_NUMBER_EDIT_DENIED',
            entity: 'employees',
            entityId: body.id,
            outcome: 'denied',
            detailsAr: `منع تعديل الرقم الوظيفي للموظف ${body.id} لعدم توفر صلاحية الأرقام الوظيفية`,
            detailsEn: `Blocked employee number modification by ${actor.email}`,
          });
          return res.status(403).json({ error: 'Forbidden: Missing hr_manage_emp_number:edit' });
        }

        const nextRankAr = typeof body.rankAr === 'string' ? body.rankAr : null;
        const nextRankEn = typeof body.rankEn === 'string' ? body.rankEn : null;
        if (
          ((nextRankAr ?? '') !== (existing.rankAr ?? '') ||
            (nextRankEn ?? '') !== (existing.rankEn ?? '')) &&
          !hasServerCapability(actor, 'hr_manage_ranks', 'edit')
        ) {
          await recordServerSecurityAudit({
            actorUid: actor.uid,
            actorName: actor.displayName || actor.email,
            action: 'EMP_RANK_EDIT_DENIED',
            entity: 'employees',
            entityId: body.id,
            outcome: 'denied',
            detailsAr: `منع تعديل الرتبة للموظف ${body.id} لعدم توفر صلاحية الرتب والصفات`,
            detailsEn: `Blocked rank modification by ${actor.email}`,
          });
          return res.status(403).json({ error: 'Forbidden: Missing hr_manage_ranks:edit' });
        }

        const nextStatus = typeof body.status === 'string' ? body.status : existing.status;
        if (
          nextStatus !== existing.status &&
          (nextStatus === 'suspended' || existing.status === 'suspended') &&
          !hasServerCapability(actor, 'hr_suspend_account', 'edit')
        ) {
          await recordServerSecurityAudit({
            actorUid: actor.uid,
            actorName: actor.displayName || actor.email,
            action: 'EMP_SUSPEND_DENIED',
            entity: 'employees',
            entityId: body.id,
            outcome: 'denied',
            detailsAr: `منع إيقاف أو إعادة تفعيل حساب الموظف ${body.id} بدون صلاحية`,
            detailsEn: `Blocked employee suspension status toggle by ${actor.email}`,
          });
          return res.status(403).json({ error: 'Forbidden: Missing hr_suspend_account:edit' });
        }
      }

      const saved = await upsertEmployee({
        id: body.id,
        employeeNumber: body.employeeNumber,
        nationalId: typeof body.nationalId === 'string' ? body.nationalId : null,
        fullNameAr: body.fullNameAr,
        fullNameEn: body.fullNameEn,
        rankAr: typeof body.rankAr === 'string' ? body.rankAr : null,
        rankEn: typeof body.rankEn === 'string' ? body.rankEn : null,
        phone: typeof body.phone === 'string' ? body.phone : null,
        email: typeof body.email === 'string' ? body.email : null,
        branchId: body.branchId,
        departmentId: body.departmentId,
        unitId: typeof body.unitId === 'string' ? body.unitId : null,
        workLocationId: body.workLocationId,
        status: typeof body.status === 'string' ? body.status : 'active',
        joinDate: body.joinDate,
        administrativeNotes:
          typeof body.administrativeNotes === 'string' ? body.administrativeNotes : null,
        createdByUid: req.user?.uid ?? null,
      });

      await recordServerSecurityAudit({
        actorUid: actor.uid,
        actorName: actor.displayName || actor.email,
        action: existing ? 'EMPLOYEE_UPDATED' : 'EMPLOYEE_CREATED',
        entity: 'employees',
        entityId: body.id,
        outcome: 'allowed',
        detailsAr: `${existing ? 'تعديل' : 'إضافة'} سجل الموظف ${body.fullNameAr}`,
        detailsEn: `${existing ? 'Updated' : 'Created'} employee ${body.fullNameEn}`,
      });

      return res.json(saved);
    } catch (error: unknown) {
      console.error('Failed to save employee:', error);
      const message = error instanceof Error ? error.message : 'Failed to save employee';
      return res.status(500).json({ error: message });
    }
  });

  app.get('/api/hrms/attendance', requireAuth, requireActiveAccount, async (req: AuthRequest, res) => {
    try {
      const actor = req.dbUser!;
      const actorEmp = req.dbEmployee ?? null;
      const rows = await getAttendanceRecords();
      if (actor.roleCode === 'employee') {
        return res.json(rows.filter((r) => r.employeeId === actor.employeeId));
      }
      if (isServerGlobalHrReader(actor.roleCode)) {
        return res.json(rows);
      }
      const allEmps = await getEmployees();
      const allowedIds = new Set(
        filterServerEmployees(actor, actorEmp, allEmps).map((e) => e.id)
      );
      return res.json(rows.filter((r) => allowedIds.has(r.employeeId)));
    } catch (error: unknown) {
      console.error('Failed to fetch attendance records:', error);
      const message = error instanceof Error ? error.message : 'Failed to load attendance';
      return res.status(500).json({ error: message });
    }
  });

  app.post('/api/hrms/attendance', requireAuth, requireActiveAccount, async (req: AuthRequest, res) => {
    try {
      const actor = req.dbUser!;
      const body = req.body as Record<string, unknown>;
      if (
        typeof body?.id !== 'string' ||
        typeof body?.employeeId !== 'string' ||
        typeof body?.siteId !== 'string' ||
        typeof body?.attendanceDate !== 'string' ||
        typeof body?.period !== 'string' ||
        typeof body?.status !== 'string'
      ) {
        return res.status(400).json({ error: 'Invalid attendance payload' });
      }

      if (actor.roleCode === 'employee' && body.employeeId !== actor.employeeId) {
        await recordServerSecurityAudit({
          actorUid: actor.uid,
          actorName: actor.displayName || actor.email,
          action: 'ATTENDANCE_OTHER_EMP_DENIED',
          entity: 'attendance_records',
          entityId: body.employeeId,
          outcome: 'denied',
          detailsAr: `منع تسجيل حضور لموظف آخر (${body.employeeId})`,
          detailsEn: `Blocked attendance write for colleague ${body.employeeId}`,
        });
        return res.status(403).json({ error: 'Forbidden: Employees can only record own attendance' });
      }

      const saved = await upsertAttendanceRecord({
        id: body.id,
        sessionId: typeof body.sessionId === 'string' ? body.sessionId : null,
        employeeId: body.employeeId,
        siteId: body.siteId,
        attendanceDate: body.attendanceDate,
        period: body.period,
        status: body.status,
        notes: typeof body.notes === 'string' ? body.notes : null,
        recordedByUid: req.user?.uid ?? null,
        approvalStatus:
          actor.roleCode === 'employee'
            ? 'pending'
            : typeof body.approvalStatus === 'string'
            ? body.approvalStatus
            : 'pending',
      });
      return res.json(saved);
    } catch (error: unknown) {
      console.error('Failed to save attendance record:', error);
      const message = error instanceof Error ? error.message : 'Failed to save attendance';
      return res.status(500).json({ error: message });
    }
  });

  app.get('/api/hrms/leaves', requireAuth, requireActiveAccount, async (req: AuthRequest, res) => {
    try {
      const actor = req.dbUser!;
      const actorEmp = req.dbEmployee ?? null;
      const rows = await getLeaveRequests();
      if (actor.roleCode === 'employee') {
        return res.json(rows.filter((l) => l.employeeId === actor.employeeId));
      }
      if (isServerGlobalHrReader(actor.roleCode)) {
        return res.json(rows);
      }
      const allEmps = await getEmployees();
      const allowedIds = new Set(
        filterServerEmployees(actor, actorEmp, allEmps).map((e) => e.id)
      );
      return res.json(rows.filter((l) => allowedIds.has(l.employeeId)));
    } catch (error: unknown) {
      console.error('Failed to fetch leave requests:', error);
      const message = error instanceof Error ? error.message : 'Failed to load leaves';
      return res.status(500).json({ error: message });
    }
  });

  app.post('/api/hrms/leaves', requireAuth, requireActiveAccount, async (req: AuthRequest, res) => {
    try {
      const actor = req.dbUser!;
      const body = req.body as Record<string, unknown>;
      if (
        typeof body?.id !== 'string' ||
        typeof body?.employeeId !== 'string' ||
        typeof body?.leaveTypeId !== 'string' ||
        typeof body?.startDate !== 'string' ||
        typeof body?.endDate !== 'string' ||
        typeof body?.totalDays !== 'number' ||
        typeof body?.reason !== 'string'
      ) {
        return res.status(400).json({ error: 'Invalid leave request payload' });
      }

      if (actor.roleCode === 'employee') {
        if (body.employeeId !== actor.employeeId) {
          await recordServerSecurityAudit({
            actorUid: actor.uid,
            actorName: actor.displayName || actor.email,
            action: 'LEAVE_OTHER_EMPLOYEE_DENIED',
            entity: 'leave_requests',
            entityId: body.employeeId,
            outcome: 'denied',
            detailsAr: `منع تقديم إجازة باسم موظف آخر (${body.employeeId})`,
            detailsEn: `Blocked leave submission for another employee ${body.employeeId}`,
          });
          return res.status(403).json({ error: 'Forbidden: Cannot submit leave for another employee' });
        }
        if (body.status && body.status !== 'pending') {
          await recordServerSecurityAudit({
            actorUid: actor.uid,
            actorName: actor.displayName || actor.email,
            action: 'LEAVE_SELF_APPROVAL_DENIED',
            entity: 'leave_requests',
            entityId: body.id,
            outcome: 'denied',
            detailsAr: `منع الاعتماد الذاتي لطلب الإجازة من حساب موظف`,
            detailsEn: `Blocked self-approval of leave request by employee`,
          });
          return res.status(403).json({ error: 'Forbidden: Employees cannot approve leave requests' });
        }
      } else if (
        (body.status === 'approved' || body.status === 'rejected') &&
        !hasServerCapability(actor, 'leaves', 'approve')
      ) {
        return res.status(403).json({ error: 'Forbidden: Missing leaves:approve permission' });
      }

      const saved = await upsertLeaveRequest({
        id: body.id,
        employeeId: body.employeeId,
        leaveTypeId: body.leaveTypeId,
        startDate: body.startDate,
        endDate: body.endDate,
        totalDays: body.totalDays,
        reason: body.reason,
        status:
          actor.roleCode === 'employee'
            ? 'pending'
            : typeof body.status === 'string'
            ? body.status
            : 'pending',
        reviewedByUid:
          typeof body.reviewedByUid === 'string' ? body.reviewedByUid : null,
      });
      return res.json(saved);
    } catch (error: unknown) {
      console.error('Failed to save leave request:', error);
      const message = error instanceof Error ? error.message : 'Failed to save leave';
      return res.status(500).json({ error: message });
    }
  });

  app.get(
    '/api/hrms/audit',
    requireAuth,
    requireActiveAccount,
    requireCapability('audit', 'view'),
    async (_req: AuthRequest, res) => {
      try {
        const rows = await getAuditLogs();
        return res.json(rows);
      } catch (error: unknown) {
        console.error('Failed to fetch audit logs:', error);
        const message = error instanceof Error ? error.message : 'Failed to load audit logs';
        return res.status(500).json({ error: message });
      }
    }
  );

  app.post('/api/hrms/audit', requireAuth, async (req: AuthRequest, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      if (
        typeof body?.id !== 'string' ||
        typeof body?.actorName !== 'string' ||
        typeof body?.action !== 'string' ||
        typeof body?.entity !== 'string' ||
        typeof body?.entityId !== 'string' ||
        typeof body?.detailsAr !== 'string' ||
        typeof body?.detailsEn !== 'string'
      ) {
        return res.status(400).json({ error: 'Invalid audit log payload' });
      }

      const outcome = body.outcome === 'denied' ? 'denied' : 'allowed';
      const saved = await createAuditLog({
        id: body.id,
        actorUid: req.user?.uid ?? null,
        actorName: body.actorName,
        action: body.action,
        entity: body.entity,
        entityId: body.entityId,
        outcome,
        changesJson:
          typeof body.changesSummary === 'string'
            ? JSON.stringify({ summary: body.changesSummary })
            : null,
        detailsAr: body.detailsAr,
        detailsEn: body.detailsEn,
      });
      return res.json(saved);
    } catch (error: unknown) {
      console.error('Failed to persist audit log:', error);
      const message = error instanceof Error ? error.message : 'Failed to save audit log';
      return res.status(500).json({ error: message });
    }
  });

  app.delete('/api/hrms/audit/:id', requireAuth, async (req: AuthRequest, res) => {
    await recordServerSecurityAudit({
      actorUid: req.user?.uid ?? null,
      actorName: req.dbUser?.displayName || req.user?.email || 'Unknown',
      action: 'AUDIT_LOG_DELETE_BLOCKED',
      entity: 'audit_logs',
      entityId: req.params.id,
      outcome: 'denied',
      detailsAr: `منع حذف سجل التدقيق ${req.params.id}`,
      detailsEn: `Blocked immutable audit log delete attempt on ${req.params.id}`,
    });
    return res.status(403).json({ error: 'Forbidden: Audit logs are immutable' });
  });

  app.patch('/api/hrms/audit/:id', requireAuth, async (req: AuthRequest, res) => {
    await recordServerSecurityAudit({
      actorUid: req.user?.uid ?? null,
      actorName: req.dbUser?.displayName || req.user?.email || 'Unknown',
      action: 'AUDIT_LOG_EDIT_BLOCKED',
      entity: 'audit_logs',
      entityId: req.params.id,
      outcome: 'denied',
      detailsAr: `منع تعديل سجل التدقيق ${req.params.id}`,
      detailsEn: `Blocked immutable audit log edit attempt on ${req.params.id}`,
    });
    return res.status(403).json({ error: 'Forbidden: Audit logs are immutable' });
  });

  return app;
}

async function startServer() {
  const app = createApiApp();
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

if (!process.env.VITEST_NO_LISTEN) {
  void startServer();
}
