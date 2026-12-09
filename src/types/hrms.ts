export type Language = 'ar' | 'en';

export type ModuleKey =
  | 'dashboard'
  | 'rollcall_sessions'
  | 'rollcall_morning'
  | 'rollcall_evening'
  | 'rollcall_night'
  | 'rollcall_review'
  | 'rollcall_history'
  | 'attendance_self'
  | 'attendance_batch'
  | 'attendance_log'
  | 'attendance_photos'
  | 'employees'
  | 'hr_suspend_account'
  | 'hr_manage_emp_number'
  | 'hr_manage_ranks'
  | 'hr_view_salary'
  | 'departments'
  | 'locations'
  | 'shifts'
  | 'devices'
  | 'leaves'
  | 'holidays'
  | 'overtime'
  | 'payroll'
  | 'advances'
  | 'approvals'
  | 'auth_portal'
  | 'profile'
  | 'accounts'
  | 'roles'
  | 'reports'
  | 'notifications'
  | 'audit'
  | 'settings'
  | 'php_bridge';

export type PermissionAction =
  | 'view'
  | 'create'
  | 'edit'
  | 'delete'
  | 'approve'
  | 'reject'
  | 'export'
  | 'print';

export type BuiltInRoleCode =
  | 'super_admin'
  | 'system_admin'
  | 'camp_manager'
  | 'admin'
  | 'hr_manager'
  | 'hr_officer'
  | 'unit_commander'
  | 'department_manager'
  | 'attendance_officer'
  | 'reviewer'
  | 'report_viewer'
  | 'supervisor'
  | 'payroll_officer'
  | 'employee';

export type RoleCode = BuiltInRoleCode | (string & {});

export type PermissionMatrix = Partial<Record<ModuleKey, PermissionAction[]>>;

export type OverrideEffect = 'grant' | 'revoke' | 'default';

export interface Role {
  id: string;
  code: RoleCode;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  isSystem: boolean;
  permissions: PermissionMatrix;
}

export interface UserPermissionOverride {
  id: string;
  userId: string;
  module: ModuleKey;
  action: PermissionAction;
  effect: OverrideEffect;
}

export type AuthMethod =
  | 'password'
  | 'whatsapp_otp'
  | 'email_otp'
  | 'biometric_fingerprint'
  | 'google_firebase'
  | 'email_firebase'
  | 'phone_firebase';

export interface BiometricCredential {
  id: string;
  userId: string;
  username: string;
  displayNameAr: string;
  displayNameEn: string;
  credentialId: string;
  mode: 'webauthn_platform' | 'simulated_preview';
  deviceLabel: string;
  bindingHash: string;
  isActive: boolean;
  createdAt: string;
  lastUsedAt?: string;
}

export type SensitiveHrAction =
  | 'salary_view'
  | 'payroll_approve'
  | 'leave_approve'
  | 'rollcall_approve';

export interface BiometricStepUpGrant {
  verifiedAt: number;
  expiresAt: number;
  credentialId: string;
  mode: 'webauthn_platform' | 'simulated_preview';
  deviceLabel: string;
  lastAction: SensitiveHrAction;
}

export interface FirebaseSyncStats {
  authReady: boolean;
  connected: boolean;
  uid: string | null;
  email: string | null;
  phoneNumber: string | null;
  emailVerified: boolean;
  isAdmin: boolean;
  employeesCount: number;
  employeePhotosCount: number;
  locationsCount: number;
  attendanceCount: number;
  leavesCount: number;
  fcmSupported: boolean;
  fcmPermission: NotificationPermission | 'unsupported';
  fcmCurrentToken: string | null;
  fcmTokensCount: number;
  pushNotificationsCount: number;
  usersCount?: number;
  indexedDbEnabled?: boolean;
  indexedDbMode?: 'indexeddb-multi-tab' | 'indexeddb-single-tab' | 'memory-fallback';
  cacheFromLocal?: boolean;
  hasPendingWrites?: boolean;
  lastSyncedAt?: string | null;
  pendingCloudMutationsCount?: number;
  failedCloudMutationsCount?: number;
  lastSyncError?: string | null;
}

