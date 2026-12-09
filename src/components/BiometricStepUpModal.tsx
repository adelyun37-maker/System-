import React, { useEffect, useState } from 'react';
import { Fingerprint, Lock, ShieldCheck, Smartphone, X } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { useHrms } from '../store/hrmsStore';
import { checkPlatformBiometricAvailable } from '../utils/biometricAuth';

export const BiometricStepUpModal: React.FC = () => {
  const { t, lang } = useI18n();
  const {
    db,
    currentUser,
    currentEmployee,
    pendingBiometricChallenge,
    completeBiometricStepUpChallenge,
    cancelBiometricStepUpChallenge,
  } = useHrms();

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [needsFallbackConsent, setNeedsFallbackConsent] = useState(false);
  const [platformReady, setPlatformReady] = useState<boolean | null>(null);
  const [selectedCredId, setSelectedCredId] = useState<string>('');

  const myCreds = (db.biometricCredentials || []).filter(
    (c) => c.userId === currentUser?.id && c.isActive
  );

  useEffect(() => {
    if (!pendingBiometricChallenge) {
      setBusy(false);
      setErrorMsg(null);
      setNeedsFallbackConsent(false);
      return;
    }
    setErrorMsg(null);
    setNeedsFallbackConsent(false);
    setSelectedCredId(myCreds[0]?.id || '');
    checkPlatformBiometricAvailable()
      .then((ok) => setPlatformReady(ok))
      .catch(() => setPlatformReady(false));
  }, [pendingBiometricChallenge, myCreds.length]);

  if (!pendingBiometricChallenge || !currentUser) return null;

  const ttlMinutes = Math.max(1, Math.min(60, db.settings.biometricStepUpTtlMinutes ?? 5));

  const handleVerifyOrEnroll = async (allowFallback = false) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await completeBiometricStepUpChallenge({
        preferredRecordId: selectedCredId || undefined,
        enrollIfMissing: myCreds.length === 0,
        allowSimulatedFallback: allowFallback,
      });
      if (!res.ok) {
        setErrorMsg(t(res.messageAr, res.messageEn));
        if (res.needsFallbackConsent) {
          setNeedsFallbackConsent(true);
        }
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="biometric-stepup-title"
    >
      <div className="max-w-md w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 bg-slate-900 dark:bg-slate-950 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-teal-600/20 border border-teal-500/40 text-teal-300 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 id="biometric-stepup-title" className="text-sm font-bold truncate">
                {t('طبقة التحقق البيومتري الإضافية', 'Biometric Step-Up Security Layer')}
              </h3>
              <p className="text-[11px] text-slate-300 truncate">
                WebAuthn · {t(`صلاحية الفتح: ${ttlMinutes} دقائق`, `Session elevation: ${ttlMinutes} min`)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={cancelBiometricStepUpChallenge}
            disabled={busy}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            aria-label={t('إغلاق', 'Close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Sensitive Action Summary */}
          <div className="p-3.5 rounded-lg border border-amber-200 dark:border-amber-900/70 bg-amber-50/70 dark:bg-amber-950/25 space-y-1">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-200">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>
                {lang === 'ar'
                  ? pendingBiometricChallenge.titleAr
                  : pendingBiometricChallenge.titleEn}
              </span>
            </div>
            <p className="text-xs text-amber-800/90 dark:text-amber-300/90 leading-relaxed">
              {lang === 'ar'
                ? pendingBiometricChallenge.descriptionAr
                : pendingBiometricChallenge.descriptionEn}
            </p>
          </div>

          {/* Authenticated Operator Info */}
          <div className="flex items-center justify-between text-xs px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <span className="text-slate-500">{t('المنفذ الحالي:', 'Operator:')}</span>
            <span className="font-semibold text-slate-900 dark:text-white truncate max-w-[230px]">
              {currentEmployee
                ? lang === 'ar'
                  ? currentEmployee.fullNameAr
                  : currentEmployee.fullNameEn
                : currentUser.username}
            </span>
          </div>

          {/* Hardware Readiness & Credential Selection */}
          {myCreds.length > 0 ? (
            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                {t('مفتاح البصمة المعتمد على الجهاز', 'Enrolled Device Biometric Key')}
              </label>
              <select
                value={selectedCredId}
                onChange={(e) => setSelectedCredId(e.target.value)}
                disabled={busy}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {myCreds.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.deviceLabel} (
                    {c.mode === 'webauthn_platform'
                      ? 'WebAuthn Platform'
                      : t('معاينة محلية', 'Preview Passkey')}
                    )
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs text-slate-600 dark:text-slate-300 flex items-start gap-2.5">
              <Smartphone className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">
                  {t('لم يتم ربط بصمة جهاز لهذا الحساب بعد', 'No device biometric bound yet')}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {platformReady
                    ? t(
                        'سيقوم النظام بربط بصمة هذا الجهاز (WebAuthn) والتحقق منها مباشرة للمتابعة.',
                        'The system will enroll and verify your device biometric sensor (WebAuthn) to proceed.'
                      )
                    : t(
                        'مستشعر WebAuthn الأصلي غير متاح أو مقيد؛ يمكنك المحاولة أو تفعيل مفتاح المعاينة المحلية.',
                        'Hardware WebAuthn is restricted or unavailable; retry hardware check or enable preview passkey.'
                      )}
                </p>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          <div className="space-y-2 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => handleVerifyOrEnroll(false)}
              className="w-full min-h-[42px] px-4 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold inline-flex items-center justify-center gap-2 disabled:opacity-60 transition-colors"
            >
              <Fingerprint className="w-4 h-4 shrink-0" />
              {busy
                ? t('جاري التحقق عبر المستشعر الحيوي...', 'Verifying device biometric...')
                : myCreds.length > 0
                ? t('التحقق بالبصمة / Face ID للمتابعة', 'Verify Biometric to Proceed')
                : t('ربط البصمة والتحقق الآن', 'Enroll & Verify Biometric')}
            </button>

            {needsFallbackConsent && (
              <button
                type="button"
                disabled={busy}
                onClick={() => handleVerifyOrEnroll(true)}
                className="w-full min-h-[40px] px-4 py-2 rounded-lg border border-amber-400 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 hover:bg-amber-100 dark:hover:bg-amber-900/40 text-amber-900 dark:text-amber-200 text-xs font-semibold disabled:opacity-60"
              >
                {t('تفعيل بصمة المعاينة المحلية والمتابعة', 'Enable Preview Biometric & Proceed')}
              </button>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={cancelBiometricStepUpChallenge}
              className="w-full py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {t('إلغاء العملية', 'Cancel')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
