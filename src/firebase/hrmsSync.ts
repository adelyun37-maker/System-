import { deleteApp, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  sendEmailVerification,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  DocumentData,
  DocumentReference,
  DocumentSnapshot,
  getDoc,
  getDocFromCache,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Unsubscribe,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  AbsenceReason,
  AdministrativeUnit,
  ApprovalEntityType,
  ApprovalRequest,
  AttendanceDevice,
  AttendanceRecord,
  AttendanceStatus,
  AuditLogEntry,
  BiometricCredential,
  Branch,
  Department,
  DeviceApprovalStatus,
  Employee,
  EmployeeAdvance,
  EmployeeStatus,
  FaceMatchStatus,
  FcmDeviceTokenRecord,
  Holiday,
  HrmsDatabaseSnapshot,
  JobTitle,
  LeaveBalance,
  LeaveRequest,
  NotificationAudienceType,
  NotificationItem,
  OvertimeRequest,
  OverrideEffect,
  PayrollItem,
  PayrollRun,
  PayrollStatus,
  PeriodScheduleConfig,
  PermissionMatrix,
  PunchType,
  PushNotificationRecord,
  RequestStatus,
  RestorePreviewSummary,
  Role,
  RoleCode,
  RollCallPeriod,
  RollCallRecord,
  RollCallRevision,
  RollCallSession,
  RollCallStatus,
  SessionWorkflowStatus,
  Shift,
  SystemBackupRecord,
  SystemSettings,
  UserAccount,
  UserPermissionOverride,
  WorkLocation,
} from '../types/hrms';
import {
  firebaseAuth,
  firestoreDb,
  handleFirestoreError,
  OperationType,
  subscribeSnapshotsInSync,
} from './client';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'adelyun37@gmail.com';

export function sanitizeFirestoreId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

export function sanitizeUsernameForFirestore(raw: string, fallback = 'user_account'): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 64);
  return cleaned.length >= 2 ? cleaned : fallback;
}

export function sanitizeRoleCodeForFirestore(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 40);
  return cleaned.length >= 2 ? cleaned : 'employee';
}

function isClientOffline(): boolean {
  return typeof navigator !== 'undefined' && !navigator.onLine;
}

async function safeGetDoc(
  ref: DocumentReference<DocumentData>
): Promise<DocumentSnapshot<DocumentData> | null> {
  if (isClientOffline()) {
    try {
      return await getDocFromCache(ref);
    } catch {
      return null;
    }
  }
  try {
    return await getDoc(ref);
  } catch {
    try {
      return await getDocFromCache(ref);
    } catch {
      return null;
    }
  }
}

export interface RemoteUserRecord {
  uid: string;
  displayName: string;
  username?: string;
  employeeId?: string;
  employeeNumber?: string;
  roleCode: RoleCode;
  assignedDepartmentId?: string;
  assignedSiteId?: string;
  assignedUnitId?: string;
  approvalStatus?: 'pending_approval' | 'approved' | 'rejected';
  registrationStatus?: 'pending_approval' | 'approved' | 'rejected';
  emailVerified?: boolean;
  isActive: boolean;
  isLocked: boolean;
  mustChangePassword: boolean;
  profileCompleted?: boolean;
  profileCompletedAt?: string;
  authUid?: string;
  email: string;
  phone: string;
  nationalId?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  addressAr?: string;
  createdAt: string;
}

export interface ProvisionAuthResult {
  ok: boolean;
  uid?: string;
  code?: string;
  message?: string;
}

export async function provisionFirebaseEmailAccount(params: {
  email: string;
  password: string;
  displayName: string;
  sendVerification?: boolean;
}): Promise<ProvisionAuthResult> {
  const cleanEmail = params.email.trim().toLowerCase();
  const appName = `provision_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const secondaryApp = initializeApp(firebaseConfig, appName);
  const secondaryAuth = getAuth(secondaryApp);

  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, cleanEmail, params.password);
    try {
      await updateProfile(cred.user, {
        displayName: (params.displayName || cleanEmail.split('@')[0]).slice(0, 120),
      });
    } catch {
      // non-fatal display name update
    }
    if (params.sendVerification) {
      try {
        await sendEmailVerification(cred.user);
      } catch {
        // non-fatal verification email dispatch
      }
    }
    return { ok: true, uid: cred.user.uid };
  } catch (error) {
    const errObj = error as { code?: string; message?: string };
    return {
      ok: false,
      code: errObj?.code || '',
      message: error instanceof Error ? error.message : String(error),
    };
  } finally {
    await signOut(secondaryAuth).catch(() => {});
    await deleteApp(secondaryApp).catch(() => {});
  }
}

export async function fetchOwnUserProfileFromFirestore(
  uid: string
): Promise<RemoteUserRecord | null> {
  const cleanUid = sanitizeFirestoreId(uid);
  try {
    const userSnap = await getDoc(doc(firestoreDb, 'users', cleanUid));
    if (!userSnap.exists()) return null;
    const data = userSnap.data();
    let email = '';
    let phone = '';
    let nationalId = '';
    let emergencyContactName = '';
    let emergencyContactPhone = '';
    let addressAr = '';
    try {
      const privSnap = await getDoc(doc(firestoreDb, 'users', cleanUid, 'private', 'info'));
      if (privSnap.exists()) {
        const priv = privSnap.data();
        email = typeof priv.email === 'string' ? priv.email : '';
        phone = typeof priv.phone === 'string' ? priv.phone : '';
        nationalId = typeof priv.nationalId === 'string' ? priv.nationalId : '';
        emergencyContactName =
          typeof priv.emergencyContactName === 'string' ? priv.emergencyContactName : '';
        emergencyContactPhone =
          typeof priv.emergencyContactPhone === 'string' ? priv.emergencyContactPhone : '';
        addressAr = typeof priv.addressAr === 'string' ? priv.addressAr : '';
      }
    } catch {
      // ignore if private info does not exist yet
    }
    const createdRaw = data.createdAt;
    const createdAt =
      createdRaw && typeof createdRaw.toDate === 'function'
        ? createdRaw.toDate().toISOString()
        : new Date().toISOString();
    const completedRaw = data.profileCompletedAt;
    const profileCompletedAt =
      completedRaw && typeof completedRaw.toDate === 'function'
        ? completedRaw.toDate().toISOString()
        : undefined;

    return {
      uid: String(data.uid || cleanUid),
      displayName: String(data.displayName || ''),
      username: typeof data.username === 'string' ? data.username : undefined,
      employeeId: typeof data.employeeId === 'string' ? data.employeeId : undefined,
      employeeNumber: typeof data.employeeNumber === 'string' ? data.employeeNumber : undefined,
      roleCode: (typeof data.roleCode === 'string' ? data.roleCode : 'employee') as RoleCode,
      assignedDepartmentId:
        typeof data.assignedDepartmentId === 'string' && data.assignedDepartmentId.trim()
          ? data.assignedDepartmentId.trim()
          : undefined,
      assignedSiteId:
        typeof data.assignedSiteId === 'string' && data.assignedSiteId.trim()
          ? data.assignedSiteId.trim()
          : undefined,
      assignedUnitId:
        typeof data.assignedUnitId === 'string' && data.assignedUnitId.trim()
          ? data.assignedUnitId.trim()
          : undefined,
      approvalStatus:
        data.approvalStatus === 'pending_approval' ||
        data.approvalStatus === 'approved' ||
        data.approvalStatus === 'rejected'
          ? data.approvalStatus
          : undefined,
      registrationStatus:
        data.registrationStatus === 'pending_approval' ||
        data.registrationStatus === 'approved' ||
        data.registrationStatus === 'rejected'
          ? data.registrationStatus
          : undefined,
      emailVerified: typeof data.emailVerified === 'boolean' ? data.emailVerified : undefined,
      isActive: typeof data.isActive === 'boolean' ? data.isActive : true,
      isLocked: typeof data.isLocked === 'boolean' ? data.isLocked : false,
      mustChangePassword: typeof data.mustChangePassword === 'boolean' ? data.mustChangePassword : false,
      profileCompleted:
        typeof data.profileCompleted === 'boolean' ? data.profileCompleted : undefined,
      profileCompletedAt,
      authUid: typeof data.authUid === 'string' ? data.authUid : cleanUid,
      email,
      phone,
      nationalId: nationalId || undefined,
      emergencyContactName: emergencyContactName || undefined,
      emergencyContactPhone: emergencyContactPhone || undefined,
      addressAr: addressAr || undefined,
      createdAt,
    };
  } catch {
    return null;
  }
}

export async function commitAutoRegistrationFirestoreTransaction(params: {
  uid: string;
  email: string;
  employeeId: string;
  employeeNumber: string;
  fullName: string;
  departmentId: string;
  siteId: string;
  unitId?: string | null;
  phone?: string;
}): Promise<void> {
  if (isClientOffline()) return;
  const uid = sanitizeFirestoreId(params.uid);
  const userRef = doc(firestoreDb, 'users', uid);
  const privateRef = doc(firestoreDb, 'users', uid, 'private', 'info');
  const cleanEmail = params.email.trim().toLowerCase().slice(0, 160);
  const safeEmpNo = sanitizeFirestoreId(params.employeeNumber).slice(0, 32);
  const safeEmpId = sanitizeFirestoreId(params.employeeId);
  const safeUsername = sanitizeUsernameForFirestore(
    cleanEmail.split('@')[0] || `emp_${safeEmpNo.toLowerCase()}`,
    uid
  );

  await runTransaction(firestoreDb, async (tx) => {
    const existingSnap = await tx.get(userRef);
    if (existingSnap.exists()) {
      const existingData = existingSnap.data();
      if (existingData?.employeeId && existingData.employeeId !== safeEmpId) {
        throw new Error('Firebase account already bound to a different employee record.');
      }
      return;
    }

    tx.set(userRef, {
      uid,
      displayName: (params.fullName || safeUsername).trim().slice(0, 120),
      username: safeUsername,
      employeeId: safeEmpId,
      employeeNumber: safeEmpNo,
      roleCode: 'employee',
      assignedDepartmentId: (params.departmentId || '').slice(0, 64),
      assignedSiteId: (params.siteId || '').slice(0, 64),
      assignedUnitId: (params.unitId || '').slice(0, 64),
      approvalStatus: 'pending_approval',
      registrationStatus: 'pending_approval',
      emailVerified: true,
      isActive: false,
      isLocked: false,
      mustChangePassword: false,
      profileCompleted: false,
      authUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    tx.set(privateRef, {
      uid,
      email: cleanEmail,
      phone: (params.phone || '').slice(0, 32),
      updatedAt: serverTimestamp(),
    });
  });
}

export async function ensureFirebaseUserDocuments(
  user: User,
  defaultEmployeeNumber?: string,
  fallbackEmail?: string,
  extra?: {
    username?: string;
    employeeId?: string;
    displayName?: string;
    assignedDepartmentId?: string;
    assignedSiteId?: string;
    assignedUnitId?: string;
    approvalStatus?: 'pending_approval' | 'approved' | 'rejected';
    isActive?: boolean;
  }
): Promise<{ isAdmin: boolean; roleCode: string; remoteProfile: RemoteUserRecord | null }> {
  const uid = sanitizeFirestoreId(user.uid);
  const isBootstrappedAdmin =
    user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL && user.emailVerified;

  const userDocRef = doc(firestoreDb, 'users', uid);
  const privateDocRef = doc(firestoreDb, 'users', uid, 'private', 'info');

  let roleCode = isBootstrappedAdmin ? 'super_admin' : 'employee';

  try {
    const existingSnap = await safeGetDoc(userDocRef);
    if (!existingSnap || !existingSnap.exists()) {
      if (!isClientOffline()) {
        const isPending = !isBootstrappedAdmin && extra?.approvalStatus === 'pending_approval';
        const payload: Record<string, unknown> = {
          uid,
          displayName: (
            extra?.displayName ||
            user.displayName ||
            user.email ||
            user.phoneNumber ||
            'Trooper'
          ).slice(0, 120),
          employeeNumber: sanitizeFirestoreId(defaultEmployeeNumber || 'EF3-1001').slice(0, 32),
          roleCode,
          approvalStatus: isBootstrappedAdmin ? 'approved' : extra?.approvalStatus || 'approved',
          isActive: typeof extra?.isActive === 'boolean' ? extra.isActive : !isPending,
          isLocked: false,
          profileCompleted: isBootstrappedAdmin,
          authUid: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (extra?.username) {
          payload.username = sanitizeUsernameForFirestore(extra.username);
        }
        if (extra?.employeeId) {
          payload.employeeId = sanitizeFirestoreId(extra.employeeId);
        }
        if (extra?.assignedDepartmentId) {
          payload.assignedDepartmentId = extra.assignedDepartmentId.slice(0, 64);
        }
        if (extra?.assignedSiteId) {
          payload.assignedSiteId = extra.assignedSiteId.slice(0, 64);
        }
        if (extra?.assignedUnitId) {
          payload.assignedUnitId = extra.assignedUnitId.slice(0, 64);
        }
        await setDoc(userDocRef, payload);
      }
    } else {
      const data = existingSnap.data();
      if (typeof data?.roleCode === 'string') {
        roleCode = data.roleCode;
      }
    }
  } catch (error) {
    if (!isClientOffline()) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
    }
  }

  const resolvedEmail = (
    user.email ||
    fallbackEmail ||
    `${sanitizeFirestoreId(user.phoneNumber || uid)}@phone.ef3.gov.sa`
  ).slice(0, 160);

  if (!isClientOffline()) {
    try {
      await setDoc(
        privateDocRef,
        {
          uid,
          email: resolvedEmail,
          phone: (user.phoneNumber || '').slice(0, 32),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}/private/info`);
    }
  }

  let isAdmin = isBootstrappedAdmin;
  if (isBootstrappedAdmin) {
    const adminRef = doc(firestoreDb, 'admins', uid);
    try {
      const admSnap = await safeGetDoc(adminRef);
      if ((!admSnap || !admSnap.exists()) && !isClientOffline()) {
        await setDoc(adminRef, {
          uid,
          email: (user.email || BOOTSTRAPPED_ADMIN_EMAIL).slice(0, 160),
          createdAt: serverTimestamp(),
        });
      }
    } catch (error) {
      if (!isClientOffline()) {
        handleFirestoreError(error, OperationType.WRITE, `admins/${uid}`);
      }
    }
  } else {
    try {
      const admSnap = await safeGetDoc(doc(firestoreDb, 'admins', uid));
      isAdmin = Boolean(admSnap && admSnap.exists());
    } catch {
      isAdmin = false;
    }
  }

  let remoteProfile: RemoteUserRecord | null = null;
  try {
    remoteProfile = await fetchOwnUserProfileFromFirestore(uid);
  } catch {
    remoteProfile = null;
  }
  return { isAdmin, roleCode, remoteProfile };
}

export async function syncUserAccountToFirestore(
  account: UserAccount,
  employee?: Employee | null,
  options?: { syncAdminMarker?: boolean }
): Promise<void> {
  const docId = sanitizeFirestoreId(account.firebaseUid || account.id);
  const userRef = doc(firestoreDb, 'users', docId);
  const privRef = doc(firestoreDb, 'users', docId, 'private', 'info');

  const displayName = (
    employee?.fullNameAr ||
    employee?.fullNameEn ||
    account.username ||
    'Personnel'
  )
    .trim()
    .slice(0, 120);

  const empNoRaw = employee?.employeeNumber ? sanitizeFirestoreId(employee.employeeNumber).slice(0, 32) : '';
  const safeEmpNo = empNoRaw.length >= 2 ? empNoRaw : undefined;
  const safeRoleCode = sanitizeRoleCodeForFirestore(account.roleCode);
  const safeUsername = sanitizeUsernameForFirestore(account.username, docId);
  const safeEmpId = account.employeeId ? sanitizeFirestoreId(account.employeeId) : undefined;
  const safeAuthUid = account.firebaseUid ? sanitizeFirestoreId(account.firebaseUid) : undefined;

  const publicFields: Record<string, unknown> = {
    displayName,
    username: safeUsername,
    roleCode: safeRoleCode,
    assignedDepartmentId: account.assignedDepartmentId
      ? account.assignedDepartmentId.slice(0, 64)
      : '',
    assignedSiteId: account.assignedSiteId ? account.assignedSiteId.slice(0, 64) : '',
    assignedUnitId: account.assignedUnitId ? account.assignedUnitId.slice(0, 64) : '',
    approvalStatus: account.approvalStatus || 'approved',
    registrationStatus: account.registrationStatus || account.approvalStatus || 'approved',
    emailVerified: Boolean(account.emailVerified),
    isActive: Boolean(account.isActive),
    isLocked: Boolean(account.isLocked),
    mustChangePassword: Boolean(account.mustChangePassword),
    ...(typeof account.profileCompleted === 'boolean'
      ? { profileCompleted: account.profileCompleted }
      : {}),
    updatedAt: serverTimestamp(),
  };
  if (safeEmpId) publicFields.employeeId = safeEmpId;
  if (safeEmpNo) publicFields.employeeNumber = safeEmpNo;
  if (safeAuthUid) publicFields.authUid = safeAuthUid;

  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      await updateDoc(userRef, publicFields);
    } else {
      await setDoc(userRef, {
        uid: docId,
        ...publicFields,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${docId}`);
  }

  const safeEmail = (
    account.email ||
    employee?.email ||
    `${docId}@ef3.gov.sa`
  )
    .trim()
    .toLowerCase()
    .slice(0, 160);
  const safePhone = (account.phone || employee?.phone || '').trim().slice(0, 32);
  const privateFields: Record<string, unknown> = {
    email: safeEmail,
    phone: safePhone,
    updatedAt: serverTimestamp(),
  };
  if (account.emergencyContactName || employee?.emergencyContactName) {
    privateFields.emergencyContactName = (
      account.emergencyContactName ||
      employee?.emergencyContactName ||
      ''
    )
      .trim()
      .slice(0, 120);
  }
  if (account.emergencyContactPhone || employee?.emergencyContactPhone) {
    privateFields.emergencyContactPhone = (
      account.emergencyContactPhone ||
      employee?.emergencyContactPhone ||
      ''
    )
      .trim()
      .slice(0, 32);
  }
  if (account.addressAr || employee?.addressAr) {
    privateFields.addressAr = (account.addressAr || employee?.addressAr || '').trim().slice(0, 240);
  }
  if (employee?.nationalId) {
    privateFields.nationalId = employee.nationalId.trim().slice(0, 32);
  }

  try {
    const privSnap = await getDoc(privRef);
    if (privSnap.exists()) {
      await updateDoc(privRef, privateFields);
    } else {
      await setDoc(privRef, {
        uid: docId,
        ...privateFields,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${docId}/private/info`);
  }

  if (options?.syncAdminMarker && safeAuthUid) {
    const adminRef = doc(firestoreDb, 'admins', safeAuthUid);
    const shouldBeAdmin =
      (safeRoleCode === 'super_admin' || safeRoleCode === 'admin') &&
      Boolean(account.isActive) &&
      !Boolean(account.isLocked);
    try {
      const admSnap = await getDoc(adminRef);
      if (shouldBeAdmin && !admSnap.exists()) {
        await setDoc(adminRef, {
          uid: safeAuthUid,
          email: safeEmail,
          createdAt: serverTimestamp(),
        });
      } else if (!shouldBeAdmin && admSnap.exists() && safeEmail !== BOOTSTRAPPED_ADMIN_EMAIL) {
        await deleteDoc(adminRef);
      }
    } catch {
      // non-fatal admin marker sync
    }
  }
}

