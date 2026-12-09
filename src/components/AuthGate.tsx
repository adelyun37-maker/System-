import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Fingerprint,
  Globe,
  KeyRound,
  Lock,
  Mail,
  MessageSquare,
  Moon,
  Shield,
  Smartphone,
  Sun,
  UserPlus,
} from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { setFirebaseAuthLanguage } from '../firebase/client';
import { OfficialEmployeeProfileDto, useHrms } from '../store/hrmsStore';
import { PWAInstallButton } from './PWAInstallButton';

type AuthScreen = 'login' | 'register' | 'forgot';
type LoginTab =
  | 'firebase_email'
  | 'firebase_phone'
  | 'biometric'
  | 'password'
  | 'whatsapp_otp'
  | 'email_otp';

export const AuthGate: React.FC<{
  darkMode: boolean;
  onToggleDark: () => void;
}> = ({ darkMode, onToggleDark }) => {
  const { t, lang, toggleLang } = useI18n();
  const {
    loginWithPassword,
    loginWithBiometric,
    loginWithGoogleFirebase,
    loginWithEmailFirebase,
    requestAutoRegisterOtp,
    verifyAutoRegisterOtp,
    completeAutoRegistration,
    sendFirebasePasswordReset,
    sendPhoneOtpFirebase,
    verifyPhoneOtpFirebase,
    requestOtp,
    loginWithOtp,
    resetPasswordWithOtp,
    simulatedOtps,
    db,
  } = useHrms();

  const [screen, setScreen] = useState<AuthScreen>('login');
  const [loginTab, setLoginTab] = useState<LoginTab>('firebase_email');
  const [imgError, setImgError] = useState(false);

  // Firebase Email Auth state
  const [fbEmail, setFbEmail] = useState('');
  const [fbPassword, setFbPassword] = useState('');

  // Firebase Phone Auth state
  const [fbPhone, setFbPhone] = useState('+9665');
  const [fbPhoneOtp, setFbPhoneOtp] = useState('');
  const [fbPhoneSent, setFbPhoneSent] = useState(false);

  useEffect(() => {
    setFirebaseAuthLanguage(lang);
  }, [lang]);

  // Login Password state
  const [identifier, setIdentifier] = useState('commander');
  const [password, setPassword] = useState('Ef3@2026!');

  // OTP Login state
  const [otpTarget, setOtpTarget] = useState('+966501110001');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);

  // 5-Step Automatic Identification & Registration Wizard State
  const [regStep, setRegStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [regEmail, setRegEmail] = useState('');
  const [regOtp, setRegOtp] = useState('');
  const [regResendCooldown, setRegResendCooldown] = useState(0);
  const [regVerificationToken, setRegVerificationToken] = useState('');
  const [regOfficialProfile, setRegOfficialProfile] = useState<OfficialEmployeeProfileDto | null>(
    null
  );
  const [regAlreadyRegistered, setRegAlreadyRegistered] = useState(false);
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [regCompletedSummary, setRegCompletedSummary] =
    useState<OfficialEmployeeProfileDto | null>(null);

  // Forgot Password state
  const [resetChannel, setResetChannel] = useState<'email' | 'whatsapp'>('email');
  const [resetTarget, setResetTarget] = useState('');
  const [resetOtp, setResetOtp] = useState('');
  const [resetNewPwd, setResetNewPwd] = useState('');

  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (regResendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setRegResendCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [regResendCooldown]);

  const resetAutoRegWizard = () => {
    setRegStep(1);
    setRegEmail('');
    setRegOtp('');
    setRegResendCooldown(0);
    setRegVerificationToken('');
    setRegOfficialProfile(null);
    setRegAlreadyRegistered(false);
    setRegPassword('');
    setRegConfirmPassword('');
    setRegCompletedSummary(null);
    setStatusMsg(null);
  };

  const activeBiometrics = (db.biometricCredentials || []).filter((c) => c.isActive);
  const [selectedBioId, setSelectedBioId] = useState<string>(activeBiometrics[0]?.id || '');

  useEffect(() => {
    if (activeBiometrics.length > 0 && !activeBiometrics.some((c) => c.id === selectedBioId)) {
      setSelectedBioId(activeBiometrics[0].id);
    }
  }, [activeBiometrics, selectedBioId]);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatusMsg(null);
    const res = await loginWithPassword(identifier, password);
    setStatusMsg({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
    setBusy(false);
  };

  const handleBiometricSignIn = async (credId?: string) => {
    setBusy(true);
    setStatusMsg(null);
    const res = await loginWithBiometric(credId || selectedBioId || undefined);
    setStatusMsg({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
    setBusy(false);
  };

  const handleGoogleFirebaseSignIn = async () => {
    setBusy(true);
    setStatusMsg(null);
    const res = await loginWithGoogleFirebase();
    setStatusMsg({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
    setBusy(false);
  };

  const handleFirebaseEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatusMsg(null);
    const res = await loginWithEmailFirebase(fbEmail, fbPassword);
    setStatusMsg({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
    setBusy(false);
  };

  const handleFirebasePasswordReset = async () => {
    setBusy(true);
    setStatusMsg(null);
    const res = await sendFirebasePasswordReset(fbEmail);
    setStatusMsg({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
    setBusy(false);
  };

  const handleSendFirebasePhoneOtp = async () => {
    setBusy(true);
    setStatusMsg(null);
    const res = await sendPhoneOtpFirebase(fbPhone, 'firebase-recaptcha-container');
    if (res.ok) setFbPhoneSent(true);
    setStatusMsg({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
    setBusy(false);
  };

  const handleVerifyFirebasePhoneOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatusMsg(null);
    const res = await verifyPhoneOtpFirebase(fbPhoneOtp);
    setStatusMsg({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
    setBusy(false);
  };

  const handleSendLoginOtp = async () => {
    setBusy(true);
    setStatusMsg(null);
    const channel = loginTab === 'whatsapp_otp' ? 'whatsapp' : 'email';
    const res = await requestOtp(otpTarget, channel, 'login');
    if (res.ok) setOtpSent(true);
    setStatusMsg({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
    setBusy(false);
  };

  const handleVerifyLoginOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatusMsg(null);
    const channel = loginTab === 'whatsapp_otp' ? 'whatsapp' : 'email';
    const res = await loginWithOtp(otpTarget, channel, otpCode);
    setStatusMsg({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
    setBusy(false);
  };

  const handleAutoRegRequestOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setBusy(true);
    setStatusMsg(null);
    setRegAlreadyRegistered(false);
    const res = await requestAutoRegisterOtp(regEmail);
    setStatusMsg({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
    if (res.ok) {
      if (res.normalizedEmail) setRegEmail(res.normalizedEmail);
      setRegResendCooldown(60);
      setRegStep(2);
    }
    setBusy(false);
  };

  const handleAutoRegVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatusMsg(null);
    setRegAlreadyRegistered(false);
    const res = await verifyAutoRegisterOtp(regEmail, regOtp);
    setStatusMsg({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
    if (res.ok && res.verificationToken && res.employeeProfile) {
      setRegVerificationToken(res.verificationToken);
      setRegOfficialProfile(res.employeeProfile);
      setRegStep(3);
    } else if (res.reasonCode === 'ALREADY_REGISTERED') {
      setRegAlreadyRegistered(true);
    }
    setBusy(false);
  };

  const handleAutoRegComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!regOfficialProfile || !regVerificationToken) return;
    if (regPassword.length < 8) {
      setStatusMsg({
        ok: false,
        text: t('كلمة المرور يجب أن لا تقل عن 8 أحرف.', 'Password must be at least 8 characters.'),
      });
      return;
    }
    if (regPassword !== regConfirmPassword) {
      setStatusMsg({
        ok: false,
        text: t('كلمة المرور وتأكيدها غير متطابقين.', 'Passwords do not match.'),
      });
      return;
    }

    setBusy(true);
    setStatusMsg(null);
    const res = await completeAutoRegistration({
      email: regOfficialProfile.email,
      password: regPassword,
      verificationToken: regVerificationToken,
      officialProfile: regOfficialProfile,
    });
    setStatusMsg({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
    if (res.ok) {
      setRegCompletedSummary(regOfficialProfile);
      setRegStep(5);
    } else if (res.reasonCode === 'ALREADY_REGISTERED') {
      setRegAlreadyRegistered(true);
    }
    setBusy(false);
  };

  const handleSendResetOtp = async () => {
    setBusy(true);
    setStatusMsg(null);
    const res = await requestOtp(resetTarget, resetChannel, 'reset_password');
    setStatusMsg({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
    setBusy(false);
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatusMsg(null);
    const res = await resetPasswordWithOtp({
      target: resetTarget,
      channel: resetChannel,
      otpCode: resetOtp,
      newPassword: resetNewPwd,
    });
    setStatusMsg({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
    if (res.ok) {
      setScreen('login');
    }
    setBusy(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col justify-between p-4 md:p-8">
      {/* Top Utility Bar */}
      <div className="max-w-6xl w-full mx-auto flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {!imgError ? (
            <img
              src="/assets/aistudio/1791137731649_c1dd221e.jpg"
              alt={t('شعار قوات الطوارئ اليمنية — الفرقة الثالثة', 'Yemeni Emergency Forces 3rd Division Emblem')}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-11 h-11 rounded-lg object-contain bg-white p-0.5 border border-slate-200 dark:border-slate-800 shrink-0"
            />
          ) : (
            <div className="w-11 h-11 rounded-lg bg-slate-900 text-amber-400 flex items-center justify-center border border-slate-700 shrink-0">
              <Shield className="w-5 h-5" />
            </div>
          )}
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
              {lang === 'ar' ? db.settings.orgNameAr : db.settings.orgNameEn}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {db.settings.divisionCode}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton compact />
          <button
            type="button"
            onClick={toggleLang}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Globe className="w-3.5 h-3.5" />
            {lang === 'ar' ? 'English' : 'العربية'}
          </button>
          <button
            type="button"
            onClick={onToggleDark}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            aria-label={t('تبديل المظهر', 'Toggle theme')}
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Centered Auth Portal */}
      <div className="max-w-xl w-full mx-auto my-6">
        <div className="bg-white dark:bg-slate-900 rounded-xl p-6 md:p-8 border border-slate-200 dark:border-slate-800 flex flex-col justify-between space-y-6 overflow-hidden">
          <AnimatePresence mode="wait">
          {screen === 'login' && (
            <motion.div
              key="screen-login"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="space-y-5"
            >
              <div className="flex items-center gap-3.5">
                {!imgError && (
                  <img
                    src="/assets/aistudio/1791137731649_c1dd221e.jpg"
                    alt={t('شعار قوات الطوارئ اليمنية — الفرقة الثالثة', 'Yemeni Emergency Forces 3rd Division Emblem')}
                    referrerPolicy="no-referrer"
                    onError={() => setImgError(true)}
                    className="w-14 h-14 rounded-xl object-contain bg-white p-1 border border-slate-200 dark:border-slate-700 shrink-0"
                  />
                )}
                <div className="min-w-0">
                  <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                    {t('تسجيل الدخول إلى المنظومة', 'Sign In to HRMS')}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {t(
                      'اختر وسيلة المصادقة المعتمدة: الدخول السحابي الموحّد، البصمة، كلمة المرور، أو رمز التحقق OTP.',
                      'Sign in via Unified Cloud Auth, Biometric Fingerprint, Password, or OTP.'
                    )}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleGoogleFirebaseSignIn}
                disabled={busy}
                className="w-full min-h-[44px] py-2.5 px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60 shadow-xs"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span>{t('الدخول والمزامنة السحابية الموحّدة', 'Sign in & Sync via Cloud SSO')}</span>
              </button>

              {activeBiometrics.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleBiometricSignIn(selectedBioId || activeBiometrics[0]?.id)}
                  disabled={busy}
                  className="w-full min-h-[44px] py-2.5 px-4 rounded-xl border border-teal-300 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/30 hover:bg-teal-100/70 dark:hover:bg-teal-950/50 text-teal-900 dark:text-teal-200 text-xs font-semibold inline-flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60"
                >
                  <Fingerprint className="w-4 h-4 shrink-0" />
                  <span>
                    {t(
                      `الدخول السريع بالبصمة (${
                        activeBiometrics.find((c) => c.id === selectedBioId)?.displayNameAr ||
                        activeBiometrics[0].displayNameAr
                      })`,
                      `Quick Fingerprint Sign-In (${
                        activeBiometrics.find((c) => c.id === selectedBioId)?.displayNameEn ||
                        activeBiometrics[0].displayNameEn
                      })`
                    )}
                  </span>
                </button>
              )}

              <div className="relative flex items-center py-0.5">
                <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                <span className="shrink-0 mx-3 text-[11px] text-slate-400">
                  {t('أو عبر الحساب الداخلي', 'OR INTERNAL CREDENTIALS')}
                </span>
                <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
              </div>

              {/* Firebase & Internal Auth Method Selector */}
              <div className="space-y-1.5">
                <div className="grid grid-cols-2 gap-1 p-1 bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-900 rounded-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setLoginTab('firebase_email');
                      setStatusMsg(null);
                    }}
                    className={`min-h-[40px] py-2 px-2 rounded-md text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                      loginTab === 'firebase_email'
                        ? 'bg-teal-700 text-white shadow-sm'
                        : 'text-teal-900 dark:text-teal-200'
                    }`}
                  >
                    <Mail className="w-3.5 h-3.5" />
                    {t('البريد الإلكتروني', 'Email Sign-In')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLoginTab('firebase_phone');
                      setStatusMsg(null);
                    }}
                    className={`min-h-[40px] py-2 px-2 rounded-md text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                      loginTab === 'firebase_phone'
                        ? 'bg-teal-700 text-white shadow-sm'
                        : 'text-teal-900 dark:text-teal-200'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    {t('رقم الهاتف SMS', 'Phone SMS')}
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setLoginTab('biometric');
                      setStatusMsg(null);
                    }}
                    className={`py-1.5 px-2 rounded-md text-[11px] font-medium inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                      loginTab === 'biometric'
                        ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-sm font-semibold'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Fingerprint className="w-3.5 h-3.5 shrink-0" />
                    {t('البصمة', 'Fingerprint')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLoginTab('password');
                      setStatusMsg(null);
                    }}
                    className={`py-1.5 px-2 rounded-md text-[11px] font-medium inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                      loginTab === 'password'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Lock className="w-3 h-3 shrink-0" />
                    {t('دخول محلي', 'Local Password')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLoginTab('whatsapp_otp');
                      setOtpTarget('+966501110001');
                      setOtpSent(false);
                      setStatusMsg(null);
                    }}
                    className={`py-1.5 px-2 rounded-md text-[11px] font-medium inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                      loginTab === 'whatsapp_otp'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <MessageSquare className="w-3 h-3 shrink-0" />
                    WhatsApp OTP
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLoginTab('email_otp');
                      setOtpTarget('k.aldosari@ef3.gov.sa');
                      setOtpSent(false);
                      setStatusMsg(null);
                    }}
                    className={`py-1.5 px-2 rounded-md text-[11px] font-medium inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                      loginTab === 'email_otp'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Mail className="w-3 h-3 shrink-0" />
                    Email OTP
                  </button>
                </div>
              </div>

              <AnimatePresence mode="wait">
                <motion.div
                  key={loginTab}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
                >
              {loginTab === 'firebase_email' ? (
                <form onSubmit={handleFirebaseEmailSubmit} className="space-y-3.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {t('تسجيل دخول الموظف بالبريد الإلكتروني', 'Employee Email Sign In')}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        resetAutoRegWizard();
                        setScreen('register');
                      }}
                      className="text-teal-700 dark:text-teal-400 hover:underline font-medium"
                    >
                      {t('حساب موظف جديد؟ تسجيل تلقائي', 'New employee account?')}
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t('البريد الإلكتروني الرسمي للموظف', 'Employee Email Address')}
                    </label>
                    <input
                      type="email"
                      required
                      value={fbEmail}
                      onChange={(e) => setFbEmail(e.target.value)}
                      dir="ltr"
                      placeholder="yunis.adel@example.com"
                      className="w-full px-3.5 py-2.5 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        {t('كلمة المرور', 'Password')}
                      </label>
                      <button
                        type="button"
                        onClick={handleFirebasePasswordReset}
                        disabled={busy}
                        className="text-[11px] text-teal-700 dark:text-teal-400 hover:underline"
                      >
                        {t('إرسال رابط استعادة كلمة المرور', 'Send Password Reset Email')}
                      </button>
                    </div>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={fbPassword}
                      onChange={(e) => setFbPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full min-h-[44px] py-2.5 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors disabled:opacity-60"
                  >
                    {busy ? t('جاري المصادقة...', 'Authenticating...') : t('دخول بالبريد الإلكتروني', 'Sign In with Email')}
                  </button>
                </form>
              ) : loginTab === 'firebase_phone' ? (
                <form onSubmit={handleVerifyFirebasePhoneOtp} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t('رقم هاتف الموظف (بالصيغة الدولية E.164)', 'Employee Phone Number (E.164 format)')}
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="tel"
                        required
                        value={fbPhone}
                        onChange={(e) => setFbPhone(e.target.value)}
                        dir="ltr"
                        placeholder="+966501110001"
                        className="flex-1 px-3.5 py-2.5 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                      <button
                        type="button"
                        onClick={handleSendFirebasePhoneOtp}
                        disabled={busy}
                        className="min-h-[44px] px-4 py-2 rounded-lg border border-teal-700 text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/30 text-xs font-semibold whitespace-nowrap shrink-0"
                      >
                        {t('إرسال SMS', 'Send SMS')}
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      {t(
                        'يتم التحقق عبر رسالة نصية SMS مشفرة (يدعم الأرقام السعودية 05xxxxxxxx أو +9665xxxxxxxx).',
                        'Verified via encrypted SMS authentication (supports +9665xxxxxxxx or local 05xxxxxxxx).'
                      )}
                    </p>
                  </div>

                  {/* Invisible Firebase reCAPTCHA mount node */}
                  <div id="firebase-recaptcha-container" />

                  {fbPhoneSent && (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        {t('رمز التحقق SMS المكون من 6 أرقام', '6-Digit SMS Verification Code')}
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={6}
                        value={fbPhoneOtp}
                        onChange={(e) => setFbPhoneOtp(e.target.value)}
                        dir="ltr"
                        placeholder="123456"
                        className="w-full px-3.5 py-2.5 text-sm font-mono tracking-widest rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={busy || !fbPhoneSent}
                    className="w-full min-h-[44px] py-2.5 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors disabled:opacity-50"
                  >
                    {busy ? t('جاري التحقق...', 'Verifying...') : t('تأكيد الرمز والدخول', 'Verify SMS Code & Sign In')}
                  </button>
                </form>
              ) : loginTab === 'biometric' ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-3">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-lg bg-teal-700 text-white flex items-center justify-center shrink-0">
                        <Fingerprint className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                          {t('تسجيل الدخول عبر بصمة الجهاز (WebAuthn)', 'Device Fingerprint Login (WebAuthn)')}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                          {t(
                            'تحقق بيومتري محلي مرتبط بحسابك المسجل على هذا الجهاز عبر البصمة أو Face ID أو مفتاح المرور.',
                            'Biometric authentication bound to your enrolled account on this device.'
                          )}
                        </p>
                      </div>
                    </div>

                    {activeBiometrics.length === 0 ? (
                      <div className="p-3.5 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 space-y-2.5">
                        <p>
                          {t(
                            'لا توجد بصمة مربوطة على هذا الجهاز حتى الآن. حرصاً على أمان الحسابات، قم بتسجيل الدخول أولاً بكلمة المرور أو البريد السحابي ثم اربط البصمة من «الملف الشخصي والأمان».',
                            'No enrolled fingerprint found on this device. For account security, sign in once via password or cloud email and enroll your fingerprint in Profile & Security.'
                          )}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setLoginTab('password');
                            setStatusMsg(null);
                          }}
                          className="px-3 py-1.5 rounded-md border border-amber-400 dark:border-amber-700 text-amber-950 dark:text-amber-100 font-semibold hover:bg-amber-100 dark:hover:bg-amber-900/40"
                        >
                          {t('الانتقال للدخول بكلمة المرور', 'Switch to Password Login')}
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                          {t('اختر الحساب المرتبط بالبصمة', 'Select Enrolled Biometric Account')}
                        </label>
                        <div className="space-y-1.5">
                          {activeBiometrics.map((cred) => {
                            const selected = (selectedBioId || activeBiometrics[0]?.id) === cred.id;
                            return (
                              <button
                                key={cred.id}
                                type="button"
                                onClick={() => setSelectedBioId(cred.id)}
                                className={`w-full text-start px-3 py-2.5 rounded-lg border flex items-center justify-between gap-2 transition-colors ${
                                  selected
                                    ? 'border-teal-600 bg-white dark:bg-slate-900 ring-1 ring-teal-600/30'
                                    : 'border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-slate-900/60 hover:bg-white dark:hover:bg-slate-900'
                                }`}
                              >
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                    {lang === 'ar' ? cred.displayNameAr : cred.displayNameEn}
                                  </p>
                                  <p className="text-[11px] text-slate-500 font-mono truncate">
                                    @{cred.username} · {cred.deviceLabel}
                                  </p>
                                </div>
                                <span className="text-[10px] font-mono px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 shrink-0">
                                  {cred.mode === 'webauthn_platform' ? 'WebAuthn' : t('معاينة محلية', 'Preview Key')}
                                </span>
                              </button>
                            );
                          })}
                        </div>

                        <button
                          type="button"
                          onClick={() => handleBiometricSignIn(selectedBioId || activeBiometrics[0]?.id)}
                          disabled={busy}
                          className="w-full min-h-[44px] py-2.5 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                        >
                          <Fingerprint className="w-4 h-4 shrink-0" />
                          <span>
                            {busy
                              ? t('جاري التحقق من البصمة...', 'Verifying fingerprint...')
                              : t('المصادقة والدخول بالبصمة', 'Authenticate with Fingerprint')}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ) : loginTab === 'password' ? (
                <form onSubmit={handlePasswordSubmit} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t('اسم المستخدم، البريد الإلكتروني، أو رقم الجوال', 'Username, Email, or Phone')}
                    </label>
                    <input
                      type="text"
                      required
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                      placeholder="commander / k.aldosari@ef3.gov.sa"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t('كلمة المرور', 'Password')}
                    </label>
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2.5 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors disabled:opacity-60"
                  >
                    {busy ? t('جاري التحقق...', 'Verifying...') : t('دخول آمن إلى المنظومة', 'Sign In')}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleVerifyLoginOtp} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {loginTab === 'whatsapp_otp'
                        ? t('رقم الجوال المرتبط بواتساب', 'WhatsApp Registered Phone')
                        : t('البريد الإلكتروني الرسمي', 'Official Email Address')}
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        required
                        value={otpTarget}
                        onChange={(e) => setOtpTarget(e.target.value)}
                        dir="ltr"
                        className="flex-1 px-3.5 py-2.5 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                      <button
                        type="button"
                        onClick={handleSendLoginOtp}
                        disabled={busy}
                        className="px-4 py-2 rounded-lg border border-teal-700 text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/30 text-xs font-semibold whitespace-nowrap shrink-0"
                      >
                        {t('إرسال OTP', 'Send OTP')}
                      </button>
                    </div>
                  </div>

                  {otpSent && (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        {t('رمز التحقق المكون من 6 أرقام', '6-Digit OTP Code')}
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={6}
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value)}
                        dir="ltr"
                        placeholder="000000"
                        className="w-full px-3.5 py-2.5 text-sm font-mono tracking-widest rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={busy || !otpSent}
                    className="w-full py-2.5 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors disabled:opacity-50"
                  >
                    {t('تأكيد الرمز والدخول', 'Verify OTP & Sign In')}
                  </button>
                </form>
              )}
                </motion.div>
              </AnimatePresence>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    resetAutoRegWizard();
                    setScreen('register');
                  }}
                  className="text-teal-700 dark:text-teal-400 hover:underline inline-flex items-center gap-1 font-medium"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  {t('إنشاء حساب موظف جديد (استعلام تلقائي)', 'New Employee Auto-Registration')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setScreen('forgot');
                    setStatusMsg(null);
                  }}
                  className="text-slate-600 dark:text-slate-400 hover:underline inline-flex items-center gap-1"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  {t('استعادة كلمة المرور عبر OTP', 'Reset Password via OTP')}
                </button>
              </div>
            </motion.div>
          )}

          {screen === 'register' && (
            <motion.div
              key="screen-register"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                    {t('التسجيل الذكي والاستعلام التلقائي للموظفين', 'Automatic Employee Identification & Registration')}
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {t(
                      'تُستخرج بيانات الموظف الرسمية من قاعدة البيانات فقط بعد إثبات ملكية البريد برمز OTP.',
                      'Official employee profile is extracted from database only after email OTP verification.'
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    resetAutoRegWizard();
                    setScreen('login');
                  }}
                  className="text-xs text-slate-600 dark:text-slate-400 hover:underline inline-flex items-center gap-1 shrink-0"
                >
                  {lang === 'ar' ? <ArrowRight className="w-3.5 h-3.5" /> : <ArrowLeft className="w-3.5 h-3.5" />}
                  {t('العودة للدخول', 'Back to Sign In')}
                </button>
              </div>

              {/* 5-Step Progress Indicator */}
              <div className="grid grid-cols-5 gap-1.5 text-[10px]">
                {[
                  { step: 1, ar: '1. البريد', en: '1. Email' },
                  { step: 2, ar: '2. OTP', en: '2. OTP' },
                  { step: 3, ar: '3. البيانات', en: '3. Profile' },
                  { step: 4, ar: '4. المرور', en: '4. Password' },
                  { step: 5, ar: '5. الربط', en: '5. Complete' },
                ].map((s) => {
                  const active = regStep === s.step;
                  const done = regStep > s.step || regStep === 5;
                  return (
                    <div
                      key={s.step}
                      className={`py-1.5 px-1 rounded-md border text-center font-semibold truncate ${
                        active
                          ? 'border-teal-700 bg-teal-700 text-white'
                          : done
                          ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-500'
                      }`}
                    >
                      {t(s.ar, s.en)}
                    </div>
                  );
                })}
              </div>

              {/* Step 1: Enter Official Email */}
              {regStep === 1 && (
                <form onSubmit={handleAutoRegRequestOtp} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t('الخطوة 1: البريد الإلكتروني الرسمي المسجل في شؤون الأفراد', 'Step 1: Official Registered Employee Email')}
                    </label>
                    <input
                      type="email"
                      required
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      dir="ltr"
                      placeholder="yunis.adel@example.com"
                      className="w-full px-3.5 py-2.5 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full min-h-[44px] py-2.5 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold disabled:opacity-60"
                  >
                    {busy ? t('جاري الإرسال...', 'Sending OTP...') : t('إرسال رمز التحقق OTP إلى البريد', 'Send Verification OTP')}
                  </button>
                </form>
              )}

              {/* Step 2: Verify OTP */}
              {regStep === 2 && (
                <form onSubmit={handleAutoRegVerifyOtp} className="space-y-3.5">
                  <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono truncate" dir="ltr">
                      {regEmail}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setRegStep(1);
                        setRegOtp('');
                        setStatusMsg(null);
                      }}
                      className="text-teal-700 dark:text-teal-400 hover:underline shrink-0"
                    >
                      {t('تغيير البريد', 'Change Email')}
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t('الخطوة 2: أدخل رمز التحقق المكون من 6 أرقام', 'Step 2: Enter 6-Digit Email OTP Code')}
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={6}
                      value={regOtp}
                      onChange={(e) => setRegOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      dir="ltr"
                      placeholder="000000"
                      className="w-full px-3.5 py-2.5 text-sm font-mono tracking-widest rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="submit"
                      disabled={busy || regOtp.length !== 6}
                      className="flex-1 min-h-[44px] py-2.5 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold disabled:opacity-50"
                    >
                      {busy ? t('جاري التحقق...', 'Verifying...') : t('تأكيد الرمز واستخراج البيانات', 'Verify OTP & Identify Employee')}
                    </button>
                    <button
                      type="button"
                      disabled={busy || regResendCooldown > 0}
                      onClick={() => void handleAutoRegRequestOtp()}
                      className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium disabled:opacity-50"
                    >
                      {regResendCooldown > 0
                        ? t(`إعادة الإرسال (${regResendCooldown}ث)`, `Resend (${regResendCooldown}s)`)
                        : t('إعادة إرسال OTP', 'Resend OTP')}
                    </button>
                  </div>

                  {regAlreadyRegistered && (
                    <button
                      type="button"
                      onClick={() => {
                        setResetChannel('email');
                        setResetTarget(regEmail);
                        setScreen('forgot');
                        setStatusMsg(null);
                      }}
                      className="w-full py-2 px-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 text-xs font-semibold"
                    >
                      {t('الانتقال إلى استعادة الحساب عبر OTP', 'Proceed to Account Recovery via OTP')}
                    </button>
                  )}
                </form>
              )}

              {/* Step 3: Read-Only Official Employee Profile */}
              {regStep === 3 && regOfficialProfile && (
                <div className="space-y-3.5">
                  <div className="p-3.5 rounded-xl border border-teal-200 dark:border-teal-900 bg-teal-50/50 dark:bg-teal-950/25 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-teal-900 dark:text-teal-200">
                        {t('الخطوة 3: البيانات الرسمية المستخرجة من السجل (للقراءة فقط)', 'Step 3: Official Employee Profile (Read-Only)')}
                      </span>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-teal-700 text-white">
                        {regOfficialProfile.employeeNumber}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                      <div className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                        <p className="text-[10px] text-slate-500">{t('الاسم الكامل', 'Full Name')}</p>
                        <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                          {lang === 'ar' ? regOfficialProfile.fullNameAr : regOfficialProfile.fullNameEn}
                        </p>
                      </div>
                      <div className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                        <p className="text-[10px] text-slate-500">{t('الرقم الوظيفي', 'Employee Number')}</p>
                        <p className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5">
                          {regOfficialProfile.employeeNumber}
                        </p>
                      </div>
                      <div className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                        <p className="text-[10px] text-slate-500">{t('الرتبة / الصفة', 'Rank / Designation')}</p>
                        <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                          {lang === 'ar' ? regOfficialProfile.rankAr : regOfficialProfile.rankEn}
                        </p>
                      </div>
                      <div className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                        <p className="text-[10px] text-slate-500">{t('الوحدة أو الإدارة', 'Directorate / Unit')}</p>
                        <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                          {lang === 'ar'
                            ? regOfficialProfile.departmentNameAr
                            : regOfficialProfile.departmentNameEn}
                        </p>
                      </div>
                      <div className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                        <p className="text-[10px] text-slate-500">{t('القسم / الشعبة', 'Section / Unit')}</p>
                        <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                          {lang === 'ar'
                            ? regOfficialProfile.sectionNameAr || regOfficialProfile.unitNameAr
                            : regOfficialProfile.sectionNameEn || regOfficialProfile.unitNameEn}
                        </p>
                      </div>
                      <div className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                        <p className="text-[10px] text-slate-500">{t('موقع العمل والحالة', 'Work Site & Status')}</p>
                        <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                          {(lang === 'ar'
                            ? regOfficialProfile.siteNameAr
                            : regOfficialProfile.siteNameEn) +
                            ' · ' +
                            regOfficialProfile.status}
                        </p>
                      </div>
                    </div>

                    <p className="text-[11px] text-slate-600 dark:text-slate-400">
                      {t(
                        'لا يمكن تعديل البيانات الرسمية يدوياً؛ سيتم ربط الحساب آلياً بهذا السجل بدور (employee) بانتظار اعتماد الإدارة.',
                        'Official fields are locked from user edits and bound automatically with employee role awaiting admin approval.'
                      )}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setRegStep(4);
                      setStatusMsg(null);
                    }}
                    className="w-full min-h-[44px] py-2.5 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold"
                  >
                    {t('البيانات صحيحة — المتابعة لتعيين كلمة المرور', 'Confirm Profile & Set Password')}
                  </button>
                </div>
              )}

              {/* Step 4: Set Password & Confirm */}
              {regStep === 4 && regOfficialProfile && (
                <form onSubmit={handleAutoRegComplete} className="space-y-3.5">
                  <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                      {lang === 'ar' ? regOfficialProfile.fullNameAr : regOfficialProfile.fullNameEn}
                    </span>
                    <span className="font-mono text-slate-500 shrink-0">
                      {regOfficialProfile.employeeNumber}
                    </span>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t('الخطوة 4: كلمة المرور الجديدة (8 أحرف فأكثر)', 'Step 4: Password (min 8 chars)')}
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t('تأكيد كلمة المرور', 'Confirm Password')}
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={regConfirmPassword}
                      onChange={(e) => setRegConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setRegStep(3)}
                      disabled={busy}
                      className="min-h-[44px] px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
                    >
                      {t('السابق', 'Back')}
                    </button>
                    <button
                      type="submit"
                      disabled={busy}
                      className="flex-1 min-h-[44px] py-2.5 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold disabled:opacity-60"
                    >
                      {busy
                        ? t('جاري إنشاء الحساب والربط...', 'Creating & Binding Account...')
                        : t('الخطوة 5: إنشاء الحساب وربطه بالسجل الرسمي', 'Step 5: Create & Link Account')}
                    </button>
                  </div>
                </form>
              )}

              {/* Step 5: Registration Completed & Linked */}
              {regStep === 5 && regCompletedSummary && (
                <div className="p-4 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/25 space-y-3 text-xs">
                  <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-200 font-bold text-sm">
                    <CheckCircle2 className="w-5 h-5 shrink-0" />
                    <span>{t('تم إنشاء الحساب وربطه بالسجل الرسمي بنجاح', 'Account Created & Linked Successfully')}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px] bg-white dark:bg-slate-900 p-3 rounded-lg border border-emerald-200 dark:border-emerald-900">
                    <div>
                      <span className="text-slate-500">{t('الاسم:', 'Name:')}</span>{' '}
                      <span className="font-semibold">{lang === 'ar' ? regCompletedSummary.fullNameAr : regCompletedSummary.fullNameEn}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">{t('الرقم الوظيفي:', 'Emp No:')}</span>{' '}
                      <span className="font-mono font-semibold">{regCompletedSummary.employeeNumber}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">{t('التحقق:', 'Verification:')}</span>{' '}
                      <span className="font-semibold text-emerald-700 dark:text-emerald-300">{t('موثق بالبريد', 'Email Verified')}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">{t('حالة الاعتماد:', 'Status:')}</span>{' '}
                      <span className="font-semibold text-amber-700 dark:text-amber-300">{t('بانتظار موافقة المسؤول', 'Pending Admin Approval')}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const savedEmail = regCompletedSummary.email;
                      resetAutoRegWizard();
                      setFbEmail(savedEmail);
                      setLoginTab('firebase_email');
                      setScreen('login');
                    }}
                    className="w-full min-h-[44px] py-2.5 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold"
                  >
                    {t('العودة إلى صفحة تسجيل الدخول', 'Proceed to Sign In')}
                  </button>
                </div>
              )}
            </motion.div>
          )}

          {screen === 'forgot' && (
            <motion.form
              key="screen-forgot"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              onSubmit={handleResetSubmit}
              className="space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold">{t('استعادة كلمة المرور عبر OTP', 'Password Recovery via OTP')}</h2>
                <button
                  type="button"
                  onClick={() => setScreen('login')}
                  className="text-xs text-slate-600 dark:text-slate-400 hover:underline inline-flex items-center gap-1"
                >
                  {lang === 'ar' ? <ArrowRight className="w-3.5 h-3.5" /> : <ArrowLeft className="w-3.5 h-3.5" />}
                  {t('العودة للدخول', 'Back to Sign In')}
                </button>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t(
                  'تتم الاستعادة دون كشف وجود الحساب، ويتم إنهاء جميع الجلسات النشطة فور التعيين.',
                  'Account existence is never disclosed; all active sessions terminate immediately on reset.'
                )}
              </p>

              <div className="flex gap-2">
                <select
                  value={resetChannel}
                  onChange={(e) => setResetChannel(e.target.value as 'email' | 'whatsapp')}
                  className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="email">Email OTP</option>
                  <option value="whatsapp">WhatsApp OTP</option>
                </select>
                <input
                  type="text"
                  required
                  value={resetTarget}
                  onChange={(e) => setResetTarget(e.target.value)}
                  placeholder={resetChannel === 'email' ? 'k.aldosari@ef3.gov.sa' : '+966501110001'}
                  dir="ltr"
                  className="flex-1 px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <button
                  type="button"
                  onClick={handleSendResetOtp}
                  className="px-3 py-2 rounded-lg border border-teal-700 text-teal-700 dark:text-teal-400 text-xs font-semibold shrink-0"
                >
                  {t('إرسال الرمز', 'Send OTP')}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs mb-1">{t('رمز OTP', 'OTP Code')}</label>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={resetOtp}
                    onChange={(e) => setResetOtp(e.target.value)}
                    dir="ltr"
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs mb-1">{t('كلمة المرور الجديدة', 'New Password')}</label>
                  <input
                    type="password"
                    required
                    value={resetNewPwd}
                    onChange={(e) => setResetNewPwd(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold"
              >
                {t('تحديث كلمة المرور وإنهاء الجلسات', 'Reset Password & Terminate Sessions')}
              </button>
            </motion.form>
          )}
          </AnimatePresence>

          {/* Status Message */}
          <AnimatePresence>
            {statusMsg && (
              <motion.div
                key={statusMsg.text}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.15 }}
                className={`p-3 rounded-lg border text-xs space-y-2 ${
                  statusMsg.ok
                    ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                    : 'border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-300'
                }`}
              >
                <p>{statusMsg.text}</p>
                {!statusMsg.ok &&
                  screen === 'login' &&
                  (statusMsg.text.includes('مقفل') ||
                    statusMsg.text.includes('معطل') ||
                    statusMsg.text.toLowerCase().includes('locked') ||
                    statusMsg.text.toLowerCase().includes('disabled')) && (
                    <button
                      type="button"
                      onClick={() => {
                        setScreen('forgot');
                        setResetChannel('email');
                        setResetTarget(
                          identifier.includes('@')
                            ? identifier
                            : fbEmail || 'k.aldosari@ef3.gov.sa'
                        );
                        setStatusMsg(null);
                      }}
                      className="px-3 py-1.5 rounded-md border border-red-300 dark:border-red-800 bg-white dark:bg-slate-900 text-red-800 dark:text-red-200 font-semibold hover:bg-red-100/60 dark:hover:bg-red-900/40"
                    >
                      {t('فك قفل الحساب واستعادة الوصول عبر OTP', 'Unlock & Recover Account via OTP')}
                    </button>
                  )}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Simulated OTP Delivery Tray for local preview testing */}
          {simulatedOtps.length > 0 && (
            <div className="p-3 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 text-xs space-y-1.5">
              <p className="font-semibold text-amber-900 dark:text-amber-300">
                {t('صندوق محاكاة رسائل OTP (للاختبار المحلي):', 'OTP Delivery Sandbox (Local Testing):')}
              </p>
              {simulatedOtps.slice(0, 2).map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-2 font-mono">
                  <span className="text-amber-800 dark:text-amber-200 truncate">
                    [{item.channel}] {item.target} ({item.purpose})
                  </span>
                  <span className="font-bold text-sm text-amber-950 dark:text-amber-100 select-all">
                    {item.code}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <footer className="max-w-6xl w-full mx-auto text-center text-xs text-slate-500 dark:text-slate-400">
        {t(
          'قوات الطوارئ — الفرقة الثالثة · منظومة الموارد البشرية والحوكمة',
          'Emergency Forces — 3rd Division · HRMS & Governance Platform'
        )}
      </footer>
    </div>
  );
};
