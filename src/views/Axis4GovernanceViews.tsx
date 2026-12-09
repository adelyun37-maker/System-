import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  BellOff,
  BellRing,
  Camera,
  CheckCheck,
  CheckCircle2,
  Clock,
  Cloud,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Filter,
  Fingerprint,
  KeyRound,
  Lock,
  LogOut,
  Megaphone,
  Plus,
  Printer,
  Search,
  Send,
  Shield,
  Sliders,
  Smartphone,
  Trash2,
  UploadCloud,
  User,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { AuthRbacConsole } from '../components/AuthRbacConsole';
import { EmployeeAvatar } from '../components/EmployeeAvatar';
import { GoogleHostingDbPanel } from '../components/GoogleHostingDbPanel';
import {
  getMonthDateBounds,
  MonthlyAttendanceLeavePdfReport,
  triggerPrintPdf,
} from '../components/MonthlyAttendanceLeavePdfReport';
import { useI18n } from '../contexts/I18nContext';
import { ALL_PERMISSION_ACTIONS, MODULES_META } from '../data/seedData';
import { validateProfilePhotoFile } from '../firebase/storage';
import { isNotificationVisibleToUser, useHrms } from '../store/hrmsStore';
import {
  AbsenceReason,
  ModuleKey,
  NotificationAudienceType,
  NotificationItem,
  OverrideEffect,
  PeriodScheduleConfig,
  PermissionAction,
  RoleCode,
  RollCallPeriod,
} from '../types/hrms';
import { checkPlatformBiometricAvailable } from '../utils/biometricAuth';
import { downloadCsvWithBom } from '../utils/csvExport';
import { downloadXlsxWorkbook } from '../utils/excelWorkbook';
import {
  calculateRollCallMetrics,
  canViewMedicalNotes,
  getPeriodSchedule,
  getRollCallStatusLabel,
  resolveRollCallPersonnel,
  WORKFLOW_STATUS_LABELS,
} from '../utils/rollCallEngine';
import {
  CORE_RBAC_ROLE_ORDER,
  filterDepartmentsForActor,
  filterEmployeesForActor,
  filterRollCallRecordsForActor,
  filterRollCallSessionsForActor,
  filterSitesForActor,
  getAllowedEmployeeIdSet,
  isGlobalHrReaderRole,
  isRegularEmployeeRole,
} from '../utils/rbac';

// 17. Auth Portal & OTP Console Preview
export const AuthPortalView: React.FC = () => {
  return <AuthRbacConsole />;
};

