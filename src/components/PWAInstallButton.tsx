import React, { useState } from 'react';
import { Download, Smartphone } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { t } = useI18n();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="min-h-[40px] px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-teal-700 hover:bg-slate-800 dark:hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5" />
        {compact ? t('تثبيت', 'Install') : t('تثبيت كتطبيق أندرويد', 'Install Android App')}
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
      >
        <Smartphone className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
        {compact ? t('تطبيق الجوال', 'Mobile App') : t('تثبيت التطبيق (Android / iOS)', 'Install App (Android / iOS)')}
      </button>

      {showGuide && (
        <div
          onClick={() => setShowGuide(false)}
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-sm w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3"
          >
            <div className="flex items-center gap-2">
              <Smartphone className="w-5 h-5 text-teal-700 dark:text-teal-400" />
              <h3 className="text-sm font-bold">
                {t('تثبيت تطبيق قوات الطوارئ على الجوال', 'Install Emergency Forces Mobile App')}
              </h3>
            </div>
            {isIOS ? (
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {t(
                  '1. اضغط على زر المشاركة (Share) في Safari. 2. اختر "إضافة إلى الشاشة الرئيسية" (Add to Home Screen).',
                  '1. Tap Share in Safari toolbar. 2. Select "Add to Home Screen".'
                )}
              </p>
            ) : (
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {t(
                  'على أندرويد (Chrome): افتح قائمة المتصفح (⋮) واختر "تثبيت التطبيق" أو "الإضافة إلى الشاشة الرئيسية" لتشغيله كتطبيق أندرويد مستقل، أو استخدم capacitor.config.ts لتصدير حزمة APK.',
                  'On Android Chrome: open browser menu (⋮) and tap "Install app" / "Add to Home screen" for standalone app mode, or build an APK via capacitor.config.ts.'
                )}
              </p>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2.5 rounded-xl bg-teal-700 text-white text-xs font-semibold"
            >
              {t('إغلاق', 'Close')}
            </button>
          </div>
        </div>
      )}
    </>
  );
};