export interface UserAccount {
  id: string;
  employeeId: string;
  employeeNumber?: string;
  username: string;
  email: string;
  phone: string;
  passwordHash: string;
  roleCode: RoleCode;
  assignedDepartmentId?: string;
  assignedSiteId?: string;
  assignedUnitId?: string;
  approvalStatus?: 'pending_approval' | 'approved' | 'rejected';
  registrationStatus?: 'pending_approval' | 'approved' | 'rejected';
  isActive: boolean;
  isLocked: boolean;
  mustChangePassword: boolean;
  emailVerified: boolean;
  phoneVerified: boolean;
  lastLoginAt?: string;
  unlockedAt?: string;
  createdAt: string;
  profileCompleted?: boolean;
  profileCompletedAt?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  addressAr?: string;
  firebaseUid?: string;
  pendingCloudSync?: boolean;
}

export interface OtpVerification {
  id: string;
  target: string;
  channel: 'whatsapp' | 'email';
  purpose: 'login' | 'register' | 'reset_password' | 'verify_channel';
  codeHash: string;
  expiresAt: string;
  attempts: number;
  maxAttempts: number;
  resendAvailableAt: string;
  verified: boolean;
  createdAt: string;
}

export interface LoginAttempt {
  id: string;
  identifier: string;
  method: AuthMethod;
  ipAddress: string;
  userAgent: string;
  success: boolean;
  reason?: string;
  createdAt: string;
}

export interface UserSession {
  id: string;
  userId: string;
  deviceLabel: string;
  ipAddress: string;
  csrfToken: string;
  createdAt: string;
  lastActiveAt: string;
  isActive: boolean;
}

export interface UserDevice {
  id: string;
  userId: string;
  deviceName: string;
  platform: string;
  fingerprint: string;
  trusted: boolean;
  lastUsedAt: string;
}

export interface Branch {
  id: string;
  code: string;
  nameAr: string;
  nameEn: string;
  cityAr: string;
  cityEn: string;
  isDeleted?: boolean;
  deletedAt?: string;
  deletedByUid?: string;
  deletedByName?: string;
}

export interface Department {
  id: string;
  branchId: string;
  parentDepartmentId?: string;
  level?: 'directorate' | 'section';
  defaultSiteId?: string;
  code: string;
  nameAr: string;
  nameEn: string;
  managerEmployeeId?: string;
  isDeleted?: boolean;
  deletedAt?: string;
  deletedByUid?: string;
  deletedByName?: string;
}

export interface JobTitle {
  id: string;
  titleAr: string;
  titleEn: string;
  grade: string;
}

export interface WorkLocation {
  id: string;
  branchId: string;
  departmentId?: string;
  code?: string;
  nameAr: string;
  nameEn: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  isActive: boolean;
  isDeleted?: boolean;
  deletedAt?: string;
  deletedByUid?: string;
  deletedByName?: string;
}

export interface Shift {
  id: string;
  code: string;
  nameAr: string;
  nameEn: string;
  startTime: string;
  endTime: string;
  graceMinutes: number;
}

export type EmployeeStatus = 'active' | 'on_leave' | 'suspended';

export interface Employee {
  id: string;
  employeeNumber: string;
  nationalId: string;
  fullNameAr: string;
  fullNameEn: string;
  rankAr: string;
  rankEn: string;
  phone: string;
  email: string;
  branchId: string;
  departmentId: string;
  unitId?: string;
  jobTitleId: string;
  workLocationId: string;
  shiftId: string;
  baseSalary: number;
  housingAllowance: number;
  transportAllowance: number;
  fieldAllowance: number;
  status: EmployeeStatus;
  joinDate: string;
  photoUrl?: string;
  photoStoragePath?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  addressAr?: string;
  administrativeNotes?: string;
  isDeleted?: boolean;
  deletedAt?: string;
  deletedByUid?: string;
  deletedByName?: string;
}

export type RollCallPeriod = 'morning' | 'evening' | 'night';

export type RollCallStatus =
  | 'PRESENT'
  | 'ABSENT'
  | 'LEAVE'
  | 'SICK'
  | 'OFFICIAL_ASSIGNMENT'
  | 'SUSPENDED'
  | 'NOT_RECORDED';

export type SessionWorkflowStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'APPROVED'
  | 'REJECTED'
  | 'CLOSED';

export interface PeriodScheduleConfig {
  period: RollCallPeriod;
  labelAr: string;
  labelEn: string;
  startTime: string;
  endTime: string;
  cutoffMinutes: number;
}

export interface AbsenceReason {
  id: string;
  code: string;
  nameAr: string;
  nameEn: string;
  category: 'ABSENT' | 'SICK' | 'LEAVE' | 'OFFICIAL_ASSIGNMENT' | 'SUSPENDED';
  requiresNote?: boolean;
  isActive: boolean;
}