export async function completeOwnOnboardingInFirestore(params: {
  uid: string;
  displayName: string;
  username: string;
  email: string;
  phone: string;
  nationalId?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  addressAr?: string;
}): Promise<void> {
  if (isClientOffline()) return;
  const docId = sanitizeFirestoreId(params.uid);
  const userRef = doc(firestoreDb, 'users', docId);
  const privRef = doc(firestoreDb, 'users', docId, 'private', 'info');

  const safeDisplayName = params.displayName.trim().slice(0, 120) || 'Personnel';
  const safeUsername = sanitizeUsernameForFirestore(params.username, docId);
  const safeEmail = params.email.trim().toLowerCase().slice(0, 160);
  const safePhone = params.phone.trim().slice(0, 32);

  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      await updateDoc(userRef, {
        displayName: safeDisplayName,
        username: safeUsername,
        mustChangePassword: false,
        profileCompleted: true,
        profileCompletedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${docId}`);
  }

  try {
    const privSnap = await getDoc(privRef);
    const privUpdates: Record<string, unknown> = {
      email: safeEmail,
      phone: safePhone,
      updatedAt: serverTimestamp(),
    };
    if (params.nationalId?.trim()) {
      privUpdates.nationalId = params.nationalId.trim().slice(0, 32);
    }
    if (params.emergencyContactName?.trim()) {
      privUpdates.emergencyContactName = params.emergencyContactName.trim().slice(0, 120);
    }
    if (params.emergencyContactPhone?.trim()) {
      privUpdates.emergencyContactPhone = params.emergencyContactPhone.trim().slice(0, 32);
    }
    if (params.addressAr?.trim()) {
      privUpdates.addressAr = params.addressAr.trim().slice(0, 240);
    }

    if (privSnap.exists()) {
      await updateDoc(privRef, privUpdates);
    } else {
      await setDoc(privRef, {
        uid: docId,
        ...privUpdates,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${docId}/private/info`);
  }
}

export async function seedUsersIfAdmin(
  users: UserAccount[],
  employees: Employee[]
): Promise<void> {
  for (const user of users) {
    const docId = sanitizeFirestoreId(user.firebaseUid || user.id);
    const ref = doc(firestoreDb, 'users', docId);
    try {
      const snap = await getDoc(ref);
      if (!snap.exists() || user.pendingCloudSync) {
        const emp = employees.find((e) => e.id === user.employeeId) || null;
        await syncUserAccountToFirestore(user, emp, { syncAdminMarker: Boolean(user.firebaseUid) });
      }
    } catch {
      // continue syncing remaining accounts
    }
  }
}

export async function seedWorkLocationsIfAdmin(
  locations: WorkLocation[],
  ownerUid: string
): Promise<void> {
  const uid = sanitizeFirestoreId(ownerUid);
  for (const loc of locations) {
    const locationId = sanitizeFirestoreId(loc.id);
    const payload: Record<string, unknown> = {
      locationId,
      branchId: (loc.branchId || 'br_hq').slice(0, 64),
      nameAr: loc.nameAr.slice(0, 140),
      nameEn: loc.nameEn.slice(0, 140),
      latitude: loc.latitude,
      longitude: loc.longitude,
      radiusMeters: Math.max(10, Math.min(10000, loc.radiusMeters)),
      isActive: Boolean(loc.isActive),
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (loc.departmentId) payload.departmentId = loc.departmentId.slice(0, 64);
    if (loc.code) payload.code = loc.code.slice(0, 24);

    const ref = doc(firestoreDb, 'work_locations', locationId);
    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, payload);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `work_locations/${locationId}`);
    }

    try {
      const siteRef = doc(firestoreDb, 'sites', locationId);
      const siteSnap = await getDoc(siteRef);
      if (!siteSnap.exists()) {
        await setDoc(siteRef, payload);
      }
    } catch {
      // non-fatal mirror into /sites
    }
  }
}