// 18. Profile & Security View
export const ProfileView: React.FC = () => {
  const { t, lang } = useI18n();
  const {
    db,
    currentUser,
    currentEmployee,
    firebaseSyncStats,
    hasPermission,
    updateOwnProfile,
    requestOtp,
    verifyOwnChannelOtp,
    changeOwnPassword,
    enrollBiometricLogin,
    revokeBiometricCredential,
    toggleTrustedDevice,
    revokeAllSessionsForUser,
    uploadOwnProfilePhoto,
    removeOwnProfilePhoto,
    simulatedOtps,
  } = useHrms();

  const canEditProfile = hasPermission('profile', 'edit');
  const [phone, setPhone] = useState(currentUser?.phone || '');
  const [email, setEmail] = useState(currentUser?.email || '');
  const [channelOtp, setChannelOtp] = useState('');
  const [verifyingChannel, setVerifyingChannel] = useState<'whatsapp' | 'email' | null>(null);
  const [curPwd, setCurPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [bioPlatformReady, setBioPlatformReady] = useState<boolean | null>(null);
  const [bioBusy, setBioBusy] = useState(false);
  const [needsSimBioFallback, setNeedsSimBioFallback] = useState(false);

  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [photoSaving, setPhotoSaving] = useState(false);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let mounted = true;
    checkPlatformBiometricAvailable().then((ready) => {
      if (mounted) setBioPlatformReady(ready);
    });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    };
  }, [photoPreviewUrl]);

  if (!currentUser) return null;

  const myDevices = db.userDevices.filter((d) => d.userId === currentUser.id);
  const myBiometrics = (db.biometricCredentials || []).filter(
    (c) => c.userId === currentUser.id && c.isActive
  );
  const myAttempts = db.loginAttempts.filter(
    (a) =>
      a.identifier.toLowerCase() === currentUser.username.toLowerCase() ||
      a.identifier.toLowerCase() === currentUser.email.toLowerCase() ||
      a.identifier.toLowerCase() === currentUser.phone.toLowerCase()
  );
  const myDepartment = currentEmployee
    ? db.departments.find((d) => d.id === currentEmployee.departmentId)
    : undefined;

  const clearPendingPhoto = () => {
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    setPhotoFile(null);
    setPhotoPreviewUrl(null);
    setUploadProgress(null);
    if (photoInputRef.current) photoInputRef.current.value = '';
  };

  const handlePhotoSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const check = validateProfilePhotoFile(file);
    if (!check.ok) {
      setMsg({
        ok: false,
        text: t(check.errorAr || 'ملف صورة غير صالح.', check.errorEn || 'Invalid image file.'),
      });
      e.target.value = '';
      return;
    }
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    setPhotoFile(file);
    setPhotoPreviewUrl(URL.createObjectURL(file));
    setMsg(null);
  };

  const handleSaveProfilePhoto = async () => {
    if (!photoFile) return;
    setPhotoSaving(true);
    setUploadProgress(0);
    const res = await uploadOwnProfilePhoto(photoFile, setUploadProgress);
    setPhotoSaving(false);
    setMsg({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
    if (res.ok) {
      clearPendingPhoto();
    } else {
      setUploadProgress(null);
    }
  };

  const handleRemoveProfilePhoto = async () => {
    setPhotoSaving(true);
    const res = await removeOwnProfilePhoto();
    setPhotoSaving(false);
    setMsg({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
  };

  const handleSaveContact = (e: React.FormEvent) => {
    e.preventDefault();
    const res = updateOwnProfile(phone, email);
    setMsg({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
  };

  const handleRequestVerify = async (channel: 'whatsapp' | 'email') => {
    setVerifyingChannel(channel);
    const res = await requestOtp(channel === 'whatsapp' ? phone : email, channel, 'verify_channel');
    setMsg({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
  };

  const handleConfirmVerify = async () => {
    if (!verifyingChannel) return;
    const res = await verifyOwnChannelOtp(
      verifyingChannel,
      verifyingChannel === 'whatsapp' ? phone : email,
      channelOtp
    );
    setMsg({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
    if (res.ok) {
      setVerifyingChannel(null);
      setChannelOtp('');
    }
  };

  const handlePwdChange = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await changeOwnPassword(curPwd, newPwd);
    setMsg({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
    if (res.ok) {
      setCurPwd('');
      setNewPwd('');
    }
  };

  const handleEnrollBiometric = async (allowFallback = false) => {
    setBioBusy(true);
    const res = await enrollBiometricLogin(allowFallback);
    setMsg({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
    if (res.needsFallbackConsent) {
      setNeedsSimBioFallback(true);
    } else if (res.ok) {
      setNeedsSimBioFallback(false);
    }
    setBioBusy(false);
  };

  const handleRevokeBiometric = async (credId: string) => {
    const res = await revokeBiometricCredential(credId);
    setMsg({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
  };

  const storageStatusText = currentEmployee?.photoUrl
    ? currentEmployee.photoStoragePath
      ? t('مخزنة في التخزين السحابي الآمن', 'Stored in Secure Cloud Storage')
      : t('مخزنة محلياً في قاعدة بيانات المنظومة', 'Stored locally in persistent snapshot')
    : t('لا توجد صورة شخصية مرفوعة بعد', 'No personal profile photo uploaded yet');

  return (
    <div className="space-y-6">
      {msg && (
        <div
          className={`p-3 rounded-lg border text-xs flex items-center justify-between gap-2 ${
            msg.ok
              ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
              : 'border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-red-900 dark:text-red-200'
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{msg.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setMsg(null)}
            className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10"
            aria-label={t('إغلاق', 'Dismiss')}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Personal Profile Photo Upload & Storage */}
      <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-5">
          <EmployeeAvatar
            employee={
              currentEmployee
                ? {
                    ...currentEmployee,
                    photoUrl: photoPreviewUrl || currentEmployee.photoUrl,
                  }
                : null
            }
            fallbackName={currentUser.username}
            size="xl"
            showStatusDot
          />

          <div className="flex-1 min-w-[240px] space-y-2.5">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {lang === 'ar'
                  ? currentEmployee?.fullNameAr || currentUser.username
                  : currentEmployee?.fullNameEn || currentUser.username}
              </h3>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                {currentEmployee && (
                  <>
                    <span>{lang === 'ar' ? currentEmployee.rankAr : currentEmployee.rankEn}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{currentEmployee.employeeNumber}</span>
                  </>
                )}
                {myDepartment && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{lang === 'ar' ? myDepartment.nameAr : myDepartment.nameEn}</span>
                  </>
                )}
              </div>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                {t('حالة الصورة:', 'Photo status:')}{' '}
                <span className="font-semibold text-teal-700 dark:text-teal-400">
                  {storageStatusText}
                </span>
              </p>
            </div>

            {canEditProfile && currentEmployee && (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handlePhotoSelected}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  disabled={photoSaving}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                >
                  <Camera className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                  {photoFile || currentEmployee.photoUrl
                    ? t('تغيير الصورة الشخصية', 'Change Profile Photo')
                    : t('رفع صورة شخصية', 'Upload Profile Photo')}
                </button>

                {photoFile && (
                  <>
                    <button
                      type="button"
                      onClick={handleSaveProfilePhoto}
                      disabled={photoSaving}
                      className="min-h-[38px] px-4 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                    >
                      <UploadCloud className="w-3.5 h-3.5" />
                      {photoSaving
                        ? t('جاري الحفظ...', 'Saving...')
                        : t('حفظ وتخزين الصورة', 'Save & Store Photo')}
                    </button>
                    <button
                      type="button"
                      onClick={clearPendingPhoto}
                      disabled={photoSaving}
                      className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap disabled:opacity-50"
                    >
                      {t('إلغاء', 'Cancel')}
                    </button>
                  </>
                )}

                {currentEmployee.photoUrl && !photoFile && (
                  <button
                    type="button"
                    onClick={handleRemoveProfilePhoto}
                    disabled={photoSaving}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900/70 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs font-semibold text-red-700 dark:text-red-400 inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {t('حذف الصورة', 'Remove Photo')}
                  </button>
                )}
              </div>
            )}

            {photoFile && (
              <p className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                {t('الملف المختار:', 'Selected file:')} {photoFile.name} ({Math.max(1, Math.round(photoFile.size / 1024))} KB) —{' '}
                {t('اضغط «حفظ وتخزين الصورة» لتأكيد التخزين.', 'Click "Save & Store Photo" to persist.')}
              </p>
            )}

            {uploadProgress !== null && (
              <div className="space-y-1 max-w-md">
                <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-teal-600 transition-all duration-200"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
                <p className="text-[11px] font-mono tabular-nums text-teal-700 dark:text-teal-400">
                  {t('جاري معالجة وتخزين الصورة:', 'Processing & storing photo:')} {uploadProgress}%
                </p>
              </div>
            )}

            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {firebaseSyncStats.connected && firebaseSyncStats.isAdmin
                ? t(
                    'الصيغ المدعومة: JPG و PNG و WebP (حد أقصى 5 ميجابايت) · يتم ضغط الصورة ورفعها سحابياً وحفظها في السجل.',
                    'Supported: JPG, PNG, WebP (max 5 MB) · Compressed and stored in secure cloud storage.'
                  )
                : t(
                    'الصيغ المدعومة: JPG و PNG و WebP (حد أقصى 5 ميجابايت) · يتم ضغط الصورة تلقائياً وحفظها في ملفك الشخصي بالمنظومة.',
                    'Supported: JPG, PNG, WebP (max 5 MB) · Automatically compressed and persisted in your profile record.'
                  )}
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Contact & Channel OTP Verification */}
        <form
          onSubmit={handleSaveContact}
          className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4"
        >
          <h3 className="text-sm font-semibold">{t('بيانات التواصل وتوثيق القنوات', 'Contact & Channel Verification')}</h3>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs text-slate-600 dark:text-slate-400">{t('رقم الجوال', 'Phone')}</label>
              <span className="text-[11px] font-semibold">
                {currentUser.phoneVerified
                  ? t('موثق WhatsApp', 'Verified')
                  : t('غير موثق', 'Unverified')}
              </span>
            </div>
            <div className="flex gap-2">
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                dir="ltr"
                className="flex-1 px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <button
                type="button"
                onClick={() => handleRequestVerify('whatsapp')}
                className="px-3 py-2 rounded-lg border border-teal-700 text-teal-700 dark:text-teal-400 text-xs font-semibold"
              >
                {t('توثيق OTP', 'Verify OTP')}
              </button>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs text-slate-600 dark:text-slate-400">{t('البريد الإلكتروني', 'Email')}</label>
              <span className="text-[11px] font-semibold">
                {currentUser.emailVerified ? t('موثق SMTP', 'Verified') : t('غير موثق', 'Unverified')}
              </span>
            </div>
            <div className="flex gap-2">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                dir="ltr"
                className="flex-1 px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <button
                type="button"
                onClick={() => handleRequestVerify('email')}
                className="px-3 py-2 rounded-lg border border-teal-700 text-teal-700 dark:text-teal-400 text-xs font-semibold"
              >
                {t('توثيق OTP', 'Verify OTP')}
              </button>
            </div>
          </div>

          {verifyingChannel && (
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex gap-2">
                <input
                  value={channelOtp}
                  onChange={(e) => setChannelOtp(e.target.value)}
                  placeholder="6-digit OTP"
                  dir="ltr"
                  className="flex-1 px-3 py-1.5 text-xs font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
                <button
                  type="button"
                  onClick={handleConfirmVerify}
                  className="px-3 py-1.5 rounded bg-teal-700 text-white text-xs font-semibold"
                >
                  {t('تأكيد', 'Confirm')}
                </button>
              </div>
              {simulatedOtps[0] && (
                <p className="text-[11px] font-mono text-amber-700 dark:text-amber-400">
                  Sandbox OTP: {simulatedOtps[0].code}
                </p>
              )}
            </div>
          )}

          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
          >
            {t('حفظ بيانات التواصل', 'Save Contact Info')}
          </button>
        </form>

        {/* Change Password & Terminate All Sessions */}
        <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
          <form onSubmit={handlePwdChange} className="space-y-3">
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              {t('تغيير كلمة المرور', 'Change Account Password')}
            </h3>
            <input
              type="password"
              required
              placeholder={t('كلمة المرور الحالية', 'Current Password')}
              value={curPwd}
              onChange={(e) => setCurPwd(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              type="password"
              required
              placeholder={t('كلمة المرور الجديدة (8 أحرف فأكثر)', 'New Password (min 8 chars)')}
              value={newPwd}
              onChange={(e) => setNewPwd(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs font-semibold"
            >
              {t('تحديث كلمة المرور', 'Update Password')}
            </button>
          </form>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold">{t('إدارة الجلسات النشطة', 'Active Sessions')}</p>
              <p className="text-[11px] text-slate-500">
                {t('تسجيل الخروج الفوري من جميع الأجهزة والمتصفحات', 'Terminate all active sessions immediately')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => revokeAllSessionsForUser(currentUser.id)}
              className="px-3 py-2 rounded-lg border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              {t('خروج من كل الأجهزة', 'Revoke All Sessions')}
            </button>
          </div>
        </div>
      </div>

      {/* Biometric / Fingerprint Login Enrollment */}
      <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-teal-700 text-white flex items-center justify-center shrink-0">
              <Fingerprint className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                {t('تسجيل الدخول بالبصمة (WebAuthn / Passkeys)', 'Fingerprint / Biometric Login (WebAuthn / Passkeys)')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t(
                  'ربط مستشعر البصمة أو Face ID في هذا الجهاز لتسجيل الدخول السريع والآمن دون إدخال كلمة المرور.',
                  'Bind this device fingerprint sensor or Face ID for fast biometric sign-in.'
                )}
              </p>
              <p className="text-[11px] font-mono text-slate-500 mt-1">
                {bioPlatformReady === null
                  ? t('جاري فحص دعم المستشعر الحيوي...', 'Checking platform biometric sensor...')
                  : bioPlatformReady
                  ? t('المستشعر الحيوي للمنصة متاح (WebAuthn Platform)', 'Platform Biometric Authenticator Ready')
                  : t(
                      'بصمة النظام مقيدة أو غير متوفرة في وضع المعاينة — يمكن استخدام بصمة معاينة محلية للاختبار',
                      'Hardware WebAuthn restricted in preview iframe — local preview passkey fallback available'
                    )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={bioBusy}
              onClick={() => handleEnrollBiometric(false)}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap disabled:opacity-60"
            >
              <Fingerprint className="w-4 h-4 shrink-0" />
              {bioBusy
                ? t('جاري تفعيل البصمة...', 'Enrolling fingerprint...')
                : t('ربط بصمة هذا الجهاز', 'Enroll Device Fingerprint')}
            </button>

            {needsSimBioFallback && (
              <button
                type="button"
                disabled={bioBusy}
                onClick={() => handleEnrollBiometric(true)}
                className="min-h-[40px] px-4 py-2 rounded-lg border border-amber-400 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 hover:bg-amber-100 dark:hover:bg-amber-900/40 text-amber-900 dark:text-amber-200 text-xs font-semibold whitespace-nowrap disabled:opacity-60"
              >
                {t('تفعيل بصمة المعاينة المحلية للاختبار', 'Enable Preview Biometric Passkey')}
              </button>
            )}
          </div>
        </div>

        {myBiometrics.length === 0 ? (
          <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs text-slate-500 dark:text-slate-400">
            {t(
              'لا توجد بصمات مسجلة لهذا الحساب بعد. اضغط «ربط بصمة هذا الجهاز» لتسجيل البصمة الأولى.',
              'No biometric passkeys enrolled for this account yet. Click "Enroll Device Fingerprint" to bind this device.'
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
            {myBiometrics.map((cred) => (
              <div
                key={cred.id}
                className="p-3 flex flex-wrap items-center justify-between gap-3 text-xs bg-white dark:bg-slate-900 first:rounded-t-lg last:rounded-b-lg"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-slate-900 dark:text-white">{cred.deviceLabel}</span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                      {cred.mode === 'webauthn_platform' ? 'WebAuthn Passkey' : t('بصمة معاينة محلية', 'Preview Passkey')}
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                    {t('تاريخ الربط:', 'Enrolled:')} {cred.createdAt.slice(0, 16).replace('T', ' ')}
                    {cred.lastUsedAt
                      ? ` · ${t('آخر دخول:', 'Last used:')} ${cred.lastUsedAt.slice(0, 16).replace('T', ' ')}`
                      : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleRevokeBiometric(cred.id)}
                  className="px-3 py-1.5 rounded-md border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {t('إلغاء البصمة', 'Revoke')}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Trusted Devices & Recent Login Attempts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
          <h4 className="text-sm font-semibold">{t('الأجهزة الموثوقة', 'Trusted Devices')}</h4>
          {myDevices.map((d) => (
            <div key={d.id} className="flex items-center justify-between text-xs py-2 border-b border-slate-200 dark:border-slate-800 last:border-0">
              <div>
                <p className="font-semibold">{d.deviceName}</p>
                <p className="text-slate-500 font-mono">{d.platform} · {d.fingerprint}</p>
              </div>
              <button
                type="button"
                onClick={() => toggleTrustedDevice(d.id)}
                className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-xs"
              >
                {d.trusted ? t('موثوق (إلغاء)', 'Trusted (Revoke)') : t('تفعيل الثقة', 'Trust')}
              </button>
            </div>
          ))}
        </div>

        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
          <h4 className="text-sm font-semibold">{t('آخر محاولات الدخول', 'Recent Login Attempts')}</h4>
          <div className="space-y-2 text-xs max-h-56 overflow-y-auto">
            {myAttempts.slice(0, 8).map((a) => (
              <div key={a.id} className="flex items-center justify-between py-1.5 border-b border-slate-200 dark:border-slate-800 last:border-0">
                <div>
                  <span className="font-mono font-semibold">{a.method}</span> ·{' '}
                  <span className="font-mono text-slate-500">{a.ipAddress}</span>
                </div>
                <span className={a.success ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-red-600 font-semibold'}>
                  {a.success ? t('ناجح', 'Success') : a.reason || t('فشل', 'Failed')}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

// 19. Accounts & User Permission Overrides View
export const AccountsView: React.FC = () => {
  const { t, lang } = useI18n();
  const {
    db,
    currentUser,
    hasPermission,
    createUserAccount,
    approvePendingRegistration,
    refreshServerUsersForLog,
    toggleUserActive,
    toggleUserLock,
    changeUserRole,
    updateUserScope,
    revokeAllSessionsForUser,
    setUserPermissionOverride,
  } = useHrms();

  const canCreateAccount = hasPermission('accounts', 'create');

  useEffect(() => {
    void refreshServerUsersForLog();
  }, [refreshServerUsersForLog]);

  const suggestUsernameFromEmp = (empIdVal: string) => {
    const emp = db.employees.find((e) => e.id === empIdVal);
    if (!emp) return '';
    const emailPrefix = emp.email.includes('@') ? emp.email.split('@')[0] : '';
    const raw = emailPrefix || emp.employeeNumber.toLowerCase();
    return raw.replace(/[^a-zA-Z0-9._-]/g, '.').replace(/^\.+|\.+$/g, '').slice(0, 32);
  };

  const firstUnregisteredEmp =
    db.employees.find((e) => !e.isDeleted && !db.users.some((u) => u.employeeId === e.id)) ||
    db.employees.find((e) => !e.isDeleted) ||
    db.employees[0];

  const [search, setSearch] = useState('');
  const [selectedUserId, setSelectedUserId] = useState<string>(db.users[0]?.id || '');
  const [empId, setEmpId] = useState(firstUnregisteredEmp?.id || '');
  const [username, setUsername] = useState(() =>
    firstUnregisteredEmp ? suggestUsernameFromEmp(firstUnregisteredEmp.id) : ''
  );
  const [email, setEmail] = useState(firstUnregisteredEmp?.email || '');
  const [phone, setPhone] = useState(firstUnregisteredEmp?.phone || '+96650');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [mustChangePassword, setMustChangePassword] = useState(true);
  const [roleCode, setRoleCode] = useState<RoleCode>('employee');
  const [creating, setCreating] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const handleSelectEmployee = (nextEmpId: string) => {
    setEmpId(nextEmpId);
    const emp = db.employees.find((e) => e.id === nextEmpId);
    if (emp) {
      setEmail(emp.email || '');
      setPhone(emp.phone || '+96650');
      setUsername(suggestUsernameFromEmp(nextEmpId));
    }
  };

  const filteredUsers = db.users.filter((u) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const emp = db.employees.find((e) => e.id === u.employeeId);
    return (
      u.username.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (emp?.fullNameAr.toLowerCase().includes(q) ?? false) ||
      (emp?.fullNameEn.toLowerCase().includes(q) ?? false) ||
      (emp?.employeeNumber.toLowerCase().includes(q) ?? false)
    );
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setCreating(true);
    const res = await createUserAccount({
      employeeId: empId,
      username,
      email,
      phone,
      password,
      roleCode,
      mustChangePassword,
    });
    setCreating(false);
    setMsg({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
    if (res.ok) {
      setPassword('');
      const nextUnreg = db.employees.find(
        (emp) => !emp.isDeleted && emp.id !== empId && !db.users.some((u) => u.employeeId === emp.id)
      );
      if (nextUnreg) {
        handleSelectEmployee(nextUnreg.id);
      } else {
        setUsername('');
        setEmail('');
      }
    }
  };

  const targetUser = db.users.find((u) => u.id === selectedUserId) || db.users[0];

  const pendingRegistrations = db.users.filter((u) => u.approvalStatus === 'pending_approval');

  return (
    <div className="space-y-6">
      {msg && (
        <div
          className={`p-3 rounded-lg border text-xs flex items-center justify-between gap-2 ${
            msg.ok
              ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
              : 'border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-red-900 dark:text-red-200'
          }`}
        >
          <span>{msg.text}</span>
          <button
            type="button"
            onClick={() => setMsg(null)}
            className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10"
            aria-label={t('إغلاق', 'Dismiss')}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Pending Self-Registration Approvals */}
      {pendingRegistrations.length > 0 && (
        <div className="p-4 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/25 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-amber-900 dark:text-amber-200 flex items-center gap-2">
              <UserCheck className="w-4 h-4" />
              {t(
                `طلبات التسجيل الذكي المعلقة للاعتماد الإداري (${pendingRegistrations.length})`,
                `Pending Smart Registration Approvals (${pendingRegistrations.length})`
              )}
            </h3>
            <span className="text-[11px] text-amber-800 dark:text-amber-300">
              {t('لا يُفعّل الحساب إلا بعد موافقة الإدارة', 'Account stays inactive until approved')}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {pendingRegistrations.map((u) => {
              const emp = db.employees.find((e) => e.id === u.employeeId);
              return (
                <div
                  key={u.id}
                  className="p-3 rounded-lg border border-amber-200 dark:border-amber-800/70 bg-white dark:bg-slate-900 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 dark:text-white truncate">
                      {emp ? (lang === 'ar' ? emp.fullNameAr : emp.fullNameEn) : u.username}{' '}
                      <span className="font-mono text-slate-500">({emp?.employeeNumber || u.username})</span>
                    </p>
                    <p className="text-[11px] font-mono text-slate-500 truncate">{u.email}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        const res = approvePendingRegistration(u.id, 'approve');
                        setMsg({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
                      }}
                      className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold"
                    >
                      {t('تفعيل واعتماد', 'Approve')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const res = approvePendingRegistration(u.id, 'reject');
                        setMsg({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
                      }}
                      className="px-3 py-1.5 rounded-lg border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 font-semibold"
                    >
                      {t('رفض', 'Reject')}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* New Employee Registration Log */}
      <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            {t('سجل طلبات التسجيل الجديدة للموظفين', 'New Employee Registration Log')}
          </h3>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {t(
              'يعرض حالة التحقق من البريد والاعتماد الإداري لجميع طلبات التسجيل التلقائي',
              'Tracks email OTP verification & admin approval status for employee registrations'
            )}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-start border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                <th className="py-2 px-2 text-start font-semibold">{t('اسم الموظف', 'Employee Name')}</th>
                <th className="py-2 px-2 text-start font-semibold">{t('الرقم الوظيفي', 'Employee No.')}</th>
                <th className="py-2 px-2 text-start font-semibold">{t('البريد الإلكتروني', 'Email')}</th>
                <th className="py-2 px-2 text-start font-semibold">{t('تاريخ الطلب', 'Request Date')}</th>
                <th className="py-2 px-2 text-start font-semibold">{t('حالة التحقق', 'Verification')}</th>
                <th className="py-2 px-2 text-start font-semibold">{t('حالة الاعتماد', 'Approval Status')}</th>
                <th className="py-2 px-2 text-start font-semibold">{t('إجراء', 'Action')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {[...db.users]
                .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
                .slice(0, 20)
                .map((u) => {
                  const emp = db.employees.find((e) => e.id === u.employeeId);
                  const regStatus = u.registrationStatus || u.approvalStatus || 'approved';
                  return (
                    <tr key={`reglog_${u.id}`} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2 px-2 font-medium text-slate-900 dark:text-white">
                        {emp ? (lang === 'ar' ? emp.fullNameAr : emp.fullNameEn) : u.username}
                      </td>
                      <td className="py-2 px-2 font-mono text-slate-700 dark:text-slate-300">
                        {u.employeeNumber || emp?.employeeNumber || '—'}
                      </td>
                      <td className="py-2 px-2 font-mono text-slate-600 dark:text-slate-400" dir="ltr">
                        {u.email}
                      </td>
                      <td className="py-2 px-2 font-mono text-slate-500">
                        {u.createdAt ? new Date(u.createdAt).toLocaleDateString('en-CA') : '—'}
                      </td>
                      <td className="py-2 px-2">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold ${
                            u.emailVerified
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {u.emailVerified ? t('موثق بالبريد', 'Verified') : t('غير موثق', 'Unverified')}
                        </span>
                      </td>
                      <td className="py-2 px-2">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold border ${
                            regStatus === 'approved'
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                              : regStatus === 'rejected'
                              ? 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800'
                              : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-800'
                          }`}
                        >
                          {regStatus === 'approved'
                            ? t('معتمد ومفعّل', 'Approved')
                            : regStatus === 'rejected'
                            ? t('مرفوض', 'Rejected')
                            : t('بانتظار الاعتماد', 'Pending Approval')}
                        </span>
                      </td>
                      <td className="py-2 px-2">
                        {regStatus === 'pending_approval' ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                const res = approvePendingRegistration(u.id, 'approve');
                                setMsg({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
                              }}
                              className="px-2 py-1 rounded bg-emerald-700 hover:bg-emerald-800 text-white text-[10px] font-semibold"
                            >
                              {t('اعتماد', 'Approve')}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const res = approvePendingRegistration(u.id, 'reject');
                                setMsg({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
                              }}
                              className="px-2 py-1 rounded border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 text-[10px] font-semibold"
                            >
                              {t('رفض', 'Reject')}
                            </button>
                          </div>
                        ) : (
                          <span className="text-[10px] text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create User Form */}
      {canCreateAccount && (
        <form
          onSubmit={handleCreate}
          className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold flex items-center gap-2 text-slate-900 dark:text-white">
              <UserPlus className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              {t('إنشاء حساب دخول لموظف أو فرد جديد', 'Create Login Account for Employee / Personnel')}
            </h3>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {t(
                'يُحفظ الحساب في قاعدة البيانات ويُفعّل للدخول الفوري',
                'Saved to database and provisioned for immediate sign-in'
              )}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                {t('الموظف / الفرد *', 'Employee / Personnel *')}
              </label>
              <select
                value={empId}
                onChange={(e) => handleSelectEmployee(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {db.employees
                  .filter((e) => !e.isDeleted)
                  .map((e) => {
                  const hasAccount = db.users.some((u) => u.employeeId === e.id);
                  return (
                    <option key={e.id} value={e.id}>
                      {e.employeeNumber} · {lang === 'ar' ? e.fullNameAr : e.fullNameEn}
                      {hasAccount ? t(' (يمتلك حساباً)', ' (Has account)') : ''}
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                {t('اسم المستخدم *', 'Username *')}
              </label>
              <input
                required
                dir="ltr"
                placeholder="ahmed.1008"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full px-2.5 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                {t('البريد الإلكتروني *', 'Email Address *')}
              </label>
              <input
                required
                type="email"
                dir="ltr"
                placeholder="name@ef3.gov.sa"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-2.5 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                {t('رقم الجوال *', 'Phone Number *')}
              </label>
              <input
                required
                dir="ltr"
                placeholder="+966501110008"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-2.5 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                {t('كلمة المرور (8 أحرف فأكثر) *', 'Password (min 8 chars) *')}
              </label>
              <div className="relative">
                <input
                  required
                  type={showPassword ? 'text' : 'password'}
                  minLength={8}
                  dir="ltr"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full ps-2.5 pe-8 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute inset-y-0 end-2 flex items-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  aria-label={t('إظهار أو إخفاء كلمة المرور', 'Toggle password visibility')}
                >
                  {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                {t('الدور الوظيفي (الصلاحيات) *', 'Role & Permissions *')}
              </label>
              <select
                value={roleCode}
                onChange={(e) => setRoleCode(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {db.roles.map((r) => (
                  <option key={r.id} value={r.code}>
                    {lang === 'ar' ? r.nameAr : r.nameEn}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={mustChangePassword}
                onChange={(e) => setMustChangePassword(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-teal-700"
              />
              <span>
                {t(
                  'إلزام الموظف بتغيير كلمة المرور عند أول تسجيل دخول',
                  'Require password change on first sign-in'
                )}
              </span>
            </label>

            <button
              type="submit"
              disabled={creating}
              className="min-h-[38px] py-2 px-5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <UserPlus className="w-3.5 h-3.5" />
              {creating
                ? t('جاري إنشاء الحساب وحفظه...', 'Creating & Saving Account...')
                : t('إنشاء وحفظ الحساب', 'Create & Save Account')}
            </button>
          </div>
        </form>
      )}

      {/* Accounts Table */}
      <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('بحث باسم المستخدم، الاسم، الرقم الوظيفي، أو البريد...', 'Search username, name, employee ID, or email...')}
            className="w-full max-w-sm px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {t(`إجمالي الحسابات: ${filteredUsers.length}`, `Total accounts: ${filteredUsers.length}`)}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60">
              <tr>
                <th className="py-2.5 px-3 text-start">{t('المستخدم والموظف', 'Account & Personnel')}</th>
                <th className="py-2.5 px-3 text-start">{t('الدور', 'Role')}</th>
                <th className="py-2.5 px-3 text-start">{t('نطاق الصلاحية (الإدارة / الموقع)', 'Scope (Dept / Site)')}</th>
                <th className="py-2.5 px-3 text-start">{t('الحالة والمزامنة', 'Status & Sync')}</th>
                <th className="py-2.5 px-3 text-end">{t('إجراءات التحكم', 'Controls')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredUsers.map((u) => {
                const emp = db.employees.find((e) => e.id === u.employeeId);
                return (
                  <tr key={u.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-3">
                      <p className="font-mono font-semibold text-slate-900 dark:text-white">
                        {u.username}{' '}
                        {emp && (
                          <span className="font-sans font-normal text-slate-600 dark:text-slate-300">
                            · {lang === 'ar' ? emp.fullNameAr : emp.fullNameEn} ({emp.employeeNumber})
                          </span>
                        )}
                      </p>
                      <p className="text-slate-500 font-mono">{u.email} · {u.phone}</p>
                    </td>
                    <td className="py-2.5 px-3">
                      <select
                        value={u.roleCode}
                        onChange={(e) => changeUserRole(u.id, e.target.value)}
                        className="px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                      >
                        {db.roles.map((r) => (
                          <option key={r.id} value={r.code}>
                            {lang === 'ar' ? r.nameAr : r.nameEn}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex flex-col gap-1 min-w-[180px]">
                        <select
                          value={u.assignedDepartmentId || ''}
                          onChange={(e) => {
                            const res = updateUserScope(
                              u.id,
                              e.target.value || undefined,
                              u.assignedSiteId,
                              u.assignedUnitId
                            );
                            setMsg({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
                          }}
                          className="px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                        >
                          <option value="">{t('كل الإدارات', 'All Departments')}</option>
                          {db.departments
                            .filter((d) => !d.isDeleted)
                            .map((d) => (
                            <option key={d.id} value={d.id}>
                              {lang === 'ar' ? d.nameAr : d.nameEn}
                            </option>
                          ))}
                        </select>
                        <select
                          value={u.assignedSiteId || ''}
                          onChange={(e) => {
                            const res = updateUserScope(
                              u.id,
                              u.assignedDepartmentId,
                              e.target.value || undefined,
                              u.assignedUnitId
                            );
                            setMsg({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
                          }}
                          className="px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                        >
                          <option value="">{t('كل المواقع', 'All Sites')}</option>
                          {db.workLocations
                            .filter((l) => !l.isDeleted)
                            .map((l) => (
                            <option key={l.id} value={l.id}>
                              {lang === 'ar' ? l.nameAr : l.nameEn}
                            </option>
                          ))}
                        </select>
                        <select
                          value={u.assignedUnitId || ''}
                          onChange={(e) => {
                            const res = updateUserScope(
                              u.id,
                              u.assignedDepartmentId,
                              u.assignedSiteId,
                              e.target.value || undefined
                            );
                            setMsg({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
                          }}
                          className="px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                        >
                          <option value="">{t('كل الوحدات الإدارية', 'All Units')}</option>
                          {(db.administrativeUnits || [])
                            .filter((unit) => !unit.isDeleted)
                            .map((unit) => (
                            <option key={unit.id} value={unit.id}>
                              {lang === 'ar' ? unit.nameAr : unit.nameEn}
                            </option>
                          ))}
                        </select>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-medium ${
                            u.isLocked
                              ? 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900'
                              : u.approvalStatus === 'pending_approval'
                              ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-900'
                              : u.isActive
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {u.isLocked
                            ? t('مقفل أمنياً', 'Locked')
                            : u.approvalStatus === 'pending_approval'
                            ? t('بانتظار الاعتماد', 'Pending Approval')
                            : u.isActive
                            ? t('نشط', 'Active')
                            : t('معطل', 'Disabled')}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded-md text-[10px] inline-flex items-center gap-1 ${
                            u.pendingCloudSync
                              ? 'bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-900'
                              : 'bg-teal-50 dark:bg-teal-950/30 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-900'
                          }`}
                        >
                          <Cloud className="w-3 h-3" />
                          {u.pendingCloudSync
                            ? t('بانتظار المزامنة', 'Pending Sync')
                            : t('محفوظ في القاعدة', 'Saved in DB')}
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-end space-x-1.5 rtl:space-x-reverse whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setSelectedUserId(u.id)}
                        className="px-2 py-1 rounded border border-teal-300 text-teal-700 dark:text-teal-400"
                      >
                        {t('استثناءات', 'Overrides')}
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(currentUser && u.id === currentUser.id && u.isActive)}
                        onClick={() => {
                          const res = toggleUserActive(u.id);
                          setMsg({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
                        }}
                        className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40"
                      >
                        {u.isActive ? t('تعطيل', 'Disable') : t('تفعيل', 'Enable')}
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(currentUser && u.id === currentUser.id && !u.isLocked)}
                        onClick={() => {
                          const res = toggleUserLock(u.id);
                          setMsg({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
                        }}
                        className="px-2 py-1 rounded border border-amber-300 text-amber-700 dark:text-amber-400 disabled:opacity-40"
                      >
                        {u.isLocked ? t('فك القفل', 'Unlock') : t('قفل', 'Lock')}
                      </button>
                      <button
                        type="button"
                        onClick={() => revokeAllSessionsForUser(u.id)}
                        className="px-2 py-1 rounded border border-red-300 text-red-700 dark:text-red-400"
                      >
                        {t('إنهاء الجلسات', 'Kill Sessions')}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Per-User Overrides Editor */}
      {targetUser && (
        <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              {t('الاستثناءات الفردية للحساب:', 'User Permission Overrides:')}{' '}
              <span className="font-mono text-teal-700 dark:text-teal-400">{targetUser.username}</span>
            </h4>
          </div>

          <div className="overflow-x-auto max-h-80 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 sticky top-0">
                <tr>
                  <th className="py-2 px-3 text-start">{t('الوحدة', 'Module')}</th>
                  {ALL_PERMISSION_ACTIONS.map((act) => (
                    <th key={act} className="py-2 px-2 text-center font-mono">
                      {act}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {MODULES_META.map((m) => (
                  <tr key={m.key}>
                    <td className="py-1.5 px-3 font-medium whitespace-nowrap">
                      {lang === 'ar' ? m.titleAr : m.titleEn}
                    </td>
                    {ALL_PERMISSION_ACTIONS.map((act) => {
                      const ov = db.userPermissionOverrides.find(
                        (o) => o.userId === targetUser.id && o.module === m.key && o.action === act
                      );
                      const eff: OverrideEffect = ov?.effect || 'default';
                      return (
                        <td key={act} className="py-1 px-1 text-center">
                          <select
                            value={eff}
                            onChange={(e) =>
                              setUserPermissionOverride(
                                targetUser.id,
                                m.key,
                                act,
                                e.target.value as OverrideEffect
                              )
                            }
                            className={`px-1 py-0.5 text-[11px] font-mono rounded border ${
                              eff === 'grant'
                                ? 'border-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                                : eff === 'revoke'
                                ? 'border-red-400 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-300'
                                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-500'
                            }`}
                          >
                            <option value="default">def</option>
                            <option value="grant">grant</option>
                            <option value="revoke">revoke</option>
                          </select>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

// 20. RBAC Roles Matrix View
export const RolesView: React.FC = () => {
  const { t, lang } = useI18n();
  const { db, createCustomRole, toggleRolePermission } = useHrms();
  const [selectedRoleId, setSelectedRoleId] = useState<string>(db.roles[0]?.id || '');
  const [code, setCode] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [nameEn, setNameEn] = useState('');

  const sortedRoles = useMemo(() => {
    const orderMap = new Map(CORE_RBAC_ROLE_ORDER.map((c, idx) => [c, idx]));
    return [...db.roles].sort((a, b) => {
      const ia = orderMap.has(a.code) ? (orderMap.get(a.code) as number) : 99;
      const ib = orderMap.has(b.code) ? (orderMap.get(b.code) as number) : 99;
      return ia - ib;
    });
  }, [db.roles]);

  const granularHrKeys = new Set<ModuleKey>([
    'hr_suspend_account',
    'hr_manage_emp_number',
    'hr_manage_ranks',
    'hr_view_salary',
  ]);

  const selectedRole = sortedRoles.find((r) => r.id === selectedRoleId) || sortedRoles[0];

  const handleCreateRole = (e: React.FormEvent) => {
    e.preventDefault();
    createCustomRole({
      code,
      nameAr,
      nameEn: nameEn || nameAr,
      descriptionAr: 'دور مخصص',
      descriptionEn: 'Custom role',
    });
    setCode('');
    setNameAr('');
    setNameEn('');
  };

  return (
    <div className="space-y-5">
      <form
        onSubmit={handleCreateRole}
        className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 grid grid-cols-1 sm:grid-cols-4 gap-3"
      >
        <input
          required
          placeholder={t('رمز الدور (مثال auditor)', 'Role Code (e.g. auditor)')}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className="px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
        />
        <input
          required
          placeholder={t('اسم الدور (عربي)', 'Role Name (AR)')}
          value={nameAr}
          onChange={(e) => setNameAr(e.target.value)}
          className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
        />
        <input
          placeholder={t('اسم الدور (إنجليزي)', 'Role Name (EN)')}
          value={nameEn}
          onChange={(e) => setNameEn(e.target.value)}
          className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
        />
        <button
          type="submit"
          className="py-2 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
        >
          {t('إنشاء دور مخصص', 'Create Custom Role')}
        </button>
      </form>

      <div className="flex flex-wrap gap-2">
        {sortedRoles.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => setSelectedRoleId(r.id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors ${
              selectedRole?.id === r.id
                ? 'bg-teal-700 text-white border-teal-700'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200'
            }`}
          >
            {lang === 'ar' ? r.nameAr : r.nameEn} ({r.code})
          </button>
        ))}
      </div>

      {selectedRole && (
        <div className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 overflow-x-auto">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h4 className="text-sm font-semibold">
                {lang === 'ar' ? selectedRole.nameAr : selectedRole.nameEn}
              </h4>
              <p className="text-xs text-slate-500">
                {lang === 'ar' ? selectedRole.descriptionAr : selectedRole.descriptionEn}
              </p>
            </div>
            <Shield className="w-5 h-5 text-teal-700 dark:text-teal-400" />
          </div>

          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60">
              <tr>
                <th className="py-2.5 px-3 text-start">{t('الوحدة والصلاحيات المستقلة', 'Module & Granular HR Capabilities')}</th>
                {ALL_PERMISSION_ACTIONS.map((act) => (
                  <th key={act} className="py-2.5 px-2 text-center font-mono">
                    {act}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {MODULES_META.map((m) => {
                const granted = selectedRole.permissions[m.key] || [];
                const isGranular = granularHrKeys.has(m.key);
                return (
                  <tr
                    key={m.key}
                    className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                      isGranular ? 'bg-teal-50/40 dark:bg-teal-950/20' : ''
                    }`}
                  >
                    <td className="py-2 px-3 font-medium">
                      <span className="inline-flex items-center gap-1.5">
                        {isGranular && <KeyRound className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" />}
                        {lang === 'ar' ? m.titleAr : m.titleEn}
                      </span>
                    </td>
                    {ALL_PERMISSION_ACTIONS.map((act) => {
                      const checked = granted.includes(act);
                      return (
                        <td key={act} className="py-2 px-2 text-center">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleRolePermission(selectedRole.id, m.key, act)}
                            className="w-4 h-4 accent-teal-700 cursor-pointer"
                          />
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

type ReportKind =
  | 'monthly_pdf'
  | 'daily'
  | 'morning'
  | 'evening'
  | 'night'
  | 'absence'
  | 'leaves'
  | 'sick'
  | 'monthly'
  | 'by_department'
  | 'by_site'
  | 'revisions'
  | 'unapproved';

const REPORT_CATALOG: Array<{ key: ReportKind; ar: string; en: string }> = [
  { key: 'monthly_pdf', ar: 'التقرير الشهري للحضور والإجازات (PDF)', en: 'Monthly Attendance & Leaves (PDF)' },
  { key: 'daily', ar: '1. تقرير التحضير اليومي', en: '1. Daily Roll-Call' },
  { key: 'morning', ar: '2. التحضير الصباحي', en: '2. Morning Period' },
  { key: 'evening', ar: '3. التحضير المسائي', en: '3. Evening Period' },
  { key: 'night', ar: '4. التحضير الليلي', en: '4. Night Period' },
  { key: 'absence', ar: '5. تقرير الغياب', en: '5. Absence Report' },
  { key: 'leaves', ar: '6. تقرير الإجازات', en: '6. Leaves Report' },
  { key: 'sick', ar: '7. الحالات المرضية', en: '7. Sick Cases' },
  { key: 'monthly', ar: '8. الحضور الشهري', en: '8. Monthly Attendance' },
  { key: 'by_department', ar: '9. حسب الإدارة', en: '9. By Department' },
  { key: 'by_site', ar: '10. حسب الموقع الإداري', en: '10. By Site' },
  { key: 'revisions', ar: '11. سجل التعديلات', en: '11. Revisions & Audit' },
  { key: 'unapproved', ar: '12. الكشوف غير المعتمدة', en: '12. Unapproved Sheets' },
];

// 21. Monthly PDF + 12 Operational Roll-Call Reports, Excel (.xlsx), UTF-8 BOM CSV & RTL Print/PDF View
export const ReportsView: React.FC = () => {
  const { t, lang } = useI18n();
  const { db, currentUser, currentEmployee, hrCapabilities, recordSecurityAudit } = useHrms();
  const today = new Date().toISOString().slice(0, 10);
  const currentMonth = today.slice(0, 7);
  const initialBounds = getMonthDateBounds(currentMonth);

  const isEmployeeOnly = isRegularEmployeeRole(currentUser?.roleCode);
  const canPrepareReports = !isEmployeeOnly && hrCapabilities.canPrepareReports;
  const canExportReports = !isEmployeeOnly && hrCapabilities.canExportData;
  const canExportSalary = !isEmployeeOnly && hrCapabilities.canViewSalary && canExportReports;

  const [reportKind, setReportKind] = useState<ReportKind>('monthly_pdf');
  const [monthFilter, setMonthFilter] = useState(currentMonth);
  const [dateFrom, setDateFrom] = useState(initialBounds.from);
  const [dateTo, setDateTo] = useState(initialBounds.to);
  const [employeeFilter, setEmployeeFilter] = useState<string>('all');
  const [periodFilter, setPeriodFilter] = useState<'all' | RollCallPeriod>('all');
  const [departmentFilter, setDepartmentFilter] = useState<string>('all');
  const [siteFilter, setSiteFilter] = useState<string>('all');
  const [includeRollCallInPdf, setIncludeRollCallInPdf] = useState(true);
  const [includeGpsInPdf, setIncludeGpsInPdf] = useState(true);
  const [includeLeavesInPdf, setIncludeLeavesInPdf] = useState(true);
  const [exportDeniedMsg, setExportDeniedMsg] = useState<string | null>(null);

  const allowMedical = canViewMedicalNotes(currentUser?.roleCode);

  const scopedEmployees = useMemo(
    () =>
      filterEmployeesForActor({
        employees: db.employees,
        actor: currentUser,
        actorEmployee: currentEmployee,
        roles: db.roles,
        overrides: db.userPermissionOverrides,
      }),
    [db.employees, currentUser, currentEmployee, db.roles, db.userPermissionOverrides]
  );
  const allowedEmpIds = useMemo(
    () =>
      getAllowedEmployeeIdSet({
        employees: db.employees,
        actor: currentUser,
        actorEmployee: currentEmployee,
        roles: db.roles,
        overrides: db.userPermissionOverrides,
      }),
    [db.employees, currentUser, currentEmployee, db.roles, db.userPermissionOverrides]
  );
  const scopedDepts = useMemo(
    () => filterDepartmentsForActor(db.departments, currentUser, currentEmployee),
    [db.departments, currentUser, currentEmployee]
  );
  const scopedSites = useMemo(
    () => filterSitesForActor(db.workLocations, currentUser, currentEmployee),
    [db.workLocations, currentUser, currentEmployee]
  );

  const deptName = (id?: string) => {
    const d = db.departments.find((x) => x.id === id);
    return d ? (lang === 'ar' ? d.nameAr : d.nameEn) : id || '—';
  };
  const siteName = (id?: string) => {
    const l = db.workLocations.find((x) => x.id === id);
    return l ? (lang === 'ar' ? l.nameAr : l.nameEn) : id || '—';
  };
  const periodLabel = (p: RollCallPeriod) => {
    const sched = getPeriodSchedule(p, db.settings.periodSchedules);
    return lang === 'ar' ? sched.labelAr : sched.labelEn;
  };

  const scopedRollCallRecords = useMemo(
    () => filterRollCallRecordsForActor(db.rollCallRecords || [], allowedEmpIds, currentUser),
    [db.rollCallRecords, allowedEmpIds, currentUser]
  );
  const scopedRollCallSessions = useMemo(
    () => filterRollCallSessionsForActor(db.rollCallSessions || [], currentUser, currentEmployee),
    [db.rollCallSessions, currentUser, currentEmployee]
  );

  const filteredRecords = useMemo(() => {
    return scopedRollCallRecords.filter((r) => {
      if (employeeFilter !== 'all' && r.employeeId !== employeeFilter) return false;
      if (dateFrom && r.attendanceDate < dateFrom) return false;
      if (dateTo && r.attendanceDate > dateTo) return false;
      if (periodFilter !== 'all' && r.period !== periodFilter) return false;
      if (departmentFilter !== 'all' && r.departmentId !== departmentFilter) return false;
      if (siteFilter !== 'all' && r.siteId !== siteFilter) return false;
      return true;
    });
  }, [scopedRollCallRecords, employeeFilter, dateFrom, dateTo, periodFilter, departmentFilter, siteFilter]);

  const filteredSessions = useMemo(() => {
    return scopedRollCallSessions.filter((s) => {
      if (dateFrom && s.attendanceDate < dateFrom) return false;
      if (dateTo && s.attendanceDate > dateTo) return false;
      if (periodFilter !== 'all' && s.period !== periodFilter) return false;
      if (departmentFilter !== 'all' && s.departmentId !== departmentFilter) return false;
      if (siteFilter !== 'all' && s.siteId !== siteFilter) return false;
      return true;
    });
  }, [scopedRollCallSessions, dateFrom, dateTo, periodFilter, departmentFilter, siteFilter]);

  const reportPayload = useMemo<{
    titleAr: string;
    titleEn: string;
    headers: string[];
    rows: Array<Array<string | number>>;
  }>(() => {
    const meta = REPORT_CATALOG.find((r) => r.key === reportKind) || REPORT_CATALOG[0];

    const buildRecordTable = (recs: typeof filteredRecords, includeMedical = false) => ({
      titleAr: meta.ar,
      titleEn: meta.en,
      headers: [
        t('التاريخ', 'Date'),
        t('الفترة', 'Period'),
        t('الرقم الوظيفي', 'Code'),
        t('اسم الفرد', 'Employee'),
        t('الإدارة', 'Department'),
        t('الموقع الإداري', 'Site'),
        t('الحالة', 'Status'),
        t('الملاحظات الإدارية', 'Notes'),
        ...(includeMedical ? [t('الملاحظات الطبية (سري)', 'Medical Details (Restricted)')] : []),
        t('مسؤول التحضير', 'Recorded By'),
      ],
      rows: recs.map((r) => {
        const empInfo = resolveRollCallPersonnel(r, db.employees);
        return [
          r.attendanceDate,
          periodLabel(r.period),
          empInfo.employeeNumber,
          lang === 'ar' ? empInfo.fullNameAr : empInfo.fullNameEn,
          deptName(r.departmentId),
          siteName(r.siteId),
          getRollCallStatusLabel(r.status, lang),
          r.notes || '—',
          ...(includeMedical
            ? [allowMedical ? r.medicalNotes || '—' : t('محجوب — يتطلب صلاحية مخولة', 'Restricted')]
            : []),
          r.recordedByName || '—',
        ];
      }),
    });

    if (reportKind === 'daily') return buildRecordTable(filteredRecords);
    if (reportKind === 'morning') return buildRecordTable(filteredRecords.filter((r) => r.period === 'morning'));
    if (reportKind === 'evening') return buildRecordTable(filteredRecords.filter((r) => r.period === 'evening'));
    if (reportKind === 'night') return buildRecordTable(filteredRecords.filter((r) => r.period === 'night'));
    if (reportKind === 'absence') return buildRecordTable(filteredRecords.filter((r) => r.status === 'ABSENT'));
    if (reportKind === 'leaves') return buildRecordTable(filteredRecords.filter((r) => r.status === 'LEAVE'));
    if (reportKind === 'sick') return buildRecordTable(filteredRecords.filter((r) => r.status === 'SICK'), true);

    if (reportKind === 'monthly') {
      const grouped = new Map<string, typeof filteredRecords>();
      for (const r of filteredRecords) {
        const month = r.attendanceDate.slice(0, 7);
        const list = grouped.get(month) || [];
        list.push(r);
        grouped.set(month, list);
      }
      return {
        titleAr: meta.ar,
        titleEn: meta.en,
        headers: [
          t('الشهر', 'Month'),
          t('الإجمالي', 'Total'),
          t('حاضر', 'Present'),
          t('غائب', 'Absent'),
          t('إجازة', 'Leave'),
          t('مرضي', 'Sick'),
          t('مهمة', 'Assignment'),
          t('غير محضر', 'Not Recorded'),
          t('نسبة الحضور (من المكتمل)', 'Attendance % (Completed)'),
        ],
        rows: Array.from(grouped.entries()).map(([month, recs]) => {
          const m = calculateRollCallMetrics(recs);
          return [
            month,
            m.total,
            m.present,
            m.absent,
            m.leave,
            m.sick,
            m.officialAssignment,
            m.notRecorded,
            `${m.attendancePercentOverCompleted}% (${m.present}/${m.completedCount})`,
          ];
        }),
      };
    }

    if (reportKind === 'by_department') {
      return {
        titleAr: meta.ar,
        titleEn: meta.en,
        headers: [
          t('الإدارة / القسم', 'Department'),
          t('إجمالي السجلات', 'Total'),
          t('حاضر', 'Present'),
          t('غائب', 'Absent'),
          t('إجازة / مرضي', 'Leave / Sick'),
          t('غير محضر', 'Not Recorded'),
          t('نسبة الحضور (من المكتمل)', 'Attendance %'),
        ],
        rows: scopedDepts.map((dept) => {
          const recs = filteredRecords.filter((r) => r.departmentId === dept.id);
          const m = calculateRollCallMetrics(recs);
          return [
            lang === 'ar' ? dept.nameAr : dept.nameEn,
            m.total,
            m.present,
            m.absent,
            m.leave + m.sick,
            m.notRecorded,
            `${m.attendancePercentOverCompleted}% (${m.present}/${m.completedCount})`,
          ];
        }),
      };
    }

    if (reportKind === 'by_site') {
      return {
        titleAr: meta.ar,
        titleEn: meta.en,
        headers: [
          t('الموقع الإداري', 'Site'),
          t('إجمالي السجلات', 'Total'),
          t('حاضر', 'Present'),
          t('غائب', 'Absent'),
          t('إجازة / مرضي', 'Leave / Sick'),
          t('غير محضر', 'Not Recorded'),
          t('نسبة الحضور (من المكتمل)', 'Attendance %'),
        ],
        rows: scopedSites.map((loc) => {
          const recs = filteredRecords.filter((r) => r.siteId === loc.id);
          const m = calculateRollCallMetrics(recs);
          return [
            lang === 'ar' ? loc.nameAr : loc.nameEn,
            m.total,
            m.present,
            m.absent,
            m.leave + m.sick,
            m.notRecorded,
            `${m.attendancePercentOverCompleted}% (${m.present}/${m.completedCount})`,
          ];
        }),
      };
    }

    if (reportKind === 'revisions') {
      const revisions = filteredRecords.flatMap((r) =>
        (r.revisions || []).map((rev) => ({ rec: r, rev }))
      );
      return {
        titleAr: meta.ar,
        titleEn: meta.en,
        headers: [
          t('وقت التعديل', 'Timestamp'),
          t('الفرد', 'Employee'),
          t('التاريخ / الفترة', 'Date / Period'),
          t('الحالة القديمة', 'Old Status'),
          t('الحالة الجديدة', 'New Status'),
          t('السبب', 'Reason'),
          t('المنفذ', 'Actor'),
          t('النوع', 'Type'),
        ],
        rows: revisions.map(({ rec, rev }) => {
          const empInfo = resolveRollCallPersonnel(rec, db.employees);
          return [
            rev.changedAt.slice(0, 19).replace('T', ' '),
            `${empInfo.employeeNumber} · ${lang === 'ar' ? empInfo.fullNameAr : empInfo.fullNameEn}`,
            `${rec.attendanceDate} · ${periodLabel(rec.period)}`,
            getRollCallStatusLabel(rev.oldStatus, lang),
            getRollCallStatusLabel(rev.newStatus, lang),
            rev.reason,
            rev.actorName,
            rev.isExceptionalOverride ? t('تصحيح استثنائي', 'Exceptional') : t('اعتيادي', 'Standard'),
          ];
        }),
      };
    }

    // 12. unapproved sheets
    const unapproved = filteredSessions.filter(
      (s) => s.workflowStatus !== 'APPROVED' && s.workflowStatus !== 'CLOSED'
    );
    return {
      titleAr: meta.ar,
      titleEn: meta.en,
      headers: [
        t('التاريخ', 'Date'),
        t('الفترة', 'Period'),
        t('الموقع الإداري', 'Site'),
        t('مسؤول التحضير', 'Officer'),
        t('حالة الاعتماد', 'Workflow Status'),
        t('غير المحضرين', 'Incomplete'),
        t('آخر تحديث', 'Updated At'),
      ],
      rows: unapproved.map((s) => {
        const recs = (db.rollCallRecords || []).filter((r) => r.sessionId === s.id);
        const m = calculateRollCallMetrics(recs);
        const wf = WORKFLOW_STATUS_LABELS[s.workflowStatus];
        return [
          s.attendanceDate,
          periodLabel(s.period),
          siteName(s.siteId),
          s.officerName,
          lang === 'ar' ? wf.ar : wf.en,
          m.notRecorded,
          s.updatedAt.slice(0, 16).replace('T', ' '),
        ];
      }),
    };
  }, [reportKind, filteredRecords, filteredSessions, db.employees, scopedDepts, scopedSites, db.rollCallRecords, lang, allowMedical, t]);

  if (!canPrepareReports) {
    return (
      <div className="p-6 rounded-xl border border-red-200 dark:border-red-900 bg-red-50/70 dark:bg-red-950/30 text-xs text-red-800 dark:text-red-200 flex items-center gap-3">
        <Lock className="w-5 h-5 shrink-0" />
        <div>
          <p className="font-bold">
            {t('الوصول إلى مركز التقارير الإدارية محظور', 'Administrative Reports Center Restricted')}
          </p>
          <p className="mt-1">
            {t(
              'لا تملك صلاحية إعداد أو استعراض التقارير الجماعية للموظفين.',
              'Your role does not permit viewing or generating organizational reports.'
            )}
          </p>
        </div>
      </div>
    );
  }

  const denyExport = (action: string, entity: string) => {
    recordSecurityAudit({
      action,
      entity,
      entityId: reportKind,
      outcome: 'denied',
      detailsAr: `رفض محاولة تصدير غير مصرح بها (${action})`,
      detailsEn: `Denied unauthorized export attempt (${action})`,
    });
    setExportDeniedMsg(
      t('ليست لديك صلاحية تصدير البيانات أو التقارير الحساسة.', 'You do not have export permission for this data.')
    );
  };

  const handleExportReportXlsx = () => {
    if (!canExportReports) return denyExport('export_report_xlsx', 'reports');
    recordSecurityAudit({
      action: 'export_report_xlsx',
      entity: 'reports',
      entityId: reportKind,
      outcome: 'allowed',
      detailsAr: `تصدير تقرير Excel (${reportKind} · ${reportPayload.rows.length} صف)`,
      detailsEn: `Exported Excel report (${reportKind} · ${reportPayload.rows.length} rows)`,
    });
    downloadXlsxWorkbook({
      filename: `ef3-report-${reportKind}-${today}.xlsx`,
      sheetName: reportKind,
      headers: reportPayload.headers,
      rows: reportPayload.rows,
      rtl: lang === 'ar',
    });
  };

  const handleExportReportCsv = () => {
    if (!canExportReports) return denyExport('export_report_csv', 'reports');
    recordSecurityAudit({
      action: 'export_report_csv',
      entity: 'reports',
      entityId: reportKind,
      outcome: 'allowed',
      detailsAr: `تصدير تقرير CSV (${reportKind} · ${reportPayload.rows.length} صف)`,
      detailsEn: `Exported CSV report (${reportKind} · ${reportPayload.rows.length} rows)`,
    });
    downloadCsvWithBom(`ef3-report-${reportKind}-${today}.csv`, reportPayload.headers, reportPayload.rows);
  };

  const handleExportEmployeesExcel = () => {
    if (!canExportReports) return denyExport('export_employees_xlsx', 'employees');
    recordSecurityAudit({
      action: 'export_employees_xlsx',
      entity: 'employees',
      entityId: 'scoped_directory',
      outcome: 'allowed',
      detailsAr: `تصدير كشف الأفراد المصرح به (${scopedEmployees.length} سجل)`,
      detailsEn: `Exported scoped personnel Excel (${scopedEmployees.length} records)`,
    });
    const headers = [
      t('الرقم الوظيفي', 'Employee #'),
      t('الاسم (عربي)', 'Name (AR)'),
      t('الاسم (إنجليزي)', 'Name (EN)'),
      t('الإدارة', 'Department'),
      t('الموقع', 'Site'),
      t('الحالة', 'Status'),
      ...(hrCapabilities.canViewSalary ? [t('الراتب الصافي', 'Base Salary')] : []),
    ];
    const rows = scopedEmployees.map((emp) => [
      emp.employeeNumber,
      emp.fullNameAr,
      emp.fullNameEn,
      deptName(emp.departmentId),
      siteName(emp.workLocationId),
      emp.status,
      ...(hrCapabilities.canViewSalary ? [emp.baseSalary] : []),
    ]);
    downloadXlsxWorkbook({
      filename: `ef3-employees-${today}.xlsx`,
      sheetName: 'Employees',
      headers,
      rows,
      rtl: lang === 'ar',
    });
  };

  const handleExportPayrollCsv = () => {
    if (!canExportSalary) return denyExport('export_payroll_csv', 'payroll');
    const latestRun = db.payrollRuns[0];
    if (!latestRun) return;
    recordSecurityAudit({
      action: 'export_payroll_csv',
      entity: 'payroll',
      entityId: latestRun.id,
      outcome: 'allowed',
      detailsAr: `تصدير مسير الرواتب CSV (${latestRun.month})`,
      detailsEn: `Exported payroll CSV (${latestRun.month})`,
    });
    const headers = [
      t('الشهر', 'Month'),
      t('الرقم الوظيفي', 'Employee #'),
      t('الاسم', 'Name'),
      t('الصافي', 'Net Salary'),
    ];
    const rows = latestRun.items
      .filter((item) => allowedEmpIds.has(item.employeeId))
      .map((item) => {
        const emp = scopedEmployees.find((e) => e.id === item.employeeId);
        return [
          latestRun.month,
          emp?.employeeNumber || item.employeeId,
          emp ? (lang === 'ar' ? emp.fullNameAr : emp.fullNameEn) : '',
          item.netSalary,
        ];
      });
    downloadCsvWithBom(`ef3-payroll-${latestRun.month}.csv`, headers, rows);
  };

  return (
    <div className="space-y-5">
      {exportDeniedMsg && (
        <div className="no-print p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300 flex items-center justify-between">
          <span>{exportDeniedMsg}</span>
          <button type="button" onClick={() => setExportDeniedMsg(null)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {/* Print-only Institutional Arabic RTL PDF Header for standard tabular reports */}
      {reportKind !== 'monthly_pdf' && (
        <div className="print-only p-4 border-b-2 border-slate-800 mb-4">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-lg font-bold text-slate-900">
                {lang === 'ar' ? db.settings.orgNameAr : db.settings.orgNameEn}
              </h1>
              <p className="text-sm font-semibold text-teal-800">
                {lang === 'ar' ? reportPayload.titleAr : reportPayload.titleEn}
              </p>
            </div>
            <div className="text-xs font-mono text-end text-slate-600">
              <p>{t('الفترة:', 'Range:')} {dateFrom} → {dateTo}</p>
              <p>{t('تاريخ الطباعة:', 'Printed:')} {new Date().toISOString().slice(0, 16).replace('T', ' ')}</p>
            </div>
          </div>
        </div>
      )}

      {/* Report Catalog Selector */}
      <div className="no-print p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-5 h-5 text-teal-700 dark:text-teal-400" />
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {t('مركز التقارير المعتمدة وتصدير PDF الشهري', 'Certified Reports & Monthly PDF Export Center')}
              </h3>
              <p className="text-xs text-slate-500">
                {t(
                  'تصدير سجلات الحضور والإجازات الشهرية إلى PDF منظم للطباعة أو Excel/CSV مع تصفية الموظف والتاريخ.',
                  'Export organized print-ready PDF for monthly attendance & leaves, or Excel/CSV filtered by employee and date.'
                )}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canExportReports && (
              <button
                type="button"
                onClick={handleExportEmployeesExcel}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {t('الأفراد Excel', 'Personnel XLSX')}
              </button>
            )}
            {canExportSalary && (
              <button
                type="button"
                onClick={handleExportPayrollCsv}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {t('الرواتب CSV', 'Payroll CSV')}
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
          {REPORT_CATALOG.map((rep) => (
            <button
              key={rep.key}
              type="button"
              onClick={() => setReportKind(rep.key)}
              className={`px-3 py-2 rounded-lg text-xs font-medium border text-start transition-colors ${
                reportKind === rep.key
                  ? 'bg-teal-700 text-white border-teal-700'
                  : 'bg-slate-50/70 dark:bg-slate-950/50 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {lang === 'ar' ? rep.ar : rep.en}
            </button>
          ))}
        </div>

        {/* Shared Filters + Export Controls */}
        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-2.5">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">{t('الشهر', 'Month')}</label>
              <input
                type="month"
                dir="ltr"
                value={monthFilter}
                onChange={(e) => {
                  const val = e.target.value;
                  setMonthFilter(val);
                  if (val) {
                    const bounds = getMonthDateBounds(val);
                    setDateFrom(bounds.from);
                    setDateTo(bounds.to);
                  }
                }}
                className="px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">{t('من تاريخ', 'From Date')}</label>
              <input
                type="date"
                dir="ltr"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">{t('إلى تاريخ', 'To Date')}</label>
              <input
                type="date"
                dir="ltr"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">{t('الموظف / الفرد', 'Employee')}</label>
              <select
                value={employeeFilter}
                onChange={(e) => setEmployeeFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 max-w-[210px]"
              >
                <option value="all">{t('كل الموظفين والأفراد', 'All Authorized Personnel')}</option>
                {scopedEmployees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.employeeNumber} — {lang === 'ar' ? emp.fullNameAr : emp.fullNameEn}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">{t('الفترة', 'Period')}</label>
              <select
                value={periodFilter}
                onChange={(e) => setPeriodFilter(e.target.value as 'all' | RollCallPeriod)}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="all">{t('كل الفترات', 'All Periods')}</option>
                <option value="morning">{t('الصباحي', 'Morning')}</option>
                <option value="evening">{t('المسائي', 'Evening')}</option>
                <option value="night">{t('الليلي', 'Night')}</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">{t('الإدارة', 'Department')}</label>
              <select
                value={departmentFilter}
                onChange={(e) => setDepartmentFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="all">{t('كل الإدارات', 'All Departments')}</option>
                {scopedDepts.map((d) => (
                  <option key={d.id} value={d.id}>{lang === 'ar' ? d.nameAr : d.nameEn}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">{t('الموقع الإداري', 'Site')}</label>
              <select
                value={siteFilter}
                onChange={(e) => setSiteFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="all">{t('كل المواقع', 'All Sites')}</option>
                {scopedSites.map((l) => (
                  <option key={l.id} value={l.id}>{lang === 'ar' ? l.nameAr : l.nameEn}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canExportReports && reportKind !== 'monthly_pdf' && (
              <>
                <button
                  type="button"
                  onClick={handleExportReportXlsx}
                  disabled={reportPayload.rows.length === 0}
                  className="px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  {t('تصدير Excel (.xlsx)', 'Export Excel')}
                </button>
                <button
                  type="button"
                  onClick={handleExportReportCsv}
                  disabled={reportPayload.rows.length === 0}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  {t('CSV', 'CSV')}
                </button>
              </>
            )}
            {canExportReports && (
              <button
                type="button"
                onClick={() => {
                  recordSecurityAudit({
                    action: 'export_report_pdf',
                    entity: 'reports',
                    entityId: reportKind,
                    outcome: 'allowed',
                    detailsAr: `تصدير تقرير PDF (${reportKind})`,
                    detailsEn: `Exported PDF report (${reportKind})`,
                  });
                  triggerPrintPdf(`EF3-${reportKind}-${monthFilter || dateFrom || today}`);
                }}
                className="px-3.5 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                {t('تصدير PDF للطباعة (RTL)', 'Export / Print PDF')}
              </button>
            )}
          </div>
        </div>

        {reportKind === 'monthly_pdf' && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-4 text-xs text-slate-700 dark:text-slate-300">
            <span className="font-semibold text-slate-500">
              {t('أقسام التقرير المضمنة في ملف PDF:', 'PDF Report Sections:')}
            </span>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includeRollCallInPdf}
                onChange={(e) => setIncludeRollCallInPdf(e.target.checked)}
                className="accent-teal-700"
              />
              <span>{t('كشوف التحضير (الصباحي/المسائي/الليلي)', 'Roll-Call Periods')}</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includeGpsInPdf}
                onChange={(e) => setIncludeGpsInPdf(e.target.checked)}
                className="accent-teal-700"
              />
              <span>{t('سجل البصمة الجغرافية (GPS)', 'GPS Punches Log')}</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includeLeavesInPdf}
                onChange={(e) => setIncludeLeavesInPdf(e.target.checked)}
                className="accent-teal-700"
              />
              <span>{t('الإجازات الشهرية والأرصدة', 'Monthly Leaves & Balances')}</span>
            </label>
          </div>
        )}
      </div>

      {reportKind === 'monthly_pdf' ? (
        <MonthlyAttendanceLeavePdfReport
          mode="preview"
          dateFrom={dateFrom}
          dateTo={dateTo}
          employeeId={employeeFilter}
          departmentId={departmentFilter}
          siteId={siteFilter}
          periodFilter={periodFilter}
          includeRollCall={includeRollCallInPdf}
          includeGpsLogs={includeGpsInPdf}
          includeLeaves={includeLeavesInPdf}
        />
      ) : (
        <div className="print-sheet border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-x-auto">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Filter className="w-4 h-4 text-teal-700 dark:text-teal-400 no-print" />
              {lang === 'ar' ? reportPayload.titleAr : reportPayload.titleEn}
              <span className="font-mono text-xs text-slate-500">({reportPayload.rows.length})</span>
            </h4>
            {reportKind === 'sick' && !allowMedical && (
              <span className="text-[11px] text-amber-700 dark:text-amber-400 font-medium">
                {t('ملاحظة الخصوصية: التفاصيل الطبية التفصيلية محجوبة لغير المخولين.', 'Privacy notice: detailed medical notes restricted.')}
              </span>
            )}
          </div>

          {reportPayload.rows.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              {t('لا توجد بيانات مطابقة لمعايير التصفية الحالية.', 'No records match the selected report filters.')}
            </div>
          ) : (
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60">
                <tr>
                  {reportPayload.headers.map((h, i) => (
                    <th key={i} className="py-2.5 px-3 text-start whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {reportPayload.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    {row.map((cell, ci) => (
                      <td key={ci} className="py-2 px-3 whitespace-nowrap">
                        {String(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
};

// 22. Notifications & Firebase Cloud Messaging (FCM) View
export const NotificationsView: React.FC = () => {
  const { t, lang } = useI18n();
  const {
    db,
    currentUser,
    currentEmployee,
    firebaseSyncStats,
    fcmTokens,
    enableFcmNotifications,
    disableFcmNotifications,
    sendTestFcmNotification,
    sendCustomNotification,
    markNotificationRead,
    markAllNotificationsRead,
    hasPermission,
  } = useHrms();
  const isGlobalSender = isGlobalHrReaderRole(currentUser?.roleCode);
  const canSend = !isRegularEmployeeRole(currentUser?.roleCode) && hasPermission('notifications', 'create');

  const scopedEmployees = useMemo(
    () =>
      filterEmployeesForActor({
        employees: db.employees,
        actor: currentUser,
        actorEmployee: currentEmployee,
        roles: db.roles,
        overrides: db.userPermissionOverrides,
      }),
    [db.employees, currentUser, currentEmployee, db.roles, db.userPermissionOverrides]
  );
  const scopedDepts = useMemo(
    () => filterDepartmentsForActor(db.departments, currentUser, currentEmployee),
    [db.departments, currentUser, currentEmployee]
  );

  const [fcmFeedback, setFcmFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Composer state (Individual & Group notifications)
  const [deliveryMode, setDeliveryMode] = useState<'individual' | 'group'>(
    isGlobalSender ? 'group' : 'individual'
  );
  const [groupScope, setGroupScope] = useState<'all' | 'department' | 'branch' | 'role' | 'selected'>(
    isGlobalSender ? 'all' : 'department'
  );
  const [targetEmployeeId, setTargetEmployeeId] = useState<string>(scopedEmployees[0]?.id || '');
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState<string[]>([]);
  const [employeeSearch, setEmployeeSearch] = useState('');
  const [departmentId, setDepartmentId] = useState<string>(scopedDepts[0]?.id || '');
  const [branchId, setBranchId] = useState<string>(
    db.branches.find((b) => !b.isDeleted)?.id || db.branches[0]?.id || ''
  );
  const [roleCode, setRoleCode] = useState<RoleCode>(db.roles[0]?.code || 'employee');
  const [category, setCategory] = useState<NotificationItem['category']>('system');
  const [titleAr, setTitleAr] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [bodyAr, setBodyAr] = useState('');
  const [bodyEn, setBodyEn] = useState('');
  const [viaFcm, setViaFcm] = useState(true);
  const [sendFeedback, setSendFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Feed tabs
  const [feedTab, setFeedTab] = useState<'inbox' | 'sent'>('inbox');
  const [categoryFilter, setCategoryFilter] = useState<'all' | NotificationItem['category']>('all');

  const effectiveAudienceType: NotificationAudienceType =
    deliveryMode === 'individual' ? 'individual' : groupScope;

  const matchedRecipients = useMemo(() => {
    if (effectiveAudienceType === 'individual') {
      return scopedEmployees.filter((e) => e.id === targetEmployeeId);
    }
    if (effectiveAudienceType === 'selected') {
      const set = new Set(selectedEmployeeIds);
      return scopedEmployees.filter((e) => set.has(e.id));
    }
    if (effectiveAudienceType === 'department') {
      return scopedEmployees.filter((e) => e.departmentId === departmentId);
    }
    if (effectiveAudienceType === 'branch') {
      return scopedEmployees.filter((e) => e.branchId === branchId);
    }
    if (effectiveAudienceType === 'role') {
      const empIds = new Set(db.users.filter((u) => u.roleCode === roleCode).map((u) => u.employeeId));
      return scopedEmployees.filter((e) => empIds.has(e.id));
    }
    return scopedEmployees;
  }, [
    scopedEmployees,
    db.users,
    effectiveAudienceType,
    targetEmployeeId,
    selectedEmployeeIds,
    departmentId,
    branchId,
    roleCode,
  ]);

  const searchableEmployees = useMemo(() => {
    const q = employeeSearch.trim().toLowerCase();
    if (!q) return scopedEmployees;
    return scopedEmployees.filter(
      (e) =>
        e.fullNameAr.toLowerCase().includes(q) ||
        e.fullNameEn.toLowerCase().includes(q) ||
        e.employeeNumber.toLowerCase().includes(q) ||
        e.rankAr.toLowerCase().includes(q)
    );
  }, [scopedEmployees, employeeSearch]);

  const inboxNotifications = useMemo(() => {
    return db.notifications.filter((n) => {
      if (!isNotificationVisibleToUser(n, currentUser, currentEmployee)) return false;
      if (categoryFilter !== 'all' && n.category !== categoryFilter) return false;
      return true;
    });
  }, [db.notifications, currentUser, currentEmployee, categoryFilter]);

  const unreadInboxCount = useMemo(
    () =>
      db.notifications.filter(
        (n) => !n.isRead && isNotificationVisibleToUser(n, currentUser, currentEmployee)
      ).length,
    [db.notifications, currentUser, currentEmployee]
  );

  const sentBatches = useMemo(() => {
    const groups = new Map<
      string,
      {
        batchId: string;
        titleAr: string;
        titleEn: string;
        bodyAr: string;
        bodyEn: string;
        category: NotificationItem['category'];
        audienceType?: NotificationAudienceType;
        audienceLabelAr?: string;
        audienceLabelEn?: string;
        senderNameAr?: string;
        senderNameEn?: string;
        viaFcm?: boolean;
        createdAt: string;
        totalCount: number;
        readCount: number;
      }
    >();

    for (const n of db.notifications) {
      if (!n.batchId) continue;
      if (categoryFilter !== 'all' && n.category !== categoryFilter) continue;
      const existing = groups.get(n.batchId);
      if (existing) {
        existing.totalCount += 1;
        if (n.isRead) existing.readCount += 1;
      } else {
        groups.set(n.batchId, {
          batchId: n.batchId,
          titleAr: n.titleAr,
          titleEn: n.titleEn,
          bodyAr: n.bodyAr,
          bodyEn: n.bodyEn,
          category: n.category,
          audienceType: n.audienceType,
          audienceLabelAr: n.audienceLabelAr,
          audienceLabelEn: n.audienceLabelEn,
          senderNameAr: n.senderNameAr,
          senderNameEn: n.senderNameEn,
          viaFcm: n.viaFcm,
          createdAt: n.createdAt,
          totalCount: 1,
          readCount: n.isRead ? 1 : 0,
        });
      }
    }

    return Array.from(groups.values());
  }, [db.notifications, categoryFilter]);

  const handleToggleRecipient = (empId: string) => {
    setSelectedEmployeeIds((prev) =>
      prev.includes(empId) ? prev.filter((id) => id !== empId) : [...prev, empId]
    );
  };

  const handleSendNotification = (e: React.FormEvent) => {
    e.preventDefault();
    setSendFeedback(null);
    const res = sendCustomNotification({
      audienceType: effectiveAudienceType,
      targetEmployeeIds:
        effectiveAudienceType === 'individual' ? [targetEmployeeId] : selectedEmployeeIds,
      departmentId,
      branchId,
      roleCode,
      category,
      titleAr,
      titleEn,
      bodyAr,
      bodyEn,
      viaFcm,
    });
    setSendFeedback({ ok: res.ok, text: lang === 'ar' ? res.messageAr : res.messageEn });
    if (res.ok) {
      setTitleAr('');
      setTitleEn('');
      setBodyAr('');
      setBodyEn('');
      if (effectiveAudienceType === 'selected') {
        setSelectedEmployeeIds([]);
      }
    }
  };

  const handleEnableFcm = async () => {
    setBusy(true);
    const res = await enableFcmNotifications();
    setFcmFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
    setBusy(false);
  };

  const handleDisableFcm = async () => {
    setBusy(true);
    const res = await disableFcmNotifications();
    setFcmFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
    setBusy(false);
  };

  const handleTestPush = async () => {
    setBusy(true);
    const res = await sendTestFcmNotification();
    setFcmFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
    setBusy(false);
  };

  const permissionLabel =
    firebaseSyncStats.fcmPermission === 'granted'
      ? t('مسموح (Granted)', 'Granted')
      : firebaseSyncStats.fcmPermission === 'denied'
      ? t('محظور (Denied)', 'Blocked')
      : firebaseSyncStats.fcmPermission === 'default'
      ? t('بانتظار الموافقة', 'Pending Consent')
      : t('غير مدعوم', 'Unsupported');

  const categoryLabel = (cat: NotificationItem['category']) => {
    switch (cat) {
      case 'security':
        return t('أمني', 'Security');
      case 'attendance':
        return t('حضور وانصراف', 'Attendance');
      case 'approval':
        return t('اعتمادات', 'Approvals');
      case 'payroll':
        return t('رواتب', 'Payroll');
      default:
        return t('إداري / عام', 'System');
    }
  };

  return (
    <div className="space-y-5">
      {/* Broadcast & Individual Notification Composer */}
      {canSend && (
        <form
          onSubmit={handleSendNotification}
          className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Megaphone className="w-5 h-5 text-teal-700 dark:text-teal-400 shrink-0" />
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {t('إرسال إشعارات للمستخدمين (فردية وجماعية)', 'Send Individual & Group Notifications')}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t(
                    'توجيه تنبيهات إدارية أو ميدانية لموظف محدد أو لمجموعة حسب القسم، الفرع، الدور، أو التحديد المخصص.',
                    'Deliver operational or HR alerts to a single employee or groups by department, branch, role, or custom selection.'
                  )}
                </p>
              </div>
            </div>

            {/* Individual vs Group Toggle */}
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setDeliveryMode('individual')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  deliveryMode === 'individual'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <User className="w-3.5 h-3.5" />
                {t('إشعار فردي', 'Individual')}
              </button>
              <button
                type="button"
                onClick={() => setDeliveryMode('group')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  deliveryMode === 'group'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                {t('إشعار جماعي', 'Group / Broadcast')}
              </button>
            </div>
          </div>

          {/* Target Audience Controls */}
          {deliveryMode === 'individual' ? (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
              <div className="md:col-span-7 space-y-1.5">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  {t('اختيار الموظف المستلم *', 'Select Target Employee *')}
                </label>
                <select
                  value={targetEmployeeId}
                  onChange={(e) => setTargetEmployeeId(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  {scopedEmployees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.employeeNumber} · {lang === 'ar' ? emp.fullNameAr : emp.fullNameEn} (
                      {lang === 'ar' ? emp.rankAr : emp.rankEn})
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-5 flex items-center">
                {(() => {
                  const emp = scopedEmployees.find((e) => e.id === targetEmployeeId);
                  if (!emp) return null;
                  const dept = db.departments.find((d) => d.id === emp.departmentId);
                  return (
                    <div className="flex items-center gap-2.5 text-xs min-w-0">
                      <EmployeeAvatar employee={emp} size="sm" showStatusDot />
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 dark:text-white truncate">
                          {lang === 'ar' ? emp.fullNameAr : emp.fullNameEn}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {dept ? (lang === 'ar' ? dept.nameAr : dept.nameEn) : ''} · {emp.phone}
                        </p>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          ) : (
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      ...(isGlobalSender
                        ? ([
                            { key: 'all', ar: 'جميع المنسوبين', en: 'All Personnel' },
                            { key: 'department', ar: 'حسب القسم', en: 'By Department' },
                            { key: 'branch', ar: 'حسب الفرع', en: 'By Branch' },
                            { key: 'role', ar: 'حسب الدور الوظيفي', en: 'By Role' },
                          ] as Array<{ key: 'all' | 'branch' | 'department' | 'role' | 'selected'; ar: string; en: string }>)
                        : ([
                            { key: 'department', ar: 'وحدتي / إدارتي', en: 'My Department' },
                          ] as Array<{ key: 'all' | 'branch' | 'department' | 'role' | 'selected'; ar: string; en: string }>)),
                      { key: 'selected', ar: 'تحديد متعدد', en: 'Custom Multi-Select' },
                    ] satisfies Array<{ key: 'all' | 'branch' | 'department' | 'role' | 'selected'; ar: string; en: string }>
                  ).map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setGroupScope(opt.key)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                        groupScope === opt.key
                          ? 'bg-teal-700 border-teal-700 text-white'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {t(opt.ar, opt.en)}
                    </button>
                  ))}
                </div>
                <span className="text-xs font-mono tabular-nums text-teal-700 dark:text-teal-400 font-semibold">
                  {t(`المستلمون: ${matchedRecipients.length}`, `Recipients: ${matchedRecipients.length}`)}
                </span>
              </div>

              {groupScope === 'department' && (
                <select
                  value={departmentId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                  className="w-full sm:max-w-md px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  {scopedDepts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {lang === 'ar' ? d.nameAr : d.nameEn} ({d.code})
                    </option>
                  ))}
                </select>
              )}

              {groupScope === 'branch' && (
                <select
                  value={branchId}
                  onChange={(e) => setBranchId(e.target.value)}
                  className="w-full sm:max-w-md px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  {db.branches
                    .filter((b) => !b.isDeleted)
                    .map((b) => (
                    <option key={b.id} value={b.id}>
                      {lang === 'ar' ? b.nameAr : b.nameEn} ({b.code})
                    </option>
                  ))}
                </select>
              )}

              {groupScope === 'role' && (
                <select
                  value={roleCode}
                  onChange={(e) => setRoleCode(e.target.value as RoleCode)}
                  className="w-full sm:max-w-md px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  {db.roles.map((r) => (
                    <option key={r.id} value={r.code}>
                      {lang === 'ar' ? r.nameAr : r.nameEn} ({r.code})
                    </option>
                  ))}
                </select>
              )}

              {groupScope === 'selected' && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="relative flex-1 min-w-[200px] max-w-xs">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-2.5 pointer-events-none" />
                      <input
                        type="text"
                        value={employeeSearch}
                        onChange={(e) => setEmployeeSearch(e.target.value)}
                        placeholder={t('بحث بالاسم أو الرقم الوظيفي...', 'Search personnel...')}
                        className="w-full ps-8 pe-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => setSelectedEmployeeIds(scopedEmployees.map((e) => e.id))}
                        className="text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap"
                      >
                        {t('تحديد الكل', 'Select All')}
                      </button>
                      <span className="text-slate-400">·</span>
                      <button
                        type="button"
                        onClick={() => setSelectedEmployeeIds([])}
                        className="text-slate-500 hover:underline whitespace-nowrap"
                      >
                        {t('إلغاء التحديد', 'Clear')}
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-44 overflow-y-auto p-1">
                    {searchableEmployees.map((emp) => {
                      const checked = selectedEmployeeIds.includes(emp.id);
                      return (
                        <label
                          key={emp.id}
                          className={`p-2 rounded-lg border text-xs flex items-center gap-2 cursor-pointer transition-colors ${
                            checked
                              ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/30'
                              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => handleToggleRecipient(emp.id)}
                            className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                          />
                          <EmployeeAvatar employee={emp} size="xs" />
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900 dark:text-white truncate">
                              {lang === 'ar' ? emp.fullNameAr : emp.fullNameEn}
                            </p>
                            <p className="text-[10px] font-mono text-slate-500 truncate">
                              {emp.employeeNumber}
                            </p>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Message Composition */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                {t('تصنيف الإشعار', 'Category')}
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as NotificationItem['category'])}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="system">{t('إداري / عام (System)', 'Administrative / System')}</option>
                <option value="attendance">{t('حضور وانصراف (Attendance)', 'Attendance')}</option>
                <option value="approval">{t('اعتمادات وطلبات (Approval)', 'Approvals')}</option>
                <option value="payroll">{t('رواتب ومستحقات (Payroll)', 'Payroll')}</option>
                <option value="security">{t('تنبيه أمني (Security)', 'Security Alert')}</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                {t('عنوان الإشعار (عربي) *', 'Title (Arabic) *')}
              </label>
              <input
                required
                maxLength={160}
                value={titleAr}
                onChange={(e) => setTitleAr(e.target.value)}
                placeholder={t('مثال: تعميم عاجل بخصوص المناوبات', 'e.g. Urgent Shift Schedule Notice')}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                {t('عنوان الإشعار (إنجليزي)', 'Title (English)')}
              </label>
              <input
                maxLength={160}
                value={titleEn}
                onChange={(e) => setTitleEn(e.target.value)}
                placeholder="Urgent Shift Schedule Notice"
                dir="ltr"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                {t('نص الرسالة (عربي) *', 'Message Body (Arabic) *')}
              </label>
              <textarea
                required
                rows={2}
                maxLength={500}
                value={bodyAr}
                onChange={(e) => setBodyAr(e.target.value)}
                placeholder={t('اكتب تفاصيل الإشعار هنا...', 'Write notification details...')}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                {t('نص الرسالة (إنجليزي)', 'Message Body (English)')}
              </label>
              <textarea
                rows={2}
                maxLength={500}
                value={bodyEn}
                onChange={(e) => setBodyEn(e.target.value)}
                placeholder="Optional English translation (defaults to Arabic text)"
                dir="ltr"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          {sendFeedback && (
            <div
              className={`p-3 rounded-lg border text-xs ${
                sendFeedback.ok
                  ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
                  : 'border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-200'
              }`}
            >
              {sendFeedback.text}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={viaFcm}
                onChange={(e) => setViaFcm(e.target.checked)}
                className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
              {t(
                'إرسال كإشعار فوري عبر نظام التنبيهات المباشرة',
                'Dispatch as instant real-time push notification'
              )}
            </label>

            <button
              type="submit"
              disabled={matchedRecipients.length === 0}
              className="min-h-[38px] px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Send className="w-3.5 h-3.5" />
              {deliveryMode === 'individual'
                ? t('إرسال إشعار فردي', 'Send Individual Notification')
                : t(
                    `إرسال جماعي (${matchedRecipients.length} مستلم)`,
                    `Send Group (${matchedRecipients.length} recipients)`
                  )}
            </button>
          </div>
        </form>
      )}

      {/* Firebase Cloud Messaging (FCM) Control Panel */}
      <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <BellRing className="w-5 h-5 text-teal-700 dark:text-teal-400" />
            <div>
              <h3 className="text-sm font-semibold">
                {t(
                  'الإشعارات الفورية والتنبيهات المباشرة (Push Notifications)',
                  'Instant Push Notifications Service'
                )}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t(
                  'إشعار الموظفين فورياً عند قبول أو رفض طلبات الإجازات، تحديث الحضور، أو وصول تعميمات إدارية.',
                  'Instantly notifies personnel on leave decisions, attendance updates, or administrative broadcasts.'
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={handleEnableFcm}
              className="px-3.5 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 whitespace-nowrap"
            >
              <BellRing className="w-3.5 h-3.5" />
              {firebaseSyncStats.fcmCurrentToken
                ? t('تحديث رمز الإشعارات', 'Refresh Push Token')
                : t('تفعيل الإشعارات الفورية', 'Enable Push Alerts')}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleTestPush}
              className="px-3.5 py-2 rounded-lg border border-teal-700 text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/30 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              {t('إرسال إشعار تجريبي', 'Send Test Push')}
            </button>
            {firebaseSyncStats.fcmCurrentToken && (
              <button
                type="button"
                disabled={busy}
                onClick={handleDisableFcm}
                className="px-3 py-2 rounded-lg border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 whitespace-nowrap"
              >
                <BellOff className="w-3.5 h-3.5" />
                {t('إلغاء التفعيل', 'Disable')}
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <span className="text-slate-500 block">{t('إذن المتصفح للإشعارات', 'Browser Permission')}</span>
            <span className="font-semibold text-slate-900 dark:text-white">{permissionLabel}</span>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <span className="text-slate-500 block">{t('رمز الجهاز المسجل (Push Token)', 'Registered Device Push Token')}</span>
            <span className="font-mono text-[11px] truncate block text-teal-700 dark:text-teal-400" dir="ltr">
              {firebaseSyncStats.fcmCurrentToken
                ? `${firebaseSyncStats.fcmCurrentToken.slice(0, 26)}...`
                : t('غير مسجل بعد', 'Not registered yet')}
            </span>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <span className="text-slate-500 block">{t('الأجهزة النشطة السحابية', 'Active Cloud Push Devices')}</span>
            <span className="font-mono font-bold tabular-nums">{fcmTokens.filter((tk) => tk.isActive).length}</span>
          </div>
        </div>

        {fcmFeedback && (
          <div
            className={`p-3 rounded-lg border text-xs ${
              fcmFeedback.ok
                ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
                : 'border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200'
            }`}
          >
            {fcmFeedback.text}
          </div>
        )}

        {fcmTokens.length > 0 && (
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <p className="text-xs font-semibold flex items-center gap-1.5">
              <Smartphone className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
              {t('أجهزة الموظفين المربوطة بخدمة الإشعارات', 'Registered Employee Push Devices')}
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
              {fcmTokens.slice(0, 6).map((tk) => (
                <div
                  key={tk.tokenId}
                  className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="font-mono font-semibold truncate">{tk.employeeNumber} · {tk.platform}</p>
                    <p className="font-mono text-[11px] text-slate-500 truncate" dir="ltr">
                      {tk.token.slice(0, 28)}...
                    </p>
                  </div>
                  <span
                    className={`text-[11px] font-semibold shrink-0 ${
                      tk.isActive ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400'
                    }`}
                  >
                    {tk.isActive ? t('نشط', 'Active') : t('معطل', 'Inactive')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Inbox & Sent Notifications Feed */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setFeedTab('inbox')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                feedTab === 'inbox'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Bell className="w-3.5 h-3.5" />
              {t('الإشعارات الواردة', 'Inbox')}
              {unreadInboxCount > 0 && (
                <span className="font-mono tabular-nums text-teal-700 dark:text-teal-400 font-bold">
                  ({unreadInboxCount})
                </span>
              )}
            </button>
            {(canSend || sentBatches.length > 0) && (
              <button
                type="button"
                onClick={() => setFeedTab('sent')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  feedTab === 'sent'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Megaphone className="w-3.5 h-3.5" />
                {t('سجل المرسلة', 'Sent History')} ({sentBatches.length})
              </button>
            )}
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | NotificationItem['category'])}
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
          >
            <option value="all">{t('كافة التصنيفات', 'All Categories')}</option>
            <option value="system">{t('إداري / عام', 'System')}</option>
            <option value="attendance">{t('حضور وانصراف', 'Attendance')}</option>
            <option value="approval">{t('اعتمادات', 'Approvals')}</option>
            <option value="payroll">{t('رواتب', 'Payroll')}</option>
            <option value="security">{t('أمني', 'Security')}</option>
          </select>
        </div>

        {feedTab === 'inbox' && (
          <button
            type="button"
            onClick={markAllNotificationsRead}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            {t('تعليم الكل كمقروء', 'Mark All Read')}
          </button>
        )}
      </div>

      {feedTab === 'inbox' ? (
        <div className="space-y-2.5">
          {inboxNotifications.length === 0 ? (
            <div className="p-8 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-center text-xs text-slate-500">
              {t('لا توجد إشعارات واردة مطابقة.', 'No matching inbox notifications.')}
            </div>
          ) : (
            inboxNotifications.map((n) => (
              <div
                key={n.id}
                onClick={() => markNotificationRead(n.id)}
                className={`p-4 rounded-xl border cursor-pointer transition-colors ${
                  n.isRead
                    ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 opacity-80'
                    : 'bg-teal-50/40 dark:bg-teal-950/20 border-teal-300 dark:border-teal-800'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2 text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-teal-700 dark:text-teal-400">
                      {categoryLabel(n.category)}
                    </span>
                    {n.audienceType && (
                      <>
                        <span>·</span>
                        <span>
                          {n.audienceType === 'individual'
                            ? t('إشعار فردي', 'Direct')
                            : lang === 'ar'
                            ? n.audienceLabelAr
                            : n.audienceLabelEn}
                        </span>
                      </>
                    )}
                    {n.senderNameAr && (
                      <>
                        <span>·</span>
                        <span>
                          {t('من:', 'From:')} {lang === 'ar' ? n.senderNameAr : n.senderNameEn}
                        </span>
                      </>
                    )}
                    {n.viaFcm && (
                      <>
                        <span>·</span>
                        <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                          {t('إشعار فوري', 'PUSH')}
                        </span>
                      </>
                    )}
                  </div>
                  <span className="font-mono text-slate-400 tabular-nums">
                    {n.createdAt.slice(0, 16).replace('T', ' ')}
                  </span>
                </div>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white mt-1.5">
                  {lang === 'ar' ? n.titleAr : n.titleEn}
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                  {lang === 'ar' ? n.bodyAr : n.bodyEn}
                </p>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
          {sentBatches.length === 0 ? (
            <div className="p-8 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-center text-xs text-slate-500">
              {t('لم يتم إرسال إشعارات جماعية أو فردية بعد.', 'No custom notifications sent yet.')}
            </div>
          ) : (
            sentBatches.map((batch) => (
              <div
                key={batch.batchId}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2 text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-teal-700 dark:text-teal-400">
                      {categoryLabel(batch.category)}
                    </span>
                    <span>·</span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {lang === 'ar' ? batch.audienceLabelAr : batch.audienceLabelEn}
                    </span>
                    <span>·</span>
                    <span className="font-mono tabular-nums">
                      {t(
                        `مقروء: ${batch.readCount} / ${batch.totalCount}`,
                        `Read: ${batch.readCount} / ${batch.totalCount}`
                      )}
                    </span>
                    {batch.viaFcm && (
                      <>
                        <span>·</span>
                        <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                          {t('إشعار فوري', 'PUSH')}
                        </span>
                      </>
                    )}
                  </div>
                  <span className="font-mono text-slate-400 tabular-nums">
                    {batch.createdAt.slice(0, 16).replace('T', ' ')}
                  </span>
                </div>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {lang === 'ar' ? batch.titleAr : batch.titleEn}
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {lang === 'ar' ? batch.bodyAr : batch.bodyEn}
                </p>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};

// 23. Audit Log View
export const AuditView: React.FC = () => {
  const { t, lang } = useI18n();
  const { db, currentUser } = useHrms();
  const [query, setQuery] = useState('');
  const [outcomeFilter, setOutcomeFilter] = useState<'all' | 'allowed' | 'denied'>('all');

  if (isRegularEmployeeRole(currentUser?.roleCode)) {
    return (
      <div className="p-6 rounded-xl border border-red-200 dark:border-red-900 bg-red-50/70 dark:bg-red-950/30 text-xs text-red-800 dark:text-red-200 flex items-center gap-3">
        <Lock className="w-5 h-5 shrink-0" />
        <p className="font-bold">
          {t('سجلات التدقيق والمراقبة الأمنية محظورة على حساب الموظف العادي.', 'Security audit logs are restricted for regular employees.')}
        </p>
      </div>
    );
  }

  const filtered = db.auditLogs.filter((a) => {
    const effOutcome = a.outcome || 'allowed';
    if (outcomeFilter !== 'all' && effOutcome !== outcomeFilter) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      a.action.toLowerCase().includes(q) ||
      a.actorName.toLowerCase().includes(q) ||
      a.entity.toLowerCase().includes(q) ||
      (a.entityId || '').toLowerCase().includes(q) ||
      (a.changesSummary || '').toLowerCase().includes(q) ||
      a.detailsAr.toLowerCase().includes(q) ||
      a.detailsEn.toLowerCase().includes(q)
    );
  });

  return (
    <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <Lock className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            {t('سجل العمليات والتدقيق الأمني غير القابل للتعديل (Audit Logs)', 'Immutable Security & Access Audit Log')}
          </h3>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {t(
              'تسجيل فوري لجميع المحاولات المسموحة والمرفوضة وتصدير البيانات الحساسة دون إمكانية التعديل أو الحذف.',
              'Append-only audit trail recording allowed/denied access, changes, and sensitive data exports.'
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={outcomeFilter}
            onChange={(e) => setOutcomeFilter(e.target.value as 'all' | 'allowed' | 'denied')}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="all">{t('كل النتائج', 'All Outcomes')}</option>
            <option value="allowed">{t('مسموح (Allowed)', 'Allowed')}</option>
            <option value="denied">{t('مرفوض (Denied)', 'Denied')}</option>
          </select>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('تصفية حسب المنفذ، العملية، السجل...', 'Filter by actor, action, record...')}
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/60">
            <tr>
              <th className="py-2.5 px-3 text-start">{t('الوقت', 'Timestamp')}</th>
              <th className="py-2.5 px-3 text-start">{t('المنفذ', 'Actor')}</th>
              <th className="py-2.5 px-3 text-start">{t('النتيجة', 'Outcome')}</th>
              <th className="py-2.5 px-3 text-start">{t('العملية', 'Action')}</th>
              <th className="py-2.5 px-3 text-start">{t('الكيان / السجل', 'Entity / Record')}</th>
              <th className="py-2.5 px-3 text-start">{t('التفاصيل والتغييرات', 'Details & Changes')}</th>
              <th className="py-2.5 px-3 text-start">IP</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {filtered.map((a) => {
              const effOutcome = a.outcome || 'allowed';
              return (
                <tr key={a.id}>
                  <td className="py-2 px-3 font-mono tabular-nums whitespace-nowrap">
                    {a.createdAt.slice(0, 19).replace('T', ' ')}
                  </td>
                  <td className="py-2 px-3 font-medium">{a.actorName}</td>
                  <td className="py-2 px-3">
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                        effOutcome === 'denied'
                          ? 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-900'
                          : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900'
                      }`}
                    >
                      {effOutcome === 'denied' ? t('مرفوض', 'Denied') : t('مسموح', 'Allowed')}
                    </span>
                  </td>
                  <td className="py-2 px-3 font-mono text-teal-700 dark:text-teal-400">{a.action}</td>
                  <td className="py-2 px-3 font-mono">
                    {a.entity}
                    {a.entityId ? <span className="text-slate-400"> · {a.entityId}</span> : null}
                  </td>
                  <td className="py-2 px-3">
                    <p>{lang === 'ar' ? a.detailsAr : a.detailsEn}</p>
                    {a.changesSummary && (
                      <p className="text-[11px] font-mono text-slate-500 mt-0.5">{a.changesSummary}</p>
                    )}
                  </td>
                  <td className="py-2 px-3 font-mono tabular-nums text-slate-500">{a.ipAddress}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// 24. System & Cloud DB Settings View
export const SettingsView: React.FC = () => {
  const { t, lang, setLang } = useI18n();
  const { db, updateSettings, updatePeriodSchedules, addAbsenceReason, toggleAbsenceReason } = useHrms();
  const s = db.settings;

  const [periodDraft, setPeriodDraft] = useState<PeriodScheduleConfig[]>(
    () =>
      db.settings.periodSchedules && db.settings.periodSchedules.length > 0
        ? db.settings.periodSchedules
        : [
            { period: 'morning', labelAr: 'التحضير الصباحي', labelEn: 'Morning Roll-Call', startTime: '06:00', endTime: '09:00', cutoffMinutes: 30 },
            { period: 'evening', labelAr: 'التحضير المسائي', labelEn: 'Evening Roll-Call', startTime: '14:00', endTime: '17:00', cutoffMinutes: 30 },
            { period: 'night', labelAr: 'التحضير الليلي', labelEn: 'Night Roll-Call', startTime: '22:00', endTime: '01:00', cutoffMinutes: 30 },
          ]
  );
  const [settingsMsg, setSettingsMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [reasonCode, setReasonCode] = useState('');
  const [reasonNameAr, setReasonNameAr] = useState('');
  const [reasonNameEn, setReasonNameEn] = useState('');
  const [reasonCategory, setReasonCategory] = useState<AbsenceReason['category']>('ABSENT');

  return (
    <div className="space-y-6">
      {settingsMsg && (
        <div
          className={`p-3 rounded-lg border text-xs flex items-center justify-between gap-2 ${
            settingsMsg.ok
              ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
              : 'border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-red-900 dark:text-red-200'
          }`}
        >
          <span>{settingsMsg.text}</span>
          <button type="button" onClick={() => setSettingsMsg(null)} className="p-1">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Daily 3-Period Roll-Call Time Windows */}
      <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Clock className="w-5 h-5 text-teal-700 dark:text-teal-400" />
            <div>
              <h3 className="text-base font-semibold">
                {t('أوقات فترات التحضير اليومي الثلاث', 'Daily 3-Period Roll-Call Schedule Settings')}
              </h3>
              <p className="text-xs text-slate-500">
                {t('تعديل مواعيد البداية والنهاية ومهلة الإغلاق للتحضير الصباحي والمسائي والليلي.', 'Configure start, end, and cutoff windows for Morning, Evening, and Night periods.')}
              </p>
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={s.autoRemindIncompleteSessions ?? true}
              onChange={(e) => updateSettings({ autoRemindIncompleteSessions: e.target.checked })}
              className="accent-teal-700"
            />
            {t('تنبيه تلقائي عند وجود سجلات غير مكتملة', 'Notify on incomplete NOT_RECORDED records')}
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {periodDraft.map((p, idx) => (
            <div key={p.period} className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 space-y-2.5 text-xs">
              <div className="font-bold text-slate-900 dark:text-white">
                {lang === 'ar' ? p.labelAr : p.labelEn}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">{t('وقت البداية', 'Start')}</label>
                  <input
                    type="time"
                    dir="ltr"
                    value={p.startTime}
                    onChange={(e) =>
                      setPeriodDraft((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, startTime: e.target.value } : item))
                      )
                    }
                    className="w-full px-2 py-1.5 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">{t('وقت النهاية', 'End')}</label>
                  <input
                    type="time"
                    dir="ltr"
                    value={p.endTime}
                    onChange={(e) =>
                      setPeriodDraft((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, endTime: e.target.value } : item))
                      )
                    }
                    className="w-full px-2 py-1.5 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">{t('سماح الإغلاق (دقيقة)', 'Cutoff (min)')}</label>
                <input
                  type="number"
                  min={0}
                  max={240}
                  dir="ltr"
                  value={p.cutoffMinutes}
                  onChange={(e) =>
                    setPeriodDraft((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, cutoffMinutes: Number(e.target.value) } : item))
                    )
                  }
                  className="w-full px-2 py-1.5 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
            </div>
          ))}
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => {
              const res = updatePeriodSchedules(periodDraft);
              setSettingsMsg({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
            }}
            className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
          >
            {t('حفظ أوقات الفترات الثلاث', 'Save Period Schedules')}
          </button>
        </div>
      </div>

      {/* Absence & Status Reasons Catalog */}
      <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
          {t('مكتبة أسباب الغياب والحالات الإدارية', 'Absence & Administrative Status Reasons')}
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
          {(db.absenceReasons || []).map((r) => (
            <div
              key={r.id}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
            >
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">
                  {lang === 'ar' ? r.nameAr : r.nameEn}
                </p>
                <p className="text-[11px] font-mono text-slate-500">
                  {r.code} · {r.category}
                </p>
              </div>
              <button
                type="button"
                onClick={() => toggleAbsenceReason(r.id)}
                className={`px-2 py-1 rounded text-[11px] font-medium border ${
                  r.isActive
                    ? 'border-emerald-300 text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30'
                    : 'border-slate-300 text-slate-500 bg-slate-100 dark:bg-slate-800'
                }`}
              >
                {r.isActive ? t('مفعل', 'Active') : t('معطل', 'Off')}
              </button>
            </div>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            const res = addAbsenceReason({
              code: reasonCode.trim().toUpperCase(),
              nameAr: reasonNameAr.trim(),
              nameEn: (reasonNameEn || reasonNameAr).trim(),
              category: reasonCategory,
              requiresNote: true,
              isActive: true,
            });
            setSettingsMsg({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
            if (res.ok) {
              setReasonCode('');
              setReasonNameAr('');
              setReasonNameEn('');
            }
          }}
          className="pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-5 gap-2"
        >
          <input
            required
            dir="ltr"
            placeholder={t('الرمز (ABS_UNEX)', 'Code')}
            value={reasonCode}
            onChange={(e) => setReasonCode(e.target.value)}
            className="px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <input
            required
            placeholder={t('السبب بالعربية *', 'Reason (AR) *')}
            value={reasonNameAr}
            onChange={(e) => setReasonNameAr(e.target.value)}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <input
            dir="ltr"
            placeholder={t('السبب بالإنجليزية', 'Reason (EN)')}
            value={reasonNameEn}
            onChange={(e) => setReasonNameEn(e.target.value)}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <select
            value={reasonCategory}
            onChange={(e) => setReasonCategory(e.target.value as AbsenceReason['category'])}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="ABSENT">{t('غياب', 'ABSENT')}</option>
            <option value="SICK">{t('مرضي', 'SICK')}</option>
            <option value="LEAVE">{t('إجازة', 'LEAVE')}</option>
            <option value="OFFICIAL_ASSIGNMENT">{t('مهمة إدارية', 'OFFICIAL_ASSIGNMENT')}</option>
            <option value="SUSPENDED">{t('موقوف إدارياً', 'SUSPENDED')}</option>
          </select>
          <button
            type="submit"
            className="px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            {t('إضافة سبب', 'Add Reason')}
          </button>
        </form>
      </div>

      <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
        <div className="flex items-center gap-2">
          <Sliders className="w-5 h-5 text-teal-700 dark:text-teal-400" />
          <h3 className="text-base font-semibold">
            {t('إعدادات الجهة والسياسات الأمنية وحدود GPS', 'Organization, Security & GPS Policy Settings')}
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs text-slate-500 mb-1">{t('اسم الجهة (عربي)', 'Organization Name (AR)')}</label>
            <input
              value={s.orgNameAr}
              onChange={(e) => updateSettings({ orgNameAr: e.target.value })}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">{t('اسم الجهة (إنجليزي)', 'Organization Name (EN)')}</label>
            <input
              value={s.orgNameEn}
              onChange={(e) => updateSettings({ orgNameEn: e.target.value })}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">{t('لغة الواجهة الافتراضية', 'Default Interface Language')}</label>
            <select
              value={s.defaultLanguage}
              onChange={(e) => {
                const l = e.target.value as 'ar' | 'en';
                updateSettings({ defaultLanguage: l });
                setLang(l);
              }}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="ar">العربية (RTL)</option>
              <option value="en">English (LTR)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs text-slate-500 mb-1">
              {t('الحد الأقصى لهامش دقة GPS (متر)', 'gps_max_accuracy_meters')}
            </label>
            <input
              type="number"
              min={10}
              max={500}
              value={s.gpsMaxAccuracyMeters}
              onChange={(e) => updateSettings({ gpsMaxAccuracyMeters: Number(e.target.value) })}
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="block text-xs text-slate-500 mb-1">
              {t('معامل العمل الإضافي الافتراضي', 'Default Overtime Multiplier')}
            </label>
            <input
              type="number"
              step={0.25}
              min={1}
              max={3}
              value={s.defaultOvertimeMultiplier}
              onChange={(e) => updateSettings({ defaultOvertimeMultiplier: Number(e.target.value) })}
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="block text-xs text-slate-500 mb-1">
              {t('حد قفل الحساب بعد محاولات فاشلة', 'Max Failed Login Attempts')}
            </label>
            <input
              type="number"
              min={3}
              max={15}
              value={s.maxFailedLoginAttempts}
              onChange={(e) => updateSettings({ maxFailedLoginAttempts: Number(e.target.value) })}
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-6 pt-2 text-xs">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={s.selfieRequired}
              onChange={(e) => updateSettings({ selfieRequired: e.target.checked })}
              className="accent-teal-700"
            />
            {t('إلزامية صورة السيلفي عند الحضور (selfie_required)', 'Mandatory Selfie Capture (selfie_required)')}
          </label>

          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={s.whatsappApiConfigured}
              onChange={(e) => updateSettings({ whatsappApiConfigured: e.target.checked })}
              className="accent-teal-700"
            />
            {t('تفعيل قناة WhatsApp Business Cloud API', 'Enable WhatsApp Business Cloud API')}
          </label>

          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={s.smtpConfigured}
              onChange={(e) => updateSettings({ smtpConfigured: e.target.checked })}
              className="accent-teal-700"
            />
            {t('تفعيل قناة SMTP STARTTLS', 'Enable SMTP STARTTLS')}
          </label>

          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={s.fcmEnabled ?? true}
              onChange={(e) => updateSettings({ fcmEnabled: e.target.checked })}
              className="accent-teal-700"
            />
            {t('تفعيل الإشعارات الفورية المباشرة (Push Alerts)', 'Enable Instant Push Notifications')}
          </label>

          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={s.biometricStepUpRequired ?? true}
              onChange={(e) => updateSettings({ biometricStepUpRequired: e.target.checked })}
              className="accent-teal-700"
            />
            {t(
              'إلزام التحقق البيومتري الإضافي (WebAuthn) لعرض الرواتب واعتماد الإجازات',
              'Require Biometric Step-Up (WebAuthn) for Salary View & Leave Approvals'
            )}
          </label>
        </div>

        {(s.biometricStepUpRequired ?? true) && (
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 max-w-sm">
            <label className="block text-xs text-slate-500 mb-1">
              {t(
                'مدة بقاء التحقق البيومتري مفتوحاً (بالدقائق)',
                'Biometric Step-Up Elevation Window (minutes)'
              )}
            </label>
            <select
              value={s.biometricStepUpTtlMinutes ?? 5}
              onChange={(e) =>
                updateSettings({ biometricStepUpTtlMinutes: Number(e.target.value) })
              }
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value={1}>1 {t('دقيقة', 'minute')}</option>
              <option value={3}>3 {t('دقائق', 'minutes')}</option>
              <option value={5}>5 {t('دقائق (افتراضي)', 'minutes (default)')}</option>
              <option value={10}>10 {t('دقائق', 'minutes')}</option>
              <option value={15}>15 {t('دقيقة', 'minutes')}</option>
            </select>
          </div>
        )}

        <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
          <label className="block text-xs text-slate-500 mb-1">
            {t(
              'مفتاح Web Push (VAPID Key) لإشعارات الخلفية (اختياري)',
              'Web Push Certificate VAPID Key (optional for background push tokens)'
            )}
          </label>
          <input
            type="text"
            dir="ltr"
            placeholder="BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U"
            value={s.fcmVapidKey || ''}
            onChange={(e) => updateSettings({ fcmVapidKey: e.target.value })}
            className="w-full max-w-2xl px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
        </div>
      </div>

      <GoogleHostingDbPanel />
    </div>
  );
};
