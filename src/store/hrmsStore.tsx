import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ConfirmationResult,
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  linkWithCredential,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
  User,
} from 'firebase/auth';
import {
  createSeedSnapshot,
  DEFAULT_ABSENCE_REASONS,
  DEFAULT_ADMINISTRATIVE_UNITS,
  DEFAULT_PERIOD_SCHEDULES,
  DEFAULT_ROLES,
  MODULES_META,
} from '../data/seedData';
import {
  clearRecaptchaVerifier,
  createRecaptchaVerifier,
  firebaseAuth,
  getIndexedDbPersistenceStatus,
  googleProvider,
  indexedDbPersistenceReady,
  testConnection,
} from '../firebase/client';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  buildCompactBackupPayload,
  commitAutoRegistrationFirestoreTransaction,
  completeOwnOnboardingInFirestore,
  computeBackupChecksum,
  createSystemBackupInFirestore,
  deactivateFcmTokenInFirestore,
  deleteAdminUnitFromFirestore,
  deleteBranchFromFirestore,
  deleteDepartmentFromFirestore,
  deleteEmployeeFromFirestore,
  deleteRollCallRecordFromFirestore,
  deleteRollCallSessionFromFirestore,
  deleteUserPermissionOverrideFromFirestore,
  deleteWorkLocationFromFirestore,
  dispatchPushNotificationToFirestore,
  ensureFirebaseUserDocuments,
  fetchOwnUserProfileFromFirestore,
  fetchRemoteRollCallSessionLock,
  fetchSystemBackupsFromFirestore,
  markNotificationDocReadInFirestore,
  markPushNotificationState,
  mergeBackupIntoSnapshot,
  previewSystemBackupRestore,
  provisionFirebaseEmailAccount,
  RemoteUserRecord,
  restoreAdminUnitInFirestore,
  restoreBranchInFirestore,
  restoreDepartmentInFirestore,
  restoreEmployeeInFirestore,
  restoreWorkLocationInFirestore,
  sanitizeFirestoreId,
  saveFcmTokenToFirestore,
  seedAllCollectionsIfAdmin,
  seedEmployeesIfAdmin,
  softDeleteAdminUnitInFirestore,
  softDeleteBranchInFirestore,
  softDeleteDepartmentInFirestore,
  softDeleteEmployeeInFirestore,
  softDeleteWorkLocationInFirestore,
  subscribeToFirebaseCollections,
  syncAbsenceReasonToFirestore,
  syncAdminUnitToFirestore,
  syncAdvanceToFirestore,
  syncApprovalToFirestore,
  syncAttendanceDeviceToFirestore,
  syncAttendanceLogToFirestore,
  syncAttendanceStatusToFirestore,
  syncAuditLogToFirestore,
  syncBiometricCredentialToFirestore,
  syncBranchToFirestore,
  syncDepartmentToFirestore,
  syncEmployeeToFirestore,
  syncFullSnapshotToFirestore,
  syncHolidayToFirestore,
  syncJobTitleToFirestore,
  syncLeaveBalanceToFirestore,
  syncLeaveDecisionToFirestore,
  syncLeaveRequestToFirestore,
  syncNotificationToFirestore,
  syncOvertimeRequestToFirestore,
  syncPayrollRunToFirestore,
  syncRoleToFirestore,
  syncRollCallRecordToFirestore,
  syncRollCallSessionToFirestore,
  syncShiftToFirestore,
  syncSystemSettingsToFirestore,
  syncUserAccountToFirestore,
  syncUserPermissionOverrideToFirestore,
  syncWorkLocationToFirestore,
  updateBiometricCredentialInFirestore,
} from '../firebase/hrmsSync';
import {
  detectPushPlatform,
  getNotificationPermissionState,
  isFcmBrowserSupported,
  requestFcmDeviceToken,
  revokeFcmDeviceToken,
  subscribeForegroundFcmMessages,
  triggerSystemNotification,
} from '../firebase/messaging';
import {
  convertProfilePhotoToDataUrl,
  deleteEmployeeProfilePhoto,
  mapFirebaseStorageError,
  uploadAttendanceSelfie,
  uploadEmployeeProfilePhoto,
  validateProfilePhotoFile,
} from '../firebase/storage';
import {
  applyOnboardingCompletion,
  OnboardingCompletionInput,
  resolveProfileCompletedFlag,
  validateOnboardingSubmission,
} from '../utils/onboardingHelpers';
import {
  AbsenceReason,
  AdministrativeUnit,
  ApprovalRequest,
  AttendanceDevice,
  AttendancePhoto,
  AttendanceRecord,
  AttendanceStatus,
  AuditLogEntry,
  AuthMethod,
  BiometricCredential,
  BiometricStepUpGrant,
  Branch,
  DbConfigState,
  Department,
  DeviceApprovalStatus,
  Employee,
  EmployeeAdvance,
  EmployeeStatus,
  FaceMatchStatus,
  FcmDeviceTokenRecord,
  FirebaseSyncStats,
  Holiday,
  HrmsDatabaseSnapshot,
  LeaveRequest,
  LivePushToast,
  ModuleKey,
  NotificationItem,
  OfflineRollCallMutation,
  OtpVerification,
  OverrideEffect,
  OvertimeRequest,
  PayrollItem,
  PayrollRun,
  PendingCloudOp,
  PeriodScheduleConfig,
  PermissionAction,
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
  SendNotificationParams,
  SensitiveHrAction,
  Shift,
  StorageDriver,
  SystemBackupRecord,
  SystemSettings,
  UserAccount,
  UserSession,
  WorkLocation,
} from '../types/hrms';
import {
  removePendingCloudOpByDedupeKey,
  replayPendingCloudOps,
  restoreSoftDeletedEntityInSnapshot,
  sanitizeSnapshotForLogout,
  SoftDeletableEntityType,
  softDeleteEmployeesInSnapshot,
  upsertPendingCloudOp,
} from '../utils/cloudSyncEngine';

export function isNotificationVisibleToUser(
  n: NotificationItem,
  user: UserAccount | null,
  employee: Employee | null
): boolean {
  if (n.userId === 'all') return true;
  if (user && (n.userId === user.id || (user.firebaseUid && n.userId === user.firebaseUid))) {
    return true;
  }
  if (employee && n.employeeId === employee.id) return true;
  return false;
}
import {
  enrollDeviceBiometricCredential,
  verifyDeviceBiometricCredential,
} from '../utils/biometricAuth';
import {
  generateSixDigitOtp,
  generateTokenHex,
  hashPassword,
  hmacOtpHash,
} from '../utils/crypto';
import { haversineDistanceMeters } from '../utils/haversine';
import { enumerateDates } from '../utils/leaveConflicts';
import {
  canAccessEmployeeRecord,
  extractSuggestedNameFromEmail,
  getHrCapabilities,
  HrCapabilities,
  isFullAuthorityRole,
  isRegularEmployeeRole,
  isScopedLeadershipRole,
} from '../utils/rbac';
import {
  applyApprovedLeaveToRollCallRecords,
  buildRecordDeterministicId,
  buildSessionDeterministicId,
  canApproveOrCloseRollCall,
  canDuplicateSessionOverride,
  canExceptionalOverride,
  canReviewRollCall,
  evaluateOfflineMutationConflict,
  filterScopedEmployees,
  getPeriodSchedule,
  harmonizeRollCallRecordWithEmployee,
  isDateWithinRange,
  validateSessionApproval,
} from '../utils/rollCallEngine';

const STORAGE_KEY = 'ef3_hrms_snapshot_v1';
const SESSION_KEY = 'ef3_hrms_active_session_v1';
const PENDING_CLOUD_OPS_KEY = 'ef3_pending_cloud_ops_v1';
const LAST_AUTO_BACKUP_KEY = 'ef3_last_auto_backup_v1';

export interface SimulatedOtpMessage {
  id: string;
  target: string;
  channel: 'whatsapp' | 'email';
  purpose: string;
  code: string;
  createdAt: string;
  expiresAt: string;
}

export interface BiometricStepUpChallengeRequest {
  action: SensitiveHrAction;
  titleAr: string;
  titleEn: string;
  descriptionAr: string;
  descriptionEn: string;
  forceFresh?: boolean;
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

interface ActionResult {
  ok: boolean;
  messageAr: string;
  messageEn: string;
  data?: unknown;
}

interface HrmsContextValue {
  ready: boolean;
  db: HrmsDatabaseSnapshot;
  currentUser: UserAccount | null;
  currentEmployee: Employee | null;
  currentSession: UserSession | null;
  simulatedOtps: SimulatedOtpMessage[];
  clearSimulatedOtps: () => void;
  firebaseSyncStats: FirebaseSyncStats;
  fcmTokens: FcmDeviceTokenRecord[];
  pushNotifications: PushNotificationRecord[];
  livePushToast: LivePushToast | null;
  dismissLivePushToast: () => void;
  enableFcmNotifications: (vapidKeyOverride?: string) => Promise<ActionResult>;
  disableFcmNotifications: () => Promise<ActionResult>;
  sendTestFcmNotification: () => Promise<ActionResult>;

  // RBAC
  hasPermission: (module: ModuleKey, action?: PermissionAction, user?: UserAccount | null) => boolean;
  getEffectivePermissions: (user: UserAccount) => Record<ModuleKey, PermissionAction[]>;
  hrCapabilities: HrCapabilities;
  recordSecurityAudit: (params: {
    action: string;
    entity: string;
    entityId: string;
    outcome: 'allowed' | 'denied';
    detailsAr: string;
    detailsEn: string;
    changesSummary?: string;
  }) => void;

  // Auth & OTP
  loginWithPassword: (identifier: string, password: string) => Promise<ActionResult>;
  loginWithGoogleFirebase: () => Promise<ActionResult>;
  loginWithEmailFirebase: (email: string, password: string) => Promise<ActionResult>;
  registerWithEmailFirebase: (params: {
    employeeNumber: string;
    fullName: string;
    email: string;
    password: string;
  }) => Promise<ActionResult>;
  requestAutoRegisterOtp: (email: string) => Promise<
    ActionResult & { normalizedEmail?: string; expiresInSeconds?: number }
  >;
  verifyAutoRegisterOtp: (
    email: string,
    otpCode: string
  ) => Promise<
    ActionResult & {
      reasonCode?: string;
      verificationToken?: string;
      employeeProfile?: OfficialEmployeeProfileDto;
    }
  >;
  completeAutoRegistration: (params: {
    email: string;
    password: string;
    verificationToken: string;
    officialProfile: OfficialEmployeeProfileDto;
  }) => Promise<ActionResult & { reasonCode?: string }>;
  refreshServerUsersForLog: () => Promise<void>;
  sendFirebasePasswordReset: (email: string) => Promise<ActionResult>;
  sendPhoneOtpFirebase: (phoneNumber: string, recaptchaContainerId: string) => Promise<ActionResult>;
  verifyPhoneOtpFirebase: (code: string) => Promise<ActionResult>;
  resendFirebaseVerification: () => Promise<ActionResult>;
  refreshFirebaseEmailVerification: () => Promise<ActionResult>;
  requestOtp: (
    target: string,
    channel: 'whatsapp' | 'email',
    purpose: 'login' | 'register' | 'reset_password' | 'verify_channel'
  ) => Promise<ActionResult>;
  loginWithOtp: (target: string, channel: 'whatsapp' | 'email', code: string) => Promise<ActionResult>;
  enrollBiometricLogin: (
    allowSimulatedFallback?: boolean
  ) => Promise<ActionResult & { needsFallbackConsent?: boolean }>;
  loginWithBiometric: (credentialRecordId?: string) => Promise<ActionResult>;
  revokeBiometricCredential: (credRecordId: string) => Promise<ActionResult>;
  biometricStepUpGrant: BiometricStepUpGrant | null;
  isBiometricStepUpUnlocked: boolean;
  biometricStepUpSecondsLeft: number;
  pendingBiometricChallenge: BiometricStepUpChallengeRequest | null;
  requestBiometricStepUp: (challenge: BiometricStepUpChallengeRequest) => Promise<boolean>;
  completeBiometricStepUpChallenge: (options?: {
    preferredRecordId?: string;
    enrollIfMissing?: boolean;
    allowSimulatedFallback?: boolean;
  }) => Promise<ActionResult & { needsFallbackConsent?: boolean }>;
  cancelBiometricStepUpChallenge: () => void;
  lockBiometricStepUp: () => void;
  registerAccount: (params: {
    employeeNumber: string;
    username: string;
    email: string;
    phone: string;
    password: string;
    otpCode: string;
  }) => Promise<ActionResult>;
  resetPasswordWithOtp: (params: {
    target: string;
    channel: 'whatsapp' | 'email';
    otpCode: string;
    newPassword: string;
  }) => Promise<ActionResult>;
  changeOwnPassword: (currentPassword: string, newPassword: string) => Promise<ActionResult>;
  completeFirstTimeOnboarding: (params: OnboardingCompletionInput) => Promise<ActionResult>;
  logout: () => void;
  revokeAllSessionsForUser: (userId: string) => void;

  // Profile
  updateOwnProfile: (phone: string, email: string) => ActionResult;
  verifyOwnChannelOtp: (channel: 'whatsapp' | 'email', target: string, code: string) => Promise<ActionResult>;
  toggleTrustedDevice: (deviceId: string) => void;
  uploadOwnProfilePhoto: (file: File, onProgress?: (percent: number) => void) => Promise<ActionResult>;
  removeOwnProfilePhoto: () => Promise<ActionResult>;

  // Attendance
  punchSelf: (params: {
    workLocationId: string;
    punchType: PunchType;
    latitude: number;
    longitude: number;
    accuracyMeters: number;
    selfieDataUrl?: string;
    faceMatchStatus?: FaceMatchStatus;
    faceMatchScore?: number;
  }) => ActionResult;
  punchBatchSupervisor: (params: {
    workLocationId: string;
    punchType: PunchType;
    supervisorLat: number;
    supervisorLng: number;
    accuracyMeters: number;
    employeeIds: string[];
  }) => ActionResult;
  updateAttendanceStatus: (
    recordId: string,
    status: AttendanceStatus,
    reasonAr?: string,
    reasonEn?: string
  ) => ActionResult;

  // Org & Workforce
  addEmployee: (emp: Omit<Employee, 'id'>, idOverride?: string) => ActionResult;
  updateEmployee: (employeeId: string, updated: Omit<Employee, 'id'>) => ActionResult;
  deleteEmployees: (employeeIds: string[]) => ActionResult;
  uploadEmployeePhoto: (
    employeeId: string,
    file: File,
    onProgress?: (percent: number) => void
  ) => Promise<ActionResult>;
  removeEmployeePhoto: (employeeId: string) => Promise<ActionResult>;
  updateEmployeeStatus: (employeeId: string, status: EmployeeStatus) => void;
  addBranch: (branch: Omit<Branch, 'id'>) => ActionResult;
  updateBranch: (id: string, updated: Omit<Branch, 'id'>) => ActionResult;
  deleteBranch: (id: string, reassignToBranchId?: string) => ActionResult;
  addDepartment: (dept: Omit<Department, 'id'>) => ActionResult;
  updateDepartment: (id: string, updated: Omit<Department, 'id'>) => ActionResult;
  deleteDepartment: (id: string, reassignToDepartmentId?: string) => ActionResult;
  addWorkLocation: (loc: Omit<WorkLocation, 'id'>) => ActionResult;
  updateWorkLocation: (id: string, updated: Omit<WorkLocation, 'id'>) => ActionResult;
  deleteWorkLocation: (id: string, reassignToLocationId?: string) => ActionResult;
  addShift: (shift: Omit<Shift, 'id'>) => ActionResult;
  updateDeviceStatus: (deviceId: string, status: DeviceApprovalStatus) => void;
  registerFieldDevice: (employeeId: string, deviceModel: string, osVersion: string) => ActionResult;

  // Leaves, Holidays, Overtime, Payroll, Advances, Approvals
  submitLeaveRequest: (params: {
    employeeId: string;
    leaveTypeId: string;
    startDate: string;
    endDate: string;
    reason: string;
  }) => ActionResult;
  addHoliday: (holiday: Omit<Holiday, 'id'>) => ActionResult;
  submitOvertimeRequest: (params: {
    employeeId: string;
    workDate: string;
    hours: number;
    multiplier: number;
    reason: string;
  }) => ActionResult;
  submitAdvanceRequest: (params: {
    employeeId: string;
    amount: number;
    installmentsCount: number;
    reason: string;
  }) => ActionResult;
  generatePayrollRun: (month: string) => ActionResult;
  approveAndPayPayroll: (payrollId: string) => ActionResult;
  decideApproval: (approvalId: string, decision: 'approved' | 'rejected', note?: string) => ActionResult;

  // Accounts & Roles Governance
  createUserAccount: (params: {
    employeeId: string;
    username: string;
    email: string;
    phone: string;
    password: string;
    roleCode: RoleCode;
    mustChangePassword: boolean;
    employeeOverride?: Employee;
  }) => Promise<ActionResult>;
  toggleUserActive: (userId: string) => ActionResult;
  toggleUserLock: (userId: string) => ActionResult;
  changeUserRole: (userId: string, roleCode: RoleCode) => void;
  setUserPermissionOverride: (
    userId: string,
    module: ModuleKey,
    action: PermissionAction,
    effect: OverrideEffect
  ) => void;
  createCustomRole: (params: {
    code: string;
    nameAr: string;
    nameEn: string;
    descriptionAr: string;
    descriptionEn: string;
  }) => ActionResult;
  toggleRolePermission: (roleId: string, module: ModuleKey, action: PermissionAction) => void;

  // Notifications, Settings & DB
  sendCustomNotification: (params: SendNotificationParams) => ActionResult;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  updateSettings: (partial: Partial<SystemSettings>) => void;
  updateDbConfig: (partial: Partial<DbConfigState>) => void;
  testDbConnection: () => Promise<ActionResult>;
  syncAllToCloudNow: () => Promise<ActionResult>;
  exportSnapshotJson: () => string;
  importSnapshotJson: (rawJson: string) => ActionResult;
  resetToFactorySeed: () => Promise<void>;

  // Daily 3-Period Roll-Call, Hierarchy, Excel & Offline Queue
  isOnline: boolean;
  pendingSyncCount: number;
  conflictSyncCount: number;
  syncOfflineQueueNow: () => Promise<ActionResult>;
  createRollCallSession: (params: {
    attendanceDate: string;
    period: RollCallPeriod;
    siteId: string;
    departmentId?: string;
    unitId?: string;
    duplicateOverrideReason?: string;
  }) => ActionResult;
  saveRollCallRecordsDraft: (params: {
    sessionId: string;
    updates: Array<{
      employeeId: string;
      status: RollCallStatus;
      absenceReasonId?: string;
      notes?: string;
      medicalNotes?: string;
    }>;
  }) => ActionResult;
  bulkMarkRollCallStatus: (params: {
    sessionId: string;
    employeeIds: string[];
    status: RollCallStatus;
    absenceReasonId?: string;
    notes?: string;
  }) => ActionResult;
  submitRollCallSession: (sessionId: string) => ActionResult;
  startReviewRollCallSession: (sessionId: string) => ActionResult;
  approveRollCallSession: (sessionId: string) => ActionResult;
  rejectRollCallSession: (sessionId: string, reason: string) => ActionResult;
  closeRollCallSession: (sessionId: string) => ActionResult;
  exceptionalEditClosedRecord: (params: {
    recordId: string;
    newStatus: RollCallStatus;
    newNotes?: string;
    newMedicalNotes?: string;
    absenceReasonId?: string;
    reason: string;
  }) => ActionResult;
  syncSessionPersonnelFromEmployees: (sessionId: string) => ActionResult;
  removeRecordFromDraftSession: (sessionId: string, employeeId: string) => ActionResult;
  deleteRollCallSession: (sessionId: string) => ActionResult;
  updatePeriodSchedules: (schedules: PeriodScheduleConfig[]) => ActionResult;
  addAbsenceReason: (reason: Omit<AbsenceReason, 'id'>) => ActionResult;
  toggleAbsenceReason: (reasonId: string) => void;
  addAdministrativeUnit: (unit: Omit<AdministrativeUnit, 'id'>) => ActionResult;
  updateAdministrativeUnit: (id: string, updated: Omit<AdministrativeUnit, 'id'>) => ActionResult;
  deleteAdministrativeUnit: (unitId: string) => ActionResult;
  assignEmployeesHierarchyPath: (params: {
    employeeIds: string[];
    branchId: string;
    departmentId: string;
    unitId?: string;
    workLocationId: string;
    syncOpenRollCall?: boolean;
  }) => ActionResult;
  importEmployeesBulk: (
    items: Array<Omit<Employee, 'id'>>,
    sourceFilename: string,
    options?: { syncToSessionId?: string }
  ) => ActionResult;
  updateUserScope: (
    userId: string,
    assignedDepartmentId?: string,
    assignedSiteId?: string,
    assignedUnitId?: string
  ) => ActionResult;
  approvePendingRegistration: (userId: string, decision: 'approve' | 'reject') => ActionResult;

  // Central Cloud Mutation Queue, Soft Delete Archive Restore & Backups
  pendingCloudOps: PendingCloudOp[];
  pendingCloudMutationsCount: number;
  failedCloudMutationsCount: number;
  lastSyncError: string | null;
  retryFailedCloudWrites: () => Promise<ActionResult>;
  dismissSyncError: () => void;
  restoreSoftDeletedRecord: (entityType: SoftDeletableEntityType, id: string) => ActionResult;
  cloudBackups: SystemBackupRecord[];
  cloudBackupsLoading: boolean;
  canManageCloudBackups: boolean;
  loadCloudBackups: () => Promise<ActionResult>;
  createCloudBackup: (
    label: string,
    triggerType?: 'manual' | 'auto' | 'pre_restore'
  ) => Promise<ActionResult>;
  previewCloudBackupRestore: (
    backupId: string
  ) => ActionResult & { preview?: RestorePreviewSummary };
  restoreCloudBackup: (backupId: string) => Promise<ActionResult>;
}

const HrmsContext = createContext<HrmsContextValue | null>(null);

export const HrmsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [ready, setReady] = useState(false);
  const [db, setDb] = useState<HrmsDatabaseSnapshot | null>(null);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(SESSION_KEY);
    } catch {
      return null;
    }
  });
  const [simulatedOtps, setSimulatedOtps] = useState<SimulatedOtpMessage[]>([]);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const phoneConfirmationRef = useRef<ConfirmationResult | null>(null);
  const [fcmTokens, setFcmTokens] = useState<FcmDeviceTokenRecord[]>([]);
  const [pushNotifications, setPushNotifications] = useState<PushNotificationRecord[]>([]);
  const [livePushToast, setLivePushToast] = useState<LivePushToast | null>(null);
  const seenPushIdsRef = useRef<Set<string> | null>(null);
  const syncedAuditIdsRef = useRef<Set<string> | null>(null);
  const cloudInitialSeedUidRef = useRef<string | null>(null);
  const fcmAutoRegisteredKeyRef = useRef<string | null>(null);
  const suppressAutoMeSyncRef = useRef<boolean>(false);
  const currentEmpRef = useRef<Employee | null>(null);
  const dbSettingsRef = useRef<SystemSettings | null>(null);
  const [biometricStepUpGrant, setBiometricStepUpGrant] = useState<BiometricStepUpGrant | null>(null);
  const [biometricNowTick, setBiometricNowTick] = useState<number>(() => Date.now());
  const [pendingBiometricChallenge, setPendingBiometricChallenge] =
    useState<BiometricStepUpChallengeRequest | null>(null);
  const biometricChallengeResolverRef = useRef<((ok: boolean) => void) | null>(null);
  const [firebaseSyncStats, setFirebaseSyncStats] = useState<FirebaseSyncStats>({
    authReady: false,
    connected: false,
    uid: null,
    email: null,
    phoneNumber: null,
    emailVerified: false,
    isAdmin: false,
    employeesCount: 0,
    employeePhotosCount: 0,
    locationsCount: 0,
    attendanceCount: 0,
    leavesCount: 0,
    fcmSupported: false,
    fcmPermission: getNotificationPermissionState(),
    fcmCurrentToken: (() => {
      try {
        return localStorage.getItem('ef3_fcm_token');
      } catch {
        return null;
      }
    })(),
    fcmTokensCount: 0,
    pushNotificationsCount: 0,
    usersCount: 0,
    indexedDbEnabled: getIndexedDbPersistenceStatus().enabled,
    indexedDbMode: getIndexedDbPersistenceStatus().mode,
    cacheFromLocal: false,
    hasPendingWrites: false,
    lastSyncedAt: getIndexedDbPersistenceStatus().lastSyncedAt,
    pendingCloudMutationsCount: 0,
    failedCloudMutationsCount: 0,
    lastSyncError: null,
  });

  const [pendingCloudOps, setPendingCloudOps] = useState<PendingCloudOp[]>(() => {
    try {
      const raw = localStorage.getItem(PENDING_CLOUD_OPS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as PendingCloudOp[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);
  const [cloudBackups, setCloudBackups] = useState<SystemBackupRecord[]>([]);
  const [cloudBackupsLoading, setCloudBackupsLoading] = useState<boolean>(false);

  const dbRef = useRef<HrmsDatabaseSnapshot | null>(null);
  const firebaseUserRef = useRef<User | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const isOnlineRef = useRef<boolean>(isOnline);

  useEffect(() => {
    dbRef.current = db;
  }, [db]);

  useEffect(() => {
    firebaseUserRef.current = firebaseUser;
  }, [firebaseUser]);

  useEffect(() => {
    isOnlineRef.current = isOnline;
  }, [isOnline]);

  useEffect(() => {
    try {
      localStorage.setItem(PENDING_CLOUD_OPS_KEY, JSON.stringify(pendingCloudOps));
    } catch {
      // ignore storage quota errors
    }
    const pendingCount = pendingCloudOps.filter((op) => op.status === 'pending').length;
    const failedCount = pendingCloudOps.filter((op) => op.status === 'failed').length;
    setFirebaseSyncStats((prev) => ({
      ...prev,
      pendingCloudMutationsCount: pendingCount,
      failedCloudMutationsCount: failedCount,
      lastSyncError,
    }));
  }, [pendingCloudOps, lastSyncError]);

  const dismissSyncError = useCallback(() => {
    setLastSyncError(null);
  }, []);

  const trackCloudWrite = useCallback(
    async (
      opSpec: {
        dedupeKey: string;
        opType: PendingCloudOp['opType'];
        collection: string;
        entityId: string;
        payload?: Record<string, unknown>;
      },
      asyncFn: () => Promise<void | boolean>
    ): Promise<boolean> => {
      const activeFbUser = firebaseUserRef.current || firebaseAuth.currentUser;
      const online =
        isOnlineRef.current && (typeof navigator === 'undefined' ? true : navigator.onLine);

      if (!online || !activeFbUser) {
        setPendingCloudOps((prev) =>
          upsertPendingCloudOp(prev, {
            dedupeKey: opSpec.dedupeKey,
            opType: opSpec.opType,
            collection: opSpec.collection,
            entityId: opSpec.entityId,
            payload: opSpec.payload || {},
            status: 'pending',
            bumpAttempt: false,
          })
        );
        return false;
      }

      try {
        const result = await asyncFn();
        if (result === false) {
          throw new Error(`تعذر تأكيد الكتابة السحابية (${opSpec.collection}/${opSpec.entityId})`);
        }
        setPendingCloudOps((prev) => removePendingCloudOpByDedupeKey(prev, opSpec.dedupeKey));
        setLastSyncError((prevErr) => (prevErr ? null : prevErr));
        return true;
      } catch (err) {
        const rawMsg = err instanceof Error ? err.message : String(err);
        let readableMsg = rawMsg;
        try {
          const parsed = JSON.parse(rawMsg) as { error?: string; path?: string };
          if (parsed?.error) {
            readableMsg = `${parsed.error}${parsed.path ? ` (${parsed.path})` : ''}`;
          }
        } catch {
          // plain error text
        }
        setLastSyncError(readableMsg);
        setPendingCloudOps((prev) =>
          upsertPendingCloudOp(prev, {
            dedupeKey: opSpec.dedupeKey,
            opType: opSpec.opType,
            collection: opSpec.collection,
            entityId: opSpec.entityId,
            payload: opSpec.payload || {},
            status: 'failed',
            lastError: readableMsg,
            bumpAttempt: true,
          })
        );
        return false;
      }
    },
    []
  );

  useEffect(() => {
    let active = true;
    void indexedDbPersistenceReady.then((status) => {
      if (!active) return;
      setFirebaseSyncStats((prev) => ({
        ...prev,
        indexedDbEnabled: status.enabled,
        indexedDbMode: status.mode,
        lastSyncedAt: status.lastSyncedAt ?? prev.lastSyncedAt,
      }));
    });
    return () => {
      active = false;
    };
  }, []);

  // Boot snapshot from LocalStorage or Seed (with legacy roll-call migration)
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as HrmsDatabaseSnapshot;
          if (parsed && parsed.roles && parsed.users && parsed.employees) {
            const hasActiveSuperAdmin = parsed.users.some(
              (u) => u.roleCode === 'super_admin' && u.isActive && !u.isLocked
            );
            let healedSnapshot = parsed;
            if (!hasActiveSuperAdmin) {
              const primaryAdmin =
                parsed.users.find((u) => u.roleCode === 'super_admin') || parsed.users[0];
              if (primaryAdmin) {
                const nowIso = new Date().toISOString();
                healedSnapshot = {
                  ...healedSnapshot,
                  users: healedSnapshot.users.map((u) =>
                    u.id === primaryAdmin.id
                      ? { ...u, isActive: true, isLocked: false, unlockedAt: nowIso }
                      : u
                  ),
                };
              }
            }

            // Synchronize system roles cleanly while preserving custom role overrides
            const existingRoleCodes = new Set(healedSnapshot.roles.map((r) => r.code));
            const mergedRoles: Role[] = [
              ...healedSnapshot.roles.map((r) => {
                const def = DEFAULT_ROLES.find((dr) => dr.code === r.code);
                if (!def) return r;
                if (r.isSystem && (r.code === 'employee' || r.code === 'supervisor' || r.code === 'hr_officer' || r.code === 'unit_commander')) {
                  return { ...r, permissions: { ...def.permissions } };
                }
                const nextPerms = { ...r.permissions };
                const upgradeKeys: ModuleKey[] = [
                  'rollcall_sessions',
                  'rollcall_morning',
                  'rollcall_evening',
                  'rollcall_night',
                  'rollcall_review',
                  'rollcall_history',
                  'departments',
                  'locations',
                  'hr_suspend_account',
                  'hr_manage_emp_number',
                  'hr_manage_ranks',
                  'hr_view_salary',
                ];
                for (const key of upgradeKeys) {
                  const defActions = def.permissions[key];
                  if (!defActions) continue;
                  if (!nextPerms[key]) {
                    nextPerms[key] = [...defActions];
                  } else if (r.isSystem) {
                    const merged = Array.from(new Set([...(nextPerms[key] || []), ...defActions]));
                    nextPerms[key] = merged;
                  }
                }
                return { ...r, permissions: nextPerms };
              }),
              ...DEFAULT_ROLES.filter((dr) => !existingRoleCodes.has(dr.code)),
            ];

            let migrated: HrmsDatabaseSnapshot = {
              ...healedSnapshot,
              dbConfig:
                healedSnapshot.dbConfig?.activeEngine === 'localstorage'
                  ? {
                      ...healedSnapshot.dbConfig,
                      activeEngine: 'firestore',
                      storageDriver:
                        healedSnapshot.dbConfig.storageDriver === 'local'
                          ? 'firebase_storage'
                          : healedSnapshot.dbConfig.storageDriver,
                      firestoreProjectId:
                        healedSnapshot.dbConfig.firestoreProjectId || 'eminent-carver-x2bjt',
                      lastTestMessage: 'Cloud Database Live Sync active',
                    }
                  : healedSnapshot.dbConfig,
              roles: mergedRoles,
              users: healedSnapshot.users.map((u) => ({
                ...u,
                profileCompleted: resolveProfileCompletedFlag({
                  localProfileCompleted: u.profileCompleted,
                  isAdmin: u.roleCode === 'super_admin',
                  isExistingLegacyUser: true,
                  mustChangePassword: u.mustChangePassword,
                }),
              })),
              administrativeUnits:
                healedSnapshot.administrativeUnits && healedSnapshot.administrativeUnits.length > 0
                  ? healedSnapshot.administrativeUnits
                  : DEFAULT_ADMINISTRATIVE_UNITS,
              absenceReasons:
                healedSnapshot.absenceReasons && healedSnapshot.absenceReasons.length > 0
                  ? healedSnapshot.absenceReasons
                  : DEFAULT_ABSENCE_REASONS,
              rollCallSessions: healedSnapshot.rollCallSessions || [],
              rollCallRecords: healedSnapshot.rollCallRecords || [],
              offlineSyncQueue: healedSnapshot.offlineSyncQueue || [],
              settings: {
                ...healedSnapshot.settings,
                periodSchedules:
                  healedSnapshot.settings?.periodSchedules &&
                  healedSnapshot.settings.periodSchedules.length === 3
                    ? healedSnapshot.settings.periodSchedules
                    : DEFAULT_PERIOD_SCHEDULES,
                autoRemindIncompleteSessions:
                  healedSnapshot.settings?.autoRemindIncompleteSessions ?? true,
              },
            };

            if ((migrated.rollCallSessions?.length || 0) === 0 || !migrated.employees.some((e) => e.id === 'emp_9')) {
              const freshSeed = await createSeedSnapshot();
              const existingEmpIds = new Set(migrated.employees.map((e) => e.id));
              const missingOfficialEmployees = freshSeed.employees.filter(
                (e) => !existingEmpIds.has(e.id)
              );
              migrated = {
                ...migrated,
                employees:
                  missingOfficialEmployees.length > 0
                    ? [...migrated.employees, ...missingOfficialEmployees]
                    : migrated.employees,
                rollCallSessions:
                  (migrated.rollCallSessions?.length || 0) === 0
                    ? freshSeed.rollCallSessions
                    : migrated.rollCallSessions,
                rollCallRecords:
                  (migrated.rollCallRecords?.length || 0) === 0
                    ? freshSeed.rollCallRecords
                    : migrated.rollCallRecords,
              };
            }

            if (mounted) {
              setDb(migrated);
              setReady(true);
            }
            return;
          }
        }
      } catch {
        // fallback to fresh seed
      }
      const seeded = await createSeedSnapshot();
      if (mounted) {
        setDb(seeded);
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
        } catch {
          // ignore quota error
        }
        setReady(true);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(firebaseAuth, (user) => {
      setFirebaseUser(user);
      setFirebaseSyncStats((prev) => ({
        ...prev,
        authReady: true,
        connected: Boolean(user),
        uid: user?.uid || null,
        email: user?.email || null,
        phoneNumber: user?.phoneNumber || null,
        emailVerified: Boolean(user?.emailVerified),
        isAdmin: user ? prev.isAdmin : false,
        employeesCount: user ? prev.employeesCount : 0,
        employeePhotosCount: user ? prev.employeePhotosCount : 0,
        locationsCount: user ? prev.locationsCount : 0,
        attendanceCount: user ? prev.attendanceCount : 0,
        leavesCount: user ? prev.leavesCount : 0,
        usersCount: user ? prev.usersCount : 0,
      }));
      if (user && !suppressAutoMeSyncRef.current) {
        void user
          .getIdToken()
          .then((token) =>
            fetch('/api/me', {
              headers: { Authorization: `Bearer ${token}` },
            })
          )
          .then(async (resp) => {
            if (!resp.ok) return;
            const payload = (await resp.json().catch(() => null)) as {
              user?: {
                uid?: string;
                profileCompleted?: boolean;
                profileCompletedAt?: string | null;
              };
            } | null;
            const srvUser = payload?.user;
            if (!srvUser || srvUser.uid !== user.uid) return;
            setDb((prev) => {
              if (!prev) return prev;
              const cleanUid = sanitizeFirestoreId(user.uid);
              let changed = false;
              const nextUsers = prev.users.map((u) => {
                if (u.firebaseUid !== user.uid && u.id !== cleanUid) return u;
                const resolved = resolveProfileCompletedFlag({
                  localProfileCompleted: u.profileCompleted,
                  remoteProfileCompleted:
                    typeof srvUser.profileCompleted === 'boolean'
                      ? srvUser.profileCompleted
                      : undefined,
                  isAdmin: u.roleCode === 'super_admin',
                  isExistingLegacyUser: Boolean(u.lastLoginAt),
                  mustChangePassword: u.mustChangePassword,
                });
                if (
                  u.profileCompleted !== resolved ||
                  (srvUser.profileCompletedAt && !u.profileCompletedAt)
                ) {
                  changed = true;
                  return {
                    ...u,
                    profileCompleted: resolved,
                    profileCompletedAt:
                      u.profileCompletedAt || srvUser.profileCompletedAt || undefined,
                  };
                }
                return u;
              });
              return changed ? { ...prev, users: nextUsers } : prev;
            });
          })
          .catch(() => {
            // Silent fallback when offline
          });
      }
    });
    return () => unsub();
  }, []);

  // Check browser FCM support & subscribe foreground FCM messages
  useEffect(() => {
    let active = true;
    let unsubForeground: (() => void) | undefined;

    (async () => {
      const supported = await isFcmBrowserSupported();
      const permission = getNotificationPermissionState();
      if (!active) return;

      setFirebaseSyncStats((prev) => ({
        ...prev,
        fcmSupported: supported,
        fcmPermission: permission,
      }));

      if (supported && permission === 'granted') {
        unsubForeground = await subscribeForegroundFcmMessages((payload) => {
          const title = payload.notification?.title || payload.data?.titleAr || 'تنبيه فوري';
          const body = payload.notification?.body || payload.data?.bodyAr || '';
          const titleAr = payload.data?.titleAr || title;
          const titleEn = payload.data?.titleEn || title;
          const bodyAr = payload.data?.bodyAr || body;
          const bodyEn = payload.data?.bodyEn || body;
          const nowIso = new Date().toISOString();
          const toastId = `fcm_fg_${Date.now()}`;

          setLivePushToast({
            id: toastId,
            category:
              (payload.data?.category as 'leave_decision' | 'attendance_status' | 'system') ||
              'system',
            titleAr,
            titleEn,
            bodyAr,
            bodyEn,
            statusBadge: payload.data?.statusBadge,
            createdAt: nowIso,
          });

          const resolvedCategory: NotificationItem['category'] =
            payload.data?.category === 'attendance_status'
              ? 'attendance'
              : payload.data?.category === 'leave_decision'
              ? 'approval'
              : 'system';

          setDb((prev) =>
            prev
              ? {
                  ...prev,
                  notifications: [
                    {
                      id: toastId,
                      userId: 'all',
                      viaFcm: true,
                      category: resolvedCategory,
                      titleAr,
                      titleEn,
                      bodyAr,
                      bodyEn,
                      isRead: false,
                      createdAt: nowIso,
                    },
                    ...prev.notifications,
                  ].slice(0, 120),
                }
              : prev
          );

          void triggerSystemNotification({ title, body, tag: toastId });
        });
      }
    })();

    return () => {
      active = false;
      if (unsubForeground) unsubForeground();
    };
  }, [firebaseSyncStats.fcmPermission]);

  // Attach Firestore real-time subscriptions ONLY when Firebase Auth is active, ready & verified
  useEffect(() => {
    if (!firebaseSyncStats.authReady || !firebaseUser || !ready || !db) {
      return;
    }

    const isPhoneProvider =
      firebaseUser.providerData.some((p) => p.providerId === 'phone') ||
      Boolean(firebaseUser.phoneNumber);
    if (!firebaseUser.emailVerified && !isPhoneProvider) {
      return;
    }

    let cancelled = false;
    let unsubFirestore: (() => void) | undefined;

    (async () => {
      try {
        const { isAdmin, roleCode, remoteProfile } = await ensureFirebaseUserDocuments(firebaseUser);
        if (cancelled) return;

        setFirebaseSyncStats((prev) => ({
          ...prev,
          connected: true,
          isAdmin,
        }));

        if (isAdmin && cloudInitialSeedUidRef.current !== firebaseUser.uid) {
          const seededOnline = await seedAllCollectionsIfAdmin(db, firebaseUser.uid);
          if (seededOnline) {
            cloudInitialSeedUidRef.current = firebaseUser.uid;
            setDb((prev) =>
              prev
                ? {
                    ...prev,
                    users: prev.users.map((u) =>
                      u.pendingCloudSync ? { ...u, pendingCloudSync: false } : u
                    ),
                  }
                : prev
            );
          }
        }
        if (cancelled) return;

        if (!syncedAuditIdsRef.current) {
          syncedAuditIdsRef.current = new Set(db.auditLogs.map((a) => a.id));
        }

        const supervisorRoles = new Set([
          'super_admin',
          'system_admin',
          'camp_manager',
          'admin',
          'hr_manager',
          'hr_officer',
          'unit_commander',
          'department_manager',
          'attendance_officer',
          'supervisor',
          'reviewer',
          'payroll_officer',
          'report_viewer',
        ]);
        const localMatchedUser = db.users.find(
          (u) =>
            u.firebaseUid === firebaseUser.uid ||
            u.id === sanitizeFirestoreId(firebaseUser.uid) ||
            (firebaseUser.email && u.email.toLowerCase() === firebaseUser.email.toLowerCase())
        );
        const effectiveRoleCode = (remoteProfile?.roleCode || localMatchedUser?.roleCode || roleCode || 'employee') as RoleCode;
        const canAccessEmployees = isAdmin || supervisorRoles.has(effectiveRoleCode);
        const isCampAuthorityRole =
          isAdmin ||
          ['super_admin', 'system_admin', 'camp_manager', 'admin', 'hr_manager', 'hr_officer'].includes(
            effectiveRoleCode
          );
        const isReviewerRole = effectiveRoleCode === 'reviewer';
        const isFullDirectoryReader =
          isAdmin || isCampAuthorityRole || isReviewerRole || effectiveRoleCode === 'payroll_officer';
        const linkedEmpId = remoteProfile?.employeeId || localMatchedUser?.employeeId;
        const scopedCaps = localMatchedUser
          ? getHrCapabilities(localMatchedUser, db.roles, db.userPermissionOverrides)
          : null;
        const effectiveCanViewPayroll = Boolean(
          isAdmin ||
            isCampAuthorityRole ||
            effectiveRoleCode === 'payroll_officer' ||
            scopedCaps?.canViewSalary
        );

        unsubFirestore = subscribeToFirebaseCollections({
          uid: firebaseUser.uid,
          employeeId: linkedEmpId,
          roleCode: effectiveRoleCode,
          assignedDepartmentId: remoteProfile?.assignedDepartmentId || localMatchedUser?.assignedDepartmentId,
          assignedSiteId: remoteProfile?.assignedSiteId || localMatchedUser?.assignedSiteId,
          assignedUnitId: remoteProfile?.assignedUnitId || localMatchedUser?.assignedUnitId,
          isAdmin,
          canAccessEmployees,
          canViewPayroll: effectiveCanViewPayroll,
          isCampAuthorityRole,
          isReviewerRole,
          onWorkLocations: (remoteLocs, removedIds = []) => {
            setFirebaseSyncStats((prev) => ({
              ...prev,
              connected: true,
              locationsCount: remoteLocs.length,
            }));
            if (remoteLocs.length === 0 && removedIds.length === 0) return;
            setDb((prev) => {
              if (!prev) return prev;
              const prevMap = new Map(prev.workLocations.map((l) => [l.id, l]));
              const nextLocs = remoteLocs.map((r) => {
                const existing = prevMap.get(r.id);
                return {
                  ...r,
                  branchId: r.branchId || existing?.branchId || 'br_hq',
                  departmentId: r.departmentId ?? existing?.departmentId,
                  code: r.code ?? existing?.code,
                };
              });
              return { ...prev, workLocations: nextLocs };
            });
          },
          onBranches: (remoteBranches, removedIds = []) => {
            if (remoteBranches.length === 0 && removedIds.length === 0) return;
            setDb((prev) => (prev ? { ...prev, branches: remoteBranches } : prev));
          },
          onDepartments: (remoteDepts, removedIds = []) => {
            if (remoteDepts.length === 0 && removedIds.length === 0) return;
            setDb((prev) => (prev ? { ...prev, departments: remoteDepts } : prev));
          },
          onAdminUnits: (remoteUnits, removedIds = []) => {
            if (remoteUnits.length === 0 && removedIds.length === 0) return;
            setDb((prev) => (prev ? { ...prev, administrativeUnits: remoteUnits } : prev));
          },
          onEmployeesCount: (count) => {
            setFirebaseSyncStats((prev) => ({ ...prev, employeesCount: count }));
          },
          onEmployees: (remoteEmps, removedIds = [], isFullDirectory = true) => {
            setFirebaseSyncStats((prev) => ({
              ...prev,
              employeePhotosCount: remoteEmps.filter((e) => Boolean(e.photoUrl)).length,
            }));
            if (remoteEmps.length === 0 && removedIds.length === 0) return;
            setDb((prev) => {
              if (!prev) return prev;
              const prevMap = new Map(prev.employees.map((e) => [e.id, e]));
              let nextEmps: Employee[];
              if (isFullDirectory) {
                nextEmps = remoteEmps.map((r) => {
                  const existing = prevMap.get(r.id);
                  const resolvedPhotoUrl =
                    !r.photoUrl && existing?.photoUrl?.startsWith('data:image/')
                      ? existing.photoUrl
                      : r.photoUrl;
                  return { ...r, photoUrl: resolvedPhotoUrl };
                });
              } else {
                for (const rem of removedIds) prevMap.delete(rem);
                for (const r of remoteEmps) {
                  const existing = prevMap.get(r.id);
                  const resolvedPhotoUrl =
                    !r.photoUrl && existing?.photoUrl?.startsWith('data:image/')
                      ? existing.photoUrl
                      : r.photoUrl;
                  prevMap.set(r.id, { ...r, photoUrl: resolvedPhotoUrl });
                }
                nextEmps = Array.from(prevMap.values());
              }
              const empById = new Map(nextEmps.map((e) => [e.id, e]));
              const empByNo = new Map(
                nextEmps.map((e) => [e.employeeNumber.trim().toUpperCase(), e])
              );
              const nextRollCallRecords = (prev.rollCallRecords || []).map((rec) =>
                harmonizeRollCallRecordWithEmployee(rec, empById, empByNo)
              );
              return { ...prev, employees: nextEmps, rollCallRecords: nextRollCallRecords };
            });
          },
          onAttendanceCount: (count) => {
            setFirebaseSyncStats((prev) => ({ ...prev, attendanceCount: count }));
          },
          onAttendanceLogs: (remoteLogs, removedIds = []) => {
            if (remoteLogs.length === 0 && removedIds.length === 0) return;
            setDb((prev) => {
              if (!prev) return prev;
              const map = new Map(prev.attendanceRecords.map((r) => [r.id, r]));
              for (const rem of removedIds) map.delete(rem);
              for (const log of remoteLogs) {
                let resolvedEmpId = log.employeeId;
                if (resolvedEmpId.startsWith('__empno__:')) {
                  const empNo = resolvedEmpId.slice('__empno__:'.length).toUpperCase();
                  const matched = prev.employees.find(
                    (e) => e.employeeNumber.toUpperCase() === empNo
                  );
                  resolvedEmpId = matched?.id || map.get(log.id)?.employeeId || '';
                }
                if (!resolvedEmpId) continue;
                const existing = map.get(log.id);
                map.set(log.id, {
                  ...existing,
                  ...log,
                  employeeId: resolvedEmpId,
                });
              }
              return {
                ...prev,
                attendanceRecords: Array.from(map.values()).sort((a, b) =>
                  b.punchedAt.localeCompare(a.punchedAt)
                ),
              };
            });
          },
          onLeavesCount: (count) => {
            setFirebaseSyncStats((prev) => ({ ...prev, leavesCount: count }));
          },
          onLeaveRequests: (remoteReqs, removedIds = []) => {
            if (remoteReqs.length === 0 && removedIds.length === 0) return;
            setDb((prev) => {
              if (!prev) return prev;
              const prevMap = new Map(prev.leaveRequests.map((l) => [l.id, l]));
              const nextMap = isFullDirectoryReader ? new Map<string, LeaveRequest>() : prevMap;
              if (!isFullDirectoryReader) {
                for (const rem of removedIds) nextMap.delete(rem);
              }
              for (const req of remoteReqs) {
                let resolvedEmpId = req.employeeId;
                if (resolvedEmpId.startsWith('__empno__:')) {
                  const empNo = resolvedEmpId.slice('__empno__:'.length).toUpperCase();
                  const matched = prev.employees.find(
                    (e) => e.employeeNumber.toUpperCase() === empNo
                  );
                  resolvedEmpId = matched?.id || prevMap.get(req.id)?.employeeId || '';
                }
                if (!resolvedEmpId) continue;
                const existing = prevMap.get(req.id);
                nextMap.set(req.id, {
                  ...existing,
                  ...req,
                  employeeId: resolvedEmpId,
                });
              }
              return {
                ...prev,
                leaveRequests: Array.from(nextMap.values()).sort((a, b) =>
                  b.createdAt.localeCompare(a.createdAt)
                ),
              };
            });
          },
          onUsersCount: (count) => {
            setFirebaseSyncStats((prev) => ({ ...prev, usersCount: count }));
          },
          onUsers: (remoteUsers: RemoteUserRecord[], removedIds = []) => {
            if (remoteUsers.length === 0 && removedIds.length === 0) return;
            setDb((prev) => {
              if (!prev) return prev;
              const removedSet = new Set(removedIds);
              const nextUsers = prev.users.filter(
                (u) => !removedSet.has(u.id) && !(u.firebaseUid && removedSet.has(u.firebaseUid))
              );
              for (const r of remoteUsers) {
                const idx = nextUsers.findIndex(
                  (u) =>
                    u.firebaseUid === r.uid ||
                    (r.authUid && u.firebaseUid === r.authUid) ||
                    u.id === r.uid ||
                    (r.username && u.username.toLowerCase() === r.username.toLowerCase()) ||
                    (r.email && u.email.toLowerCase() === r.email.toLowerCase())
                );
                const matchedEmp =
                  (r.employeeId ? prev.employees.find((e) => e.id === r.employeeId) : undefined) ||
                  (r.employeeNumber
                    ? prev.employees.find(
                        (e) => e.employeeNumber.toLowerCase() === r.employeeNumber?.toLowerCase()
                      )
                    : undefined) ||
                  (r.email
                    ? prev.employees.find((e) => e.email.toLowerCase() === r.email.toLowerCase())
                    : undefined);
                if (idx >= 0) {
                  const existing = nextUsers[idx];
                  nextUsers[idx] = {
                    ...existing,
                    firebaseUid: r.authUid || existing.firebaseUid || r.uid,
                    employeeId: matchedEmp?.id || r.employeeId || existing.employeeId,
                    username: r.username || existing.username,
                    email: r.email || existing.email,
                    phone: r.phone || existing.phone,
                    roleCode: r.roleCode || existing.roleCode,
                    assignedDepartmentId:
                      r.assignedDepartmentId !== undefined
                        ? r.assignedDepartmentId
                        : existing.assignedDepartmentId,
                    assignedSiteId:
                      r.assignedSiteId !== undefined ? r.assignedSiteId : existing.assignedSiteId,
                    assignedUnitId:
                      r.assignedUnitId !== undefined ? r.assignedUnitId : existing.assignedUnitId,
                    isActive: r.isActive,
                    isLocked: r.isLocked,
                    approvalStatus: r.approvalStatus || existing.approvalStatus || (r.isActive ? 'approved' : 'pending_approval'),
                    mustChangePassword: r.mustChangePassword,
                    profileCompleted: resolveProfileCompletedFlag({
                      localProfileCompleted: existing.profileCompleted,
                      remoteProfileCompleted: r.profileCompleted,
                      isAdmin: (r.roleCode || existing.roleCode) === 'super_admin',
                      isExistingLegacyUser: true,
                      mustChangePassword: r.mustChangePassword,
                    }),
                    profileCompletedAt: r.profileCompletedAt || existing.profileCompletedAt,
                    emergencyContactName: r.emergencyContactName || existing.emergencyContactName,
                    emergencyContactPhone: r.emergencyContactPhone || existing.emergencyContactPhone,
                    addressAr: r.addressAr || existing.addressAr,
                    pendingCloudSync: false,
                  };
                } else if (matchedEmp || r.employeeId) {
                  nextUsers.push({
                    id: r.uid,
                    firebaseUid: r.authUid || r.uid,
                    employeeId: matchedEmp?.id || r.employeeId || '',
                    username: r.username || r.email.split('@')[0] || r.uid.slice(0, 12),
                    email: r.email || matchedEmp?.email || '',
                    phone: r.phone || matchedEmp?.phone || '',
                    passwordHash: '',
                    roleCode: r.roleCode || 'employee',
                    assignedDepartmentId: r.assignedDepartmentId,
                    assignedSiteId: r.assignedSiteId,
                    assignedUnitId: r.assignedUnitId,
                    isActive: r.isActive,
                    isLocked: r.isLocked,
                    approvalStatus: r.approvalStatus || (r.isActive ? 'approved' : 'pending_approval'),
                    mustChangePassword: r.mustChangePassword,
                    profileCompleted: resolveProfileCompletedFlag({
                      remoteProfileCompleted: r.profileCompleted,
                      isAdmin: r.roleCode === 'super_admin',
                      isExistingLegacyUser: r.profileCompleted === undefined,
                      mustChangePassword: r.mustChangePassword,
                    }),
                    profileCompletedAt: r.profileCompletedAt,
                    emergencyContactName: r.emergencyContactName,
                    emergencyContactPhone: r.emergencyContactPhone,
                    addressAr: r.addressAr,
                    emailVerified: true,
                    phoneVerified: Boolean(r.phone),
                    pendingCloudSync: false,
                    createdAt: r.createdAt,
                  });
                }
              }
              return { ...prev, users: nextUsers };
            });
          },
          onFcmTokens: (tokens) => {
            setFcmTokens(tokens);
            setFirebaseSyncStats((prev) => ({
              ...prev,
              fcmTokensCount: tokens.filter((t) => t.isActive).length,
            }));
          },
          onPushNotifications: (remoteNotifs) => {
            const sorted = [...remoteNotifs].sort((a, b) =>
              b.createdAt.localeCompare(a.createdAt)
            );
            setPushNotifications(sorted);
            setFirebaseSyncStats((prev) => ({
              ...prev,
              pushNotificationsCount: sorted.length,
            }));

            const activeEmp = currentEmpRef.current;
            const myCleanUid = sanitizeFirestoreId(firebaseUser.uid);
            const isTargetedAtMe = (item: PushNotificationRecord) =>
              item.targetOwnerUid === myCleanUid ||
              (activeEmp &&
                (item.targetEmployeeId === activeEmp.id ||
                  item.targetEmployeeNumber === activeEmp.employeeNumber));

            if (!seenPushIdsRef.current) {
              seenPushIdsRef.current = new Set(sorted.map((n) => n.notifId));
              const recentCutoffMs = Date.now() - 24 * 60 * 60 * 1000;
              const latestUnreadForMe = sorted.find(
                (n) =>
                  !n.isRead &&
                  isTargetedAtMe(n) &&
                  new Date(n.createdAt).getTime() >= recentCutoffMs
              );
              if (latestUnreadForMe) {
                setLivePushToast({
                  id: latestUnreadForMe.notifId,
                  category: latestUnreadForMe.category,
                  titleAr: latestUnreadForMe.titleAr,
                  titleEn: latestUnreadForMe.titleEn,
                  bodyAr: latestUnreadForMe.bodyAr,
                  bodyEn: latestUnreadForMe.bodyEn,
                  statusBadge: latestUnreadForMe.statusBadge,
                  createdAt: latestUnreadForMe.createdAt,
                });
              }
              return;
            }

            const seen = seenPushIdsRef.current;
            const newlyArrived = sorted.filter((n) => !seen.has(n.notifId));
            for (const item of newlyArrived) {
              seen.add(item.notifId);
              if (isTargetedAtMe(item) && !item.isRead) {
                const lang = dbSettingsRef.current?.defaultLanguage || 'ar';
                setLivePushToast({
                  id: item.notifId,
                  category: item.category,
                  titleAr: item.titleAr,
                  titleEn: item.titleEn,
                  bodyAr: item.bodyAr,
                  bodyEn: item.bodyEn,
                  statusBadge: item.statusBadge,
                  createdAt: item.createdAt,
                });
                void triggerSystemNotification({
                  title: lang === 'en' ? item.titleEn : item.titleAr,
                  body: lang === 'en' ? item.bodyEn : item.bodyAr,
                  tag: item.notifId,
                }).then((delivered) => {
                  if (delivered && !item.fcmDelivered) {
                    void markPushNotificationState(item.notifId, { fcmDelivered: true }).catch(
                      () => {}
                    );
                  }
                });
              }
            }
          },
          onRollCallSessions: (remoteSessions, removedIds = []) => {
            if (remoteSessions.length === 0 && removedIds.length === 0) return;
            setDb((prev) => {
              if (!prev) return prev;
              const pendingSessionIds = new Set(
                (prev.offlineSyncQueue || [])
                  .filter((q) => q.status === 'queued' || q.status === 'conflict')
                  .map((q) => q.sessionId)
              );
              const nextMap = new Map<string, RollCallSession>();
              for (const local of prev.rollCallSessions || []) {
                if (
                  local.syncState === 'pending_sync' ||
                  local.syncState === 'conflict' ||
                  pendingSessionIds.has(local.id)
                ) {
                  nextMap.set(local.id, local);
                }
              }
              for (const remote of remoteSessions) {
                if (nextMap.has(remote.id)) continue;
                nextMap.set(remote.id, { ...remote, syncState: 'synced' });
              }
              return { ...prev, rollCallSessions: Array.from(nextMap.values()) };
            });
          },
          onRollCallRecords: (remoteRecords, removedIds = []) => {
            if (remoteRecords.length === 0 && removedIds.length === 0) return;
            setDb((prev) => {
              if (!prev) return prev;
              const pendingSessionIds = new Set(
                (prev.offlineSyncQueue || [])
                  .filter((q) => q.status === 'queued' || q.status === 'conflict')
                  .map((q) => q.sessionId)
              );
              const prevMap = new Map((prev.rollCallRecords || []).map((r) => [r.id, r]));
              const nextMap = new Map<string, RollCallRecord>();
              const empById = new Map(prev.employees.map((e) => [e.id, e]));
              const empByNo = new Map(
                prev.employees.map((e) => [e.employeeNumber.trim().toUpperCase(), e])
              );
              for (const local of prev.rollCallRecords || []) {
                if (
                  local.syncState === 'pending_sync' ||
                  local.syncState === 'conflict' ||
                  pendingSessionIds.has(local.sessionId)
                ) {
                  nextMap.set(
                    local.id,
                    harmonizeRollCallRecordWithEmployee(local, empById, empByNo)
                  );
                }
              }
              for (const remote of remoteRecords) {
                if (nextMap.has(remote.id)) continue;
                const local = prevMap.get(remote.id);
                nextMap.set(
                  remote.id,
                  harmonizeRollCallRecordWithEmployee(
                    {
                      ...remote,
                      revisions: remote.revisions ?? local?.revisions,
                      syncState: 'synced',
                    },
                    empById,
                    empByNo
                  )
                );
              }
              return { ...prev, rollCallRecords: Array.from(nextMap.values()) };
            });
          },
          onRoles: (remoteRoles, removedIds = []) => {
            if (remoteRoles.length === 0 && removedIds.length === 0) return;
            setDb((prev) => (prev ? { ...prev, roles: remoteRoles } : prev));
          },
          onUserPermissionOverrides: (remoteOverrides, removedIds = []) => {
            if (remoteOverrides.length === 0 && removedIds.length === 0) return;
            setDb((prev) => (prev ? { ...prev, userPermissionOverrides: remoteOverrides } : prev));
          },
          onJobTitles: (remoteTitles, removedIds = []) => {
            if (remoteTitles.length === 0 && removedIds.length === 0) return;
            setDb((prev) => (prev ? { ...prev, jobTitles: remoteTitles } : prev));
          },
          onShifts: (remoteShifts, removedIds = []) => {
            if (remoteShifts.length === 0 && removedIds.length === 0) return;
            setDb((prev) => (prev ? { ...prev, shifts: remoteShifts } : prev));
          },
          onAbsenceReasons: (remoteReasons, removedIds = []) => {
            if (remoteReasons.length === 0 && removedIds.length === 0) return;
            setDb((prev) => (prev ? { ...prev, absenceReasons: remoteReasons } : prev));
          },
          onHolidays: (remoteHolidays, removedIds = []) => {
            if (remoteHolidays.length === 0 && removedIds.length === 0) return;
            setDb((prev) => (prev ? { ...prev, holidays: remoteHolidays } : prev));
          },
          onLeaveBalances: (remoteBalances, removedIds = []) => {
            if (remoteBalances.length === 0 && removedIds.length === 0) return;
            setDb((prev) => (prev ? { ...prev, leaveBalances: remoteBalances } : prev));
          },
          onOvertimeRequests: (remoteOts, removedIds = []) => {
            if (remoteOts.length === 0 && removedIds.length === 0) return;
            setDb((prev) => {
              if (!prev) return prev;
              if (isFullDirectoryReader) {
                return {
                  ...prev,
                  overtimeRequests: [...remoteOts].sort((a, b) =>
                    b.createdAt.localeCompare(a.createdAt)
                  ),
                };
              }
              const map = new Map(prev.overtimeRequests.map((o) => [o.id, o]));
              for (const rem of removedIds) map.delete(rem);
              for (const o of remoteOts) map.set(o.id, o);
              return {
                ...prev,
                overtimeRequests: Array.from(map.values()).sort((a, b) =>
                  b.createdAt.localeCompare(a.createdAt)
                ),
              };
            });
          },
          onAdvances: (remoteAdvs, removedIds = []) => {
            if (remoteAdvs.length === 0 && removedIds.length === 0) return;
            setDb((prev) => {
              if (!prev) return prev;
              if (isCampAuthorityRole) {
                return {
                  ...prev,
                  advances: [...remoteAdvs].sort((a, b) =>
                    b.createdAt.localeCompare(a.createdAt)
                  ),
                };
              }
              const map = new Map(prev.advances.map((a) => [a.id, a]));
              for (const rem of removedIds) map.delete(rem);
              for (const a of remoteAdvs) map.set(a.id, a);
              return {
                ...prev,
                advances: Array.from(map.values()).sort((a, b) =>
                  b.createdAt.localeCompare(a.createdAt)
                ),
              };
            });
          },
          onPayrollRuns: (remoteRuns, removedIds = []) => {
            if (remoteRuns.length === 0 && removedIds.length === 0) return;
            setDb((prev) =>
              prev
                ? {
                    ...prev,
                    payrollRuns: [...remoteRuns].sort((a, b) =>
                      b.generatedAt.localeCompare(a.generatedAt)
                    ),
                  }
                : prev
            );
          },
          onApprovals: (remoteApps, removedIds = []) => {
            if (remoteApps.length === 0 && removedIds.length === 0) return;
            setDb((prev) => {
              if (!prev) return prev;
              if (isFullDirectoryReader) {
                return {
                  ...prev,
                  approvals: [...remoteApps].sort((a, b) =>
                    b.createdAt.localeCompare(a.createdAt)
                  ),
                };
              }
              const map = new Map(prev.approvals.map((a) => [a.id, a]));
              for (const rem of removedIds) map.delete(rem);
              for (const a of remoteApps) map.set(a.id, a);
              return {
                ...prev,
                approvals: Array.from(map.values()).sort((a, b) =>
                  b.createdAt.localeCompare(a.createdAt)
                ),
              };
            });
          },
          onAttendanceDevices: (remoteDevs, removedIds = []) => {
            if (remoteDevs.length === 0 && removedIds.length === 0) return;
            setDb((prev) => {
              if (!prev) return prev;
              if (isCampAuthorityRole) {
                return { ...prev, attendanceDevices: remoteDevs };
              }
              const map = new Map(prev.attendanceDevices.map((d) => [d.id, d]));
              for (const rem of removedIds) map.delete(rem);
              for (const d of remoteDevs) map.set(d.id, d);
              return { ...prev, attendanceDevices: Array.from(map.values()) };
            });
          },
          onNotifications: (remoteNotifs, removedIds = []) => {
            if (remoteNotifs.length === 0 && removedIds.length === 0) return;
            setDb((prev) => {
              if (!prev) return prev;
              if (isCampAuthorityRole) {
                return {
                  ...prev,
                  notifications: [...remoteNotifs]
                    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
                    .slice(0, 250),
                };
              }
              const map = new Map(prev.notifications.map((n) => [n.id, n]));
              for (const rem of removedIds) map.delete(rem);
              for (const n of remoteNotifs) map.set(n.id, n);
              return {
                ...prev,
                notifications: Array.from(map.values())
                  .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
                  .slice(0, 250),
              };
            });
          },
          onAuditLogs: (remoteAudits) => {
            if (remoteAudits.length === 0) return;
            if (!syncedAuditIdsRef.current) {
              syncedAuditIdsRef.current = new Set();
            }
            for (const a of remoteAudits) {
              syncedAuditIdsRef.current.add(a.id);
            }
            setDb((prev) => {
              if (!prev) return prev;
              const map = new Map(prev.auditLogs.map((a) => [a.id, a]));
              for (const a of remoteAudits) map.set(a.id, a);
              return {
                ...prev,
                auditLogs: Array.from(map.values())
                  .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
                  .slice(0, 200),
              };
            });
          },
          onSystemSettings: (patch) => {
            if (Object.keys(patch).length === 0) return;
            setDb((prev) =>
              prev
                ? {
                    ...prev,
                    settings: {
                      ...prev.settings,
                      ...patch,
                    },
                  }
                : prev
            );
          },
          onCacheMetadata: (meta) => {
            setFirebaseSyncStats((prev) =>
              prev.cacheFromLocal === meta.fromCache && prev.hasPendingWrites === meta.hasPendingWrites
                ? prev
                : {
                    ...prev,
                    cacheFromLocal: meta.fromCache,
                    hasPendingWrites: meta.hasPendingWrites,
                  }
            );
          },
          onSnapshotsInSyncCallback: (syncedAtIso) => {
            setFirebaseSyncStats((prev) => ({
              ...prev,
              lastSyncedAt: syncedAtIso,
            }));
          },
        });
      } catch (err) {
        console.error('Firebase sync initialization warning:', err);
      }
    })();

    return () => {
      cancelled = true;
      seenPushIdsRef.current = null;
      if (unsubFirestore) unsubFirestore();
    };
  }, [firebaseSyncStats.authReady, firebaseSyncStats.emailVerified, firebaseUser, ready]);

  // Run deferred initial cloud seed when transitioning from offline boot to online
  useEffect(() => {
    if (!isOnline || !firebaseSyncStats.connected || !firebaseSyncStats.isAdmin || !firebaseUser || !db) {
      return;
    }
    if (cloudInitialSeedUidRef.current === firebaseUser.uid) return;
    let active = true;
    void seedAllCollectionsIfAdmin(db, firebaseUser.uid).then((seededOnline) => {
      if (active && seededOnline) {
        cloudInitialSeedUidRef.current = firebaseUser.uid;
      }
    });
    return () => {
      active = false;
    };
  }, [isOnline, firebaseSyncStats.connected, firebaseSyncStats.isAdmin, firebaseUser, db]);

  // Auto-sync any newly created audit log entries to Firestore
  useEffect(() => {
    if (!firebaseSyncStats.connected || !firebaseUser || !ready || !db) return;
    if (!syncedAuditIdsRef.current) return;
    const isPhoneProvider =
      firebaseUser.providerData.some((p) => p.providerId === 'phone') ||
      Boolean(firebaseUser.phoneNumber);
    if (!firebaseUser.emailVerified && !isPhoneProvider) return;

    const unsynced = db.auditLogs.filter(
      (entry) => !syncedAuditIdsRef.current!.has(entry.id) && entry.ipAddress !== 'cloud-sync'
    );
    if (unsynced.length === 0) return;

    for (const entry of unsynced.slice(0, 20)) {
      syncedAuditIdsRef.current.add(entry.id);
      void syncAuditLogToFirestore(entry, firebaseUser.uid).catch(() => {});
    }
  }, [db, db?.auditLogs, firebaseSyncStats.connected, firebaseUser, ready]);

  // Persist snapshot changes
  useEffect(() => {
    if (!ready || !db) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    } catch {
      // ignore storage quota
    }
  }, [db, ready]);

  // Sync sessionStorage
  useEffect(() => {
    try {
      if (activeSessionId) {
        sessionStorage.setItem(SESSION_KEY, activeSessionId);
      } else {
        sessionStorage.removeItem(SESSION_KEY);
      }
    } catch {
      // ignore
    }
  }, [activeSessionId]);

  const currentSession = useMemo(() => {
    if (!db || !activeSessionId) return null;
    return db.sessions.find((s) => s.id === activeSessionId && s.isActive) || null;
  }, [db, activeSessionId]);

  const currentUser = useMemo(() => {
    if (!db || !currentSession) return null;
    const u = db.users.find((x) => x.id === currentSession.userId);
    if (!u || !u.isActive || u.isLocked) return null;
    return u;
  }, [db, currentSession]);

  const currentEmployee = useMemo(() => {
    if (!db || !currentUser) return null;
    return db.employees.find((e) => e.id === currentUser.employeeId) || null;
  }, [db, currentUser]);

  useEffect(() => {
    currentEmpRef.current = currentEmployee;
    dbSettingsRef.current = db?.settings || null;
  }, [currentEmployee, db?.settings]);

  const dismissLivePushToast = useCallback(() => {
    setLivePushToast(null);
  }, []);

  const dispatchEmployeePushAlert = useCallback(
    (params: {
      targetEmployeeId: string;
      category: 'leave_decision' | 'attendance_status' | 'system';
      titleAr: string;
      titleEn: string;
      bodyAr: string;
      bodyEn: string;
      entityId?: string;
      statusBadge?: string;
    }) => {
      if (!db) return;
      const emp = db.employees.find((e) => e.id === params.targetEmployeeId);
      const targetUser = db.users.find((u) => u.employeeId === params.targetEmployeeId);
      const nowIso = new Date().toISOString();
      const notifId = `push_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const lang = db.settings.defaultLanguage || 'ar';

      const notifItem: NotificationItem = {
        id: notifId,
        userId: targetUser?.firebaseUid || targetUser?.id || `emp:${params.targetEmployeeId}`,
        employeeId: params.targetEmployeeId,
        entityId: params.entityId,
        viaFcm: true,
        category:
          params.category === 'leave_decision'
            ? 'approval'
            : params.category === 'attendance_status'
            ? 'attendance'
            : 'system',
        titleAr: params.titleAr,
        titleEn: params.titleEn,
        bodyAr: params.bodyAr,
        bodyEn: params.bodyEn,
        isRead: false,
        createdAt: nowIso,
      };

      setDb((prev) =>
        prev
          ? {
              ...prev,
              notifications: [notifItem, ...prev.notifications].slice(0, 150),
            }
          : prev
      );

      // Immediately surface live FCM/Web Push banner + OS notification if targeted employee is active in this session or testing
      const isTargetCurrent =
        !currentEmployee || currentEmployee.id === params.targetEmployeeId;

      if (isTargetCurrent && (db.settings.fcmEnabled ?? true)) {
        setLivePushToast({
          id: notifId,
          category: params.category,
          titleAr: params.titleAr,
          titleEn: params.titleEn,
          bodyAr: params.bodyAr,
          bodyEn: params.bodyEn,
          statusBadge: params.statusBadge,
          createdAt: nowIso,
        });

        if (getNotificationPermissionState() === 'granted') {
          void triggerSystemNotification({
            title: lang === 'en' ? params.titleEn : params.titleAr,
            body: lang === 'en' ? params.bodyEn : params.bodyAr,
            tag: notifId,
            data: {
              category: params.category,
              entityId: params.entityId || '',
            },
          });
        }
      }

      if (firebaseUser && emp) {
        const matchedToken = fcmTokens.find(
          (t) =>
            t.isActive &&
            (t.employeeId === emp.id ||
              t.employeeNumber.toUpperCase() === emp.employeeNumber.toUpperCase())
        );
        const targetOwnerUid =
          matchedToken?.ownerUid ||
          targetUser?.firebaseUid ||
          sanitizeFirestoreId(targetUser?.id || emp.id);
        void dispatchPushNotificationToFirestore({
          notifId,
          senderUid: firebaseUser.uid,
          targetOwnerUid,
          targetEmployeeId: emp.id,
          targetEmployeeNumber: emp.employeeNumber,
          category: params.category,
          titleAr: params.titleAr,
          titleEn: params.titleEn,
          bodyAr: params.bodyAr,
          bodyEn: params.bodyEn,
          entityId: params.entityId,
          statusBadge: params.statusBadge,
          fcmDelivered: getNotificationPermissionState() === 'granted',
        }).catch((err) => console.error('FCM Firestore push dispatch warning:', err));
      }
    },
    [db, currentEmployee, firebaseUser, fcmTokens]
  );

  // Auto-sync device FCM push token whenever browser permission is already granted for signed-in user
  useEffect(() => {
    if (
      !firebaseUser ||
      !currentEmployee ||
      !db ||
      !firebaseSyncStats.fcmSupported ||
      firebaseSyncStats.fcmPermission !== 'granted' ||
      !(db.settings.fcmEnabled ?? true)
    ) {
      return;
    }
    const key = `${firebaseUser.uid}_${currentEmployee.id}`;
    if (fcmAutoRegisteredKeyRef.current === key) return;
    fcmAutoRegisteredKeyRef.current = key;

    const configuredVapid = (db.settings.fcmVapidKey || '').trim();
    void requestFcmDeviceToken(configuredVapid)
      .then((res) => {
        if (!res.ok) return;
        const tokenVal =
          res.token ||
          (() => {
            try {
              return (
                localStorage.getItem('ef3_fcm_token') ||
                `web_push_${sanitizeFirestoreId(currentEmployee.employeeNumber)}_${Date.now()}`
              );
            } catch {
              return `web_push_${sanitizeFirestoreId(currentEmployee.employeeNumber)}_${Date.now()}`;
            }
          })();
        setFirebaseSyncStats((prev) => ({
          ...prev,
          fcmPermission: res.permission,
          fcmCurrentToken: tokenVal,
        }));
        try {
          localStorage.setItem('ef3_fcm_token', tokenVal);
        } catch {
          // ignore
        }
        const tokenId = sanitizeFirestoreId(
          `fcm_${firebaseUser.uid.slice(0, 24)}_${currentEmployee.id}`
        );
        return saveFcmTokenToFirestore({
          tokenId,
          ownerUid: firebaseUser.uid,
          employeeId: currentEmployee.id,
          employeeNumber: currentEmployee.employeeNumber,
          token: tokenVal,
          platform: detectPushPlatform(),
        });
      })
      .catch(() => {});
  }, [
    firebaseUser,
    currentEmployee,
    db,
    firebaseSyncStats.fcmSupported,
    firebaseSyncStats.fcmPermission,
  ]);

  const enableFcmNotifications = useCallback(
    async (vapidKeyOverride?: string): Promise<ActionResult> => {
      if (!db) return { ok: false, messageAr: 'النظام غير جاهز', messageEn: 'System not ready' };
      const effectiveVapid = (vapidKeyOverride ?? db.settings.fcmVapidKey ?? '').trim();
      if (vapidKeyOverride !== undefined) {
        setDb((prev) =>
          prev
            ? {
                ...prev,
                settings: { ...prev.settings, fcmEnabled: true, fcmVapidKey: effectiveVapid },
              }
            : prev
        );
      }

      const res = await requestFcmDeviceToken(effectiveVapid);
      const tokenVal = res.token || `web_push_${sanitizeFirestoreId(currentEmployee?.employeeNumber || 'device')}_${Date.now()}`;

      setFirebaseSyncStats((prev) => ({
        ...prev,
        fcmPermission: res.permission,
        fcmCurrentToken: res.ok ? tokenVal : prev.fcmCurrentToken,
      }));

      if (!res.ok) {
        return { ok: false, messageAr: res.messageAr, messageEn: res.messageEn };
      }

      try {
        localStorage.setItem('ef3_fcm_token', tokenVal);
      } catch {
        // ignore storage restrictions
      }

      if (firebaseUser && currentEmployee) {
        const tokenId = sanitizeFirestoreId(
          `fcm_${firebaseUser.uid.slice(0, 24)}_${currentEmployee.id}`
        );
        await saveFcmTokenToFirestore({
          tokenId,
          ownerUid: firebaseUser.uid,
          employeeId: currentEmployee.id,
          employeeNumber: currentEmployee.employeeNumber,
          token: tokenVal,
          platform: detectPushPlatform(),
        }).catch((err) => console.error('Save FCM token warning:', err));
      }

      return {
        ok: true,
        messageAr: res.messageAr,
        messageEn: res.messageEn,
        data: { token: res.token || null, hasFcmToken: res.hasFcmToken },
      };
    },
    [db, firebaseUser, currentEmployee]
  );

  const disableFcmNotifications = useCallback(async (): Promise<ActionResult> => {
    await revokeFcmDeviceToken();
    try {
      localStorage.removeItem('ef3_fcm_token');
    } catch {
      // ignore
    }
    if (firebaseUser && currentEmployee) {
      const tokenId = sanitizeFirestoreId(
        `fcm_${firebaseUser.uid.slice(0, 24)}_${currentEmployee.id}`
      );
      await deactivateFcmTokenInFirestore(tokenId).catch(() => {});
    }
    setFirebaseSyncStats((prev) => ({
      ...prev,
      fcmCurrentToken: null,
    }));
    return {
      ok: true,
      messageAr: 'تم إلغاء تسجيل رمز الإشعارات الفورية لهذا الجهاز.',
      messageEn: 'Push notification token unregistered for this device.',
    };
  }, [firebaseUser, currentEmployee]);

  const sendTestFcmNotification = useCallback(async (): Promise<ActionResult> => {
    if (!currentEmployee) {
      return { ok: false, messageAr: 'لا يوجد موظف مرتبط بالجلسة.', messageEn: 'No active employee.' };
    }
    dispatchEmployeePushAlert({
      targetEmployeeId: currentEmployee.id,
      category: 'system',
      titleAr: 'اختبار نظام الإشعارات الفورية',
      titleEn: 'Instant Push Notification Test Alert',
      bodyAr: `تم التحقق من جاهزية قناة الإشعارات الفورية للموظف ${currentEmployee.fullNameAr}.`,
      bodyEn: `Real-time push notification channel verified for ${currentEmployee.fullNameEn}.`,
      entityId: `test_${Date.now()}`,
      statusBadge: 'PUSH_OK',
    });
    return {
      ok: true,
      messageAr: 'تم إرسال إشعار فوري تجريبي بنجاح.',
      messageEn: 'Test push notification dispatched.',
    };
  }, [currentEmployee, dispatchEmployeePushAlert]);

  const appendAudit = useCallback(
    (
      snapshot: HrmsDatabaseSnapshot,
      actor: UserAccount | null,
      action: string,
      entity: string,
      entityId: string,
      detailsAr: string,
      detailsEn: string,
      options?: {
        outcome?: 'allowed' | 'denied';
        changesSummary?: string;
      }
    ): AuditLogEntry[] => {
      const emp = actor ? snapshot.employees.find((e) => e.id === actor.employeeId) : null;
      const entry: AuditLogEntry = {
        id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        actorUserId: actor?.id || 'system',
        actorName: emp?.fullNameAr || actor?.username || 'System',
        action,
        entity,
        entityId,
        outcome: options?.outcome || 'allowed',
        changesSummary: options?.changesSummary,
        detailsAr,
        detailsEn,
        ipAddress: '10.14.22.104',
        createdAt: new Date().toISOString(),
      };
      return [entry, ...snapshot.auditLogs].slice(0, 250);
    },
    []
  );

  const recordSecurityAudit = useCallback(
    (params: {
      action: string;
      entity: string;
      entityId: string;
      outcome: 'allowed' | 'denied';
      detailsAr: string;
      detailsEn: string;
      changesSummary?: string;
    }) => {
      const entryId = `aud_sec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const entry: AuditLogEntry = {
        id: entryId,
        actorUserId: currentUser?.id || 'anonymous',
        actorName: currentEmployee?.fullNameAr || currentUser?.username || 'Anonymous',
        action: params.action,
        entity: params.entity,
        entityId: params.entityId,
        outcome: params.outcome,
        changesSummary: params.changesSummary,
        detailsAr: params.detailsAr,
        detailsEn: params.detailsEn,
        ipAddress: '10.14.22.104',
        createdAt: new Date().toISOString(),
      };
      setDb((prev) =>
        prev
          ? {
              ...prev,
              auditLogs: [entry, ...prev.auditLogs].slice(0, 250),
            }
          : prev
      );
      if (firebaseUser) {
        void syncAuditLogToFirestore(entry, firebaseUser.uid).catch(() => {});
        void firebaseUser
          .getIdToken()
          .then((token) =>
            fetch('/api/hrms/audit', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify(entry),
            })
          )
          .catch(() => {});
      }
    },
    [currentUser, currentEmployee, firebaseUser]
  );

  const getEffectivePermissions = useCallback(
    (user: UserAccount): Record<ModuleKey, PermissionAction[]> => {
      const result = {} as Record<ModuleKey, PermissionAction[]>;
      const role = db?.roles.find((r) => r.code === user.roleCode);
      const overrides = db?.userPermissionOverrides.filter((o) => o.userId === user.id) || [];

      for (const mod of MODULES_META) {
        const base = new Set<PermissionAction>(role?.permissions[mod.key] || []);
        for (const ov of overrides) {
          if (ov.module !== mod.key) continue;
          if (ov.effect === 'grant') base.add(ov.action);
          if (ov.effect === 'revoke') base.delete(ov.action);
        }
        result[mod.key] = Array.from(base);
      }
      return result;
    },
    [db]
  );

  const hasPermission = useCallback(
    (module: ModuleKey, action: PermissionAction = 'view', userOverride?: UserAccount | null): boolean => {
      const targetUser = userOverride !== undefined ? userOverride : currentUser;
      if (!targetUser || !db) return false;
      if (!targetUser.isActive || targetUser.isLocked) return false;
      if (targetUser.approvalStatus === 'pending_approval' || targetUser.approvalStatus === 'rejected') {
        return false;
      }
      if (targetUser.roleCode === 'super_admin') {
        const explicitRevoke = db.userPermissionOverrides.find(
          (o) => o.userId === targetUser.id && o.module === module && o.action === action && o.effect === 'revoke'
        );
        return !explicitRevoke;
      }
      const eff = getEffectivePermissions(targetUser);
      return (eff[module] || []).includes(action);
    },
    [currentUser, db, getEffectivePermissions]
  );

  const hrCapabilities = useMemo<HrCapabilities>(
    () =>
      getHrCapabilities(
        currentUser,
        db?.roles || [],
        db?.userPermissionOverrides || []
      ),
    [currentUser, db?.roles, db?.userPermissionOverrides]
  );

  const createSessionForUser = useCallback(
    (snapshot: HrmsDatabaseSnapshot, user: UserAccount, method: AuthMethod, identifier: string) => {
      const sess: UserSession = {
        id: `sess_${generateTokenHex(12)}`,
        userId: user.id,
        deviceLabel: navigator.userAgent.includes('Mobile') ? 'Mobile Browser' : 'Command Browser Terminal',
        ipAddress: '10.14.22.104',
        csrfToken: generateTokenHex(16),
        createdAt: new Date().toISOString(),
        lastActiveAt: new Date().toISOString(),
        isActive: true,
      };
      const attempt = {
        id: `la_${Date.now()}`,
        identifier,
        method,
        ipAddress: '10.14.22.104',
        userAgent: navigator.userAgent.slice(0, 80),
        success: true,
        createdAt: new Date().toISOString(),
      };
      const updatedUsers = snapshot.users.map((u) =>
        u.id === user.id ? { ...u, lastLoginAt: new Date().toISOString() } : u
      );
      const next: HrmsDatabaseSnapshot = {
        ...snapshot,
        updatedAt: new Date().toISOString(),
        users: updatedUsers,
        sessions: [sess, ...snapshot.sessions],
        loginAttempts: [attempt, ...snapshot.loginAttempts].slice(0, 100),
        auditLogs: appendAudit(
          snapshot,
          user,
          'AUTH_LOGIN',
          'user_sessions',
          sess.id,
          `تسجيل دخول ناجح عبر (${method})`,
          `Successful authentication via (${method})`
        ),
      };
      return { next, sess };
    },
    [appendAudit]
  );

  const loginWithPassword = useCallback(
    async (identifier: string, password: string): Promise<ActionResult> => {
      if (!db) return { ok: false, messageAr: 'النظام قيد التهيئة', messageEn: 'System initializing' };
      const cleanId = identifier.trim().toLowerCase();
      let workingDb = db;
      if (workingDb.users.length === 0 && !cleanId.includes('@')) {
        workingDb = await createSeedSnapshot();
      }
      const user = workingDb.users.find(
        (u) =>
          u.username.toLowerCase() === cleanId ||
          u.email.toLowerCase() === cleanId ||
          u.phone.toLowerCase() === cleanId
      );
      const pwdHash = await hashPassword(password);

      if (!user) {
        if (cleanId.includes('@')) {
          try {
            const cred = await signInWithEmailAndPassword(firebaseAuth, cleanId, password);
            return await finalizeFirebaseSession(cred.user, 'email_firebase', cleanId, undefined, {
              passwordHash: pwdHash,
            });
          } catch {
            // proceed to log failed attempt below
          }
        }
        setDb((prev) =>
          prev
            ? {
                ...prev,
                loginAttempts: [
                  {
                    id: `la_${Date.now()}`,
                    identifier: cleanId,
                    method: 'password' as const,
                    ipAddress: '10.14.22.104',
                    userAgent: navigator.userAgent.slice(0, 80),
                    success: false,
                    reason: 'Account not found',
                    createdAt: new Date().toISOString(),
                  },
                  ...prev.loginAttempts,
                ].slice(0, 100),
              }
            : prev
        );
        return {
          ok: false,
          messageAr: 'بيانات الدخول غير صحيحة.',
          messageEn: 'Invalid credentials.',
        };
      }

      if (user.approvalStatus === 'pending_approval') {
        return {
          ok: false,
          messageAr: 'حسابك مربوط بالرقم الوظيفي وبانتظار موافقة مسؤول الموارد البشرية أو مدير النظام للتفعيل.',
          messageEn: 'Your account is pending administrator approval before activation.',
        };
      }

      if (user.approvalStatus === 'rejected') {
        return {
          ok: false,
          messageAr: 'تم رفض طلب تفعيل هذا الحساب. يرجى مراجعة شؤون الأفراد.',
          messageEn: 'Account registration request was rejected.',
        };
      }

      if (!user.isActive || user.isLocked) {
        return {
          ok: false,
          messageAr: 'الحساب معطل أو مقفل أمنياً. يرجى مراجعة مدير النظام.',
          messageEn: 'Account is disabled or security-locked. Contact administrator.',
        };
      }

      if (user.passwordHash !== pwdHash) {
        const userIdentifiers = new Set([
          cleanId,
          user.username.toLowerCase(),
          user.email.toLowerCase(),
          user.phone.toLowerCase(),
        ]);
        const boundaryMs = Math.max(
          user.lastLoginAt ? new Date(user.lastLoginAt).getTime() : 0,
          user.unlockedAt ? new Date(user.unlockedAt).getTime() : 0
        );
        let consecutiveFails = 0;
        for (const attempt of db.loginAttempts) {
          if (!userIdentifiers.has(attempt.identifier.toLowerCase())) continue;
          const attemptMs = new Date(attempt.createdAt).getTime();
          if (attemptMs <= boundaryMs || attempt.success) break;
          consecutiveFails += 1;
        }
        const recentFails = consecutiveFails + 1;
        const shouldLock = recentFails >= Math.max(3, db.settings.maxFailedLoginAttempts);

        setDb((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            users: shouldLock
              ? prev.users.map((u) => (u.id === user.id ? { ...u, isLocked: true } : u))
              : prev.users,
            loginAttempts: [
              {
                id: `la_${Date.now()}`,
                identifier: cleanId,
                method: 'password' as const,
                ipAddress: '10.14.22.104',
                userAgent: navigator.userAgent.slice(0, 80),
                success: false,
                reason: shouldLock ? 'Locked after max failed attempts' : 'Wrong password',
                createdAt: new Date().toISOString(),
              },
              ...prev.loginAttempts,
            ].slice(0, 100),
            notifications: shouldLock
              ? [
                  {
                    id: `not_${Date.now()}`,
                    userId: 'all',
                    category: 'security',
                    titleAr: 'قفل حساب تلقائي بسبب محاولات دخول فاشلة',
                    titleEn: 'Automatic Account Lockout',
                    bodyAr: `تم قفل الحساب (${user.username}) بعد تجاوز الحد الأقصى لمحاولات الدخول الفاشلة.`,
                    bodyEn: `Account (${user.username}) locked after exceeding max failed login attempts.`,
                    isRead: false,
                    createdAt: new Date().toISOString(),
                  },
                  ...prev.notifications,
                ]
              : prev.notifications,
          };
        });

        return {
          ok: false,
          messageAr: shouldLock
            ? 'تم قفل الحساب لتجاوز الحد المسموح من المحاولات الفاشلة.'
            : 'بيانات الدخول غير صحيحة.',
          messageEn: shouldLock
            ? 'Account locked due to too many failed attempts.'
            : 'Invalid credentials.',
        };
      }

      const { next, sess } = createSessionForUser(workingDb, user, 'password', cleanId);
      setDb(next);
      setActiveSessionId(sess.id);

      if (!firebaseAuth.currentUser && user.email && user.firebaseUid) {
        void signInWithEmailAndPassword(firebaseAuth, user.email, password).catch(() => {});
      }

      return {
        ok: true,
        messageAr: 'تم تسجيل الدخول بنجاح.',
        messageEn: 'Signed in successfully.',
      };
    },
    [db, createSessionForUser]
  );

  const mapFirebaseAuthError = (error: unknown): { ar: string; en: string } => {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('auth/operation-not-allowed')) {
      return {
        ar: 'يجب تفعيل مزوّد الدخول (البريد الإلكتروني أو رقم الهاتف) من إعدادات المصادقة أولاً.',
        en: 'Sign-in provider must be enabled in Authentication settings first.',
      };
    }
    if (msg.includes('auth/invalid-credential') || msg.includes('auth/wrong-password') || msg.includes('auth/user-not-found')) {
      return {
        ar: 'بيانات الدخول غير صحيحة أو الحساب غير مسجل.',
        en: 'Invalid credentials or account not registered.',
      };
    }
    if (msg.includes('auth/email-already-in-use')) {
      return {
        ar: 'البريد الإلكتروني مسجل مسبقاً في نظام المصادقة.',
        en: 'Email address is already registered.',
      };
    }
    if (msg.includes('auth/weak-password')) {
      return {
        ar: 'كلمة المرور ضعيفة جداً (يجب أن تكون 6 أحرف على الأقل).',
        en: 'Password must be at least 6 characters.',
      };
    }
    if (msg.includes('auth/invalid-phone-number')) {
      return {
        ar: 'صيغة رقم الهاتف غير صحيحة. استخدم الصيغة الدولية مثل +966501110001.',
        en: 'Invalid phone number format. Use E.164 format such as +966501110001.',
      };
    }
    if (msg.includes('auth/invalid-verification-code')) {
      return {
        ar: 'رمز التحقق المرسل غير صحيح.',
        en: 'Invalid SMS verification code.',
      };
    }
    if (msg.includes('auth/code-expired')) {
      return {
        ar: 'انتهت صلاحية رمز التحقق، يرجى طلب رمز جديد.',
        en: 'SMS verification code expired. Please request a new code.',
      };
    }
    if (msg.includes('auth/billing-not-enabled') || msg.includes('auth/quota-exceeded')) {
      return {
        ar: 'خدمة رسائل الهاتف SMS تتطلب تفعيل باقة الرسائل لدى المزود أو إضافة أرقام اختبار.',
        en: 'Phone SMS requires an active SMS plan or configured test phone numbers.',
      };
    }
    if (msg.includes('auth/too-many-requests')) {
      return {
        ar: 'تم تجاوز عدد المحاولات المسموح مؤقتاً، يرجى الانتظار والمحاولة لاحقاً.',
        en: 'Too many requests. Please wait and try again later.',
      };
    }
    if (msg.includes('popup-closed-by-user') || msg.includes('cancelled-popup-request')) {
      return {
        ar: 'تم إغلاق نافذة تسجيل الدخول.',
        en: 'Sign-in popup was closed.',
      };
    }
    return {
      ar: `خطأ في المصادقة السحابية: ${msg}`,
      en: `Cloud authentication error: ${msg}`,
    };
  };

  const finalizeFirebaseSession = useCallback(
    async (
      fbUser: User,
      method: 'google_firebase' | 'email_firebase' | 'phone_firebase',
      identifierLabel: string,
      preferredEmployeeNumber?: string,
      options?: {
        passwordHash?: string;
        preferredUsername?: string;
        preferredEmployee?: Employee;
      }
    ): Promise<ActionResult> => {
      if (!db) {
        return { ok: false, messageAr: 'النظام قيد التهيئة', messageEn: 'System initializing' };
      }

      const email = (fbUser.email || '').trim().toLowerCase();
      const phone = (fbUser.phoneNumber || '').trim();
      const normalizeDigits = (val: string) => val.replace(/\D/g, '').slice(-9);
      const phoneTail = phone ? normalizeDigits(phone) : '';
      const cleanFbUid = sanitizeFirestoreId(fbUser.uid);

      const isPhoneProvider =
        fbUser.providerData.some((p) => p.providerId === 'phone') || Boolean(phone);
      const canSyncFirestore = fbUser.emailVerified || isPhoneProvider;

      let matchedUser = db.users.find(
        (u) =>
          u.firebaseUid === fbUser.uid ||
          u.id === cleanFbUid ||
          (email && u.email.toLowerCase() === email) ||
          (phoneTail && normalizeDigits(u.phone) === phoneTail)
      );

      let matchedEmp =
        options?.preferredEmployee ||
        (matchedUser && db.employees.find((e) => e.id === matchedUser?.employeeId)) ||
        (preferredEmployeeNumber
          ? db.employees.find((e) => e.employeeNumber.toLowerCase() === preferredEmployeeNumber.toLowerCase())
          : undefined) ||
        db.employees.find(
          (e) =>
            (email && e.email.toLowerCase() === email) ||
            (phoneTail && normalizeDigits(e.phone) === phoneTail)
        );

      let isAdmin = false;
      let roleCode = matchedUser?.roleCode || 'employee';
      let remoteProfile: RemoteUserRecord | null = null;

      if (canSyncFirestore) {
        const res = await ensureFirebaseUserDocuments(
          fbUser,
          matchedEmp?.employeeNumber || preferredEmployeeNumber,
          matchedEmp?.email,
          {
            username: options?.preferredUsername || matchedUser?.username,
            employeeId: matchedEmp?.id,
            displayName: matchedEmp?.fullNameAr || fbUser.displayName || undefined,
          }
        );
        isAdmin = res.isAdmin;
        roleCode = res.roleCode;
        remoteProfile = res.remoteProfile;
      } else {
        remoteProfile = await fetchOwnUserProfileFromFirestore(fbUser.uid);
        if (remoteProfile) {
          roleCode = remoteProfile.roleCode || roleCode;
        }
        if (email === BOOTSTRAPPED_ADMIN_EMAIL && fbUser.emailVerified) {
          isAdmin = true;
          roleCode = 'super_admin';
        }
      }

      if (!matchedUser && remoteProfile) {
        matchedUser = db.users.find(
          (u) =>
            u.firebaseUid === remoteProfile?.uid ||
            u.id === remoteProfile?.uid ||
            (remoteProfile?.username &&
              u.username.toLowerCase() === remoteProfile.username.toLowerCase()) ||
            (remoteProfile?.email && u.email.toLowerCase() === remoteProfile.email.toLowerCase())
        );
      }

      if (!matchedEmp && remoteProfile) {
        matchedEmp =
          (remoteProfile.employeeId && db.employees.find((e) => e.id === remoteProfile?.employeeId)) ||
          (remoteProfile.employeeNumber &&
            db.employees.find(
              (e) => e.employeeNumber.toLowerCase() === remoteProfile?.employeeNumber?.toLowerCase()
            )) ||
          (remoteProfile.email &&
            db.employees.find((e) => e.email.toLowerCase() === remoteProfile?.email.toLowerCase())) ||
          undefined;
      }

      setFirebaseUser(fbUser);
      setFirebaseSyncStats((prev) => ({
        ...prev,
        authReady: true,
        connected: true,
        uid: fbUser.uid,
        email: fbUser.email || matchedEmp?.email || remoteProfile?.email || null,
        phoneNumber: fbUser.phoneNumber || null,
        emailVerified: fbUser.emailVerified,
        isAdmin,
      }));

      let snapshotToUpdate = db;

      if (!matchedUser && (isAdmin || email === BOOTSTRAPPED_ADMIN_EMAIL)) {
        matchedUser = db.users.find((u) => u.roleCode === 'super_admin') || db.users[0];
      }

      if (!matchedUser) {
        let targetEmp = matchedEmp;
        if (!targetEmp) {
          const generatedEmpId = sanitizeFirestoreId(
            remoteProfile?.employeeId || `emp_usr_${cleanFbUid.slice(0, 12)}`
          );
          const generatedEmpNo = (
            remoteProfile?.employeeNumber ||
            preferredEmployeeNumber ||
            `EF3-${String(1100 + snapshotToUpdate.employees.length)}`
          ).toUpperCase();
          const resolvedName =
            remoteProfile?.displayName ||
            fbUser.displayName ||
            (email ? email.split('@')[0] : phone || 'منسوب جديد');

          targetEmp = {
            id: generatedEmpId,
            employeeNumber: generatedEmpNo,
            nationalId: `10${String(Date.now()).slice(-8)}`,
            fullNameAr: resolvedName,
            fullNameEn: resolvedName,
            rankAr: 'فرد ميداني',
            rankEn: 'Field Personnel',
            phone: phone || remoteProfile?.phone || '+966500000000',
            email: email || remoteProfile?.email || `${cleanFbUid}@ef3.gov.sa`,
            branchId: snapshotToUpdate.branches[0]?.id || 'br_hq',
            departmentId: snapshotToUpdate.departments[0]?.id || 'dept_ops',
            jobTitleId:
              snapshotToUpdate.jobTitles[4]?.id || snapshotToUpdate.jobTitles[0]?.id || 'jt_field',
            workLocationId: snapshotToUpdate.workLocations[0]?.id || 'loc_hq',
            shiftId: snapshotToUpdate.shifts[0]?.id || 'sh_morning',
            baseSalary: 7000,
            housingAllowance: 1750,
            transportAllowance: 700,
            fieldAllowance: 1200,
            status: 'active',
            joinDate: new Date().toISOString().slice(0, 10),
          };
          snapshotToUpdate = {
            ...snapshotToUpdate,
            employees: [targetEmp, ...snapshotToUpdate.employees],
          };
          if (isAdmin && canSyncFirestore) {
            void syncEmployeeToFirestore(targetEmp, fbUser.uid, false).catch(() => {});
          }
        }

        const effectiveRole: RoleCode = isAdmin
          ? 'super_admin'
          : 'employee'; // Never auto-elevate unlinked self-registered accounts

        const autoPending = !isAdmin && (!remoteProfile || !remoteProfile.isActive || remoteProfile.approvalStatus === 'pending_approval');

        const newAccount: UserAccount = {
          id: cleanFbUid,
          firebaseUid: fbUser.uid,
          employeeId: targetEmp.id,
          username: (
            remoteProfile?.username ||
            options?.preferredUsername ||
            extractSuggestedNameFromEmail(email).suggestedUsername ||
            (phoneTail
              ? `mob_${phoneTail}`
              : `usr_${fbUser.uid.slice(0, 6)}`)
          ).slice(0, 32),
          email: email || remoteProfile?.email || targetEmp.email,
          phone: phone || remoteProfile?.phone || targetEmp.phone,
          passwordHash: options?.passwordHash || (await hashPassword(generateTokenHex(16))),
          roleCode: effectiveRole,
          isActive: autoPending ? false : true,
          isLocked: remoteProfile ? remoteProfile.isLocked : false,
          approvalStatus: autoPending ? 'pending_approval' : 'approved',
          mustChangePassword: remoteProfile?.mustChangePassword || false,
          profileCompleted: resolveProfileCompletedFlag({
            remoteProfileCompleted: remoteProfile?.profileCompleted,
            isAdmin,
            isExistingLegacyUser: Boolean(
              remoteProfile && remoteProfile.profileCompleted === undefined
            ),
            mustChangePassword: remoteProfile?.mustChangePassword,
          }),
          profileCompletedAt: remoteProfile?.profileCompletedAt,
          emergencyContactName: remoteProfile?.emergencyContactName,
          emergencyContactPhone: remoteProfile?.emergencyContactPhone,
          addressAr: remoteProfile?.addressAr,
          emailVerified: fbUser.emailVerified,
          phoneVerified: isPhoneProvider || Boolean(phone),
          pendingCloudSync: !canSyncFirestore,
          createdAt: remoteProfile?.createdAt || new Date().toISOString(),
        };
        matchedUser = newAccount;
        snapshotToUpdate = {
          ...snapshotToUpdate,
          users: [newAccount, ...snapshotToUpdate.users],
        };
      } else {
        const updatedMatched: UserAccount = {
          ...matchedUser,
          firebaseUid: fbUser.uid,
          employeeId: matchedEmp?.id || remoteProfile?.employeeId || matchedUser.employeeId,
          username: remoteProfile?.username || matchedUser.username,
          email: email || matchedUser.email,
          phone: phone || remoteProfile?.phone || matchedUser.phone,
          passwordHash: options?.passwordHash || matchedUser.passwordHash,
          roleCode: isAdmin
            ? 'super_admin'
            : ((remoteProfile?.roleCode || matchedUser.roleCode) as RoleCode),
          isActive: remoteProfile ? remoteProfile.isActive : matchedUser.isActive,
          isLocked: remoteProfile ? remoteProfile.isLocked : matchedUser.isLocked,
          approvalStatus: remoteProfile?.approvalStatus || matchedUser.approvalStatus,
          mustChangePassword:
            remoteProfile?.mustChangePassword ?? matchedUser.mustChangePassword,
          profileCompleted: resolveProfileCompletedFlag({
            localProfileCompleted: matchedUser.profileCompleted,
            remoteProfileCompleted: remoteProfile?.profileCompleted,
            isAdmin,
            isExistingLegacyUser: Boolean(matchedUser.lastLoginAt),
            mustChangePassword:
              remoteProfile?.mustChangePassword ?? matchedUser.mustChangePassword,
          }),
          profileCompletedAt:
            remoteProfile?.profileCompletedAt || matchedUser.profileCompletedAt,
          emergencyContactName:
            remoteProfile?.emergencyContactName || matchedUser.emergencyContactName,
          emergencyContactPhone:
            remoteProfile?.emergencyContactPhone || matchedUser.emergencyContactPhone,
          addressAr: remoteProfile?.addressAr || matchedUser.addressAr,
          emailVerified: fbUser.emailVerified || matchedUser.emailVerified,
          phoneVerified: isPhoneProvider || Boolean(phone) || matchedUser.phoneVerified,
          pendingCloudSync: canSyncFirestore ? false : matchedUser.pendingCloudSync,
        };
        matchedUser = updatedMatched;
        snapshotToUpdate = {
          ...snapshotToUpdate,
          users: snapshotToUpdate.users.map((u) =>
            u.id === updatedMatched.id ? updatedMatched : u
          ),
        };
      }

      if (matchedUser.approvalStatus === 'pending_approval' && !isAdmin) {
        setDb(snapshotToUpdate);
        void signOut(firebaseAuth).catch(() => {});
        return {
          ok: false,
          messageAr: 'تم استلام طلب تسجيل حسابك وربطه. يرجى انتظار موافقة مدير النظام لتفعيله.',
          messageEn: 'Your account registration is recorded and awaiting administrator approval.',
        };
      }

      if (!matchedUser.isActive || matchedUser.isLocked) {
        if (isAdmin) {
          const nowIso = new Date().toISOString();
          const recoveredUser: UserAccount = {
            ...matchedUser,
            isActive: true,
            isLocked: false,
            approvalStatus: 'approved',
            unlockedAt: nowIso,
          };
          matchedUser = recoveredUser;
          snapshotToUpdate = {
            ...snapshotToUpdate,
            users: snapshotToUpdate.users.map((u) =>
              u.id === recoveredUser.id ? recoveredUser : u
            ),
          };
        } else {
          void signOut(firebaseAuth).catch(() => {});
          return {
            ok: false,
            messageAr: 'الحساب المرتبط معطل أو مقفل أمنياً.',
            messageEn: 'Linked account is disabled or locked.',
          };
        }
      }

      const { next, sess } = createSessionForUser(snapshotToUpdate, matchedUser, method, identifierLabel);
      const syncedSnapshot: HrmsDatabaseSnapshot = {
        ...next,
        dbConfig: {
          ...next.dbConfig,
          activeEngine: 'firestore',
          lastTestedAt: new Date().toISOString(),
          lastTestStatus: 'ok',
          lastTestMessage: `Connected to Cloud Sync (${identifierLabel})`,
        },
      };

      setDb(syncedSnapshot);
      setActiveSessionId(sess.id);

      return {
        ok: true,
        messageAr: `تم تسجيل الدخول عبر البوابة السحابية (${identifierLabel}).`,
        messageEn: `Signed in via Cloud Auth (${identifierLabel}).`,
      };
    },
    [db, createSessionForUser]
  );

  const loginWithGoogleFirebase = useCallback(async (): Promise<ActionResult> => {
    try {
      const cred = await signInWithPopup(firebaseAuth, googleProvider);
      const email = (cred.user.email || '').trim().toLowerCase();
      if (!email) {
        return {
          ok: false,
          messageAr: 'لم يرجع مزوّد الدخول عنوان بريد إلكتروني صالح.',
          messageEn: 'Identity provider did not return a valid email address.',
        };
      }
      return await finalizeFirebaseSession(cred.user, 'google_firebase', email);
    } catch (error) {
      const mapped = mapFirebaseAuthError(error);
      return { ok: false, messageAr: mapped.ar, messageEn: mapped.en };
    }
  }, [finalizeFirebaseSession]);

  const loginWithEmailFirebase = useCallback(
    async (email: string, password: string): Promise<ActionResult> => {
      const cleanEmail = email.trim().toLowerCase();
      if (!cleanEmail || !password) {
        return {
          ok: false,
          messageAr: 'يرجى إدخال البريد الإلكتروني وكلمة المرور.',
          messageEn: 'Please enter email and password.',
        };
      }
      const pwdHash = await hashPassword(password);
      try {
        const cred = await signInWithEmailAndPassword(firebaseAuth, cleanEmail, password);
        return await finalizeFirebaseSession(cred.user, 'email_firebase', cleanEmail, undefined, {
          passwordHash: pwdHash,
        });
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        const matchedLocal = db?.users.find((u) => u.email.toLowerCase() === cleanEmail);
        if (
          matchedLocal &&
          !matchedLocal.firebaseUid &&
          matchedLocal.passwordHash === pwdHash &&
          (msg.includes('auth/operation-not-allowed') ||
            msg.includes('auth/user-not-found') ||
            msg.includes('auth/invalid-credential'))
        ) {
          return await loginWithPassword(cleanEmail, password);
        }
        if (msg.includes('auth/operation-not-allowed') && matchedLocal?.passwordHash === pwdHash) {
          return await loginWithPassword(cleanEmail, password);
        }
        const mapped = mapFirebaseAuthError(error);
        return { ok: false, messageAr: mapped.ar, messageEn: mapped.en };
      }
    },
    [db, finalizeFirebaseSession, loginWithPassword]
  );

  const registerWithEmailFirebase = useCallback(
    async (params: {
      employeeNumber: string;
      fullName: string;
      email: string;
      password: string;
    }): Promise<ActionResult> => {
      if (!db) {
        return { ok: false, messageAr: 'النظام غير جاهز', messageEn: 'System not ready' };
      }
      if (params.password.length < 8) {
        return {
          ok: false,
          messageAr: 'كلمة المرور يجب أن لا تقل عن 8 أحرف.',
          messageEn: 'Password must be at least 8 characters.',
        };
      }
      const cleanEmail = params.email.trim().toLowerCase();
      const empNo = params.employeeNumber.trim().toUpperCase();
      const suggested = extractSuggestedNameFromEmail(cleanEmail);

      // Verify against official employee registry & check duplicate registration
      const emp = db.employees.find((e) => e.employeeNumber.toUpperCase() === empNo);
      if (!emp) {
        return {
          ok: false,
          messageAr: 'الرقم الوظيفي غير مطابق لأي سجل في شؤون الأفراد.',
          messageEn: 'Employee number does not match any official personnel record.',
        };
      }
      if (db.users.some((u) => u.employeeId === emp.id)) {
        return {
          ok: false,
          messageAr: 'هذا الرقم الوظيفي مرتبط بحساب مسجل مسبقاً.',
          messageEn: 'This employee number already has a linked account.',
        };
      }
      if (db.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
        return {
          ok: false,
          messageAr: 'البريد الإلكتروني مسجل لحساب آخر في المنظومة.',
          messageEn: 'This email address is already registered.',
        };
      }

      const pwdHash = await hashPassword(params.password);
      try {
        const cred = await createUserWithEmailAndPassword(firebaseAuth, cleanEmail, params.password);
        await updateProfile(cred.user, {
          displayName: (params.fullName || suggested.suggestedName || emp.fullNameAr).slice(0, 120),
        });
        await sendEmailVerification(cred.user).catch(() => {});

        const nowIso = new Date().toISOString();
        const pendingUser: UserAccount = {
          id: sanitizeFirestoreId(cred.user.uid),
          firebaseUid: cred.user.uid,
          employeeId: emp.id,
          username: suggested.suggestedUsername || `emp_${empNo.toLowerCase()}`,
          email: cleanEmail,
          phone: emp.phone,
          passwordHash: pwdHash,
          roleCode: 'employee', // Strictly enforce lowest privilege on self-registration
          isActive: false, // Pending admin approval
          isLocked: false,
          approvalStatus: 'pending_approval',
          mustChangePassword: false,
          profileCompleted: false,
          emailVerified: cred.user.emailVerified,
          phoneVerified: false,
          pendingCloudSync: true,
          createdAt: nowIso,
        };

        try {
          const token = await cred.user.getIdToken();
          await fetch('/api/auth/smart-register/complete', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              employeeNumber: emp.employeeNumber,
              email: cleanEmail,
              username: pendingUser.username,
              phone: emp.phone,
            }),
          });
        } catch {
          // Offline / local fallback continues cleanly
        }

        setDb((prev) =>
          prev
            ? {
                ...prev,
                users: [pendingUser, ...prev.users],
                notifications: [
                  {
                    id: `not_reg_${Date.now()}`,
                    userId: 'all',
                    category: 'security',
                    titleAr: `طلب تسجيل حساب جديد (${emp.employeeNumber})`,
                    titleEn: `New Account Registration Pending (${emp.employeeNumber})`,
                    bodyAr: `المستخدم ${pendingUser.username} ربط البريد ${cleanEmail} بالرقم ${emp.employeeNumber} وبانتظار الاعتماد.`,
                    bodyEn: `User ${pendingUser.username} linked ${cleanEmail} to ${emp.employeeNumber} awaiting admin approval.`,
                    isRead: false,
                    createdAt: nowIso,
                  },
                  ...prev.notifications,
                ],
                auditLogs: appendAudit(
                  prev,
                  pendingUser,
                  'SMART_REGISTER_PENDING',
                  'users',
                  pendingUser.id,
                  `تسجيل ذكي بانتظار موافقة الإدارة للرقم ${emp.employeeNumber} (${cleanEmail})`,
                  `Smart registration pending approval for ${emp.employeeNumber} (${cleanEmail})`,
                  { outcome: 'allowed', changesSummary: `role=employee; status=pending_approval` }
                ),
              }
            : prev
        );

        await signOut(firebaseAuth).catch(() => {});

        return {
          ok: true,
          messageAr:
            'تم ربط حسابك بالرقم الوظيفي وإرسال رابط التحقق. الحساب بانتظار موافقة مدير النظام لتفعيله (لا تُمنح صلاحيات إدارية تلقائياً).',
          messageEn:
            'Account linked to employee number and verification email sent. Pending administrator approval before sign-in.',
        };
      } catch (error) {
        const mapped = mapFirebaseAuthError(error);
        return { ok: false, messageAr: mapped.ar, messageEn: mapped.en };
      }
    },
    [db, appendAudit]
  );

  const requestAutoRegisterOtp = useCallback(
    async (
      rawEmail: string
    ): Promise<ActionResult & { normalizedEmail?: string; expiresInSeconds?: number }> => {
      const normalizedEmail = rawEmail.trim().toLowerCase();
      if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        return {
          ok: false,
          messageAr: 'يرجى إدخال البريد الإلكتروني الرسمي بصيغة صحيحة.',
          messageEn: 'Please enter a valid official email address.',
        };
      }
      try {
        const resp = await fetch('/api/auth/auto-register/request-otp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: normalizedEmail }),
        });
        const data = (await resp.json()) as {
          ok?: boolean;
          normalizedEmail?: string;
          expiresInSeconds?: number;
          previewSandboxCode?: string;
          messageAr?: string;
          messageEn?: string;
        };

        if (!resp.ok || !data?.ok) {
          return {
            ok: false,
            messageAr: data?.messageAr || 'تعذر إرسال رمز التحقق.',
            messageEn: data?.messageEn || 'Failed to dispatch verification code.',
          };
        }

        if (data.previewSandboxCode) {
          const nowIso = new Date().toISOString();
          const expIso = new Date(
            Date.now() + (data.expiresInSeconds || 300) * 1000
          ).toISOString();
          setSimulatedOtps((prev) => [
            {
              id: `sim_auto_reg_${Date.now()}`,
              target: data.normalizedEmail || normalizedEmail,
              channel: 'email',
              purpose: 'auto_register',
              code: data.previewSandboxCode!,
              createdAt: nowIso,
              expiresAt: expIso,
            },
            ...prev.slice(0, 7),
          ]);
        }

        return {
          ok: true,
          normalizedEmail: data.normalizedEmail || normalizedEmail,
          expiresInSeconds: data.expiresInSeconds || 300,
          messageAr:
            data.messageAr ||
            'إذا كان البريد الإلكتروني مؤهلاً في السجل الرسمي، فقد تم إرسال رمز التحقق.',
          messageEn:
            data.messageEn ||
            'If this email matches an eligible official record, a verification code has been sent.',
        };
      } catch {
        return {
          ok: false,
          messageAr: 'تعذر الاتصال بالخادم لإرسال رمز التحقق.',
          messageEn: 'Network error while requesting verification code.',
        };
      }
    },
    []
  );

  const verifyAutoRegisterOtp = useCallback(
    async (
      rawEmail: string,
      otpCode: string
    ): Promise<
      ActionResult & {
        reasonCode?: string;
        verificationToken?: string;
        employeeProfile?: OfficialEmployeeProfileDto;
      }
    > => {
      const normalizedEmail = rawEmail.trim().toLowerCase();
      const cleanCode = otpCode.trim();
      if (!normalizedEmail || !/^\d{6}$/.test(cleanCode)) {
        return {
          ok: false,
          reasonCode: 'INVALID_OTP_FORMAT',
          messageAr: 'يرجى إدخال رمز التحقق المكون من 6 أرقام.',
          messageEn: 'Please enter the 6-digit verification code.',
        };
      }
      try {
        const resp = await fetch('/api/auth/auto-register/verify-otp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: normalizedEmail, otpCode: cleanCode }),
        });
        const data = (await resp.json()) as {
          ok?: boolean;
          reasonCode?: string;
          verificationToken?: string;
          employeeProfile?: OfficialEmployeeProfileDto;
          messageAr?: string;
          messageEn?: string;
        };

        if (!resp.ok || !data?.ok || !data.verificationToken || !data.employeeProfile) {
          return {
            ok: false,
            reasonCode: data?.reasonCode || 'VERIFY_FAILED',
            messageAr: data?.messageAr || 'تعذر التحقق من الرمز.',
            messageEn: data?.messageEn || 'Failed to verify OTP code.',
          };
        }

        return {
          ok: true,
          verificationToken: data.verificationToken,
          employeeProfile: data.employeeProfile,
          messageAr:
            'تم التحقق من البريد الإلكتروني بنجاح واستخراج البيانات الرسمية للموظف.',
          messageEn:
            'Email ownership verified and official employee profile extracted.',
        };
      } catch {
        return {
          ok: false,
          reasonCode: 'NETWORK_ERROR',
          messageAr: 'تعذر الاتصال بالخادم أثناء التحقق من الرمز.',
          messageEn: 'Network error during OTP verification.',
        };
      }
    },
    []
  );

  const completeAutoRegistration = useCallback(
    async (params: {
      email: string;
      password: string;
      verificationToken: string;
      officialProfile: OfficialEmployeeProfileDto;
    }): Promise<ActionResult & { reasonCode?: string }> => {
      if (!db) {
        return { ok: false, messageAr: 'النظام غير جاهز', messageEn: 'System not ready' };
      }
      if (params.password.length < 8) {
        return {
          ok: false,
          messageAr: 'كلمة المرور يجب أن لا تقل عن 8 أحرف.',
          messageEn: 'Password must be at least 8 characters.',
        };
      }

      const cleanEmail = params.email.trim().toLowerCase();
      const pwdHash = await hashPassword(params.password);
      suppressAutoMeSyncRef.current = true;
      let createdCredUser: User | null = null;

      try {
        const cred = await createUserWithEmailAndPassword(
          firebaseAuth,
          cleanEmail,
          params.password
        );
        createdCredUser = cred.user;
        await updateProfile(cred.user, {
          displayName: params.officialProfile.fullNameAr.slice(0, 120),
        }).catch(() => {});

        const idToken = await cred.user.getIdToken();
        const resp = await fetch('/api/auth/auto-register/complete', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            verificationToken: params.verificationToken,
          }),
        });

        const payload = (await resp.json()) as {
          ok?: boolean;
          reasonCode?: string;
          messageAr?: string;
          messageEn?: string;
          error?: string;
        };

        if (!resp.ok || !payload?.ok) {
          await cred.user.delete().catch(() => {});
          await signOut(firebaseAuth).catch(() => {});
          return {
            ok: false,
            reasonCode: payload?.reasonCode || 'REGISTRATION_FAILED',
            messageAr:
              payload?.messageAr ||
              'تعذر إتمام ربط الحساب بالسجل الوظيفي.',
            messageEn:
              payload?.messageEn ||
              payload?.error ||
              'Failed to complete employee registration.',
          };
        }

        // Atomic Firestore transaction for /users/{uid} and /users/{uid}/private/info
        await commitAutoRegistrationFirestoreTransaction({
          uid: cred.user.uid,
          email: cleanEmail,
          employeeId: params.officialProfile.employeeId,
          employeeNumber: params.officialProfile.employeeNumber,
          fullName: params.officialProfile.fullNameAr,
          departmentId: params.officialProfile.departmentId,
          siteId: params.officialProfile.workLocationId,
          unitId: params.officialProfile.unitId,
        }).catch(() => {
          // Non-fatal if offline; backend PostgreSQL binding is authoritative
        });

        const nowIso = new Date().toISOString();
        const suggested = extractSuggestedNameFromEmail(cleanEmail);
        const pendingUser: UserAccount = {
          id: sanitizeFirestoreId(cred.user.uid),
          firebaseUid: cred.user.uid,
          employeeId: params.officialProfile.employeeId,
          employeeNumber: params.officialProfile.employeeNumber,
          username:
            suggested.suggestedUsername ||
            `emp_${params.officialProfile.employeeNumber.toLowerCase()}`,
          email: cleanEmail,
          phone: '',
          passwordHash: pwdHash,
          roleCode: 'employee',
          assignedDepartmentId: params.officialProfile.departmentId,
          assignedSiteId: params.officialProfile.workLocationId,
          assignedUnitId: params.officialProfile.unitId || undefined,
          isActive: false,
          isLocked: false,
          approvalStatus: 'pending_approval',
          registrationStatus: 'pending_approval',
          mustChangePassword: false,
          profileCompleted: false,
          emailVerified: true,
          phoneVerified: false,
          pendingCloudSync: false,
          createdAt: nowIso,
        };

        setDb((prev) =>
          prev
            ? {
                ...prev,
                users: [
                  pendingUser,
                  ...prev.users.filter((u) => u.id !== pendingUser.id),
                ],
                notifications: [
                  {
                    id: `not_autoreg_${Date.now()}`,
                    userId: 'all',
                    category: 'security',
                    titleAr: `طلب تسجيل جديد (${params.officialProfile.employeeNumber})`,
                    titleEn: `New Registration Request (${params.officialProfile.employeeNumber})`,
                    bodyAr: `تم توثيق بريد ${params.officialProfile.fullNameAr} (${params.officialProfile.employeeNumber}) وإدراج طلبه بانتظار موافقة الإدارة.`,
                    bodyEn: `Verified ${params.officialProfile.fullNameEn} (${params.officialProfile.employeeNumber}); awaiting admin approval.`,
                    isRead: false,
                    createdAt: nowIso,
                  },
                  ...prev.notifications,
                ],
                auditLogs: appendAudit(
                  prev,
                  pendingUser,
                  'AUTO_REGISTER_COMPLETED',
                  'users',
                  pendingUser.id,
                  `إنشاء حساب للموظف ${params.officialProfile.fullNameAr} (${params.officialProfile.employeeNumber}) بانتظار الاعتماد`,
                  `Created pending employee account for ${params.officialProfile.employeeNumber} (${cleanEmail})`,
                  {
                    outcome: 'allowed',
                    changesSummary: 'role=employee; emailVerified=true; registrationStatus=pending_approval',
                  }
                ),
              }
            : prev
        );

        await signOut(firebaseAuth).catch(() => {});

        return {
          ok: true,
          messageAr:
            'تم إنشاء الحساب وربطه بسجل الموظف الرسمي بنجاح. حالة الحساب الآن: بانتظار اعتماد مدير النظام.',
          messageEn:
            'Account created and bound to your official employee record. Status: pending administrator approval.',
        };
      } catch (error) {
        if (createdCredUser) {
          await createdCredUser.delete().catch(() => {});
        }
        await signOut(firebaseAuth).catch(() => {});
        const mapped = mapFirebaseAuthError(error);
        return {
          ok: false,
          reasonCode: (error as { code?: string })?.code,
          messageAr: mapped.ar,
          messageEn: mapped.en,
        };
      } finally {
        suppressAutoMeSyncRef.current = false;
      }
    },
    [db, appendAudit]
  );

  const refreshServerUsersForLog = useCallback(async () => {
    if (!firebaseUser || !hasPermission('accounts', 'view')) return;
    try {
      const token = await firebaseUser.getIdToken();
      const resp = await fetch('/api/users', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!resp.ok) return;
      const serverUsers = (await resp.json()) as Array<{
        uid: string;
        email: string;
        displayName?: string | null;
        roleCode: RoleCode;
        employeeId?: string | null;
        employeeNumber?: string | null;
        assignedDepartmentId?: string | null;
        assignedSiteId?: string | null;
        assignedUnitId?: string | null;
        isActive: boolean;
        isLocked: boolean;
        emailVerified?: boolean;
        approvalStatus?: string;
        registrationStatus?: string;
        profileCompleted?: boolean;
        profileCompletedAt?: string | null;
        createdAt?: string;
      }>;
      if (!Array.isArray(serverUsers) || serverUsers.length === 0) return;

      setDb((prev) => {
        if (!prev) return prev;
        const mapByKey = new Map<string, UserAccount>();
        for (const existing of prev.users) {
          mapByKey.set(existing.firebaseUid || existing.id, existing);
        }

        for (const su of serverUsers) {
          const existing =
            mapByKey.get(su.uid) ||
            prev.users.find(
              (u) =>
                u.email.toLowerCase() === (su.email || '').toLowerCase() ||
                (su.employeeId && u.employeeId === su.employeeId)
            );
          const regStatus = (
            su.registrationStatus ||
            su.approvalStatus ||
            'approved'
          ) as 'pending_approval' | 'approved' | 'rejected';

          if (existing) {
            mapByKey.set(existing.firebaseUid || existing.id, {
              ...existing,
              firebaseUid: su.uid,
              employeeId: su.employeeId || existing.employeeId,
              employeeNumber: su.employeeNumber || existing.employeeNumber,
              emailVerified:
                typeof su.emailVerified === 'boolean'
                  ? su.emailVerified
                  : existing.emailVerified,
              approvalStatus: regStatus,
              registrationStatus: regStatus,
              profileCompleted: resolveProfileCompletedFlag({
                localProfileCompleted: existing.profileCompleted,
                remoteProfileCompleted:
                  typeof su.profileCompleted === 'boolean' ? su.profileCompleted : undefined,
                isAdmin: existing.roleCode === 'super_admin',
                isExistingLegacyUser: Boolean(existing.lastLoginAt),
                mustChangePassword: existing.mustChangePassword,
              }),
              profileCompletedAt:
                existing.profileCompletedAt || su.profileCompletedAt || undefined,
              isActive: typeof su.isActive === 'boolean' ? su.isActive : existing.isActive,
              isLocked: typeof su.isLocked === 'boolean' ? su.isLocked : existing.isLocked,
              createdAt: su.createdAt || existing.createdAt,
            });
          } else {
            const cleanUid = sanitizeFirestoreId(su.uid);
            const fallbackUser: UserAccount = {
              id: cleanUid,
              firebaseUid: su.uid,
              employeeId: su.employeeId || '',
              employeeNumber: su.employeeNumber || undefined,
              username:
                (su.email ? su.email.split('@')[0] : cleanUid).slice(0, 32) || cleanUid,
              email: (su.email || '').toLowerCase(),
              phone: '',
              passwordHash: '',
              roleCode: (su.roleCode || 'employee') as RoleCode,
              assignedDepartmentId: su.assignedDepartmentId || undefined,
              assignedSiteId: su.assignedSiteId || undefined,
              assignedUnitId: su.assignedUnitId || undefined,
              approvalStatus: regStatus,
              registrationStatus: regStatus,
              isActive: Boolean(su.isActive),
              isLocked: Boolean(su.isLocked),
              mustChangePassword: false,
              profileCompleted:
                typeof su.profileCompleted === 'boolean' ? su.profileCompleted : true,
              profileCompletedAt: su.profileCompletedAt || undefined,
              emailVerified: Boolean(su.emailVerified),
              phoneVerified: false,
              createdAt: su.createdAt || new Date().toISOString(),
            };
            mapByKey.set(su.uid, fallbackUser);
          }
        }
        return {
          ...prev,
          users: Array.from(mapByKey.values()),
        };
      });
    } catch {
      // Offline / non-critical fallback
    }
  }, [firebaseUser, hasPermission]);

  const sendFirebasePasswordReset = useCallback(async (email: string): Promise<ActionResult> => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      return {
        ok: false,
        messageAr: 'يرجى إدخال البريد الإلكتروني أولاً.',
        messageEn: 'Please enter your email address first.',
      };
    }
    try {
      await sendPasswordResetEmail(firebaseAuth, cleanEmail);
      return {
        ok: true,
        messageAr: `تم إرسال رابط إعادة تعيين كلمة المرور إلى ${cleanEmail}.`,
        messageEn: `Password reset link sent to ${cleanEmail}.`,
      };
    } catch (error) {
      const mapped = mapFirebaseAuthError(error);
      return { ok: false, messageAr: mapped.ar, messageEn: mapped.en };
    }
  }, []);

  const sendPhoneOtpFirebase = useCallback(
    async (phoneNumber: string, recaptchaContainerId: string): Promise<ActionResult> => {
      let cleanPhone = phoneNumber.trim().replace(/[\s\-()]/g, '');
      if (cleanPhone.startsWith('05') && cleanPhone.length === 10) {
        cleanPhone = `+966${cleanPhone.slice(1)}`;
      }
      if (!cleanPhone.startsWith('+')) {
        return {
          ok: false,
          messageAr: 'يرجى إدخال رقم الجوال بالصيغة الدولية مثل +966501110001.',
          messageEn: 'Please enter phone number in international E.164 format (e.g. +966501110001).',
        };
      }
      try {
        const verifier = createRecaptchaVerifier(recaptchaContainerId);
        const confirmation = await signInWithPhoneNumber(firebaseAuth, cleanPhone, verifier);
        phoneConfirmationRef.current = confirmation;
        return {
          ok: true,
          messageAr: `تم إرسال رمز التحقق SMS إلى ${cleanPhone}.`,
          messageEn: `SMS verification code sent to ${cleanPhone}.`,
        };
      } catch (error) {
        clearRecaptchaVerifier();
        const mapped = mapFirebaseAuthError(error);
        return { ok: false, messageAr: mapped.ar, messageEn: mapped.en };
      }
    },
    []
  );

  const verifyPhoneOtpFirebase = useCallback(
    async (code: string): Promise<ActionResult> => {
      if (!phoneConfirmationRef.current) {
        return {
          ok: false,
          messageAr: 'يرجى طلب إرسال رمز SMS أولاً.',
          messageEn: 'Please request an SMS verification code first.',
        };
      }
      try {
        const cred = await phoneConfirmationRef.current.confirm(code.trim());
        phoneConfirmationRef.current = null;
        clearRecaptchaVerifier();
        const phone = cred.user.phoneNumber || 'phone';
        return await finalizeFirebaseSession(cred.user, 'phone_firebase', phone);
      } catch (error) {
        const mapped = mapFirebaseAuthError(error);
        return { ok: false, messageAr: mapped.ar, messageEn: mapped.en };
      }
    },
    [finalizeFirebaseSession]
  );

  const resendFirebaseVerification = useCallback(async (): Promise<ActionResult> => {
    if (!firebaseAuth.currentUser) {
      return {
        ok: false,
        messageAr: 'لا توجد جلسة مصادقة سحابية نشطة.',
        messageEn: 'No active cloud auth session.',
      };
    }
    try {
      await sendEmailVerification(firebaseAuth.currentUser);
      return {
        ok: true,
        messageAr: 'تمت إعادة إرسال رابط تأكيد البريد الإلكتروني بنجاح.',
        messageEn: 'Verification email resent successfully.',
      };
    } catch (error) {
      const mapped = mapFirebaseAuthError(error);
      return { ok: false, messageAr: mapped.ar, messageEn: mapped.en };
    }
  }, []);

  const refreshFirebaseEmailVerification = useCallback(async (): Promise<ActionResult> => {
    const user = firebaseAuth.currentUser;
    if (!user) {
      return {
        ok: false,
        messageAr: 'لا توجد جلسة مصادقة سحابية نشطة.',
        messageEn: 'No active cloud auth session.',
      };
    }
    try {
      await user.reload();
      await user.getIdToken(true);
      const refreshed = firebaseAuth.currentUser;
      const verified = Boolean(refreshed?.emailVerified);
      setFirebaseUser(refreshed);
      setFirebaseSyncStats((prev) => ({
        ...prev,
        emailVerified: verified,
      }));
      if (verified) {
        if (currentUser) {
          setDb((prev) =>
            prev
              ? {
                  ...prev,
                  users: prev.users.map((u) =>
                    u.id === currentUser.id
                      ? { ...u, emailVerified: true, pendingCloudSync: false }
                      : u
                  ),
                }
              : prev
          );
        }
        return {
          ok: true,
          messageAr: 'تم التحقق من تفعيل البريد الإلكتروني وتنشيط المزامنة السحابية بنجاح.',
          messageEn: 'Email verification confirmed and cloud sync activated.',
        };
      }
      return {
        ok: false,
        messageAr: 'لم يتم تأكيد البريد بعد. اضغط على رابط التفعيل في بريدك أولاً ثم حاول مجدداً.',
        messageEn: 'Email is not verified yet. Please click the verification link in your inbox first.',
      };
    } catch (error) {
      const mapped = mapFirebaseAuthError(error);
      return { ok: false, messageAr: mapped.ar, messageEn: mapped.en };
    }
  }, [currentUser]);

  const requestOtp = useCallback(
    async (
      target: string,
      channel: 'whatsapp' | 'email',
      purpose: 'login' | 'register' | 'reset_password' | 'verify_channel'
    ): Promise<ActionResult> => {
      if (!db) return { ok: false, messageAr: 'النظام غير جاهز', messageEn: 'System not ready' };
      const cleanTarget = target.trim().toLowerCase();
      if (!cleanTarget) {
        return {
          ok: false,
          messageAr: 'يرجى إدخال رقم الجوال أو البريد الإلكتروني.',
          messageEn: 'Please enter phone number or email address.',
        };
      }

      const now = Date.now();
      const recentOtp = db.otpVerifications.find(
        (o) =>
          o.target === cleanTarget &&
          o.channel === channel &&
          o.purpose === purpose &&
          !o.verified &&
          new Date(o.resendAvailableAt).getTime() > now
      );

      if (recentOtp) {
        const waitSec = Math.ceil((new Date(recentOtp.resendAvailableAt).getTime() - now) / 1000);
        return {
          ok: false,
          messageAr: `يرجى الانتظار ${waitSec} ثانية قبل إعادة إرسال الرمز.`,
          messageEn: `Please wait ${waitSec}s before resending OTP.`,
        };
      }

      const code = generateSixDigitOtp();
      const codeHash = await hmacOtpHash(cleanTarget, code);
      const expiresAt = new Date(now + db.settings.otpTtlSeconds * 1000).toISOString();
      const resendAvailableAt = new Date(
        now + db.settings.otpResendCooldownSeconds * 1000
      ).toISOString();

      const record: OtpVerification = {
        id: `otp_${Date.now()}`,
        target: cleanTarget,
        channel,
        purpose,
        codeHash,
        expiresAt,
        attempts: 0,
        maxAttempts: db.settings.otpMaxAttempts,
        resendAvailableAt,
        verified: false,
        createdAt: new Date().toISOString(),
      };

      setDb((prev) =>
        prev
          ? {
              ...prev,
              otpVerifications: [record, ...prev.otpVerifications].slice(0, 60),
            }
          : prev
      );

      setSimulatedOtps((prev) => [
        {
          id: record.id,
          target: cleanTarget,
          channel,
          purpose,
          code,
          createdAt: record.createdAt,
          expiresAt,
        },
        ...prev.slice(0, 9),
      ]);

      return {
        ok: true,
        messageAr:
          channel === 'whatsapp'
            ? 'تم إرسال رمز التحقق (6 أرقام) عبر WhatsApp Business API (صالح لمدة 5 دقائق).'
            : 'تم إرسال رمز التحقق (6 أرقام) عبر خادم SMTP الرسمي (صالح لمدة 5 دقائق).',
        messageEn:
          channel === 'whatsapp'
            ? '6-digit OTP dispatched via WhatsApp Business API (valid for 5 min).'
            : '6-digit OTP dispatched via official SMTP (valid for 5 min).',
      };
    },
    [db]
  );

  const verifyOtpInternal = useCallback(
    async (
      snapshot: HrmsDatabaseSnapshot,
      target: string,
      channel: 'whatsapp' | 'email',
      purpose: 'login' | 'register' | 'reset_password' | 'verify_channel',
      code: string
    ): Promise<{ ok: boolean; errorAr?: string; errorEn?: string; updatedOtps: OtpVerification[] }> => {
      const cleanTarget = target.trim().toLowerCase();
      const otp = snapshot.otpVerifications.find(
        (o) =>
          o.target === cleanTarget &&
          o.channel === channel &&
          o.purpose === purpose &&
          !o.verified
      );

      if (!otp) {
        return {
          ok: false,
          errorAr: 'لا يوجد رمز تحقق نشط. يرجى طلب رمز جديد.',
          errorEn: 'No active OTP found. Please request a new code.',
          updatedOtps: snapshot.otpVerifications,
        };
      }

      if (new Date(otp.expiresAt).getTime() < Date.now()) {
        return {
          ok: false,
          errorAr: 'انتهت صلاحية رمز التحقق (5 دقائق). اطلب رمزاً جديداً.',
          errorEn: 'OTP has expired (5 min TTL). Please request a new one.',
          updatedOtps: snapshot.otpVerifications,
        };
      }

      if (otp.attempts >= otp.maxAttempts) {
        return {
          ok: false,
          errorAr: 'تم تجاوز الحد الأقصى للمحاولات (5 محاولات). اطلب رمزاً جديداً.',
          errorEn: 'Maximum OTP attempts (5) exceeded. Request a new code.',
          updatedOtps: snapshot.otpVerifications,
        };
      }

      const candidateHash = await hmacOtpHash(cleanTarget, code);
      if (candidateHash !== otp.codeHash) {
        const updatedOtps = snapshot.otpVerifications.map((o) =>
          o.id === otp.id ? { ...o, attempts: o.attempts + 1 } : o
        );
        return {
          ok: false,
          errorAr: `رمز التحقق غير صحيح (المحاولة ${otp.attempts + 1} من ${otp.maxAttempts}).`,
          errorEn: `Incorrect OTP (Attempt ${otp.attempts + 1} of ${otp.maxAttempts}).`,
          updatedOtps,
        };
      }

      const updatedOtps = snapshot.otpVerifications.map((o) =>
        o.id === otp.id ? { ...o, verified: true } : o
      );
      return { ok: true, updatedOtps };
    },
    []
  );

  const loginWithOtp = useCallback(
    async (target: string, channel: 'whatsapp' | 'email', code: string): Promise<ActionResult> => {
      if (!db) return { ok: false, messageAr: 'غير جاهز', messageEn: 'Not ready' };
      const res = await verifyOtpInternal(db, target, channel, 'login', code);
      if (!res.ok) {
        setDb((prev) => (prev ? { ...prev, otpVerifications: res.updatedOtps } : prev));
        return {
          ok: false,
          messageAr: res.errorAr || 'فشل التحقق',
          messageEn: res.errorEn || 'Verification failed',
        };
      }

      const cleanTarget = target.trim().toLowerCase();
      let workingDb = db;
      if (workingDb.users.length === 0) {
        workingDb = await createSeedSnapshot();
      }
      const user = workingDb.users.find((u) =>
        channel === 'whatsapp'
          ? u.phone.toLowerCase() === cleanTarget
          : u.email.toLowerCase() === cleanTarget
      );

      if (!user) {
        return {
          ok: false,
          messageAr: 'لا يوجد حساب مسجل مرتبط بهذا المعرف.',
          messageEn: 'No registered account linked to this identifier.',
        };
      }
      if (user.approvalStatus === 'pending_approval') {
        return {
          ok: false,
          messageAr: 'الحساب بانتظار موافقة مدير النظام لتفعيله.',
          messageEn: 'Account is awaiting administrator approval.',
        };
      }
      if (!user.isActive || user.isLocked) {
        return {
          ok: false,
          messageAr: 'لا يوجد حساب نشط مرتبط بهذا المعرف.',
          messageEn: 'No active account linked to this identifier.',
        };
      }

      const method: AuthMethod = channel === 'whatsapp' ? 'whatsapp_otp' : 'email_otp';
      const updatedSnapshot: HrmsDatabaseSnapshot = {
        ...workingDb,
        otpVerifications: res.updatedOtps,
        users: workingDb.users.map((u) =>
          u.id === user.id
            ? {
                ...u,
                phoneVerified: channel === 'whatsapp' ? true : u.phoneVerified,
                emailVerified: channel === 'email' ? true : u.emailVerified,
              }
            : u
        ),
      };
      const { next, sess } = createSessionForUser(updatedSnapshot, user, method, cleanTarget);
      setDb(next);
      setActiveSessionId(sess.id);
      return {
        ok: true,
        messageAr: 'تم التحقق وتسجيل الدخول بنجاح.',
        messageEn: 'OTP verified and signed in successfully.',
      };
    },
    [db, verifyOtpInternal, createSessionForUser]
  );

  const enrollBiometricLogin = useCallback(
    async (
      allowSimulatedFallback = false
    ): Promise<ActionResult & { needsFallbackConsent?: boolean }> => {
      if (!db || !currentUser) {
        return {
          ok: false,
          messageAr: 'يجب تسجيل الدخول أولاً قبل ربط البصمة.',
          messageEn: 'Please sign in before enrolling a biometric passkey.',
        };
      }
      if (!currentUser.isActive || currentUser.isLocked) {
        return {
          ok: false,
          messageAr: 'الحساب معطل أو مقفل أمنياً.',
          messageEn: 'Account is disabled or security-locked.',
        };
      }

      const enrolled = await enrollDeviceBiometricCredential({
        userId: currentUser.id,
        username: currentUser.username,
        displayName:
          currentEmployee?.fullNameAr || currentEmployee?.fullNameEn || currentUser.username,
        allowSimulatedFallback,
      });

      if (!enrolled.ok) {
        return {
          ok: false,
          needsFallbackConsent: enrolled.needsFallbackConsent,
          messageAr: enrolled.messageAr,
          messageEn: enrolled.messageEn,
        };
      }

      const nowIso = new Date().toISOString();
      const newCred: BiometricCredential = {
        id: `bio_${generateTokenHex(8)}`,
        userId: currentUser.id,
        username: currentUser.username,
        displayNameAr: currentEmployee?.fullNameAr || currentUser.username,
        displayNameEn: currentEmployee?.fullNameEn || currentUser.username,
        credentialId: enrolled.credentialId,
        mode: enrolled.mode,
        deviceLabel: enrolled.deviceLabel,
        bindingHash: enrolled.bindingHash,
        isActive: true,
        createdAt: nowIso,
      };

      setDb((prev) =>
        prev
          ? {
              ...prev,
              biometricCredentials: [newCred, ...(prev.biometricCredentials || [])],
              auditLogs: appendAudit(
                prev,
                currentUser,
                'BIOMETRIC_ENROLLED',
                'biometric_credentials',
                newCred.id,
                `تفعيل الدخول بالبصمة (${enrolled.mode}) على ${enrolled.deviceLabel}`,
                `Enrolled biometric login (${enrolled.mode}) on ${enrolled.deviceLabel}`
              ),
            }
          : prev
      );

      if (firebaseUser) {
        void syncBiometricCredentialToFirestore(firebaseUser.uid, newCred).catch((err) =>
          console.warn('Firestore biometric sync skipped:', err)
        );
      }

      return {
        ok: true,
        data: newCred,
        messageAr:
          enrolled.mode === 'webauthn_platform'
            ? `تم ربط البصمة بنجاح (${enrolled.deviceLabel}). يمكنك الآن الدخول بالبصمة مباشرة.`
            : `تم تفعيل بصمة المعاينة المحلية بنجاح (${enrolled.deviceLabel}).`,
        messageEn:
          enrolled.mode === 'webauthn_platform'
            ? `Biometric fingerprint enrolled (${enrolled.deviceLabel}). You can now sign in with fingerprint.`
            : `Preview biometric passkey enabled (${enrolled.deviceLabel}).`,
      };
    },
    [db, currentUser, currentEmployee, firebaseUser, appendAudit]
  );

  const loginWithBiometric = useCallback(
    async (credentialRecordId?: string): Promise<ActionResult> => {
      if (!db) {
        return { ok: false, messageAr: 'النظام قيد التهيئة', messageEn: 'System initializing' };
      }
      const credentials = (db.biometricCredentials || []).filter((c) => c.isActive);
      const verified = await verifyDeviceBiometricCredential({
        credentials,
        preferredRecordId: credentialRecordId,
      });

      if (!verified.ok) {
        return {
          ok: false,
          messageAr: verified.messageAr,
          messageEn: verified.messageEn,
        };
      }

      const matchedCred = verified.matchedCredential;
      const user = db.users.find((u) => u.id === matchedCred.userId);
      if (!user) {
        return {
          ok: false,
          messageAr: 'الحساب المرتبط بالبصمة غير موجود.',
          messageEn: 'Linked user account no longer exists.',
        };
      }
      if (user.approvalStatus === 'pending_approval') {
        return {
          ok: false,
          messageAr: 'الحساب بانتظار موافقة مدير النظام لتفعيله.',
          messageEn: 'Linked account is pending administrator approval.',
        };
      }
      if (!user.isActive || user.isLocked) {
        setDb((prev) =>
          prev
            ? {
                ...prev,
                loginAttempts: [
                  {
                    id: `la_${Date.now()}`,
                    identifier: user.username,
                    method: 'biometric_fingerprint' as const,
                    ipAddress: '10.14.22.104',
                    userAgent: navigator.userAgent.slice(0, 80),
                    success: false,
                    reason: 'Account disabled or locked',
                    createdAt: new Date().toISOString(),
                  },
                  ...prev.loginAttempts,
                ].slice(0, 100),
              }
            : prev
        );
        return {
          ok: false,
          messageAr: 'الحساب المرتبط بالبصمة معطل أو مقفل أمنياً.',
          messageEn: 'Linked account is disabled or security-locked.',
        };
      }

      const nowIso = new Date().toISOString();
      const updatedSnapshot: HrmsDatabaseSnapshot = {
        ...db,
        biometricCredentials: (db.biometricCredentials || []).map((c) =>
          c.id === matchedCred.id ? { ...c, lastUsedAt: nowIso } : c
        ),
      };
      const { next, sess } = createSessionForUser(
        updatedSnapshot,
        user,
        'biometric_fingerprint',
        user.username
      );
      setDb(next);
      setActiveSessionId(sess.id);

      if (firebaseUser) {
        void updateBiometricCredentialInFirestore(firebaseUser.uid, matchedCred.id, {
          touchLastUsed: true,
        }).catch(() => undefined);
      }

      return {
        ok: true,
        messageAr: `تم التحقق بالبصمة وتسجيل الدخول بنجاح (${matchedCred.displayNameAr}).`,
        messageEn: `Fingerprint verified and signed in (${matchedCred.displayNameEn}).`,
      };
    },
    [db, createSessionForUser, firebaseUser]
  );

  const revokeBiometricCredential = useCallback(
    async (credRecordId: string): Promise<ActionResult> => {
      if (!db || !currentUser) {
        return { ok: false, messageAr: 'غير مصرح', messageEn: 'Unauthorized' };
      }
      const target = (db.biometricCredentials || []).find((c) => c.id === credRecordId);
      if (!target) {
        return { ok: false, messageAr: 'البصمة غير موجودة', messageEn: 'Credential not found' };
      }
      if (target.userId !== currentUser.id && !hasPermission('accounts', 'edit')) {
        return { ok: false, messageAr: 'غير مصرح بإلغاء هذه البصمة', messageEn: 'Unauthorized to revoke credential' };
      }

      setDb((prev) =>
        prev
          ? {
              ...prev,
              biometricCredentials: (prev.biometricCredentials || []).filter(
                (c) => c.id !== credRecordId
              ),
              auditLogs: appendAudit(
                prev,
                currentUser,
                'BIOMETRIC_REVOKED',
                'biometric_credentials',
                credRecordId,
                `إلغاء اعتماد البصمة (${target.deviceLabel})`,
                `Revoked biometric credential (${target.deviceLabel})`
              ),
            }
          : prev
      );

      if (firebaseUser) {
        void updateBiometricCredentialInFirestore(firebaseUser.uid, credRecordId, {
          isActive: false,
        }).catch(() => undefined);
      }

      return {
        ok: true,
        messageAr: 'تم إلغاء البصمة المسجلة بنجاح.',
        messageEn: 'Biometric credential revoked.',
      };
    },
    [db, currentUser, hasPermission, appendAudit, firebaseUser]
  );

  // Auto-expire in-memory biometric step-up grant cleanly
  useEffect(() => {
    if (!biometricStepUpGrant) return;
    setBiometricNowTick(Date.now());
    const timer = window.setInterval(() => {
      const now = Date.now();
      setBiometricNowTick(now);
      if (now >= biometricStepUpGrant.expiresAt) {
        setBiometricStepUpGrant(null);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [biometricStepUpGrant]);

  const biometricStepUpPolicyEnabled = db?.settings.biometricStepUpRequired !== false;
  const biometricStepUpSecondsLeft = useMemo(() => {
    if (!biometricStepUpGrant) return 0;
    return Math.max(0, Math.ceil((biometricStepUpGrant.expiresAt - biometricNowTick) / 1000));
  }, [biometricStepUpGrant, biometricNowTick]);

  const isBiometricStepUpUnlocked = useMemo(() => {
    if (!currentUser) return false;
    if (!biometricStepUpPolicyEnabled) return true;
    return Boolean(biometricStepUpGrant && biometricStepUpSecondsLeft > 0);
  }, [currentUser, biometricStepUpPolicyEnabled, biometricStepUpGrant, biometricStepUpSecondsLeft]);

  const lockBiometricStepUp = useCallback(() => {
    setBiometricStepUpGrant(null);
    if (biometricChallengeResolverRef.current) {
      biometricChallengeResolverRef.current(false);
      biometricChallengeResolverRef.current = null;
    }
    setPendingBiometricChallenge(null);
  }, []);

  const cancelBiometricStepUpChallenge = useCallback(() => {
    if (biometricChallengeResolverRef.current) {
      biometricChallengeResolverRef.current(false);
      biometricChallengeResolverRef.current = null;
    }
    setPendingBiometricChallenge(null);
  }, []);

  const requestBiometricStepUp = useCallback(
    (challenge: BiometricStepUpChallengeRequest): Promise<boolean> => {
      if (!db || !currentUser) return Promise.resolve(false);
      if (db.settings.biometricStepUpRequired === false) {
        return Promise.resolve(true);
      }
      if (
        !challenge.forceFresh &&
        biometricStepUpGrant &&
        Date.now() < biometricStepUpGrant.expiresAt
      ) {
        return Promise.resolve(true);
      }
      if (biometricChallengeResolverRef.current) {
        biometricChallengeResolverRef.current(false);
        biometricChallengeResolverRef.current = null;
      }
      setPendingBiometricChallenge(challenge);
      return new Promise<boolean>((resolve) => {
        biometricChallengeResolverRef.current = resolve;
      });
    },
    [db, currentUser, biometricStepUpGrant]
  );

  const completeBiometricStepUpChallenge = useCallback(
    async (options?: {
      preferredRecordId?: string;
      enrollIfMissing?: boolean;
      allowSimulatedFallback?: boolean;
    }): Promise<ActionResult & { needsFallbackConsent?: boolean }> => {
      if (!db || !currentUser) {
        return { ok: false, messageAr: 'غير مصرح', messageEn: 'Unauthorized' };
      }

      const activeChallenge = pendingBiometricChallenge;
      const actionKey: SensitiveHrAction = activeChallenge?.action || 'salary_view';
      const userCreds = (db.biometricCredentials || []).filter(
        (c) => c.userId === currentUser.id && c.isActive
      );

      let verifiedCred: BiometricCredential | null = null;
      if (userCreds.length === 0 || options?.enrollIfMissing) {
        const enrolledRes = await enrollBiometricLogin(Boolean(options?.allowSimulatedFallback));
        if (!enrolledRes.ok) {
          return enrolledRes;
        }
        verifiedCred = (enrolledRes.data as BiometricCredential) || null;
      } else {
        const verified = await verifyDeviceBiometricCredential({
          credentials: userCreds,
          preferredRecordId: options?.preferredRecordId,
        });
        if (!verified.ok) {
          setDb((prev) =>
            prev
              ? {
                  ...prev,
                  auditLogs: appendAudit(
                    prev,
                    currentUser,
                    'BIOMETRIC_STEP_UP_FAILED',
                    'biometric_step_up',
                    actionKey,
                    `فشل التحقق البيومتري الإضافي للعملية (${actionKey})`,
                    `Biometric step-up verification failed for (${actionKey})`
                  ),
                }
              : prev
          );
          return {
            ok: false,
            messageAr: verified.messageAr,
            messageEn: verified.messageEn,
          };
        }
        verifiedCred = verified.matchedCredential;
      }

      if (!verifiedCred) {
        return {
          ok: false,
          messageAr: 'تعذر التحقق من البصمة المسجلة.',
          messageEn: 'Could not verify biometric credential.',
        };
      }

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const ttlMinutes = Math.max(1, Math.min(60, db.settings.biometricStepUpTtlMinutes ?? 5));
      const grant: BiometricStepUpGrant = {
        verifiedAt: nowMs,
        expiresAt: nowMs + ttlMinutes * 60 * 1000,
        credentialId: verifiedCred.id,
        mode: verifiedCred.mode,
        deviceLabel: verifiedCred.deviceLabel,
        lastAction: actionKey,
      };
      setBiometricNowTick(nowMs);
      setBiometricStepUpGrant(grant);

      const auditEntryId = `aud_${generateTokenHex(6)}`;
      const actionLabelAr = activeChallenge?.titleAr || actionKey;
      const actionLabelEn = activeChallenge?.titleEn || actionKey;

      setDb((prev) =>
        prev
          ? {
              ...prev,
              biometricCredentials: (prev.biometricCredentials || []).map((c) =>
                c.id === verifiedCred!.id ? { ...c, lastUsedAt: nowIso } : c
              ),
              auditLogs: [
                {
                  id: auditEntryId,
                  actorUserId: currentUser.id,
                  actorName: currentUser.username,
                  action: 'BIOMETRIC_STEP_UP_VERIFIED',
                  entity: 'biometric_step_up',
                  entityId: actionKey,
                  detailsAr: `تحقق بيومتري ناجح (${verifiedCred!.mode}) لعملية: ${actionLabelAr} عبر ${verifiedCred!.deviceLabel}`,
                  detailsEn: `Biometric step-up verified (${verifiedCred!.mode}) for ${actionLabelEn} via ${verifiedCred!.deviceLabel}`,
                  ipAddress: '10.14.22.104',
                  createdAt: nowIso,
                },
                ...prev.auditLogs,
              ].slice(0, 300),
            }
          : prev
      );

      if (firebaseUser) {
        void updateBiometricCredentialInFirestore(firebaseUser.uid, verifiedCred.id, {
          touchLastUsed: true,
        }).catch(() => undefined);
        void firebaseUser
          .getIdToken()
          .then((token) =>
            fetch('/api/hrms/audit', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({
                id: auditEntryId,
                actorName: currentUser.username,
                action: 'BIOMETRIC_STEP_UP_VERIFIED',
                entity: 'biometric_step_up',
                entityId: actionKey,
                detailsAr: `تحقق بيومتري ناجح (${verifiedCred!.mode}) لعملية: ${actionLabelAr}`,
                detailsEn: `Biometric step-up verified (${verifiedCred!.mode}) for ${actionLabelEn}`,
              }),
            })
          )
          .catch(() => undefined);
      }

      if (biometricChallengeResolverRef.current) {
        biometricChallengeResolverRef.current(true);
        biometricChallengeResolverRef.current = null;
      }
      setPendingBiometricChallenge(null);

      return {
        ok: true,
        messageAr: `تم التحقق البيومتري بنجاح (${verifiedCred.deviceLabel}).`,
        messageEn: `Biometric step-up verified (${verifiedCred.deviceLabel}).`,
      };
    },
    [db, currentUser, pendingBiometricChallenge, enrollBiometricLogin, appendAudit, firebaseUser]
  );

  const registerAccount = useCallback(
    async (params: {
      employeeNumber: string;
      username: string;
      email: string;
      phone: string;
      password: string;
      otpCode: string;
    }): Promise<ActionResult> => {
      if (!db) return { ok: false, messageAr: 'غير جاهز', messageEn: 'Not ready' };

      const cleanEmail = params.email.trim().toLowerCase();
      const cleanPhone = params.phone.trim();
      const cleanEmpNo = params.employeeNumber.trim().toUpperCase();
      const suggested = extractSuggestedNameFromEmail(cleanEmail);
      const cleanUser = (params.username.trim() || suggested.suggestedUsername).trim();

      if (!/^[a-zA-Z0-9._-]{2,64}$/.test(cleanUser)) {
        return {
          ok: false,
          messageAr: 'اسم المستخدم يجب أن يكون بين 2 و 64 حرفاً بالأحرف الإنجليزية والأرقام والرموز (._-).',
          messageEn: 'Username must be 2-64 alphanumeric/._- characters.',
        };
      }
      if (params.password.length < 8) {
        return {
          ok: false,
          messageAr: 'كلمة المرور يجب أن لا تقل عن 8 أحرف.',
          messageEn: 'Password must be at least 8 characters.',
        };
      }

      // Server pre-validation if backend API is reachable (checks duplicates & employee registry without exposing directory)
      try {
        const resp = await fetch('/api/auth/smart-register/validate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            employeeNumber: cleanEmpNo,
            email: cleanEmail,
            username: cleanUser,
          }),
        });
        if (resp.status === 409) {
          const errPayload = (await resp.json().catch(() => ({}))) as { error?: string };
          return {
            ok: false,
            messageAr: errPayload.error || 'البريد الإلكتروني أو الرقم الوظيفي مسجل لحساب آخر.',
            messageEn: errPayload.error || 'Duplicate email or employee number.',
          };
        }
      } catch {
        // Offline / preview continues to local validation below
      }

      const emp = db.employees.find(
        (e) => e.employeeNumber.toLowerCase() === cleanEmpNo.toLowerCase()
      );
      if (!emp) {
        return {
          ok: false,
          messageAr: 'الرقم الوظيفي غير مسجل مسبقاً في السجل الرسمي للموظفين.',
          messageEn: 'Employee number not found in official personnel registry.',
        };
      }

      if (db.users.some((u) => u.employeeId === emp.id)) {
        return {
          ok: false,
          messageAr: 'يوجد حساب مسجل مسبقاً لهذا الرقم الوظيفي.',
          messageEn: 'An account already exists for this employee number.',
        };
      }

      if (
        db.users.some(
          (u) =>
            u.username.toLowerCase() === cleanUser.toLowerCase() ||
            u.email.toLowerCase() === cleanEmail ||
            (cleanPhone && u.phone.toLowerCase() === cleanPhone.toLowerCase())
        )
      ) {
        return {
          ok: false,
          messageAr: 'اسم المستخدم أو البريد الإلكتروني أو الجوال مسجل لحساب آخر.',
          messageEn: 'Username, email, or phone is already registered.',
        };
      }

      const otpCheck = await verifyOtpInternal(db, cleanEmail, 'email', 'register', params.otpCode);
      if (!otpCheck.ok) {
        setDb((prev) => (prev ? { ...prev, otpVerifications: otpCheck.updatedOtps } : prev));
        return {
          ok: false,
          messageAr: otpCheck.errorAr || 'رمز التحقق غير صحيح',
          messageEn: otpCheck.errorEn || 'Invalid OTP',
        };
      }

      const prov = await provisionFirebaseEmailAccount({
        email: cleanEmail,
        password: params.password,
        displayName: emp.fullNameAr,
        sendVerification: true,
      });

      const pwdHash = await hashPassword(params.password);
      const nowIso = new Date().toISOString();
      const newUser: UserAccount = {
        id: prov.uid ? sanitizeFirestoreId(prov.uid) : `usr_${Date.now()}`,
        firebaseUid: prov.uid,
        employeeId: emp.id,
        username: cleanUser,
        email: cleanEmail,
        phone: cleanPhone || emp.phone,
        passwordHash: pwdHash,
        roleCode: 'employee', // Hardcoded employee role on self-registration
        isActive: false, // Requires administrator approval before login
        isLocked: false,
        approvalStatus: 'pending_approval',
        mustChangePassword: false,
        profileCompleted: false,
        emailVerified: true,
        phoneVerified: false,
        pendingCloudSync: true,
        createdAt: nowIso,
      };

      setDb((prev) => {
        if (!prev) return prev;
        const next = {
          ...prev,
          otpVerifications: otpCheck.updatedOtps,
          users: [...prev.users, newUser],
          notifications: [
            {
              id: `not_reg_${Date.now()}`,
              userId: 'all',
              category: 'security' as const,
              titleAr: `طلب تسجيل ذكي جديد (${emp.employeeNumber})`,
              titleEn: `Pending Self-Registration (${emp.employeeNumber})`,
              bodyAr: `الحساب (${cleanUser}) بانتظار موافقة مسؤول النظام لتفعيله.`,
              bodyEn: `Account (${cleanUser}) awaits administrator approval.`,
              isRead: false,
              createdAt: nowIso,
            },
            ...prev.notifications,
          ],
        };
        return {
          ...next,
          auditLogs: appendAudit(
            next,
            newUser,
            'SMART_REGISTER_PENDING',
            'users',
            newUser.id,
            `تسجيل ذكي بانتظار الاعتماد للرقم ${emp.employeeNumber} بدور employee`,
            `Smart registration pending approval for ${emp.employeeNumber} with employee role`,
            { outcome: 'allowed', changesSummary: `role=employee; approvalStatus=pending_approval` }
          ),
        };
      });

      return {
        ok: true,
        messageAr:
          'تم التحقق من الرقم الوظيفي وإنشاء الحساب بانتظار موافقة مدير النظام لتفعيله (دور موظف عادي فقط).',
        messageEn:
          'Employee number verified and account created. Awaiting administrator approval before activation (employee role only).',
      };
    },
    [db, verifyOtpInternal, appendAudit]
  );

  const resetPasswordWithOtp = useCallback(
    async (params: {
      target: string;
      channel: 'whatsapp' | 'email';
      otpCode: string;
      newPassword: string;
    }): Promise<ActionResult> => {
      if (!db) return { ok: false, messageAr: 'غير جاهز', messageEn: 'Not ready' };
      const otpCheck = await verifyOtpInternal(
        db,
        params.target,
        params.channel,
        'reset_password',
        params.otpCode
      );
      if (!otpCheck.ok) {
        setDb((prev) => (prev ? { ...prev, otpVerifications: otpCheck.updatedOtps } : prev));
        return {
          ok: false,
          messageAr: otpCheck.errorAr || 'رمز غير صحيح',
          messageEn: otpCheck.errorEn || 'Invalid OTP',
        };
      }

      const cleanTarget = params.target.trim().toLowerCase();
      const targetUser = db.users.find((u) =>
        params.channel === 'whatsapp'
          ? u.phone.toLowerCase() === cleanTarget
          : u.email.toLowerCase() === cleanTarget
      );

      if (targetUser) {
        const newHash = await hashPassword(params.newPassword);
        setDb((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            otpVerifications: otpCheck.updatedOtps,
            users: prev.users.map((u) =>
              u.id === targetUser.id
                ? {
                    ...u,
                    passwordHash: newHash,
                    mustChangePassword: false,
                    isLocked: false,
                    unlockedAt: new Date().toISOString(),
                  }
                : u
            ),
            // Security rule: terminate all active sessions upon password reset
            sessions: prev.sessions.map((s) =>
              s.userId === targetUser.id ? { ...s, isActive: false } : s
            ),
            auditLogs: appendAudit(
              prev,
              targetUser,
              'PASSWORD_RESET',
              'users',
              targetUser.id,
              'إعادة تعيين كلمة المرور عبر OTP وإنهاء كافة الجلسات النشطة',
              'Password reset via OTP with all active sessions terminated'
            ),
          };
        });
      }

      return {
        ok: true,
        messageAr: 'إذا كان المعرف مسجلاً لدينا، فقد تم تحديث كلمة المرور وإنهاء كافة الجلسات النشطة.',
        messageEn: 'If the account exists, password has been updated and all active sessions terminated.',
      };
    },
    [db, verifyOtpInternal, appendAudit]
  );

  const changeOwnPassword = useCallback(
    async (currentPassword: string, newPassword: string): Promise<ActionResult> => {
      if (!db || !currentUser) return { ok: false, messageAr: 'غير مصرح', messageEn: 'Unauthorized' };
      const curHash = await hashPassword(currentPassword);
      if (curHash !== currentUser.passwordHash) {
        return {
          ok: false,
          messageAr: 'كلمة المرور الحالية غير صحيحة.',
          messageEn: 'Current password is incorrect.',
        };
      }
      if (newPassword.length < 8) {
        return {
          ok: false,
          messageAr: 'كلمة المرور الجديدة يجب أن لا تقل عن 8 أحرف.',
          messageEn: 'New password must be at least 8 characters.',
        };
      }
      const nextHash = await hashPassword(newPassword);
      if (firebaseAuth.currentUser && currentUser.email === firebaseAuth.currentUser.email) {
        await updatePassword(firebaseAuth.currentUser, newPassword).catch(() => {});
      }
      setDb((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          users: prev.users.map((u) =>
            u.id === currentUser.id
              ? { ...u, passwordHash: nextHash, mustChangePassword: false }
              : u
          ),
          auditLogs: appendAudit(
            prev,
            currentUser,
            'CHANGE_PASSWORD',
            'users',
            currentUser.id,
            'تحديث كلمة المرور الشخصية',
            'Changed personal account password'
          ),
        };
      });
      return {
        ok: true,
        messageAr: 'تم تحديث كلمة المرور بنجاح.',
        messageEn: 'Password updated successfully.',
      };
    },
    [db, currentUser, appendAudit]
  );

  const completeFirstTimeOnboarding = useCallback(
    async (params: OnboardingCompletionInput): Promise<ActionResult> => {
      if (!db || !currentUser) {
        return { ok: false, messageAr: 'غير مصرح', messageEn: 'Unauthorized' };
      }
      const validation = validateOnboardingSubmission({
        input: params,
        existingUsers: db.users,
        currentUserId: currentUser.id,
      });
      if (!validation.ok) {
        return {
          ok: false,
          messageAr: validation.messageAr,
          messageEn: validation.messageEn,
        };
      }

      const nextHash = await hashPassword(params.newPassword);
      const completedAtIso = new Date().toISOString();
      const targetEmail = (
        firebaseAuth.currentUser?.email ||
        currentUser.email ||
        ''
      )
        .trim()
        .toLowerCase();

      if (firebaseAuth.currentUser) {
        const fbUser = firebaseAuth.currentUser;
        const hasPasswordProvider = fbUser.providerData.some(
          (p) => p.providerId === 'password'
        );
        try {
          if (hasPasswordProvider) {
            await updatePassword(fbUser, params.newPassword);
          } else if (targetEmail) {
            const cred = EmailAuthProvider.credential(targetEmail, params.newPassword);
            await linkWithCredential(fbUser, cred);
          }
        } catch (err: unknown) {
          const code = (err as { code?: string })?.code || '';
          if (code === 'auth/provider-already-linked') {
            await updatePassword(fbUser, params.newPassword).catch(() => {});
          }
          // Non-fatal if recent-login or provider restriction; HRMS hash & Cloud onboarding still save
        }

        await updateProfile(fbUser, {
          displayName: params.fullNameAr.trim().slice(0, 120),
        }).catch(() => {});

        const cloudPayload = {
          uid: fbUser.uid,
          displayName: params.fullNameAr.trim(),
          username: params.username.trim(),
          email: targetEmail || `${sanitizeFirestoreId(fbUser.uid)}@ef3.gov.sa`,
          phone: params.phone.trim(),
          nationalId: params.nationalId?.trim(),
          emergencyContactName: params.emergencyContactName?.trim(),
          emergencyContactPhone: params.emergencyContactPhone?.trim(),
          addressAr: params.addressAr?.trim(),
        };

        void trackCloudWrite(
          {
            dedupeKey: `onboarding:${sanitizeFirestoreId(fbUser.uid)}`,
            opType: 'user',
            collection: 'users',
            entityId: sanitizeFirestoreId(fbUser.uid),
          },
          () => completeOwnOnboardingInFirestore(cloudPayload)
        );

        void fbUser
          .getIdToken()
          .then((token) =>
            fetch('/api/me/complete-onboarding', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({
                fullNameAr: params.fullNameAr.trim(),
                fullNameEn: params.fullNameEn?.trim() || undefined,
                phone: params.phone.trim(),
                nationalId: params.nationalId?.trim() || undefined,
                emergencyContactName: params.emergencyContactName?.trim() || undefined,
                emergencyContactPhone: params.emergencyContactPhone?.trim() || undefined,
                addressAr: params.addressAr?.trim() || undefined,
              }),
            })
          )
          .catch(() => {});
      }

      setDb((prev) => {
        if (!prev) return prev;
        const { nextSnapshot } = applyOnboardingCompletion({
          snapshot: prev,
          userId: currentUser.id,
          input: params,
          nextPasswordHash: nextHash,
          completedAtIso,
        });
        return {
          ...nextSnapshot,
          auditLogs: appendAudit(
            nextSnapshot,
            currentUser,
            'FIRST_TIME_ONBOARDING_COMPLETED',
            'users',
            currentUser.id,
            `استكمال البيانات الشخصية وإنشاء كلمة السر لأول مرة للحساب (${params.username.trim()})`,
            `Completed first-time personal profile and password setup for (${params.username.trim()})`,
            {
              outcome: 'allowed',
              changesSummary: 'profileCompleted=true; mustChangePassword=false',
            }
          ),
        };
      });

      return {
        ok: true,
        messageAr: 'تم حفظ بياناتك الشخصية وتعيين كلمة السر الخاصة بك بنجاح.',
        messageEn: 'Your personal profile and password have been saved successfully.',
      };
    },
    [db, currentUser, appendAudit, trackCloudWrite]
  );

  const logout = useCallback(() => {
    if (currentSession && db && firebaseUser) {
      const logoutAudit = appendAudit(
        db,
        currentUser,
        'AUTH_LOGOUT',
        'user_sessions',
        currentSession.id,
        'تسجيل خروج آمن وتنظيف الذاكرة المحلية المؤقتة',
        'User signed out cleanly and cleared local PII cache'
      )[0];
      if (logoutAudit) {
        void syncAuditLogToFirestore(logoutAudit, firebaseUser.uid).catch(() => {});
      }
    }
    setDb((prev) => {
      if (!prev) return prev;
      const sanitized = sanitizeSnapshotForLogout(prev);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitized));
      } catch {
        // ignore storage quota errors
      }
      return sanitized;
    });
    setCloudBackups([]);
    setBiometricStepUpGrant(null);
    if (biometricChallengeResolverRef.current) {
      biometricChallengeResolverRef.current(false);
      biometricChallengeResolverRef.current = null;
    }
    setPendingBiometricChallenge(null);
    setActiveSessionId(null);
    if (firebaseAuth.currentUser) {
      void signOut(firebaseAuth).catch(() => {});
    }
  }, [currentSession, currentUser, db, firebaseUser, appendAudit]);

  const revokeAllSessionsForUser = useCallback(
    (userId: string) => {
      setDb((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          sessions: prev.sessions.map((s) => (s.userId === userId ? { ...s, isActive: false } : s)),
          auditLogs: appendAudit(
            prev,
            currentUser,
            'REVOKE_ALL_SESSIONS',
            'user_sessions',
            userId,
            'إنهاء كافة الجلسات النشطة للحساب',
            'Terminated all active sessions for user account'
          ),
        };
      });
      if (currentUser?.id === userId) {
        setActiveSessionId(null);
      }
    },
    [currentUser, appendAudit]
  );

  const updateOwnProfile = useCallback(
    (phone: string, email: string): ActionResult => {
      if (!db || !currentUser) return { ok: false, messageAr: 'غير مصرح', messageEn: 'Unauthorized' };
      const cleanPhone = phone.trim();
      const cleanEmail = email.trim().toLowerCase();
      setDb((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          users: prev.users.map((u) =>
            u.id === currentUser.id
              ? {
                  ...u,
                  phone: cleanPhone,
                  email: cleanEmail,
                  phoneVerified: cleanPhone === u.phone ? u.phoneVerified : false,
                  emailVerified: cleanEmail === u.email ? u.emailVerified : false,
                }
              : u
          ),
          employees: prev.employees.map((e) =>
            e.id === currentUser.employeeId ? { ...e, phone: cleanPhone, email: cleanEmail } : e
          ),
        };
      });
      return {
        ok: true,
        messageAr: 'تم حفظ بيانات التواصل.',
        messageEn: 'Contact information updated.',
      };
    },
    [db, currentUser]
  );

  const verifyOwnChannelOtp = useCallback(
    async (channel: 'whatsapp' | 'email', target: string, code: string): Promise<ActionResult> => {
      if (!db || !currentUser) return { ok: false, messageAr: 'غير مصرح', messageEn: 'Unauthorized' };
      const check = await verifyOtpInternal(db, target, channel, 'verify_channel', code);
      if (!check.ok) {
        setDb((prev) => (prev ? { ...prev, otpVerifications: check.updatedOtps } : prev));
        return {
          ok: false,
          messageAr: check.errorAr || 'فشل التحقق',
          messageEn: check.errorEn || 'Verification failed',
        };
      }
      setDb((prev) =>
        prev
          ? {
              ...prev,
              otpVerifications: check.updatedOtps,
              users: prev.users.map((u) =>
                u.id === currentUser.id
                  ? {
                      ...u,
                      phoneVerified: channel === 'whatsapp' ? true : u.phoneVerified,
                      emailVerified: channel === 'email' ? true : u.emailVerified,
                    }
                  : u
              ),
              auditLogs: appendAudit(
                prev,
                currentUser,
                'VERIFY_CHANNEL',
                'users',
                currentUser.id,
                `توثيق قناة (${channel}) عبر OTP`,
                `Verified ${channel} channel via OTP`
              ),
            }
          : prev
      );
      return {
        ok: true,
        messageAr: 'تم توثيق القناة بنجاح.',
        messageEn: 'Channel verified successfully.',
      };
    },
    [db, currentUser, verifyOtpInternal, appendAudit]
  );

  const toggleTrustedDevice = useCallback(
    (deviceId: string) => {
      setDb((prev) =>
        prev
          ? {
              ...prev,
              userDevices: prev.userDevices.map((d) =>
                d.id === deviceId ? { ...d, trusted: !d.trusted } : d
              ),
            }
          : prev
      );
    },
    []
  );

  const punchSelf = useCallback(
    (params: {
      workLocationId: string;
      punchType: PunchType;
      latitude: number;
      longitude: number;
      accuracyMeters: number;
      selfieDataUrl?: string;
      faceMatchStatus?: FaceMatchStatus;
      faceMatchScore?: number;
    }): ActionResult => {
      if (!db || !currentEmployee) {
        return { ok: false, messageAr: 'لا يوجد ملف موظف مرتبط', messageEn: 'No linked employee record' };
      }
      const loc = db.workLocations.find((l) => l.id === params.workLocationId && !l.isDeleted);
      if (!loc) {
        return { ok: false, messageAr: 'موقع العمل غير موجود أو مؤرشف', messageEn: 'Work location not found or archived' };
      }

      const today = new Date().toISOString().slice(0, 10);

      // Uniqueness lock check: prevent duplicate accepted check-in on same date
      if (params.punchType === 'check_in') {
        const alreadyAcceptedToday = db.attendanceRecords.some(
          (r) =>
            r.employeeId === currentEmployee.id &&
            r.attendanceDate === today &&
            r.punchType === 'check_in' &&
            r.acceptedLock === 1
        );
        if (alreadyAcceptedToday) {
          return {
            ok: false,
            messageAr: 'تم تسجيل حضور مقبول لك مسبقاً اليوم (قيد accepted_lock). يمكنك تسجيل الانصراف.',
            messageEn: 'An accepted check-in already exists today (accepted_lock). You may check out.',
          };
        }
      }

      if (db.settings.selfieRequired && !params.selfieDataUrl) {
        return {
          ok: false,
          messageAr: 'التقاط صورة السيلفي إلزامي لإتمام التسجيل.',
          messageEn: 'Selfie photo capture is mandatory for punch verification.',
        };
      }

      const distance = haversineDistanceMeters(
        params.latitude,
        params.longitude,
        loc.latitude,
        loc.longitude
      );

      let status: 'accepted' | 'rejected' = 'accepted';
      let reasonAr: string | undefined;
      let reasonEn: string | undefined;

      if (params.faceMatchStatus === 'mismatch') {
        status = 'rejected';
        reasonAr = `فشل التحقق البصري ومطابقة صورة الملف الشخصي (${params.faceMatchScore ?? 0}%)`;
        reasonEn = `Profile selfie verification mismatch (${params.faceMatchScore ?? 0}%)`;
      } else if (params.accuracyMeters > db.settings.gpsMaxAccuracyMeters) {
        status = 'rejected';
        reasonAr = `دقة GPS ضعيفة (${params.accuracyMeters}م > الحد المسموح ${db.settings.gpsMaxAccuracyMeters}م)`;
        reasonEn = `Poor GPS accuracy (${params.accuracyMeters}m > max ${db.settings.gpsMaxAccuracyMeters}m)`;
      } else if (distance > loc.radiusMeters) {
        status = 'rejected';
        reasonAr = `خارج النطاق الجغرافي للموقع (${distance}م > ${loc.radiusMeters}م)`;
        reasonEn = `Outside location geofence (${distance}m > ${loc.radiusMeters}m)`;
      }

      const attId = `att_${Date.now()}`;
      const photoId = params.selfieDataUrl ? `photo_${Date.now()}` : undefined;
      const nowIso = new Date().toISOString();

      const newRecord: AttendanceRecord = {
        id: attId,
        employeeId: currentEmployee.id,
        workLocationId: loc.id,
        attendanceDate: today,
        punchType: params.punchType,
        punchedAt: nowIso,
        latitude: params.latitude,
        longitude: params.longitude,
        gpsAccuracyMeters: params.accuracyMeters,
        distanceMeters: distance,
        status,
        acceptedLock: status === 'accepted' && params.punchType === 'check_in' ? 1 : null,
        rejectionReasonAr: reasonAr,
        rejectionReasonEn: reasonEn,
        isBatch: false,
        isOnTime: true,
        photoId,
        faceMatchStatus: params.faceMatchStatus,
        faceMatchScore: params.faceMatchScore,
      };

      const newPhoto: AttendancePhoto | null =
        params.selfieDataUrl && photoId
          ? {
              id: photoId,
              attendanceId: attId,
              employeeId: currentEmployee.id,
              imageUrl: params.selfieDataUrl,
              storageDriver: db.dbConfig.storageDriver,
              capturedAt: nowIso,
              distanceMeters: distance,
              attendanceDate: today,
              faceMatchStatus: params.faceMatchStatus,
              faceMatchScore: params.faceMatchScore,
            }
          : null;

      setDb((prev) => {
        if (!prev) return prev;
        const notifications: NotificationItem[] =
          status === 'rejected'
            ? [
                {
                  id: `not_${Date.now()}`,
                  userId: 'all',
                  category: 'security',
                  titleAr:
                    params.faceMatchStatus === 'mismatch'
                      ? 'تنبيه أمني: فشل مطابقة صورة التحقق'
                      : 'تنبيه أمني: محاولة حضور مرفوضة جغرافياً',
                  titleEn:
                    params.faceMatchStatus === 'mismatch'
                      ? 'Security Alert: Selfie Profile Verification Failed'
                      : 'Security Alert: Geo-Rejected Attendance Attempt',
                  bodyAr: `${currentEmployee.fullNameAr} — ${reasonAr}`,
                  bodyEn: `${currentEmployee.fullNameEn} — ${reasonEn}`,
                  isRead: false,
                  createdAt: nowIso,
                },
                ...prev.notifications,
              ]
            : prev.notifications;

        return {
          ...prev,
          attendanceRecords: [newRecord, ...prev.attendanceRecords],
          attendancePhotos: newPhoto ? [newPhoto, ...prev.attendancePhotos] : prev.attendancePhotos,
          notifications,
          auditLogs: appendAudit(
            prev,
            currentUser,
            status === 'accepted' ? 'SELF_PUNCH_ACCEPTED' : 'SELF_PUNCH_REJECTED',
            'attendance',
            attId,
            `${params.punchType} في ${loc.nameAr} (المسافة ${distance}م${
              params.faceMatchScore !== undefined ? `، مطابقة ${params.faceMatchScore}%` : ''
            }) — ${status}`,
            `${params.punchType} at ${loc.nameEn} (${distance}m${
              params.faceMatchScore !== undefined ? `, match ${params.faceMatchScore}%` : ''
            }) — ${status}`
          ),
        };
      });

      if (firebaseUser) {
        void trackCloudWrite(
          {
            dedupeKey: `attendance_logs:${newRecord.id}`,
            opType: 'attendance',
            collection: 'attendance_logs',
            entityId: newRecord.id,
          },
          () => syncAttendanceLogToFirestore(newRecord, currentEmployee, firebaseUser.uid)
        );
        if (params.selfieDataUrl && photoId) {
          void uploadAttendanceSelfie({
            uid: firebaseUser.uid,
            attendanceId: attId,
            dataUrl: params.selfieDataUrl,
          }).then((uploaded) => {
            if (!uploaded) return;
            setDb((prev) =>
              prev
                ? {
                    ...prev,
                    attendancePhotos: prev.attendancePhotos.map((ph) =>
                      ph.id === photoId
                        ? {
                            ...ph,
                            imageUrl: uploaded.imageUrl,
                            storagePath: uploaded.storagePath,
                            storageDriver: 'firebase_storage',
                          }
                        : ph
                    ),
                  }
                : prev
            );
          });
        }
      } else {
        void trackCloudWrite(
          {
            dedupeKey: `attendance_logs:${newRecord.id}`,
            opType: 'attendance',
            collection: 'attendance_logs',
            entityId: newRecord.id,
          },
          async () => false
        );
      }

      if (status === 'rejected') {
        return {
          ok: false,
          messageAr: `تم رفض المحاولة وحفظها أمنياً: ${reasonAr}`,
          messageEn: `Attempt rejected and logged: ${reasonEn}`,
        };
      }

      const pendingNoteAr =
        !isOnline || !firebaseUser ? ' (محفوظ محلياً بانتظار المزامنة السحابية)' : '';
      const pendingNoteEn =
        !isOnline || !firebaseUser ? ' (saved locally — pending cloud sync)' : '';

      return {
        ok: true,
        messageAr: `تم تسجيل ${params.punchType === 'check_in' ? 'الحضور' : 'الانصراف'} بنجاح على مسافة ${distance}م${
          params.faceMatchScore !== undefined ? ` (نسبة تطابق الملف ${params.faceMatchScore}%)` : ''
        }.${pendingNoteAr}`,
        messageEn: `${params.punchType === 'check_in' ? 'Check-in' : 'Check-out'} accepted at ${distance}m${
          params.faceMatchScore !== undefined ? ` (${params.faceMatchScore}% profile match)` : ''
        }.${pendingNoteEn}`,
      };
    },
    [db, currentEmployee, currentUser, firebaseUser, isOnline, appendAudit, trackCloudWrite]
  );

  const punchBatchSupervisor = useCallback(
    (params: {
      workLocationId: string;
      punchType: PunchType;
      supervisorLat: number;
      supervisorLng: number;
      accuracyMeters: number;
      employeeIds: string[];
    }): ActionResult => {
      if (!db || !currentEmployee) {
        return { ok: false, messageAr: 'غير مصرح', messageEn: 'Unauthorized' };
      }
      if (params.employeeIds.length === 0) {
        return { ok: false, messageAr: 'اختر فرداً واحداً على الأقل.', messageEn: 'Select at least one trooper.' };
      }
      const loc = db.workLocations.find((l) => l.id === params.workLocationId);
      if (!loc) {
        return { ok: false, messageAr: 'موقع العمل غير موجود', messageEn: 'Work location not found' };
      }

      const supDist = haversineDistanceMeters(
        params.supervisorLat,
        params.supervisorLng,
        loc.latitude,
        loc.longitude
      );

      if (params.accuracyMeters > db.settings.gpsMaxAccuracyMeters || supDist > loc.radiusMeters) {
        setDb((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            notifications: [
              {
                id: `not_${Date.now()}`,
                userId: 'all',
                category: 'security',
                titleAr: 'رفض تحضير جماعي: المشرف خارج النطاق',
                titleEn: 'Batch Punch Blocked: Supervisor Outside Geofence',
                bodyAr: `المشرف ${currentEmployee.fullNameAr} على مسافة ${supDist}م من ${loc.nameAr}.`,
                bodyEn: `Supervisor ${currentEmployee.fullNameEn} is ${supDist}m from ${loc.nameEn}.`,
                isRead: false,
                createdAt: new Date().toISOString(),
              },
              ...prev.notifications,
            ],
          };
        });
        return {
          ok: false,
          messageAr: `يجب أن يكون المشرف داخل نطاق الموقع (${supDist}م > ${loc.radiusMeters}م).`,
          messageEn: `Supervisor must be inside geofence (${supDist}m > ${loc.radiusMeters}m).`,
        };
      }

      const today = new Date().toISOString().slice(0, 10);
      const nowIso = new Date().toISOString();
      const newRecords: AttendanceRecord[] = [];
      let skipped = 0;

      for (const empId of params.employeeIds) {
        if (params.punchType === 'check_in') {
          const exists = db.attendanceRecords.some(
            (r) =>
              r.employeeId === empId &&
              r.attendanceDate === today &&
              r.punchType === 'check_in' &&
              r.acceptedLock === 1
          );
          if (exists) {
            skipped++;
            continue;
          }
        }
        newRecords.push({
          id: `att_b_${Date.now()}_${empId}`,
          employeeId: empId,
          supervisorId: currentEmployee.id,
          workLocationId: loc.id,
          attendanceDate: today,
          punchType: params.punchType,
          punchedAt: nowIso,
          latitude: params.supervisorLat,
          longitude: params.supervisorLng,
          gpsAccuracyMeters: params.accuracyMeters,
          distanceMeters: supDist,
          status: 'accepted',
          acceptedLock: params.punchType === 'check_in' ? 1 : null,
          isBatch: true,
          isOnTime: true,
        });
      }

      setDb((prev) =>
        prev
          ? {
              ...prev,
              attendanceRecords: [...newRecords, ...prev.attendanceRecords],
              auditLogs: appendAudit(
                prev,
                currentUser,
                'BATCH_PUNCH',
                'attendance_groups',
                loc.id,
                `تحضير جماعي لعدد ${newRecords.length} أفراد في ${loc.nameAr}`,
                `Batch punch for ${newRecords.length} personnel at ${loc.nameEn}`
              ),
            }
          : prev
      );

      for (const rec of newRecords) {
        const targetEmp = db.employees.find((e) => e.id === rec.employeeId);
        if (targetEmp) {
          void trackCloudWrite(
            {
              dedupeKey: `attendance_logs:${rec.id}`,
              opType: 'attendance',
              collection: 'attendance_logs',
              entityId: rec.id,
            },
            () => syncAttendanceLogToFirestore(rec, targetEmp, firebaseUser?.uid || '')
          );
        }
        dispatchEmployeePushAlert({
          targetEmployeeId: rec.employeeId,
          category: 'attendance_status',
          titleAr:
            rec.punchType === 'check_in'
              ? 'تحديث حالة الحضور: تم تسجيل الحضور الجماعي'
              : 'تحديث حالة الحضور: تم تسجيل الانصراف الجماعي',
          titleEn:
            rec.punchType === 'check_in'
              ? 'Attendance Updated: Batch Check-In Accepted'
              : 'Attendance Updated: Batch Check-Out Accepted',
          bodyAr: `تم اعتماد ${rec.punchType === 'check_in' ? 'حضورك' : 'انصرافك'} في ${loc.nameAr} بواسطة المشرف الميداني.`,
          bodyEn: `Your ${rec.punchType === 'check_in' ? 'check-in' : 'check-out'} at ${loc.nameEn} was recorded by the field supervisor.`,
          entityId: rec.id,
          statusBadge: 'accepted',
        });
      }

      const pendingNoteAr =
        !isOnline || !firebaseUser ? ' — محفوظ محلياً بانتظار المزامنة السحابية' : '';
      const pendingNoteEn =
        !isOnline || !firebaseUser ? ' — saved locally pending cloud sync' : '';

      return {
        ok: true,
        messageAr: `تم تسجيل ${newRecords.length} فرد بنجاح${skipped ? ` (تم تخطي ${skipped} مسجلين مسبقاً)` : ''}${pendingNoteAr}.`,
        messageEn: `Recorded ${newRecords.length} personnel${skipped ? ` (${skipped} already checked in)` : ''}${pendingNoteEn}.`,
      };
    },
    [db, currentEmployee, currentUser, firebaseUser, isOnline, appendAudit, dispatchEmployeePushAlert, trackCloudWrite]
  );

  const updateAttendanceStatus = useCallback(
    (
      recordId: string,
      status: AttendanceStatus,
      reasonAr?: string,
      reasonEn?: string
    ): ActionResult => {
      if (!db) return { ok: false, messageAr: 'النظام غير جاهز', messageEn: 'System not ready' };
      const targetRec = db.attendanceRecords.find((r) => r.id === recordId);
      if (!targetRec) {
        return { ok: false, messageAr: 'سجل الحضور غير موجود', messageEn: 'Attendance record not found' };
      }

      const emp = db.employees.find((e) => e.id === targetRec.employeeId);
      const loc = db.workLocations.find((l) => l.id === targetRec.workLocationId);
      const nextReasonAr =
        status === 'rejected'
          ? reasonAr?.trim() || targetRec.rejectionReasonAr || 'تم رفض الحركة بعد المراجعة الإدارية'
          : undefined;
      const nextReasonEn =
        status === 'rejected'
          ? reasonEn?.trim() || targetRec.rejectionReasonEn || 'Rejected after administrative review'
          : undefined;

      setDb((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          attendanceRecords: prev.attendanceRecords.map((r) =>
            r.id === recordId
              ? {
                  ...r,
                  status,
                  acceptedLock: status === 'accepted' && r.punchType === 'check_in' ? 1 : null,
                  rejectionReasonAr: nextReasonAr,
                  rejectionReasonEn: nextReasonEn,
                }
              : r
          ),
          auditLogs: appendAudit(
            prev,
            currentUser,
            'UPDATE_ATTENDANCE_STATUS',
            'attendance',
            recordId,
            `تحديث حالة سجل الحضور (${emp?.fullNameAr || targetRec.employeeId}) إلى ${status}`,
            `Updated attendance status (${emp?.fullNameEn || targetRec.employeeId}) to ${status}`
          ),
        };
      });

      if (firebaseUser && firebaseSyncStats.isAdmin) {
        void trackCloudWrite(
          {
            dedupeKey: `attendance_status:${recordId}`,
            opType: 'attendance',
            collection: 'attendance_logs',
            entityId: recordId,
          },
          () => syncAttendanceStatusToFirestore(recordId, status)
        );
      }

      const locNameAr = loc?.nameAr || targetRec.workLocationId;
      const locNameEn = loc?.nameEn || targetRec.workLocationId;
      const punchAr = targetRec.punchType === 'check_in' ? 'الحضور' : 'الانصراف';
      const punchEn = targetRec.punchType === 'check_in' ? 'Check-In' : 'Check-Out';

      dispatchEmployeePushAlert({
        targetEmployeeId: targetRec.employeeId,
        category: 'attendance_status',
        titleAr:
          status === 'accepted'
            ? `تحديث حالة الحضور: تم اعتماد ${punchAr}`
            : `تحديث حالة الحضور: تم رفض ${punchAr}`,
        titleEn:
          status === 'accepted'
            ? `Attendance Status Updated: ${punchEn} Accepted`
            : `Attendance Status Updated: ${punchEn} Rejected`,
        bodyAr:
          status === 'accepted'
            ? `تم قبول سجل ${punchAr} بتاريخ ${targetRec.attendanceDate} في ${locNameAr}.`
            : `تم تحديث حالة ${punchAr} بتاريخ ${targetRec.attendanceDate} في ${locNameAr} إلى مرفوض${nextReasonAr ? `: ${nextReasonAr}` : ''}.`,
        bodyEn:
          status === 'accepted'
            ? `Your ${punchEn.toLowerCase()} record on ${targetRec.attendanceDate} at ${locNameEn} has been accepted.`
            : `Your ${punchEn.toLowerCase()} record on ${targetRec.attendanceDate} at ${locNameEn} was marked rejected${nextReasonEn ? `: ${nextReasonEn}` : ''}.`,
        entityId: recordId,
        statusBadge: status,
      });

      return {
        ok: true,
        messageAr:
          status === 'accepted'
            ? 'تم اعتماد سجل الحضور وإرسال إشعار فوري للموظف.'
            : 'تم تحديث حالة السجل إلى مرفوض وإرسال إشعار فوري للموظف.',
        messageEn:
          status === 'accepted'
            ? 'Attendance record accepted and instant push alert sent.'
            : 'Attendance record marked rejected and instant push alert sent.',
      };
    },
    [db, currentUser, firebaseUser, firebaseSyncStats.isAdmin, appendAudit, dispatchEmployeePushAlert, trackCloudWrite]
  );

  const addEmployee = useCallback(
    (emp: Omit<Employee, 'id'>, idOverride?: string): ActionResult => {
      if (!db) return { ok: false, messageAr: 'غير جاهز', messageEn: 'Not ready' };
      if (!hrCapabilities.canCreateEmployee) {
        recordSecurityAudit({
          action: 'ACCESS_DENIED_ADD_EMPLOYEE',
          entity: 'employees',
          entityId: emp.employeeNumber || 'new',
          outcome: 'denied',
          detailsAr: `محاولة غير مصرح بها لإضافة موظف (${emp.employeeNumber})`,
          detailsEn: `Unauthorized attempt to add employee (${emp.employeeNumber})`,
        });
        return {
          ok: false,
          messageAr: 'ليست لديك صلاحية إضافة الموظفين.',
          messageEn: 'You do not have permission to add employees.',
        };
      }
      const cleanEmpNo = emp.employeeNumber.trim().toUpperCase();
      const cleanNatId = emp.nationalId.trim();
      if (db.employees.some((e) => !e.isDeleted && e.employeeNumber.toUpperCase() === cleanEmpNo)) {
        return { ok: false, messageAr: 'الرقم الوظيفي مستخدم مسبقاً', messageEn: 'Employee number already exists' };
      }
      if (db.employees.some((e) => !e.isDeleted && e.nationalId.trim() === cleanNatId)) {
        return { ok: false, messageAr: 'رقم الهوية الوطنية مسجل لموظف آخر', messageEn: 'National ID already belongs to another employee' };
      }
      const created: Employee = {
        ...emp,
        id: idOverride || `emp_${Date.now()}`,
        employeeNumber: cleanEmpNo,
        nationalId: cleanNatId,
        fullNameAr: emp.fullNameAr.trim(),
        fullNameEn: (emp.fullNameEn || emp.fullNameAr).trim(),
        rankAr: emp.rankAr.trim(),
        rankEn: emp.rankEn.trim(),
        phone: emp.phone.trim(),
        email: emp.email.trim().toLowerCase(),
      };
      const nowIso = new Date().toISOString();
      const actorName = currentEmployee?.fullNameAr || currentUser?.username || 'Supervisor';
      const newRollCallRecordsToSync: RollCallRecord[] = [];
      const year = new Date().getFullYear();
      const createdBalance = {
        id: `lb_${Date.now()}`,
        employeeId: created.id,
        leaveTypeId: 'lt_annual',
        year,
        entitledDays: 30,
        usedDays: 0,
        pendingDays: 0,
        remainingDays: 30,
      };

      setDb((prev) => {
        if (!prev) return prev;
        const existingRecKeys = new Set(
          (prev.rollCallRecords || []).map((r) => `${r.sessionId}::${r.employeeId}`)
        );
        const autoRecords: RollCallRecord[] = [];
        for (const sess of prev.rollCallSessions || []) {
          if (sess.workflowStatus !== 'DRAFT' && sess.workflowStatus !== 'REJECTED') continue;
          if (sess.siteId !== created.workLocationId) continue;
          if (sess.departmentId && sess.departmentId !== created.departmentId) continue;
          if (sess.unitId && sess.unitId !== created.unitId) continue;
          if (existingRecKeys.has(`${sess.id}::${created.id}`)) continue;

          const overlappingLeave = prev.leaveRequests.find(
            (l) =>
              l.employeeId === created.id &&
              l.status === 'approved' &&
              isDateWithinRange(sess.attendanceDate, l.startDate, l.endDate)
          );
          const initialStatus: RollCallStatus = overlappingLeave ? 'LEAVE' : 'NOT_RECORDED';
          const rec: RollCallRecord = {
            id: buildRecordDeterministicId(sess.id, created.id),
            sessionId: sess.id,
            employeeId: created.id,
            employeeNumber: created.employeeNumber,
            employeeNameAr: created.fullNameAr,
            employeeNameEn: created.fullNameEn,
            departmentId: created.departmentId,
            siteId: created.workLocationId,
            unitId: created.unitId,
            attendanceDate: sess.attendanceDate,
            period: sess.period,
            status: initialStatus,
            notes: overlappingLeave
              ? `إجازة معتمدة (${overlappingLeave.startDate} → ${overlappingLeave.endDate})`
              : undefined,
            recordedByUserId: initialStatus === 'LEAVE' ? currentUser?.id : undefined,
            recordedByName: initialStatus === 'LEAVE' ? actorName : undefined,
            recordedAt: initialStatus === 'LEAVE' ? nowIso : undefined,
            approvalStatus: 'pending',
            syncState: 'synced',
          };
          autoRecords.push(rec);
          newRollCallRecordsToSync.push(rec);
        }

        return {
          ...prev,
          employees: [created, ...prev.employees],
          rollCallRecords: [...autoRecords, ...(prev.rollCallRecords || [])],
          leaveBalances: [...prev.leaveBalances, createdBalance],
          auditLogs: appendAudit(
            prev,
            currentUser,
            'ADD_EMPLOYEE',
            'employees',
            created.id,
            `إضافة الموظف ${created.fullNameAr} (${created.employeeNumber})`,
            `Added employee ${created.fullNameEn} (${created.employeeNumber})`
          ),
        };
      });
      void trackCloudWrite(
        {
          dedupeKey: `employees:${created.id}`,
          opType: 'employee',
          collection: 'employees',
          entityId: created.id,
        },
        () => syncEmployeeToFirestore(created, firebaseUser?.uid || '', false)
      );
      void trackCloudWrite(
        {
          dedupeKey: `leave_balances:${createdBalance.id}`,
          opType: 'leave',
          collection: 'leave_balances',
          entityId: createdBalance.id,
        },
        () => syncLeaveBalanceToFirestore(createdBalance)
      );
      for (const r of newRollCallRecordsToSync) {
        void trackCloudWrite(
          {
            dedupeKey: `rollcall_records:${r.id}`,
            opType: 'rollcall',
            collection: 'attendance_records',
            entityId: r.id,
          },
          () => syncRollCallRecordToFirestore(r, firebaseUser?.uid || '')
        );
      }

      const pendingNoteAr =
        !isOnline || !firebaseUser ? ' تم الحفظ محلياً فقط بانتظار المزامنة السحابية.' : '';
      const pendingNoteEn =
        !isOnline || !firebaseUser ? ' Saved locally only — pending cloud sync.' : '';

      return {
        ok: true,
        messageAr: `تمت إضافة الموظف وحفظ بياناته ومزامنته مع التحضير اليومي بنجاح.${pendingNoteAr}`,
        messageEn: `Employee added, saved, and synced to open roll-call sheets successfully.${pendingNoteEn}`,
        data: created,
      };
    },
    [db, currentUser, currentEmployee, firebaseUser, isOnline, appendAudit, hasPermission, hrCapabilities.canCreateEmployee, recordSecurityAudit, trackCloudWrite]
  );

  const updateEmployee = useCallback(
    (employeeId: string, updated: Omit<Employee, 'id'>): ActionResult => {
      if (!db) return { ok: false, messageAr: 'غير جاهز', messageEn: 'Not ready' };
      if (!hrCapabilities.canEditEmployee) {
        recordSecurityAudit({
          action: 'ACCESS_DENIED_UPDATE_EMPLOYEE',
          entity: 'employees',
          entityId: employeeId,
          outcome: 'denied',
          detailsAr: `محاولة غير مصرح بها لتعديل ملف الموظف (${employeeId})`,
          detailsEn: `Unauthorized attempt to update employee (${employeeId})`,
        });
        return {
          ok: false,
          messageAr: 'ليست لديك صلاحية تعديل بيانات الموظفين.',
          messageEn: 'You do not have permission to edit employee records.',
        };
      }
      const existing = db.employees.find((e) => e.id === employeeId);
      if (!existing) {
        return { ok: false, messageAr: 'ملف الموظف غير موجود', messageEn: 'Employee record not found' };
      }
      if (
        !canAccessEmployeeRecord({
          actor: currentUser,
          actorEmployee: currentEmployee,
          targetEmployee: existing,
          roles: db.roles,
          overrides: db.userPermissionOverrides,
        })
      ) {
        recordSecurityAudit({
          action: 'ACCESS_DENIED_OUTSIDE_SCOPE',
          entity: 'employees',
          entityId: employeeId,
          outcome: 'denied',
          detailsAr: `محاولة تعديل موظف خارج النطاق الإداري (${existing.employeeNumber})`,
          detailsEn: `Attempt to edit employee outside unit scope (${existing.employeeNumber})`,
        });
        return {
          ok: false,
          messageAr: 'لا تملك صلاحية الوصول أو تعديل موظف خارج نطاق وحدتك.',
          messageEn: 'Employee is outside your authorized administrative unit scope.',
        };
      }

      const cleanEmpNo = updated.employeeNumber.trim().toUpperCase();
      const cleanNatId = updated.nationalId.trim();

      if (cleanEmpNo !== existing.employeeNumber.toUpperCase() && !hrCapabilities.canManageEmpNumber) {
        recordSecurityAudit({
          action: 'ACCESS_DENIED_EMP_NUMBER_EDIT',
          entity: 'employees',
          entityId: employeeId,
          outcome: 'denied',
          detailsAr: `محاولة تعديل الرقم الوظيفي دون صلاحية مستقلة (${existing.employeeNumber} -> ${cleanEmpNo})`,
          detailsEn: `Unauthorized employee number change (${existing.employeeNumber} -> ${cleanEmpNo})`,
        });
        return {
          ok: false,
          messageAr: 'لا تملك صلاحية إدارة الأرقام الوظيفية لتعديل الرقم الوظيفي.',
          messageEn: 'Missing independent permission: Manage Employee Numbers.',
        };
      }

      const rankChanged =
        updated.rankAr.trim() !== existing.rankAr ||
        updated.rankEn.trim() !== existing.rankEn ||
        updated.jobTitleId !== existing.jobTitleId;
      if (rankChanged && !hrCapabilities.canManageRanks) {
        recordSecurityAudit({
          action: 'ACCESS_DENIED_RANK_EDIT',
          entity: 'employees',
          entityId: employeeId,
          outcome: 'denied',
          detailsAr: `محاولة تعديل الرتبة أو الصفة الوظيفية دون صلاحية مستقلة للموظف ${existing.employeeNumber}`,
          detailsEn: `Unauthorized rank/job title change for ${existing.employeeNumber}`,
        });
        return {
          ok: false,
          messageAr: 'لا تملك صلاحية إدارة الرتب والصفات الوظيفية.',
          messageEn: 'Missing independent permission: Manage Ranks & Titles.',
        };
      }

      const suspendToggled =
        updated.status !== existing.status &&
        (updated.status === 'suspended' || existing.status === 'suspended');
      if (suspendToggled && !hrCapabilities.canSuspendAccount) {
        recordSecurityAudit({
          action: 'ACCESS_DENIED_SUSPEND_ACCOUNT',
          entity: 'employees',
          entityId: employeeId,
          outcome: 'denied',
          detailsAr: `محاولة إيقاف أو تنشيط موظف دون صلاحية إيقاف الحسابات (${existing.employeeNumber})`,
          detailsEn: `Unauthorized account suspension status change for ${existing.employeeNumber}`,
        });
        return {
          ok: false,
          messageAr: 'لا تملك صلاحية إيقاف حساب الموظف.',
          messageEn: 'Missing independent permission: Suspend Employee Account.',
        };
      }

      if (
        db.employees.some(
          (e) => e.id !== employeeId && !e.isDeleted && e.employeeNumber.toUpperCase() === cleanEmpNo
        )
      ) {
        return { ok: false, messageAr: 'الرقم الوظيفي مستخدم لموظف آخر', messageEn: 'Employee number already assigned to another record' };
      }
      if (
        db.employees.some(
          (e) => e.id !== employeeId && !e.isDeleted && e.nationalId.trim() === cleanNatId
        )
      ) {
        return { ok: false, messageAr: 'رقم الهوية الوطنية مسجل لموظف آخر', messageEn: 'National ID already assigned to another record' };
      }

      const nextEmployee: Employee = {
        ...existing,
        ...updated,
        id: employeeId,
        employeeNumber: cleanEmpNo,
        nationalId: cleanNatId,
        fullNameAr: updated.fullNameAr.trim(),
        fullNameEn: (updated.fullNameEn || updated.fullNameAr).trim(),
        rankAr: updated.rankAr.trim(),
        rankEn: updated.rankEn.trim(),
        phone: updated.phone.trim(),
        email: updated.email.trim().toLowerCase(),
        // Preserve hidden salary fields if actor lacks salary view permission
        baseSalary: hrCapabilities.canViewSalary ? updated.baseSalary : existing.baseSalary,
        housingAllowance: hrCapabilities.canViewSalary
          ? updated.housingAllowance
          : existing.housingAllowance,
        transportAllowance: hrCapabilities.canViewSalary
          ? updated.transportAllowance
          : existing.transportAllowance,
        fieldAllowance: hrCapabilities.canViewSalary ? updated.fieldAllowance : existing.fieldAllowance,
      };

      const changedFields: string[] = [];
      if (existing.fullNameAr !== nextEmployee.fullNameAr) changedFields.push('fullNameAr');
      if (existing.employeeNumber !== nextEmployee.employeeNumber) changedFields.push('employeeNumber');
      if (existing.rankAr !== nextEmployee.rankAr) changedFields.push('rank');
      if (existing.departmentId !== nextEmployee.departmentId) changedFields.push('departmentId');
      if (existing.unitId !== nextEmployee.unitId) changedFields.push('unitId');
      if (existing.workLocationId !== nextEmployee.workLocationId) changedFields.push('workLocationId');
      if (existing.status !== nextEmployee.status) changedFields.push(`status:${existing.status}->${nextEmployee.status}`);

      const updatedOpenRollCallRecords: RollCallRecord[] = [];
      setDb((prev) => {
        if (!prev) return prev;
        const lockedSessionIds = new Set(
          (prev.rollCallSessions || [])
            .filter((s) => s.workflowStatus === 'APPROVED' || s.workflowStatus === 'CLOSED')
            .map((s) => s.id)
        );
        const nextRollCallRecords = (prev.rollCallRecords || []).map((rec) => {
          if (rec.employeeId !== employeeId) {
            return rec;
          }
          if (lockedSessionIds.has(rec.sessionId)) {
            return {
              ...rec,
              employeeNumber: nextEmployee.employeeNumber,
              employeeNameAr: nextEmployee.fullNameAr,
              employeeNameEn: nextEmployee.fullNameEn,
            };
          }
          const updatedRec: RollCallRecord = {
            ...rec,
            employeeNumber: nextEmployee.employeeNumber,
            employeeNameAr: nextEmployee.fullNameAr,
            employeeNameEn: nextEmployee.fullNameEn,
            departmentId: nextEmployee.departmentId,
            siteId: nextEmployee.workLocationId,
            unitId: nextEmployee.unitId,
          };
          updatedOpenRollCallRecords.push(updatedRec);
          return updatedRec;
        });

        return {
          ...prev,
          employees: prev.employees.map((e) => (e.id === employeeId ? nextEmployee : e)),
          rollCallRecords: nextRollCallRecords,
          users: prev.users.map((u) =>
            u.employeeId === employeeId
              ? { ...u, email: nextEmployee.email, phone: nextEmployee.phone }
              : u
          ),
          auditLogs: appendAudit(
            prev,
            currentUser,
            'UPDATE_EMPLOYEE',
            'employees',
            employeeId,
            `تعديل بيانات الموظف ${nextEmployee.fullNameAr} (${nextEmployee.employeeNumber})`,
            `Updated employee record ${nextEmployee.fullNameEn} (${nextEmployee.employeeNumber})`,
            {
              outcome: 'allowed',
              changesSummary: changedFields.length > 0 ? changedFields.join(', ') : 'profile_details',
            }
          ),
        };
      });

      void trackCloudWrite(
        {
          dedupeKey: `employees:${nextEmployee.id}`,
          opType: 'employee',
          collection: 'employees',
          entityId: nextEmployee.id,
        },
        () => syncEmployeeToFirestore(nextEmployee, firebaseUser?.uid || '', true)
      );
      for (const rec of updatedOpenRollCallRecords) {
        void trackCloudWrite(
          {
            dedupeKey: `rollcall_records:${rec.id}`,
            opType: 'rollcall',
            collection: 'attendance_records',
            entityId: rec.id,
          },
          () => syncRollCallRecordToFirestore(rec, firebaseUser?.uid || '')
        );
      }

      const pendingNoteAr =
        !isOnline || !firebaseUser ? ' تم الحفظ محلياً فقط بانتظار المزامنة السحابية.' : '';
      const pendingNoteEn =
        !isOnline || !firebaseUser ? ' Saved locally only — pending cloud sync.' : '';

      return {
        ok: true,
        messageAr: `تم تحديث بيانات الموظف ${nextEmployee.fullNameAr} ومزامنتها بنجاح.${pendingNoteAr}`,
        messageEn: `Updated and synced employee record ${nextEmployee.fullNameEn}.${pendingNoteEn}`,
        data: nextEmployee,
      };
    },
    [
      db,
      currentUser,
      currentEmployee,
      firebaseUser,
      isOnline,
      appendAudit,
      hrCapabilities,
      recordSecurityAudit,
      trackCloudWrite,
    ]
  );

  const deleteEmployees = useCallback(
    (employeeIds: string[]): ActionResult => {
      if (!db) return { ok: false, messageAr: 'غير جاهز', messageEn: 'Not ready' };
      if (!hrCapabilities.canDeleteEmployee) {
        recordSecurityAudit({
          action: 'ACCESS_DENIED_DELETE_EMPLOYEES',
          entity: 'employees',
          entityId: employeeIds.join(','),
          outcome: 'denied',
          detailsAr: 'محاولة غير مصرح بها لأرشفة/حذف سجلات الموظفين',
          detailsEn: 'Unauthorized attempt to soft-delete employee records',
        });
        return {
          ok: false,
          messageAr: 'ليست لديك صلاحية أرشفة أو حذف بيانات الموظفين.',
          messageEn: 'You do not have permission to archive/delete employee records.',
        };
      }

      const uniqueIds = Array.from(new Set(employeeIds.filter(Boolean)));
      if (uniqueIds.length === 0) {
        return {
          ok: false,
          messageAr: 'لم يتم تحديد أي موظف للأرشفة.',
          messageEn: 'No employees selected.',
        };
      }

      const activeSuperAdmins = db.users.filter(
        (u) => u.roleCode === 'super_admin' && u.isActive && !u.isLocked
      );

      const candidates = db.employees.filter((e) => !e.isDeleted && uniqueIds.includes(e.id));
      if (candidates.length === 0) {
        return {
          ok: false,
          messageAr: 'السجلات المحددة غير موجودة أو مؤرشفة مسبقاً.',
          messageEn: 'Selected active employee records were not found.',
        };
      }

      const deletable: Employee[] = [];
      let skippedSelf = false;
      let skippedLastSuperAdmin = false;
      let remainingActiveSuperAdmins = activeSuperAdmins.length;

      for (const emp of candidates) {
        if (currentEmployee && emp.id === currentEmployee.id) {
          skippedSelf = true;
          continue;
        }
        const linkedActiveSuperAdmins = activeSuperAdmins.filter((u) => u.employeeId === emp.id);
        if (
          linkedActiveSuperAdmins.length > 0 &&
          remainingActiveSuperAdmins - linkedActiveSuperAdmins.length < 1
        ) {
          skippedLastSuperAdmin = true;
          continue;
        }
        remainingActiveSuperAdmins -= linkedActiveSuperAdmins.length;
        deletable.push(emp);
      }

      if (deletable.length === 0) {
        if (skippedSelf && !skippedLastSuperAdmin) {
          return {
            ok: false,
            messageAr: 'لا يمكنك أرشفة ملفك الوظيفي الشخصي أثناء الجلسة الحالية.',
            messageEn: 'You cannot archive your own active employee profile during the current session.',
          };
        }
        return {
          ok: false,
          messageAr: 'لا يمكن أرشفة آخر مدير نظام أعلى نشط أو ملفك الشخصي النشط.',
          messageEn: 'Cannot archive the last active Super Administrator or your active profile.',
        };
      }

      const nowIso = new Date().toISOString();
      const actorDisplayName = currentEmployee?.fullNameAr || currentUser?.username || 'System Admin';
      const actorUid = firebaseUser?.uid || currentUser?.firebaseUid || currentUser?.id || 'system';
      const softResult = softDeleteEmployeesInSnapshot({
        snapshot: db,
        deletableEmployees: deletable,
        actor: currentUser,
        actorDisplayName,
        deletedAt: nowIso,
      });

      setDb((prev) => {
        if (!prev) return prev;
        return softDeleteEmployeesInSnapshot({
          snapshot: prev,
          deletableEmployees: deletable,
          actor: currentUser,
          actorDisplayName,
          deletedAt: nowIso,
        }).nextSnapshot;
      });

      for (const emp of deletable) {
        void trackCloudWrite(
          {
            dedupeKey: `soft_delete_employee:${emp.id}`,
            opType: 'employee',
            collection: 'employees',
            entityId: emp.id,
            payload: { action: 'soft_delete', deletedAt: nowIso, actorUid, actorDisplayName },
          },
          () => softDeleteEmployeeInFirestore(emp.id, actorUid, actorDisplayName, nowIso)
        );
      }
      for (const u of softResult.updatedUsers) {
        const linkedEmp = softResult.softDeletedEmployees.find((e) => e.id === u.employeeId) || null;
        if (firebaseUser && firebaseSyncStats.isAdmin) {
          void trackCloudWrite(
            {
              dedupeKey: `users:${u.id}`,
              opType: 'generic',
              collection: 'users',
              entityId: u.id,
            },
            () => syncUserAccountToFirestore(u, linkedEmp, { syncAdminMarker: Boolean(u.firebaseUid) })
          );
        }
      }
      for (const rId of softResult.removedOpenRollCallRecordIds) {
        void trackCloudWrite(
          {
            dedupeKey: `delete_rollcall_record:${rId}`,
            opType: 'rollcall',
            collection: 'attendance_records',
            entityId: rId,
            payload: { action: 'delete' },
          },
          () => deleteRollCallRecordFromFirestore(rId)
        );
      }

      const skippedNoteAr =
        skippedSelf || skippedLastSuperAdmin
          ? ' (تم استثناء الحساب النشط المحمي تلقائياً)'
          : '';
      const skippedNoteEn =
        skippedSelf || skippedLastSuperAdmin
          ? ' (protected active account was automatically excluded)'
          : '';
      const pendingNoteAr =
        !isOnline || !firebaseUser ? ' — محفوظ محلياً بانتظار المزامنة السحابية' : '';
      const pendingNoteEn =
        !isOnline || !firebaseUser ? ' — saved locally pending cloud sync' : '';

      return {
        ok: true,
        messageAr:
          deletable.length === 1
            ? `تمت أرشفة الموظف "${deletable[0].fullNameAr}" (حذف منطقي مع الاحتفاظ بالسجلات التاريخية وإمكانية الاستعادة).${skippedNoteAr}${pendingNoteAr}`
            : `تمت أرشفة (${deletable.length}) موظفين (حذف منطقي مع حفظ السجلات التاريخية).${skippedNoteAr}${pendingNoteAr}`,
        messageEn:
          deletable.length === 1
            ? `Soft-deleted & archived "${deletable[0].fullNameEn}" with full audit & historical retention.${skippedNoteEn}${pendingNoteEn}`
            : `Bulk archived ${deletable.length} employees with full historical retention.${skippedNoteEn}${pendingNoteEn}`,
        data: { deletedIds: deletable.map((e) => e.id), count: deletable.length },
      };
    },
    [
      db,
      currentUser,
      currentEmployee,
      firebaseUser,
      firebaseSyncStats.isAdmin,
      isOnline,
      hrCapabilities.canDeleteEmployee,
      recordSecurityAudit,
      trackCloudWrite,
    ]
  );

  const uploadEmployeePhoto = useCallback(
    async (
      employeeId: string,
      file: File,
      onProgress?: (percent: number) => void
    ): Promise<ActionResult> => {
      if (!db) return { ok: false, messageAr: 'النظام غير جاهز', messageEn: 'System not ready' };
      const target = db.employees.find((e) => e.id === employeeId);
      if (!target) {
        return { ok: false, messageAr: 'ملف الموظف غير موجود', messageEn: 'Employee record not found' };
      }

      const validation = validateProfilePhotoFile(file);
      if (!validation.ok) {
        return {
          ok: false,
          messageAr: validation.errorAr || 'ملف غير صالح',
          messageEn: validation.errorEn || 'Invalid file',
        };
      }

      if (!firebaseUser) {
        return {
          ok: false,
          messageAr: 'يرجى تسجيل الدخول بحساب المزامنة السحابية (البريد أو الهاتف أو الدخول الموحّد) أولاً لتفعيل الرفع السحابي.',
          messageEn: 'Please sign in with a cloud account first to upload photos.',
        };
      }

      try {
        const { photoUrl, storagePath } = await uploadEmployeeProfilePhoto({
          employeeId,
          file,
          previousStoragePath: target.photoStoragePath,
          onProgress,
        });

        const updatedEmployee: Employee = {
          ...target,
          photoUrl,
          photoStoragePath: storagePath,
        };

        setDb((prev) =>
          prev
            ? {
                ...prev,
                employees: prev.employees.map((e) =>
                  e.id === employeeId ? updatedEmployee : e
                ),
                auditLogs: appendAudit(
                  prev,
                  currentUser,
                  'UPLOAD_EMPLOYEE_PHOTO',
                  'employees',
                  employeeId,
                  `رفع صورة الملف الشخصي للموظف ${target.fullNameAr} على التخزين السحابي`,
                  `Uploaded cloud profile photo for ${target.fullNameEn}`
                ),
              }
            : prev
        );

        if (firebaseSyncStats.isAdmin) {
          await syncEmployeeToFirestore(updatedEmployee, firebaseUser.uid, true);
        }

        if (currentEmployee?.id === employeeId && firebaseAuth.currentUser) {
          try {
            await updateProfile(firebaseAuth.currentUser, { photoURL: photoUrl });
          } catch {
            // non-fatal cloud profile avatar sync
          }
        }

        return {
          ok: true,
          messageAr: 'تم رفع الصورة إلى التخزين السحابي وربطها بملف الموظف.',
          messageEn: 'Profile photo uploaded to cloud storage and linked to employee record.',
          data: { photoUrl, storagePath },
        };
      } catch (error) {
        const mapped = mapFirebaseStorageError(error);
        return { ok: false, messageAr: mapped.ar, messageEn: mapped.en };
      }
    },
    [db, currentUser, currentEmployee, firebaseUser, firebaseSyncStats.isAdmin, appendAudit]
  );

  const removeEmployeePhoto = useCallback(
    async (employeeId: string): Promise<ActionResult> => {
      if (!db) return { ok: false, messageAr: 'النظام غير جاهز', messageEn: 'System not ready' };
      const target = db.employees.find((e) => e.id === employeeId);
      if (!target) {
        return { ok: false, messageAr: 'ملف الموظف غير موجود', messageEn: 'Employee record not found' };
      }

      if (target.photoStoragePath && firebaseUser) {
        await deleteEmployeeProfilePhoto(target.photoStoragePath);
      }

      const updatedEmployee: Employee = {
        ...target,
        photoUrl: undefined,
        photoStoragePath: undefined,
      };

      setDb((prev) =>
        prev
          ? {
              ...prev,
              employees: prev.employees.map((e) => (e.id === employeeId ? updatedEmployee : e)),
              auditLogs: appendAudit(
                prev,
                currentUser,
                'REMOVE_EMPLOYEE_PHOTO',
                'employees',
                employeeId,
                `إزالة صورة الملف الشخصي للموظف ${target.fullNameAr}`,
                `Removed profile photo for ${target.fullNameEn}`
              ),
            }
          : prev
      );

      if (firebaseUser && firebaseSyncStats.isAdmin) {
        await syncEmployeeToFirestore(
          { ...updatedEmployee, photoUrl: '', photoStoragePath: '' },
          firebaseUser.uid,
          true
        );
      }

      return {
        ok: true,
        messageAr: 'تمت إزالة الصورة الشخصية وتحديث السجل السحابي.',
        messageEn: 'Profile photo removed and cloud record updated.',
      };
    },
    [db, currentUser, firebaseUser, firebaseSyncStats.isAdmin, appendAudit]
  );

  const uploadOwnProfilePhoto = useCallback(
    async (file: File, onProgress?: (percent: number) => void): Promise<ActionResult> => {
      if (!db || !currentUser || !currentEmployee) {
        return { ok: false, messageAr: 'لا يوجد ملف شخصي مرتبط بالحساب الحالي.', messageEn: 'No employee profile linked to this account.' };
      }
      if (!hasPermission('profile', 'edit')) {
        return { ok: false, messageAr: 'ليست لديك صلاحية تعديل الملف الشخصي.', messageEn: 'You do not have permission to edit your profile.' };
      }

      const validation = validateProfilePhotoFile(file);
      if (!validation.ok) {
        return {
          ok: false,
          messageAr: validation.errorAr || 'ملف صورة غير صالح.',
          messageEn: validation.errorEn || 'Invalid image file.',
        };
      }

      const employeeId = currentEmployee.id;

      // Try Firebase Storage + Firestore first when signed in as verified Firebase Admin
      if (firebaseUser && firebaseSyncStats.isAdmin) {
        try {
          const { photoUrl, storagePath } = await uploadEmployeeProfilePhoto({
            employeeId,
            file,
            previousStoragePath: currentEmployee.photoStoragePath,
            onProgress,
          });

          const updatedEmployee: Employee = {
            ...currentEmployee,
            photoUrl,
            photoStoragePath: storagePath,
          };

          setDb((prev) =>
            prev
              ? {
                  ...prev,
                  updatedAt: new Date().toISOString(),
                  employees: prev.employees.map((e) =>
                    e.id === employeeId ? updatedEmployee : e
                  ),
                  auditLogs: appendAudit(
                    prev,
                    currentUser,
                    'UPLOAD_OWN_PROFILE_PHOTO',
                    'employees',
                    employeeId,
                    `رفع وتخزين الصورة الشخصية للملف الشخصي في التخزين السحابي (${currentEmployee.employeeNumber})`,
                    `Uploaded and stored own profile photo in cloud storage (${currentEmployee.employeeNumber})`
                  ),
                }
              : prev
          );

          await syncEmployeeToFirestore(updatedEmployee, firebaseUser.uid, true).catch(() => {});

          if (firebaseAuth.currentUser) {
            try {
              await updateProfile(firebaseAuth.currentUser, { photoURL: photoUrl });
            } catch {
              // non-fatal cloud avatar update
            }
          }

          return {
            ok: true,
            messageAr: 'تم رفع الصورة الشخصية وتخزينها سحابياً وربطها بملفك بنجاح.',
            messageEn: 'Profile photo uploaded and saved to cloud storage.',
            data: { photoUrl, storagePath, storageMode: 'firebase_storage' },
          };
        } catch (err) {
          console.warn('Cloud storage upload fell back to local snapshot storage:', err);
        }
      }

      // Local persistent snapshot storage (for local HRMS accounts or when Storage is unavailable)
      try {
        onProgress?.(35);
        const dataUrl = await convertProfilePhotoToDataUrl(file);
        onProgress?.(100);

        if (currentEmployee.photoStoragePath && firebaseUser) {
          void deleteEmployeeProfilePhoto(currentEmployee.photoStoragePath).catch(() => {});
        }

        const updatedEmployee: Employee = {
          ...currentEmployee,
          photoUrl: dataUrl,
          photoStoragePath: undefined,
        };

        setDb((prev) =>
          prev
            ? {
                ...prev,
                updatedAt: new Date().toISOString(),
                employees: prev.employees.map((e) =>
                  e.id === employeeId ? updatedEmployee : e
                ),
                auditLogs: appendAudit(
                  prev,
                  currentUser,
                  'UPLOAD_OWN_PROFILE_PHOTO',
                  'employees',
                  employeeId,
                  `رفع وضغط وحفظ الصورة الشخصية في السجل المحلي للموظف (${currentEmployee.employeeNumber})`,
                  `Uploaded, compressed, and stored own profile photo locally (${currentEmployee.employeeNumber})`
                ),
              }
            : prev
        );

        return {
          ok: true,
          messageAr: 'تم رفع الصورة الشخصية وضغطها وحفظها في ملفك بنجاح.',
          messageEn: 'Profile photo uploaded, compressed, and stored in your profile successfully.',
          data: { photoUrl: dataUrl, storageMode: 'local_snapshot' },
        };
      } catch (err) {
        const mapped = mapFirebaseStorageError(err);
        return { ok: false, messageAr: mapped.ar, messageEn: mapped.en };
      }
    },
    [db, currentUser, currentEmployee, firebaseUser, firebaseSyncStats.isAdmin, appendAudit, hasPermission]
  );

  const removeOwnProfilePhoto = useCallback(async (): Promise<ActionResult> => {
    if (!db || !currentUser || !currentEmployee) {
      return { ok: false, messageAr: 'لا يوجد ملف شخصي مرتبط بالحساب الحالي.', messageEn: 'No employee profile linked to this account.' };
    }
    if (!hasPermission('profile', 'edit')) {
      return { ok: false, messageAr: 'ليست لديك صلاحية تعديل الملف الشخصي.', messageEn: 'You do not have permission to edit your profile.' };
    }

    const employeeId = currentEmployee.id;
    if (currentEmployee.photoStoragePath && firebaseUser) {
      await deleteEmployeeProfilePhoto(currentEmployee.photoStoragePath).catch(() => {});
    }

    const updatedEmployee: Employee = {
      ...currentEmployee,
      photoUrl: undefined,
      photoStoragePath: undefined,
    };

    setDb((prev) =>
      prev
        ? {
            ...prev,
            updatedAt: new Date().toISOString(),
            employees: prev.employees.map((e) => (e.id === employeeId ? updatedEmployee : e)),
            auditLogs: appendAudit(
              prev,
              currentUser,
              'REMOVE_OWN_PROFILE_PHOTO',
              'employees',
              employeeId,
              `حذف الصورة الشخصية من الملف الشخصي (${currentEmployee.employeeNumber})`,
              `Removed own profile photo (${currentEmployee.employeeNumber})`
            ),
          }
        : prev
    );

    if (firebaseUser && firebaseSyncStats.isAdmin) {
      await syncEmployeeToFirestore(
        { ...updatedEmployee, photoUrl: '', photoStoragePath: '' },
        firebaseUser.uid,
        true
      ).catch(() => {});
    }

    return {
      ok: true,
      messageAr: 'تم حذف الصورة الشخصية وتحديث ملفك بنجاح.',
      messageEn: 'Profile photo removed and profile updated.',
    };
  }, [db, currentUser, currentEmployee, firebaseUser, firebaseSyncStats.isAdmin, appendAudit, hasPermission]);

  const updateEmployeeStatus = useCallback(
    (employeeId: string, status: EmployeeStatus) => {
      const target = db?.employees.find((e) => e.id === employeeId);
      const isSuspensionChange = status === 'suspended' || target?.status === 'suspended';
      const allowed = isSuspensionChange
        ? hrCapabilities.canSuspendAccount
        : hrCapabilities.canEditEmployee;
      if (!allowed) {
        recordSecurityAudit({
          action: 'ACCESS_DENIED_EMP_STATUS',
          entity: 'employees',
          entityId: employeeId,
          outcome: 'denied',
          detailsAr: `محاولة تغيير حالة الموظف (${employeeId}) إلى ${status} دون صلاحية`,
          detailsEn: `Unauthorized employee status change to ${status} for ${employeeId}`,
        });
        return;
      }
      setDb((prev) =>
        prev
          ? {
              ...prev,
              employees: prev.employees.map((e) => (e.id === employeeId ? { ...e, status } : e)),
              auditLogs: appendAudit(
                prev,
                currentUser,
                'UPDATE_EMP_STATUS',
                'employees',
                employeeId,
                `تغيير حالة الموظف إلى ${status}`,
                `Changed employee status to ${status}`,
                { outcome: 'allowed', changesSummary: `status:${target?.status || 'unknown'}->${status}` }
              ),
            }
          : prev
      );
      if (target && firebaseUser && firebaseSyncStats.isAdmin) {
        void trackCloudWrite(
          {
            dedupeKey: `employees:${target.id}`,
            opType: 'employee',
            collection: 'employees',
            entityId: target.id,
          },
          () => syncEmployeeToFirestore({ ...target, status }, firebaseUser.uid, true)
        );
      }
    },
    [
      db,
      currentUser,
      firebaseUser,
      firebaseSyncStats.isAdmin,
      appendAudit,
      hrCapabilities,
      recordSecurityAudit,
      trackCloudWrite,
    ]
  );

  const addBranch = useCallback(
    (branch: Omit<Branch, 'id'>): ActionResult => {
      if (!db) return { ok: false, messageAr: 'النظام غير جاهز.', messageEn: 'System not ready.' };
      if (!hasPermission('departments', 'create')) {
        return { ok: false, messageAr: 'لا تملك صلاحية إضافة المعسكرات والقطاعات.', messageEn: 'Permission denied.' };
      }
      const code = branch.code.trim().toUpperCase();
      const nameAr = branch.nameAr.trim();
      const nameEn = (branch.nameEn || branch.nameAr).trim();
      if (!code || !nameAr) {
        return {
          ok: false,
          messageAr: 'يرجى إدخال رمز القطاع والاسم العربي.',
          messageEn: 'Please provide both sector code and Arabic name.',
        };
      }
      if (db.branches.some((b) => !b.isDeleted && b.code.trim().toUpperCase() === code)) {
        return {
          ok: false,
          messageAr: `رمز القطاع (${code}) مستخدم بالفعل.`,
          messageEn: `Sector code (${code}) is already in use.`,
        };
      }
      const created: Branch = {
        id: `br_${Date.now()}`,
        code,
        nameAr,
        nameEn,
        cityAr: (branch.cityAr || 'الرياض').trim(),
        cityEn: (branch.cityEn || branch.cityAr || 'Riyadh').trim(),
      };
      setDb((prev) =>
        prev
          ? {
              ...prev,
              branches: [...prev.branches, created],
              auditLogs: appendAudit(
                prev,
                currentUser,
                'ADD_BRANCH',
                'branches',
                created.id,
                `إضافة قطاع / معسكر ${created.nameAr} (${created.code})`,
                `Added branch/sector ${created.nameEn} (${created.code})`
              ),
            }
          : prev
      );
      void trackCloudWrite(
        { dedupeKey: `branches:${created.id}`, opType: 'branch', collection: 'branches', entityId: created.id },
        () => syncBranchToFirestore(created)
      );
      const pendingNoteAr = !isOnline || !firebaseUser ? ' — محفوظ محلياً بانتظار المزامنة السحابية' : '';
      const pendingNoteEn = !isOnline || !firebaseUser ? ' — saved locally pending cloud sync' : '';
      return {
        ok: true,
        messageAr: `تمت إضافة القطاع "${created.nameAr}" بنجاح.${pendingNoteAr}`,
        messageEn: `Sector "${created.nameEn}" added.${pendingNoteEn}`,
        data: created,
      };
    },
    [db, currentUser, firebaseUser, isOnline, hasPermission, appendAudit, trackCloudWrite]
  );

  const updateBranch = useCallback(
    (id: string, updated: Omit<Branch, 'id'>): ActionResult => {
      if (!db) return { ok: false, messageAr: 'النظام غير جاهز.', messageEn: 'System not ready.' };
      if (!hasPermission('departments', 'edit')) {
        return { ok: false, messageAr: 'لا تملك صلاحية تعديل القطاعات.', messageEn: 'Permission denied.' };
      }
      const existing = db.branches.find((b) => b.id === id);
      if (!existing) {
        return { ok: false, messageAr: 'القطاع غير موجود.', messageEn: 'Branch not found.' };
      }
      const code = updated.code.trim().toUpperCase();
      const nameAr = updated.nameAr.trim();
      const nameEn = (updated.nameEn || updated.nameAr).trim();
      if (!code || !nameAr) {
        return {
          ok: false,
          messageAr: 'يرجى إدخال رمز القطاع والاسم العربي.',
          messageEn: 'Please provide both sector code and Arabic name.',
        };
      }
      if (db.branches.some((b) => b.id !== id && !b.isDeleted && b.code.trim().toUpperCase() === code)) {
        return {
          ok: false,
          messageAr: `رمز القطاع (${code}) مستخدم بالفعل لقطاع آخر.`,
          messageEn: `Sector code (${code}) is already in use.`,
        };
      }
      const nextBranch: Branch = {
        ...existing,
        id,
        code,
        nameAr,
        nameEn,
        cityAr: (updated.cityAr || existing.cityAr || 'الرياض').trim(),
        cityEn: (updated.cityEn || updated.cityAr || existing.cityEn || 'Riyadh').trim(),
      };
      setDb((prev) =>
        prev
          ? {
              ...prev,
              branches: prev.branches.map((b) => (b.id === id ? nextBranch : b)),
              auditLogs: appendAudit(
                prev,
                currentUser,
                'UPDATE_BRANCH',
                'branches',
                id,
                `تعديل بيانات القطاع ${nextBranch.nameAr} (${nextBranch.code})`,
                `Updated branch/sector ${nextBranch.nameEn} (${nextBranch.code})`
              ),
            }
          : prev
      );
      void trackCloudWrite(
        { dedupeKey: `branches:${nextBranch.id}`, opType: 'branch', collection: 'branches', entityId: nextBranch.id },
        () => syncBranchToFirestore(nextBranch)
      );
      const pendingNoteAr = !isOnline || !firebaseUser ? ' — محفوظ محلياً بانتظار المزامنة السحابية' : '';
      const pendingNoteEn = !isOnline || !firebaseUser ? ' — saved locally pending cloud sync' : '';
      return {
        ok: true,
        messageAr: `تم تحديث القطاع "${nextBranch.nameAr}" بنجاح.${pendingNoteAr}`,
        messageEn: `Updated sector "${nextBranch.nameEn}".${pendingNoteEn}`,
        data: nextBranch,
      };
    },
    [db, currentUser, firebaseUser, isOnline, hasPermission, appendAudit, trackCloudWrite]
  );

  const deleteBranch = useCallback(
    (id: string, reassignToBranchId?: string): ActionResult => {
      if (!db) return { ok: false, messageAr: 'النظام غير جاهز.', messageEn: 'System not ready.' };
      if (!hasPermission('departments', 'delete')) {
        return { ok: false, messageAr: 'لا تملك صلاحية أرشفة/حذف القطاعات.', messageEn: 'Permission denied.' };
      }
      const target = db.branches.find((b) => b.id === id && !b.isDeleted);
      if (!target) {
        return { ok: false, messageAr: 'القطاع غير موجود أو مؤرشف مسبقاً.', messageEn: 'Branch not found.' };
      }
      if (db.branches.filter((b) => !b.isDeleted).length <= 1) {
        return {
          ok: false,
          messageAr: 'لا يمكن أرشفة آخر قطاع رئيسي نشط في المنظومة.',
          messageEn: 'Cannot archive the last remaining active branch.',
        };
      }
      const linkedDepts = db.departments.filter((d) => !d.isDeleted && d.branchId === id);
      const linkedSites = db.workLocations.filter((l) => !l.isDeleted && l.branchId === id);
      const linkedEmps = db.employees.filter((e) => !e.isDeleted && e.branchId === id);
      const hasLinked = linkedDepts.length > 0 || linkedSites.length > 0 || linkedEmps.length > 0;
      const replacementBranch = hasLinked
        ? db.branches.find((b) => !b.isDeleted && b.id === reassignToBranchId && b.id !== id)
        : undefined;
      if (hasLinked && !replacementBranch) {
        return {
          ok: false,
          messageAr: 'يرجى تحديد القطاع البديل لنقل الإدارات والمواقع والأفراد المرتبطة قبل الأرشفة.',
          messageEn: 'Select a target branch to reassign linked departments, sites, and staff first.',
        };
      }

      const nowIso = new Date().toISOString();
      const actorDisplayName = currentEmployee?.fullNameAr || currentUser?.username || 'System Admin';
      const actorUid = firebaseUser?.uid || currentUser?.firebaseUid || currentUser?.id || 'system';
      const updatedDepts: Department[] = [];
      const updatedSites: WorkLocation[] = [];
      const updatedEmps: Employee[] = [];

      setDb((prev) =>
        prev
          ? {
              ...prev,
              branches: prev.branches.map((b) =>
                b.id === id
                  ? {
                      ...b,
                      isDeleted: true,
                      deletedAt: nowIso,
                      deletedByUid: actorUid,
                      deletedByName: actorDisplayName,
                    }
                  : b
              ),
              departments: replacementBranch
                ? prev.departments.map((d) => {
                    if (d.branchId !== id) return d;
                    const next = { ...d, branchId: replacementBranch.id };
                    updatedDepts.push(next);
                    return next;
                  })
                : prev.departments,
              workLocations: replacementBranch
                ? prev.workLocations.map((l) => {
                    if (l.branchId !== id) return l;
                    const next = { ...l, branchId: replacementBranch.id };
                    updatedSites.push(next);
                    return next;
                  })
                : prev.workLocations,
              employees: replacementBranch
                ? prev.employees.map((e) => {
                    if (e.branchId !== id) return e;
                    const next = { ...e, branchId: replacementBranch.id };
                    updatedEmps.push(next);
                    return next;
                  })
                : prev.employees,
              auditLogs: appendAudit(
                prev,
                currentUser,
                'SOFT_DELETE_BRANCH',
                'branches',
                id,
                replacementBranch
                  ? `أرشفة القطاع ${target.nameAr} ونقل تبعياته إلى ${replacementBranch.nameAr}`
                  : `أرشفة القطاع ${target.nameAr} (حذف منطقي قابل للاستعادة)`,
                replacementBranch
                  ? `Soft-deleted branch ${target.nameEn} and reassigned to ${replacementBranch.nameEn}`
                  : `Soft-deleted branch ${target.nameEn}`,
                { outcome: 'allowed', changesSummary: `isDeleted=true; deletedBy=${actorDisplayName}` }
              ),
            }
          : prev
      );

      void trackCloudWrite(
        {
          dedupeKey: `soft_delete_branch:${id}`,
          opType: 'branch',
          collection: 'branches',
          entityId: id,
          payload: { action: 'soft_delete', deletedAt: nowIso, actorUid, actorDisplayName },
        },
        () => softDeleteBranchInFirestore(id, actorUid, actorDisplayName, nowIso)
      );
      for (const d of updatedDepts) {
        void trackCloudWrite(
          { dedupeKey: `departments:${d.id}`, opType: 'department', collection: 'departments', entityId: d.id },
          () => syncDepartmentToFirestore(d)
        );
      }
      for (const s of updatedSites) {
        void trackCloudWrite(
          { dedupeKey: `work_locations:${s.id}`, opType: 'location', collection: 'work_locations', entityId: s.id },
          () => syncWorkLocationToFirestore(s, actorUid, true)
        );
      }
      for (const e of updatedEmps) {
        void trackCloudWrite(
          { dedupeKey: `employees:${e.id}`, opType: 'employee', collection: 'employees', entityId: e.id },
          () => syncEmployeeToFirestore(e, actorUid, true)
        );
      }

      const pendingNoteAr = !isOnline || !firebaseUser ? ' — محفوظ محلياً بانتظار المزامنة السحابية' : '';
      return {
        ok: true,
        messageAr: `تمت أرشفة القطاع "${target.nameAr}" (حذف منطقي قابل للاستعادة) بنجاح.${pendingNoteAr}`,
        messageEn: `Branch "${target.nameEn}" archived (soft-deleted & restorable).`,
      };
    },
    [db, currentUser, currentEmployee, firebaseUser, isOnline, hasPermission, appendAudit, trackCloudWrite]
  );

  const addDepartment = useCallback(
    (dept: Omit<Department, 'id'>): ActionResult => {
      if (!db) {
        return { ok: false, messageAr: 'النظام غير جاهز.', messageEn: 'System not ready.' };
      }
      if (!hasPermission('departments', 'create')) {
        return { ok: false, messageAr: 'لا تملك صلاحية إضافة الإدارات والأقسام.', messageEn: 'Permission denied.' };
      }
      const code = dept.code.trim().toUpperCase();
      const nameAr = dept.nameAr.trim();
      const nameEn = (dept.nameEn || dept.nameAr).trim();
      if (!code || !nameAr) {
        return {
          ok: false,
          messageAr: 'يرجى إدخال رمز الإدارة/القسم والاسم العربي.',
          messageEn: 'Please provide both department code and Arabic name.',
        };
      }
      const parentDept = dept.parentDepartmentId
        ? db.departments.find((d) => !d.isDeleted && d.id === dept.parentDepartmentId)
        : undefined;
      if (dept.parentDepartmentId && !parentDept) {
        return {
          ok: false,
          messageAr: 'الإدارة الأعلى المحددة غير موجودة.',
          messageEn: 'Parent department does not exist.',
        };
      }
      const resolvedBranchId = parentDept ? parentDept.branchId : dept.branchId;
      if (!db.branches.some((b) => !b.isDeleted && b.id === resolvedBranchId)) {
        return {
          ok: false,
          messageAr: 'القطاع / المعسكر المحدد غير موجود.',
          messageEn: 'Selected branch does not exist.',
        };
      }
      const duplicate = db.departments.some(
        (d) => !d.isDeleted && d.code.trim().toUpperCase() === code
      );
      if (duplicate) {
        return {
          ok: false,
          messageAr: `الرمز (${code}) مستخدم بالفعل لإدارة أو قسم آخر.`,
          messageEn: `Code (${code}) is already in use.`,
        };
      }

      const created: Department = {
        id: `dept_${Date.now()}`,
        branchId: resolvedBranchId,
        parentDepartmentId: parentDept ? parentDept.id : undefined,
        level: dept.level || (parentDept ? 'section' : 'directorate'),
        defaultSiteId: dept.defaultSiteId || undefined,
        code,
        nameAr,
        nameEn,
        managerEmployeeId: dept.managerEmployeeId || undefined,
      };
      setDb((prev) =>
        prev
          ? {
              ...prev,
              departments: [...prev.departments, created],
              auditLogs: appendAudit(
                prev,
                currentUser,
                'ADD_DEPARTMENT',
                'departments',
                created.id,
                `إضافة ${created.level === 'section' ? 'قسم' : 'إدارة'} ${created.nameAr} (${created.code})`,
                `Added ${created.level === 'section' ? 'section' : 'directorate'} ${created.nameEn} (${created.code})`
              ),
            }
          : prev
      );
      void trackCloudWrite(
        { dedupeKey: `departments:${created.id}`, opType: 'department', collection: 'departments', entityId: created.id },
        () => syncDepartmentToFirestore(created)
      );
      const pendingNoteAr = !isOnline || !firebaseUser ? ' — محفوظ محلياً بانتظار المزامنة السحابية' : '';
      return {
        ok: true,
        messageAr: `تمت إضافة "${created.nameAr}" بنجاح.${pendingNoteAr}`,
        messageEn: `"${created.nameEn}" created.`,
        data: created,
      };
    },
    [db, currentUser, firebaseUser, isOnline, hasPermission, appendAudit, trackCloudWrite]
  );

  const updateDepartment = useCallback(
    (id: string, updated: Omit<Department, 'id'>): ActionResult => {
      if (!db) {
        return { ok: false, messageAr: 'النظام غير جاهز.', messageEn: 'System not ready.' };
      }
      if (!hasPermission('departments', 'edit')) {
        return { ok: false, messageAr: 'لا تملك صلاحية تعديل الإدارات والأقسام.', messageEn: 'Permission denied.' };
      }
      const existing = db.departments.find((d) => d.id === id);
      if (!existing) {
        return {
          ok: false,
          messageAr: 'الإدارة / القسم المطلوب غير موجود.',
          messageEn: 'Department not found.',
        };
      }
      const code = updated.code.trim().toUpperCase();
      const nameAr = updated.nameAr.trim();
      const nameEn = (updated.nameEn || updated.nameAr).trim();
      if (!code || !nameAr) {
        return {
          ok: false,
          messageAr: 'يرجى إدخال الرمز والاسم العربي.',
          messageEn: 'Please provide both code and Arabic name.',
        };
      }

      // Guard circular hierarchy
      const nextParentId = updated.parentDepartmentId || undefined;
      if (nextParentId) {
        if (nextParentId === id) {
          return {
            ok: false,
            messageAr: 'لا يمكن ربط القسم بنفسه كمسار أعلى.',
            messageEn: 'Cannot set a department as its own parent.',
          };
        }
        const visited = new Set<string>([id]);
        let cursor: string | undefined = nextParentId;
        while (cursor) {
          if (visited.has(cursor)) {
            return {
              ok: false,
              messageAr: 'تم رصد تداخل دائري في المسار الهرمي؛ يرجى اختيار إدارة أعلى صالحة.',
              messageEn: 'Circular hierarchy path detected.',
            };
          }
          visited.add(cursor);
          cursor = db.departments.find((d) => d.id === cursor)?.parentDepartmentId;
        }
      }

      const parentDept = nextParentId
        ? db.departments.find((d) => !d.isDeleted && d.id === nextParentId)
        : undefined;
      const resolvedBranchId = parentDept ? parentDept.branchId : updated.branchId;
      if (!db.branches.some((b) => !b.isDeleted && b.id === resolvedBranchId)) {
        return {
          ok: false,
          messageAr: 'القطاع المحدد غير موجود.',
          messageEn: 'Selected branch does not exist.',
        };
      }
      const duplicate = db.departments.some(
        (d) => d.id !== id && !d.isDeleted && d.code.trim().toUpperCase() === code
      );
      if (duplicate) {
        return {
          ok: false,
          messageAr: `الرمز (${code}) مستخدم بالفعل لإدارة أو قسم آخر.`,
          messageEn: `Code (${code}) is already in use.`,
        };
      }

      const descendantIds = new Set<string>();
      const queue = [id];
      while (queue.length > 0) {
        const curr = queue.shift()!;
        for (const d of db.departments) {
          if (d.parentDepartmentId === curr && !descendantIds.has(d.id) && d.id !== id) {
            descendantIds.add(d.id);
            queue.push(d.id);
          }
        }
      }

      const nextDept: Department = {
        ...existing,
        id,
        branchId: resolvedBranchId,
        parentDepartmentId: parentDept ? parentDept.id : undefined,
        level: updated.level || (parentDept ? 'section' : 'directorate'),
        defaultSiteId: updated.defaultSiteId || undefined,
        code,
        nameAr,
        nameEn,
        managerEmployeeId: updated.managerEmployeeId || undefined,
      };

      const changedChildren: Department[] = [];
      const changedEmployees: Employee[] = [];

      setDb((prev) =>
        prev
          ? {
              ...prev,
              departments: prev.departments.map((d) => {
                if (d.id === id) return nextDept;
                if (descendantIds.has(d.id) && d.branchId !== resolvedBranchId) {
                  const updatedChild = { ...d, branchId: resolvedBranchId };
                  changedChildren.push(updatedChild);
                  return updatedChild;
                }
                return d;
              }),
              employees: prev.employees.map((e) => {
                if (e.departmentId === id || descendantIds.has(e.departmentId)) {
                  if (e.branchId !== resolvedBranchId) {
                    const nextEmp = { ...e, branchId: resolvedBranchId };
                    changedEmployees.push(nextEmp);
                    return nextEmp;
                  }
                }
                return e;
              }),
              auditLogs: appendAudit(
                prev,
                currentUser,
                'UPDATE_DEPARTMENT',
                'departments',
                id,
                `تعديل المسار الهرمي لـ ${nextDept.nameAr} (${nextDept.code})`,
                `Updated hierarchy node ${nextDept.nameEn} (${nextDept.code})`
              ),
            }
          : prev
      );

      void trackCloudWrite(
        { dedupeKey: `departments:${nextDept.id}`, opType: 'department', collection: 'departments', entityId: nextDept.id },
        () => syncDepartmentToFirestore(nextDept)
      );
      for (const child of changedChildren) {
        void trackCloudWrite(
          { dedupeKey: `departments:${child.id}`, opType: 'department', collection: 'departments', entityId: child.id },
          () => syncDepartmentToFirestore(child)
        );
      }
      for (const emp of changedEmployees) {
        void trackCloudWrite(
          { dedupeKey: `employees:${emp.id}`, opType: 'employee', collection: 'employees', entityId: emp.id },
          () => syncEmployeeToFirestore(emp, firebaseUser?.uid || '', true)
        );
      }

      const pendingNoteAr = !isOnline || !firebaseUser ? ' — محفوظ محلياً بانتظار المزامنة السحابية' : '';
      return {
        ok: true,
        messageAr: `تم تحديث "${nextDept.nameAr}" بنجاح.${pendingNoteAr}`,
        messageEn: `Updated "${nextDept.nameEn}".`,
        data: nextDept,
      };
    },
    [db, currentUser, firebaseUser, isOnline, hasPermission, appendAudit, trackCloudWrite]
  );

  const deleteDepartment = useCallback(
    (id: string, reassignToDepartmentId?: string): ActionResult => {
      if (!db) {
        return { ok: false, messageAr: 'النظام غير جاهز.', messageEn: 'System not ready.' };
      }
      if (!hasPermission('departments', 'delete')) {
        return { ok: false, messageAr: 'لا تملك صلاحية أرشفة/حذف الإدارات والأقسام.', messageEn: 'Permission denied.' };
      }
      const target = db.departments.find((d) => d.id === id && !d.isDeleted);
      if (!target) {
        return {
          ok: false,
          messageAr: 'القسم المطلوب غير موجود أو مؤرشف مسبقاً.',
          messageEn: 'Department not found.',
        };
      }
      if (db.departments.filter((d) => !d.isDeleted).length <= 1) {
        return {
          ok: false,
          messageAr: 'لا يمكن أرشفة آخر قسم نشط في المنظومة.',
          messageEn: 'Cannot archive the last remaining active department.',
        };
      }

      const assignedCount = db.employees.filter((e) => !e.isDeleted && e.departmentId === id).length;
      const childDeptsCount = db.departments.filter(
        (d) => !d.isDeleted && d.parentDepartmentId === id
      ).length;
      const unitsCount = (db.administrativeUnits || []).filter(
        (u) => !u.isDeleted && u.departmentId === id
      ).length;
      const needsReassign = assignedCount > 0 || childDeptsCount > 0 || unitsCount > 0;
      let replacementDept: Department | undefined;
      if (needsReassign) {
        replacementDept = db.departments.find(
          (d) => !d.isDeleted && d.id === reassignToDepartmentId && d.id !== id
        );
        if (!replacementDept) {
          return {
            ok: false,
            messageAr: `يوجد ${assignedCount} فرداً أو مسارات فرعية مرتبطة بهذا القسم. يرجى تحديد الإدارة البديلة لنقل التبعيات قبل الأرشفة.`,
            messageEn: `${assignedCount} employee(s) or sub-paths are linked here. Select a target department to reassign them first.`,
          };
        }
      }

      const nowIso = new Date().toISOString();
      const actorDisplayName = currentEmployee?.fullNameAr || currentUser?.username || 'System Admin';
      const actorUid = firebaseUser?.uid || currentUser?.firebaseUid || currentUser?.id || 'system';
      const modifiedEmployees: Employee[] = [];
      const modifiedChildDepts: Department[] = [];
      const modifiedUnits: AdministrativeUnit[] = [];

      setDb((prev) =>
        prev
          ? {
              ...prev,
              departments: prev.departments.map((d) => {
                if (d.id === id) {
                  return {
                    ...d,
                    isDeleted: true,
                    deletedAt: nowIso,
                    deletedByUid: actorUid,
                    deletedByName: actorDisplayName,
                  };
                }
                if (d.parentDepartmentId === id) {
                  const nextChild: Department = {
                    ...d,
                    parentDepartmentId:
                      replacementDept && replacementDept.id !== d.id
                        ? replacementDept.id
                        : undefined,
                    branchId: replacementDept ? replacementDept.branchId : d.branchId,
                  };
                  modifiedChildDepts.push(nextChild);
                  return nextChild;
                }
                return d;
              }),
              administrativeUnits: (prev.administrativeUnits || []).map((u) => {
                if (u.departmentId === id && replacementDept) {
                  const nextUnit = { ...u, departmentId: replacementDept.id };
                  modifiedUnits.push(nextUnit);
                  return nextUnit;
                }
                return u;
              }),
              workLocations: prev.workLocations.map((l) =>
                l.departmentId === id
                  ? { ...l, departmentId: replacementDept?.id }
                  : l
              ),
              employees: replacementDept
                ? prev.employees.map((e) => {
                    if (e.departmentId !== id) return e;
                    const nextEmp = {
                      ...e,
                      departmentId: replacementDept!.id,
                      branchId: replacementDept!.branchId,
                    };
                    modifiedEmployees.push(nextEmp);
                    return nextEmp;
                  })
                : prev.employees,
              rollCallRecords: replacementDept
                ? (prev.rollCallRecords || []).map((rec) => {
                    const sess = (prev.rollCallSessions || []).find((s) => s.id === rec.sessionId);
                    if (
                      rec.departmentId === id &&
                      sess &&
                      (sess.workflowStatus === 'DRAFT' || sess.workflowStatus === 'REJECTED')
                    ) {
                      return { ...rec, departmentId: replacementDept!.id };
                    }
                    return rec;
                  })
                : prev.rollCallRecords,
              auditLogs: appendAudit(
                prev,
                currentUser,
                'SOFT_DELETE_DEPARTMENT',
                'departments',
                id,
                replacementDept
                  ? `أرشفة ${target.nameAr} (${target.code}) ونقل التبعيات إلى ${replacementDept.nameAr}`
                  : `أرشفة ${target.nameAr} (${target.code}) — حذف منطقي قابل للاستعادة`,
                replacementDept
                  ? `Soft-deleted ${target.nameEn} (${target.code}) and reassigned to ${replacementDept.nameEn}`
                  : `Soft-deleted ${target.nameEn} (${target.code})`,
                { outcome: 'allowed', changesSummary: `isDeleted=true; deletedBy=${actorDisplayName}` }
              ),
            }
          : prev
      );

      void trackCloudWrite(
        {
          dedupeKey: `soft_delete_department:${id}`,
          opType: 'department',
          collection: 'departments',
          entityId: id,
          payload: { action: 'soft_delete', deletedAt: nowIso, actorUid, actorDisplayName },
        },
        () => softDeleteDepartmentInFirestore(id, actorUid, actorDisplayName, nowIso)
      );
      for (const d of modifiedChildDepts) {
        void trackCloudWrite(
          { dedupeKey: `departments:${d.id}`, opType: 'department', collection: 'departments', entityId: d.id },
          () => syncDepartmentToFirestore(d)
        );
      }
      for (const u of modifiedUnits) {
        void trackCloudWrite(
          { dedupeKey: `administrative_units:${u.id}`, opType: 'unit', collection: 'administrative_units', entityId: u.id },
          () => syncAdminUnitToFirestore(u)
        );
      }
      for (const e of modifiedEmployees) {
        void trackCloudWrite(
          { dedupeKey: `employees:${e.id}`, opType: 'employee', collection: 'employees', entityId: e.id },
          () => syncEmployeeToFirestore(e, actorUid, true)
        );
      }

      const pendingNoteAr = !isOnline || !firebaseUser ? ' — محفوظ محلياً بانتظار المزامنة السحابية' : '';
      return {
        ok: true,
        messageAr: replacementDept
          ? `تمت أرشفة "${target.nameAr}" ونقل التبعيات والأفراد إلى "${replacementDept.nameAr}".${pendingNoteAr}`
          : `تمت أرشفة "${target.nameAr}" (حذف منطقي قابل للاستعادة) بنجاح.${pendingNoteAr}`,
        messageEn: replacementDept
          ? `Archived "${target.nameEn}" and reassigned linked items to "${replacementDept.nameEn}".`
          : `"${target.nameEn}" archived (soft-deleted & restorable).`,
      };
    },
    [db, currentUser, currentEmployee, firebaseUser, isOnline, hasPermission, appendAudit, trackCloudWrite]
  );

  const addWorkLocation = useCallback(
    (loc: Omit<WorkLocation, 'id'>): ActionResult => {
      if (!db) return { ok: false, messageAr: 'غير جاهز.', messageEn: 'Not ready.' };
      if (!hasPermission('locations', 'create')) {
        return { ok: false, messageAr: 'لا تملك صلاحية إضافة المواقع الإدارية.', messageEn: 'Permission denied.' };
      }
      const nameAr = loc.nameAr.trim();
      const nameEn = (loc.nameEn || loc.nameAr).trim();
      if (!nameAr) {
        return { ok: false, messageAr: 'يرجى إدخال اسم الموقع.', messageEn: 'Please provide site name.' };
      }
      const created: WorkLocation = {
        ...loc,
        id: `loc_${Date.now()}`,
        branchId: loc.branchId || db.branches.find((b) => !b.isDeleted)?.id || 'br_hq',
        departmentId: loc.departmentId || undefined,
        code: loc.code ? loc.code.trim().toUpperCase() : undefined,
        nameAr,
        nameEn,
        radiusMeters: Math.max(10, Math.min(10000, Number(loc.radiusMeters) || 150)),
      };
      setDb((prev) =>
        prev
          ? {
              ...prev,
              workLocations: [...prev.workLocations, created],
              auditLogs: appendAudit(
                prev,
                currentUser,
                'ADD_WORK_LOCATION',
                'work_locations',
                created.id,
                `إضافة موقع إداري ${created.nameAr} (نطاق ${created.radiusMeters}م)`,
                `Added administrative site ${created.nameEn} (${created.radiusMeters}m radius)`
              ),
            }
          : prev
      );
      void trackCloudWrite(
        { dedupeKey: `work_locations:${created.id}`, opType: 'location', collection: 'work_locations', entityId: created.id },
        () => syncWorkLocationToFirestore(created, firebaseUser?.uid || '', false)
      );
      const pendingNoteAr = !isOnline || !firebaseUser ? ' — محفوظ محلياً بانتظار المزامنة السحابية' : '';
      return {
        ok: true,
        messageAr: `تم حفظ الموقع الإداري "${created.nameAr}" بنجاح.${pendingNoteAr}`,
        messageEn: `Administrative site "${created.nameEn}" saved.`,
        data: created,
      };
    },
    [db, currentUser, firebaseUser, isOnline, hasPermission, appendAudit, trackCloudWrite]
  );

  const updateWorkLocation = useCallback(
    (id: string, updated: Omit<WorkLocation, 'id'>): ActionResult => {
      if (!db) return { ok: false, messageAr: 'غير جاهز.', messageEn: 'Not ready.' };
      if (!hasPermission('locations', 'edit')) {
        return { ok: false, messageAr: 'لا تملك صلاحية تعديل المواقع الإدارية.', messageEn: 'Permission denied.' };
      }
      const existing = db.workLocations.find((l) => l.id === id);
      if (!existing) {
        return { ok: false, messageAr: 'الموقع غير موجود.', messageEn: 'Work location not found.' };
      }
      const nameAr = updated.nameAr.trim();
      const nameEn = (updated.nameEn || updated.nameAr).trim();
      if (!nameAr) {
        return { ok: false, messageAr: 'يرجى إدخال اسم الموقع.', messageEn: 'Please provide site name.' };
      }
      const nextLoc: WorkLocation = {
        ...existing,
        ...updated,
        id,
        branchId: updated.branchId || existing.branchId || db.branches.find((b) => !b.isDeleted)?.id || 'br_hq',
        departmentId: updated.departmentId || undefined,
        code: updated.code ? updated.code.trim().toUpperCase() : undefined,
        nameAr,
        nameEn,
        radiusMeters: Math.max(10, Math.min(10000, Number(updated.radiusMeters) || 150)),
      };
      setDb((prev) =>
        prev
          ? {
              ...prev,
              workLocations: prev.workLocations.map((l) => (l.id === id ? nextLoc : l)),
              auditLogs: appendAudit(
                prev,
                currentUser,
                'UPDATE_WORK_LOCATION',
                'work_locations',
                id,
                `تعديل الموقع الإداري ${nextLoc.nameAr}`,
                `Updated administrative site ${nextLoc.nameEn}`
              ),
            }
          : prev
      );
      void trackCloudWrite(
        { dedupeKey: `work_locations:${nextLoc.id}`, opType: 'location', collection: 'work_locations', entityId: nextLoc.id },
        () => syncWorkLocationToFirestore(nextLoc, firebaseUser?.uid || '', true)
      );
      const pendingNoteAr = !isOnline || !firebaseUser ? ' — محفوظ محلياً بانتظار المزامنة السحابية' : '';
      return {
        ok: true,
        messageAr: `تم تحديث الموقع "${nextLoc.nameAr}" بنجاح.${pendingNoteAr}`,
        messageEn: `Updated site "${nextLoc.nameEn}".`,
        data: nextLoc,
      };
    },
    [db, currentUser, firebaseUser, isOnline, hasPermission, appendAudit, trackCloudWrite]
  );

  const deleteWorkLocation = useCallback(
    (id: string, reassignToLocationId?: string): ActionResult => {
      if (!db) return { ok: false, messageAr: 'غير جاهز.', messageEn: 'Not ready.' };
      if (!hasPermission('locations', 'delete')) {
        return { ok: false, messageAr: 'لا تملك صلاحية أرشفة/حذف المواقع الإدارية.', messageEn: 'Permission denied.' };
      }
      const target = db.workLocations.find((l) => l.id === id && !l.isDeleted);
      if (!target) {
        return { ok: false, messageAr: 'الموقع غير موجود أو مؤرشف مسبقاً.', messageEn: 'Location not found.' };
      }
      if (db.workLocations.filter((l) => !l.isDeleted).length <= 1) {
        return {
          ok: false,
          messageAr: 'لا يمكن أرشفة آخر موقع إداري نشط في المنظومة.',
          messageEn: 'Cannot archive the last remaining active administrative site.',
        };
      }
      const linkedEmpsCount = db.employees.filter((e) => !e.isDeleted && e.workLocationId === id).length;
      const linkedUnitsCount = (db.administrativeUnits || []).filter(
        (u) => !u.isDeleted && u.siteId === id
      ).length;
      const needsReassign = linkedEmpsCount > 0 || linkedUnitsCount > 0;
      const replacementSite = needsReassign
        ? db.workLocations.find((l) => !l.isDeleted && l.id === reassignToLocationId && l.id !== id)
        : undefined;
      if (needsReassign && !replacementSite) {
        return {
          ok: false,
          messageAr: `يوجد ${linkedEmpsCount} فرداً أو وحدة إدارية مرتبطة بهذا الموقع. اختر الموقع البديل لنقلهم قبل الأرشفة.`,
          messageEn: `${linkedEmpsCount} personnel or units are linked to this site. Select a replacement site first.`,
        };
      }

      const nowIso = new Date().toISOString();
      const actorDisplayName = currentEmployee?.fullNameAr || currentUser?.username || 'System Admin';
      const actorUid = firebaseUser?.uid || currentUser?.firebaseUid || currentUser?.id || 'system';
      const modifiedEmps: Employee[] = [];
      const modifiedUnits: AdministrativeUnit[] = [];
      const modifiedDepts: Department[] = [];

      setDb((prev) =>
        prev
          ? {
              ...prev,
              workLocations: prev.workLocations.map((l) =>
                l.id === id
                  ? {
                      ...l,
                      isActive: false,
                      isDeleted: true,
                      deletedAt: nowIso,
                      deletedByUid: actorUid,
                      deletedByName: actorDisplayName,
                    }
                  : l
              ),
              departments: prev.departments.map((d) => {
                if (d.defaultSiteId === id) {
                  const next = { ...d, defaultSiteId: replacementSite?.id };
                  modifiedDepts.push(next);
                  return next;
                }
                return d;
              }),
              administrativeUnits: (prev.administrativeUnits || []).map((u) => {
                if (u.siteId === id) {
                  const next = { ...u, siteId: replacementSite?.id };
                  modifiedUnits.push(next);
                  return next;
                }
                return u;
              }),
              employees: replacementSite
                ? prev.employees.map((e) => {
                    if (e.workLocationId !== id) return e;
                    const next = { ...e, workLocationId: replacementSite.id };
                    modifiedEmps.push(next);
                    return next;
                  })
                : prev.employees,
              rollCallRecords: replacementSite
                ? (prev.rollCallRecords || []).map((rec) => {
                    const sess = (prev.rollCallSessions || []).find((s) => s.id === rec.sessionId);
                    if (
                      rec.siteId === id &&
                      sess &&
                      (sess.workflowStatus === 'DRAFT' || sess.workflowStatus === 'REJECTED')
                    ) {
                      return { ...rec, siteId: replacementSite.id };
                    }
                    return rec;
                  })
                : prev.rollCallRecords,
              auditLogs: appendAudit(
                prev,
                currentUser,
                'SOFT_DELETE_WORK_LOCATION',
                'work_locations',
                id,
                replacementSite
                  ? `أرشفة الموقع ${target.nameAr} ونقل المرتبطين إلى ${replacementSite.nameAr}`
                  : `أرشفة الموقع ${target.nameAr} (حذف منطقي قابل للاستعادة)`,
                replacementSite
                  ? `Soft-deleted site ${target.nameEn} and reassigned linked items to ${replacementSite.nameEn}`
                  : `Soft-deleted site ${target.nameEn}`,
                { outcome: 'allowed', changesSummary: `isDeleted=true; deletedBy=${actorDisplayName}` }
              ),
            }
          : prev
      );

      void trackCloudWrite(
        {
          dedupeKey: `soft_delete_location:${id}`,
          opType: 'location',
          collection: 'work_locations',
          entityId: id,
          payload: { action: 'soft_delete', deletedAt: nowIso, actorUid, actorDisplayName },
        },
        () => softDeleteWorkLocationInFirestore(id, actorUid, actorDisplayName, nowIso)
      );
      for (const d of modifiedDepts) {
        void trackCloudWrite(
          { dedupeKey: `departments:${d.id}`, opType: 'department', collection: 'departments', entityId: d.id },
          () => syncDepartmentToFirestore(d)
        );
      }
      for (const u of modifiedUnits) {
        void trackCloudWrite(
          { dedupeKey: `administrative_units:${u.id}`, opType: 'unit', collection: 'administrative_units', entityId: u.id },
          () => syncAdminUnitToFirestore(u)
        );
      }
      for (const e of modifiedEmps) {
        void trackCloudWrite(
          { dedupeKey: `employees:${e.id}`, opType: 'employee', collection: 'employees', entityId: e.id },
          () => syncEmployeeToFirestore(e, actorUid, true)
        );
      }

      const pendingNoteAr = !isOnline || !firebaseUser ? ' — محفوظ محلياً بانتظار المزامنة السحابية' : '';
      return {
        ok: true,
        messageAr: replacementSite
          ? `تمت أرشفة الموقع "${target.nameAr}" ونقل المرتبطين إلى "${replacementSite.nameAr}".${pendingNoteAr}`
          : `تمت أرشفة الموقع "${target.nameAr}" (حذف منطقي قابل للاستعادة) بنجاح.${pendingNoteAr}`,
        messageEn: replacementSite
          ? `Archived site "${target.nameEn}" and reassigned to "${replacementSite.nameEn}".`
          : `Site "${target.nameEn}" archived (soft-deleted & restorable).`,
      };
    },
    [db, currentUser, currentEmployee, firebaseUser, isOnline, hasPermission, appendAudit, trackCloudWrite]
  );

  const addShift = useCallback(
    (shift: Omit<Shift, 'id'>): ActionResult => {
      const created: Shift = { ...shift, id: `sh_${Date.now()}` };
      setDb((prev) => (prev ? { ...prev, shifts: [...prev.shifts, created] } : prev));
      void trackCloudWrite(
        { dedupeKey: `shifts:${created.id}`, opType: 'shift', collection: 'shifts', entityId: created.id },
        () => syncShiftToFirestore(created)
      );
      const pendingNoteAr = !isOnline || !firebaseUser ? ' — محفوظ محلياً بانتظار المزامنة السحابية' : '';
      return { ok: true, messageAr: `تمت إضافة المناوبة.${pendingNoteAr}`, messageEn: 'Shift added.' };
    },
    [firebaseUser, isOnline, trackCloudWrite]
  );

  const updateDeviceStatus = useCallback(
    (deviceId: string, status: DeviceApprovalStatus) => {
      const targetDev = db?.attendanceDevices.find((d) => d.id === deviceId);
      setDb((prev) =>
        prev
          ? {
              ...prev,
              attendanceDevices: prev.attendanceDevices.map((d) =>
                d.id === deviceId ? { ...d, status } : d
              ),
              auditLogs: appendAudit(
                prev,
                currentUser,
                'DEVICE_STATUS',
                'attendance_devices',
                deviceId,
                `تحديث حالة الجهاز الميداني إلى ${status}`,
                `Updated field device status to ${status}`
              ),
            }
          : prev
      );
      if (targetDev) {
        void trackCloudWrite(
          {
            dedupeKey: `attendance_devices:${deviceId}`,
            opType: 'device',
            collection: 'attendance_devices',
            entityId: deviceId,
          },
          () => syncAttendanceDeviceToFirestore({ ...targetDev, status }, firebaseUserRef.current?.uid || '')
        );
      }
    },
    [db, currentUser, appendAudit, trackCloudWrite]
  );

  const registerFieldDevice = useCallback(
    (employeeId: string, deviceModel: string, osVersion: string): ActionResult => {
      if (!db) return { ok: false, messageAr: 'غير جاهز', messageEn: 'Not ready' };
      const emp = db.employees.find((e) => !e.isDeleted && e.id === employeeId);
      if (!emp) return { ok: false, messageAr: 'الموظف غير موجود', messageEn: 'Employee not found' };
      const devId = `dev_${Date.now()}`;
      const dev: AttendanceDevice = {
        id: devId,
        employeeId,
        deviceUid: `UID-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
        deviceModel,
        osVersion,
        status: 'pending',
        registeredAt: new Date().toISOString(),
      };
      const approval: ApprovalRequest = {
        id: `app_${Date.now()}`,
        entityType: 'device',
        entityId: devId,
        requesterEmployeeId: employeeId,
        titleAr: `اعتماد جهاز ميداني جديد (${deviceModel})`,
        titleEn: `New Field Device Approval (${deviceModel})`,
        summaryAr: `${dev.deviceUid} · ${osVersion}`,
        summaryEn: `${dev.deviceUid} · ${osVersion}`,
        status: 'pending',
        createdAt: new Date().toISOString(),
      };
      setDb((prev) =>
        prev
          ? {
              ...prev,
              attendanceDevices: [dev, ...prev.attendanceDevices],
              approvals: [approval, ...prev.approvals],
            }
          : prev
      );
      void trackCloudWrite(
        {
          dedupeKey: `attendance_devices:${dev.id}`,
          opType: 'device',
          collection: 'attendance_devices',
          entityId: dev.id,
        },
        () => syncAttendanceDeviceToFirestore(dev, firebaseUserRef.current?.uid || '')
      );
      void trackCloudWrite(
        {
          dedupeKey: `approvals:${approval.id}`,
          opType: 'approval',
          collection: 'approvals',
          entityId: approval.id,
        },
        () => syncApprovalToFirestore(approval, firebaseUserRef.current?.uid || '')
      );
      const pendingNoteAr = !isOnline || !firebaseUser ? ' — محفوظ محلياً بانتظار المزامنة السحابية' : '';
      return {
        ok: true,
        messageAr: `تم تسجيل الجهاز وإرساله لمركز الموافقات.${pendingNoteAr}`,
        messageEn: 'Device registered and routed to Approval Center.',
      };
    },
    [db, firebaseUser, isOnline, trackCloudWrite]
  );

  const submitLeaveRequest = useCallback(
    (params: {
      employeeId: string;
      leaveTypeId: string;
      startDate: string;
      endDate: string;
      reason: string;
    }): ActionResult => {
      if (!db) return { ok: false, messageAr: 'غير جاهز', messageEn: 'Not ready' };
      if (
        isRegularEmployeeRole(currentUser?.roleCode) &&
        currentEmployee &&
        params.employeeId !== currentEmployee.id
      ) {
        recordSecurityAudit({
          action: 'ACCESS_DENIED_LEAVE_OTHER_EMP',
          entity: 'leave_requests',
          entityId: params.employeeId,
          outcome: 'denied',
          detailsAr: `محاولة تقديم طلب إجازة لموظف آخر (${params.employeeId})`,
          detailsEn: `Attempt to submit leave request for another employee (${params.employeeId})`,
        });
        return {
          ok: false,
          messageAr: 'يمكنك تقديم طلبات الإجازة لحسابك الشخصي فقط.',
          messageEn: 'You can only submit leave requests for your own employee record.',
        };
      }
      const days = enumerateDates(params.startDate, params.endDate).length;
      if (days <= 0) {
        return { ok: false, messageAr: 'نطاق التواريخ غير صالح', messageEn: 'Invalid date range' };
      }

      const leaveType = db.leaveTypes.find((lt) => lt.id === params.leaveTypeId);
      const reqId = `lr_${Date.now()}`;
      const nowIso = new Date().toISOString();
      const newReq: LeaveRequest = {
        id: reqId,
        employeeId: params.employeeId,
        leaveTypeId: params.leaveTypeId,
        startDate: params.startDate,
        endDate: params.endDate,
        totalDays: days,
        reason: params.reason,
        status: 'pending',
        createdAt: nowIso,
      };
      const approval: ApprovalRequest = {
        id: `app_${Date.now()}`,
        entityType: 'leave',
        entityId: reqId,
        requesterEmployeeId: params.employeeId,
        titleAr: `طلب ${leaveType?.nameAr || 'إجازة'} (${days} أيام)`,
        titleEn: `${leaveType?.nameEn || 'Leave'} Request (${days} days)`,
        summaryAr: `${params.startDate} إلى ${params.endDate} — ${params.reason}`,
        summaryEn: `${params.startDate} to ${params.endDate} — ${params.reason}`,
        status: 'pending',
        createdAt: nowIso,
      };

      const targetEmp = db.employees.find((e) => e.id === params.employeeId);
      const notifItem: NotificationItem = {
        id: `not_lr_${Date.now()}`,
        userId: 'all',
        employeeId: params.employeeId,
        entityId: reqId,
        category: 'approval',
        titleAr: `طلب إجازة جديد: ${targetEmp?.fullNameAr || 'موظف'}`,
        titleEn: `New Leave Request: ${targetEmp?.fullNameEn || 'Personnel'}`,
        bodyAr: `${leaveType?.nameAr || 'إجازة'} (${days} أيام) من ${params.startDate} إلى ${params.endDate}`,
        bodyEn: `${leaveType?.nameEn || 'Leave'} (${days} days) from ${params.startDate} to ${params.endDate}`,
        isRead: false,
        createdAt: nowIso,
      };
      const updatedBalancesToSync: typeof db.leaveBalances = [];

      setDb((prev) => {
        if (!prev) return prev;
        const nextBalances = prev.leaveBalances.map((b) => {
          if (b.employeeId === params.employeeId && b.leaveTypeId === params.leaveTypeId) {
            const nextBal = {
              ...b,
              pendingDays: b.pendingDays + days,
              remainingDays: b.entitledDays - b.usedDays - (b.pendingDays + days),
            };
            updatedBalancesToSync.push(nextBal);
            return nextBal;
          }
          return b;
        });
        return {
          ...prev,
          leaveRequests: [newReq, ...prev.leaveRequests],
          approvals: [approval, ...prev.approvals],
          notifications: [notifItem, ...prev.notifications].slice(0, 250),
          leaveBalances: nextBalances,
          auditLogs: appendAudit(
            prev,
            currentUser,
            'SUBMIT_LEAVE',
            'leave_requests',
            reqId,
            `تقديم طلب إجازة (${days} أيام) من ${params.startDate}`,
            `Submitted leave request (${days} days) from ${params.startDate}`
          ),
        };
      });

      if (targetEmp) {
        void trackCloudWrite(
          {
            dedupeKey: `leave_requests:${newReq.id}`,
            opType: 'leave',
            collection: 'leave_requests',
            entityId: newReq.id,
          },
          () => syncLeaveRequestToFirestore(newReq, targetEmp, firebaseUserRef.current?.uid || '')
        );
      }
      void trackCloudWrite(
        {
          dedupeKey: `approvals:${approval.id}`,
          opType: 'approval',
          collection: 'approvals',
          entityId: approval.id,
        },
        () => syncApprovalToFirestore(approval, firebaseUserRef.current?.uid || '')
      );
      void trackCloudWrite(
        {
          dedupeKey: `notifications:${notifItem.id}`,
          opType: 'notification',
          collection: 'notifications',
          entityId: notifItem.id,
        },
        () => syncNotificationToFirestore(notifItem, firebaseUserRef.current?.uid || '')
      );
      for (const bal of updatedBalancesToSync) {
        void trackCloudWrite(
          {
            dedupeKey: `leave_balances:${bal.id}`,
            opType: 'leave',
            collection: 'leave_balances',
            entityId: bal.id,
          },
          () => syncLeaveBalanceToFirestore(bal)
        );
      }

      const pendingNoteAr = !isOnline || !firebaseUser ? ' — محفوظ محلياً بانتظار المزامنة السحابية' : '';
      return {
        ok: true,
        messageAr: `تم رفع طلب الإجازة وإحالته لمركز الموافقات مع إشعار الإدارة.${pendingNoteAr}`,
        messageEn: 'Leave request submitted to Approval Center with manager alert.',
      };
    },
    [db, currentUser, currentEmployee, firebaseUser, isOnline, appendAudit, recordSecurityAudit, trackCloudWrite]
  );

  const addHoliday = useCallback(
    (holiday: Omit<Holiday, 'id'>): ActionResult => {
      if (!hasPermission('holidays', 'create')) {
        return { ok: false, messageAr: 'لا تملك صلاحية إضافة العطلات الرسمية.', messageEn: 'Permission denied.' };
      }
      const created: Holiday = { ...holiday, id: `hol_${Date.now()}` };
      setDb((prev) => (prev ? { ...prev, holidays: [created, ...prev.holidays] } : prev));
      void trackCloudWrite(
        { dedupeKey: `holidays:${created.id}`, opType: 'holiday', collection: 'holidays', entityId: created.id },
        () => syncHolidayToFirestore(created)
      );
      const pendingNoteAr = !isOnline || !firebaseUser ? ' — محفوظ محلياً بانتظار المزامنة السحابية' : '';
      return { ok: true, messageAr: `تمت إضافة العطلة الرسمية.${pendingNoteAr}`, messageEn: 'Official holiday added.' };
    },
    [firebaseUser, isOnline, hasPermission, trackCloudWrite]
  );

  const submitOvertimeRequest = useCallback(
    (params: {
      employeeId: string;
      workDate: string;
      hours: number;
      multiplier: number;
      reason: string;
    }): ActionResult => {
      if (
        isRegularEmployeeRole(currentUser?.roleCode) &&
        currentEmployee &&
        params.employeeId !== currentEmployee.id
      ) {
        recordSecurityAudit({
          action: 'ACCESS_DENIED_OVERTIME_OTHER_EMP',
          entity: 'overtime_requests',
          entityId: params.employeeId,
          outcome: 'denied',
          detailsAr: `محاولة رفع عمل إضافي لموظف آخر (${params.employeeId})`,
          detailsEn: `Attempt to submit overtime for another employee (${params.employeeId})`,
        });
        return {
          ok: false,
          messageAr: 'يمكنك تقديم طلبات العمل الإضافي لحسابك الشخصي فقط.',
          messageEn: 'You can only submit overtime requests for yourself.',
        };
      }
      const otId = `ot_${Date.now()}`;
      const nowIso = new Date().toISOString();
      const newOt: OvertimeRequest = {
        id: otId,
        employeeId: params.employeeId,
        workDate: params.workDate,
        hours: params.hours,
        multiplier: params.multiplier,
        reason: params.reason,
        status: 'pending',
        createdAt: nowIso,
      };
      const approval: ApprovalRequest = {
        id: `app_${Date.now()}`,
        entityType: 'overtime',
        entityId: otId,
        requesterEmployeeId: params.employeeId,
        titleAr: `طلب عمل إضافي (${params.hours} ساعات × ${params.multiplier})`,
        titleEn: `Overtime Request (${params.hours} hrs × ${params.multiplier})`,
        summaryAr: `${params.workDate} — ${params.reason}`,
        summaryEn: `${params.workDate} — ${params.reason}`,
        status: 'pending',
        createdAt: nowIso,
      };
      setDb((prev) =>
        prev
          ? {
              ...prev,
              overtimeRequests: [newOt, ...prev.overtimeRequests],
              approvals: [approval, ...prev.approvals],
            }
          : prev
      );
      void trackCloudWrite(
        {
          dedupeKey: `overtime_requests:${newOt.id}`,
          opType: 'overtime',
          collection: 'overtime_requests',
          entityId: newOt.id,
        },
        () => syncOvertimeRequestToFirestore(newOt, firebaseUserRef.current?.uid || '')
      );
      void trackCloudWrite(
        {
          dedupeKey: `approvals:${approval.id}`,
          opType: 'approval',
          collection: 'approvals',
          entityId: approval.id,
        },
        () => syncApprovalToFirestore(approval, firebaseUserRef.current?.uid || '')
      );
      const pendingNoteAr = !isOnline || !firebaseUser ? ' — محفوظ محلياً بانتظار المزامنة السحابية' : '';
      return {
        ok: true,
        messageAr: `تم رفع طلب العمل الإضافي وإحالته للموافقات.${pendingNoteAr}`,
        messageEn: 'Overtime request submitted to Approval Center.',
      };
    },
    [currentUser, currentEmployee, firebaseUser, isOnline, recordSecurityAudit, trackCloudWrite]
  );

  const submitAdvanceRequest = useCallback(
    (params: {
      employeeId: string;
      amount: number;
      installmentsCount: number;
      reason: string;
    }): ActionResult => {
      if (
        isRegularEmployeeRole(currentUser?.roleCode) &&
        currentEmployee &&
        params.employeeId !== currentEmployee.id
      ) {
        recordSecurityAudit({
          action: 'ACCESS_DENIED_ADVANCE_OTHER_EMP',
          entity: 'advances',
          entityId: params.employeeId,
          outcome: 'denied',
          detailsAr: `محاولة رفع سلفة مالية لموظف آخر (${params.employeeId})`,
          detailsEn: `Attempt to submit advance request for another employee (${params.employeeId})`,
        });
        return {
          ok: false,
          messageAr: 'يمكنك تقديم طلب السلفة لحسابك الشخصي فقط.',
          messageEn: 'You can only submit advance requests for yourself.',
        };
      }
      const advId = `adv_${Date.now()}`;
      const monthly = Math.round((params.amount / params.installmentsCount) * 100) / 100;
      const now = new Date();
      const nowIso = now.toISOString();
      const installments = Array.from({ length: params.installmentsCount }).map((_, idx) => {
        const d = new Date(now.getFullYear(), now.getMonth() + idx, 1);
        return {
          id: `inst_${Date.now()}_${idx}`,
          advanceId: advId,
          installmentNumber: idx + 1,
          dueMonth: d.toISOString().slice(0, 7),
          amount: monthly,
          isPaid: false,
        };
      });

      const adv: EmployeeAdvance = {
        id: advId,
        employeeId: params.employeeId,
        amount: params.amount,
        installmentsCount: params.installmentsCount,
        monthlyInstallment: monthly,
        paidAmount: 0,
        remainingAmount: params.amount,
        reason: params.reason,
        status: 'pending',
        createdAt: nowIso,
        installments,
      };
      const approval: ApprovalRequest = {
        id: `app_${Date.now()}`,
        entityType: 'advance',
        entityId: advId,
        requesterEmployeeId: params.employeeId,
        titleAr: `طلب سلفة مالية (${params.amount.toLocaleString()} ر.س / ${params.installmentsCount} أقساط)`,
        titleEn: `Advance Request (${params.amount.toLocaleString()} SAR / ${params.installmentsCount} mos)`,
        summaryAr: `${params.reason} — قسط شهري ${monthly} ر.س`,
        summaryEn: `${params.reason} — Monthly installment ${monthly} SAR`,
        status: 'pending',
        createdAt: nowIso,
      };
      setDb((prev) =>
        prev
          ? {
              ...prev,
              advances: [adv, ...prev.advances],
              approvals: [approval, ...prev.approvals],
            }
          : prev
      );
      void trackCloudWrite(
        {
          dedupeKey: `advances:${adv.id}`,
          opType: 'advance',
          collection: 'advances',
          entityId: adv.id,
        },
        () => syncAdvanceToFirestore(adv, firebaseUserRef.current?.uid || '')
      );
      void trackCloudWrite(
        {
          dedupeKey: `approvals:${approval.id}`,
          opType: 'approval',
          collection: 'approvals',
          entityId: approval.id,
        },
        () => syncApprovalToFirestore(approval, firebaseUserRef.current?.uid || '')
      );
      const pendingNoteAr = !isOnline || !firebaseUser ? ' — محفوظ محلياً بانتظار المزامنة السحابية' : '';
      return {
        ok: true,
        messageAr: `تم رفع طلب السلفة المالية للموافقة.${pendingNoteAr}`,
        messageEn: 'Financial advance request submitted for approval.',
      };
    },
    [currentUser, currentEmployee, firebaseUser, isOnline, recordSecurityAudit, trackCloudWrite]
  );

  const generatePayrollRun = useCallback(
    (month: string): ActionResult => {
      if (!db) return { ok: false, messageAr: 'غير جاهز', messageEn: 'Not ready' };
      if (!hasPermission('payroll', 'create')) {
        recordSecurityAudit({
          action: 'ACCESS_DENIED_GENERATE_PAYROLL',
          entity: 'payroll_runs',
          entityId: month,
          outcome: 'denied',
          detailsAr: `محاولة توليد مسير الرواتب (${month}) دون صلاحية`,
          detailsEn: `Unauthorized attempt to generate payroll (${month})`,
        });
        return { ok: false, messageAr: 'ليست لديك صلاحية توليد مسيرات الرواتب.', messageEn: 'Permission denied.' };
      }
      if (db.payrollRuns.some((p) => p.month === month)) {
        return {
          ok: false,
          messageAr: `مسير الرواتب لشهر ${month} مولّد مسبقاً.`,
          messageEn: `Payroll run for ${month} already exists.`,
        };
      }

      const activeEmps = db.employees.filter((e) => !e.isDeleted && e.status === 'active');
      const payId = `pay_${Date.now()}`;

      const items: PayrollItem[] = activeEmps.map((emp) => {
        const allowances = emp.housingAllowance + emp.transportAllowance + emp.fieldAllowance;
        const hourlyRate = emp.baseSalary / 240;
        const approvedOts = db.overtimeRequests.filter(
          (o) => o.employeeId === emp.id && o.status === 'approved' && o.workDate.startsWith(month)
        );
        const overtimePay = Math.round(
          approvedOts.reduce((acc, o) => acc + o.hours * hourlyRate * o.multiplier, 0)
        );

        let advanceDeduction = 0;
        for (const adv of db.advances) {
          if (adv.employeeId === emp.id && adv.status === 'approved' && adv.remainingAmount > 0) {
            const nextInst = adv.installments.find((i) => !i.isPaid);
            if (nextInst) {
              advanceDeduction += Math.min(nextInst.amount, adv.remainingAmount);
            }
          }
        }

        const deductions = 0;
        const netSalary = Math.round(emp.baseSalary + allowances + overtimePay - deductions - advanceDeduction);

        return {
          id: `pi_${Date.now()}_${emp.id}`,
          payrollId: payId,
          employeeId: emp.id,
          baseSalary: emp.baseSalary,
          allowances,
          overtimePay,
          deductions,
          advanceDeduction,
          netSalary,
        };
      });

      const run: PayrollRun = {
        id: payId,
        month,
        status: 'draft',
        totalGross: items.reduce((s, i) => s + i.baseSalary + i.allowances + i.overtimePay, 0),
        totalDeductions: items.reduce((s, i) => s + i.deductions + i.advanceDeduction, 0),
        totalAdvanceRecovered: items.reduce((s, i) => s + i.advanceDeduction, 0),
        totalNet: items.reduce((s, i) => s + i.netSalary, 0),
        employeeCount: items.length,
        generatedAt: new Date().toISOString(),
        items,
      };

      setDb((prev) =>
        prev
          ? {
              ...prev,
              payrollRuns: [run, ...prev.payrollRuns],
              auditLogs: appendAudit(
                prev,
                currentUser,
                'GENERATE_PAYROLL',
                'payroll',
                payId,
                `توليد مسير رواتب ${month} لعدد ${items.length} موظفين`,
                `Generated ${month} payroll draft for ${items.length} active personnel`
              ),
            }
          : prev
      );

      void trackCloudWrite(
        {
          dedupeKey: `payroll_runs:${run.id}`,
          opType: 'payroll',
          collection: 'payroll_runs',
          entityId: run.id,
        },
        () => syncPayrollRunToFirestore(run)
      );

      const pendingNoteAr = !isOnline || !firebaseUser ? ' — محفوظ محلياً بانتظار المزامنة السحابية' : '';
      return {
        ok: true,
        messageAr: `تم توليد مسير شهر ${month} بنجاح (${items.length} موظف).${pendingNoteAr}`,
        messageEn: `Generated ${month} payroll draft (${items.length} personnel).`,
      };
    },
    [db, currentUser, firebaseUser, isOnline, appendAudit, hasPermission, recordSecurityAudit, trackCloudWrite]
  );

  const approveAndPayPayroll = useCallback(
    (payrollId: string): ActionResult => {
      if (!db) return { ok: false, messageAr: 'غير جاهز', messageEn: 'Not ready' };
      if (!hasPermission('payroll', 'approve')) {
        recordSecurityAudit({
          action: 'ACCESS_DENIED_APPROVE_PAYROLL',
          entity: 'payroll_runs',
          entityId: payrollId,
          outcome: 'denied',
          detailsAr: `محاولة اعتماد صرف مسير الرواتب (${payrollId}) دون صلاحية`,
          detailsEn: `Unauthorized attempt to disburse payroll (${payrollId})`,
        });
        return { ok: false, messageAr: 'ليست لديك صلاحية اعتماد وصرف الرواتب.', messageEn: 'Permission denied.' };
      }
      const run = db.payrollRuns.find((p) => p.id === payrollId);
      if (!run || run.status === 'paid') {
        return { ok: false, messageAr: 'المسير غير متاح للصرف', messageEn: 'Payroll run unavailable' };
      }

      const nowIso = new Date().toISOString();
      const paidRun: PayrollRun = { ...run, status: 'paid', paidAt: nowIso };
      const changedAdvances: EmployeeAdvance[] = [];
      const notifItem: NotificationItem = {
        id: `not_${Date.now()}`,
        userId: 'all',
        category: 'payroll',
        titleAr: `تم اعتماد وصرف مسير رواتب ${run.month}`,
        titleEn: `Payroll ${run.month} Approved & Disbursed`,
        bodyAr: `الإجمالي الصافي ${run.totalNet.toLocaleString()} ر.س، وتم تحصيل أقساط سلف بقيمة ${run.totalAdvanceRecovered.toLocaleString()} ر.س.`,
        bodyEn: `Total net ${run.totalNet.toLocaleString()} SAR; recovered ${run.totalAdvanceRecovered.toLocaleString()} SAR in advances.`,
        isRead: false,
        createdAt: nowIso,
      };

      setDb((prev) => {
        if (!prev) return prev;
        const updatedAdvances = prev.advances.map((adv) => {
          const item = run.items.find((i) => i.employeeId === adv.employeeId);
          if (!item || item.advanceDeduction <= 0 || adv.status !== 'approved' || adv.remainingAmount <= 0) {
            return adv;
          }
          let deducted = false;
          let paidDelta = 0;
          const nextInstallments = adv.installments.map((inst) => {
            if (!deducted && !inst.isPaid) {
              deducted = true;
              paidDelta = Math.min(inst.amount, adv.remainingAmount);
              return { ...inst, isPaid: true, paidAt: nowIso };
            }
            return inst;
          });
          if (!deducted) return adv;
          const nextPaid = Math.round((adv.paidAmount + paidDelta) * 100) / 100;
          const nextRemaining = Math.max(0, Math.round((adv.amount - nextPaid) * 100) / 100);
          const nextAdv = {
            ...adv,
            paidAmount: nextPaid,
            remainingAmount: nextRemaining,
            installments: nextInstallments,
          };
          changedAdvances.push(nextAdv);
          return nextAdv;
        });

        return {
          ...prev,
          payrollRuns: prev.payrollRuns.map((p) => (p.id === payrollId ? paidRun : p)),
          advances: updatedAdvances,
          notifications: [notifItem, ...prev.notifications],
          auditLogs: appendAudit(
            prev,
            currentUser,
            'APPROVE_PAYROLL',
            'payroll',
            payrollId,
            `اعتماد وصرف مسير ${run.month} وترحيل أقساط السلف`,
            `Approved & disbursed payroll ${run.month} with advance installment recovery`
          ),
        };
      });

      void trackCloudWrite(
        {
          dedupeKey: `payroll_runs:${paidRun.id}`,
          opType: 'payroll',
          collection: 'payroll_runs',
          entityId: paidRun.id,
        },
        () => syncPayrollRunToFirestore(paidRun)
      );
      for (const adv of changedAdvances) {
        void trackCloudWrite(
          { dedupeKey: `advances:${adv.id}`, opType: 'advance', collection: 'advances', entityId: adv.id },
          () => syncAdvanceToFirestore(adv, firebaseUserRef.current?.uid || '')
        );
      }
      void trackCloudWrite(
        {
          dedupeKey: `notifications:${notifItem.id}`,
          opType: 'notification',
          collection: 'notifications',
          entityId: notifItem.id,
        },
        () => syncNotificationToFirestore(notifItem, firebaseUserRef.current?.uid || '')
      );

      const pendingNoteAr = !isOnline || !firebaseUser ? ' — محفوظ محلياً بانتظار المزامنة السحابية' : '';
      return {
        ok: true,
        messageAr: `تم اعتماد وصرف مسير ${run.month} وتحديث أرصدة السلف.${pendingNoteAr}`,
        messageEn: `Payroll ${run.month} paid and advance balances updated.`,
      };
    },
    [db, currentUser, firebaseUser, isOnline, appendAudit, hasPermission, recordSecurityAudit, trackCloudWrite]
  );

  const decideApproval = useCallback(
    (approvalId: string, decision: 'approved' | 'rejected', note?: string): ActionResult => {
      if (!db) return { ok: false, messageAr: 'غير جاهز', messageEn: 'Not ready' };
      if (!hasPermission('approvals', 'approve')) {
        recordSecurityAudit({
          action: 'ACCESS_DENIED_APPROVAL_DECISION',
          entity: 'approval_requests',
          entityId: approvalId,
          outcome: 'denied',
          detailsAr: `محاولة البت في طلب الموافقة (${approvalId}) دون صلاحية`,
          detailsEn: `Unauthorized attempt to decide approval (${approvalId})`,
        });
        return { ok: false, messageAr: 'ليست لديك صلاحية البت في الموافقات.', messageEn: 'Permission denied.' };
      }
      const ticket = db.approvals.find((a) => a.id === approvalId);
      if (!ticket || ticket.status !== 'pending') {
        return { ok: false, messageAr: 'التذكرة غير معلقة', messageEn: 'Ticket is not pending' };
      }
      const requesterEmp = db.employees.find((e) => e.id === ticket.requesterEmployeeId);
      if (
        requesterEmp &&
        isScopedLeadershipRole(currentUser?.roleCode) &&
        !canAccessEmployeeRecord({
          actor: currentUser,
          actorEmployee: currentEmployee,
          targetEmployee: requesterEmp,
          roles: db.roles,
          overrides: db.userPermissionOverrides,
        })
      ) {
        recordSecurityAudit({
          action: 'ACCESS_DENIED_APPROVAL_OUTSIDE_SCOPE',
          entity: 'approval_requests',
          entityId: approvalId,
          outcome: 'denied',
          detailsAr: `محاولة اعتماد طلب لموظف خارج نطاق الوحدة (${requesterEmp.employeeNumber})`,
          detailsEn: `Attempt to decide approval outside assigned unit scope (${requesterEmp.employeeNumber})`,
        });
        return {
          ok: false,
          messageAr: 'لا يمكنك البت في طلبات موظفين خارج نطاق وحدتك.',
          messageEn: 'Requester is outside your authorized unit scope.',
        };
      }
      const nowIso = new Date().toISOString();

      const targetLeaveForPush =
        ticket.entityType === 'leave'
          ? db.leaveRequests.find((l) => l.id === ticket.entityId)
          : undefined;
      const decidedByVal = currentEmployee?.id || currentUser?.id;
      const updatedTicket: ApprovalRequest = {
        ...ticket,
        status: decision,
        decidedBy: decidedByVal,
        decidedAt: nowIso,
        decisionNote: note,
      };
      const updatedBalancesToSync: typeof db.leaveBalances = [];
      const updatedOvertimeToSync: OvertimeRequest[] = [];
      const updatedAdvancesToSync: EmployeeAdvance[] = [];
      const updatedDevicesToSync: AttendanceDevice[] = [];
      let updatedRollCallToSync: RollCallRecord[] = [];
      const notifSyncBox: { item: NotificationItem | null } = { item: null };

      setDb((prev) => {
        if (!prev) return prev;
        let leaveRequests = prev.leaveRequests;
        let leaveBalances = prev.leaveBalances;
        let overtimeRequests = prev.overtimeRequests;
        let advances = prev.advances;
        let attendanceDevices = prev.attendanceDevices;
        let rollCallRecords = prev.rollCallRecords || [];

        if (ticket.entityType === 'leave') {
          const targetLeave = prev.leaveRequests.find((l) => l.id === ticket.entityId);
          leaveRequests = prev.leaveRequests.map((l) =>
            l.id === ticket.entityId
              ? { ...l, status: decision, reviewedBy: currentEmployee?.id, reviewedAt: nowIso }
              : l
          );
          if (targetLeave) {
            leaveBalances = prev.leaveBalances.map((b) => {
              if (
                b.employeeId === targetLeave.employeeId &&
                b.leaveTypeId === targetLeave.leaveTypeId
              ) {
                const pendingDays = Math.max(0, b.pendingDays - targetLeave.totalDays);
                const usedDays =
                  decision === 'approved' ? b.usedDays + targetLeave.totalDays : b.usedDays;
                const nextBal = {
                  ...b,
                  pendingDays,
                  usedDays,
                  remainingDays: b.entitledDays - usedDays - pendingDays,
                };
                updatedBalancesToSync.push(nextBal);
                return nextBal;
              }
              return b;
            });

            if (decision === 'approved' && (prev.rollCallSessions || []).length > 0) {
              const applied = applyApprovedLeaveToRollCallRecords({
                leave: { ...targetLeave, status: 'approved' },
                sessions: prev.rollCallSessions || [],
                records: rollCallRecords,
                actorName: currentEmployee?.fullNameAr || currentUser?.username || 'HR',
              });
              rollCallRecords = applied.updatedRecords;
              updatedRollCallToSync = rollCallRecords.filter(
                (r) => r.employeeId === targetLeave.employeeId && r.status === 'LEAVE'
              );
            }
          }
        } else if (ticket.entityType === 'overtime') {
          overtimeRequests = prev.overtimeRequests.map((o) => {
            if (o.id !== ticket.entityId) return o;
            const nextOt = { ...o, status: decision };
            updatedOvertimeToSync.push(nextOt);
            return nextOt;
          });
        } else if (ticket.entityType === 'advance') {
          advances = prev.advances.map((a) => {
            if (a.id !== ticket.entityId) return a;
            const nextAdv = { ...a, status: decision };
            updatedAdvancesToSync.push(nextAdv);
            return nextAdv;
          });
        } else if (ticket.entityType === 'device') {
          const devStatus: DeviceApprovalStatus = decision === 'approved' ? 'approved' : 'revoked';
          attendanceDevices = prev.attendanceDevices.map((d) => {
            if (d.id !== ticket.entityId) return d;
            const nextDev = { ...d, status: devStatus };
            updatedDevicesToSync.push(nextDev);
            return nextDev;
          });
        }

        if (ticket.entityType !== 'leave') {
          notifSyncBox.item = {
            id: `not_${Date.now()}`,
            userId: 'all',
            category: 'approval',
            titleAr:
              decision === 'approved' ? `اعتماد: ${ticket.titleAr}` : `رفض: ${ticket.titleAr}`,
            titleEn:
              decision === 'approved' ? `Approved: ${ticket.titleEn}` : `Rejected: ${ticket.titleEn}`,
            bodyAr: ticket.summaryAr,
            bodyEn: ticket.summaryEn,
            isRead: false,
            createdAt: nowIso,
          };
        }

        return {
          ...prev,
          leaveRequests,
          leaveBalances,
          overtimeRequests,
          advances,
          attendanceDevices,
          rollCallRecords,
          approvals: prev.approvals.map((a) => (a.id === approvalId ? updatedTicket : a)),
          notifications: notifSyncBox.item
            ? [notifSyncBox.item, ...prev.notifications]
            : prev.notifications,
          auditLogs: appendAudit(
            prev,
            currentUser,
            `APPROVAL_${decision.toUpperCase()}`,
            'approval_requests',
            approvalId,
            `${decision === 'approved' ? 'اعتماد' : 'رفض'} تذكرة (${ticket.entityType}): ${ticket.titleAr}`,
            `${decision} ${ticket.entityType} ticket: ${ticket.titleEn}`
          ),
        };
      });

      void trackCloudWrite(
        {
          dedupeKey: `approvals:${updatedTicket.id}`,
          opType: 'approval',
          collection: 'approvals',
          entityId: updatedTicket.id,
        },
        () => syncApprovalToFirestore(updatedTicket, firebaseUserRef.current?.uid || '')
      );
      for (const bal of updatedBalancesToSync) {
        void trackCloudWrite(
          {
            dedupeKey: `leave_balances:${bal.id}`,
            opType: 'leave',
            collection: 'leave_balances',
            entityId: bal.id,
          },
          () => syncLeaveBalanceToFirestore(bal)
        );
      }
      for (const r of updatedRollCallToSync) {
        void trackCloudWrite(
          {
            dedupeKey: `rollcall_records:${r.id}`,
            opType: 'rollcall',
            collection: 'rollcall_records',
            entityId: r.id,
          },
          () => syncRollCallRecordToFirestore(r, firebaseUserRef.current?.uid || '')
        );
      }
      for (const o of updatedOvertimeToSync) {
        void trackCloudWrite(
          {
            dedupeKey: `overtime_requests:${o.id}`,
            opType: 'overtime',
            collection: 'overtime_requests',
            entityId: o.id,
          },
          () => syncOvertimeRequestToFirestore(o, firebaseUserRef.current?.uid || '')
        );
      }
      for (const a of updatedAdvancesToSync) {
        void trackCloudWrite(
          {
            dedupeKey: `advances:${a.id}`,
            opType: 'advance',
            collection: 'advances',
            entityId: a.id,
          },
          () => syncAdvanceToFirestore(a, firebaseUserRef.current?.uid || '')
        );
      }
      for (const d of updatedDevicesToSync) {
        void trackCloudWrite(
          {
            dedupeKey: `attendance_devices:${d.id}`,
            opType: 'device',
            collection: 'attendance_devices',
            entityId: d.id,
          },
          () => syncAttendanceDeviceToFirestore(d, firebaseUserRef.current?.uid || '')
        );
      }
      if (notifSyncBox.item) {
        const nItem = notifSyncBox.item;
        void trackCloudWrite(
          {
            dedupeKey: `notifications:${nItem.id}`,
            opType: 'notification',
            collection: 'notifications',
            entityId: nItem.id,
          },
          () => syncNotificationToFirestore(nItem, firebaseUserRef.current?.uid || '')
        );
      }

      if (ticket.entityType === 'leave' && targetLeaveForPush) {
        if (firebaseSyncStats.isAdmin || canReviewRollCall(currentUser?.roleCode)) {
          void trackCloudWrite(
            {
              dedupeKey: `leave_decision:${targetLeaveForPush.id}`,
              opType: 'leave',
              collection: 'leave_requests',
              entityId: targetLeaveForPush.id,
              payload: { decision, reviewerId: currentEmployee?.id, reviewedAt: nowIso },
            },
            () => syncLeaveDecisionToFirestore(targetLeaveForPush.id, decision, currentEmployee?.id, nowIso)
          );
        }
        const leaveType = db.leaveTypes.find((lt) => lt.id === targetLeaveForPush.leaveTypeId);
        const typeAr = leaveType?.nameAr || 'إجازة';
        const typeEn = leaveType?.nameEn || 'Leave';
        dispatchEmployeePushAlert({
          targetEmployeeId: targetLeaveForPush.employeeId,
          category: 'leave_decision',
          titleAr:
            decision === 'approved'
              ? `تم قبول طلب ${typeAr}`
              : `تم رفض طلب ${typeAr}`,
          titleEn:
            decision === 'approved'
              ? `${typeEn} Request Approved`
              : `${typeEn} Request Rejected`,
          bodyAr:
            decision === 'approved'
              ? `تمت الموافقة على إجازتك (${targetLeaveForPush.totalDays} أيام) من ${targetLeaveForPush.startDate} إلى ${targetLeaveForPush.endDate}.`
              : `نعتذر، تم رفض طلب إجازتك (${targetLeaveForPush.startDate} إلى ${targetLeaveForPush.endDate})${note ? `: ${note}` : '.'}`,
          bodyEn:
            decision === 'approved'
              ? `Your leave request (${targetLeaveForPush.totalDays} days) from ${targetLeaveForPush.startDate} to ${targetLeaveForPush.endDate} was approved.`
              : `Your leave request (${targetLeaveForPush.startDate} to ${targetLeaveForPush.endDate}) was rejected${note ? `: ${note}` : '.'}`,
          entityId: targetLeaveForPush.id,
          statusBadge: decision,
        });
      } else if (ticket.requesterEmployeeId) {
        dispatchEmployeePushAlert({
          targetEmployeeId: ticket.requesterEmployeeId,
          category: 'system',
          titleAr:
            decision === 'approved' ? `اعتماد: ${ticket.titleAr}` : `رفض: ${ticket.titleAr}`,
          titleEn:
            decision === 'approved' ? `Approved: ${ticket.titleEn}` : `Rejected: ${ticket.titleEn}`,
          bodyAr: note ? `${ticket.summaryAr} — ملاحظة: ${note}` : ticket.summaryAr,
          bodyEn: note ? `${ticket.summaryEn} — Note: ${note}` : ticket.summaryEn,
          entityId: ticket.entityId,
          statusBadge: decision,
        });
      }

      const pendingNoteAr = !isOnline || !firebaseUser ? ' — محفوظ محلياً بانتظار المزامنة السحابية' : '';
      return {
        ok: true,
        messageAr:
          decision === 'approved'
            ? `تم اعتماد الطلب وتحديث السجل المرتبط وإرسال إشعار فوري.${pendingNoteAr}`
            : `تم رفض الطلب وإرسال إشعار فوري.${pendingNoteAr}`,
        messageEn:
          decision === 'approved'
            ? 'Request approved, record updated, and push alert sent.'
            : 'Request rejected and push alert sent.',
      };
    },
    [db, currentEmployee, currentUser, firebaseUser, isOnline, firebaseSyncStats.isAdmin, appendAudit, dispatchEmployeePushAlert, hasPermission, recordSecurityAudit, trackCloudWrite]
  );

  const createUserAccount = useCallback(
    async (params: {
      employeeId: string;
      username: string;
      email: string;
      phone: string;
      password: string;
      roleCode: RoleCode;
      mustChangePassword: boolean;
      employeeOverride?: Employee;
    }): Promise<ActionResult> => {
      if (!db) return { ok: false, messageAr: 'غير جاهز', messageEn: 'Not ready' };
      if (!hasPermission('accounts', 'create')) {
        return {
          ok: false,
          messageAr: 'ليست لديك صلاحية إنشاء حسابات المستخدمين.',
          messageEn: 'You do not have permission to create user accounts.',
        };
      }

      const emp =
        params.employeeOverride || db.employees.find((e) => e.id === params.employeeId) || null;
      if (!emp) {
        return {
          ok: false,
          messageAr: 'الموظف المحدد غير موجود في قاعدة البيانات.',
          messageEn: 'Selected employee record does not exist.',
        };
      }

      const cleanUsername = params.username.trim();
      const cleanEmail = params.email.trim().toLowerCase();
      const cleanPhone = params.phone.trim();

      if (!/^[a-zA-Z0-9._-]{2,64}$/.test(cleanUsername)) {
        return {
          ok: false,
          messageAr: 'اسم المستخدم يجب أن يحتوي على 2 إلى 64 حرفاً إنجليزياً أو أرقاماً أو (._-).',
          messageEn: 'Username must be 2-64 alphanumeric/._- characters.',
        };
      }
      if (!cleanEmail.includes('@') || cleanEmail.length < 5) {
        return {
          ok: false,
          messageAr: 'يرجى إدخال بريد إلكتروني صالح.',
          messageEn: 'Please provide a valid email address.',
        };
      }
      if (cleanPhone.length < 5) {
        return {
          ok: false,
          messageAr: 'يرجى إدخال رقم جوال صالح.',
          messageEn: 'Please provide a valid phone number.',
        };
      }
      if (!params.password || params.password.length < 8) {
        return {
          ok: false,
          messageAr: 'كلمة المرور يجب أن لا تقل عن 8 أحرف.',
          messageEn: 'Password must be at least 8 characters.',
        };
      }
      if (db.users.some((u) => u.employeeId === emp.id)) {
        return {
          ok: false,
          messageAr: 'هذا الموظف يمتلك حساب دخول مسجلاً بالفعل.',
          messageEn: 'This employee already has a registered user account.',
        };
      }
      if (
        db.users.some(
          (u) =>
            u.username.toLowerCase() === cleanUsername.toLowerCase() ||
            u.email.toLowerCase() === cleanEmail ||
            (cleanPhone && u.phone.toLowerCase() === cleanPhone.toLowerCase())
        )
      ) {
        return {
          ok: false,
          messageAr: 'اسم المستخدم أو البريد أو الجوال مسجل لحساب آخر.',
          messageEn: 'Username, email, or phone is already registered.',
        };
      }

      const prov = await provisionFirebaseEmailAccount({
        email: cleanEmail,
        password: params.password,
        displayName: emp.fullNameAr,
        sendVerification: true,
      });

      if (!prov.ok && prov.code === 'auth/email-already-in-use') {
        return {
          ok: false,
          messageAr: 'البريد الإلكتروني مسجل مسبقاً في نظام المصادقة السحابي. استخدم بريداً آخر للموظف.',
          messageEn: 'Email is already registered in Cloud Auth. Please use another email.',
        };
      }
      if (!prov.ok && (prov.code === 'auth/weak-password' || prov.code === 'auth/invalid-email')) {
        const mapped = mapFirebaseAuthError(new Error(prov.code));
        return { ok: false, messageAr: mapped.ar, messageEn: mapped.en };
      }

      const passwordHash = await hashPassword(params.password);
      const canCloudWrite = Boolean(firebaseUser && firebaseSyncStats.isAdmin);
      const user: UserAccount = {
        id: prov.uid ? sanitizeFirestoreId(prov.uid) : `usr_${Date.now()}`,
        firebaseUid: prov.uid,
        employeeId: emp.id,
        username: cleanUsername,
        email: cleanEmail,
        phone: cleanPhone,
        passwordHash,
        roleCode: params.roleCode,
        isActive: true,
        isLocked: false,
        mustChangePassword: params.mustChangePassword,
        profileCompleted: !params.mustChangePassword,
        emailVerified: true,
        phoneVerified: true,
        pendingCloudSync: !canCloudWrite,
        createdAt: new Date().toISOString(),
      };

      setDb((prev) =>
        prev
          ? {
              ...prev,
              users: [...prev.users, user],
              auditLogs: appendAudit(
                prev,
                currentUser,
                'CREATE_ACCOUNT',
                'users',
                user.id,
                `إنشاء حساب (${user.username}) للموظف ${emp.fullNameAr} بدور ${user.roleCode}`,
                `Created user account (${user.username}) for ${emp.fullNameEn} with role ${user.roleCode}`
              ),
            }
          : prev
      );

      let syncedToCloud = false;
      if (canCloudWrite && firebaseUser) {
        try {
          await seedEmployeesIfAdmin([emp], firebaseUser.uid);
          await syncUserAccountToFirestore(user, emp, {
            syncAdminMarker: Boolean(user.firebaseUid),
          });
          syncedToCloud = true;
        } catch (err) {
          console.error('Account cloud database sync warning:', err);
          setDb((prev) =>
            prev
              ? {
                  ...prev,
                  users: prev.users.map((u) =>
                    u.id === user.id ? { ...u, pendingCloudSync: true } : u
                  ),
                }
              : prev
          );
        }
      }

      return {
        ok: true,
        messageAr: syncedToCloud
          ? `تم إنشاء الحساب (${user.username}) وحفظه في قاعدة البيانات السحابية. يمكن للموظف الدخول الآن.`
          : prov.ok
          ? `تم إنشاء الحساب (${user.username}) وتفعيله للدخول (بانتظار مزامنة الجلسة الإدارية).`
          : `تم إنشاء الحساب (${user.username}) محلياً بنجاح. يمكن للموظف الدخول عبر كلمة المرور المحلية.`,
        messageEn: syncedToCloud
          ? `Account (${user.username}) created and saved to the cloud database.`
          : prov.ok
          ? `Account (${user.username}) provisioned and ready for sign-in (pending admin cloud sync).`
          : `Account (${user.username}) created locally and ready for password sign-in.`,
        data: user,
      };
    },
    [db, currentUser, firebaseUser, firebaseSyncStats.isAdmin, appendAudit, hasPermission]
  );

  const toggleUserActive = useCallback(
    (userId: string): ActionResult => {
      if (!db) return { ok: false, messageAr: 'غير جاهز', messageEn: 'Not ready' };
      if (!hasPermission('accounts', 'edit') && !hrCapabilities.canSuspendAccount) {
        recordSecurityAudit({
          action: 'ACCESS_DENIED_TOGGLE_USER_ACTIVE',
          entity: 'users',
          entityId: userId,
          outcome: 'denied',
          detailsAr: 'محاولة تفعيل/إيقاف حساب دون صلاحية',
          detailsEn: 'Unauthorized attempt to toggle user account active state',
        });
        return { ok: false, messageAr: 'ليست لديك صلاحية تفعيل أو إيقاف الحسابات.', messageEn: 'Permission denied.' };
      }
      const target = db.users.find((u) => u.id === userId);
      if (!target) {
        return { ok: false, messageAr: 'الحساب غير موجود.', messageEn: 'Account not found.' };
      }
      if (target.isActive && currentUser && target.id === currentUser.id) {
        return {
          ok: false,
          messageAr: 'لا يمكنك تعطيل حسابك النشط حالياً.',
          messageEn: 'You cannot disable your currently signed-in account.',
        };
      }
      const otherActiveAdmins = db.users.filter(
        (u) => u.id !== target.id && u.roleCode === 'super_admin' && u.isActive && !u.isLocked
      );
      if (target.isActive && target.roleCode === 'super_admin' && otherActiveAdmins.length === 0) {
        return {
          ok: false,
          messageAr: 'لا يمكن تعطيل آخر حساب مدير نظام نشط في المنظومة.',
          messageEn: 'Cannot disable the last active Super Admin account.',
        };
      }

      const nextActive = !target.isActive;
      const nowIso = new Date().toISOString();
      const updatedTarget: UserAccount = {
        ...target,
        isActive: nextActive,
        approvalStatus: nextActive ? 'approved' : target.approvalStatus,
        ...(nextActive ? { unlockedAt: nowIso } : {}),
        pendingCloudSync: !(firebaseUser && firebaseSyncStats.isAdmin),
      };

      setDb((prev) =>
        prev
          ? {
              ...prev,
              users: prev.users.map((u) => (u.id === userId ? updatedTarget : u)),
              auditLogs: appendAudit(
                prev,
                currentUser,
                'TOGGLE_USER_ACTIVE',
                'users',
                userId,
                nextActive ? `تفعيل الحساب (${target.username})` : `تعطيل الحساب (${target.username})`,
                nextActive ? `Enabled account (${target.username})` : `Disabled account (${target.username})`,
                { outcome: 'allowed', changesSummary: `isActive:${target.isActive}->${nextActive}` }
              ),
            }
          : prev
      );

      if (firebaseSyncStats.isAdmin) {
        const emp = db.employees.find((e) => e.id === target.employeeId) || null;
        void trackCloudWrite(
          { dedupeKey: `users:${updatedTarget.id}`, opType: 'user', collection: 'users', entityId: updatedTarget.id },
          () =>
            syncUserAccountToFirestore(updatedTarget, emp, {
              syncAdminMarker: Boolean(updatedTarget.firebaseUid),
            })
        );
      }

      return {
        ok: true,
        messageAr: nextActive
          ? `تم تفعيل الحساب (${target.username}) بنجاح.`
          : `تم تعطيل الحساب (${target.username}).`,
        messageEn: nextActive
          ? `Account (${target.username}) enabled.`
          : `Account (${target.username}) disabled.`,
      };
    },
    [
      db,
      currentUser,
      firebaseUser,
      firebaseSyncStats.isAdmin,
      appendAudit,
      hasPermission,
      hrCapabilities.canSuspendAccount,
      recordSecurityAudit,
      trackCloudWrite,
    ]
  );

  const toggleUserLock = useCallback(
    (userId: string): ActionResult => {
      if (!db) return { ok: false, messageAr: 'غير جاهز', messageEn: 'Not ready' };
      if (!hasPermission('accounts', 'edit')) {
        return { ok: false, messageAr: 'ليست لديك صلاحية قفل الحسابات.', messageEn: 'Permission denied.' };
      }
      const target = db.users.find((u) => u.id === userId);
      if (!target) {
        return { ok: false, messageAr: 'الحساب غير موجود.', messageEn: 'Account not found.' };
      }
      if (!target.isLocked && currentUser && target.id === currentUser.id) {
        return {
          ok: false,
          messageAr: 'لا يمكنك قفل حسابك النشط حالياً.',
          messageEn: 'You cannot lock your currently signed-in account.',
        };
      }
      const otherActiveAdmins = db.users.filter(
        (u) => u.id !== target.id && u.roleCode === 'super_admin' && u.isActive && !u.isLocked
      );
      if (!target.isLocked && target.roleCode === 'super_admin' && otherActiveAdmins.length === 0) {
        return {
          ok: false,
          messageAr: 'لا يمكن قفل آخر حساب مدير نظام نشط في المنظومة.',
          messageEn: 'Cannot lock the last active Super Admin account.',
        };
      }

      const nextLocked = !target.isLocked;
      const nowIso = new Date().toISOString();
      const updatedTarget: UserAccount = {
        ...target,
        isLocked: nextLocked,
        ...(!nextLocked ? { unlockedAt: nowIso } : {}),
        pendingCloudSync: !(firebaseUser && firebaseSyncStats.isAdmin),
      };

      setDb((prev) =>
        prev
          ? {
              ...prev,
              users: prev.users.map((u) => (u.id === userId ? updatedTarget : u)),
              auditLogs: appendAudit(
                prev,
                currentUser,
                'TOGGLE_USER_LOCK',
                'users',
                userId,
                nextLocked ? `قفل الحساب أمنياً (${target.username})` : `فك قفل الحساب (${target.username})`,
                nextLocked ? `Locked account (${target.username})` : `Unlocked account (${target.username})`
              ),
            }
          : prev
      );

      if (firebaseSyncStats.isAdmin) {
        const emp = db.employees.find((e) => e.id === target.employeeId) || null;
        void trackCloudWrite(
          { dedupeKey: `users:${updatedTarget.id}`, opType: 'user', collection: 'users', entityId: updatedTarget.id },
          () =>
            syncUserAccountToFirestore(updatedTarget, emp, {
              syncAdminMarker: Boolean(updatedTarget.firebaseUid),
            })
        );
      }

      return {
        ok: true,
        messageAr: nextLocked
          ? `تم قفل الحساب (${target.username}) أمنياً.`
          : `تم فك قفل الحساب (${target.username}) بنجاح.`,
        messageEn: nextLocked
          ? `Account (${target.username}) security-locked.`
          : `Account (${target.username}) unlocked.`,
      };
    },
    [db, currentUser, firebaseUser, firebaseSyncStats.isAdmin, appendAudit, hasPermission, trackCloudWrite]
  );

  const changeUserRole = useCallback(
    (userId: string, roleCode: RoleCode) => {
      if (!hasPermission('accounts', 'edit') || !isFullAuthorityRole(currentUser?.roleCode)) {
        recordSecurityAudit({
          action: 'ACCESS_DENIED_ROLE_CHANGE',
          entity: 'users',
          entityId: userId,
          outcome: 'denied',
          detailsAr: `محاولة تغيير الدور الوظيفي للحساب (${userId}) إلى (${roleCode}) دون صلاحية إدارية`,
          detailsEn: `Unauthorized attempt to change user (${userId}) role to (${roleCode})`,
        });
        return;
      }
      const target = db?.users.find((u) => u.id === userId);
      const canCloudWrite = Boolean(firebaseUser && firebaseSyncStats.isAdmin);
      setDb((prev) =>
        prev
          ? {
              ...prev,
              users: prev.users.map((u) =>
                u.id === userId ? { ...u, roleCode, pendingCloudSync: !canCloudWrite } : u
              ),
              auditLogs: appendAudit(
                prev,
                currentUser,
                'CHANGE_USER_ROLE',
                'users',
                userId,
                `تغيير دور الحساب إلى ${roleCode}`,
                `Changed user role to ${roleCode}`,
                { outcome: 'allowed', changesSummary: `roleCode:${target?.roleCode || '?'}->${roleCode}` }
              ),
            }
          : prev
      );
      if (target && db && (canCloudWrite || firebaseSyncStats.isAdmin)) {
        const updatedTarget: UserAccount = { ...target, roleCode, pendingCloudSync: false };
        const emp = db.employees.find((e) => e.id === target.employeeId) || null;
        void trackCloudWrite(
          { dedupeKey: `users:${updatedTarget.id}`, opType: 'user', collection: 'users', entityId: updatedTarget.id },
          () =>
            syncUserAccountToFirestore(updatedTarget, emp, {
              syncAdminMarker: Boolean(updatedTarget.firebaseUid),
            })
        );
      }
    },
    [
      db,
      currentUser,
      firebaseUser,
      firebaseSyncStats.isAdmin,
      appendAudit,
      hasPermission,
      recordSecurityAudit,
      trackCloudWrite,
    ]
  );

  const setUserPermissionOverride = useCallback(
    (userId: string, module: ModuleKey, action: PermissionAction, effect: OverrideEffect) => {
      const removedIds = (db?.userPermissionOverrides || [])
        .filter((o) => o.userId === userId && o.module === module && o.action === action)
        .map((o) => o.id);
      const createdOverride =
        effect === 'default'
          ? null
          : {
              id: `upo_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
              userId,
              module,
              action,
              effect,
            };

      setDb((prev) => {
        if (!prev) return prev;
        const filtered = prev.userPermissionOverrides.filter(
          (o) => !(o.userId === userId && o.module === module && o.action === action)
        );
        const nextOverrides = createdOverride ? [...filtered, createdOverride] : filtered;
        return {
          ...prev,
          userPermissionOverrides: nextOverrides,
          auditLogs: appendAudit(
            prev,
            currentUser,
            'USER_PERM_OVERRIDE',
            'user_permissions',
            userId,
            `استثناء صلاحية ${module}:${action} -> ${effect}`,
            `Set user permission override ${module}:${action} -> ${effect}`
          ),
        };
      });

      for (const rId of removedIds) {
        void trackCloudWrite(
          {
            dedupeKey: `delete_upo:${rId}`,
            opType: 'role',
            collection: 'user_permission_overrides',
            entityId: rId,
            payload: { action: 'delete' },
          },
          () => deleteUserPermissionOverrideFromFirestore(rId)
        );
      }
      if (createdOverride) {
        void trackCloudWrite(
          {
            dedupeKey: `upo:${createdOverride.id}`,
            opType: 'role',
            collection: 'user_permission_overrides',
            entityId: createdOverride.id,
          },
          () => syncUserPermissionOverrideToFirestore(createdOverride)
        );
      }
    },
    [db, currentUser, appendAudit, trackCloudWrite]
  );

  const createCustomRole = useCallback(
    (params: {
      code: string;
      nameAr: string;
      nameEn: string;
      descriptionAr: string;
      descriptionEn: string;
    }): ActionResult => {
      if (!db) return { ok: false, messageAr: 'غير جاهز', messageEn: 'Not ready' };
      const cleanCode = params.code.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
      if (!cleanCode || db.roles.some((r) => r.code === cleanCode)) {
        return { ok: false, messageAr: 'رمز الدور غير صالح أو موجود مسبقاً.', messageEn: 'Invalid or duplicate role code.' };
      }
      const newRole: Role = {
        id: `role_${Date.now()}`,
        code: cleanCode,
        nameAr: params.nameAr,
        nameEn: params.nameEn,
        descriptionAr: params.descriptionAr,
        descriptionEn: params.descriptionEn,
        isSystem: false,
        permissions: { dashboard: ['view'], profile: ['view', 'edit'] },
      };
      setDb((prev) =>
        prev
          ? {
              ...prev,
              roles: [...prev.roles, newRole],
              auditLogs: appendAudit(
                prev,
                currentUser,
                'CREATE_ROLE',
                'roles',
                newRole.id,
                `إنشاء دور مخصص ${newRole.code}`,
                `Created custom role ${newRole.code}`
              ),
            }
          : prev
      );
      void trackCloudWrite(
        { dedupeKey: `roles:${newRole.id}`, opType: 'role', collection: 'roles', entityId: newRole.id },
        () => syncRoleToFirestore(newRole)
      );
      return { ok: true, messageAr: 'تم إنشاء الدور المخصص.', messageEn: 'Custom role created.' };
    },
    [db, currentUser, appendAudit, trackCloudWrite]
  );

  const toggleRolePermission = useCallback(
    (roleId: string, module: ModuleKey, action: PermissionAction) => {
      const targetRole = db?.roles.find((r) => r.id === roleId);
      let updatedRoleForSync: Role | null = null;
      if (targetRole) {
        const current = targetRole.permissions[module] || [];
        const exists = current.includes(action);
        const updated = exists ? current.filter((a) => a !== action) : [...current, action];
        updatedRoleForSync = {
          ...targetRole,
          permissions: {
            ...targetRole.permissions,
            [module]: updated,
          },
        };
      }
      setDb((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          roles: prev.roles.map((r) => {
            if (r.id !== roleId) return r;
            const current = r.permissions[module] || [];
            const exists = current.includes(action);
            const updated = exists ? current.filter((a) => a !== action) : [...current, action];
            return {
              ...r,
              permissions: {
                ...r.permissions,
                [module]: updated,
              },
            };
          }),
          auditLogs: appendAudit(
            prev,
            currentUser,
            'TOGGLE_ROLE_PERM',
            'role_permissions',
            roleId,
            `تعديل صلاحية ${module}:${action}`,
            `Toggled role permission ${module}:${action}`
          ),
        };
      });
      if (updatedRoleForSync) {
        const syncedRole = updatedRoleForSync;
        void trackCloudWrite(
          { dedupeKey: `roles:${syncedRole.id}`, opType: 'role', collection: 'roles', entityId: syncedRole.id },
          () => syncRoleToFirestore(syncedRole)
        );
      }
    },
    [db, currentUser, appendAudit, trackCloudWrite]
  );

  const sendCustomNotification = useCallback(
    (params: SendNotificationParams): ActionResult => {
      if (!db || !currentUser) {
        return { ok: false, messageAr: 'النظام غير جاهز.', messageEn: 'System not ready.' };
      }
      if (!hasPermission('notifications', 'create')) {
        return {
          ok: false,
          messageAr: 'لا تملك صلاحية إرسال الإشعارات.',
          messageEn: 'You do not have permission to send notifications.',
        };
      }

      const titleAr = params.titleAr.trim();
      const titleEn = (params.titleEn || params.titleAr).trim();
      const bodyAr = params.bodyAr.trim();
      const bodyEn = (params.bodyEn || params.bodyAr).trim();
      if (!titleAr || !bodyAr) {
        return {
          ok: false,
          messageAr: 'يرجى إدخال عنوان الإشعار ونص الرسالة.',
          messageEn: 'Please provide both notification title and message body.',
        };
      }

      let recipients: Employee[] = [];
      let audienceLabelAr = '';
      let audienceLabelEn = '';

      if (params.audienceType === 'individual') {
        const targetId = params.targetEmployeeIds?.[0];
        const emp = targetId ? db.employees.find((e) => e.id === targetId) : undefined;
        if (!emp) {
          return {
            ok: false,
            messageAr: 'يرجى اختيار الموظف المستهدف.',
            messageEn: 'Please select a target employee.',
          };
        }
        recipients = [emp];
        audienceLabelAr = emp.fullNameAr;
        audienceLabelEn = emp.fullNameEn;
      } else if (params.audienceType === 'selected') {
        const idSet = new Set(params.targetEmployeeIds || []);
        recipients = db.employees.filter((e) => idSet.has(e.id));
        audienceLabelAr = `مجموعة مخصصة (${recipients.length} أفراد)`;
        audienceLabelEn = `Custom Group (${recipients.length} personnel)`;
      } else if (params.audienceType === 'department') {
        const dept = db.departments.find((d) => d.id === params.departmentId);
        if (!dept) {
          return {
            ok: false,
            messageAr: 'يرجى اختيار القسم المستهدف.',
            messageEn: 'Please select a target department.',
          };
        }
        recipients = db.employees.filter((e) => e.departmentId === dept.id);
        audienceLabelAr = `قسم: ${dept.nameAr}`;
        audienceLabelEn = `Department: ${dept.nameEn}`;
      } else if (params.audienceType === 'branch') {
        const br = db.branches.find((b) => b.id === params.branchId);
        if (!br) {
          return {
            ok: false,
            messageAr: 'يرجى اختيار الفرع المستهدف.',
            messageEn: 'Please select a target branch.',
          };
        }
        recipients = db.employees.filter((e) => e.branchId === br.id);
        audienceLabelAr = `فرع: ${br.nameAr}`;
        audienceLabelEn = `Branch: ${br.nameEn}`;
      } else if (params.audienceType === 'role') {
        const role = db.roles.find((r) => r.code === params.roleCode);
        if (!role) {
          return {
            ok: false,
            messageAr: 'يرجى اختيار الدور الوظيفي المستهدف.',
            messageEn: 'Please select a target role.',
          };
        }
        const matchedEmployeeIds = new Set(
          db.users.filter((u) => u.roleCode === role.code).map((u) => u.employeeId)
        );
        recipients = db.employees.filter((e) => matchedEmployeeIds.has(e.id));
        audienceLabelAr = `دور: ${role.nameAr}`;
        audienceLabelEn = `Role: ${role.nameEn}`;
      } else {
        recipients = [...db.employees];
        audienceLabelAr = 'تعميم لكافة المنسوبين';
        audienceLabelEn = 'Broadcast to All Personnel';
      }

      if (recipients.length === 0) {
        return {
          ok: false,
          messageAr: 'لا يوجد منسوبون ضمن الفئة المستهدفة المحددة.',
          messageEn: 'No personnel match the selected target audience.',
        };
      }

      const nowIso = new Date().toISOString();
      const batchId = `notif_batch_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const useFcm = (params.viaFcm ?? true) && (db.settings.fcmEnabled ?? true);
      const senderNameAr = currentEmployee?.fullNameAr || currentUser.username;
      const senderNameEn = currentEmployee?.fullNameEn || currentUser.username;
      const langPref = db.settings.defaultLanguage || 'ar';

      const createdItems: NotificationItem[] = recipients.map((emp, idx) => {
        const linkedUser = db.users.find((u) => u.employeeId === emp.id);
        return {
          id: `${batchId}_${idx}_${emp.id}`,
          userId: linkedUser?.firebaseUid || linkedUser?.id || `emp:${emp.id}`,
          employeeId: emp.id,
          senderUserId: currentUser.id,
          senderNameAr,
          senderNameEn,
          audienceType: params.audienceType,
          audienceLabelAr,
          audienceLabelEn,
          batchId,
          viaFcm: useFcm,
          category: params.category,
          titleAr,
          titleEn,
          bodyAr,
          bodyEn,
          isRead: false,
          createdAt: nowIso,
        };
      });

      setDb((prev) =>
        prev
          ? {
              ...prev,
              notifications: [...createdItems, ...prev.notifications].slice(0, 250),
              auditLogs: appendAudit(
                prev,
                currentUser,
                'SEND_NOTIFICATION',
                'notifications',
                batchId,
                `إرسال إشعار (${audienceLabelAr}) إلى ${recipients.length} مستلم: ${titleAr}`,
                `Sent notification (${audienceLabelEn}) to ${recipients.length} recipient(s): ${titleEn}`
              ),
            }
          : prev
      );

      const includesCurrent =
        !currentEmployee || recipients.some((r) => r.id === currentEmployee.id);
      const pushCategory: 'leave_decision' | 'attendance_status' | 'system' =
        params.category === 'attendance'
          ? 'attendance_status'
          : params.category === 'approval'
          ? 'leave_decision'
          : 'system';

      if (useFcm && includesCurrent) {
        setLivePushToast({
          id: createdItems[0].id,
          category: pushCategory,
          titleAr,
          titleEn,
          bodyAr,
          bodyEn,
          statusBadge: params.audienceType === 'individual' ? 'DIRECT' : 'GROUP',
          createdAt: nowIso,
        });

        if (getNotificationPermissionState() === 'granted') {
          void triggerSystemNotification({
            title: langPref === 'en' ? titleEn : titleAr,
            body: langPref === 'en' ? bodyEn : bodyAr,
            tag: batchId,
            data: { category: pushCategory, entityId: batchId },
          });
        }
      }

      for (let i = 0; i < recipients.length; i++) {
        const emp = recipients[i];
        const item = createdItems[i];
        const targetUser = db.users.find(
          (u) =>
            u.employeeId === emp.id ||
            (emp.email && u.email.toLowerCase() === emp.email.toLowerCase())
        );
        void trackCloudWrite(
          {
            dedupeKey: `notifications:${item.id}`,
            opType: 'notification',
            collection: 'notifications',
            entityId: item.id,
          },
          () => syncNotificationToFirestore(item, firebaseUserRef.current?.uid || '')
        );
        if (useFcm) {
          const matchedToken = fcmTokens.find(
            (tk) =>
              tk.isActive &&
              (tk.employeeId === emp.id ||
                tk.employeeNumber.toUpperCase() === emp.employeeNumber.toUpperCase())
          );
          const targetOwnerUid =
            matchedToken?.ownerUid ||
            targetUser?.firebaseUid ||
            sanitizeFirestoreId(targetUser?.id || emp.id);
          if (firebaseUser) {
            void dispatchPushNotificationToFirestore({
              notifId: item.id,
              senderUid: firebaseUser.uid,
              targetOwnerUid,
              targetEmployeeId: emp.id,
              targetEmployeeNumber: emp.employeeNumber,
              category: pushCategory,
              titleAr,
              titleEn,
              bodyAr,
              bodyEn,
              entityId: batchId,
              statusBadge: params.audienceType === 'individual' ? 'DIRECT' : 'BROADCAST',
              fcmDelivered: getNotificationPermissionState() === 'granted',
            }).catch((err) => console.error('Custom notification Firestore dispatch warning:', err));
          }
        }
      }

      return {
        ok: true,
        messageAr:
          recipients.length === 1
            ? `تم إرسال الإشعار الفردي إلى ${recipients[0].fullNameAr} بنجاح.`
            : `تم إرسال الإشعار الجماعي (${audienceLabelAr}) إلى ${recipients.length} مستلم بنجاح.`,
        messageEn:
          recipients.length === 1
            ? `Individual notification sent to ${recipients[0].fullNameEn}.`
            : `Group notification (${audienceLabelEn}) sent to ${recipients.length} recipients.`,
      };
    },
    [db, currentUser, currentEmployee, hasPermission, appendAudit, firebaseUser, fcmTokens, trackCloudWrite]
  );

  const markNotificationRead = useCallback(
    (id: string) => {
      setDb((prev) =>
        prev
          ? {
              ...prev,
              notifications: prev.notifications.map((n) => (n.id === id ? { ...n, isRead: true } : n)),
            }
          : prev
      );
      if (firebaseUser) {
        void markPushNotificationState(id, { isRead: true }).catch(() => {});
      }
      void trackCloudWrite(
        {
          dedupeKey: `notif_read:${id}`,
          opType: 'notification',
          collection: 'notifications',
          entityId: id,
          payload: { action: 'mark_read' },
        },
        () => markNotificationDocReadInFirestore(id)
      );
    },
    [firebaseUser, trackCloudWrite]
  );

  const markAllNotificationsRead = useCallback(() => {
    const unreadVisibleIds = (db?.notifications || [])
      .filter((n) => !n.isRead && isNotificationVisibleToUser(n, currentUser, currentEmployee))
      .map((n) => n.id);
    setDb((prev) =>
      prev
        ? {
            ...prev,
            notifications: prev.notifications.map((n) =>
              isNotificationVisibleToUser(n, currentUser, currentEmployee)
                ? { ...n, isRead: true }
                : n
            ),
          }
        : prev
    );
    for (const nId of unreadVisibleIds) {
      void trackCloudWrite(
        {
          dedupeKey: `notif_read:${nId}`,
          opType: 'notification',
          collection: 'notifications',
          entityId: nId,
          payload: { action: 'mark_read' },
        },
        () => markNotificationDocReadInFirestore(nId)
      );
      if (firebaseUser) {
        void markPushNotificationState(nId, { isRead: true }).catch(() => {});
      }
    }
  }, [db?.notifications, currentUser, currentEmployee, firebaseUser, trackCloudWrite]);

  const updateSettings = useCallback(
    (partial: Partial<SystemSettings>) => {
      const nextSettings: SystemSettings | null = db ? { ...db.settings, ...partial } : null;
      setDb((prev) => {
        if (!prev) return prev;
        const merged = { ...prev.settings, ...partial };
        return {
          ...prev,
          settings: merged,
          auditLogs: appendAudit(
            prev,
            currentUser,
            'UPDATE_SETTINGS',
            'system_settings',
            'global',
            'تحديث إعدادات النظام والسياسات الأمنية',
            'Updated system & security policies'
          ),
        };
      });
      if (nextSettings) {
        void trackCloudWrite(
          {
            dedupeKey: 'system_settings:global',
            opType: 'settings',
            collection: 'system_settings',
            entityId: 'global',
          },
          () => syncSystemSettingsToFirestore(nextSettings, firebaseUserRef.current?.uid || '')
        );
      }
    },
    [db, currentUser, appendAudit, trackCloudWrite]
  );

  // =========================================================================
  // DAILY 3-PERIOD ROLL-CALL, OFFLINE QUEUE, HIERARCHY & BULK EXCEL ENGINE
  // =========================================================================

  const pendingSyncCount = useMemo(
    () => (db?.offlineSyncQueue || []).filter((m) => m.status === 'queued').length,
    [db?.offlineSyncQueue]
  );
  const conflictSyncCount = useMemo(
    () => (db?.offlineSyncQueue || []).filter((m) => m.status === 'conflict').length,
    [db?.offlineSyncQueue]
  );

  const enqueueOfflineMutation = useCallback(
    (
      snapshot: HrmsDatabaseSnapshot,
      mutation: Omit<OfflineRollCallMutation, 'id' | 'createdAt' | 'status'>
    ): OfflineRollCallMutation[] => {
      const queue = snapshot.offlineSyncQueue || [];
      const existingIdx = queue.findIndex(
        (m) => m.dedupeKey === mutation.dedupeKey && m.status === 'queued'
      );
      const entry: OfflineRollCallMutation = {
        ...mutation,
        id: existingIdx >= 0 ? queue[existingIdx].id : `om_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        createdAt: new Date().toISOString(),
        status: 'queued',
      };
      if (existingIdx >= 0) {
        return queue.map((m, i) => (i === existingIdx ? entry : m));
      }
      return [...queue, entry];
    },
    []
  );

  const syncOfflineQueueNow = useCallback(async (): Promise<ActionResult> => {
    if (!db) return { ok: false, messageAr: 'النظام غير جاهز.', messageEn: 'System not ready.' };
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return {
        ok: false,
        messageAr: 'الجهاز غير متصل بالشبكة حالياً؛ ستتم المزامنة تلقائياً عند عودة الاتصال.',
        messageEn: 'Device is offline; changes remain safely queued locally.',
      };
    }

    const queue = (db.offlineSyncQueue || []).filter((m) => m.status === 'queued');
    if (queue.length === 0) {
      return {
        ok: true,
        messageAr: 'كافة السجلات متزامنة ولا توجد مسودات معلقة.',
        messageEn: 'All records are synchronized with no pending items.',
      };
    }

    const updatedQueue = [...(db.offlineSyncQueue || [])];
    const conflictedSessionIds = new Set<string>();
    const syncedSessionIds = new Set<string>();
    let syncedCount = 0;
    let conflictCount = 0;

    for (const mut of queue) {
      let remoteLock: { workflowStatus: RollCallSession['workflowStatus']; lockVersion: number } | null = null;
      if (firebaseUser) {
        remoteLock = await fetchRemoteRollCallSessionLock(mut.sessionId);
      }

      const localSess = (db.rollCallSessions || []).find((s) => s.id === mut.sessionId) || null;
      const serverSession: RollCallSession | null = remoteLock
        ? ({
            ...(localSess || {
              id: mut.sessionId,
              attendanceDate: '',
              period: 'morning',
              siteId: '',
              officerUserId: '',
              officerName: '',
              createdAt: '',
              updatedAt: '',
            }),
            workflowStatus: remoteLock.workflowStatus,
            lockVersion: remoteLock.lockVersion,
          } as RollCallSession)
        : localSess;

      const check = evaluateOfflineMutationConflict({
        mutation: mut,
        serverSession,
        actorRole: currentUser?.roleCode,
      });

      const qIdx = updatedQueue.findIndex((q) => q.id === mut.id);
      if (check.conflict) {
        conflictCount += 1;
        conflictedSessionIds.add(mut.sessionId);
        if (qIdx >= 0) {
          updatedQueue[qIdx] = {
            ...mut,
            status: 'conflict',
            conflictMessageAr: check.reasonAr,
            conflictMessageEn: check.reasonEn,
          };
        }
        continue;
      }

      if (firebaseUser && localSess) {
        await syncRollCallSessionToFirestore(localSess, firebaseUser.uid);
        const sessRecords = (db.rollCallRecords || []).filter((r) => r.sessionId === mut.sessionId);
        for (const r of sessRecords) {
          await syncRollCallRecordToFirestore(r, firebaseUser.uid);
        }
      }

      syncedCount += 1;
      syncedSessionIds.add(mut.sessionId);
      if (qIdx >= 0) {
        updatedQueue[qIdx] = { ...mut, status: 'synced' };
      }
    }

    setDb((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        offlineSyncQueue: updatedQueue.filter((q) => q.status !== 'synced'),
        rollCallSessions: (prev.rollCallSessions || []).map((s) =>
          conflictedSessionIds.has(s.id)
            ? { ...s, syncState: 'conflict' }
            : syncedSessionIds.has(s.id)
            ? { ...s, syncState: 'synced' }
            : s
        ),
        rollCallRecords: (prev.rollCallRecords || []).map((r) =>
          conflictedSessionIds.has(r.sessionId)
            ? { ...r, syncState: 'conflict' }
            : syncedSessionIds.has(r.sessionId)
            ? { ...r, syncState: 'synced' }
            : r
        ),
      };
    });

    if (conflictCount > 0) {
      return {
        ok: false,
        messageAr: `تمت مزامنة ${syncedCount} عمليات، وتم تعليق ${conflictCount} عمليات بسبب تعارض مع كشوف معتمدة/مغلقة.`,
        messageEn: `Synced ${syncedCount} item(s); ${conflictCount} conflict(s) detected against locked/approved sessions.`,
      };
    }

    return {
      ok: true,
      messageAr: `تمت مزامنة ${syncedCount} مسودات بنجاح دون فقدان أو تكرار.`,
      messageEn: `Successfully synchronized ${syncedCount} offline draft(s).`,
    };
  }, [db, firebaseUser, currentUser?.roleCode]);

  const executeQueuedCloudOp = useCallback(async (op: PendingCloudOp): Promise<void> => {
    const snap = dbRef.current;
    const activeFbUser = firebaseUserRef.current || firebaseAuth.currentUser;
    if (!snap || !activeFbUser) {
      throw new Error('المستخدم غير مصادق سحابياً للمزامنة.');
    }
    const uid = activeFbUser.uid;
    const action = typeof op.payload?.action === 'string' ? op.payload.action : '';
    const deletedAt = typeof op.payload?.deletedAt === 'string' ? op.payload.deletedAt : new Date().toISOString();
    const actorUid = typeof op.payload?.actorUid === 'string' ? op.payload.actorUid : uid;
    const actorDisplayName =
      typeof op.payload?.actorDisplayName === 'string'
        ? op.payload.actorDisplayName
        : activeFbUser.email || uid;

    switch (op.collection) {
      case 'employees': {
        if (action === 'soft_delete') {
          await softDeleteEmployeeInFirestore(op.entityId, actorUid, actorDisplayName, deletedAt);
          return;
        }
        if (action === 'restore') {
          await restoreEmployeeInFirestore(op.entityId);
          return;
        }
        const emp = snap.employees.find((e) => e.id === op.entityId);
        if (!emp) return;
        const isUpdate = action === 'update';
        await syncEmployeeToFirestore(emp, uid, isUpdate);
        return;
      }
      case 'branches': {
        if (action === 'soft_delete') {
          await softDeleteBranchInFirestore(op.entityId, actorUid, actorDisplayName, deletedAt);
          return;
        }
        if (action === 'restore') {
          await restoreBranchInFirestore(op.entityId);
          return;
        }
        const br = snap.branches.find((b) => b.id === op.entityId);
        if (br) await syncBranchToFirestore(br);
        return;
      }
      case 'departments': {
        if (action === 'soft_delete') {
          await softDeleteDepartmentInFirestore(op.entityId, actorUid, actorDisplayName, deletedAt);
          return;
        }
        if (action === 'restore') {
          await restoreDepartmentInFirestore(op.entityId);
          return;
        }
        const dept = snap.departments.find((d) => d.id === op.entityId);
        if (dept) await syncDepartmentToFirestore(dept);
        return;
      }
      case 'administrative_units': {
        if (action === 'soft_delete') {
          await softDeleteAdminUnitInFirestore(op.entityId, actorUid, actorDisplayName, deletedAt);
          return;
        }
        if (action === 'restore') {
          await restoreAdminUnitInFirestore(op.entityId);
          return;
        }
        const unit = (snap.administrativeUnits || []).find((u) => u.id === op.entityId);
        if (unit) await syncAdminUnitToFirestore(unit);
        return;
      }
      case 'work_locations': {
        if (action === 'soft_delete') {
          await softDeleteWorkLocationInFirestore(op.entityId, actorUid, actorDisplayName, deletedAt);
          return;
        }
        if (action === 'restore') {
          await restoreWorkLocationInFirestore(op.entityId);
          return;
        }
        const loc = snap.workLocations.find((l) => l.id === op.entityId);
        if (loc) await syncWorkLocationToFirestore(loc, uid, true);
        return;
      }
      case 'attendance_logs': {
        const rec = snap.attendanceRecords.find((r) => r.id === op.entityId);
        if (rec) {
          if (action === 'status_update') {
            await syncAttendanceStatusToFirestore(rec.id, rec.status);
          } else {
            const emp = snap.employees.find((e) => e.id === rec.employeeId);
            if (emp) {
              await syncAttendanceLogToFirestore(rec, emp, uid);
            }
          }
        }
        return;
      }
      case 'shifts': {
        const s = snap.shifts.find((x) => x.id === op.entityId);
        if (s) await syncShiftToFirestore(s);
        return;
      }
      case 'attendance_devices': {
        const d = snap.attendanceDevices.find((x) => x.id === op.entityId);
        if (d) await syncAttendanceDeviceToFirestore(d, uid);
        return;
      }
      case 'approvals': {
        const a = snap.approvals.find((x) => x.id === op.entityId);
        if (a) await syncApprovalToFirestore(a, uid);
        return;
      }
      case 'leave_requests': {
        if (typeof op.payload?.decision === 'string') {
          await syncLeaveDecisionToFirestore(
            op.entityId,
            op.payload.decision as 'approved' | 'rejected',
            typeof op.payload.reviewerId === 'string' ? op.payload.reviewerId : undefined,
            typeof op.payload.reviewedAt === 'string' ? op.payload.reviewedAt : undefined
          );
          return;
        }
        const lr = snap.leaveRequests.find((x) => x.id === op.entityId);
        const emp = lr ? snap.employees.find((e) => e.id === lr.employeeId) || null : null;
        if (lr && emp) await syncLeaveRequestToFirestore(lr, emp, uid);
        return;
      }
      case 'leave_balances': {
        const lb = snap.leaveBalances.find((x) => x.id === op.entityId);
        if (lb) await syncLeaveBalanceToFirestore(lb);
        return;
      }
      case 'holidays': {
        const h = snap.holidays.find((x) => x.id === op.entityId);
        if (h) await syncHolidayToFirestore(h);
        return;
      }
      case 'overtime_requests': {
        const ot = snap.overtimeRequests.find((x) => x.id === op.entityId);
        if (ot) await syncOvertimeRequestToFirestore(ot, uid);
        return;
      }
      case 'advances': {
        const adv = snap.advances.find((x) => x.id === op.entityId);
        if (adv) await syncAdvanceToFirestore(adv, uid);
        return;
      }
      case 'payroll_runs': {
        const pr = snap.payrollRuns.find((x) => x.id === op.entityId);
        if (pr) await syncPayrollRunToFirestore(pr);
        return;
      }
      case 'users': {
        const usr = snap.users.find((x) => x.id === op.entityId);
        if (usr) {
          const emp = snap.employees.find((e) => e.id === usr.employeeId) || null;
          await syncUserAccountToFirestore(usr, emp, { syncAdminMarker: Boolean(usr.firebaseUid) });
        }
        return;
      }
      case 'roles': {
        const r = snap.roles.find((x) => x.id === op.entityId);
        if (r) await syncRoleToFirestore(r);
        return;
      }
      case 'user_permission_overrides': {
        if (action === 'delete') {
          await deleteUserPermissionOverrideFromFirestore(op.entityId);
          return;
        }
        const ov = snap.userPermissionOverrides.find((x) => x.id === op.entityId);
        if (ov) await syncUserPermissionOverrideToFirestore(ov);
        return;
      }
      case 'notifications': {
        if (action === 'mark_read') {
          await markNotificationDocReadInFirestore(op.entityId);
          return;
        }
        const notif = snap.notifications.find((x) => x.id === op.entityId);
        if (notif) await syncNotificationToFirestore(notif, uid);
        return;
      }
      case 'system_settings': {
        await syncSystemSettingsToFirestore(snap.settings, uid);
        return;
      }
      case 'rollcall_sessions': {
        if (action === 'delete') {
          await deleteRollCallSessionFromFirestore(
            op.entityId,
            Array.isArray(op.payload?.recordIds) ? (op.payload.recordIds as string[]) : []
          );
          return;
        }
        const sess = (snap.rollCallSessions || []).find((s) => s.id === op.entityId);
        if (sess) await syncRollCallSessionToFirestore(sess, uid);
        return;
      }
      case 'rollcall_records': {
        if (action === 'delete') {
          await deleteRollCallRecordFromFirestore(op.entityId);
          return;
        }
        const rec = (snap.rollCallRecords || []).find((r) => r.id === op.entityId);
        if (rec) await syncRollCallRecordToFirestore(rec, uid);
        return;
      }
      case 'absence_reasons': {
        const ar = (snap.absenceReasons || []).find((x) => x.id === op.entityId);
        if (ar) await syncAbsenceReasonToFirestore(ar);
        return;
      }
      case 'audit_logs': {
        const aud = snap.auditLogs.find((x) => x.id === op.entityId);
        if (aud) await syncAuditLogToFirestore(aud, uid);
        return;
      }
      default: {
        await syncFullSnapshotToFirestore(snap, uid, { isAdmin: true });
      }
    }
  }, []);

  const retryFailedCloudWrites = useCallback(async (): Promise<ActionResult> => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return {
        ok: false,
        messageAr: 'الجهاز غير متصل بالإنترنت؛ ستتم إعادة المزامنة فور عودة الشبكة.',
        messageEn: 'Device is offline; cloud writes remain queued.',
      };
    }
    const activeFbUser = firebaseUserRef.current || firebaseAuth.currentUser;
    if (!activeFbUser) {
      return {
        ok: false,
        messageAr: 'يرجى تسجيل الدخول سحابياً أولاً لإعادة محاولة الحفظ في السحابة.',
        messageEn: 'Please sign in to Cloud Auth before retrying pending cloud writes.',
      };
    }
    if (pendingCloudOps.length === 0) {
      setLastSyncError(null);
      return {
        ok: true,
        messageAr: 'جميع العمليات متزامنة مع السحابة ولا توجد تعديلات معلقة.',
        messageEn: 'All operations are confirmed in cloud storage.',
      };
    }
    const result = await replayPendingCloudOps(pendingCloudOps, executeQueuedCloudOp);
    setPendingCloudOps(result.remaining);
    setLastSyncError(result.failedCount === 0 ? null : result.lastError);
    if (result.failedCount > 0) {
      return {
        ok: false,
        messageAr: `نجحت مزامنة (${result.succeededCount}) وبقي (${result.failedCount}) تعذّر حفظه: ${result.lastError || ''}`,
        messageEn: `Synced ${result.succeededCount}; ${result.failedCount} failed: ${result.lastError || ''}`,
      };
    }
    return {
      ok: true,
      messageAr: `تمت إعادة مزامنة وتأكيد (${result.succeededCount}) عملية في السحابة بنجاح.`,
      messageEn: `Replayed and confirmed ${result.succeededCount} cloud operation(s).`,
    };
  }, [pendingCloudOps, executeQueuedCloudOp]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void syncOfflineQueueNow();
      void retryFailedCloudWrites();
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [syncOfflineQueueNow, retryFailedCloudWrites]);

  useEffect(() => {
    if (firebaseUser && isOnline && pendingCloudOps.length > 0) {
      void retryFailedCloudWrites();
    }
  }, [firebaseUser?.uid, isOnline]);

  const createRollCallSession = useCallback(
    (params: {
      attendanceDate: string;
      period: RollCallPeriod;
      siteId: string;
      departmentId?: string;
      unitId?: string;
      duplicateOverrideReason?: string;
    }): ActionResult => {
      if (!db || !currentUser) {
        return { ok: false, messageAr: 'النظام غير جاهز.', messageEn: 'System not ready.' };
      }
      if (!hasPermission('rollcall_sessions', 'create')) {
        return {
          ok: false,
          messageAr: 'لا تملك صلاحية إنشاء جلسة تحضير.',
          messageEn: 'You do not have permission to create roll-call sessions.',
        };
      }
      if (!params.attendanceDate || !params.siteId) {
        return {
          ok: false,
          messageAr: 'يرجى تحديد التاريخ والموقع الإداري.',
          messageEn: 'Please select attendance date and administrative site.',
        };
      }

      const existingSameKey = (db.rollCallSessions || []).find(
        (s) =>
          s.attendanceDate === params.attendanceDate &&
          s.period === params.period &&
          s.siteId === params.siteId
      );

      let overrideSuffix: string | undefined;
      const overrideReason = (params.duplicateOverrideReason || '').trim();
      if (existingSameKey) {
        if (!canDuplicateSessionOverride(currentUser.roleCode)) {
          return {
            ok: false,
            messageAr: 'توجد جلسة تحضير مسجلة مسبقاً لهذا الموقع والتاريخ والفترة. يمنع إنشاء جلسة مكررة بدون صلاحية إدارية.',
            messageEn: 'A roll-call session already exists for this site, date, and period.',
          };
        }
        if (overrideReason.length < 4) {
          return {
            ok: false,
            messageAr: 'يتطلب فتح جلسة إضافية لنفس الموقع والفترة والتاريخ إدخال مبرر إداري موثق.',
            messageEn: 'Opening an additional session requires a documented administrative reason.',
          };
        }
        overrideSuffix = String(Date.now()).slice(-5);
      }

      const sessionId = buildSessionDeterministicId(
        params.attendanceDate,
        params.period,
        params.siteId,
        overrideSuffix
      );
      const nowIso = new Date().toISOString();
      const actorName = currentEmployee?.fullNameAr || currentUser.username;

      // Load active & leave employees belonging to this site (and optional dept/unit), respecting user scope
      const scopedList = filterScopedEmployees(db.employees, currentUser, currentEmployee).filter(
        (e) => {
          if (e.workLocationId !== params.siteId) return false;
          if (params.departmentId && e.departmentId !== params.departmentId) return false;
          if (params.unitId && e.unitId !== params.unitId) return false;
          return true;
        }
      );

      const offlineNow = typeof navigator !== 'undefined' ? !navigator.onLine : false;

      const createdSession: RollCallSession = {
        id: sessionId,
        attendanceDate: params.attendanceDate,
        period: params.period,
        siteId: params.siteId,
        departmentId: params.departmentId || undefined,
        unitId: params.unitId || undefined,
        workflowStatus: 'DRAFT',
        officerUserId: currentUser.id,
        officerName: actorName,
        ...(overrideReason
          ? { duplicateOverrideReason: overrideReason, duplicateOverrideBy: actorName }
          : {}),
        lockVersion: 1,
        syncState: offlineNow ? 'pending_sync' : 'synced',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const createdRecords: RollCallRecord[] = scopedList.map((emp) => {
        const overlappingLeave = db.leaveRequests.find(
          (l) =>
            l.employeeId === emp.id &&
            l.status === 'approved' &&
            isDateWithinRange(params.attendanceDate, l.startDate, l.endDate)
        );
        const initialStatus: RollCallStatus = overlappingLeave ? 'LEAVE' : 'NOT_RECORDED';
        return {
          id: buildRecordDeterministicId(sessionId, emp.id),
          sessionId,
          employeeId: emp.id,
          employeeNumber: emp.employeeNumber,
          employeeNameAr: emp.fullNameAr,
          employeeNameEn: emp.fullNameEn,
          departmentId: emp.departmentId,
          siteId: emp.workLocationId,
          unitId: emp.unitId,
          attendanceDate: params.attendanceDate,
          period: params.period,
          status: initialStatus,
          notes: overlappingLeave
            ? `إجازة معتمدة (${overlappingLeave.startDate} → ${overlappingLeave.endDate})`
            : undefined,
          recordedByUserId: initialStatus === 'LEAVE' ? currentUser.id : undefined,
          recordedByName: initialStatus === 'LEAVE' ? actorName : undefined,
          recordedAt: initialStatus === 'LEAVE' ? nowIso : undefined,
          approvalStatus: 'pending',
          syncState: offlineNow ? 'pending_sync' : 'synced',
        };
      });

      const sched = getPeriodSchedule(params.period, db.settings.periodSchedules);
      const siteObj = db.workLocations.find((w) => w.id === params.siteId);

      setDb((prev) => {
        if (!prev) return prev;
        const notifItem: NotificationItem = {
          id: `not_rc_new_${Date.now()}`,
          userId: 'all',
          entityId: sessionId,
          category: 'attendance',
          titleAr: `إنشاء كشف ${sched.labelAr} — ${siteObj?.nameAr || params.siteId}`,
          titleEn: `New ${sched.labelEn} Sheet — ${siteObj?.nameEn || params.siteId}`,
          bodyAr: `التاريخ ${params.attendanceDate} · المسؤول: ${actorName} · عدد الأفراد: ${createdRecords.length}`,
          bodyEn: `Date ${params.attendanceDate} · Officer: ${actorName} · Personnel: ${createdRecords.length}`,
          isRead: false,
          createdAt: nowIso,
        };
        const nextQueue = offlineNow
          ? enqueueOfflineMutation(prev, {
              dedupeKey: `CREATE_SESSION:${sessionId}`,
              type: 'CREATE_SESSION',
              sessionId,
              expectedLockVersion: 1,
              payload: { recordCount: createdRecords.length },
            })
          : prev.offlineSyncQueue || [];
        return {
          ...prev,
          rollCallSessions: [createdSession, ...(prev.rollCallSessions || [])],
          rollCallRecords: [...createdRecords, ...(prev.rollCallRecords || [])],
          offlineSyncQueue: nextQueue,
          notifications: [notifItem, ...prev.notifications].slice(0, 250),
          auditLogs: appendAudit(
            prev,
            currentUser,
            overrideReason ? 'CREATE_ROLLCALL_SESSION_OVERRIDE' : 'CREATE_ROLLCALL_SESSION',
            'attendance_sessions',
            sessionId,
            `إنشاء جلسة ${sched.labelAr} لموقع ${siteObj?.nameAr || params.siteId} بتاريخ ${params.attendanceDate} (${createdRecords.length} فرد)${overrideReason ? ` — مبرر الاستثناء: ${overrideReason}` : ''}`,
            `Created ${sched.labelEn} session for ${siteObj?.nameEn || params.siteId} on ${params.attendanceDate} (${createdRecords.length} staff)`
          ),
        };
      });

      if (!offlineNow) {
        void trackCloudWrite(
          {
            dedupeKey: `rollcall_sessions:${createdSession.id}`,
            opType: 'rollcall',
            collection: 'rollcall_sessions',
            entityId: createdSession.id,
          },
          () => syncRollCallSessionToFirestore(createdSession, firebaseUserRef.current?.uid || '')
        );
        for (const r of createdRecords) {
          void trackCloudWrite(
            {
              dedupeKey: `rollcall_records:${r.id}`,
              opType: 'rollcall',
              collection: 'rollcall_records',
              entityId: r.id,
            },
            () => syncRollCallRecordToFirestore(r, firebaseUserRef.current?.uid || '')
          );
        }
      }

      return {
        ok: true,
        messageAr: `تم فتح جلسة ${sched.labelAr} وتحميل ${createdRecords.length} فرداً.`,
        messageEn: `Opened ${sched.labelEn} session with ${createdRecords.length} personnel loaded.`,
        data: createdSession,
      };
    },
    [db, currentUser, currentEmployee, hasPermission, appendAudit, enqueueOfflineMutation, trackCloudWrite]
  );

  const saveRollCallRecordsDraft = useCallback(
    (params: {
      sessionId: string;
      updates: Array<{
        employeeId: string;
        status: RollCallStatus;
        absenceReasonId?: string;
        notes?: string;
        medicalNotes?: string;
      }>;
    }): ActionResult => {
      if (!db || !currentUser) {
        return { ok: false, messageAr: 'النظام غير جاهز.', messageEn: 'System not ready.' };
      }
      const sess = (db.rollCallSessions || []).find((s) => s.id === params.sessionId);
      if (!sess) {
        return { ok: false, messageAr: 'جلسة التحضير غير موجودة.', messageEn: 'Roll-call session not found.' };
      }
      if (sess.workflowStatus === 'APPROVED' || sess.workflowStatus === 'CLOSED') {
        return {
          ok: false,
          messageAr: 'الكشف معتمد أو مغلق نهائياً ولا يسمح بتعديله إلا عبر إجراء التصحيح الاستثنائي الموثق.',
          messageEn: 'Session is approved or closed; modifications require a documented exceptional override.',
        };
      }
      if (
        (sess.workflowStatus === 'SUBMITTED' || sess.workflowStatus === 'UNDER_REVIEW') &&
        !canReviewRollCall(currentUser.roleCode)
      ) {
        return {
          ok: false,
          messageAr: 'الكشف مرسل للمراجعة ولا يمكن تعديله إلا بعد إعادته أو من قبل المراجع.',
          messageEn: 'Session is under review and cannot be edited by the submitter.',
        };
      }

      const nowIso = new Date().toISOString();
      const actorName = currentEmployee?.fullNameAr || currentUser.username;
      const offlineNow = typeof navigator !== 'undefined' ? !navigator.onLine : false;
      const updateMap = new Map(params.updates.map((u) => [u.employeeId, u]));
      const touchedRecords: RollCallRecord[] = [];

      setDb((prev) => {
        if (!prev) return prev;
        const empById = new Map(prev.employees.map((e) => [e.id, e]));
        const nextRecords = (prev.rollCallRecords || []).map((rec) => {
          if (rec.sessionId !== params.sessionId) return rec;
          const emp = empById.get(rec.employeeId);
          const canonicalNo = emp?.employeeNumber || rec.employeeNumber;
          const canonicalAr = emp?.fullNameAr || rec.employeeNameAr;
          const canonicalEn = emp?.fullNameEn || emp?.fullNameAr || rec.employeeNameEn;
          const nameDrifted =
            rec.employeeNumber !== canonicalNo ||
            rec.employeeNameAr !== canonicalAr ||
            rec.employeeNameEn !== canonicalEn;
          const upd = updateMap.get(rec.employeeId);
          if (!upd) {
            if (!nameDrifted) return rec;
            const harmonized: RollCallRecord = {
              ...rec,
              employeeNumber: canonicalNo,
              employeeNameAr: canonicalAr,
              employeeNameEn: canonicalEn,
            };
            touchedRecords.push(harmonized);
            return harmonized;
          }

          const statusChanged = rec.status !== upd.status;
          const notesChanged = (rec.notes || '') !== (upd.notes || '');
          const medChanged = (rec.medicalNotes || '') !== (upd.medicalNotes || '');
          const reasonChanged = (rec.absenceReasonId || '') !== (upd.absenceReasonId || '');

          if (!statusChanged && !notesChanged && !medChanged && !reasonChanged) {
            if (!nameDrifted) return rec;
            const harmonized: RollCallRecord = {
              ...rec,
              employeeNumber: canonicalNo,
              employeeNameAr: canonicalAr,
              employeeNameEn: canonicalEn,
            };
            touchedRecords.push(harmonized);
            return harmonized;
          }

          const revision: RollCallRevision | null =
            rec.status !== 'NOT_RECORDED' && (statusChanged || notesChanged)
              ? {
                  id: `rev_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                  recordId: rec.id,
                  sessionId: rec.sessionId,
                  employeeId: rec.employeeId,
                  oldStatus: rec.status,
                  newStatus: upd.status,
                  oldNotes: rec.notes,
                  newNotes: upd.notes,
                  reason: 'تحديث تحضير المسودة',
                  actorUserId: currentUser.id,
                  actorName,
                  isExceptionalOverride: false,
                  changedAt: nowIso,
                }
              : null;

          const updated: RollCallRecord = {
            ...rec,
            employeeNumber: canonicalNo,
            employeeNameAr: canonicalAr,
            employeeNameEn: canonicalEn,
            status: upd.status,
            absenceReasonId: upd.absenceReasonId || undefined,
            notes: upd.notes?.trim() || undefined,
            medicalNotes: upd.status === 'SICK' ? upd.medicalNotes?.trim() || undefined : undefined,
            recordedByUserId: currentUser.id,
            recordedByName: actorName,
            recordedAt: nowIso,
            syncState: offlineNow ? 'pending_sync' : 'synced',
            revisions: revision ? [revision, ...(rec.revisions || [])] : rec.revisions,
          };
          touchedRecords.push(updated);
          return updated;
        });

        const nextQueue = offlineNow
          ? enqueueOfflineMutation(prev, {
              dedupeKey: `SAVE_RECORDS:${params.sessionId}`,
              type: 'SAVE_RECORDS',
              sessionId: params.sessionId,
              expectedLockVersion: sess.lockVersion,
              payload: { count: params.updates.length },
            })
          : prev.offlineSyncQueue || [];

        return {
          ...prev,
          rollCallSessions: (prev.rollCallSessions || []).map((s) =>
            s.id === params.sessionId
              ? { ...s, updatedAt: nowIso, syncState: offlineNow ? 'pending_sync' : 'synced' }
              : s
          ),
          rollCallRecords: nextRecords,
          offlineSyncQueue: nextQueue,
        };
      });

      if (!offlineNow) {
        for (const r of touchedRecords) {
          void trackCloudWrite(
            {
              dedupeKey: `rollcall_records:${r.id}`,
              opType: 'rollcall',
              collection: 'rollcall_records',
              entityId: r.id,
            },
            () => syncRollCallRecordToFirestore(r, firebaseUserRef.current?.uid || '')
          );
        }
      }

      return {
        ok: true,
        messageAr: offlineNow
          ? 'تم حفظ المسودة محلياً بوضع عدم الاتصال وستتم مزامنتها تلقائياً.'
          : 'تم حفظ بيانات التحضير بنجاح.',
        messageEn: offlineNow
          ? 'Draft saved locally in offline mode and queued for sync.'
          : 'Roll-call draft saved successfully.',
      };
    },
    [db, currentUser, currentEmployee, enqueueOfflineMutation, trackCloudWrite]
  );

  const bulkMarkRollCallStatus = useCallback(
    (params: {
      sessionId: string;
      employeeIds: string[];
      status: RollCallStatus;
      absenceReasonId?: string;
      notes?: string;
    }): ActionResult => {
      if (params.employeeIds.length === 0) {
        return { ok: false, messageAr: 'يرجى تحديد فرد واحد على الأقل.', messageEn: 'Select at least one employee.' };
      }
      return saveRollCallRecordsDraft({
        sessionId: params.sessionId,
        updates: params.employeeIds.map((employeeId) => ({
          employeeId,
          status: params.status,
          absenceReasonId: params.absenceReasonId,
          notes: params.notes,
        })),
      });
    },
    [saveRollCallRecordsDraft]
  );

  const submitRollCallSession = useCallback(
    (sessionId: string): ActionResult => {
      if (!db || !currentUser) {
        return { ok: false, messageAr: 'النظام غير جاهز.', messageEn: 'System not ready.' };
      }
      const sess = (db.rollCallSessions || []).find((s) => s.id === sessionId);
      if (!sess) {
        return { ok: false, messageAr: 'الجلسة غير موجودة.', messageEn: 'Session not found.' };
      }
      if (sess.workflowStatus !== 'DRAFT' && sess.workflowStatus !== 'REJECTED') {
        return {
          ok: false,
          messageAr: 'يمكن إرسال الكشف من حالة مسودة أو مرفوض فقط.',
          messageEn: 'Only DRAFT or REJECTED sessions can be submitted.',
        };
      }

      const recs = (db.rollCallRecords || []).filter((r) => r.sessionId === sessionId);
      const incompleteCount = recs.filter((r) => r.status === 'NOT_RECORDED').length;
      const nowIso = new Date().toISOString();
      const actorName = currentEmployee?.fullNameAr || currentUser.username;
      const sched = getPeriodSchedule(sess.period, db.settings.periodSchedules);
      const siteObj = db.workLocations.find((w) => w.id === sess.siteId);
      const offlineNow = typeof navigator !== 'undefined' ? !navigator.onLine : false;

      const updatedSession: RollCallSession = {
        ...sess,
        workflowStatus: 'SUBMITTED',
        submittedByUserId: currentUser.id,
        submittedByName: actorName,
        submittedAt: nowIso,
        rejectionReason: undefined,
        lockVersion: (sess.lockVersion || 1) + 1,
        syncState: offlineNow ? 'pending_sync' : 'synced',
        updatedAt: nowIso,
      };

      setDb((prev) => {
        if (!prev) return prev;
        const newNotifs: NotificationItem[] = [
          {
            id: `not_rc_sub_${Date.now()}`,
            userId: 'all',
            entityId: sessionId,
            category: 'attendance',
            titleAr: `كشف ${sched.labelAr} بانتظار المراجعة — ${siteObj?.nameAr || sess.siteId}`,
            titleEn: `${sched.labelEn} Submitted for Review`,
            bodyAr: `أرسله ${actorName} بتاريخ ${sess.attendanceDate}${incompleteCount > 0 ? ` · تنبيه: ${incompleteCount} سجلات غير مكتملة` : ' · مكتمل 100%'}`,
            bodyEn: `Submitted by ${actorName} (${sess.attendanceDate})${incompleteCount > 0 ? ` · ${incompleteCount} incomplete records` : ' · 100% complete'}`,
            isRead: false,
            createdAt: nowIso,
          },
        ];
        if (incompleteCount > 0 && (prev.settings.autoRemindIncompleteSessions ?? true)) {
          newNotifs.unshift({
            id: `not_rc_inc_${Date.now()}_w`,
            userId: currentUser.id,
            entityId: sessionId,
            category: 'attendance',
            titleAr: `تنبيه سجلات غير مكتملة (${incompleteCount})`,
            titleEn: `Incomplete Roll-Call Records (${incompleteCount})`,
            bodyAr: `يوجد ${incompleteCount} أفراد بحالة "لم يتم التحضير" في كشف ${sched.labelAr} (${sess.attendanceDate}). لن يتم الاعتماد إلا بعد الإكمال.`,
            bodyEn: `${incompleteCount} personnel remain NOT_RECORDED in ${sched.labelEn} (${sess.attendanceDate}).`,
            isRead: false,
            createdAt: nowIso,
          });
        }

        const nextQueue = offlineNow
          ? enqueueOfflineMutation(prev, {
              dedupeKey: `SUBMIT_SESSION:${sessionId}`,
              type: 'SUBMIT_SESSION',
              sessionId,
              expectedLockVersion: sess.lockVersion || 1,
              payload: { workflowStatus: 'SUBMITTED' },
            })
          : prev.offlineSyncQueue || [];

        return {
          ...prev,
          rollCallSessions: (prev.rollCallSessions || []).map((s) =>
            s.id === sessionId ? updatedSession : s
          ),
          offlineSyncQueue: nextQueue,
          notifications: [...newNotifs, ...prev.notifications].slice(0, 250),
          auditLogs: appendAudit(
            prev,
            currentUser,
            'SUBMIT_ROLLCALL_SESSION',
            'attendance_sessions',
            sessionId,
            `إرسال كشف ${sched.labelAr} (${sess.attendanceDate}) للمراجعة (غير مكتمل: ${incompleteCount})`,
            `Submitted ${sched.labelEn} (${sess.attendanceDate}) for review (${incompleteCount} incomplete)`
          ),
        };
      });

      if (!offlineNow) {
        void trackCloudWrite(
          {
            dedupeKey: `rollcall_sessions:${updatedSession.id}`,
            opType: 'rollcall',
            collection: 'rollcall_sessions',
            entityId: updatedSession.id,
          },
          () => syncRollCallSessionToFirestore(updatedSession, firebaseUserRef.current?.uid || '')
        );
      }

      return {
        ok: true,
        messageAr:
          incompleteCount > 0
            ? `تم إرسال الكشف للمراجعة مع إشعار بوجود ${incompleteCount} سجلات غير مكتملة (ملاحظة: لا يعتمد قبل الإكمال).`
            : 'تم إرسال الكشف مكتمل السجلات للمراجعة والاعتماد.',
        messageEn: 'Roll-call sheet submitted for review.',
      };
    },
    [db, currentUser, currentEmployee, appendAudit, enqueueOfflineMutation, trackCloudWrite]
  );

  const startReviewRollCallSession = useCallback(
    (sessionId: string): ActionResult => {
      if (!db || !currentUser) return { ok: false, messageAr: 'النظام غير جاهز.', messageEn: 'Not ready.' };
      if (!canReviewRollCall(currentUser.roleCode)) {
        return { ok: false, messageAr: 'لا تملك صلاحية المراجعة.', messageEn: 'Review permission denied.' };
      }
      const sess = (db.rollCallSessions || []).find((s) => s.id === sessionId);
      if (!sess || sess.workflowStatus !== 'SUBMITTED') {
        return { ok: false, messageAr: 'الكشف ليس في حالة مرسل للمراجعة.', messageEn: 'Session must be SUBMITTED.' };
      }
      const nowIso = new Date().toISOString();
      const actorName = currentEmployee?.fullNameAr || currentUser.username;
      const updatedSession: RollCallSession = {
        ...sess,
        workflowStatus: 'UNDER_REVIEW',
        reviewedByUserId: currentUser.id,
        reviewedByName: actorName,
        reviewedAt: nowIso,
        lockVersion: (sess.lockVersion || 1) + 1,
        updatedAt: nowIso,
      };
      setDb((prev) =>
        prev
          ? {
              ...prev,
              rollCallSessions: (prev.rollCallSessions || []).map((s) =>
                s.id === sessionId ? updatedSession : s
              ),
              auditLogs: appendAudit(
                prev,
                currentUser,
                'UNDER_REVIEW_ROLLCALL',
                'attendance_sessions',
                sessionId,
                `بدء مراجعة كشف التحضير (${sess.attendanceDate})`,
                `Started review on roll-call session (${sess.attendanceDate})`
              ),
            }
          : prev
      );
      void trackCloudWrite(
        {
          dedupeKey: `rollcall_sessions:${updatedSession.id}`,
          opType: 'rollcall',
          collection: 'rollcall_sessions',
          entityId: updatedSession.id,
        },
        () => syncRollCallSessionToFirestore(updatedSession, firebaseUserRef.current?.uid || '')
      );
      return { ok: true, messageAr: 'الكشف الآن قيد المراجعة.', messageEn: 'Session marked UNDER_REVIEW.' };
    },
    [db, currentUser, currentEmployee, appendAudit, trackCloudWrite]
  );

  const approveRollCallSession = useCallback(
    (sessionId: string): ActionResult => {
      if (!db || !currentUser) return { ok: false, messageAr: 'النظام غير جاهز.', messageEn: 'Not ready.' };
      if (!canApproveOrCloseRollCall(currentUser.roleCode)) {
        return {
          ok: false,
          messageAr: 'صلاحية الاعتماد محصورة بمدير الصلاحية أو المعسكر أو الموارد البشرية.',
          messageEn: 'Approval requires Camp/HR/Department Manager authority.',
        };
      }
      const sess = (db.rollCallSessions || []).find((s) => s.id === sessionId);
      if (!sess) return { ok: false, messageAr: 'الكشف غير موجود.', messageEn: 'Session not found.' };
      if (sess.workflowStatus === 'APPROVED' || sess.workflowStatus === 'CLOSED') {
        return { ok: false, messageAr: 'الكشف معتمد بالفعل.', messageEn: 'Session is already approved.' };
      }

      const recs = (db.rollCallRecords || []).filter((r) => r.sessionId === sessionId);
      const validation = validateSessionApproval(recs);
      if (!validation.ok) {
        return {
          ok: false,
          messageAr:
            recs.length === 0
              ? 'لا يمكن اعتماد كشف فارغ بدون أفراد.'
              : `لا يمكن اعتماد الكشف لوجود ${validation.incompleteCount} سجلات بحالة "لم يتم التحضير". يجب إكمال جميع السجلات أولاً (ولا تتحول تلقائياً إلى غياب).`,
          messageEn: `Cannot approve sheet with ${validation.incompleteCount} NOT_RECORDED records.`,
        };
      }

      const nowIso = new Date().toISOString();
      const actorName = currentEmployee?.fullNameAr || currentUser.username;
      const sched = getPeriodSchedule(sess.period, db.settings.periodSchedules);
      const siteObj = db.workLocations.find((w) => w.id === sess.siteId);

      const updatedSession: RollCallSession = {
        ...sess,
        workflowStatus: 'APPROVED',
        approvedByUserId: currentUser.id,
        approvedByName: actorName,
        approvedAt: nowIso,
        lockVersion: (sess.lockVersion || 1) + 1,
        updatedAt: nowIso,
      };
      const updatedRecords: RollCallRecord[] = [];

      setDb((prev) => {
        if (!prev) return prev;
        const nextRecs = (prev.rollCallRecords || []).map((r) => {
          if (r.sessionId !== sessionId) return r;
          const up = { ...r, approvalStatus: 'approved' as const };
          updatedRecords.push(up);
          return up;
        });
        const notif: NotificationItem = {
          id: `not_rc_app_${Date.now()}`,
          userId: 'all',
          entityId: sessionId,
          category: 'approval',
          titleAr: `تم اعتماد كشف ${sched.labelAr} — ${siteObj?.nameAr || sess.siteId}`,
          titleEn: `${sched.labelEn} Approved`,
          bodyAr: `اعتمده ${actorName} بتاريخ ${sess.attendanceDate} (مكتمل ${recs.length}/${recs.length}).`,
          bodyEn: `Approved by ${actorName} for ${sess.attendanceDate}.`,
          isRead: false,
          createdAt: nowIso,
        };
        return {
          ...prev,
          rollCallSessions: (prev.rollCallSessions || []).map((s) =>
            s.id === sessionId ? updatedSession : s
          ),
          rollCallRecords: nextRecs,
          notifications: [notif, ...prev.notifications].slice(0, 250),
          auditLogs: appendAudit(
            prev,
            currentUser,
            'APPROVE_ROLLCALL_SESSION',
            'attendance_sessions',
            sessionId,
            `اعتماد كشف ${sched.labelAr} (${sess.attendanceDate})`,
            `Approved ${sched.labelEn} (${sess.attendanceDate})`
          ),
        };
      });

      void trackCloudWrite(
        {
          dedupeKey: `rollcall_sessions:${updatedSession.id}`,
          opType: 'rollcall',
          collection: 'rollcall_sessions',
          entityId: updatedSession.id,
        },
        () => syncRollCallSessionToFirestore(updatedSession, firebaseUserRef.current?.uid || '')
      );
      for (const r of updatedRecords) {
        void trackCloudWrite(
          {
            dedupeKey: `rollcall_records:${r.id}`,
            opType: 'rollcall',
            collection: 'rollcall_records',
            entityId: r.id,
          },
          () => syncRollCallRecordToFirestore(r, firebaseUserRef.current?.uid || '')
        );
      }

      const officerUser = db.users.find(
        (u) => u.id === sess.officerUserId || u.firebaseUid === sess.officerUserId
      );
      if (officerUser?.employeeId) {
        dispatchEmployeePushAlert({
          targetEmployeeId: officerUser.employeeId,
          category: 'attendance_status',
          titleAr: `اعتماد كشف ${sched.labelAr} — ${siteObj?.nameAr || sess.siteId}`,
          titleEn: `${sched.labelEn} Approved`,
          bodyAr: `اعتمده ${actorName} بتاريخ ${sess.attendanceDate} (مكتمل ${recs.length}/${recs.length}).`,
          bodyEn: `Approved by ${actorName} for ${sess.attendanceDate}.`,
          entityId: sessionId,
          statusBadge: 'APPROVED',
        });
      }

      return {
        ok: true,
        messageAr: 'تم اعتماد كشف التحضير رسمياً.',
        messageEn: 'Roll-call session officially approved.',
      };
    },
    [db, currentUser, currentEmployee, appendAudit, dispatchEmployeePushAlert, trackCloudWrite]
  );

  const rejectRollCallSession = useCallback(
    (sessionId: string, reason: string): ActionResult => {
      if (!db || !currentUser) return { ok: false, messageAr: 'النظام غير جاهز.', messageEn: 'Not ready.' };
      if (!canReviewRollCall(currentUser.roleCode)) {
        return { ok: false, messageAr: 'لا تملك صلاحية الرفض والمراجعة.', messageEn: 'Reject permission denied.' };
      }
      const cleanReason = reason.trim();
      if (cleanReason.length < 3) {
        return { ok: false, messageAr: 'يجب ذكر سبب الرفض بوضوح.', messageEn: 'A rejection reason is required.' };
      }
      const sess = (db.rollCallSessions || []).find((s) => s.id === sessionId);
      if (!sess) return { ok: false, messageAr: 'الجلسة غير موجودة.', messageEn: 'Session not found.' };
      if (sess.workflowStatus === 'CLOSED') {
        return { ok: false, messageAr: 'الكشف مغلق نهائياً.', messageEn: 'Session is already closed.' };
      }

      const nowIso = new Date().toISOString();
      const actorName = currentEmployee?.fullNameAr || currentUser.username;
      const sched = getPeriodSchedule(sess.period, db.settings.periodSchedules);

      const updatedSession: RollCallSession = {
        ...sess,
        workflowStatus: 'REJECTED',
        reviewedByUserId: currentUser.id,
        reviewedByName: actorName,
        reviewedAt: nowIso,
        rejectionReason: cleanReason,
        lockVersion: (sess.lockVersion || 1) + 1,
        updatedAt: nowIso,
      };

      setDb((prev) => {
        if (!prev) return prev;
        const notif: NotificationItem = {
          id: `not_rc_rej_${Date.now()}`,
          userId: sess.officerUserId || 'all',
          entityId: sessionId,
          category: 'approval',
          titleAr: `تم رفض وإعادة كشف ${sched.labelAr} (${sess.attendanceDate})`,
          titleEn: `${sched.labelEn} Rejected & Returned`,
          bodyAr: `السبب: ${cleanReason} — المراجع: ${actorName}`,
          bodyEn: `Reason: ${cleanReason} — Reviewer: ${actorName}`,
          isRead: false,
          createdAt: nowIso,
        };
        return {
          ...prev,
          rollCallSessions: (prev.rollCallSessions || []).map((s) =>
            s.id === sessionId ? updatedSession : s
          ),
          rollCallRecords: (prev.rollCallRecords || []).map((r) =>
            r.sessionId === sessionId ? { ...r, approvalStatus: 'rejected' as const } : r
          ),
          notifications: [notif, ...prev.notifications].slice(0, 250),
          auditLogs: appendAudit(
            prev,
            currentUser,
            'REJECT_ROLLCALL_SESSION',
            'attendance_sessions',
            sessionId,
            `رفض كشف ${sched.labelAr} (${sess.attendanceDate}) — السبب: ${cleanReason}`,
            `Rejected ${sched.labelEn} (${sess.attendanceDate}) — ${cleanReason}`
          ),
        };
      });

      void trackCloudWrite(
        {
          dedupeKey: `rollcall_sessions:${updatedSession.id}`,
          opType: 'rollcall',
          collection: 'rollcall_sessions',
          entityId: updatedSession.id,
        },
        () => syncRollCallSessionToFirestore(updatedSession, firebaseUserRef.current?.uid || '')
      );

      const officerUser = db.users.find(
        (u) => u.id === sess.officerUserId || u.firebaseUid === sess.officerUserId
      );
      if (officerUser?.employeeId) {
        dispatchEmployeePushAlert({
          targetEmployeeId: officerUser.employeeId,
          category: 'attendance_status',
          titleAr: `إعادة كشف ${sched.labelAr} (${sess.attendanceDate})`,
          titleEn: `${sched.labelEn} Rejected & Returned`,
          bodyAr: `السبب: ${cleanReason} — المراجع: ${actorName}`,
          bodyEn: `Reason: ${cleanReason} — Reviewer: ${actorName}`,
          entityId: sessionId,
          statusBadge: 'REJECTED',
        });
      }

      return {
        ok: true,
        messageAr: 'تم رفض الكشف وإعادته لمسؤول التحضير مع توثيق السبب وإشعاره.',
        messageEn: 'Session rejected and returned with reason notification.',
      };
    },
    [db, currentUser, currentEmployee, appendAudit, dispatchEmployeePushAlert, trackCloudWrite]
  );

  const closeRollCallSession = useCallback(
    (sessionId: string): ActionResult => {
      if (!db || !currentUser) return { ok: false, messageAr: 'النظام غير جاهز.', messageEn: 'Not ready.' };
      if (!canApproveOrCloseRollCall(currentUser.roleCode)) {
        return { ok: false, messageAr: 'لا تملك صلاحية إغلاق الكشف.', messageEn: 'Permission denied.' };
      }
      const sess = (db.rollCallSessions || []).find((s) => s.id === sessionId);
      if (!sess) return { ok: false, messageAr: 'الجلسة غير موجودة.', messageEn: 'Session not found.' };
      if (sess.workflowStatus !== 'APPROVED') {
        return {
          ok: false,
          messageAr: 'يجب اعتماد الكشف أولاً قبل الإغلاق النهائي.',
          messageEn: 'Session must be APPROVED before closing.',
        };
      }
      const nowIso = new Date().toISOString();
      const actorName = currentEmployee?.fullNameAr || currentUser.username;
      const updatedSession: RollCallSession = {
        ...sess,
        workflowStatus: 'CLOSED',
        closedByUserId: currentUser.id,
        closedByName: actorName,
        closedAt: nowIso,
        lockVersion: (sess.lockVersion || 1) + 1,
        updatedAt: nowIso,
      };
      setDb((prev) =>
        prev
          ? {
              ...prev,
              rollCallSessions: (prev.rollCallSessions || []).map((s) =>
                s.id === sessionId ? updatedSession : s
              ),
              auditLogs: appendAudit(
                prev,
                currentUser,
                'CLOSE_ROLLCALL_SESSION',
                'attendance_sessions',
                sessionId,
                `إغلاق وتأمين كشف التحضير (${sess.attendanceDate}) نهائياً`,
                `Closed & locked roll-call session (${sess.attendanceDate})`
              ),
            }
          : prev
      );
      void trackCloudWrite(
        {
          dedupeKey: `rollcall_sessions:${updatedSession.id}`,
          opType: 'rollcall',
          collection: 'rollcall_sessions',
          entityId: updatedSession.id,
        },
        () => syncRollCallSessionToFirestore(updatedSession, firebaseUserRef.current?.uid || '')
      );
      return { ok: true, messageAr: 'تم إغلاق الكشف وتأمينه ضد التعديل المباشر.', messageEn: 'Session closed & locked.' };
    },
    [db, currentUser, currentEmployee, appendAudit, trackCloudWrite]
  );

  const exceptionalEditClosedRecord = useCallback(
    (params: {
      recordId: string;
      newStatus: RollCallStatus;
      newNotes?: string;
      newMedicalNotes?: string;
      absenceReasonId?: string;
      reason: string;
    }): ActionResult => {
      if (!db || !currentUser) return { ok: false, messageAr: 'النظام غير جاهز.', messageEn: 'Not ready.' };
      if (!canExceptionalOverride(currentUser.roleCode)) {
        return {
          ok: false,
          messageAr: 'التصحيح الاستثنائي بعد الاعتماد/الإغلاق مقتصر على مدير النظام أو مدير المعسكر أو الموارد البشرية.',
          messageEn: 'Exceptional post-close correction requires senior authority.',
        };
      }
      const cleanReason = params.reason.trim();
      if (cleanReason.length < 4) {
        return {
          ok: false,
          messageAr: 'يجب توثيق مبرر التصحيح الاستثنائي.',
          messageEn: 'A documented correction reason is required.',
        };
      }
      const rec = (db.rollCallRecords || []).find((r) => r.id === params.recordId);
      if (!rec) return { ok: false, messageAr: 'السجل غير موجود.', messageEn: 'Record not found.' };
      const emp = db.employees.find((e) => e.id === rec.employeeId);
      const canonicalNo = emp?.employeeNumber || rec.employeeNumber;
      const canonicalNameAr = emp?.fullNameAr || rec.employeeNameAr;
      const canonicalNameEn = emp?.fullNameEn || emp?.fullNameAr || rec.employeeNameEn;

      const nowIso = new Date().toISOString();
      const actorName = currentEmployee?.fullNameAr || currentUser.username;
      const revision: RollCallRevision = {
        id: `rev_exc_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        recordId: rec.id,
        sessionId: rec.sessionId,
        employeeId: rec.employeeId,
        oldStatus: rec.status,
        newStatus: params.newStatus,
        oldNotes: rec.notes,
        newNotes: params.newNotes?.trim() || undefined,
        reason: cleanReason,
        actorUserId: currentUser.id,
        actorName,
        isExceptionalOverride: true,
        changedAt: nowIso,
      };
      const updatedRecord: RollCallRecord = {
        ...rec,
        employeeNumber: canonicalNo,
        employeeNameAr: canonicalNameAr,
        employeeNameEn: canonicalNameEn,
        status: params.newStatus,
        absenceReasonId: params.absenceReasonId || undefined,
        notes: params.newNotes?.trim() || undefined,
        medicalNotes: params.newStatus === 'SICK' ? params.newMedicalNotes?.trim() || undefined : undefined,
        recordedByUserId: currentUser.id,
        recordedByName: actorName,
        recordedAt: nowIso,
        revisions: [revision, ...(rec.revisions || [])],
      };
      let createdAuditForSync: AuditLogEntry | null = null;

      setDb((prev) => {
        if (!prev) return prev;
        const notif: NotificationItem = {
          id: `not_rc_exc_${Date.now()}`,
          userId: 'all',
          employeeId: rec.employeeId,
          entityId: rec.sessionId,
          category: 'attendance',
          titleAr: `تصحيح استثنائي لسجل تحضير: ${canonicalNameAr}`,
          titleEn: `Exceptional Roll-Call Override: ${canonicalNameEn}`,
          bodyAr: `من ${rec.status} إلى ${params.newStatus} — المنفذ: ${actorName} — المبرر: ${cleanReason}`,
          bodyEn: `${rec.status} -> ${params.newStatus} by ${actorName} — ${cleanReason}`,
          isRead: false,
          createdAt: nowIso,
        };
        const auditNext = appendAudit(
          prev,
          currentUser,
          'EXCEPTIONAL_ROLLCALL_EDIT',
          'attendance_records',
          rec.id,
          `تعديل استثنائي لسجل ${canonicalNameAr} (${rec.attendanceDate}): ${rec.status} -> ${params.newStatus} | السبب: ${cleanReason}`,
          `Exceptional override for ${canonicalNameEn} (${rec.attendanceDate}): ${rec.status} -> ${params.newStatus} | ${cleanReason}`
        );
        createdAuditForSync = auditNext[0] || null;
        return {
          ...prev,
          rollCallRecords: (prev.rollCallRecords || []).map((r) =>
            r.id === rec.id ? updatedRecord : r
          ),
          notifications: [notif, ...prev.notifications].slice(0, 250),
          auditLogs: auditNext,
        };
      });

      if (createdAuditForSync) {
        const audItem = createdAuditForSync as AuditLogEntry;
        void trackCloudWrite(
          { dedupeKey: `audit_logs:${audItem.id}`, opType: 'audit', collection: 'audit_logs', entityId: audItem.id },
          () => syncAuditLogToFirestore(audItem, firebaseUserRef.current?.uid || '')
        );
      }
      void trackCloudWrite(
        {
          dedupeKey: `rollcall_records:${updatedRecord.id}`,
          opType: 'rollcall',
          collection: 'rollcall_records',
          entityId: updatedRecord.id,
        },
        () => syncRollCallRecordToFirestore(updatedRecord, firebaseUserRef.current?.uid || '')
      );

      return {
        ok: true,
        messageAr: 'تم تنفيذ التصحيح الاستثنائي وتوثيق القيمة القديمة والجديدة في سجل التدقيق.',
        messageEn: 'Exceptional override applied and logged in audit trail.',
      };
    },
    [db, currentUser, currentEmployee, appendAudit, trackCloudWrite]
  );

  const syncSessionPersonnelFromEmployees = useCallback(
    (sessionId: string): ActionResult => {
      if (!db || !currentUser) return { ok: false, messageAr: 'النظام غير جاهز.', messageEn: 'Not ready.' };
      if (!hasPermission('rollcall_sessions', 'edit') && !hasPermission('employees', 'view')) {
        return { ok: false, messageAr: 'ليست لديك صلاحية مزامنة كشف التحضير.', messageEn: 'Permission denied.' };
      }
      const sess = (db.rollCallSessions || []).find((s) => s.id === sessionId);
      if (!sess) return { ok: false, messageAr: 'جلسة التحضير غير موجودة.', messageEn: 'Session not found.' };
      if (sess.workflowStatus === 'APPROVED' || sess.workflowStatus === 'CLOSED') {
        return {
          ok: false,
          messageAr: 'الكشف معتمد أو مغلق نهائياً ولا يمكن إضافة أو تغيير قائمته.',
          messageEn: 'Session is approved/closed and cannot be modified.',
        };
      }

      const scopedEmployees = filterScopedEmployees(db.employees, currentUser, currentEmployee).filter(
        (e) => {
          if (e.workLocationId !== sess.siteId) return false;
          if (sess.departmentId && e.departmentId !== sess.departmentId) return false;
          if (sess.unitId && e.unitId !== sess.unitId) return false;
          return true;
        }
      );

      const empById = new Map(db.employees.map((e) => [e.id, e]));
      const existingInSession = new Set(
        (db.rollCallRecords || []).filter((r) => r.sessionId === sessionId).map((r) => r.employeeId)
      );
      const actorName = currentEmployee?.fullNameAr || currentUser.username;
      const nowIso = new Date().toISOString();
      const addedRecords: RollCallRecord[] = [];
      const syncedRecords: RollCallRecord[] = [];
      let updatedCount = 0;

      for (const emp of scopedEmployees) {
        if (existingInSession.has(emp.id)) continue;
        const overlappingLeave = db.leaveRequests.find(
          (l) =>
            l.employeeId === emp.id &&
            l.status === 'approved' &&
            isDateWithinRange(sess.attendanceDate, l.startDate, l.endDate)
        );
        const initialStatus: RollCallStatus = overlappingLeave ? 'LEAVE' : 'NOT_RECORDED';
        const rec: RollCallRecord = {
          id: buildRecordDeterministicId(sessionId, emp.id),
          sessionId,
          employeeId: emp.id,
          employeeNumber: emp.employeeNumber,
          employeeNameAr: emp.fullNameAr,
          employeeNameEn: emp.fullNameEn,
          departmentId: emp.departmentId,
          siteId: emp.workLocationId,
          unitId: emp.unitId,
          attendanceDate: sess.attendanceDate,
          period: sess.period,
          status: initialStatus,
          notes: overlappingLeave
            ? `إجازة معتمدة (${overlappingLeave.startDate} → ${overlappingLeave.endDate})`
            : undefined,
          recordedByUserId: initialStatus === 'LEAVE' ? currentUser.id : undefined,
          recordedByName: initialStatus === 'LEAVE' ? actorName : undefined,
          recordedAt: initialStatus === 'LEAVE' ? nowIso : undefined,
          approvalStatus: 'pending',
          syncState: 'synced',
        };
        addedRecords.push(rec);
        syncedRecords.push(rec);
      }

      setDb((prev) => {
        if (!prev) return prev;
        const refreshedExisting = (prev.rollCallRecords || []).map((rec) => {
          if (rec.sessionId !== sessionId) return rec;
          const emp = empById.get(rec.employeeId);
          if (!emp) return rec;
          const dirty =
            rec.employeeNumber !== emp.employeeNumber ||
            rec.employeeNameAr !== emp.fullNameAr ||
            rec.employeeNameEn !== emp.fullNameEn ||
            rec.departmentId !== emp.departmentId ||
            rec.siteId !== emp.workLocationId ||
            rec.unitId !== emp.unitId;
          if (!dirty) return rec;
          updatedCount += 1;
          const up: RollCallRecord = {
            ...rec,
            employeeNumber: emp.employeeNumber,
            employeeNameAr: emp.fullNameAr,
            employeeNameEn: emp.fullNameEn,
            departmentId: emp.departmentId,
            siteId: emp.workLocationId,
            unitId: emp.unitId,
          };
          syncedRecords.push(up);
          return up;
        });

        return {
          ...prev,
          rollCallSessions: (prev.rollCallSessions || []).map((s) =>
            s.id === sessionId ? { ...s, updatedAt: nowIso } : s
          ),
          rollCallRecords: [...addedRecords, ...refreshedExisting],
          auditLogs: appendAudit(
            prev,
            currentUser,
            'SYNC_ROLLCALL_PERSONNEL',
            'attendance_sessions',
            sessionId,
            `مزامنة قاعدة الأفراد مع كشف التحضير (${sess.attendanceDate}): أُضيف ${addedRecords.length} وتُحدِّث ${updatedCount}`,
            `Synced personnel DB into sheet (${sess.attendanceDate}): added ${addedRecords.length}, updated ${updatedCount}`
          ),
        };
      });

      for (const r of syncedRecords) {
        void trackCloudWrite(
          {
            dedupeKey: `rollcall_records:${r.id}`,
            opType: 'rollcall',
            collection: 'rollcall_records',
            entityId: r.id,
          },
          () => syncRollCallRecordToFirestore(r, firebaseUserRef.current?.uid || '')
        );
      }

      return {
        ok: true,
        messageAr:
          addedRecords.length === 0 && updatedCount === 0
            ? 'قائمة الكشف محدثة بالكامل ومطابقة لقاعدة بيانات الأفراد.'
            : `تمت المزامنة مع قاعدة الأفراد: أُضيف (${addedRecords.length}) فرد وتُحدِّث (${updatedCount}) سجل.`,
        messageEn:
          addedRecords.length === 0 && updatedCount === 0
            ? 'Sheet personnel list is already up to date with the central database.'
            : `Synced with personnel DB: added ${addedRecords.length}, updated ${updatedCount} records.`,
      };
    },
    [db, currentUser, currentEmployee, hasPermission, appendAudit, trackCloudWrite]
  );

  const removeRecordFromDraftSession = useCallback(
    (sessionId: string, employeeId: string): ActionResult => {
      if (!db || !currentUser) return { ok: false, messageAr: 'غير جاهز', messageEn: 'Not ready' };
      if (!hasPermission('rollcall_sessions', 'delete') && !hasPermission('rollcall_sessions', 'edit')) {
        return { ok: false, messageAr: 'ليست لديك صلاحية إزالة أفراد من كشف التحضير.', messageEn: 'Permission denied.' };
      }
      const sess = (db.rollCallSessions || []).find((s) => s.id === sessionId);
      if (!sess) return { ok: false, messageAr: 'الجلسة غير موجودة.', messageEn: 'Session not found.' };
      if (sess.workflowStatus !== 'DRAFT' && sess.workflowStatus !== 'REJECTED') {
        return {
          ok: false,
          messageAr: 'لا يمكن حذف صف من كشف مرسل أو معتمد أو مغلق.',
          messageEn: 'Cannot remove records from submitted, approved, or closed sheets.',
        };
      }
      const targetRec = (db.rollCallRecords || []).find(
        (r) => r.sessionId === sessionId && r.employeeId === employeeId
      );
      if (!targetRec) {
        return { ok: false, messageAr: 'السجل غير موجود بالكشف.', messageEn: 'Record not found in sheet.' };
      }

      setDb((prev) =>
        prev
          ? {
              ...prev,
              rollCallRecords: (prev.rollCallRecords || []).filter((r) => r.id !== targetRec.id),
              auditLogs: appendAudit(
                prev,
                currentUser,
                'REMOVE_ROLLCALL_RECORD',
                'attendance_records',
                targetRec.id,
                `إزالة ${targetRec.employeeNameAr} (${targetRec.employeeNumber}) من مسودة كشف ${sess.attendanceDate}`,
                `Removed ${targetRec.employeeNameEn} (${targetRec.employeeNumber}) from draft sheet ${sess.attendanceDate}`
              ),
            }
          : prev
      );
      void trackCloudWrite(
        {
          dedupeKey: `delete_rollcall_record:${targetRec.id}`,
          opType: 'rollcall',
          collection: 'rollcall_records',
          entityId: targetRec.id,
          payload: { action: 'delete' },
        },
        () => deleteRollCallRecordFromFirestore(targetRec.id)
      );
      return {
        ok: true,
        messageAr: `تمت إزالة "${targetRec.employeeNameAr}" من مسودة التحضير (مع بقاء ملفه في قاعدة الموظفين).`,
        messageEn: `Removed "${targetRec.employeeNameEn}" from the draft sheet (retained in personnel DB).`,
      };
    },
    [db, currentUser, hasPermission, appendAudit, trackCloudWrite]
  );

  const deleteRollCallSession = useCallback(
    (sessionId: string): ActionResult => {
      if (!db || !currentUser) return { ok: false, messageAr: 'غير جاهز', messageEn: 'Not ready' };
      if (!hasPermission('rollcall_sessions', 'delete')) {
        return { ok: false, messageAr: 'ليست لديك صلاحية حذف جلسات التحضير.', messageEn: 'Permission denied.' };
      }
      const sess = (db.rollCallSessions || []).find((s) => s.id === sessionId);
      if (!sess) return { ok: false, messageAr: 'جلسة التحضير غير موجودة.', messageEn: 'Session not found.' };
      if (sess.workflowStatus !== 'DRAFT' && sess.workflowStatus !== 'REJECTED') {
        return {
          ok: false,
          messageAr: 'لحماية السجلات الرسمية، يسمح فقط بحذف الكشوف في حالة مسودة أو مرفوضة.',
          messageEn: 'Only DRAFT or REJECTED sheets can be deleted.',
        };
      }
      const recordIds = (db.rollCallRecords || [])
        .filter((r) => r.sessionId === sessionId)
        .map((r) => r.id);

      setDb((prev) =>
        prev
          ? {
              ...prev,
              rollCallSessions: (prev.rollCallSessions || []).filter((s) => s.id !== sessionId),
              rollCallRecords: (prev.rollCallRecords || []).filter((r) => r.sessionId !== sessionId),
              offlineSyncQueue: (prev.offlineSyncQueue || []).filter(
                (q) => q.sessionId !== sessionId
              ),
              auditLogs: appendAudit(
                prev,
                currentUser,
                'DELETE_ROLLCALL_SESSION',
                'attendance_sessions',
                sessionId,
                `حذف مسودة جلسة تحضير (${sess.attendanceDate} · ${sess.period})`,
                `Deleted draft roll-call session (${sess.attendanceDate} · ${sess.period})`
              ),
            }
          : prev
      );

      void trackCloudWrite(
        {
          dedupeKey: `delete_rollcall_session:${sessionId}`,
          opType: 'rollcall',
          collection: 'rollcall_sessions',
          entityId: sessionId,
          payload: { action: 'delete', recordIds },
        },
        () => deleteRollCallSessionFromFirestore(sessionId, recordIds)
      );

      return {
        ok: true,
        messageAr: 'تم حذف مسودة كشف التحضير بنجاح.',
        messageEn: 'Draft roll-call sheet deleted.',
      };
    },
    [db, currentUser, hasPermission, appendAudit, trackCloudWrite]
  );

  const updatePeriodSchedules = useCallback(
    (schedules: PeriodScheduleConfig[]): ActionResult => {
      if (!db || !currentUser) return { ok: false, messageAr: 'غير جاهز', messageEn: 'Not ready' };
      if (!hasPermission('settings', 'edit')) {
        return { ok: false, messageAr: 'لا تملك صلاحية تعديل الإعدادات.', messageEn: 'Permission denied.' };
      }
      const nextSettings: SystemSettings = { ...db.settings, periodSchedules: schedules };
      setDb((prev) =>
        prev
          ? {
              ...prev,
              settings: nextSettings,
              auditLogs: appendAudit(
                prev,
                currentUser,
                'UPDATE_PERIOD_SCHEDULES',
                'system_settings',
                'periodSchedules',
                'تحديث أوقات فترات التحضير (الصباحي / المسائي / الليلي)',
                'Updated 3-period roll-call schedules'
              ),
            }
          : prev
      );
      void trackCloudWrite(
        {
          dedupeKey: 'system_settings:global',
          opType: 'settings',
          collection: 'system_settings',
          entityId: 'global',
        },
        () => syncSystemSettingsToFirestore(nextSettings, firebaseUserRef.current?.uid || '')
      );
      return {
        ok: true,
        messageAr: 'تم حفظ أوقات فترات التحضير بنجاح.',
        messageEn: 'Roll-call period schedules saved.',
      };
    },
    [db, currentUser, hasPermission, appendAudit, trackCloudWrite]
  );

  const addAbsenceReason = useCallback(
    (reason: Omit<AbsenceReason, 'id'>): ActionResult => {
      if (!db) return { ok: false, messageAr: 'غير جاهز', messageEn: 'Not ready' };
      const created: AbsenceReason = { ...reason, id: `ar_${Date.now()}` };
      setDb((prev) =>
        prev
          ? { ...prev, absenceReasons: [...(prev.absenceReasons || []), created] }
          : prev
      );
      void trackCloudWrite(
        {
          dedupeKey: `absence_reasons:${created.id}`,
          opType: 'settings',
          collection: 'absence_reasons',
          entityId: created.id,
        },
        () => syncAbsenceReasonToFirestore(created)
      );
      return { ok: true, messageAr: 'تمت إضافة سبب الغياب/الحالة.', messageEn: 'Absence reason added.' };
    },
    [db, trackCloudWrite]
  );

  const toggleAbsenceReason = useCallback(
    (reasonId: string) => {
      const existing = (db?.absenceReasons || []).find((r) => r.id === reasonId);
      const updated = existing ? { ...existing, isActive: !existing.isActive } : null;
      setDb((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          absenceReasons: (prev.absenceReasons || []).map((r) =>
            r.id === reasonId ? { ...r, isActive: !r.isActive } : r
          ),
        };
      });
      if (updated) {
        void trackCloudWrite(
          {
            dedupeKey: `absence_reasons:${updated.id}`,
            opType: 'settings',
            collection: 'absence_reasons',
            entityId: updated.id,
          },
          () => syncAbsenceReasonToFirestore(updated)
        );
      }
    },
    [db?.absenceReasons, trackCloudWrite]
  );

  const addAdministrativeUnit = useCallback(
    (unit: Omit<AdministrativeUnit, 'id'>): ActionResult => {
      if (!db) return { ok: false, messageAr: 'غير جاهز', messageEn: 'Not ready' };
      if (!hasPermission('departments', 'create')) {
        return { ok: false, messageAr: 'لا تملك صلاحية إضافة الوحدات الإدارية.', messageEn: 'Permission denied.' };
      }
      const code = unit.code.trim().toUpperCase();
      const nameAr = unit.nameAr.trim();
      const nameEn = (unit.nameEn || unit.nameAr).trim();
      if (!code || !nameAr) {
        return { ok: false, messageAr: 'يرجى إدخال رمز الوحدة واسمها.', messageEn: 'Code and name are required.' };
      }
      if ((db.administrativeUnits || []).some((u) => !u.isDeleted && u.code.trim().toUpperCase() === code)) {
        return { ok: false, messageAr: `رمز الوحدة (${code}) مستخدم مسبقاً.`, messageEn: `Unit code (${code}) already exists.` };
      }
      const created: AdministrativeUnit = {
        ...unit,
        id: `unit_${Date.now()}`,
        code,
        nameAr,
        nameEn,
      };
      setDb((prev) =>
        prev
          ? {
              ...prev,
              administrativeUnits: [...(prev.administrativeUnits || []), created],
              auditLogs: appendAudit(
                prev,
                currentUser,
                'ADD_ADMIN_UNIT',
                'administrative_units',
                created.id,
                `إضافة وحدة إدارية ${created.nameAr} (${created.code})`,
                `Added administrative unit ${created.nameEn} (${created.code})`
              ),
            }
          : prev
      );
      void trackCloudWrite(
        {
          dedupeKey: `administrative_units:${created.id}`,
          opType: 'unit',
          collection: 'administrative_units',
          entityId: created.id,
        },
        () => syncAdminUnitToFirestore(created)
      );
      const pendingNoteAr = !isOnline || !firebaseUser ? ' — محفوظ محلياً بانتظار المزامنة السحابية' : '';
      return {
        ok: true,
        messageAr: `تمت إضافة الوحدة الإدارية "${created.nameAr}" بنجاح.${pendingNoteAr}`,
        messageEn: `Administrative unit "${created.nameEn}" added.`,
        data: created,
      };
    },
    [db, currentUser, firebaseUser, isOnline, hasPermission, appendAudit, trackCloudWrite]
  );

  const updateAdministrativeUnit = useCallback(
    (id: string, updated: Omit<AdministrativeUnit, 'id'>): ActionResult => {
      if (!db) return { ok: false, messageAr: 'غير جاهز', messageEn: 'Not ready' };
      if (!hasPermission('departments', 'edit')) {
        return { ok: false, messageAr: 'لا تملك صلاحية تعديل الوحدات الإدارية.', messageEn: 'Permission denied.' };
      }
      const existing = (db.administrativeUnits || []).find((u) => u.id === id && !u.isDeleted);
      if (!existing) {
        return { ok: false, messageAr: 'الوحدة الإدارية غير موجودة.', messageEn: 'Administrative unit not found.' };
      }
      const code = updated.code.trim().toUpperCase();
      const nameAr = updated.nameAr.trim();
      const nameEn = (updated.nameEn || updated.nameAr).trim();
      if (!code || !nameAr) {
        return { ok: false, messageAr: 'يرجى إدخال رمز الوحدة واسمها.', messageEn: 'Code and name are required.' };
      }
      if (
        (db.administrativeUnits || []).some(
          (u) => u.id !== id && !u.isDeleted && u.code.trim().toUpperCase() === code
        )
      ) {
        return { ok: false, messageAr: `رمز الوحدة (${code}) مستخدم مسبقاً.`, messageEn: `Unit code (${code}) already exists.` };
      }
      const nextUnit: AdministrativeUnit = {
        ...updated,
        id,
        code,
        nameAr,
        nameEn,
      };
      setDb((prev) =>
        prev
          ? {
              ...prev,
              administrativeUnits: (prev.administrativeUnits || []).map((u) =>
                u.id === id ? nextUnit : u
              ),
              auditLogs: appendAudit(
                prev,
                currentUser,
                'UPDATE_ADMIN_UNIT',
                'administrative_units',
                id,
                `تعديل الوحدة الإدارية ${nextUnit.nameAr} (${nextUnit.code})`,
                `Updated administrative unit ${nextUnit.nameEn} (${nextUnit.code})`
              ),
            }
          : prev
      );
      void trackCloudWrite(
        {
          dedupeKey: `administrative_units:${nextUnit.id}`,
          opType: 'unit',
          collection: 'administrative_units',
          entityId: nextUnit.id,
        },
        () => syncAdminUnitToFirestore(nextUnit)
      );
      const pendingNoteAr = !isOnline || !firebaseUser ? ' — محفوظ محلياً بانتظار المزامنة السحابية' : '';
      return {
        ok: true,
        messageAr: `تم تحديث الوحدة الإدارية "${nextUnit.nameAr}" بنجاح.${pendingNoteAr}`,
        messageEn: `Updated unit "${nextUnit.nameEn}".`,
        data: nextUnit,
      };
    },
    [db, currentUser, firebaseUser, isOnline, hasPermission, appendAudit, trackCloudWrite]
  );

  const deleteAdministrativeUnit = useCallback(
    (unitId: string): ActionResult => {
      if (!db) return { ok: false, messageAr: 'غير جاهز', messageEn: 'Not ready' };
      if (!hasPermission('departments', 'delete')) {
        return { ok: false, messageAr: 'لا تملك صلاحية أرشفة/حذف الوحدات الإدارية.', messageEn: 'Permission denied.' };
      }
      const target = (db.administrativeUnits || []).find((u) => u.id === unitId && !u.isDeleted);
      if (!target) {
        return { ok: false, messageAr: 'الوحدة الإدارية غير موجودة.', messageEn: 'Administrative unit not found.' };
      }
      const nowIso = new Date().toISOString();
      const actorUid = firebaseUser?.uid || currentUser?.id || 'system';
      const actorDisplayName = currentEmployee?.fullNameAr || currentUser?.username || 'Admin';
      const modifiedEmps: Employee[] = [];

      setDb((prev) =>
        prev
          ? {
              ...prev,
              administrativeUnits: (prev.administrativeUnits || []).map((u) =>
                u.id === unitId
                  ? {
                      ...u,
                      isDeleted: true,
                      deletedAt: nowIso,
                      deletedByUid: actorUid,
                      deletedByName: actorDisplayName,
                    }
                  : u
              ),
              employees: prev.employees.map((e) => {
                if (e.unitId !== unitId) return e;
                const nextEmp = { ...e, unitId: undefined };
                modifiedEmps.push(nextEmp);
                return nextEmp;
              }),
              auditLogs: appendAudit(
                prev,
                currentUser,
                'SOFT_DELETE_ADMIN_UNIT',
                'administrative_units',
                unitId,
                `أرشفة الوحدة الإدارية ${target.nameAr} (${target.code}) (حذف منطقي قابل للاستعادة)`,
                `Soft-deleted administrative unit ${target.nameEn} (${target.code})`,
                { outcome: 'allowed', changesSummary: `isDeleted=true; deletedBy=${actorDisplayName}` }
              ),
            }
          : prev
      );

      void trackCloudWrite(
        {
          dedupeKey: `soft_delete_unit:${unitId}`,
          opType: 'unit',
          collection: 'administrative_units',
          entityId: unitId,
          payload: { action: 'soft_delete', deletedAt: nowIso, actorUid, actorDisplayName },
        },
        () => softDeleteAdminUnitInFirestore(unitId, actorUid, actorDisplayName, nowIso)
      );
      for (const e of modifiedEmps) {
        void trackCloudWrite(
          { dedupeKey: `employees:${e.id}`, opType: 'employee', collection: 'employees', entityId: e.id },
          () => syncEmployeeToFirestore(e, actorUid, true)
        );
      }

      const pendingNoteAr = !isOnline || !firebaseUser ? ' — محفوظ محلياً بانتظار المزامنة السحابية' : '';
      return {
        ok: true,
        messageAr: `تمت أرشفة الوحدة الإدارية "${target.nameAr}" (حذف منطقي قابل للاستعادة) بنجاح.${pendingNoteAr}`,
        messageEn: `Administrative unit "${target.nameEn}" archived (soft-deleted).`,
      };
    },
    [db, currentUser, currentEmployee, firebaseUser, isOnline, hasPermission, appendAudit, trackCloudWrite]
  );

  const assignEmployeesHierarchyPath = useCallback(
    (params: {
      employeeIds: string[];
      branchId: string;
      departmentId: string;
      unitId?: string;
      workLocationId: string;
      syncOpenRollCall?: boolean;
    }): ActionResult => {
      if (!db) return { ok: false, messageAr: 'غير جاهز.', messageEn: 'Not ready.' };
      if (!hasPermission('employees', 'edit') && !hasPermission('departments', 'edit')) {
        return {
          ok: false,
          messageAr: 'لا تملك صلاحية تعديل ربط الأفراد بالمسار الهرمي.',
          messageEn: 'Permission denied.',
        };
      }
      const uniqueIds = Array.from(new Set(params.employeeIds));
      if (uniqueIds.length === 0) {
        return { ok: false, messageAr: 'يرجى تحديد فرد واحد على الأقل.', messageEn: 'Select at least one employee.' };
      }

      const targetDept = db.departments.find((d) => !d.isDeleted && d.id === params.departmentId);
      const targetSite = db.workLocations.find((l) => !l.isDeleted && l.id === params.workLocationId);
      if (!targetDept || !targetSite) {
        return {
          ok: false,
          messageAr: 'الإدارة أو الموقع الإداري المحدد غير موجود.',
          messageEn: 'Selected department or work location does not exist.',
        };
      }
      const resolvedBranchId = targetDept.branchId || params.branchId;
      const validUnit =
        params.unitId &&
        (db.administrativeUnits || []).some(
          (u) => !u.isDeleted && u.id === params.unitId && u.departmentId === targetDept.id
        )
          ? params.unitId
          : undefined;

      const idSet = new Set(uniqueIds);
      const updatedEmployees: Employee[] = [];
      const shouldSyncRollCall = params.syncOpenRollCall !== false;
      const updatedOpenRecords: RollCallRecord[] = [];

      setDb((prev) =>
        prev
          ? {
              ...prev,
              employees: prev.employees.map((e) => {
                if (!idSet.has(e.id)) return e;
                const nextEmp: Employee = {
                  ...e,
                  branchId: resolvedBranchId,
                  departmentId: targetDept.id,
                  unitId: validUnit,
                  workLocationId: targetSite.id,
                };
                updatedEmployees.push(nextEmp);
                return nextEmp;
              }),
              users: prev.users.map((u) => {
                if (!idSet.has(u.employeeId)) return u;
                return {
                  ...u,
                  assignedDepartmentId: targetDept.id,
                  assignedSiteId: targetSite.id,
                };
              }),
              rollCallRecords: shouldSyncRollCall
                ? (prev.rollCallRecords || []).map((rec) => {
                    if (!idSet.has(rec.employeeId)) return rec;
                    const sess = (prev.rollCallSessions || []).find((s) => s.id === rec.sessionId);
                    if (!sess || (sess.workflowStatus !== 'DRAFT' && sess.workflowStatus !== 'REJECTED')) {
                      return rec;
                    }
                    const nextRec: RollCallRecord = {
                      ...rec,
                      departmentId: targetDept.id,
                      unitId: validUnit,
                    };
                    updatedOpenRecords.push(nextRec);
                    return nextRec;
                  })
                : prev.rollCallRecords,
              auditLogs: appendAudit(
                prev,
                currentUser,
                'ASSIGN_HIERARCHY_PATH',
                'employees',
                targetDept.id,
                `ربط ${uniqueIds.length} فرداً بالمسار: ${targetDept.nameAr} / ${targetSite.nameAr}`,
                `Assigned ${uniqueIds.length} staff to hierarchy: ${targetDept.nameEn} / ${targetSite.nameEn}`
              ),
            }
          : prev
      );

      for (const emp of updatedEmployees) {
        void trackCloudWrite(
          {
            dedupeKey: `employees:${emp.id}`,
            opType: 'employee',
            collection: 'employees',
            entityId: emp.id,
            payload: { action: 'update' },
          },
          () => syncEmployeeToFirestore(emp, firebaseUserRef.current?.uid || '', true)
        );
      }
      for (const rec of updatedOpenRecords) {
        void trackCloudWrite(
          {
            dedupeKey: `rollcall_records:${rec.id}`,
            opType: 'rollcall',
            collection: 'rollcall_records',
            entityId: rec.id,
          },
          () => syncRollCallRecordToFirestore(rec, firebaseUserRef.current?.uid || '')
        );
      }

      const pendingNoteAr = !isOnline || !firebaseUser ? ' — محفوظ محلياً بانتظار المزامنة السحابية' : '';
      return {
        ok: true,
        messageAr: `تم ربط ${uniqueIds.length} فرداً بالإدارة "${targetDept.nameAr}" والموقع "${targetSite.nameAr}" بنجاح.${pendingNoteAr}`,
        messageEn: `Linked ${uniqueIds.length} staff to "${targetDept.nameEn}" and site "${targetSite.nameEn}".`,
      };
    },
    [db, currentUser, firebaseUser, isOnline, hasPermission, appendAudit, trackCloudWrite]
  );

  const importEmployeesBulk = useCallback(
    (
      items: Array<Omit<Employee, 'id'>>,
      sourceFilename: string,
      options?: { syncToSessionId?: string }
    ): ActionResult => {
      if (!db) return { ok: false, messageAr: 'غير جاهز', messageEn: 'Not ready' };
      if (!hasPermission('employees', 'create')) {
        return { ok: false, messageAr: 'لا تملك صلاحية استيراد الأفراد.', messageEn: 'Permission denied.' };
      }
      if (items.length === 0) {
        return { ok: false, messageAr: 'لا توجد صفوف صالحة للاستيراد.', messageEn: 'No valid rows to import.' };
      }

      const existingNumbers = new Set(
        db.employees.filter((e) => !e.isDeleted).map((e) => e.employeeNumber.toUpperCase())
      );
      const baseTs = Date.now();
      const created: Employee[] = [];
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const codeUpper = it.employeeNumber.trim().toUpperCase();
        if (!codeUpper || existingNumbers.has(codeUpper)) continue;
        existingNumbers.add(codeUpper);
        created.push({
          ...it,
          id: `emp_${baseTs}_${i}`,
          employeeNumber: codeUpper,
        });
      }

      if (created.length === 0) {
        return {
          ok: false,
          messageAr: 'جميع الأرقام الوظيفية في الملف موجودة مسبقاً.',
          messageEn: 'All employee numbers in file already exist.',
        };
      }

      const year = new Date().getFullYear();
      const nowIso = new Date().toISOString();
      const actorName = currentEmployee?.fullNameAr || currentUser?.username || 'Supervisor';
      const createdLeaveBalances = created.map((emp, idx) => ({
        id: `lb_${baseTs}_${idx}`,
        employeeId: emp.id,
        leaveTypeId: 'lt_annual',
        year,
        entitledDays: 30,
        usedDays: 0,
        pendingDays: 0,
        remainingDays: 30,
      }));

      const newRollCallRecords: RollCallRecord[] = [];
      for (const sess of db.rollCallSessions || []) {
        if (sess.workflowStatus !== 'DRAFT' && sess.workflowStatus !== 'REJECTED') continue;
        for (const emp of created) {
          const forceIncludeTarget =
            options?.syncToSessionId === sess.id && emp.workLocationId === sess.siteId;
          if (!forceIncludeTarget) {
            if (emp.workLocationId !== sess.siteId) continue;
            if (sess.departmentId && emp.departmentId !== sess.departmentId) continue;
            if (sess.unitId && emp.unitId !== sess.unitId) continue;
          }
          const rec: RollCallRecord = {
            id: buildRecordDeterministicId(sess.id, emp.id),
            sessionId: sess.id,
            employeeId: emp.id,
            employeeNumber: emp.employeeNumber,
            employeeNameAr: emp.fullNameAr,
            employeeNameEn: emp.fullNameEn,
            departmentId: emp.departmentId,
            siteId: emp.workLocationId,
            unitId: emp.unitId,
            attendanceDate: sess.attendanceDate,
            period: sess.period,
            status: 'NOT_RECORDED',
            recordedByUserId: undefined,
            recordedByName: undefined,
            recordedAt: undefined,
            approvalStatus: 'pending',
            syncState: 'synced',
          };
          newRollCallRecords.push(rec);
        }
      }

      setDb((prev) =>
        prev
          ? {
              ...prev,
              updatedAt: nowIso,
              employees: [...created, ...prev.employees],
              leaveBalances: [...prev.leaveBalances, ...createdLeaveBalances],
              rollCallRecords: [...newRollCallRecords, ...(prev.rollCallRecords || [])],
              auditLogs: appendAudit(
                prev,
                currentUser,
                'IMPORT_EMPLOYEES_EXCEL',
                'employees',
                `batch_${baseTs}`,
                `استيراد ${created.length} فرداً من ملف Excel (${sourceFilename}) ومزامنة ${newRollCallRecords.length} سجل تحضير`,
                `Imported ${created.length} personnel from Excel (${sourceFilename}) synced ${newRollCallRecords.length} roll-call rows by ${actorName}`
              ),
            }
          : prev
      );

      for (const emp of created) {
        void trackCloudWrite(
          {
            dedupeKey: `employees:${emp.id}`,
            opType: 'employee',
            collection: 'employees',
            entityId: emp.id,
            payload: { action: 'create' },
          },
          () => syncEmployeeToFirestore(emp, firebaseUserRef.current?.uid || '', false)
        );
      }
      for (const lb of createdLeaveBalances) {
        void trackCloudWrite(
          { dedupeKey: `leave_balances:${lb.id}`, opType: 'leave', collection: 'leave_balances', entityId: lb.id },
          () => syncLeaveBalanceToFirestore(lb)
        );
      }
      for (const r of newRollCallRecords) {
        void trackCloudWrite(
          {
            dedupeKey: `rollcall_records:${r.id}`,
            opType: 'rollcall',
            collection: 'rollcall_records',
            entityId: r.id,
          },
          () => syncRollCallRecordToFirestore(r, firebaseUserRef.current?.uid || '')
        );
      }

      const pendingNoteAr = !isOnline || !firebaseUser ? ' — محفوظ محلياً بانتظار المزامنة السحابية' : '';
      return {
        ok: true,
        messageAr: `تم استيراد ${created.length} فرداً إلى قاعدة الأفراد وإدراج ${newRollCallRecords.length} سجل في كشوف التحضير المفتوحة.${pendingNoteAr}`,
        messageEn: `Imported ${created.length} personnel to central DB and loaded ${newRollCallRecords.length} open roll-call entries.`,
      };
    },
    [db, currentUser, currentEmployee, firebaseUser, isOnline, hasPermission, appendAudit, trackCloudWrite]
  );

  const updateUserScope = useCallback(
    (
      userId: string,
      assignedDepartmentId?: string,
      assignedSiteId?: string,
      assignedUnitId?: string
    ): ActionResult => {
      if (!db) return { ok: false, messageAr: 'غير جاهز', messageEn: 'Not ready' };
      if (!hasPermission('accounts', 'edit')) {
        recordSecurityAudit({
          action: 'ACCESS_DENIED_USER_SCOPE',
          entity: 'users',
          entityId: userId,
          outcome: 'denied',
          detailsAr: 'محاولة تعديل نطاق الوحدة/القسم دون صلاحية',
          detailsEn: 'Unauthorized attempt to modify user scope',
        });
        return { ok: false, messageAr: 'ليست لديك صلاحية تعديل نطاق الحسابات.', messageEn: 'Permission denied.' };
      }
      const target = db.users.find((u) => u.id === userId);
      if (!target) return { ok: false, messageAr: 'الحساب غير موجود.', messageEn: 'User not found.' };
      const updatedUser: UserAccount = {
        ...target,
        assignedDepartmentId: assignedDepartmentId || undefined,
        assignedSiteId: assignedSiteId || undefined,
        assignedUnitId: assignedUnitId || undefined,
      };
      setDb((prev) =>
        prev
          ? {
              ...prev,
              users: prev.users.map((u) => (u.id === userId ? updatedUser : u)),
              auditLogs: appendAudit(
                prev,
                currentUser,
                'UPDATE_USER_SCOPE',
                'users',
                userId,
                `تحديد نطاق صلاحيات الحساب (${target.username})`,
                `Updated unit/department/site scope for (${target.username})`,
                {
                  outcome: 'allowed',
                  changesSummary: `unit=${assignedUnitId || 'all'}, dept=${assignedDepartmentId || 'all'}, site=${assignedSiteId || 'all'}`,
                }
              ),
            }
          : prev
      );
      if (firebaseSyncStats.isAdmin) {
        const emp = db.employees.find((e) => e.id === target.employeeId) || null;
        void trackCloudWrite(
          { dedupeKey: `users:${updatedUser.id}`, opType: 'user', collection: 'users', entityId: updatedUser.id },
          () => syncUserAccountToFirestore(updatedUser, emp)
        );
      }
      return {
        ok: true,
        messageAr: `تم تحديث النطاق الإداري/الوحدوي والموقعي للحساب (${target.username}).`,
        messageEn: `Updated unit/department/site scope for ${target.username}.`,
      };
    },
    [
      db,
      currentUser,
      firebaseSyncStats.isAdmin,
      appendAudit,
      hasPermission,
      recordSecurityAudit,
      trackCloudWrite,
    ]
  );

  const approvePendingRegistration = useCallback(
    (userId: string, decision: 'approve' | 'reject'): ActionResult => {
      if (!db) return { ok: false, messageAr: 'غير جاهز', messageEn: 'Not ready' };
      if (!hasPermission('accounts', 'edit')) {
        recordSecurityAudit({
          action: 'ACCESS_DENIED_APPROVE_REG',
          entity: 'users',
          entityId: userId,
          outcome: 'denied',
          detailsAr: 'محاولة غير مصرح بها لاعتماد أو رفض تسجيل حساب',
          detailsEn: 'Unauthorized attempt to approve/reject account registration',
        });
        return { ok: false, messageAr: 'ليست لديك صلاحية اعتماد الحسابات.', messageEn: 'Permission denied.' };
      }
      const target = db.users.find((u) => u.id === userId);
      if (!target) return { ok: false, messageAr: 'الحساب غير موجود.', messageEn: 'Account not found.' };

      const approved = decision === 'approve';
      const nextStatus: 'approved' | 'rejected' = approved ? 'approved' : 'rejected';
      const updatedUser: UserAccount = {
        ...target,
        isActive: approved,
        approvalStatus: nextStatus,
        registrationStatus: nextStatus,
        profileCompleted: target.profileCompleted ?? false,
        unlockedAt: approved ? new Date().toISOString() : target.unlockedAt,
        pendingCloudSync: !(firebaseUser && firebaseSyncStats.isAdmin),
      };

      setDb((prev) =>
        prev
          ? {
              ...prev,
              users: prev.users.map((u) => (u.id === userId ? updatedUser : u)),
              auditLogs: appendAudit(
                prev,
                currentUser,
                approved ? 'APPROVE_REGISTRATION' : 'REJECT_REGISTRATION',
                'users',
                userId,
                approved
                  ? `الموافقة على تفعيل حساب (${target.username})`
                  : `رفض طلب تفعيل حساب (${target.username})`,
                approved
                  ? `Approved registration for (${target.username})`
                  : `Rejected registration for (${target.username})`,
                {
                  outcome: 'allowed',
                  changesSummary: `approvalStatus=${updatedUser.approvalStatus}; isActive=${updatedUser.isActive}`,
                }
              ),
            }
          : prev
      );

      if (firebaseUser) {
        const remoteUid = target.firebaseUid || target.id;
        void firebaseUser
          .getIdToken()
          .then((token) =>
            fetch(`/api/users/${encodeURIComponent(remoteUid)}`, {
              method: 'PATCH',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({
                isActive: approved,
                approvalStatus: nextStatus,
                registrationStatus: nextStatus,
              }),
            })
          )
          .catch(() => {});
      }

      if (firebaseSyncStats.isAdmin) {
        const emp = db.employees.find((e) => e.id === target.employeeId) || null;
        void trackCloudWrite(
          { dedupeKey: `users:${updatedUser.id}`, opType: 'user', collection: 'users', entityId: updatedUser.id },
          () => syncUserAccountToFirestore(updatedUser, emp)
        );
      }

      return {
        ok: true,
        messageAr: approved
          ? `تمت الموافقة وتفعيل الحساب (${target.username}) بدور موظف.`
          : `تم رفض طلب التسجيل للحساب (${target.username}).`,
        messageEn: approved
          ? `Registration approved for ${target.username}.`
          : `Registration rejected for ${target.username}.`,
      };
    },
    [
      db,
      currentUser,
      firebaseUser,
      firebaseSyncStats.isAdmin,
      appendAudit,
      hasPermission,
      recordSecurityAudit,
      trackCloudWrite,
    ]
  );

  const restoreSoftDeletedRecord = useCallback(
    (entityType: SoftDeletableEntityType, id: string): ActionResult => {
      if (!db) return { ok: false, messageAr: 'غير جاهز', messageEn: 'Not ready' };
      const permitted =
        entityType === 'employee'
          ? hasPermission('employees', 'delete') || hasPermission('employees', 'edit')
          : entityType === 'location'
          ? hasPermission('locations', 'delete') || hasPermission('locations', 'edit')
          : hasPermission('departments', 'delete') || hasPermission('departments', 'edit');
      if (!permitted) {
        return {
          ok: false,
          messageAr: 'ليست لديك صلاحية استعادة السجلات المؤرشفة.',
          messageEn: 'You do not have permission to restore archived records.',
        };
      }
      const actorDisplayName = currentEmployee?.fullNameAr || currentUser?.username || 'Admin';
      const restored = restoreSoftDeletedEntityInSnapshot({
        snapshot: db,
        entityType,
        entityId: id,
        actor: currentUser,
        actorDisplayName,
      });
      if (!restored.ok || !restored.nextSnapshot) {
        return { ok: false, messageAr: restored.messageAr, messageEn: restored.messageEn };
      }

      setDb(restored.nextSnapshot);

      if (entityType === 'employee') {
        void trackCloudWrite(
          {
            dedupeKey: `restore_employee:${id}`,
            opType: 'restore',
            collection: 'employees',
            entityId: id,
            payload: { action: 'restore' },
          },
          () => restoreEmployeeInFirestore(id)
        );
      } else if (entityType === 'branch') {
        void trackCloudWrite(
          {
            dedupeKey: `restore_branch:${id}`,
            opType: 'restore',
            collection: 'branches',
            entityId: id,
            payload: { action: 'restore' },
          },
          () => restoreBranchInFirestore(id)
        );
      } else if (entityType === 'department') {
        void trackCloudWrite(
          {
            dedupeKey: `restore_department:${id}`,
            opType: 'restore',
            collection: 'departments',
            entityId: id,
            payload: { action: 'restore' },
          },
          () => restoreDepartmentInFirestore(id)
        );
      } else if (entityType === 'unit') {
        void trackCloudWrite(
          {
            dedupeKey: `restore_unit:${id}`,
            opType: 'restore',
            collection: 'administrative_units',
            entityId: id,
            payload: { action: 'restore' },
          },
          () => restoreAdminUnitInFirestore(id)
        );
      } else {
        void trackCloudWrite(
          {
            dedupeKey: `restore_location:${id}`,
            opType: 'restore',
            collection: 'work_locations',
            entityId: id,
            payload: { action: 'restore' },
          },
          () => restoreWorkLocationInFirestore(id)
        );
      }

      const pendingNoteAr = !isOnline || !firebaseUser ? ' — محفوظ محلياً بانتظار المزامنة السحابية' : '';
      return {
        ok: true,
        messageAr: `${restored.messageAr}${pendingNoteAr}`,
        messageEn: restored.messageEn,
      };
    },
    [db, currentUser, currentEmployee, firebaseUser, isOnline, hasPermission, trackCloudWrite]
  );

  const canManageCloudBackups = useMemo(
    () => Boolean(firebaseSyncStats.isAdmin || isFullAuthorityRole(currentUser?.roleCode)),
    [firebaseSyncStats.isAdmin, currentUser?.roleCode]
  );

  const loadCloudBackups = useCallback(async (): Promise<ActionResult> => {
    const activeFbUser = firebaseUserRef.current || firebaseAuth.currentUser;
    if (!activeFbUser || !canManageCloudBackups) {
      return {
        ok: false,
        messageAr: 'إدارة النسخ الاحتياطية السحابية متاحة لمدير النظام الموثّق سحابياً فقط.',
        messageEn: 'Cloud backups require an authenticated administrator session.',
      };
    }
    setCloudBackupsLoading(true);
    try {
      const list = await fetchSystemBackupsFromFirestore(25);
      setCloudBackups(list);
      return {
        ok: true,
        messageAr: `تم تحديث قائمة النسخ الاحتياطية السحابية (${list.length} نسخة).`,
        messageEn: `Loaded ${list.length} cloud backup(s).`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        messageAr: `تعذر جلب النسخ الاحتياطية السحابية: ${msg}`,
        messageEn: `Failed to fetch cloud backups: ${msg}`,
      };
    } finally {
      setCloudBackupsLoading(false);
    }
  }, [canManageCloudBackups]);

  const createCloudBackup = useCallback(
    async (label: string, triggerType: 'manual' | 'auto' | 'pre_restore' = 'manual'): Promise<ActionResult> => {
      const currentSnapshot = dbRef.current || db;
      const activeFbUser = firebaseUserRef.current || firebaseAuth.currentUser;
      if (!currentSnapshot || !activeFbUser || !canManageCloudBackups) {
        return {
          ok: false,
          messageAr: 'يتطلب إنشاء النسخة الاحتياطية السحابية اتصالاً وجلسة مدير نظام موثّقة.',
          messageEn: 'Creating cloud backups requires an online administrator session.',
        };
      }
      setCloudBackupsLoading(true);
      try {
        const actorName = currentEmployee?.fullNameAr || currentUser?.username || activeFbUser.email || 'Admin';
        const record = await createSystemBackupInFirestore({
          snapshot: currentSnapshot,
          actorUid: activeFbUser.uid,
          actorName,
          label: label.trim() || `نسخة احتياطية سحابية — ${new Date().toISOString().slice(0, 16)}`,
          triggerType,
        });
        setCloudBackups((prev) => [record, ...prev.filter((b) => b.id !== record.id)]);
        try {
          localStorage.setItem(LAST_AUTO_BACKUP_KEY, String(Date.now()));
        } catch {
          // ignore storage quota errors
        }
        setDb((prev) =>
          prev
            ? {
                ...prev,
                auditLogs: appendAudit(
                  prev,
                  currentUser,
                  'CREATE_CLOUD_BACKUP',
                  'system_backups',
                  record.id,
                  `إنشاء نسخة احتياطية سحابية (${record.triggerType}): ${record.label} (${Math.round(record.sizeBytes / 1024)} ك.ب)`,
                  `Created cloud backup (${record.triggerType}): ${record.label}`,
                  { outcome: 'allowed', changesSummary: `checksum=${record.checksum}; sizeBytes=${record.sizeBytes}` }
                ),
              }
            : prev
        );
        return {
          ok: true,
          messageAr: `تم إنشاء وحفظ النسخة الاحتياطية السحابية (${record.label}) بنجاح.`,
          messageEn: `Cloud backup "${record.label}" saved successfully.`,
          data: record,
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return {
          ok: false,
          messageAr: `فشل إنشاء النسخة الاحتياطية السحابية: ${msg}`,
          messageEn: `Failed to create cloud backup: ${msg}`,
        };
      } finally {
        setCloudBackupsLoading(false);
      }
    },
    [db, currentUser, currentEmployee, canManageCloudBackups, appendAudit]
  );

  const previewCloudBackupRestore = useCallback(
    (backupId: string): ActionResult & { preview?: RestorePreviewSummary } => {
      if (!db) return { ok: false, messageAr: 'النظام غير جاهز.', messageEn: 'Not ready.' };
      const backup = cloudBackups.find((b) => b.id === backupId);
      if (!backup) {
        return {
          ok: false,
          messageAr: 'النسخة الاحتياطية المحددة غير موجودة.',
          messageEn: 'Backup record not found.',
        };
      }
      const preview = previewSystemBackupRestore(backup, db);
      if (!preview.checksumValid) {
        return {
          ok: false,
          messageAr: 'فشل التحقق من بصمة التكامل (Checksum) للنسخة الاحتياطية!',
          messageEn: 'Backup integrity checksum verification failed!',
          preview,
        };
      }
      return {
        ok: true,
        messageAr: `تمت معاينة الاستعادة (${preview.totalRecordsInBackup} سجل، بصمة التكامل سليمة).`,
        messageEn: `Preview ready (${preview.totalRecordsInBackup} records, valid checksum).`,
        preview,
      };
    },
    [db, cloudBackups]
  );

  const restoreCloudBackup = useCallback(
    async (backupId: string): Promise<ActionResult> => {
      const currentSnapshot = dbRef.current || db;
      const activeFbUser = firebaseUserRef.current || firebaseAuth.currentUser;
      if (!currentSnapshot || !activeFbUser || !canManageCloudBackups) {
        return {
          ok: false,
          messageAr: 'استعادة النسخ الاحتياطية السحابية متاحة لمدير النظام الموثّق سحابياً فقط.',
          messageEn: 'Cloud restore requires an authenticated administrator session.',
        };
      }
      const backup = cloudBackups.find((b) => b.id === backupId);
      if (!backup || !backup.payloadJson) {
        return {
          ok: false,
          messageAr: 'النسخة الاحتياطية غير مكتملة أو غير موجودة.',
          messageEn: 'Selected backup payload is missing.',
        };
      }
      const preview = previewSystemBackupRestore(backup, currentSnapshot);
      if (!preview.checksumValid) {
        return {
          ok: false,
          messageAr: 'تم رفض الاستعادة: بصمة التحقق (Checksum) غير مطابقة.',
          messageEn: 'Restore aborted: checksum verification mismatch.',
        };
      }

      setCloudBackupsLoading(true);
      try {
        // 1. Pre-restore protective snapshot
        const actorName = currentEmployee?.fullNameAr || currentUser?.username || activeFbUser.email || 'Admin';
        const preRestoreRecord = await createSystemBackupInFirestore({
          snapshot: currentSnapshot,
          actorUid: activeFbUser.uid,
          actorName,
          label: `نسخة أمان تلقائية قبل استعادة: ${backup.label}`,
          triggerType: 'pre_restore',
        });

        // 2. Parse and perform non-destructive merge restore
        const parsedBackup = JSON.parse(backup.payloadJson) as HrmsDatabaseSnapshot;
        const merged = mergeBackupIntoSnapshot(currentSnapshot, parsedBackup);
        const withAudit: HrmsDatabaseSnapshot = {
          ...merged,
          auditLogs: appendAudit(
            merged,
            currentUser,
            'RESTORE_CLOUD_BACKUP',
            'system_backups',
            backup.id,
            `استعادة دمجيّة غير تدميرية للنسخة الاحتياطية السحابية "${backup.label}" (بعد حفظ نسخة أمان ${preRestoreRecord.id})`,
            `Non-destructive merge restore from cloud backup "${backup.label}" (pre-restore backup ${preRestoreRecord.id})`,
            { outcome: 'allowed', changesSummary: `backupId=${backup.id}; preRestoreId=${preRestoreRecord.id}` }
          ),
        };

        setCloudBackups((prev) => [preRestoreRecord, ...prev.filter((b) => b.id !== preRestoreRecord.id)]);
        setDb(withAudit);

        void trackCloudWrite(
          {
            dedupeKey: `restore_backup:${backup.id}`,
            opType: 'restore',
            collection: 'system_backups',
            entityId: backup.id,
          },
          async () => {
            await syncFullSnapshotToFirestore(withAudit, activeFbUser.uid, { isAdmin: true });
          }
        );

        return {
          ok: true,
          messageAr: `تمت الاستعادة الدمجية الآمنة للنسخة "${backup.label}" مع حفظ نسخة أمان تلقائية ومزامنة السحابة.`,
          messageEn: `Safely merge-restored backup "${backup.label}" with automatic pre-restore snapshot.`,
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return {
          ok: false,
          messageAr: `فشلت عملية الاستعادة السحابية: ${msg}`,
          messageEn: `Cloud backup restore failed: ${msg}`,
        };
      } finally {
        setCloudBackupsLoading(false);
      }
    },
    [db, cloudBackups, currentUser, currentEmployee, canManageCloudBackups, appendAudit, trackCloudWrite]
  );

  const autoBackupAttemptedRef = useRef<boolean>(false);
  useEffect(() => {
    if (!ready || !db || !firebaseUser || !firebaseSyncStats.isAdmin || !isOnline || db.employees.length === 0) {
      return;
    }
    if (autoBackupAttemptedRef.current) return;
    let lastTs = 0;
    try {
      lastTs = Number(localStorage.getItem(LAST_AUTO_BACKUP_KEY) || '0');
    } catch {
      lastTs = 0;
    }
    if (Date.now() - lastTs >= 24 * 60 * 60 * 1000) {
      autoBackupAttemptedRef.current = true;
      void createCloudBackup(
        `نسخة تلقائية يومية — ${new Date().toISOString().slice(0, 10)}`,
        'auto'
      );
    }
  }, [ready, db?.employees.length, firebaseUser?.uid, firebaseSyncStats.isAdmin, isOnline, createCloudBackup]);

  const updateDbConfig = useCallback(
    (partial: Partial<DbConfigState>) => {
      const normalizedPartial: Partial<DbConfigState> =
        partial.activeEngine === 'localstorage'
          ? { ...partial, activeEngine: 'firestore' }
          : partial;
      setDb((prev) =>
        prev
          ? {
              ...prev,
              dbConfig: { ...prev.dbConfig, ...normalizedPartial },
            }
          : prev
      );
    },
    []
  );

  const testDbConnection = useCallback(async (): Promise<ActionResult> => {
    if (!db) return { ok: false, messageAr: 'غير جاهز', messageEn: 'Not ready' };
    const engine = db.dbConfig.activeEngine === 'localstorage' ? 'firestore' : db.dbConfig.activeEngine;
    let ok = true;
    let msgAr = 'قاعدة البيانات المركزية Cloud Firestore مفعّلة مع تخزين مؤقت للأداء.';
    let msgEn = 'Central Cloud Firestore is active with local performance cache.';

    if (engine === 'mysql' || engine === 'postgres') {
      if (!db.dbConfig.cloudSqlDbName || !db.dbConfig.cloudSqlConnectionName) {
        ok = false;
        msgAr = 'يرجى استكمال اسم قاعدة البيانات ومعرّف الاتصال.';
        msgEn = 'Please provide database name and SQL connection identifier.';
      } else {
        msgAr = `إعدادات قاعدة البيانات (${engine.toUpperCase()}) مكتملة وجاهزة للربط.`;
        msgEn = `SQL (${engine.toUpperCase()}) configuration validated.`;
      }
    } else if (engine === 'firestore') {
      const probe = await testConnection();
      if (!probe.connected || probe.offline) {
        ok = false;
        msgAr = 'تعذر الوصول إلى خادم قاعدة البيانات السحابية Cloud Firestore (تأكد من الاتصال بالإنترنت).';
        msgEn = 'Unable to reach Cloud Firestore server (client offline).';
      } else {
        msgAr = firebaseUser
          ? `متصل فعلياً بقاعدة البيانات السحابية المركزية (${db.dbConfig.firestoreProjectId}) والمستخدم ${firebaseUser.email || firebaseUser.uid}.`
          : `خادم قاعدة البيانات السحابية متاح (${db.dbConfig.firestoreProjectId}) — سجّل الدخول السحابي لتفعيل المزامنة الفورية.`;
        msgEn = firebaseUser
          ? `Live Central Cloud Firestore active (${db.dbConfig.firestoreProjectId}) as ${firebaseUser.email || firebaseUser.uid}.`
          : `Cloud Firestore reachable for ${db.dbConfig.firestoreProjectId} (sign in via Cloud SSO to activate real-time sync).`;
      }
    } else if (engine === 'php_api') {
      if (!db.dbConfig.phpApiBaseUrl.startsWith('http')) {
        ok = false;
        msgAr = 'رابط خادم PHP API يجب أن يبدأ بـ https:// أو http://';
        msgEn = 'PHP API endpoint URL must start with https:// or http://';
      } else {
        msgAr = `نقطة النهاية ${db.dbConfig.phpApiBaseUrl} مهيأة.`;
        msgEn = `Endpoint ${db.dbConfig.phpApiBaseUrl} configured.`;
      }
    }

    setDb((prev) =>
      prev
        ? {
            ...prev,
            dbConfig: {
              ...prev.dbConfig,
              activeEngine: engine,
              lastTestedAt: new Date().toISOString(),
              lastTestStatus: ok ? 'ok' : 'error',
              lastTestMessage: msgEn,
            },
          }
        : prev
    );

    return { ok, messageAr: msgAr, messageEn: msgEn };
  }, [db, firebaseUser]);

  const syncAllToCloudNow = useCallback(async (): Promise<ActionResult> => {
    if (!db) return { ok: false, messageAr: 'النظام غير جاهز.', messageEn: 'System not ready.' };
    if (!firebaseUser) {
      return {
        ok: false,
        messageAr: 'يرجى تسجيل الدخول للمزامنة السحابية أولاً ثم إعادة المحاولة.',
        messageEn: 'Please sign in to Cloud Sync first before syncing all records.',
      };
    }
    const probe = await testConnection();
    if (!probe.connected || probe.offline) {
      return {
        ok: false,
        messageAr: 'تعذر الوصول إلى خادم قاعدة البيانات السحابية. تحقق من الاتصال.',
        messageEn: 'Unable to reach Cloud Database server (offline).',
      };
    }

    const res = await syncFullSnapshotToFirestore(db, firebaseUser.uid, {
      isAdmin: firebaseSyncStats.isAdmin,
    });

    if (res.failedDocs > 0 && res.syncedDocs === 0) {
      return {
        ok: false,
        messageAr: 'لم تسمح صلاحيات الحساب الحالي برفع السجلات الإدارية الشاملة.',
        messageEn: 'Current account permissions do not allow full organization-wide sync.',
      };
    }

    if (pendingCloudOps.length > 0) {
      await retryFailedCloudWrites();
    }

    return {
      ok: true,
      messageAr: `تم حفظ ومزامنة (${res.syncedDocs}) سجل في قاعدة البيانات السحابية بنجاح${
        res.failedDocs > 0 ? ` (تخطي ${res.failedDocs} خارج الصلاحية)` : ''
      }.`,
      messageEn: `Synced and stored (${res.syncedDocs}) records in Cloud Database${
        res.failedDocs > 0 ? ` (${res.failedDocs} outside scope)` : ''
      }.`,
      data: res,
    };
  }, [db, firebaseUser, firebaseSyncStats.isAdmin, pendingCloudOps.length, retryFailedCloudWrites]);

  const exportSnapshotJson = useCallback(() => {
    return JSON.stringify(db, null, 2);
  }, [db]);

  const importSnapshotJson = useCallback(
    (rawJson: string): ActionResult => {
      try {
        const parsed = JSON.parse(rawJson) as HrmsDatabaseSnapshot;
        if (!parsed || !Array.isArray(parsed.employees) || !Array.isArray(parsed.roles)) {
          return {
            ok: false,
            messageAr: 'ملف JSON غير مطابق لبنية منظومة الموارد البشرية.',
            messageEn: 'Invalid JSON snapshot structure.',
          };
        }
        setDb(parsed);
        if (firebaseSyncStats.isAdmin) {
          void trackCloudWrite(
            {
              dedupeKey: 'full_snapshot_import',
              opType: 'restore',
              collection: 'system_backups',
              entityId: 'import',
            },
            async () => {
              const uid = firebaseUserRef.current?.uid || '';
              if (!uid) throw new Error('يتطلب استيراد اللقطة السحابية توثيق الدخول أولاً.');
              await syncFullSnapshotToFirestore(parsed, uid, { isAdmin: true });
            }
          );
        }
        return {
          ok: true,
          messageAr: 'تم استيراد لقطة البيانات وتحديث المنظومة ومزامنتها سحابياً بنجاح.',
          messageEn: 'Snapshot imported, restored, and synced to cloud database.',
        };
      } catch {
        return {
          ok: false,
          messageAr: 'فشل قراءة ملف JSON. تأكد من سلامة التنسيق.',
          messageEn: 'Failed to parse JSON snapshot.',
        };
      }
    },
    [firebaseSyncStats.isAdmin, trackCloudWrite]
  );

  const resetToFactorySeed = useCallback(async () => {
    const fresh = await createSeedSnapshot();
    setDb(fresh);
    setActiveSessionId(null);
    if (firebaseUser && firebaseSyncStats.isAdmin) {
      await trackCloudWrite(
        {
          dedupeKey: 'factory_seed_reset',
          opType: 'generic',
          collection: 'system_settings',
          entityId: 'seed',
        },
        async () => {
          await syncFullSnapshotToFirestore(fresh, firebaseUser.uid, { isAdmin: true });
        }
      );
    }
  }, [firebaseUser, firebaseSyncStats.isAdmin, trackCloudWrite]);

  const clearSimulatedOtps = useCallback(() => setSimulatedOtps([]), []);

  if (!ready || !db) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-2 border-teal-700 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-medium">جاري تهيئة منظومة الموارد البشرية...</p>
        </div>
      </div>
    );
  }

  return (
    <HrmsContext.Provider
      value={{
        ready,
        db,
        currentUser,
        currentEmployee,
        currentSession,
        simulatedOtps,
        clearSimulatedOtps,
        firebaseSyncStats,
        fcmTokens,
        pushNotifications,
        livePushToast,
        dismissLivePushToast,
        enableFcmNotifications,
        disableFcmNotifications,
        sendTestFcmNotification,
        hasPermission,
        getEffectivePermissions,
        hrCapabilities,
        recordSecurityAudit,
        loginWithPassword,
        loginWithGoogleFirebase,
        loginWithEmailFirebase,
        registerWithEmailFirebase,
        requestAutoRegisterOtp,
        verifyAutoRegisterOtp,
        completeAutoRegistration,
        refreshServerUsersForLog,
        sendFirebasePasswordReset,
        sendPhoneOtpFirebase,
        verifyPhoneOtpFirebase,
        resendFirebaseVerification,
        refreshFirebaseEmailVerification,
        requestOtp,
        loginWithOtp,
        enrollBiometricLogin,
        loginWithBiometric,
        revokeBiometricCredential,
        biometricStepUpGrant,
        isBiometricStepUpUnlocked,
        biometricStepUpSecondsLeft,
        pendingBiometricChallenge,
        requestBiometricStepUp,
        completeBiometricStepUpChallenge,
        cancelBiometricStepUpChallenge,
        lockBiometricStepUp,
        registerAccount,
        resetPasswordWithOtp,
        changeOwnPassword,
        completeFirstTimeOnboarding,
        logout,
        revokeAllSessionsForUser,
        updateOwnProfile,
        verifyOwnChannelOtp,
        toggleTrustedDevice,
        uploadOwnProfilePhoto,
        removeOwnProfilePhoto,
        punchSelf,
        punchBatchSupervisor,
        updateAttendanceStatus,
        addEmployee,
        updateEmployee,
        deleteEmployees,
        uploadEmployeePhoto,
        removeEmployeePhoto,
        updateEmployeeStatus,
        addBranch,
        updateBranch,
        deleteBranch,
        addDepartment,
        updateDepartment,
        deleteDepartment,
        addWorkLocation,
        updateWorkLocation,
        deleteWorkLocation,
        addShift,
        updateDeviceStatus,
        registerFieldDevice,
        submitLeaveRequest,
        addHoliday,
        submitOvertimeRequest,
        submitAdvanceRequest,
        generatePayrollRun,
        approveAndPayPayroll,
        decideApproval,
        createUserAccount,
        toggleUserActive,
        toggleUserLock,
        changeUserRole,
        setUserPermissionOverride,
        createCustomRole,
        toggleRolePermission,
        sendCustomNotification,
        markNotificationRead,
        markAllNotificationsRead,
        updateSettings,
        updateDbConfig,
        testDbConnection,
        syncAllToCloudNow,
        exportSnapshotJson,
        importSnapshotJson,
        resetToFactorySeed,
        isOnline,
        pendingSyncCount,
        conflictSyncCount,
        syncOfflineQueueNow,
        createRollCallSession,
        saveRollCallRecordsDraft,
        bulkMarkRollCallStatus,
        submitRollCallSession,
        startReviewRollCallSession,
        approveRollCallSession,
        rejectRollCallSession,
        closeRollCallSession,
        exceptionalEditClosedRecord,
        syncSessionPersonnelFromEmployees,
        removeRecordFromDraftSession,
        deleteRollCallSession,
        updatePeriodSchedules,
        addAbsenceReason,
        toggleAbsenceReason,
        addAdministrativeUnit,
        updateAdministrativeUnit,
        deleteAdministrativeUnit,
        assignEmployeesHierarchyPath,
        importEmployeesBulk,
        updateUserScope,
        approvePendingRegistration,
        pendingCloudOps,
        pendingCloudMutationsCount: pendingCloudOps.filter((op) => op.status === 'pending').length,
        failedCloudMutationsCount: pendingCloudOps.filter((op) => op.status === 'failed').length,
        lastSyncError,
        retryFailedCloudWrites,
        dismissSyncError,
        restoreSoftDeletedRecord,
        cloudBackups,
        cloudBackupsLoading,
        canManageCloudBackups,
        loadCloudBackups,
        createCloudBackup,
        previewCloudBackupRestore,
        restoreCloudBackup,
      }}
    >
      {children}
    </HrmsContext.Provider>
  );
};

export function useHrms(): HrmsContextValue {
  const ctx = useContext(HrmsContext);
  if (!ctx) throw new Error('useHrms must be used within HrmsProvider');
  return ctx;
}