export interface AdministrativeUnit {
  id: string;
  departmentId: string;
  siteId?: string;
  code: string;
  nameAr: string;
  nameEn: string;
  commanderEmployeeId?: string;
  isDeleted?: boolean;
  deletedAt?: string;
  deletedByUid?: string;
  deletedByName?: string;
}

export interface RollCallRevision {
  id: string;
  recordId: string;
  sessionId: string;
  employeeId: string;
  oldStatus: RollCallStatus;
  newStatus: RollCallStatus;
  oldNotes?: string;
  newNotes?: string;
  reason: string;
  actorUserId: string;
  actorName: string;
  isExceptionalOverride: boolean;
  changedAt: string;
}

export interface RollCallRecord {
  id: string;
  sessionId: string;
  employeeId: string;
  employeeNumber: string;
  employeeNameAr: string;
  employeeNameEn: string;
  departmentId: string;
  siteId: string;
  unitId?: string;
  attendanceDate: string;
  period: RollCallPeriod;
  status: RollCallStatus;
  absenceReasonId?: string;
  notes?: string;
  medicalNotes?: string;
  recordedByUserId?: string;
  recordedByName?: string;
  recordedAt?: string;
  approvalStatus: 'pending' | 'approved' | 'rejected';
  syncState?: 'synced' | 'pending_sync' | 'conflict';
  revisions?: RollCallRevision[];
}

export interface RollCallSession {
  id: string;
  attendanceDate: string;
  period: RollCallPeriod;
  siteId: string;
  departmentId?: string;
  unitId?: string;
  workflowStatus: SessionWorkflowStatus;
  officerUserId: string;
  officerName: string;
  duplicateOverrideReason?: string;
  duplicateOverrideBy?: string;
  submittedByUserId?: string;
  submittedByName?: string;
  submittedAt?: string;
  reviewedByUserId?: string;
  reviewedByName?: string;
  reviewedAt?: string;
  approvedByUserId?: string;
  approvedByName?: string;
  approvedAt?: string;
  closedByUserId?: string;
  closedByName?: string;
  closedAt?: string;
  rejectionReason?: string;
  lockVersion: number;
  syncState?: 'synced' | 'pending_sync' | 'conflict';
  createdAt: string;
  updatedAt: string;
}

export type OfflineMutationType =
  | 'CREATE_SESSION'
  | 'SAVE_RECORDS'
  | 'SUBMIT_SESSION'
  | 'EXCEPTIONAL_EDIT';

export interface OfflineRollCallMutation {
  id: string;
  dedupeKey: string;
  type: OfflineMutationType;
  sessionId: string;
  expectedLockVersion?: number;
  payload: Record<string, unknown>;
  createdAt: string;
  status: 'queued' | 'synced' | 'conflict';
  conflictMessageAr?: string;
  conflictMessageEn?: string;
}

export type DeviceApprovalStatus = 'pending' | 'approved' | 'revoked';

export interface AttendanceDevice {
  id: string;
  employeeId: string;
  deviceUid: string;
  deviceModel: string;
  osVersion: string;
  status: DeviceApprovalStatus;
  registeredAt: string;
}

export type PunchType = 'check_in' | 'check_out';
export type AttendanceStatus = 'accepted' | 'rejected';
export type FaceMatchStatus = 'verified' | 'mismatch' | 'no_profile_photo' | 'skipped';

export interface FaceVerificationResult {
  status: FaceMatchStatus;
  confidenceScore: number;
  livenessPassed: boolean;
  profilePhotoUsed: boolean;
  checkedAt: string;
  notesAr: string;
  notesEn: string;
}

export interface AttendanceRecord {
  id: string;
  employeeId: string;
  supervisorId?: string;
  workLocationId: string;
  attendanceDate: string; // YYYY-MM-DD
  punchType: PunchType;
  punchedAt: string;
  latitude: number;
  longitude: number;
  gpsAccuracyMeters: number;
  distanceMeters: number;
  status: AttendanceStatus;
  acceptedLock: 1 | null;
  rejectionReasonAr?: string;
  rejectionReasonEn?: string;
  isBatch: boolean;
  isOnTime: boolean;
  photoId?: string;
  faceMatchStatus?: FaceMatchStatus;
  faceMatchScore?: number;
}

export type StorageDriver = 'local' | 'gcs' | 'firebase_storage';

export interface AttendancePhoto {
  id: string;
  attendanceId: string;
  employeeId: string;
  imageUrl: string;
  storageDriver: StorageDriver;
  storagePath?: string;
  capturedAt: string;
  distanceMeters: number;
  attendanceDate: string;
  faceMatchStatus?: FaceMatchStatus;
  faceMatchScore?: number;
}