export async function seedSitesIfAdmin(
  locations: WorkLocation[],
  ownerUid: string
): Promise<void> {
  const uid = sanitizeFirestoreId(ownerUid);
  for (const loc of locations) {
    const siteId = sanitizeFirestoreId(loc.id);
    const siteRef = doc(firestoreDb, 'sites', siteId);
    try {
      const snap = await getDoc(siteRef);
      if (!snap.exists()) {
        const payload: Record<string, unknown> = {
          locationId: siteId,
          branchId: (loc.branchId || 'br_hq').slice(0, 64),
          nameAr: loc.nameAr.slice(0, 140),
          nameEn: loc.nameEn.slice(0, 140),
          latitude: loc.latitude,
          longitude: loc.longitude,
          radiusMeters: Math.max(10, Math.min(10000, loc.radiusMeters)),
          isActive: Boolean(loc.isActive),
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (loc.departmentId) payload.departmentId = loc.departmentId.slice(0, 64);
        if (loc.code) payload.code = loc.code.slice(0, 24);
        await setDoc(siteRef, payload);
      }
    } catch {
      // non-fatal if non-admin
    }
  }
}

export async function syncWorkLocationToFirestore(
  loc: WorkLocation,
  ownerUid: string,
  isUpdate = false
): Promise<void> {
  const locationId = sanitizeFirestoreId(loc.id);
  const uid = sanitizeFirestoreId(ownerUid);
  const ref = doc(firestoreDb, 'work_locations', locationId);
  const siteRef = doc(firestoreDb, 'sites', locationId);
  const baseFields: Record<string, unknown> = {
    branchId: (loc.branchId || 'br_hq').slice(0, 64),
    departmentId: loc.departmentId ? loc.departmentId.slice(0, 64) : '',
    code: loc.code ? loc.code.slice(0, 24) : '',
    nameAr: loc.nameAr.slice(0, 140),
    nameEn: loc.nameEn.slice(0, 140),
    latitude: loc.latitude,
    longitude: loc.longitude,
    radiusMeters: Math.max(10, Math.min(10000, loc.radiusMeters)),
    isActive: Boolean(loc.isActive),
    isDeleted: Boolean(loc.isDeleted),
    ...(loc.deletedAt ? { deletedAt: loc.deletedAt.slice(0, 40) } : {}),
    ...(loc.deletedByUid ? { deletedByUid: loc.deletedByUid.slice(0, 128) } : {}),
    ...(loc.deletedByName ? { deletedByName: loc.deletedByName.slice(0, 140) } : {}),
    updatedAt: serverTimestamp(),
  };

  try {
    if (isUpdate) {
      const snap = await safeGetDoc(ref);
      if (snap && snap.exists()) {
        await updateDoc(ref, baseFields);
      } else {
        await setDoc(ref, {
          locationId,
          ...baseFields,
          createdBy: uid,
          createdAt: serverTimestamp(),
        });
      }
    } else {
      await setDoc(ref, {
        locationId,
        ...baseFields,
        createdBy: uid,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      isUpdate ? OperationType.UPDATE : OperationType.CREATE,
      `work_locations/${locationId}`
    );
  }

  try {
    const siteSnap = await safeGetDoc(siteRef);
    if (isUpdate && siteSnap && siteSnap.exists()) {
      await updateDoc(siteRef, baseFields);
    } else {
      await setDoc(siteRef, {
        locationId,
        ...baseFields,
        createdBy: uid,
        createdAt: serverTimestamp(),
      });
    }
  } catch {
    // non-fatal mirror write to /sites
  }
}

export async function softDeleteWorkLocationInFirestore(
  locationId: string,
  actorUid: string,
  actorName: string,
  deletedAtIso: string
): Promise<void> {
  const cleanId = sanitizeFirestoreId(locationId);
  const patch = {
    isDeleted: true,
    isActive: false,
    deletedAt: deletedAtIso.slice(0, 40),
    deletedByUid: sanitizeFirestoreId(actorUid).slice(0, 128),
    deletedByName: (actorName || 'Admin').slice(0, 140),
    updatedAt: serverTimestamp(),
  };
  try {
    await updateDoc(doc(firestoreDb, 'work_locations', cleanId), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `work_locations/${cleanId}`);
  }
  try {
    await updateDoc(doc(firestoreDb, 'sites', cleanId), patch);
  } catch {
    // non-fatal mirror write
  }
}

export async function restoreWorkLocationInFirestore(locationId: string): Promise<void> {
  const cleanId = sanitizeFirestoreId(locationId);
  const patch = {
    isDeleted: false,
    isActive: true,
    deletedAt: deleteField(),
    deletedByUid: deleteField(),
    deletedByName: deleteField(),
    updatedAt: serverTimestamp(),
  };
  try {
    await updateDoc(doc(firestoreDb, 'work_locations', cleanId), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `work_locations/${cleanId}`);
  }
  try {
    await updateDoc(doc(firestoreDb, 'sites', cleanId), patch);
  } catch {
    // non-fatal mirror write
  }
}

export async function deleteWorkLocationFromFirestore(locationId: string): Promise<void> {
  const cleanId = sanitizeFirestoreId(locationId);
  try {
    await deleteDoc(doc(firestoreDb, 'work_locations', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `work_locations/${cleanId}`);
  }
  try {
    await deleteDoc(doc(firestoreDb, 'sites', cleanId));
  } catch {
    // non-fatal mirror delete
  }
}

export async function syncAttendanceLogToFirestore(
  rec: AttendanceRecord,
  emp: Employee,
  ownerUid: string
): Promise<void> {
  const recordId = sanitizeFirestoreId(rec.id);
  const uid = sanitizeFirestoreId(ownerUid);
  const locId = sanitizeFirestoreId(rec.workLocationId);
  const ref = doc(firestoreDb, 'attendance_logs', recordId);

  const payload: Record<string, unknown> = {
    recordId,
    ownerUid: uid,
    employeeId: rec.employeeId.slice(0, 64),
    employeeNumber: (emp.employeeNumber || 'EF3-0000').slice(0, 32),
    employeeName: (emp.fullNameAr || emp.fullNameEn || 'موظف').slice(0, 160),
    workLocationId: locId,
    attendanceDate: (rec.attendanceDate || new Date().toISOString().slice(0, 10)).slice(0, 10),
    punchType: rec.punchType,
    punchedAt: (rec.punchedAt || new Date().toISOString()).slice(0, 40),
    latitude: rec.latitude,
    longitude: rec.longitude,
    gpsAccuracyMeters: Math.max(0, Math.min(5000, rec.gpsAccuracyMeters)),
    distanceMeters: Math.max(0, Math.min(1000000, rec.distanceMeters)),
    status: rec.status,
    isBatch: Boolean(rec.isBatch),
    isOnTime: Boolean(rec.isOnTime),
    createdAt: serverTimestamp(),
  };

  if (rec.supervisorId) {
    payload.supervisorId = rec.supervisorId.slice(0, 64);
  }
  if (rec.photoId) {
    payload.photoId = rec.photoId.slice(0, 128);
  }
  if (rec.rejectionReasonAr) {
    payload.rejectionReasonAr = rec.rejectionReasonAr.slice(0, 300);
  }
  if (rec.rejectionReasonEn) {
    payload.rejectionReasonEn = rec.rejectionReasonEn.slice(0, 300);
  }
  if (rec.faceMatchStatus) {
    payload.faceMatchStatus = rec.faceMatchStatus;
  }
  if (typeof rec.faceMatchScore === 'number' && Number.isFinite(rec.faceMatchScore)) {
    payload.faceMatchScore = Math.max(0, Math.min(100, Math.round(rec.faceMatchScore * 10) / 10));
  }

  try {
    const snap = await safeGetDoc(ref);
    if (snap && snap.exists()) {
      await updateDoc(ref, { status: rec.status });
      return;
    }
    await setDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `attendance_logs/${recordId}`);
  }
}

export async function syncAttendanceStatusToFirestore(
  recordId: string,
  status: AttendanceStatus
): Promise<void> {
  const cleanId = sanitizeFirestoreId(recordId);
  const ref = doc(firestoreDb, 'attendance_logs', cleanId);
  try {
    const snap = await safeGetDoc(ref);
    if (!snap || !snap.exists()) return;
    await updateDoc(ref, { status });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `attendance_logs/${cleanId}`);
  }
}

export async function syncLeaveRequestToFirestore(
  req: LeaveRequest,
  emp: Employee,
  ownerUid: string
): Promise<void> {
  const leaveId = sanitizeFirestoreId(req.id);
  const uid = sanitizeFirestoreId(ownerUid);
  const ref = doc(firestoreDb, 'leave_requests', leaveId);
  const updatableFields: Record<string, unknown> = {
    employeeId: req.employeeId.slice(0, 64),
    employeeNumber: (emp.employeeNumber || 'EF3-0000').slice(0, 32),
    employeeName: (emp.fullNameAr || emp.fullNameEn || 'موظف').slice(0, 160),
    leaveTypeId: req.leaveTypeId.slice(0, 64),
    startDate: req.startDate.slice(0, 10),
    endDate: req.endDate.slice(0, 10),
    totalDays: Math.max(1, Math.min(365, req.totalDays)),
    reason: (req.reason || '—').slice(0, 500),
    status: req.status || 'pending',
    updatedAt: serverTimestamp(),
  };
  if (req.reviewedBy) updatableFields.reviewedBy = req.reviewedBy.slice(0, 64);
  if (req.reviewedAt) updatableFields.reviewedAt = req.reviewedAt.slice(0, 40);

  try {
    const snap = await safeGetDoc(ref);
    if (snap && snap.exists()) {
      await updateDoc(ref, updatableFields);
    } else {
      await setDoc(ref, {
        leaveId,
        ownerUid: uid,
        ...updatableFields,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `leave_requests/${leaveId}`);
  }
}

export async function syncLeaveDecisionToFirestore(
  leaveId: string,
  status: RequestStatus,
  reviewedBy?: string,
  reviewedAt?: string
): Promise<void> {
  const cleanId = sanitizeFirestoreId(leaveId);
  const ref = doc(firestoreDb, 'leave_requests', cleanId);
  try {
    const snap = await safeGetDoc(ref);
    if (!snap || !snap.exists()) return;
    const payload: Record<string, unknown> = {
      status,
      updatedAt: serverTimestamp(),
    };
    if (reviewedBy) payload.reviewedBy = reviewedBy.slice(0, 64);
    if (reviewedAt) payload.reviewedAt = reviewedAt.slice(0, 40);
    await updateDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `leave_requests/${cleanId}`);
  }
}

export async function saveFcmTokenToFirestore(params: {
  tokenId: string;
  ownerUid: string;
  employeeId: string;
  employeeNumber: string;
  token: string;
  platform: 'web' | 'android' | 'pwa';
}): Promise<void> {
  const cleanTokenId = sanitizeFirestoreId(params.tokenId);
  const cleanOwnerUid = sanitizeFirestoreId(params.ownerUid);
  const cleanEmpNo = sanitizeFirestoreId(params.employeeNumber).slice(0, 32);
  const ref = doc(firestoreDb, 'fcm_tokens', cleanTokenId);

  try {
    const existing = await safeGetDoc(ref);
    const payload = {
      tokenId: cleanTokenId,
      ownerUid: cleanOwnerUid,
      employeeId: (params.employeeId || 'emp_1').slice(0, 64),
      employeeNumber: cleanEmpNo.length >= 2 ? cleanEmpNo : 'EF3-0000',
      token: params.token.slice(0, 4096),
      platform: params.platform,
      isActive: true,
      updatedAt: serverTimestamp(),
    };

    if (existing && existing.exists()) {
      const { tokenId: _id, ownerUid: _uid, ...updatable } = payload;
      await updateDoc(ref, updatable);
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `fcm_tokens/${cleanTokenId}`);
  }
}

export async function deactivateFcmTokenInFirestore(tokenId: string): Promise<void> {
  const cleanTokenId = sanitizeFirestoreId(tokenId);
  const ref = doc(firestoreDb, 'fcm_tokens', cleanTokenId);
  try {
    const existing = await safeGetDoc(ref);
    if (!existing || !existing.exists()) return;
    await updateDoc(ref, {
      isActive: false,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `fcm_tokens/${cleanTokenId}`);
  }
}

export async function dispatchPushNotificationToFirestore(params: {
  notifId: string;
  senderUid: string;
  targetOwnerUid: string;
  targetEmployeeId: string;
  targetEmployeeNumber: string;
  category: 'leave_decision' | 'attendance_status' | 'system';
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
  entityId?: string;
  statusBadge?: string;
  fcmDelivered?: boolean;
}): Promise<void> {
  const cleanNotifId = sanitizeFirestoreId(params.notifId);
  const cleanSenderUid = sanitizeFirestoreId(params.senderUid);
  const cleanTargetUid = sanitizeFirestoreId(params.targetOwnerUid);
  const cleanEmpNo = sanitizeFirestoreId(params.targetEmployeeNumber).slice(0, 32);

  try {
    await setDoc(doc(firestoreDb, 'push_notifications', cleanNotifId), {
      notifId: cleanNotifId,
      senderUid: cleanSenderUid,
      targetOwnerUid: cleanTargetUid,
      targetEmployeeId: (params.targetEmployeeId || 'emp_1').slice(0, 64),
      targetEmployeeNumber: cleanEmpNo.length >= 2 ? cleanEmpNo : 'EF3-0000',
      category: params.category,
      titleAr: (params.titleAr || 'إشعار').slice(0, 160),
      titleEn: (params.titleEn || 'Notification').slice(0, 160),
      bodyAr: (params.bodyAr || '—').slice(0, 500),
      bodyEn: (params.bodyEn || '—').slice(0, 500),
      entityId: (params.entityId || '').slice(0, 128),
      statusBadge: (params.statusBadge || '').slice(0, 40),
      isRead: false,
      fcmDelivered: Boolean(params.fcmDelivered),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `push_notifications/${cleanNotifId}`);
  }
}

export async function markPushNotificationState(
  notifId: string,
  updates: { isRead?: boolean; fcmDelivered?: boolean }
): Promise<void> {
  const cleanNotifId = sanitizeFirestoreId(notifId);
  const ref = doc(firestoreDb, 'push_notifications', cleanNotifId);
  try {
    const snap = await safeGetDoc(ref);
    if (!snap || !snap.exists()) return;
    await updateDoc(ref, updates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `push_notifications/${cleanNotifId}`);
  }
}

function sanitizeEmployeeWriteFields(emp: Employee) {
  const empId = sanitizeFirestoreId(emp.id);
  const cleanEmpNo = sanitizeFirestoreId(emp.employeeNumber).slice(0, 32);
  const clamp = (n: number, min: number, max: number) =>
    Math.max(min, Math.min(max, Number.isFinite(n) ? n : min));

  const rawPhotoUrl = (emp.photoUrl || '').trim();
  const safePhotoUrl = rawPhotoUrl.startsWith('https://') ? rawPhotoUrl.slice(0, 1024) : '';
  const safePhotoStoragePath = safePhotoUrl ? (emp.photoStoragePath || '').trim().slice(0, 300) : '';

  const rawNatId = (emp.nationalId || '1000000000').trim();
  const safeNatId = rawNatId.length >= 5 ? rawNatId.slice(0, 32) : rawNatId.padEnd(5, '0');
  const rawPhone = (emp.phone || '+966500000000').trim();
  const safePhone = rawPhone.length >= 5 ? rawPhone.slice(0, 32) : rawPhone.padEnd(5, '0');
  const rawEmail = (emp.email || 'staff@ef3.gov.sa').trim();
  const safeEmail = rawEmail.length >= 3 ? rawEmail.slice(0, 160) : `${empId}@ef3.gov.sa`;
  const rawJoin = (emp.joinDate || new Date().toISOString().slice(0, 10)).trim();
  const safeJoin = rawJoin.length === 10 ? rawJoin : new Date().toISOString().slice(0, 10);

  return {
    empId,
    employeeNumber: cleanEmpNo.length >= 2 ? cleanEmpNo : 'EF3-0000',
    nationalId: safeNatId,
    fullNameAr: (emp.fullNameAr || emp.fullNameEn || 'موظف').trim().slice(0, 160),
    fullNameEn: (emp.fullNameEn || emp.fullNameAr || 'Employee').trim().slice(0, 160),
    rankAr: (emp.rankAr || 'جندي').trim().slice(0, 80),
    rankEn: (emp.rankEn || 'Private').trim().slice(0, 80),
    phone: safePhone,
    email: safeEmail,
    branchId: (emp.branchId || 'br_hq').trim().slice(0, 64),
    departmentId: (emp.departmentId || 'dept_ops').trim().slice(0, 64),
    ...(emp.unitId ? { unitId: emp.unitId.trim().slice(0, 64) } : {}),
    jobTitleId: (emp.jobTitleId || 'jt_field').trim().slice(0, 64),
    workLocationId: (emp.workLocationId || 'loc_hq').trim().slice(0, 64),
    shiftId: (emp.shiftId || 'sh_morning').trim().slice(0, 64),
    baseSalary: clamp(emp.baseSalary, 0, 500000),
    housingAllowance: clamp(emp.housingAllowance, 0, 250000),
    transportAllowance: clamp(emp.transportAllowance, 0, 100000),
    fieldAllowance: clamp(emp.fieldAllowance, 0, 100000),
    status: emp.status,
    joinDate: safeJoin,
    photoUrl: safePhotoUrl,
    photoStoragePath: safePhotoStoragePath,
    ...(emp.administrativeNotes ? { administrativeNotes: emp.administrativeNotes.trim().slice(0, 500) } : {}),
    isDeleted: Boolean(emp.isDeleted),
    ...(emp.deletedAt ? { deletedAt: emp.deletedAt.slice(0, 40) } : {}),
    ...(emp.deletedByUid ? { deletedByUid: emp.deletedByUid.slice(0, 128) } : {}),
    ...(emp.deletedByName ? { deletedByName: emp.deletedByName.slice(0, 140) } : {}),
  };
}

export async function seedEmployeesIfAdmin(
  employees: Employee[],
  ownerUid: string
): Promise<void> {
  const uid = sanitizeFirestoreId(ownerUid);
  for (const emp of employees) {
    const empId = sanitizeFirestoreId(emp.id);
    const ref = doc(firestoreDb, 'employees', empId);
    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          ...sanitizeEmployeeWriteFields(emp),
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `employees/${empId}`);
    }
  }
}

export async function syncEmployeeToFirestore(
  emp: Employee,
  ownerUid: string,
  isUpdate = false
): Promise<void> {
  const empId = sanitizeFirestoreId(emp.id);
  const uid = sanitizeFirestoreId(ownerUid);
  const ref = doc(firestoreDb, 'employees', empId);
  const fields = sanitizeEmployeeWriteFields(emp);

  try {
    if (isUpdate) {
      const snap = await safeGetDoc(ref);
      if (snap && snap.exists()) {
        const { empId: _omit, ...updatable } = fields;
        await updateDoc(ref, {
          ...updatable,
          updatedAt: serverTimestamp(),
        });
        return;
      }
    }

    await setDoc(ref, {
      ...fields,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(
      error,
      isUpdate ? OperationType.UPDATE : OperationType.CREATE,
      `employees/${empId}`
    );
  }
}

export async function softDeleteEmployeeInFirestore(
  employeeId: string,
  actorUid: string,
  actorName: string,
  deletedAtIso: string
): Promise<void> {
  const empId = sanitizeFirestoreId(employeeId);
  try {
    await updateDoc(doc(firestoreDb, 'employees', empId), {
      isDeleted: true,
      deletedAt: deletedAtIso.slice(0, 40),
      deletedByUid: sanitizeFirestoreId(actorUid).slice(0, 128),
      deletedByName: (actorName || 'Admin').slice(0, 140),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `employees/${empId}`);
  }
}

export async function restoreEmployeeInFirestore(employeeId: string): Promise<void> {
  const empId = sanitizeFirestoreId(employeeId);
  try {
    await updateDoc(doc(firestoreDb, 'employees', empId), {
      isDeleted: false,
      deletedAt: deleteField(),
      deletedByUid: deleteField(),
      deletedByName: deleteField(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `employees/${empId}`);
  }
}

export async function deleteEmployeeFromFirestore(employeeId: string): Promise<void> {
  const empId = sanitizeFirestoreId(employeeId);
  try {
    await deleteDoc(doc(firestoreDb, 'employees', empId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `employees/${empId}`);
  }
}

export function subscribeToFirebaseCollections(params: {
  uid: string;
  employeeId?: string;
  roleCode?: RoleCode;
  assignedDepartmentId?: string;
  assignedSiteId?: string;
  assignedUnitId?: string;
  isAdmin: boolean;
  canAccessEmployees?: boolean;
  canViewPayroll?: boolean;
  isCampAuthorityRole?: boolean;
  isReviewerRole?: boolean;
  onWorkLocations: (locs: WorkLocation[], removedIds?: string[]) => void;
  onBranches?: (branches: Branch[], removedIds?: string[]) => void;
  onDepartments?: (departments: Department[], removedIds?: string[]) => void;
  onAdminUnits?: (units: AdministrativeUnit[], removedIds?: string[]) => void;
  onAttendanceCount: (count: number) => void;
  onAttendanceLogs?: (logs: AttendanceRecord[], removedIds?: string[]) => void;
  onLeavesCount: (count: number) => void;
  onLeaveRequests?: (reqs: LeaveRequest[], removedIds?: string[]) => void;
  onEmployees?: (emps: Employee[], removedIds?: string[], isFullDirectory?: boolean) => void;
  onEmployeesCount?: (count: number) => void;
  onUsers?: (users: RemoteUserRecord[], removedIds?: string[]) => void;
  onUsersCount?: (count: number) => void;
  onFcmTokens?: (tokens: FcmDeviceTokenRecord[]) => void;
  onPushNotifications?: (notifs: PushNotificationRecord[]) => void;
  onRollCallSessions?: (sessions: RollCallSession[], removedIds?: string[]) => void;
  onRollCallRecords?: (records: RollCallRecord[], removedIds?: string[]) => void;
  onRoles?: (roles: Role[], removedIds?: string[]) => void;
  onUserPermissionOverrides?: (overrides: UserPermissionOverride[], removedIds?: string[]) => void;
  onJobTitles?: (titles: JobTitle[], removedIds?: string[]) => void;
  onShifts?: (shifts: Shift[], removedIds?: string[]) => void;
  onAbsenceReasons?: (reasons: AbsenceReason[], removedIds?: string[]) => void;
  onHolidays?: (holidays: Holiday[], removedIds?: string[]) => void;
  onLeaveBalances?: (balances: LeaveBalance[], removedIds?: string[]) => void;
  onOvertimeRequests?: (reqs: OvertimeRequest[], removedIds?: string[]) => void;
  onAdvances?: (advs: EmployeeAdvance[], removedIds?: string[]) => void;
  onPayrollRuns?: (runs: PayrollRun[], removedIds?: string[]) => void;
  onApprovals?: (approvals: ApprovalRequest[], removedIds?: string[]) => void;
  onAttendanceDevices?: (devices: AttendanceDevice[], removedIds?: string[]) => void;
  onNotifications?: (notifs: NotificationItem[], removedIds?: string[]) => void;
  onAuditLogs?: (logs: AuditLogEntry[]) => void;
  onSystemSettings?: (settings: Partial<SystemSettings>) => void;
  onCacheMetadata?: (meta: { fromCache: boolean; hasPendingWrites: boolean }) => void;
  onSnapshotsInSyncCallback?: (syncedAtIso: string) => void;
}): Unsubscribe {
  const {
    uid,
    employeeId,
    roleCode = 'employee',
    assignedDepartmentId,
    assignedSiteId,
    assignedUnitId,
    isAdmin,
    canAccessEmployees = false,
    canViewPayroll = false,
    isCampAuthorityRole = false,
    isReviewerRole = false,
    onWorkLocations,
    onBranches,
    onDepartments,
    onAdminUnits,
    onAttendanceCount,
    onAttendanceLogs,
    onLeavesCount,
    onLeaveRequests,
    onEmployees,
    onEmployeesCount,
    onUsers,
    onUsersCount,
    onFcmTokens,
    onPushNotifications,
    onRollCallSessions,
    onRollCallRecords,
    onRoles,
    onUserPermissionOverrides,
    onJobTitles,
    onShifts,
    onAbsenceReasons,
    onHolidays,
    onLeaveBalances,
    onOvertimeRequests,
    onAdvances,
    onPayrollRuns,
    onApprovals,
    onAttendanceDevices,
    onNotifications,
    onAuditLogs,
    onSystemSettings,
    onCacheMetadata,
    onSnapshotsInSyncCallback,
  } = params;
  const cleanUid = sanitizeFirestoreId(uid);
  const cleanEmpId = employeeId ? sanitizeFirestoreId(employeeId) : '';
  const canAuthority = isAdmin || isCampAuthorityRole;
  const canReviewer = canAuthority || isReviewerRole;
  const isRegularEmp = roleCode === 'employee' && !isAdmin && !isCampAuthorityRole && !isReviewerRole;
  const isGlobalDirReader =
    isAdmin ||
    isCampAuthorityRole ||
    isReviewerRole ||
    roleCode === 'super_admin' ||
    roleCode === 'system_admin' ||
    roleCode === 'camp_manager' ||
    roleCode === 'admin' ||
    roleCode === 'hr_manager' ||
    roleCode === 'hr_officer' ||
    roleCode === 'payroll_officer' ||
    roleCode === 'report_viewer';
  const unsubs: Unsubscribe[] = [];

  const cacheMetaMap = new Map<string, { fromCache: boolean; hasPendingWrites: boolean }>();
  const reportCacheMeta = (
    key: string,
    metadata?: { fromCache: boolean; hasPendingWrites: boolean }
  ) => {
    if (!metadata || !onCacheMetadata) return;
    cacheMetaMap.set(key, {
      fromCache: metadata.fromCache,
      hasPendingWrites: metadata.hasPendingWrites,
    });
    let anyFromCache = false;
    let anyPending = false;
    for (const val of cacheMetaMap.values()) {
      if (val.fromCache) anyFromCache = true;
      if (val.hasPendingWrites) anyPending = true;
    }
    onCacheMetadata({ fromCache: anyFromCache, hasPendingWrites: anyPending });
  };

  if (onSnapshotsInSyncCallback) {
    unsubs.push(subscribeSnapshotsInSync(onSnapshotsInSyncCallback));
  }

  const createRemovedTracker = () => {
    let initialized = false;
    return (snap: { docChanges: () => Array<{ type: string; doc: { id: string } }> }) => {
      if (!initialized) {
        initialized = true;
        return [] as string[];
      }
      return snap
        .docChanges()
        .filter((c) => c.type === 'removed')
        .map((c) => c.doc.id);
    };
  };

  // 1. work_locations
  const trackLocRemoved = createRemovedTracker();
  const locQuery = canAuthority
    ? collection(firestoreDb, 'work_locations')
    : query(collection(firestoreDb, 'work_locations'), where('isActive', '==', true));
  unsubs.push(
    onSnapshot(
      locQuery,
      { includeMetadataChanges: true },
      (snap) => {
        reportCacheMeta('work_locations', snap.metadata);
        const list: WorkLocation[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: String(data.locationId || d.id),
            branchId:
              typeof data.branchId === 'string' && data.branchId.trim()
                ? data.branchId.trim()
                : 'br_hq',
            departmentId:
              typeof data.departmentId === 'string' && data.departmentId.trim()
                ? data.departmentId.trim()
                : undefined,
            code: typeof data.code === 'string' && data.code.trim() ? data.code.trim() : undefined,
            nameAr: String(data.nameAr || ''),
            nameEn: String(data.nameEn || ''),
            latitude: Number(data.latitude || 24.7135),
            longitude: Number(data.longitude || 46.6753),
            radiusMeters: Number(data.radiusMeters || 150),
            isActive: Boolean(data.isActive),
            isDeleted: Boolean(data.isDeleted),
            deletedAt: typeof data.deletedAt === 'string' && data.deletedAt ? data.deletedAt : undefined,
            deletedByUid: typeof data.deletedByUid === 'string' && data.deletedByUid ? data.deletedByUid : undefined,
            deletedByName: typeof data.deletedByName === 'string' && data.deletedByName ? data.deletedByName : undefined,
          };
        });
        onWorkLocations(list, trackLocRemoved(snap));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'work_locations');
      }
    )
  );

  // 2. attendance_logs
  const trackAttRemoved = createRemovedTracker();
  const attQuery = isAdmin
    ? collection(firestoreDb, 'attendance_logs')
    : query(collection(firestoreDb, 'attendance_logs'), where('ownerUid', '==', cleanUid));
  unsubs.push(
    onSnapshot(
      attQuery,
      { includeMetadataChanges: true },
      (snap) => {
        reportCacheMeta('attendance_logs', snap.metadata);
        onAttendanceCount(snap.size);
        if (onAttendanceLogs) {
          const list: AttendanceRecord[] = snap.docs.map((d) => {
            const data = d.data();
            const createdRaw = data.createdAt;
            const createdIso =
              createdRaw && typeof createdRaw.toDate === 'function'
                ? createdRaw.toDate().toISOString()
                : new Date().toISOString();
            const status = (data.status as AttendanceStatus) || 'accepted';
            const punchType = (data.punchType as PunchType) || 'check_in';
            return {
              id: String(data.recordId || d.id),
              employeeId:
                typeof data.employeeId === 'string' && data.employeeId.trim()
                  ? data.employeeId.trim()
                  : `__empno__:${String(data.employeeNumber || '')}`,
              supervisorId:
                typeof data.supervisorId === 'string' && data.supervisorId.trim()
                  ? data.supervisorId.trim()
                  : undefined,
              workLocationId: String(data.workLocationId || 'loc_hq'),
              attendanceDate: String(data.attendanceDate || createdIso.slice(0, 10)),
              punchType,
              punchedAt:
                typeof data.punchedAt === 'string' && data.punchedAt.trim()
                  ? data.punchedAt.trim()
                  : createdIso,
              latitude: Number(data.latitude || 0),
              longitude: Number(data.longitude || 0),
              gpsAccuracyMeters: Number(data.gpsAccuracyMeters || 0),
              distanceMeters: Number(data.distanceMeters || 0),
              status,
              acceptedLock: status === 'accepted' && punchType === 'check_in' ? 1 : null,
              rejectionReasonAr:
                typeof data.rejectionReasonAr === 'string' && data.rejectionReasonAr.trim()
                  ? data.rejectionReasonAr.trim()
                  : undefined,
              rejectionReasonEn:
                typeof data.rejectionReasonEn === 'string' && data.rejectionReasonEn.trim()
                  ? data.rejectionReasonEn.trim()
                  : undefined,
              isBatch: Boolean(data.isBatch),
              isOnTime: typeof data.isOnTime === 'boolean' ? data.isOnTime : true,
              photoId:
                typeof data.photoId === 'string' && data.photoId.trim()
                  ? data.photoId.trim()
                  : undefined,
              faceMatchStatus: data.faceMatchStatus as FaceMatchStatus | undefined,
              faceMatchScore:
                typeof data.faceMatchScore === 'number' ? data.faceMatchScore : undefined,
            };
          });
          onAttendanceLogs(list, trackAttRemoved(snap));
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'attendance_logs');
      }
    )
  );

  // 3. leave_requests
  const trackLeaveRemoved = createRemovedTracker();
  const leaveQuery = canReviewer
    ? collection(firestoreDb, 'leave_requests')
    : query(collection(firestoreDb, 'leave_requests'), where('ownerUid', '==', cleanUid));
  unsubs.push(
    onSnapshot(
      leaveQuery,
      (snap) => {
        onLeavesCount(snap.size);
        if (onLeaveRequests) {
          const list: LeaveRequest[] = snap.docs.map((d) => {
            const data = d.data();
            const createdRaw = data.createdAt;
            const createdIso =
              createdRaw && typeof createdRaw.toDate === 'function'
                ? createdRaw.toDate().toISOString()
                : new Date().toISOString();
            return {
              id: String(data.leaveId || d.id),
              employeeId:
                typeof data.employeeId === 'string' && data.employeeId.trim()
                  ? data.employeeId.trim()
                  : `__empno__:${String(data.employeeNumber || '')}`,
              leaveTypeId: String(data.leaveTypeId || 'lt_annual'),
              startDate: String(data.startDate || ''),
              endDate: String(data.endDate || ''),
              totalDays: Number(data.totalDays || 1),
              reason: String(data.reason || ''),
              status: (data.status as RequestStatus) || 'pending',
              createdAt: createdIso,
              reviewedBy:
                typeof data.reviewedBy === 'string' && data.reviewedBy.trim()
                  ? data.reviewedBy.trim()
                  : undefined,
              reviewedAt:
                typeof data.reviewedAt === 'string' && data.reviewedAt.trim()
                  ? data.reviewedAt.trim()
                  : undefined,
            };
          });
          onLeaveRequests(list, trackLeaveRemoved(snap));
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'leave_requests');
      }
    )
  );

  // 4. fcm_tokens
  const tokensQuery = canReviewer
    ? collection(firestoreDb, 'fcm_tokens')
    : query(collection(firestoreDb, 'fcm_tokens'), where('ownerUid', '==', cleanUid));
  unsubs.push(
    onSnapshot(
      tokensQuery,
      (snap) => {
        const list: FcmDeviceTokenRecord[] = snap.docs.map((d) => {
          const data = d.data();
          const updatedRaw = data.updatedAt;
          const updatedAt =
            updatedRaw && typeof updatedRaw.toDate === 'function'
              ? updatedRaw.toDate().toISOString()
              : new Date().toISOString();
          return {
            tokenId: String(data.tokenId || d.id),
            ownerUid: String(data.ownerUid || ''),
            employeeId: String(data.employeeId || ''),
            employeeNumber: String(data.employeeNumber || ''),
            token: String(data.token || ''),
            platform: (data.platform as 'web' | 'android' | 'pwa') || 'web',
            isActive: Boolean(data.isActive),
            updatedAt,
          };
        });
        onFcmTokens?.(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'fcm_tokens');
      }
    )
  );

  // 5. push_notifications
  const mapPushSnapDocs = (docs: Array<{ id: string; data: () => DocumentData }>): PushNotificationRecord[] =>
    docs.map((d) => {
      const data = d.data();
      const createdRaw = data.createdAt;
      const createdAt =
        createdRaw && typeof createdRaw.toDate === 'function'
          ? createdRaw.toDate().toISOString()
          : new Date().toISOString();
      return {
        notifId: String(data.notifId || d.id),
        senderUid: String(data.senderUid || ''),
        targetOwnerUid: String(data.targetOwnerUid || ''),
        targetEmployeeId: String(data.targetEmployeeId || ''),
        targetEmployeeNumber: String(data.targetEmployeeNumber || ''),
        category:
          (data.category as 'leave_decision' | 'attendance_status' | 'system') || 'system',
        titleAr: String(data.titleAr || ''),
        titleEn: String(data.titleEn || ''),
        bodyAr: String(data.bodyAr || ''),
        bodyEn: String(data.bodyEn || ''),
        entityId: typeof data.entityId === 'string' ? data.entityId : undefined,
        statusBadge: typeof data.statusBadge === 'string' ? data.statusBadge : undefined,
        isRead: Boolean(data.isRead),
        fcmDelivered: Boolean(data.fcmDelivered),
        createdAt,
      };
    });

  if (canReviewer) {
    unsubs.push(
      onSnapshot(
        collection(firestoreDb, 'push_notifications'),
        (snap) => {
          onPushNotifications?.(mapPushSnapDocs(snap.docs));
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, 'push_notifications');
        }
      )
    );
  } else {
    let byOwnerList: PushNotificationRecord[] = [];
    let byEmpList: PushNotificationRecord[] = [];
    const emitMergedPush = () => {
      const merged = new Map<string, PushNotificationRecord>();
      for (const n of byOwnerList) merged.set(n.notifId, n);
      for (const n of byEmpList) merged.set(n.notifId, n);
      onPushNotifications?.(Array.from(merged.values()));
    };

    unsubs.push(
      onSnapshot(
        query(collection(firestoreDb, 'push_notifications'), where('targetOwnerUid', '==', cleanUid)),
        (snap) => {
          byOwnerList = mapPushSnapDocs(snap.docs);
          emitMergedPush();
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, 'push_notifications');
        }
      )
    );

    if (cleanEmpId) {
      unsubs.push(
        onSnapshot(
          query(collection(firestoreDb, 'push_notifications'), where('targetEmployeeId', '==', cleanEmpId)),
          (snap) => {
            byEmpList = mapPushSnapDocs(snap.docs);
            emitMergedPush();
          },
          () => {}
        )
      );
    }
  }

  // 6. employees
  const mapEmployeeDoc = (d: { id: string; data: () => DocumentData }): Employee => {
    const data = d.data();
    return {
      id: String(data.empId || d.id),
      employeeNumber: String(data.employeeNumber || ''),
      nationalId: String(data.nationalId || ''),
      fullNameAr: String(data.fullNameAr || ''),
      fullNameEn: String(data.fullNameEn || ''),
      rankAr: String(data.rankAr || ''),
      rankEn: String(data.rankEn || ''),
      phone: String(data.phone || ''),
      email: String(data.email || ''),
      branchId: String(data.branchId || 'br_hq'),
      departmentId: String(data.departmentId || 'dept_ops'),
      unitId:
        typeof data.unitId === 'string' && data.unitId.trim()
          ? data.unitId.trim()
          : undefined,
      jobTitleId: String(data.jobTitleId || 'jt_field'),
      workLocationId: String(data.workLocationId || 'loc_hq'),
      shiftId: String(data.shiftId || 'sh_morning'),
      baseSalary: Number(data.baseSalary || 0),
      housingAllowance: Number(data.housingAllowance || 0),
      transportAllowance: Number(data.transportAllowance || 0),
      fieldAllowance: Number(data.fieldAllowance || 0),
      status: (data.status as EmployeeStatus) || 'active',
      joinDate: String(data.joinDate || ''),
      photoUrl:
        typeof data.photoUrl === 'string' && data.photoUrl.trim()
          ? data.photoUrl.trim()
          : undefined,
      photoStoragePath:
        typeof data.photoStoragePath === 'string' && data.photoStoragePath.trim()
          ? data.photoStoragePath.trim()
          : undefined,
      administrativeNotes:
        typeof data.administrativeNotes === 'string' && data.administrativeNotes.trim()
          ? data.administrativeNotes.trim()
          : undefined,
      isDeleted: Boolean(data.isDeleted),
      deletedAt: typeof data.deletedAt === 'string' && data.deletedAt ? data.deletedAt : undefined,
      deletedByUid: typeof data.deletedByUid === 'string' && data.deletedByUid ? data.deletedByUid : undefined,
      deletedByName: typeof data.deletedByName === 'string' && data.deletedByName ? data.deletedByName : undefined,
    };
  };

  if (isGlobalDirReader && (onEmployees || onEmployeesCount)) {
    const trackEmpRemoved = createRemovedTracker();
    unsubs.push(
      onSnapshot(
        collection(firestoreDb, 'employees'),
        { includeMetadataChanges: true },
        (snap) => {
          reportCacheMeta('employees', snap.metadata);
          onEmployeesCount?.(snap.size);
          if (onEmployees) {
            const list: Employee[] = snap.docs.map((d) => mapEmployeeDoc(d));
            onEmployees(list, trackEmpRemoved(snap), true);
          }
        },
        (error) => {
          if (isAdmin) {
            handleFirestoreError(error, OperationType.LIST, 'employees');
          }
        }
      )
    );
  } else if (!isRegularEmp && canAccessEmployees && (onEmployees || onEmployeesCount)) {
    const empConstraints = [];
    if (assignedUnitId) empConstraints.push(where('unitId', '==', assignedUnitId));
    if (assignedDepartmentId) empConstraints.push(where('departmentId', '==', assignedDepartmentId));
    if (assignedSiteId) empConstraints.push(where('workLocationId', '==', assignedSiteId));
    const empQuery =
      empConstraints.length > 0
        ? query(collection(firestoreDb, 'employees'), ...empConstraints)
        : null;

    if (empQuery) {
      const trackEmpRemoved = createRemovedTracker();
      unsubs.push(
        onSnapshot(
          empQuery,
          { includeMetadataChanges: true },
          (snap) => {
            reportCacheMeta('employees', snap.metadata);
            onEmployeesCount?.(snap.size);
            if (onEmployees) {
              const list: Employee[] = snap.docs.map((d) => mapEmployeeDoc(d));
              onEmployees(list, trackEmpRemoved(snap), false);
            }
          },
          () => {}
        )
      );
    } else if (cleanEmpId && onEmployees) {
      unsubs.push(
        onSnapshot(
          doc(firestoreDb, 'employees', cleanEmpId),
          { includeMetadataChanges: true },
          (snap) => {
            reportCacheMeta('employees', snap.metadata);
            if (snap.exists()) {
              onEmployees([mapEmployeeDoc(snap)], [], false);
            }
          },
          () => {}
        )
      );
    }
  } else if (cleanEmpId && onEmployees) {
    unsubs.push(
      onSnapshot(
        doc(firestoreDb, 'employees', cleanEmpId),
        { includeMetadataChanges: true },
        (snap) => {
          reportCacheMeta('employees', snap.metadata);
          if (snap.exists()) {
            onEmployees([mapEmployeeDoc(snap)], [], false);
          }
        },
        () => {}
      )
    );
  }

  // 7. users
  if (canAuthority && (onUsers || onUsersCount)) {
    const trackUserRemoved = createRemovedTracker();
    unsubs.push(
      onSnapshot(
        collection(firestoreDb, 'users'),
        (snap) => {
          onUsersCount?.(snap.size);
          const removedIds = trackUserRemoved(snap);
          if (onUsers) {
            void Promise.all(
              snap.docs.map(async (d) => {
                const data = d.data();
                const docUid = String(data.uid || d.id);
                let email = '';
                let phone = '';
                let nationalId = '';
                let emergencyContactName = '';
                let emergencyContactPhone = '';
                let addressAr = '';
                try {
                  const privSnap = await safeGetDoc(
                    doc(firestoreDb, 'users', docUid, 'private', 'info')
                  );
                  if (privSnap && privSnap.exists()) {
                    const priv = privSnap.data();
                    email = typeof priv.email === 'string' ? priv.email : '';
                    phone = typeof priv.phone === 'string' ? priv.phone : '';
                    nationalId = typeof priv.nationalId === 'string' ? priv.nationalId : '';
                    emergencyContactName =
                      typeof priv.emergencyContactName === 'string'
                        ? priv.emergencyContactName
                        : '';
                    emergencyContactPhone =
                      typeof priv.emergencyContactPhone === 'string'
                        ? priv.emergencyContactPhone
                        : '';
                    addressAr = typeof priv.addressAr === 'string' ? priv.addressAr : '';
                  }
                } catch {
                  // ignore missing private info
                }
                const createdRaw = data.createdAt;
                const createdAt =
                  createdRaw && typeof createdRaw.toDate === 'function'
                    ? createdRaw.toDate().toISOString()
                    : new Date().toISOString();
                const completedRaw = data.profileCompletedAt;
                const profileCompletedAt =
                  completedRaw && typeof completedRaw.toDate === 'function'
                    ? completedRaw.toDate().toISOString()
                    : undefined;
                return {
                  uid: docUid,
                  displayName: String(data.displayName || ''),
                  username: typeof data.username === 'string' ? data.username : undefined,
                  employeeId: typeof data.employeeId === 'string' ? data.employeeId : undefined,
                  employeeNumber:
                    typeof data.employeeNumber === 'string' ? data.employeeNumber : undefined,
                  roleCode: (typeof data.roleCode === 'string'
                    ? data.roleCode
                    : 'employee') as RoleCode,
                  assignedDepartmentId:
                    typeof data.assignedDepartmentId === 'string' &&
                    data.assignedDepartmentId.trim()
                      ? data.assignedDepartmentId.trim()
                      : undefined,
                  assignedSiteId:
                    typeof data.assignedSiteId === 'string' && data.assignedSiteId.trim()
                      ? data.assignedSiteId.trim()
                      : undefined,
                  assignedUnitId:
                    typeof data.assignedUnitId === 'string' && data.assignedUnitId.trim()
                      ? data.assignedUnitId.trim()
                      : undefined,
                  approvalStatus:
                    data.approvalStatus === 'pending_approval' ||
                    data.approvalStatus === 'approved' ||
                    data.approvalStatus === 'rejected'
                      ? data.approvalStatus
                      : undefined,
                  isActive: typeof data.isActive === 'boolean' ? data.isActive : true,
                  isLocked: typeof data.isLocked === 'boolean' ? data.isLocked : false,
                  mustChangePassword:
                    typeof data.mustChangePassword === 'boolean' ? data.mustChangePassword : false,
                  profileCompleted:
                    typeof data.profileCompleted === 'boolean' ? data.profileCompleted : undefined,
                  profileCompletedAt,
                  authUid: typeof data.authUid === 'string' ? data.authUid : undefined,
                  email,
                  phone,
                  nationalId: nationalId || undefined,
                  emergencyContactName: emergencyContactName || undefined,
                  emergencyContactPhone: emergencyContactPhone || undefined,
                  addressAr: addressAr || undefined,
                  createdAt,
                } satisfies RemoteUserRecord;
              })
            ).then((list) => {
              onUsers(list, removedIds);
            });
          }
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, 'users');
        }
      )
    );
  } else if (onUsers) {
    unsubs.push(
      onSnapshot(
        doc(firestoreDb, 'users', cleanUid),
        (snap) => {
          if (!snap.exists()) return;
          void fetchOwnUserProfileFromFirestore(cleanUid).then((profile) => {
            if (profile) onUsers([profile], []);
          });
        },
        () => {}
      )
    );
  }

  // 8. attendance_sessions (not exposed to regular employees)
  if (onRollCallSessions && !isRegularEmp) {
    const trackSessRemoved = createRemovedTracker();
    unsubs.push(
      onSnapshot(
        collection(firestoreDb, 'attendance_sessions'),
        { includeMetadataChanges: true },
        (snap) => {
          reportCacheMeta('attendance_sessions', snap.metadata);
          const list: RollCallSession[] = snap.docs.map((d) => {
            const data = d.data();
            const createdRaw = data.createdAt;
            const updatedRaw = data.updatedAt;
            return {
              id: String(data.sessionId || d.id),
              attendanceDate: String(data.attendanceDate || ''),
              period: (data.period as RollCallPeriod) || 'morning',
              siteId: String(data.siteId || ''),
              departmentId: typeof data.departmentId === 'string' ? data.departmentId : undefined,
              unitId: typeof data.unitId === 'string' ? data.unitId : undefined,
              workflowStatus: (data.workflowStatus as SessionWorkflowStatus) || 'DRAFT',
              officerUserId: String(data.officerUid || ''),
              officerName: String(data.officerName || ''),
              duplicateOverrideReason:
                typeof data.duplicateOverrideReason === 'string'
                  ? data.duplicateOverrideReason
                  : undefined,
              submittedByName:
                typeof data.submittedByName === 'string' ? data.submittedByName : undefined,
              reviewedByName:
                typeof data.reviewedByName === 'string' ? data.reviewedByName : undefined,
              approvedByName:
                typeof data.approvedByName === 'string' ? data.approvedByName : undefined,
              closedByName:
                typeof data.closedByName === 'string' ? data.closedByName : undefined,
              rejectionReason:
                typeof data.rejectionReason === 'string' ? data.rejectionReason : undefined,
              lockVersion: Number(data.lockVersion || 1),
              syncState: d.metadata.hasPendingWrites ? 'pending_sync' : 'synced',
              createdAt:
                createdRaw && typeof createdRaw.toDate === 'function'
                  ? createdRaw.toDate().toISOString()
                  : new Date().toISOString(),
              updatedAt:
                updatedRaw && typeof updatedRaw.toDate === 'function'
                  ? updatedRaw.toDate().toISOString()
                  : new Date().toISOString(),
            };
          });
          onRollCallSessions(list, trackSessRemoved(snap));
        },
        () => {}
      )
    );
  }

  // 9. attendance_records
  if (onRollCallRecords) {
    const trackRecRemoved = createRemovedTracker();
    const recQuery = isRegularEmp
      ? cleanEmpId
        ? query(collection(firestoreDb, 'attendance_records'), where('employeeId', '==', cleanEmpId))
        : null
      : collection(firestoreDb, 'attendance_records');
    if (recQuery) {
      unsubs.push(
        onSnapshot(
          recQuery,
        { includeMetadataChanges: true },
        (snap) => {
          reportCacheMeta('attendance_records', snap.metadata);
          const list: RollCallRecord[] = snap.docs.map((d) => {
            const data = d.data();
            let parsedRevisions: RollCallRevision[] | undefined;
            if (typeof data.revisionsJson === 'string' && data.revisionsJson.trim()) {
              try {
                const raw = JSON.parse(data.revisionsJson);
                if (Array.isArray(raw)) parsedRevisions = raw as RollCallRevision[];
              } catch {
                // ignore malformed revisionsJson
              }
            }
            return {
              id: String(data.recordId || d.id),
              sessionId: String(data.sessionId || ''),
              employeeId: String(data.employeeId || ''),
              employeeNumber: String(data.employeeNumber || ''),
              employeeNameAr: String(data.employeeNameAr || ''),
              employeeNameEn: String(data.employeeNameEn || ''),
              departmentId: String(data.departmentId || ''),
              siteId: String(data.siteId || ''),
              unitId: typeof data.unitId === 'string' ? data.unitId : undefined,
              attendanceDate: String(data.attendanceDate || ''),
              period: (data.period as RollCallPeriod) || 'morning',
              status: (data.status as RollCallStatus) || 'NOT_RECORDED',
              absenceReasonId:
                typeof data.absenceReasonId === 'string' ? data.absenceReasonId : undefined,
              notes: typeof data.notes === 'string' ? data.notes : undefined,
              medicalNotes:
                typeof data.medicalNotes === 'string' ? data.medicalNotes : undefined,
              recordedByUserId:
                typeof data.recordedByUid === 'string' ? data.recordedByUid : undefined,
              recordedByName:
                typeof data.recordedByName === 'string' ? data.recordedByName : undefined,
              recordedAt: typeof data.recordedAt === 'string' ? data.recordedAt : undefined,
              approvalStatus:
                (data.approvalStatus as 'pending' | 'approved' | 'rejected') || 'pending',
              revisions: parsedRevisions,
              syncState: d.metadata.hasPendingWrites ? 'pending_sync' : 'synced',
            };
          });
          onRollCallRecords(list, trackRecRemoved(snap));
        },
        () => {}
      )
    );
    }
  }

  // 10. branches
  if (onBranches) {
    const trackBranchRemoved = createRemovedTracker();
    unsubs.push(
      onSnapshot(
        collection(firestoreDb, 'branches'),
        (snap) => {
          const list: Branch[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: String(data.branchId || d.id),
              code: String(data.code || ''),
              nameAr: String(data.nameAr || ''),
              nameEn: String(data.nameEn || ''),
              cityAr: String(data.cityAr || ''),
              cityEn: String(data.cityEn || ''),
              isDeleted: Boolean(data.isDeleted),
              deletedAt: typeof data.deletedAt === 'string' && data.deletedAt ? data.deletedAt : undefined,
              deletedByUid: typeof data.deletedByUid === 'string' && data.deletedByUid ? data.deletedByUid : undefined,
              deletedByName: typeof data.deletedByName === 'string' && data.deletedByName ? data.deletedByName : undefined,
            };
          });
          onBranches(list, trackBranchRemoved(snap));
        },
        () => {}
      )
    );
  }

  // 11. departments
  if (onDepartments) {
    const trackDeptRemoved = createRemovedTracker();
    unsubs.push(
      onSnapshot(
        collection(firestoreDb, 'departments'),
        (snap) => {
          const list: Department[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: String(data.departmentId || d.id),
              branchId: String(data.branchId || 'br_hq'),
              parentDepartmentId:
                typeof data.parentDepartmentId === 'string' && data.parentDepartmentId.trim()
                  ? data.parentDepartmentId.trim()
                  : undefined,
              level:
                data.level === 'section' || data.level === 'directorate'
                  ? data.level
                  : undefined,
              defaultSiteId:
                typeof data.defaultSiteId === 'string' && data.defaultSiteId.trim()
                  ? data.defaultSiteId.trim()
                  : undefined,
              code: String(data.code || ''),
              nameAr: String(data.nameAr || ''),
              nameEn: String(data.nameEn || ''),
              managerEmployeeId:
                typeof data.managerEmployeeId === 'string' && data.managerEmployeeId.trim()
                  ? data.managerEmployeeId.trim()
                  : undefined,
              isDeleted: Boolean(data.isDeleted),
              deletedAt: typeof data.deletedAt === 'string' && data.deletedAt ? data.deletedAt : undefined,
              deletedByUid: typeof data.deletedByUid === 'string' && data.deletedByUid ? data.deletedByUid : undefined,
              deletedByName: typeof data.deletedByName === 'string' && data.deletedByName ? data.deletedByName : undefined,
            };
          });
          onDepartments(list, trackDeptRemoved(snap));
        },
        () => {}
      )
    );
  }

  // 12. administrative_units
  if (onAdminUnits) {
    const trackUnitRemoved = createRemovedTracker();
    unsubs.push(
      onSnapshot(
        collection(firestoreDb, 'administrative_units'),
        (snap) => {
          const list: AdministrativeUnit[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: String(data.unitId || d.id),
              departmentId: String(data.departmentId || 'dept_ops'),
              siteId:
                typeof data.siteId === 'string' && data.siteId.trim()
                  ? data.siteId.trim()
                  : undefined,
              code: String(data.code || ''),
              nameAr: String(data.nameAr || ''),
              nameEn: String(data.nameEn || ''),
              commanderEmployeeId:
                typeof data.commanderEmployeeId === 'string' && data.commanderEmployeeId.trim()
                  ? data.commanderEmployeeId.trim()
                  : undefined,
              isDeleted: Boolean(data.isDeleted),
              deletedAt: typeof data.deletedAt === 'string' && data.deletedAt ? data.deletedAt : undefined,
              deletedByUid: typeof data.deletedByUid === 'string' && data.deletedByUid ? data.deletedByUid : undefined,
              deletedByName: typeof data.deletedByName === 'string' && data.deletedByName ? data.deletedByName : undefined,
            };
          });
          onAdminUnits(list, trackUnitRemoved(snap));
        },
        () => {}
      )
    );
  }

  // 13. roles
  if (onRoles) {
    const trackRolesRemoved = createRemovedTracker();
    unsubs.push(
      onSnapshot(
        collection(firestoreDb, 'roles'),
        (snap) => {
          const list: Role[] = snap.docs.map((d) => {
            const data = d.data();
            let permissions: PermissionMatrix = {};
            if (typeof data.permissionsJson === 'string' && data.permissionsJson.trim()) {
              try {
                const parsed = JSON.parse(data.permissionsJson);
                if (parsed && typeof parsed === 'object') permissions = parsed as PermissionMatrix;
              } catch {
                // ignore
              }
            }
            return {
              id: String(data.roleId || d.id),
              code: (data.code as RoleCode) || 'employee',
              nameAr: String(data.nameAr || ''),
              nameEn: String(data.nameEn || ''),
              descriptionAr: String(data.descriptionAr || ''),
              descriptionEn: String(data.descriptionEn || ''),
              isSystem: Boolean(data.isSystem),
              permissions,
            };
          });
          onRoles(list, trackRolesRemoved(snap));
        },
        () => {}
      )
    );
  }

  // 14. user_permission_overrides
  if (onUserPermissionOverrides) {
    const trackUpoRemoved = createRemovedTracker();
    const upoQuery = isAdmin
      ? collection(firestoreDb, 'user_permission_overrides')
      : query(collection(firestoreDb, 'user_permission_overrides'), where('userId', '==', cleanUid));
    unsubs.push(
      onSnapshot(
        upoQuery,
        (snap) => {
          const list: UserPermissionOverride[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: String(data.overrideId || d.id),
              userId: String(data.userId || ''),
              module: data.module as UserPermissionOverride['module'],
              action: data.action as UserPermissionOverride['action'],
              effect: (data.effect as OverrideEffect) || 'default',
            };
          });
          onUserPermissionOverrides(list, trackUpoRemoved(snap));
        },
        () => {}
      )
    );
  }

  // 15. job_titles
  if (onJobTitles) {
    const trackJtRemoved = createRemovedTracker();
    unsubs.push(
      onSnapshot(
        collection(firestoreDb, 'job_titles'),
        (snap) => {
          const list: JobTitle[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: String(data.jobTitleId || d.id),
              titleAr: String(data.titleAr || ''),
              titleEn: String(data.titleEn || ''),
              grade: String(data.grade || ''),
            };
          });
          onJobTitles(list, trackJtRemoved(snap));
        },
        () => {}
      )
    );
  }

  // 16. shifts
  if (onShifts) {
    const trackShiftsRemoved = createRemovedTracker();
    unsubs.push(
      onSnapshot(
        collection(firestoreDb, 'shifts'),
        (snap) => {
          const list: Shift[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: String(data.shiftId || d.id),
              code: String(data.code || data.shiftId || d.id),
              nameAr: String(data.nameAr || ''),
              nameEn: String(data.nameEn || ''),
              startTime: String(data.startTime || '08:00'),
              endTime: String(data.endTime || '16:00'),
              graceMinutes: Number(data.graceMinutes ?? 15),
            };
          });
          onShifts(list, trackShiftsRemoved(snap));
        },
        () => {}
      )
    );
  }

  // 17. absence_reasons
  if (onAbsenceReasons) {
    const trackArRemoved = createRemovedTracker();
    const arQuery = isAdmin
      ? collection(firestoreDb, 'absence_reasons')
      : query(collection(firestoreDb, 'absence_reasons'), where('isActive', '==', true));
    unsubs.push(
      onSnapshot(
        arQuery,
        (snap) => {
          const list: AbsenceReason[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: String(data.reasonId || d.id),
              code: String(data.code || ''),
              nameAr: String(data.nameAr || ''),
              nameEn: String(data.nameEn || ''),
              category: (data.category as AbsenceReason['category']) || 'ABSENT',
              requiresNote: Boolean(data.requiresNote),
              isActive: Boolean(data.isActive),
            };
          });
          onAbsenceReasons(list, trackArRemoved(snap));
        },
        () => {}
      )
    );
  }

  // 18. holidays
  if (onHolidays) {
    const trackHolRemoved = createRemovedTracker();
    unsubs.push(
      onSnapshot(
        collection(firestoreDb, 'holidays'),
        (snap) => {
          const list: Holiday[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: String(data.holidayId || d.id),
              nameAr: String(data.nameAr || ''),
              nameEn: String(data.nameEn || ''),
              date: String(data.date || ''),
              endDate: String(data.endDate || data.date || ''),
              isOfficial: Boolean(data.isOfficial),
            };
          });
          onHolidays(list, trackHolRemoved(snap));
        },
        () => {}
      )
    );
  }

  // 19. leave_balances
  if (onLeaveBalances) {
    const trackLbRemoved = createRemovedTracker();
    const lbQuery =
      canAuthority || canReviewer || !isRegularEmp
        ? collection(firestoreDb, 'leave_balances')
        : cleanEmpId
        ? query(collection(firestoreDb, 'leave_balances'), where('employeeId', '==', cleanEmpId))
        : null;
    if (lbQuery) {
      unsubs.push(
        onSnapshot(
          lbQuery,
        (snap) => {
          const list: LeaveBalance[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: String(data.balanceId || d.id),
              employeeId: String(data.employeeId || ''),
              leaveTypeId: String(data.leaveTypeId || 'lt_annual'),
              year: Number(data.year || new Date().getFullYear()),
              entitledDays: Number(data.entitledDays || 0),
              usedDays: Number(data.usedDays || 0),
              pendingDays: Number(data.pendingDays || 0),
              remainingDays: Number(data.remainingDays || 0),
            };
          });
          onLeaveBalances(list, trackLbRemoved(snap));
        },
        () => {}
      )
    );
    }
  }

  // 20. overtime_requests
  if (onOvertimeRequests) {
    const trackOtRemoved = createRemovedTracker();
    const otQuery = canReviewer
      ? collection(firestoreDb, 'overtime_requests')
      : query(collection(firestoreDb, 'overtime_requests'), where('ownerUid', '==', cleanUid));
    unsubs.push(
      onSnapshot(
        otQuery,
        (snap) => {
          const list: OvertimeRequest[] = snap.docs.map((d) => {
            const data = d.data();
            const createdRaw = data.createdAt;
            return {
              id: String(data.overtimeId || d.id),
              employeeId: String(data.employeeId || ''),
              workDate: String(data.workDate || ''),
              hours: Number(data.hours || 0),
              multiplier: Number(data.multiplier || 1.5),
              reason: String(data.reason || ''),
              status: (data.status as RequestStatus) || 'pending',
              createdAt:
                createdRaw && typeof createdRaw.toDate === 'function'
                  ? createdRaw.toDate().toISOString()
                  : new Date().toISOString(),
            };
          });
          onOvertimeRequests(list, trackOtRemoved(snap));
        },
        () => {}
      )
    );
  }

  // 21. advances
  if (onAdvances) {
    const trackAdvRemoved = createRemovedTracker();
    const advQuery = canAuthority
      ? collection(firestoreDb, 'advances')
      : query(collection(firestoreDb, 'advances'), where('ownerUid', '==', cleanUid));
    unsubs.push(
      onSnapshot(
        advQuery,
        (snap) => {
          const list: EmployeeAdvance[] = snap.docs.map((d) => {
            const data = d.data();
            const createdRaw = data.createdAt;
            let installments: EmployeeAdvance['installments'] = [];
            if (typeof data.installmentsJson === 'string' && data.installmentsJson.trim()) {
              try {
                const parsed = JSON.parse(data.installmentsJson);
                if (Array.isArray(parsed)) installments = parsed;
              } catch {
                // ignore
              }
            }
            return {
              id: String(data.advanceId || d.id),
              employeeId: String(data.employeeId || ''),
              amount: Number(data.amount || 0),
              installmentsCount: Number(data.installmentsCount || 1),
              monthlyInstallment: Number(data.monthlyInstallment || 0),
              paidAmount: Number(data.paidAmount || 0),
              remainingAmount: Number(data.remainingAmount || 0),
              reason: String(data.reason || ''),
              status: (data.status as RequestStatus) || 'pending',
              createdAt:
                createdRaw && typeof createdRaw.toDate === 'function'
                  ? createdRaw.toDate().toISOString()
                  : new Date().toISOString(),
              installments,
            };
          });
          onAdvances(list, trackAdvRemoved(snap));
        },
        () => {}
      )
    );
  }

  // 22. payroll_runs
  if (onPayrollRuns && (canAuthority || canViewPayroll)) {
    const trackPayRemoved = createRemovedTracker();
    unsubs.push(
      onSnapshot(
        collection(firestoreDb, 'payroll_runs'),
        (snap) => {
          const list: PayrollRun[] = snap.docs.map((d) => {
            const data = d.data();
            let items: PayrollItem[] = [];
            if (typeof data.itemsJson === 'string' && data.itemsJson.trim()) {
              try {
                const parsed = JSON.parse(data.itemsJson);
                if (Array.isArray(parsed)) items = parsed as PayrollItem[];
              } catch {
                // ignore
              }
            }
            return {
              id: String(data.payrollId || d.id),
              month: String(data.month || ''),
              status: (data.status as PayrollStatus) || 'draft',
              totalGross: Number(data.totalGross || 0),
              totalDeductions: Number(data.totalDeductions || 0),
              totalAdvanceRecovered: Number(data.totalAdvanceRecovered || 0),
              totalNet: Number(data.totalNet || 0),
              employeeCount: Number(data.employeeCount || items.length),
              generatedAt: String(data.generatedAt || new Date().toISOString()),
              paidAt:
                typeof data.paidAt === 'string' && data.paidAt.trim()
                  ? data.paidAt.trim()
                  : undefined,
              items,
            };
          });
          onPayrollRuns(list, trackPayRemoved(snap));
        },
        () => {}
      )
    );
  }

  // 23. approvals
  if (onApprovals) {
    const trackAppRemoved = createRemovedTracker();
    const appQuery = canReviewer
      ? collection(firestoreDb, 'approvals')
      : query(collection(firestoreDb, 'approvals'), where('ownerUid', '==', cleanUid));
    unsubs.push(
      onSnapshot(
        appQuery,
        (snap) => {
          const list: ApprovalRequest[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: String(data.approvalId || d.id),
              entityType: (data.entityType as ApprovalEntityType) || 'leave',
              entityId: String(data.entityId || ''),
              requesterEmployeeId: String(data.requesterEmployeeId || ''),
              titleAr: String(data.titleAr || ''),
              titleEn: String(data.titleEn || ''),
              summaryAr: String(data.summaryAr || ''),
              summaryEn: String(data.summaryEn || ''),
              status: (data.status as RequestStatus) || 'pending',
              createdAt:
                typeof data.createdAt === 'string' && data.createdAt.trim()
                  ? data.createdAt.trim()
                  : new Date().toISOString(),
              decidedBy:
                typeof data.decidedBy === 'string' && data.decidedBy.trim()
                  ? data.decidedBy.trim()
                  : undefined,
              decidedAt:
                typeof data.decidedAt === 'string' && data.decidedAt.trim()
                  ? data.decidedAt.trim()
                  : undefined,
              decisionNote:
                typeof data.decisionNote === 'string' && data.decisionNote.trim()
                  ? data.decisionNote.trim()
                  : undefined,
            };
          });
          onApprovals(list, trackAppRemoved(snap));
        },
        () => {}
      )
    );
  }

  // 24. attendance_devices
  if (onAttendanceDevices) {
    const trackDevRemoved = createRemovedTracker();
    const devQuery = canAuthority
      ? collection(firestoreDb, 'attendance_devices')
      : query(collection(firestoreDb, 'attendance_devices'), where('ownerUid', '==', cleanUid));
    unsubs.push(
      onSnapshot(
        devQuery,
        (snap) => {
          const list: AttendanceDevice[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: String(data.deviceId || d.id),
              employeeId: String(data.employeeId || ''),
              deviceUid: String(data.deviceUid || ''),
              deviceModel: String(data.deviceModel || ''),
              osVersion: String(data.osVersion || ''),
              status: (data.status as DeviceApprovalStatus) || 'pending',
              registeredAt: String(data.registeredAt || new Date().toISOString()),
            };
          });
          onAttendanceDevices(list, trackDevRemoved(snap));
        },
        () => {}
      )
    );
  }

  // 25. notifications (in-app)
  if (onNotifications) {
    const trackNotifRemoved = createRemovedTracker();
    const mapNotificationDoc = (d: { id: string; data: () => DocumentData }): NotificationItem => {
      const data = d.data();
      return {
        id: String(data.notifId || d.id),
        userId: String(data.userId || 'all'),
        employeeId:
          typeof data.employeeId === 'string' && data.employeeId.trim()
            ? data.employeeId.trim()
            : undefined,
        senderUserId:
          typeof data.senderUid === 'string' && data.senderUid.trim()
            ? data.senderUid.trim()
            : undefined,
        senderNameAr:
          typeof data.senderNameAr === 'string' && data.senderNameAr.trim()
            ? data.senderNameAr.trim()
            : undefined,
        senderNameEn:
          typeof data.senderNameEn === 'string' && data.senderNameEn.trim()
            ? data.senderNameEn.trim()
            : undefined,
        audienceType: data.audienceType as NotificationAudienceType | undefined,
        audienceLabelAr:
          typeof data.audienceLabelAr === 'string' && data.audienceLabelAr.trim()
            ? data.audienceLabelAr.trim()
            : undefined,
        audienceLabelEn:
          typeof data.audienceLabelEn === 'string' && data.audienceLabelEn.trim()
            ? data.audienceLabelEn.trim()
            : undefined,
        batchId:
          typeof data.batchId === 'string' && data.batchId.trim()
            ? data.batchId.trim()
            : undefined,
        entityId:
          typeof data.entityId === 'string' && data.entityId.trim()
            ? data.entityId.trim()
            : undefined,
        viaFcm: typeof data.viaFcm === 'boolean' ? data.viaFcm : undefined,
        category: (data.category as NotificationItem['category']) || 'system',
        titleAr: String(data.titleAr || ''),
        titleEn: String(data.titleEn || ''),
        bodyAr: String(data.bodyAr || ''),
        bodyEn: String(data.bodyEn || ''),
        isRead: Boolean(data.isRead),
        createdAt: String(data.createdAt || new Date().toISOString()),
      };
    };

    if (canAuthority) {
      unsubs.push(
        onSnapshot(
          collection(firestoreDb, 'notifications'),
          (snap) => {
            onNotifications(
              snap.docs.map((d) => mapNotificationDoc(d)),
              trackNotifRemoved(snap)
            );
          },
          () => {}
        )
      );
    } else {
      let byUserList: NotificationItem[] = [];
      let byEmpList: NotificationItem[] = [];
      const emitMergedNotifs = (removedIds: string[]) => {
        const merged = new Map<string, NotificationItem>();
        for (const item of byUserList) merged.set(item.id, item);
        for (const item of byEmpList) merged.set(item.id, item);
        onNotifications(Array.from(merged.values()), removedIds);
      };
      unsubs.push(
        onSnapshot(
          query(collection(firestoreDb, 'notifications'), where('userId', 'in', ['all', cleanUid])),
          (snap) => {
            byUserList = snap.docs.map((d) => mapNotificationDoc(d));
            emitMergedNotifs(trackNotifRemoved(snap));
          },
          () => {}
        )
      );
      if (cleanEmpId) {
        const trackEmpNotifRemoved = createRemovedTracker();
        unsubs.push(
          onSnapshot(
            query(collection(firestoreDb, 'notifications'), where('employeeId', '==', cleanEmpId)),
            (snap) => {
              byEmpList = snap.docs.map((d) => mapNotificationDoc(d));
              emitMergedNotifs(trackEmpNotifRemoved(snap));
            },
            () => {}
          )
        );
      }
    }
  }

  // 26. audit_logs
  if (onAuditLogs && canReviewer) {
    unsubs.push(
      onSnapshot(
        collection(firestoreDb, 'audit_logs'),
        (snap) => {
          const list: AuditLogEntry[] = snap.docs.map((d) => {
            const data = d.data();
            const createdRaw = data.createdAt;
            return {
              id: String(data.logId || d.id),
              actorUserId: String(data.actorUid || ''),
              actorName: String(data.actorName || ''),
              action: String(data.action || ''),
              entity: String(data.entity || ''),
              entityId: String(data.entityId || ''),
              outcome:
                data.outcome === 'denied' || data.outcome === 'allowed'
                  ? data.outcome
                  : undefined,
              changesSummary:
                typeof data.changesSummary === 'string' && data.changesSummary.trim()
                  ? data.changesSummary
                  : undefined,
              detailsAr: String(data.detailsAr || ''),
              detailsEn: String(data.detailsEn || ''),
              ipAddress: 'cloud-sync',
              createdAt:
                createdRaw && typeof createdRaw.toDate === 'function'
                  ? createdRaw.toDate().toISOString()
                  : new Date().toISOString(),
            };
          });
          onAuditLogs(list);
        },
        () => {}
      )
    );
  }

  // 27. system_settings
  if (onSystemSettings) {
    unsubs.push(
      onSnapshot(
        doc(firestoreDb, 'system_settings', 'global'),
        (snap) => {
          if (!snap.exists()) return;
          const data = snap.data();
          const patch: Partial<SystemSettings> = {};
          if (typeof data.orgNameAr === 'string' && data.orgNameAr.trim()) {
            patch.orgNameAr = data.orgNameAr;
          }
          if (typeof data.orgNameEn === 'string' && data.orgNameEn.trim()) {
            patch.orgNameEn = data.orgNameEn;
          }
          if (typeof data.divisionCode === 'string') patch.divisionCode = data.divisionCode;
          if (data.defaultLanguage === 'ar' || data.defaultLanguage === 'en') {
            patch.defaultLanguage = data.defaultLanguage;
          }
          if (typeof data.gpsMaxAccuracyMeters === 'number') {
            patch.gpsMaxAccuracyMeters = data.gpsMaxAccuracyMeters;
          }
          if (typeof data.selfieRequired === 'boolean') {
            patch.selfieRequired = data.selfieRequired;
          }
          if (typeof data.defaultOvertimeMultiplier === 'number') {
            patch.defaultOvertimeMultiplier = data.defaultOvertimeMultiplier;
          }
          if (typeof data.requirePasswordChangeOnFirstLogin === 'boolean') {
            patch.requirePasswordChangeOnFirstLogin = data.requirePasswordChangeOnFirstLogin;
          }
          if (typeof data.otpTtlSeconds === 'number') patch.otpTtlSeconds = data.otpTtlSeconds;
          if (typeof data.otpMaxAttempts === 'number') patch.otpMaxAttempts = data.otpMaxAttempts;
          if (typeof data.otpResendCooldownSeconds === 'number') {
            patch.otpResendCooldownSeconds = data.otpResendCooldownSeconds;
          }
          if (typeof data.maxFailedLoginAttempts === 'number') {
            patch.maxFailedLoginAttempts = data.maxFailedLoginAttempts;
          }
          if (typeof data.fcmEnabled === 'boolean') patch.fcmEnabled = data.fcmEnabled;
          if (typeof data.fcmVapidKey === 'string') patch.fcmVapidKey = data.fcmVapidKey;
          if (typeof data.biometricStepUpRequired === 'boolean') {
            patch.biometricStepUpRequired = data.biometricStepUpRequired;
          }
          if (typeof data.biometricStepUpTtlMinutes === 'number') {
            patch.biometricStepUpTtlMinutes = data.biometricStepUpTtlMinutes;
          }
          if (typeof data.autoRemindIncompleteSessions === 'boolean') {
            patch.autoRemindIncompleteSessions = data.autoRemindIncompleteSessions;
          }
          if (typeof data.periodSchedulesJson === 'string' && data.periodSchedulesJson.trim()) {
            try {
              const parsed = JSON.parse(data.periodSchedulesJson);
              if (Array.isArray(parsed) && parsed.length === 3) {
                patch.periodSchedules = parsed as PeriodScheduleConfig[];
              }
            } catch {
              // ignore
            }
          }
          onSystemSettings(patch);
        },
        () => {}
      )
    );
  }

  return () => {
    for (const unsub of unsubs) {
      unsub();
    }
  };
}

