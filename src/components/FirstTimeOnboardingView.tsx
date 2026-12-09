import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  LogOut,
  MapPin,
  Moon,
  Phone,
  ShieldCheck,
  Sun,
  UserCheck,
} from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { useHrms } from '../store/hrmsStore';

export const FirstTimeOnboardingView: React.FC<{
  darkMode: boolean;
  onToggleDark: () => void;
}> = ({ darkMode, onToggleDark }) => {
  const { t, lang, toggleLang } = useI18n();
  const {
    db,
    currentUser,
    currentEmployee,
    completeFirstTimeOnboarding,
    logout,
  } = useHrms();

  const [fullNameAr, setFullNameAr] = useState<string>(
    currentEmployee?.fullNameAr || currentUser?.username || ''
  );
  const [fullNameEn, setFullNameEn] = useState<string>(
    currentEmployee?.fullNameEn || ''
  );
  const [username, setUsername] = useState<string>(currentUser?.username || '');
  const [phone, setPhone] = useState<string>(
    currentUser?.phone || currentEmployee?.phone || ''
  );
  const [nationalId, setNationalId] = useState<string>(
    currentEmployee?.nationalId || ''
  );
  const [emergencyContactName, setEmergencyContactName] = useState<string>(
    currentUser?.emergencyContactName || currentEmployee?.emergencyContactName || ''
  );
  const [emergencyContactPhone, setEmergencyContactPhone] = useState<string>(
    currentUser?.emergencyContactPhone || currentEmployee?.emergencyContactPhone || ''
  );
  const [addressAr, setAddressAr] = useState<string>(
    currentUser?.addressAr || currentEmployee?.addressAr || ''
  );

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const department = useMemo(
    () =>
      db.departments.find(
        (d) => d.id === (currentEmployee?.departmentId || currentUser?.assignedDepartmentId)
      ),
    [db.departments, currentEmployee?.departmentId, currentUser?.assignedDepartmentId]
  );

  const workLocation = useMemo(
    () =>
      db.workLocations.find(
        (l) => l.id === (currentEmployee?.workLocationId || currentUser?.assignedSiteId)
      ),
    [db.workLocations, currentEmployee?.workLocationId, currentUser?.assignedSiteId]
  );

  const userRole = useMemo(
    () => db.roles.find((r) => r.code === currentUser?.roleCode),
    [db.roles, currentUser?.roleCode]
  );

  const pwdChecks = useMemo(
    () => ({
      minLen: newPassword.length >= 8,
      hasLetter: /[a-zA-Z]/.test(newPassword),
      hasDigit: /\d/.test(newPassword),
      matches: newPassword.length >= 8 && newPassword === confirmPassword,
    }),
    [newPassword, confirmPassword]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText(null);
    setBusy(true);
    try {
      const res = await completeFirstTimeOnboarding({
        fullNameAr,
        fullNameEn,
        username,
        phone,
        nationalId,
        emergencyContactName,
        emergencyContactPhone,
        addressAr,
        newPassword,
        confirmPassword,
      });
      if (!res.ok) {
        setErrorText(t(res.messageAr, res.messageEn));
      }
    } finally {
      setBusy(false);
    }
  };

  const empNumber =
    currentEmployee?.employeeNumber || currentUser?.employeeNumber || '—';
  const verifiedEmail = currentUser?.email || currentEmployee?.email || '—';
  const rankDisplay = currentEmployee
    ? lang === 'ar'
      ? currentEmployee.rankAr
      : currentEmployee.rankEn
    : t('فرد', 'Personnel');

  return (
    <div
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col"
    >
      {/* Top Bar */}
      <header className="sticky top-0 z-20 bg-white/90 dark:bg-slate-900/90 backdrop-blur border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-teal-700 text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                {t('قوات الطوارئ — الفرقة الثالثة', 'Emergency Forces — 3rd Division')}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {t('تهيئة الحساب لأول مرة', 'First-Time Account Onboarding')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleLang}
              className="min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-medium flex items-center gap-1.5 transition-colors"
              aria-label={t('تبديل اللغة', 'Switch language')}
            >
              <Globe className="w-4 h-4 text-slate-500 dark:text-slate-400" />
              <span>{lang === 'ar' ? 'EN' : 'عربي'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleDark}
              className="min-h-[40px] min-w-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center justify-center transition-colors"
              aria-label={t('تبديل السمة', 'Toggle theme')}
            >
              {darkMode ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-slate-600" />
              )}
            </button>

            <button
              type="button"
              onClick={logout}
              className="min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-red-50 dark:hover:bg-red-950/40 text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-red-700 dark:hover:text-red-300 flex items-center gap-1.5 transition-colors"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">{t('تسجيل خروج', 'Sign Out')}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-8">
        <div className="space-y-6">
          {/* Intro Card */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 sm:p-7">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-400">
                  <UserCheck className="w-4 h-4" />
                  <span>
                    {t('خطوة إلزامية لمرة واحدة فقط', 'One-Time Setup Step')}
                  </span>
                </div>
                <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                  {t(
                    'استكمال البيانات الشخصية وإنشاء كلمة السر',
                    'Complete Your Personal Profile & Create Password'
                  )}
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {t(
                    'مرحباً بك عند فتح حسابك لأول مرة. يرجى مراجعة واستكمال بياناتك الشخصية وإنشاء كلمة سر خاصة بك. لن تظهر هذه الصفحة مرة أخرى في الدخول القادم.',
                    'Welcome to your first sign-in. Please complete your personal details and create your personal password. This page will only be shown once.'
                  )}
                </p>
              </div>
            </div>

            {/* Read-Only Official Record Summary */}
            <div className="mt-5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-3">
                {t(
                  'البيانات الوظيفية الموثقة (للقراءة فقط)',
                  'Verified Official HR Record (Read-Only)'
                )}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
                <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-700/80 px-3 py-2.5">
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                    {t('الرقم الوظيفي', 'Employee No.')}
                  </span>
                  <span
                    dir="ltr"
                    className="font-semibold text-slate-900 dark:text-white tabular-nums"
                  >
                    {empNumber}
                  </span>
                </div>
                <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-700/80 px-3 py-2.5">
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                    {t('الرتبة / الصفة', 'Rank / Role')}
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-white truncate block">
                    {rankDisplay} ·{' '}
                    {userRole
                      ? lang === 'ar'
                        ? userRole.nameAr
                        : userRole.nameEn
                      : t('موظف', 'Employee')}
                  </span>
                </div>
                <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-700/80 px-3 py-2.5">
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <Building2 className="w-3 h-3" />
                    {t('الإدارة / الوحدة', 'Department')}
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-white truncate block">
                    {department
                      ? lang === 'ar'
                        ? department.nameAr
                        : department.nameEn
                      : t('غير محدد', 'Assigned Dept')}
                  </span>
                </div>
                <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-700/80 px-3 py-2.5">
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <MapPin className="w-3 h-3" />
                    {t('موقع العمل', 'Work Location')}
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-white truncate block">
                    {workLocation
                      ? lang === 'ar'
                        ? workLocation.nameAr
                        : workLocation.nameEn
                      : t('المقر الرئيسي', 'Main HQ')}
                  </span>
                </div>
              </div>
              <div className="mt-3 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                <span>{t('البريد الإلكتروني المعتمد:', 'Verified Email:')}</span>
                <span
                  dir="ltr"
                  className="font-medium text-slate-800 dark:text-slate-200"
                >
                  {verifiedEmail}
                </span>
              </div>
            </div>

            {errorText && (
              <div
                role="alert"
                className="mt-5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300 flex items-start gap-2.5"
              >
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                <span>{errorText}</span>
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleSubmit} className="mt-6 space-y-7">
              {/* Personal Info Section */}
              <section className="space-y-4">
                <div className="flex items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                  <Phone className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    {t('أولاً: استكمال البيانات الشخصية', '1. Personal Information')}
                  </h2>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="onboarding-fullname-ar"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      {t('الاسم الكامل (بالعربية) *', 'Full Name (Arabic) *')}
                    </label>
                    <input
                      id="onboarding-fullname-ar"
                      type="text"
                      required
                      minLength={2}
                      maxLength={160}
                      value={fullNameAr}
                      onChange={(e) => setFullNameAr(e.target.value)}
                      placeholder={t('أدخل الاسم الرباعي كاملاً', 'Enter full name')}
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="onboarding-fullname-en"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      {t('الاسم الكامل (بالإنجليزية)', 'Full Name (English)')}
                    </label>
                    <input
                      id="onboarding-fullname-en"
                      type="text"
                      dir="ltr"
                      maxLength={160}
                      value={fullNameEn}
                      onChange={(e) => setFullNameEn(e.target.value)}
                      placeholder="Full Name in English"
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="onboarding-username"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      {t('اسم المستخدم للدخول *', 'Account Username *')}
                    </label>
                    <input
                      id="onboarding-username"
                      type="text"
                      dir="ltr"
                      required
                      minLength={2}
                      maxLength={64}
                      pattern="[a-zA-Z0-9._\-]{2,64}"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="username.ef3"
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="onboarding-phone"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      {t('رقم الجوال الشخصي *', 'Personal Mobile Number *')}
                    </label>
                    <input
                      id="onboarding-phone"
                      type="tel"
                      dir="ltr"
                      required
                      maxLength={32}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+966500000000"
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="onboarding-national-id"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      {t('رقم الهوية / السجل المدني', 'National / Civil ID')}
                    </label>
                    <input
                      id="onboarding-national-id"
                      type="text"
                      dir="ltr"
                      maxLength={32}
                      value={nationalId}
                      onChange={(e) => setNationalId(e.target.value)}
                      placeholder="10XXXXXXXX"
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="onboarding-address"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      {t('العنوان الوطني / السكن', 'Residential Address')}
                    </label>
                    <input
                      id="onboarding-address"
                      type="text"
                      maxLength={240}
                      value={addressAr}
                      onChange={(e) => setAddressAr(e.target.value)}
                      placeholder={t('المدينة — الحي', 'City — District')}
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="onboarding-emergency-name"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      {t('اسم قريب / جهة اتصال للطوارئ', 'Emergency Contact Name')}
                    </label>
                    <input
                      id="onboarding-emergency-name"
                      type="text"
                      maxLength={120}
                      value={emergencyContactName}
                      onChange={(e) => setEmergencyContactName(e.target.value)}
                      placeholder={t('اختياري', 'Optional')}
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="onboarding-emergency-phone"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      {t('جوال جهة اتصال الطوارئ', 'Emergency Contact Phone')}
                    </label>
                    <input
                      id="onboarding-emergency-phone"
                      type="tel"
                      dir="ltr"
                      maxLength={32}
                      value={emergencyContactPhone}
                      onChange={(e) => setEmergencyContactPhone(e.target.value)}
                      placeholder="+9665XXXXXXXX"
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                </div>
              </section>

              {/* Password Creation Section */}
              <section className="space-y-4">
                <div className="flex items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                  <KeyRound className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    {t('ثانياً: إنشاء كلمة السر الخاصة بك', '2. Create Your Personal Password')}
                  </h2>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="onboarding-password"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      {t('كلمة السر الجديدة *', 'New Personal Password *')}
                    </label>
                    <div className="relative">
                      <input
                        id="onboarding-password"
                        type={showNewPassword ? 'text' : 'password'}
                        dir="ltr"
                        required
                        minLength={8}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full min-h-[44px] pl-11 pr-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPassword((v) => !v)}
                        className="absolute left-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                        aria-label={t('إظهار أو إخفاء كلمة المرور', 'Toggle password visibility')}
                      >
                        {showNewPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="onboarding-confirm-password"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      {t('تأكيد كلمة السر *', 'Confirm Password *')}
                    </label>
                    <div className="relative">
                      <input
                        id="onboarding-confirm-password"
                        type={showConfirmPassword ? 'text' : 'password'}
                        dir="ltr"
                        required
                        minLength={8}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full min-h-[44px] pl-11 pr-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword((v) => !v)}
                        className="absolute left-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                        aria-label={t('إظهار أو إخفاء التأكيد', 'Toggle confirm password visibility')}
                      >
                        {showConfirmPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Live Password Strength Checklist */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                  {[
                    {
                      ok: pwdChecks.minLen,
                      ar: '8 أحرف على الأقل',
                      en: 'At least 8 chars',
                    },
                    {
                      ok: pwdChecks.hasLetter,
                      ar: 'حرف إنجليزي واحد',
                      en: 'At least 1 letter',
                    },
                    {
                      ok: pwdChecks.hasDigit,
                      ar: 'رقم واحد على الأقل',
                      en: 'At least 1 number',
                    },
                    {
                      ok: pwdChecks.matches,
                      ar: 'تطابق كلمتي السر',
                      en: 'Passwords match',
                    },
                  ].map((item) => (
                    <div
                      key={item.en}
                      className={`rounded-lg border px-2.5 py-2 text-xs flex items-center gap-1.5 transition-colors ${
                        item.ok
                          ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{t(item.ar, item.en)}</span>
                    </div>
                  ))}
                </div>
              </section>

              {/* Submit Bar */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t(
                    'بحفظ البيانات تنتقل مباشرة إلى لوحة العمل وتُغلق هذه الخطوة نهائياً.',
                    'Saving enters your workspace immediately and dismisses this step permanently.'
                  )}
                </p>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[48px] px-6 py-3 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors shrink-0"
                >
                  {busy ? (
                    <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  <span>
                    {busy
                      ? t('جاري حفظ البيانات...', 'Saving Profile...')
                      : t('حفظ البيانات والدخول للنظام', 'Save Profile & Enter System')}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
};