export interface LeaveType {
  id: string;
  code: string;
  nameAr: string;
  nameEn: string;
  annualQuota: number;
  isPaid: boolean;
}

export interface LeaveBalance {
  id: string;
  employeeId: string;
  leaveTypeId: string;
  year: number;
  entitledDays: number;
  usedDays: number;
  pendingDays: number;
  // Computed: entitledDays - usedDays - pendingDays
  remainingDays: number;
}

export type RequestStatus = 'pending' | 'approved' | 'rejected';

export interface LeaveRequest {
  id: string;
  employeeId: string;
  leaveTypeId: string;
  startDate: string;
  endDate: string;
  totalDays: number;
  reason: string;
  status: RequestStatus;
  createdAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
}

export interface Holiday {
  id: string;
  nameAr: string;
  nameEn: string;
  date: string;
  endDate: string;
  isOfficial: boolean;
}

export interface OvertimeRequest {
  id: string;
  employeeId: string;
  workDate: string;
  hours: number;
  multiplier: number;
  reason: string;
  status: RequestStatus;
  createdAt: string;
}

export interface PayrollItem {
  id: string;
  payrollId: string;
  employeeId: string;
  baseSalary: number;
  allowances: number;
  overtimePay: number;
  deductions: number;
  advanceDeduction: number;
  netSalary: number;
}

export type PayrollStatus = 'draft' | 'paid';

export interface PayrollRun {
  id: string;
  month: string; // YYYY-MM
  status: PayrollStatus;
  totalGross: number;
  totalDeductions: number;
  totalAdvanceRecovered: number;
  totalNet: number;
  employeeCount: number;
  generatedAt: string;
  paidAt?: string;
  items: PayrollItem[];
}

export interface AdvanceInstallment {
  id: string;
  advanceId: string;
  installmentNumber: number;
  dueMonth: string;
  amount: number;
  isPaid: boolean;
  paidAt?: string;
}

export interface EmployeeAdvance {
  id: string;
  employeeId: string;
  amount: number;
  installmentsCount: number;
  monthlyInstallment: number;
  paidAmount: number;
  remainingAmount: number;
  reason: string;
  status: RequestStatus;
  createdAt: string;
  installments: AdvanceInstallment[];
}

export type ApprovalEntityType = 'leave' | 'overtime' | 'advance' | 'device';

export interface ApprovalRequest {
  id: string;
  entityType: ApprovalEntityType;
  entityId: string;
  requesterEmployeeId: string;
  titleAr: string;
  titleEn: string;
  summaryAr: string;
  summaryEn: string;
  status: RequestStatus;
  createdAt: string;
  decidedBy?: string;
  decidedAt?: string;
  decisionNote?: string;
}

export type NotificationAudienceType =
  | 'individual'
  | 'department'
  | 'branch'
  | 'role'
  | 'selected'
  | 'all';

export interface SendNotificationParams {
  audienceType: NotificationAudienceType;
  targetEmployeeIds?: string[];
  departmentId?: string;
  branchId?: string;
  roleCode?: RoleCode;
  category: NotificationItem['category'];
  titleAr: string;
  titleEn?: string;
  bodyAr: string;
  bodyEn?: string;
  viaFcm?: boolean;
}

export interface NotificationItem {
  id: string;
  userId: string; // 'all' or specific userId
  employeeId?: string;
  senderUserId?: string;
  senderNameAr?: string;
  senderNameEn?: string;
  audienceType?: NotificationAudienceType;
  audienceLabelAr?: string;
  audienceLabelEn?: string;
  batchId?: string;
  entityId?: string;
  viaFcm?: boolean;
  category: 'security' | 'attendance' | 'approval' | 'payroll' | 'system';
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
  isRead: boolean;
  createdAt: string;
}

export interface FcmDeviceTokenRecord {
  tokenId: string;
  ownerUid: string;
  employeeId: string;
  employeeNumber: string;
  token: string;
  platform: 'web' | 'android' | 'pwa';
  isActive: boolean;
  updatedAt: string;
}

export interface PushNotificationRecord {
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
  isRead: boolean;
  fcmDelivered: boolean;
  createdAt: string;
}

export interface LivePushToast {
  id: string;
  category: 'leave_decision' | 'attendance_status' | 'system';
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
  statusBadge?: string;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorUserId: string;
  actorName: string;
  actorRole?: string;
  action: string;
  entity: string;
  entityId: string;
  outcome?: 'allowed' | 'denied';
  changesSummary?: string;
  detailsAr: string;
  detailsEn: string;
  ipAddress: string;
  createdAt: string;
}