export async function syncBiometricCredentialToFirestore(
  ownerUid: string,
  cred: BiometricCredential
): Promise<void> {
  const cleanUid = sanitizeFirestoreId(ownerUid);
  const cleanCredId = sanitizeFirestoreId(cred.id);
  const ref = doc(firestoreDb, 'users', cleanUid, 'biometric_credentials', cleanCredId);
  try {
    await setDoc(ref, {
      credId: cleanCredId,
      ownerUid: cleanUid,
      userId: cred.userId.slice(0, 64),
      credentialId: cred.credentialId.slice(0, 512),
      mode: cred.mode,
      deviceLabel: (cred.deviceLabel || 'Device Passkey').slice(0, 120),
      isActive: Boolean(cred.isActive),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `users/${cleanUid}/biometric_credentials/${cleanCredId}`
    );
  }
}

export async function updateBiometricCredentialInFirestore(
  ownerUid: string,
  credDocId: string,
  updates: { isActive?: boolean; touchLastUsed?: boolean }
): Promise<void> {
  const cleanUid = sanitizeFirestoreId(ownerUid);
  const cleanCredId = sanitizeFirestoreId(credDocId);
  const ref = doc(firestoreDb, 'users', cleanUid, 'biometric_credentials', cleanCredId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (typeof updates.isActive === 'boolean') {
      payload.isActive = updates.isActive;
    }
    if (updates.touchLastUsed) {
      payload.lastUsedAt = serverTimestamp();
    }
    await updateDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `users/${cleanUid}/biometric_credentials/${cleanCredId}`
    );
  }
}

