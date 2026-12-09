import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { AuthGate } from './components/AuthGate';
import { FirstTimeOnboardingView } from './components/FirstTimeOnboardingView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { WorkspaceShell } from './components/WorkspaceShell';
import { I18nProvider } from './contexts/I18nContext';
import { FirebaseErrorBoundary } from './firebase/FirebaseErrorBoundary';
import { HrmsProvider, useHrms } from './store/hrmsStore';
import { Language } from './types/hrms';
import { shouldShowFirstTimeOnboarding } from './utils/onboardingHelpers';

const EASE_SETTLE: [number, number, number, number] = [0.16, 1, 0.3, 1];

const AppRouter: React.FC<{
  darkMode: boolean;
  onToggleDark: () => void;
}> = ({ darkMode, onToggleDark }) => {
  const { currentUser } = useHrms();
  const needsFirstTimeOnboarding = shouldShowFirstTimeOnboarding(currentUser);

  return (
    <AnimatePresence mode="wait">
      {!currentUser ? (
        <motion.div
          key="auth-gate"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.18, ease: EASE_SETTLE }}
        >
          <AuthGate darkMode={darkMode} onToggleDark={onToggleDark} />
        </motion.div>
      ) : needsFirstTimeOnboarding ? (
        <motion.div
          key="first-time-onboarding"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.18, ease: EASE_SETTLE }}
        >
          <FirstTimeOnboardingView darkMode={darkMode} onToggleDark={onToggleDark} />
        </motion.div>
      ) : (
        <motion.div
          key="workspace-shell"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.2, ease: EASE_SETTLE }}
        >
          <WorkspaceShell darkMode={darkMode} onToggleDark={onToggleDark} />
        </motion.div>
      )}
    </AnimatePresence>
  );
};

const RootWithI18n: React.FC = () => {
  const { db, updateSettings } = useHrms();
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('ef3_dark_mode') === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem('ef3_dark_mode', darkMode ? '1' : '0');
    } catch {
      // ignore
    }
  }, [darkMode]);

  const handleLanguageSync = (lang: Language) => {
    updateSettings({ defaultLanguage: lang });
  };

  return (
    <MotionConfig reducedMotion="user">
      <I18nProvider initialLang={db.settings.defaultLanguage} onLanguageSync={handleLanguageSync}>
        <AppRouter darkMode={darkMode} onToggleDark={() => setDarkMode((d) => !d)} />
        <OfflineIndicator />
      </I18nProvider>
    </MotionConfig>
  );
};

export default function App() {
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  useEffect(() => {
    const handler = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  return (
    <FirebaseErrorBoundary>
      {quotaExceeded && (
        <div className="sticky top-0 z-50 bg-amber-50 border-b border-amber-200 px-4 py-2 text-sm text-amber-900 flex items-center justify-between gap-2">
          <span>
            Map request limit reached for the current key. Maps functionality is temporarily unavailable.{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-medium"
            >
              Learn how to resolve this
            </a>
          </span>
        </div>
      )}
      <HrmsProvider>
        <RootWithI18n />
      </HrmsProvider>
    </FirebaseErrorBoundary>
  );
}