export type DbDriver = 'firestore' | 'mysql' | 'postgres' | 'php_api' | 'localstorage';

export type PendingCloudOpType =
  | 'attendance'
  | 'employee'
  | 'branch'
  | 'department'
  | 'location'
  | 'unit'
  | 'shift'
  | 'device'
  | 'leave'
  | 'holiday'
  | 'overtime'
  | 'advance'
  | 'payroll'
  | 'approval'
  | 'user'
  | 'role'
  | 'notification'
  | 'settings'
  | 'rollcall'
  | 'audit'
  | 'restore'
  | 'generic';

export interface PendingCloudOp {
  id: string;
  dedupeKey: string;
  opType: PendingCloudOpType;
  collection: string;
  entityId: string;
  payload: Record<string, unknown>;
  createdAt: string;
  attempts: number;
  status: 'pending' | 'failed';
  lastError?: string;
}

export interface SystemBackupRecord {
  id: string;
  label: string;
  triggerType: 'manual' | 'auto' | 'pre_restore';
  createdByUid: string;
  createdByName: string;
  recordCounts: Record<string, number>;
  checksum: string;
  sizeBytes: number;
  appVersion: string;
  createdAt: string;
  payloadJson?: string;
}

export interface RestorePreviewSummary {
  backupId: string;
  label: string;
  createdAt: string;
  checksumValid: boolean;
  countsByCollection: Record<string, { inBackup: number; netNew: number; updated: number }>;
  totalRecordsInBackup: number;
}

export interface DbConfigState {
  activeEngine: DbDriver;
  storageDriver: StorageDriver;
  cloudSqlHost: string;
  cloudSqlPort: string;
  cloudSqlDbName: string;
  cloudSqlUser: string;
  cloudSqlConnectionName: string;
  firestoreProjectId: string;
  phpApiBaseUrl: string;
  lastTestedAt?: string;
  lastTestStatus?: 'ok' | 'error';
  lastTestMessage?: string;
}

export interface SystemSettings {
  orgNameAr: string;
  orgNameEn: string;
  divisionCode: string;
  defaultLanguage: Language;
  gpsMaxAccuracyMeters: number;
  selfieRequired: boolean;
  defaultOvertimeMultiplier: number;
  requirePasswordChangeOnFirstLogin: boolean;
  otpTtlSeconds: number;
  otpMaxAttempts: number;
  otpResendCooldownSeconds: number;
  whatsappApiConfigured: boolean;
  smtpConfigured: boolean;
  maxFailedLoginAttempts: number;
  fcmEnabled?: boolean;
  fcmVapidKey?: string;
  biometricStepUpRequired?: boolean;
  biometricStepUpTtlMinutes?: number;
  periodSchedules?: PeriodScheduleConfig[];
  autoRemindIncompleteSessions?: boolean;
}

export interface HrmsDatabaseSnapshot {
  version: number;
  updatedAt: string;
  settings: SystemSettings;
  dbConfig: DbConfigState;
  roles: Role[];
  users: UserAccount[];
  userPermissionOverrides: UserPermissionOverride[];
  otpVerifications: OtpVerification[];
  loginAttempts: LoginAttempt[];
  sessions: UserSession[];
  userDevices: UserDevice[];
  biometricCredentials?: BiometricCredential[];
  branches: Branch[];
  departments: Department[];
  administrativeUnits?: AdministrativeUnit[];
  jobTitles: JobTitle[];
  workLocations: WorkLocation[];
  shifts: Shift[];
  employees: Employee[];
  attendanceDevices: AttendanceDevice[];
  attendanceRecords: AttendanceRecord[];
  attendancePhotos: AttendancePhoto[];
  absenceReasons?: AbsenceReason[];
  rollCallSessions?: RollCallSession[];
  rollCallRecords?: RollCallRecord[];
  offlineSyncQueue?: OfflineRollCallMutation[];
  leaveTypes: LeaveType[];
  leaveBalances: LeaveBalance[];
  leaveRequests: LeaveRequest[];
  holidays: Holiday[];
  overtimeRequests: OvertimeRequest[];
  payrollRuns: PayrollRun[];
  advances: EmployeeAdvance[];
  approvals: ApprovalRequest[];
  notifications: NotificationItem[];
  auditLogs: AuditLogEntry[];
}