export async function syncBranchToFirestore(branch: Branch): Promise<void> {
  const branchId = sanitizeFirestoreId(branch.id);
  try {
    const payload: Record<string, unknown> = {
      branchId,
      code: branch.code.slice(0, 24),
      nameAr: branch.nameAr.slice(0, 140),
      nameEn: branch.nameEn.slice(0, 140),
      cityAr: (branch.cityAr || 'الرياض').slice(0, 80),
      cityEn: (branch.cityEn || 'Riyadh').slice(0, 80),
      isDeleted: Boolean(branch.isDeleted),
      updatedAt: serverTimestamp(),
    };
    if (branch.deletedAt) payload.deletedAt = branch.deletedAt.slice(0, 40);
    if (branch.deletedByUid) payload.deletedByUid = branch.deletedByUid.slice(0, 128);
    if (branch.deletedByName) payload.deletedByName = branch.deletedByName.slice(0, 140);
    await setDoc(doc(firestoreDb, 'branches', branchId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `branches/${branchId}`);
  }
}

export async function softDeleteBranchInFirestore(
  branchId: string,
  actorUid: string,
  actorName: string,
  deletedAtIso: string
): Promise<void> {
  const cleanId = sanitizeFirestoreId(branchId);
  try {
    await updateDoc(doc(firestoreDb, 'branches', cleanId), {
      isDeleted: true,
      deletedAt: deletedAtIso.slice(0, 40),
      deletedByUid: sanitizeFirestoreId(actorUid).slice(0, 128),
      deletedByName: (actorName || 'Admin').slice(0, 140),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `branches/${cleanId}`);
  }
}

export async function restoreBranchInFirestore(branchId: string): Promise<void> {
  const cleanId = sanitizeFirestoreId(branchId);
  try {
    await updateDoc(doc(firestoreDb, 'branches', cleanId), {
      isDeleted: false,
      deletedAt: deleteField(),
      deletedByUid: deleteField(),
      deletedByName: deleteField(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `branches/${cleanId}`);
  }
}

export async function deleteBranchFromFirestore(branchId: string): Promise<void> {
  const cleanId = sanitizeFirestoreId(branchId);
  try {
    await deleteDoc(doc(firestoreDb, 'branches', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `branches/${cleanId}`);
  }
}

export async function syncDepartmentToFirestore(dept: Department): Promise<void> {
  const departmentId = sanitizeFirestoreId(dept.id);
  try {
    const payload: Record<string, unknown> = {
      departmentId,
      branchId: dept.branchId.slice(0, 64),
      code: dept.code.slice(0, 24),
      nameAr: dept.nameAr.slice(0, 140),
      nameEn: dept.nameEn.slice(0, 140),
      isDeleted: Boolean(dept.isDeleted),
      updatedAt: serverTimestamp(),
    };
    if (dept.parentDepartmentId) {
      payload.parentDepartmentId = dept.parentDepartmentId.slice(0, 64);
    }
    if (dept.level) {
      payload.level = dept.level;
    }
    if (dept.defaultSiteId) {
      payload.defaultSiteId = dept.defaultSiteId.slice(0, 64);
    }
    if (dept.managerEmployeeId) {
      payload.managerEmployeeId = dept.managerEmployeeId.slice(0, 64);
    }
    if (dept.deletedAt) payload.deletedAt = dept.deletedAt.slice(0, 40);
    if (dept.deletedByUid) payload.deletedByUid = dept.deletedByUid.slice(0, 128);
    if (dept.deletedByName) payload.deletedByName = dept.deletedByName.slice(0, 140);
    await setDoc(doc(firestoreDb, 'departments', departmentId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `departments/${departmentId}`);
  }
}

export async function softDeleteDepartmentInFirestore(
  deptId: string,
  actorUid: string,
  actorName: string,
  deletedAtIso: string
): Promise<void> {
  const cleanId = sanitizeFirestoreId(deptId);
  try {
    await updateDoc(doc(firestoreDb, 'departments', cleanId), {
      isDeleted: true,
      deletedAt: deletedAtIso.slice(0, 40),
      deletedByUid: sanitizeFirestoreId(actorUid).slice(0, 128),
      deletedByName: (actorName || 'Admin').slice(0, 140),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `departments/${cleanId}`);
  }
}

export async function restoreDepartmentInFirestore(deptId: string): Promise<void> {
  const cleanId = sanitizeFirestoreId(deptId);
  try {
    await updateDoc(doc(firestoreDb, 'departments', cleanId), {
      isDeleted: false,
      deletedAt: deleteField(),
      deletedByUid: deleteField(),
      deletedByName: deleteField(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `departments/${cleanId}`);
  }
}

export async function deleteDepartmentFromFirestore(deptId: string): Promise<void> {
  const cleanId = sanitizeFirestoreId(deptId);
  try {
    await deleteDoc(doc(firestoreDb, 'departments', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `departments/${cleanId}`);
  }
}

export async function syncAdminUnitToFirestore(unit: AdministrativeUnit): Promise<void> {
  const unitId = sanitizeFirestoreId(unit.id);
  try {
    const payload: Record<string, unknown> = {
      unitId,
      departmentId: unit.departmentId.slice(0, 64),
      code: unit.code.slice(0, 24),
      nameAr: unit.nameAr.slice(0, 140),
      nameEn: unit.nameEn.slice(0, 140),
      isDeleted: Boolean(unit.isDeleted),
      updatedAt: serverTimestamp(),
    };
    if (unit.siteId) {
      payload.siteId = unit.siteId.slice(0, 64);
    }
    if (unit.commanderEmployeeId) {
      payload.commanderEmployeeId = unit.commanderEmployeeId.slice(0, 64);
    }
    if (unit.deletedAt) payload.deletedAt = unit.deletedAt.slice(0, 40);
    if (unit.deletedByUid) payload.deletedByUid = unit.deletedByUid.slice(0, 128);
    if (unit.deletedByName) payload.deletedByName = unit.deletedByName.slice(0, 140);
    await setDoc(doc(firestoreDb, 'administrative_units', unitId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `administrative_units/${unitId}`);
  }
}

export async function softDeleteAdminUnitInFirestore(
  unitId: string,
  actorUid: string,
  actorName: string,
  deletedAtIso: string
): Promise<void> {
  const cleanId = sanitizeFirestoreId(unitId);
  try {
    await updateDoc(doc(firestoreDb, 'administrative_units', cleanId), {
      isDeleted: true,
      deletedAt: deletedAtIso.slice(0, 40),
      deletedByUid: sanitizeFirestoreId(actorUid).slice(0, 128),
      deletedByName: (actorName || 'Admin').slice(0, 140),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `administrative_units/${cleanId}`);
  }
}

export async function restoreAdminUnitInFirestore(unitId: string): Promise<void> {
  const cleanId = sanitizeFirestoreId(unitId);
  try {
    await updateDoc(doc(firestoreDb, 'administrative_units', cleanId), {
      isDeleted: false,
      deletedAt: deleteField(),
      deletedByUid: deleteField(),
      deletedByName: deleteField(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `administrative_units/${cleanId}`);
  }
}

export async function deleteAdminUnitFromFirestore(unitId: string): Promise<void> {
  const cleanId = sanitizeFirestoreId(unitId);
  try {
    await deleteDoc(doc(firestoreDb, 'administrative_units', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `administrative_units/${cleanId}`);
  }
}

export async function syncAbsenceReasonToFirestore(reason: AbsenceReason): Promise<void> {
  const reasonId = sanitizeFirestoreId(reason.id);
  try {
    await setDoc(
      doc(firestoreDb, 'absence_reasons', reasonId),
      {
        reasonId,
        code: reason.code.slice(0, 24),
        nameAr: reason.nameAr.slice(0, 140),
        nameEn: reason.nameEn.slice(0, 140),
        category: reason.category,
        requiresNote: Boolean(reason.requiresNote),
        isActive: Boolean(reason.isActive),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `absence_reasons/${reasonId}`);
  }
}

export async function fetchRemoteRollCallSessionLock(
  sessionId: string
): Promise<{ workflowStatus: SessionWorkflowStatus; lockVersion: number } | null> {
  const cleanId = sanitizeFirestoreId(sessionId);
  try {
    const snap = await getDoc(doc(firestoreDb, 'attendance_sessions', cleanId));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      workflowStatus: (data.workflowStatus as SessionWorkflowStatus) || 'DRAFT',
      lockVersion: Number(data.lockVersion || 1),
    };
  } catch {
    return null;
  }
}

export async function syncRollCallSessionToFirestore(
  session: RollCallSession,
  officerUid: string
): Promise<boolean> {
  const sessionId = sanitizeFirestoreId(session.id);
  const cleanOfficerUid = sanitizeFirestoreId(officerUid);
  const ref = doc(firestoreDb, 'attendance_sessions', sessionId);
  try {
    const snap = await safeGetDoc(ref);
    const payload: Record<string, unknown> = {
      sessionId,
      attendanceDate: session.attendanceDate.slice(0, 10),
      period: session.period,
      siteId: sanitizeFirestoreId(session.siteId),
      workflowStatus: session.workflowStatus,
      officerUid: cleanOfficerUid,
      officerName: (session.officerName || 'Officer').slice(0, 140),
      lockVersion: Math.max(1, session.lockVersion || 1),
      updatedAt: serverTimestamp(),
    };
    if (session.departmentId) payload.departmentId = session.departmentId.slice(0, 64);
    if (session.unitId) payload.unitId = session.unitId.slice(0, 64);
    if (session.duplicateOverrideReason) {
      payload.duplicateOverrideReason = session.duplicateOverrideReason.slice(0, 400);
    }
    if (session.submittedByName) payload.submittedByName = session.submittedByName.slice(0, 140);
    if (session.reviewedByName) payload.reviewedByName = session.reviewedByName.slice(0, 140);
    if (session.approvedByName) payload.approvedByName = session.approvedByName.slice(0, 140);
    if (session.closedByName) payload.closedByName = session.closedByName.slice(0, 140);
    if (session.rejectionReason) payload.rejectionReason = session.rejectionReason.slice(0, 400);

    if (snap && snap.exists()) {
      const { sessionId: _s, attendanceDate: _d, period: _p, siteId: _st, ...updatable } = payload;
      await updateDoc(ref, updatable);
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
    return true;
  } catch {
    return false;
  }
}

export async function syncRollCallRecordToFirestore(
  rec: RollCallRecord,
  recorderUid: string
): Promise<boolean> {
  const recordId = sanitizeFirestoreId(rec.id);
  const sessionId = sanitizeFirestoreId(rec.sessionId);
  const cleanRecorderUid = sanitizeFirestoreId(recorderUid);
  const ref = doc(firestoreDb, 'attendance_records', recordId);
  try {
    const payload: Record<string, unknown> = {
      recordId,
      sessionId,
      employeeId: rec.employeeId.slice(0, 64),
      employeeNumber: (rec.employeeNumber || 'EF3-000').slice(0, 32),
      employeeNameAr: (rec.employeeNameAr || '—').slice(0, 160),
      employeeNameEn: (rec.employeeNameEn || '—').slice(0, 160),
      siteId: rec.siteId.slice(0, 64),
      departmentId: rec.departmentId.slice(0, 64),
      attendanceDate: rec.attendanceDate.slice(0, 10),
      period: rec.period,
      status: rec.status,
      approvalStatus: rec.approvalStatus || 'pending',
      recordedByUid: cleanRecorderUid,
      recordedByName: (rec.recordedByName || 'Officer').slice(0, 140),
      recordedAt: rec.recordedAt || new Date().toISOString(),
      updatedAt: serverTimestamp(),
    };
    if (rec.unitId) payload.unitId = rec.unitId.slice(0, 64);
    if (rec.absenceReasonId) payload.absenceReasonId = rec.absenceReasonId.slice(0, 64);
    if (rec.notes) payload.notes = rec.notes.slice(0, 500);
    if (rec.status === 'SICK' && rec.medicalNotes) {
      payload.medicalNotes = rec.medicalNotes.slice(0, 500);
    }
    if (rec.revisions && rec.revisions.length > 0) {
      let json = JSON.stringify(rec.revisions.slice(0, 12));
      if (json.length > 4000) {
        json = JSON.stringify(rec.revisions.slice(0, 4)).slice(0, 4000);
      }
      payload.revisionsJson = json;
    }

    await setDoc(ref, payload);
    return true;
  } catch {
    return false;
  }
}

export async function deleteRollCallRecordFromFirestore(recordId: string): Promise<boolean> {
  const cleanId = sanitizeFirestoreId(recordId);
  try {
    await deleteDoc(doc(firestoreDb, 'attendance_records', cleanId));
    return true;
  } catch {
    return false;
  }
}

export async function deleteRollCallSessionFromFirestore(
  sessionId: string,
  recordIds: string[] = []
): Promise<boolean> {
  const cleanSessionId = sanitizeFirestoreId(sessionId);
  try {
    for (const rId of recordIds) {
      await deleteDoc(doc(firestoreDb, 'attendance_records', sanitizeFirestoreId(rId))).catch(() => {});
    }
    await deleteDoc(doc(firestoreDb, 'attendance_sessions', cleanSessionId));
    return true;
  } catch {
    return false;
  }
}

export async function syncHolidayToFirestore(holiday: Holiday): Promise<void> {
  const holidayId = sanitizeFirestoreId(holiday.id);
  try {
    await setDoc(doc(firestoreDb, 'holidays', holidayId), {
      holidayId,
      nameAr: (holiday.nameAr || 'عطلة رسمية').slice(0, 160),
      nameEn: (holiday.nameEn || holiday.nameAr || 'Official Holiday').slice(0, 160),
      date: holiday.date.slice(0, 10),
      endDate: (holiday.endDate || holiday.date).slice(0, 10),
      isOfficial: Boolean(holiday.isOfficial),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `holidays/${holidayId}`);
  }
}

export async function syncAuditLogToFirestore(
  entry: AuditLogEntry,
  actorUid: string,
  options?: { checkExisting?: boolean }
): Promise<void> {
  if (entry.ipAddress === 'cloud-sync') return;
  const rawUid = (actorUid || firebaseAuth.currentUser?.uid || '').trim();
  if (!rawUid) return;

  const logId = sanitizeFirestoreId(entry.id);
  const cleanActorUid = sanitizeFirestoreId(rawUid);
  const ref = doc(firestoreDb, 'audit_logs', logId);
  try {
    if (options?.checkExisting) {
      const existing = await safeGetDoc(ref);
      if (existing && existing.exists()) return;
    }
    const cleanNonEmpty = (val: string | undefined, fallback: string, maxLen: number) => {
      const trimmed = (val || '').trim();
      return (trimmed || fallback).slice(0, maxLen);
    };
    const payload: Record<string, unknown> = {
      logId,
      actorUid: cleanActorUid,
      actorName: cleanNonEmpty(entry.actorName, 'System', 140),
      action: cleanNonEmpty(entry.action, 'ACTION', 80),
      entity: cleanNonEmpty(entry.entity, 'system', 80),
      entityId: cleanNonEmpty(entry.entityId, 'id', 128),
      detailsAr: cleanNonEmpty(entry.detailsAr, '—', 500),
      detailsEn: cleanNonEmpty(entry.detailsEn, '—', 500),
      createdAt: serverTimestamp(),
    };
    if (entry.outcome === 'allowed' || entry.outcome === 'denied') {
      payload.outcome = entry.outcome;
    }
    const cleanChanges = (entry.changesSummary || '').trim();
    if (cleanChanges) {
      payload.changesSummary = cleanChanges.slice(0, 500);
    }
    await setDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `audit_logs/${logId}`);
  }
}

export async function syncSystemSettingsToFirestore(
  settings: SystemSettings,
  updatedByUid: string
): Promise<void> {
  const cleanUid = sanitizeFirestoreId(updatedByUid);
  const clamp = (n: number, min: number, max: number) =>
    Math.max(min, Math.min(max, Number.isFinite(n) ? n : min));
  try {
    await setDoc(doc(firestoreDb, 'system_settings', 'global'), {
      settingId: 'global',
      orgNameAr: (settings.orgNameAr || 'قوات الطوارئ').slice(0, 160),
      orgNameEn: (settings.orgNameEn || 'Emergency Forces').slice(0, 160),
      divisionCode: (settings.divisionCode || 'EF3-HQ').slice(0, 32),
      defaultLanguage: settings.defaultLanguage === 'en' ? 'en' : 'ar',
      gpsMaxAccuracyMeters: clamp(settings.gpsMaxAccuracyMeters, 5, 5000),
      selfieRequired: Boolean(settings.selfieRequired),
      defaultOvertimeMultiplier: clamp(settings.defaultOvertimeMultiplier, 1, 5),
      requirePasswordChangeOnFirstLogin: Boolean(settings.requirePasswordChangeOnFirstLogin),
      otpTtlSeconds: clamp(settings.otpTtlSeconds, 30, 3600),
      otpMaxAttempts: clamp(settings.otpMaxAttempts, 1, 20),
      otpResendCooldownSeconds: clamp(settings.otpResendCooldownSeconds, 10, 600),
      maxFailedLoginAttempts: clamp(settings.maxFailedLoginAttempts, 1, 20),
      fcmEnabled: settings.fcmEnabled ?? true,
      fcmVapidKey: (settings.fcmVapidKey || '').slice(0, 512),
      biometricStepUpRequired: settings.biometricStepUpRequired ?? true,
      biometricStepUpTtlMinutes: clamp(settings.biometricStepUpTtlMinutes ?? 5, 1, 60),
      periodSchedulesJson: JSON.stringify(settings.periodSchedules || []).slice(0, 4096),
      autoRemindIncompleteSessions: Boolean(settings.autoRemindIncompleteSessions),
      updatedByUid: cleanUid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'system_settings/global');
  }
}

export async function syncRoleToFirestore(role: Role): Promise<void> {
  const roleId = sanitizeFirestoreId(role.id);
  try {
    await setDoc(doc(firestoreDb, 'roles', roleId), {
      roleId,
      code: sanitizeRoleCodeForFirestore(role.code),
      nameAr: (role.nameAr || role.code).slice(0, 140),
      nameEn: (role.nameEn || role.code).slice(0, 140),
      descriptionAr: (role.descriptionAr || '').slice(0, 400),
      descriptionEn: (role.descriptionEn || '').slice(0, 400),
      isSystem: Boolean(role.isSystem),
      permissionsJson: JSON.stringify(role.permissions || {}).slice(0, 8192),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `roles/${roleId}`);
  }
}

export async function syncUserPermissionOverrideToFirestore(
  override: UserPermissionOverride
): Promise<void> {
  const overrideId = sanitizeFirestoreId(override.id);
  try {
    await setDoc(doc(firestoreDb, 'user_permission_overrides', overrideId), {
      overrideId,
      userId: override.userId.slice(0, 128),
      module: String(override.module).slice(0, 64),
      action: String(override.action).slice(0, 32),
      effect: override.effect,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `user_permission_overrides/${overrideId}`);
  }
}

export async function deleteUserPermissionOverrideFromFirestore(overrideId: string): Promise<void> {
  const cleanId = sanitizeFirestoreId(overrideId);
  try {
    await deleteDoc(doc(firestoreDb, 'user_permission_overrides', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `user_permission_overrides/${cleanId}`);
  }
}

export async function syncJobTitleToFirestore(jobTitle: JobTitle): Promise<void> {
  const jobTitleId = sanitizeFirestoreId(jobTitle.id);
  try {
    await setDoc(doc(firestoreDb, 'job_titles', jobTitleId), {
      jobTitleId,
      titleAr: (jobTitle.titleAr || 'وظيفة').slice(0, 140),
      titleEn: (jobTitle.titleEn || jobTitle.titleAr || 'Job Title').slice(0, 140),
      grade: (jobTitle.grade || 'G-01').slice(0, 24),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `job_titles/${jobTitleId}`);
  }
}

export async function syncShiftToFirestore(shift: Shift): Promise<void> {
  const shiftId = sanitizeFirestoreId(shift.id);
  try {
    await setDoc(doc(firestoreDb, 'shifts', shiftId), {
      shiftId,
      code: (shift.code || shift.id).slice(0, 24),
      nameAr: (shift.nameAr || 'مناوبة').slice(0, 140),
      nameEn: (shift.nameEn || shift.nameAr || 'Shift').slice(0, 140),
      startTime: (shift.startTime || '08:00').slice(0, 10),
      endTime: (shift.endTime || '16:00').slice(0, 10),
      graceMinutes: Math.max(0, Math.min(240, Number(shift.graceMinutes || 0))),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `shifts/${shiftId}`);
  }
}

export async function syncLeaveBalanceToFirestore(balance: LeaveBalance): Promise<void> {
  const balanceId = sanitizeFirestoreId(balance.id);
  const clamp = (n: number, min: number, max: number) =>
    Math.max(min, Math.min(max, Number.isFinite(n) ? n : min));
  try {
    await setDoc(doc(firestoreDb, 'leave_balances', balanceId), {
      balanceId,
      employeeId: balance.employeeId.slice(0, 64),
      leaveTypeId: balance.leaveTypeId.slice(0, 64),
      year: clamp(balance.year, 2020, 2100),
      entitledDays: clamp(balance.entitledDays, 0, 365),
      usedDays: clamp(balance.usedDays, 0, 365),
      pendingDays: clamp(balance.pendingDays, 0, 365),
      remainingDays: clamp(balance.remainingDays, -365, 365),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `leave_balances/${balanceId}`);
  }
}

export async function syncOvertimeRequestToFirestore(
  req: OvertimeRequest,
  ownerUid: string
): Promise<void> {
  const overtimeId = sanitizeFirestoreId(req.id);
  const uid = sanitizeFirestoreId(ownerUid);
  const ref = doc(firestoreDb, 'overtime_requests', overtimeId);
  const fields: Record<string, unknown> = {
    employeeId: req.employeeId.slice(0, 64),
    workDate: (req.workDate || new Date().toISOString().slice(0, 10)).slice(0, 10),
    hours: Math.max(0.25, Math.min(24, Number(req.hours || 1))),
    multiplier: Math.max(1, Math.min(5, Number(req.multiplier || 1.5))),
    reason: (req.reason || '—').slice(0, 500),
    status: req.status || 'pending',
    updatedAt: serverTimestamp(),
  };
  try {
    const snap = await safeGetDoc(ref);
    if (snap && snap.exists()) {
      await updateDoc(ref, fields);
    } else {
      await setDoc(ref, {
        overtimeId,
        ownerUid: uid,
        ...fields,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `overtime_requests/${overtimeId}`);
  }
}

export async function syncAdvanceToFirestore(
  adv: EmployeeAdvance,
  ownerUid: string
): Promise<void> {
  const advanceId = sanitizeFirestoreId(adv.id);
  const uid = sanitizeFirestoreId(ownerUid);
  const ref = doc(firestoreDb, 'advances', advanceId);
  const fields: Record<string, unknown> = {
    employeeId: adv.employeeId.slice(0, 64),
    amount: Math.max(1, Math.min(1000000, Number(adv.amount || 1))),
    installmentsCount: Math.max(1, Math.min(60, Number(adv.installmentsCount || 1))),
    monthlyInstallment: Math.max(0, Number(adv.monthlyInstallment || 0)),
    paidAmount: Math.max(0, Number(adv.paidAmount || 0)),
    remainingAmount: Math.max(0, Number(adv.remainingAmount || 0)),
    reason: (adv.reason || '—').slice(0, 500),
    status: adv.status || 'pending',
    installmentsJson: JSON.stringify(adv.installments || []).slice(0, 8192),
    updatedAt: serverTimestamp(),
  };
  try {
    const snap = await safeGetDoc(ref);
    if (snap && snap.exists()) {
      await updateDoc(ref, fields);
    } else {
      await setDoc(ref, {
        advanceId,
        ownerUid: uid,
        ...fields,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `advances/${advanceId}`);
  }
}

export async function syncPayrollRunToFirestore(run: PayrollRun): Promise<void> {
  const payrollId = sanitizeFirestoreId(run.id);
  const payload: Record<string, unknown> = {
    payrollId,
    month: (run.month || new Date().toISOString().slice(0, 7)).slice(0, 7),
    status: run.status || 'draft',
    totalGross: Math.max(0, Number(run.totalGross || 0)),
    totalDeductions: Math.max(0, Number(run.totalDeductions || 0)),
    totalAdvanceRecovered: Math.max(0, Number(run.totalAdvanceRecovered || 0)),
    totalNet: Math.max(0, Number(run.totalNet || 0)),
    employeeCount: Math.max(0, Number(run.employeeCount || 0)),
    itemsJson: JSON.stringify(run.items || []).slice(0, 65536),
    generatedAt: (run.generatedAt || new Date().toISOString()).slice(0, 40),
    updatedAt: serverTimestamp(),
  };
  if (run.paidAt) payload.paidAt = run.paidAt.slice(0, 40);
  try {
    await setDoc(doc(firestoreDb, 'payroll_runs', payrollId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `payroll_runs/${payrollId}`);
  }
}

export async function syncAttendanceDeviceToFirestore(
  dev: AttendanceDevice,
  ownerUid?: string
): Promise<void> {
  const deviceId = sanitizeFirestoreId(dev.id);
  const payload: Record<string, unknown> = {
    deviceId,
    employeeId: dev.employeeId.slice(0, 64),
    deviceUid: (dev.deviceUid || deviceId).slice(0, 120),
    deviceModel: (dev.deviceModel || 'Mobile Device').slice(0, 140),
    osVersion: (dev.osVersion || 'Android').slice(0, 80),
    status: dev.status || 'pending',
    registeredAt: (dev.registeredAt || new Date().toISOString()).slice(0, 40),
    updatedAt: serverTimestamp(),
  };
  if (ownerUid) payload.ownerUid = sanitizeFirestoreId(ownerUid);
  try {
    await setDoc(doc(firestoreDb, 'attendance_devices', deviceId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `attendance_devices/${deviceId}`);
  }
}

export async function syncApprovalToFirestore(
  approval: ApprovalRequest,
  ownerUid?: string
): Promise<void> {
  const approvalId = sanitizeFirestoreId(approval.id);
  const payload: Record<string, unknown> = {
    approvalId,
    entityType: approval.entityType,
    entityId: approval.entityId.slice(0, 128),
    requesterEmployeeId: (approval.requesterEmployeeId || '').slice(0, 64),
    titleAr: (approval.titleAr || 'طلب موافقة').slice(0, 180),
    titleEn: (approval.titleEn || 'Approval Request').slice(0, 180),
    summaryAr: (approval.summaryAr || '—').slice(0, 500),
    summaryEn: (approval.summaryEn || '—').slice(0, 500),
    status: approval.status || 'pending',
    createdAt: (approval.createdAt || new Date().toISOString()).slice(0, 40),
    updatedAt: serverTimestamp(),
  };
  if (ownerUid) payload.ownerUid = sanitizeFirestoreId(ownerUid);
  if (approval.decidedBy) payload.decidedBy = approval.decidedBy.slice(0, 128);
  if (approval.decidedAt) payload.decidedAt = approval.decidedAt.slice(0, 40);
  if (approval.decisionNote) payload.decisionNote = approval.decisionNote.slice(0, 400);
  try {
    await setDoc(doc(firestoreDb, 'approvals', approvalId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `approvals/${approvalId}`);
  }
}

export async function syncNotificationToFirestore(
  notif: NotificationItem,
  senderUid?: string
): Promise<void> {
  const notifId = sanitizeFirestoreId(notif.id);
  const payload: Record<string, unknown> = {
    notifId,
    userId: (notif.userId || 'all').slice(0, 128),
    category: notif.category || 'system',
    titleAr: (notif.titleAr || 'إشعار').slice(0, 160),
    titleEn: (notif.titleEn || notif.titleAr || 'Notification').slice(0, 160),
    bodyAr: (notif.bodyAr || '—').slice(0, 500),
    bodyEn: (notif.bodyEn || notif.bodyAr || '—').slice(0, 500),
    isRead: Boolean(notif.isRead),
    createdAt: (notif.createdAt || new Date().toISOString()).slice(0, 40),
  };
  if (notif.employeeId) payload.employeeId = notif.employeeId.slice(0, 64);
  if (senderUid) payload.senderUid = sanitizeFirestoreId(senderUid);
  if (notif.senderNameAr) payload.senderNameAr = notif.senderNameAr.slice(0, 140);
  if (notif.senderNameEn) payload.senderNameEn = notif.senderNameEn.slice(0, 140);
  if (notif.audienceType) payload.audienceType = notif.audienceType.slice(0, 32);
  if (notif.audienceLabelAr) payload.audienceLabelAr = notif.audienceLabelAr.slice(0, 160);
  if (notif.audienceLabelEn) payload.audienceLabelEn = notif.audienceLabelEn.slice(0, 160);
  if (notif.batchId) payload.batchId = notif.batchId.slice(0, 128);
  if (notif.entityId) payload.entityId = notif.entityId.slice(0, 128);
  if (typeof notif.viaFcm === 'boolean') payload.viaFcm = notif.viaFcm;

  try {
    await setDoc(doc(firestoreDb, 'notifications', notifId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `notifications/${notifId}`);
  }
}

export async function markNotificationDocReadInFirestore(notifId: string): Promise<void> {
  const cleanId = sanitizeFirestoreId(notifId);
  const ref = doc(firestoreDb, 'notifications', cleanId);
  try {
    const snap = await safeGetDoc(ref);
    if (!snap || !snap.exists()) return;
    await updateDoc(ref, { isRead: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${cleanId}`);
  }
}

async function isCollectionEmpty(colName: string): Promise<boolean> {
  try {
    const snap = await getDocs(query(collection(firestoreDb, colName), limit(1)));
    return snap.empty;
  } catch {
    return false;
  }
}

export async function seedAllCollectionsIfAdmin(
  snapshot: HrmsDatabaseSnapshot,
  adminUid: string
): Promise<boolean> {
  if (isClientOffline()) {
    return false;
  }
  const uid = sanitizeFirestoreId(adminUid);
  const safeSeed = (p: Promise<unknown>) => p.catch(() => {});
  const empById = new Map(snapshot.employees.map((e) => [e.id, e]));
  const userById = new Map(snapshot.users.map((u) => [u.id, u]));

  // Phase 1: independent catalog & org structures
  const [
    emptyBranches,
    emptyDepts,
    emptyUnits,
    emptyJobTitles,
    emptyShifts,
    emptyLocs,
    emptySites,
    emptyReasons,
    emptyHolidays,
    emptyRoles,
    emptyOverrides,
    emptySettings,
  ] = await Promise.all([
    isCollectionEmpty('branches'),
    isCollectionEmpty('departments'),
    isCollectionEmpty('administrative_units'),
    isCollectionEmpty('job_titles'),
    isCollectionEmpty('shifts'),
    isCollectionEmpty('work_locations'),
    isCollectionEmpty('sites'),
    isCollectionEmpty('absence_reasons'),
    isCollectionEmpty('holidays'),
    isCollectionEmpty('roles'),
    isCollectionEmpty('user_permission_overrides'),
    isCollectionEmpty('system_settings'),
  ]);

  const phase1: Array<Promise<unknown>> = [];
  if (emptyBranches) {
    for (const b of snapshot.branches) phase1.push(safeSeed(syncBranchToFirestore(b)));
  }
  if (emptyDepts) {
    for (const d of snapshot.departments) phase1.push(safeSeed(syncDepartmentToFirestore(d)));
  }
  if (emptyUnits) {
    for (const u of snapshot.administrativeUnits || []) phase1.push(safeSeed(syncAdminUnitToFirestore(u)));
  }
  if (emptyJobTitles) {
    for (const jt of snapshot.jobTitles) phase1.push(safeSeed(syncJobTitleToFirestore(jt)));
  }
  if (emptyShifts) {
    for (const sh of snapshot.shifts) phase1.push(safeSeed(syncShiftToFirestore(sh)));
  }
  if (emptyLocs) {
    phase1.push(safeSeed(seedWorkLocationsIfAdmin(snapshot.workLocations, uid)));
  }
  if (emptySites) {
    phase1.push(safeSeed(seedSitesIfAdmin(snapshot.workLocations, uid)));
  }
  if (emptyReasons) {
    for (const r of snapshot.absenceReasons || []) phase1.push(safeSeed(syncAbsenceReasonToFirestore(r)));
  }
  if (emptyHolidays) {
    for (const h of snapshot.holidays) phase1.push(safeSeed(syncHolidayToFirestore(h)));
  }
  if (emptyRoles) {
    for (const r of snapshot.roles) phase1.push(safeSeed(syncRoleToFirestore(r)));
  }
  if (emptyOverrides) {
    for (const o of snapshot.userPermissionOverrides) {
      phase1.push(safeSeed(syncUserPermissionOverrideToFirestore(o)));
    }
  }
  if (emptySettings) {
    phase1.push(safeSeed(syncSystemSettingsToFirestore(snapshot.settings, uid)));
  }
  await Promise.all(phase1);

  // Phase 2: employees, users, roll-call parent sessions
  const [emptyEmps, emptySessions] = await Promise.all([
    isCollectionEmpty('employees'),
    isCollectionEmpty('attendance_sessions'),
  ]);

  const phase2: Array<Promise<unknown>> = [];
  if (emptyEmps) {
    phase2.push(safeSeed(seedEmployeesIfAdmin(snapshot.employees, uid)));
  }
  phase2.push(safeSeed(seedUsersIfAdmin(snapshot.users, snapshot.employees)));
  if (emptySessions) {
    for (const sess of snapshot.rollCallSessions || []) {
      const officerUser = userById.get(sess.officerUserId);
      const officerUid = officerUser?.firebaseUid || uid;
      phase2.push(safeSeed(syncRollCallSessionToFirestore(sess, officerUid)));
    }
  }
  await Promise.all(phase2);

  // Phase 3: dependent operational records (must wait for work_locations & attendance_sessions)
  const [
    emptyRollRecords,
    emptyAttLogs,
    emptyLeaveBalances,
    emptyLeaveReqs,
    emptyOvertime,
    emptyAdvances,
    emptyPayroll,
    emptyDevices,
    emptyApprovals,
    emptyNotifs,
    emptyPushNotifs,
    emptyAudits,
  ] = await Promise.all([
    isCollectionEmpty('attendance_records'),
    isCollectionEmpty('attendance_logs'),
    isCollectionEmpty('leave_balances'),
    isCollectionEmpty('leave_requests'),
    isCollectionEmpty('overtime_requests'),
    isCollectionEmpty('advances'),
    isCollectionEmpty('payroll_runs'),
    isCollectionEmpty('attendance_devices'),
    isCollectionEmpty('approvals'),
    isCollectionEmpty('notifications'),
    isCollectionEmpty('push_notifications'),
    isCollectionEmpty('audit_logs'),
  ]);

  const phase3: Array<Promise<unknown>> = [];
  if (emptyRollRecords) {
    for (const rec of snapshot.rollCallRecords || []) {
      phase3.push(safeSeed(syncRollCallRecordToFirestore(rec, uid)));
    }
  }
  if (emptyAttLogs) {
    for (const log of snapshot.attendanceRecords) {
      const emp = empById.get(log.employeeId);
      if (emp) phase3.push(safeSeed(syncAttendanceLogToFirestore(log, emp, uid)));
    }
  }
  if (emptyLeaveBalances) {
    for (const lb of snapshot.leaveBalances) phase3.push(safeSeed(syncLeaveBalanceToFirestore(lb)));
  }
  if (emptyLeaveReqs) {
    for (const lr of snapshot.leaveRequests) {
      const emp = empById.get(lr.employeeId);
      if (emp) phase3.push(safeSeed(syncLeaveRequestToFirestore(lr, emp, uid)));
    }
  }
  if (emptyOvertime) {
    for (const ot of snapshot.overtimeRequests) {
      phase3.push(safeSeed(syncOvertimeRequestToFirestore(ot, uid)));
    }
  }
  if (emptyAdvances) {
    for (const adv of snapshot.advances) phase3.push(safeSeed(syncAdvanceToFirestore(adv, uid)));
  }
  if (emptyPayroll) {
    for (const run of snapshot.payrollRuns) phase3.push(safeSeed(syncPayrollRunToFirestore(run)));
  }
  if (emptyDevices) {
    for (const dev of snapshot.attendanceDevices) {
      phase3.push(safeSeed(syncAttendanceDeviceToFirestore(dev, uid)));
    }
  }
  if (emptyApprovals) {
    for (const app of snapshot.approvals) phase3.push(safeSeed(syncApprovalToFirestore(app, uid)));
  }
  if (emptyNotifs) {
    for (const n of snapshot.notifications.slice(0, 100)) {
      phase3.push(safeSeed(syncNotificationToFirestore(n, uid)));
    }
  }
  if (emptyPushNotifs) {
    const approvedLeave = snapshot.leaveRequests.find((lr) => lr.status === 'approved');
    const approvedEmp = approvedLeave ? empById.get(approvedLeave.employeeId) : snapshot.employees[0];
    if (approvedEmp) {
      const approvedUser = snapshot.users.find((u) => u.employeeId === approvedEmp.id);
      phase3.push(
        dispatchPushNotificationToFirestore({
          notifId: 'push_seed_leave_1',
          senderUid: uid,
          targetOwnerUid: approvedUser?.firebaseUid || approvedUser?.id || uid,
          targetEmployeeId: approvedEmp.id,
          targetEmployeeNumber: approvedEmp.employeeNumber,
          category: 'leave_decision',
          titleAr: 'تم اعتماد طلب الإجازة السنوية',
          titleEn: 'Annual Leave Request Approved',
          bodyAr: approvedLeave
            ? `تمت الموافقة على إجازتك (${approvedLeave.totalDays} أيام) من ${approvedLeave.startDate} إلى ${approvedLeave.endDate}.`
            : 'تمت الموافقة على طلب إجازتك المجدول.',
          bodyEn: approvedLeave
            ? `Your ${approvedLeave.totalDays}-day leave from ${approvedLeave.startDate} to ${approvedLeave.endDate} was approved.`
            : 'Your scheduled leave request was approved.',
          entityId: approvedLeave?.id || 'lr_1',
          statusBadge: 'approved',
          fcmDelivered: false,
        }).catch(() => {})
      );
    }
    const pendingEmp = empById.get('emp_5') || snapshot.employees[1];
    if (pendingEmp) {
      const pendingUser = snapshot.users.find((u) => u.employeeId === pendingEmp.id);
      phase3.push(
        dispatchPushNotificationToFirestore({
          notifId: 'push_seed_admin_1',
          senderUid: uid,
          targetOwnerUid: pendingUser?.firebaseUid || pendingUser?.id || uid,
          targetEmployeeId: pendingEmp.id,
          targetEmployeeNumber: pendingEmp.employeeNumber,
          category: 'system',
          titleAr: 'تعميم إداري: مراجعة كشف المناوبة والجاهزية',
          titleEn: 'Admin Alert: Shift Readiness & Roll-Call Check',
          bodyAr: 'يرجى استكمال تأكيد التحضير الميداني ومتابعة حالة الطلبات المعلقة في بوابة الخدمة الذاتية.',
          bodyEn: 'Please complete roll-call confirmation and track pending requests in the portal.',
          entityId: 'sys_seed_alert',
          statusBadge: 'ADMIN_ALERT',
          fcmDelivered: false,
        }).catch(() => {})
      );
    }
  }
  if (emptyAudits) {
    for (const a of snapshot.auditLogs.slice(0, 80)) {
      phase3.push(safeSeed(syncAuditLogToFirestore(a, uid, { checkExisting: true })));
    }
  }
  await Promise.all(phase3);
  return true;
}

export async function syncFullSnapshotToFirestore(
  snapshot: HrmsDatabaseSnapshot,
  actorUid: string,
  options?: { isAdmin?: boolean }
): Promise<{ ok: boolean; syncedDocs: number; failedDocs: number }> {
  const uid = sanitizeFirestoreId(actorUid);
  const empById = new Map(snapshot.employees.map((e) => [e.id, e]));
  let syncedDocs = 0;
  let failedDocs = 0;

  const track = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      syncedDocs += 1;
    } catch {
      failedDocs += 1;
    }
  };

  // Phase 1: Org & catalogs
  await Promise.all([
    ...snapshot.branches.map((b) => track(() => syncBranchToFirestore(b))),
    ...snapshot.departments.map((d) => track(() => syncDepartmentToFirestore(d))),
    ...(snapshot.administrativeUnits || []).map((u) => track(() => syncAdminUnitToFirestore(u))),
    ...snapshot.jobTitles.map((jt) => track(() => syncJobTitleToFirestore(jt))),
    ...snapshot.shifts.map((sh) => track(() => syncShiftToFirestore(sh))),
    ...snapshot.workLocations.map((loc) => track(() => syncWorkLocationToFirestore(loc, uid, true))),
    ...(snapshot.absenceReasons || []).map((r) => track(() => syncAbsenceReasonToFirestore(r))),
    ...snapshot.holidays.map((h) => track(() => syncHolidayToFirestore(h))),
    ...snapshot.roles.map((r) => track(() => syncRoleToFirestore(r))),
    ...snapshot.userPermissionOverrides.map((o) =>
      track(() => syncUserPermissionOverrideToFirestore(o))
    ),
    track(() => syncSystemSettingsToFirestore(snapshot.settings, uid)),
  ]);

  // Phase 2: Employees, users, roll-call sessions
  await Promise.all([
    ...snapshot.employees.map((e) => track(() => syncEmployeeToFirestore(e, uid, true))),
    ...(options?.isAdmin
      ? snapshot.users.map((u) =>
          track(() =>
            syncUserAccountToFirestore(u, empById.get(u.employeeId) || null, {
              syncAdminMarker: Boolean(u.firebaseUid),
            })
          )
        )
      : []),
    ...(snapshot.rollCallSessions || []).map((sess) =>
      track(() => syncRollCallSessionToFirestore(sess, uid))
    ),
  ]);

  // Phase 3: Dependent records & operational collections
  await Promise.all([
    ...(snapshot.rollCallRecords || []).map((rec) =>
      track(() => syncRollCallRecordToFirestore(rec, uid))
    ),
    ...snapshot.attendanceRecords.map((rec) => {
      const emp = empById.get(rec.employeeId);
      return emp ? track(() => syncAttendanceLogToFirestore(rec, emp, uid)) : Promise.resolve();
    }),
    ...snapshot.leaveBalances.map((lb) => track(() => syncLeaveBalanceToFirestore(lb))),
    ...snapshot.leaveRequests.map((lr) => {
      const emp = empById.get(lr.employeeId);
      return emp ? track(() => syncLeaveRequestToFirestore(lr, emp, uid)) : Promise.resolve();
    }),
    ...snapshot.overtimeRequests.map((ot) => track(() => syncOvertimeRequestToFirestore(ot, uid))),
    ...snapshot.advances.map((adv) => track(() => syncAdvanceToFirestore(adv, uid))),
    ...snapshot.payrollRuns.map((run) => track(() => syncPayrollRunToFirestore(run))),
    ...snapshot.attendanceDevices.map((dev) =>
      track(() => syncAttendanceDeviceToFirestore(dev, uid))
    ),
    ...snapshot.approvals.map((app) => track(() => syncApprovalToFirestore(app, uid))),
    ...snapshot.notifications.slice(0, 100).map((n) =>
      track(() => syncNotificationToFirestore(n, uid))
    ),
    ...snapshot.auditLogs
      .slice(0, 100)
      .map((a) => track(() => syncAuditLogToFirestore(a, uid, { checkExisting: true }))),
  ]);

  return {
    ok: syncedDocs > 0 && failedDocs === 0,
    syncedDocs,
    failedDocs,
  };
}

// =========================================================================
// Central Cloud Backups & Non-Destructive Merge Restore (/system_backups)
// =========================================================================

export function computeBackupChecksum(payloadJson: string): string {
  // Deterministic dual-32bit FNV-1a checksum in hex (browser & Node safe, synchronous)
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < payloadJson.length; i++) {
    const code = payloadJson.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `fnv64_${part1}${part2}`;
}

export function buildCompactBackupPayload(snapshot: HrmsDatabaseSnapshot): {
  payloadJson: string;
  recordCounts: Record<string, number>;
  checksum: string;
  sizeBytes: number;
} {
  const MAX_BACKUP_BYTES = 850000;
  const stripInlineImage = (url?: string) =>
    url && url.startsWith('data:image/') ? '' : url;

  const baseCopy: HrmsDatabaseSnapshot = {
    ...snapshot,
    employees: snapshot.employees.map((e) => ({
      ...e,
      photoUrl: stripInlineImage(e.photoUrl),
    })),
    attendancePhotos: snapshot.attendancePhotos.map((p) => ({
      ...p,
      imageUrl: p.imageUrl.startsWith('data:image/') ? '[stripped_inline_image]' : p.imageUrl,
    })),
    sessions: [],
    otpVerifications: [],
    loginAttempts: snapshot.loginAttempts.slice(0, 40),
    notifications: snapshot.notifications.slice(0, 80),
    auditLogs: snapshot.auditLogs.slice(0, 120),
  };

  let payloadJson = JSON.stringify(baseCopy);
  const measureBytes = (str: string) => new TextEncoder().encode(str).length;

  if (measureBytes(payloadJson) > MAX_BACKUP_BYTES) {
    const trimmed: HrmsDatabaseSnapshot = {
      ...baseCopy,
      notifications: baseCopy.notifications.slice(0, 25),
      auditLogs: baseCopy.auditLogs.slice(0, 40),
      attendanceRecords: baseCopy.attendanceRecords.slice(0, 500),
      rollCallRecords: (baseCopy.rollCallRecords || []).slice(0, 600),
      attendancePhotos: [],
    };
    payloadJson = JSON.stringify(trimmed);
  }

  if (measureBytes(payloadJson) > MAX_BACKUP_BYTES) {
    const coreOnly: HrmsDatabaseSnapshot = {
      ...baseCopy,
      notifications: [],
      auditLogs: [],
      attendancePhotos: [],
      loginAttempts: [],
      attendanceRecords: baseCopy.attendanceRecords.slice(0, 200),
      rollCallRecords: (baseCopy.rollCallRecords || []).slice(0, 250),
    };
    payloadJson = JSON.stringify(coreOnly);
  }

  const parsedFinal = JSON.parse(payloadJson) as HrmsDatabaseSnapshot;
  const recordCounts: Record<string, number> = {
    branches: parsedFinal.branches.length,
    departments: parsedFinal.departments.length,
    administrativeUnits: (parsedFinal.administrativeUnits || []).length,
    workLocations: parsedFinal.workLocations.length,
    employees: parsedFinal.employees.length,
    users: parsedFinal.users.length,
    rollCallSessions: (parsedFinal.rollCallSessions || []).length,
    rollCallRecords: (parsedFinal.rollCallRecords || []).length,
    attendanceRecords: parsedFinal.attendanceRecords.length,
    leaveRequests: parsedFinal.leaveRequests.length,
    payrollRuns: parsedFinal.payrollRuns.length,
    auditLogs: parsedFinal.auditLogs.length,
  };

  const sizeBytes = measureBytes(payloadJson);
  const checksum = computeBackupChecksum(payloadJson);

  return { payloadJson, recordCounts, checksum, sizeBytes };
}

export async function createSystemBackupInFirestore(params: {
  snapshot: HrmsDatabaseSnapshot;
  actorUid: string;
  actorName: string;
  label: string;
  triggerType: 'manual' | 'auto' | 'pre_restore';
}): Promise<SystemBackupRecord> {
  const backupId = `bkp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const { payloadJson, recordCounts, checksum, sizeBytes } = buildCompactBackupPayload(
    params.snapshot
  );
  const recordCountsJson = JSON.stringify(recordCounts).slice(0, 4096);
  const cleanLabel = (params.label || `Backup ${new Date().toISOString().slice(0, 16)}`).slice(0, 180);
  const cleanName = (params.actorName || 'System Admin').slice(0, 140);
  const appVersion = `v${params.snapshot.version || 1}`;
  const createdAt = new Date().toISOString();

  try {
    await setDoc(doc(firestoreDb, 'system_backups', backupId), {
      backupId,
      label: cleanLabel,
      triggerType: params.triggerType,
      createdByUid: params.actorUid.trim(),
      createdByName: cleanName,
      recordCountsJson,
      payloadJson,
      checksum,
      sizeBytes,
      appVersion,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `system_backups/${backupId}`);
  }

  return {
    id: backupId,
    label: cleanLabel,
    triggerType: params.triggerType,
    createdByUid: params.actorUid.trim(),
    createdByName: cleanName,
    recordCounts,
    checksum,
    sizeBytes,
    appVersion,
    createdAt,
    payloadJson,
  };
}

export async function fetchSystemBackupsFromFirestore(
  maxItems = 25
): Promise<SystemBackupRecord[]> {
  try {
    const q = query(
      collection(firestoreDb, 'system_backups'),
      orderBy('createdAt', 'desc'),
      limit(Math.max(1, Math.min(50, maxItems)))
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      let recordCounts: Record<string, number> = {};
      if (typeof data.recordCountsJson === 'string') {
        try {
          recordCounts = JSON.parse(data.recordCountsJson) as Record<string, number>;
        } catch {
          recordCounts = {};
        }
      }
      const createdRaw = data.createdAt;
      const createdAt =
        createdRaw && typeof createdRaw.toDate === 'function'
          ? createdRaw.toDate().toISOString()
          : typeof data.createdAt === 'string'
          ? data.createdAt
          : new Date().toISOString();
      return {
        id: String(data.backupId || d.id),
        label: String(data.label || 'Backup'),
        triggerType:
          data.triggerType === 'auto' || data.triggerType === 'pre_restore'
            ? data.triggerType
            : 'manual',
        createdByUid: String(data.createdByUid || ''),
        createdByName: String(data.createdByName || 'Admin'),
        recordCounts,
        checksum: String(data.checksum || ''),
        sizeBytes: Number(data.sizeBytes || 0),
        appVersion: String(data.appVersion || 'v1'),
        createdAt,
        payloadJson: typeof data.payloadJson === 'string' ? data.payloadJson : undefined,
      } satisfies SystemBackupRecord;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'system_backups');
  }
}

export function previewSystemBackupRestore(
  backup: SystemBackupRecord,
  currentDb: HrmsDatabaseSnapshot
): RestorePreviewSummary {
  const payloadJson = backup.payloadJson || '';
  const checksumValid = Boolean(
    payloadJson && backup.checksum && computeBackupChecksum(payloadJson) === backup.checksum
  );

  let parsed: Partial<HrmsDatabaseSnapshot> = {};
  if (payloadJson) {
    try {
      parsed = JSON.parse(payloadJson) as Partial<HrmsDatabaseSnapshot>;
    } catch {
      parsed = {};
    }
  }

  const countMerge = <T extends { id: string }>(
    backupItems: T[] | undefined,
    currentItems: T[] | undefined
  ) => {
    const list = Array.isArray(backupItems) ? backupItems : [];
    const currentSet = new Set((currentItems || []).map((x) => x.id));
    let netNew = 0;
    let updated = 0;
    for (const item of list) {
      if (currentSet.has(item.id)) updated += 1;
      else netNew += 1;
    }
    return { inBackup: list.length, netNew, updated };
  };

  const countsByCollection = {
    branches: countMerge(parsed.branches, currentDb.branches),
    departments: countMerge(parsed.departments, currentDb.departments),
    administrativeUnits: countMerge(parsed.administrativeUnits, currentDb.administrativeUnits),
    workLocations: countMerge(parsed.workLocations, currentDb.workLocations),
    employees: countMerge(parsed.employees, currentDb.employees),
    rollCallSessions: countMerge(parsed.rollCallSessions, currentDb.rollCallSessions),
    rollCallRecords: countMerge(parsed.rollCallRecords, currentDb.rollCallRecords),
    attendanceRecords: countMerge(parsed.attendanceRecords, currentDb.attendanceRecords),
    leaveRequests: countMerge(parsed.leaveRequests, currentDb.leaveRequests),
    payrollRuns: countMerge(parsed.payrollRuns, currentDb.payrollRuns),
  };

  const totalRecordsInBackup = Object.values(countsByCollection).reduce(
    (sum, c) => sum + c.inBackup,
    0
  );

  return {
    backupId: backup.id,
    label: backup.label,
    createdAt: backup.createdAt,
    checksumValid,
    countsByCollection,
    totalRecordsInBackup,
  };
}

export function mergeBackupIntoSnapshot(
  currentDb: HrmsDatabaseSnapshot,
  backupSnapshot: HrmsDatabaseSnapshot
): HrmsDatabaseSnapshot {
  const mergeById = <T extends { id: string }>(current: T[] = [], incoming: T[] = []): T[] => {
    const map = new Map<string, T>();
    for (const item of current) map.set(item.id, item);
    for (const item of incoming) map.set(item.id, item);
    return Array.from(map.values());
  };

  return {
    ...currentDb,
    updatedAt: new Date().toISOString(),
    settings: { ...currentDb.settings, ...backupSnapshot.settings },
    roles: mergeById(currentDb.roles, backupSnapshot.roles),
    branches: mergeById(currentDb.branches, backupSnapshot.branches),
    departments: mergeById(currentDb.departments, backupSnapshot.departments),
    administrativeUnits: mergeById(
      currentDb.administrativeUnits || [],
      backupSnapshot.administrativeUnits || []
    ),
    jobTitles: mergeById(currentDb.jobTitles, backupSnapshot.jobTitles),
    workLocations: mergeById(currentDb.workLocations, backupSnapshot.workLocations),
    shifts: mergeById(currentDb.shifts, backupSnapshot.shifts),
    employees: mergeById(currentDb.employees, backupSnapshot.employees),
    absenceReasons: mergeById(currentDb.absenceReasons || [], backupSnapshot.absenceReasons || []),
    holidays: mergeById(currentDb.holidays, backupSnapshot.holidays),
    leaveBalances: mergeById(currentDb.leaveBalances, backupSnapshot.leaveBalances),
    leaveRequests: mergeById(currentDb.leaveRequests, backupSnapshot.leaveRequests),
    overtimeRequests: mergeById(currentDb.overtimeRequests, backupSnapshot.overtimeRequests),
    advances: mergeById(currentDb.advances, backupSnapshot.advances),
    payrollRuns: mergeById(currentDb.payrollRuns, backupSnapshot.payrollRuns),
    attendanceDevices: mergeById(currentDb.attendanceDevices, backupSnapshot.attendanceDevices),
    attendanceRecords: mergeById(currentDb.attendanceRecords, backupSnapshot.attendanceRecords),
    rollCallSessions: mergeById(
      currentDb.rollCallSessions || [],
      backupSnapshot.rollCallSessions || []
    ),
    rollCallRecords: mergeById(
      currentDb.rollCallRecords || [],
      backupSnapshot.rollCallRecords || []
    ),
    approvals: mergeById(currentDb.approvals, backupSnapshot.approvals),
  };
}

