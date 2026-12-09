import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { Language } from '../types/hrms';

interface I18nContextValue {
  lang: Language;
  dir: 'rtl' | 'ltr';
  setLang: (lang: Language) => void;
  toggleLang: () => void;
  t: (ar: string, en: string) => string;
  pick: <T extends string>(ar: T, en: T) => T;
}

const I18nContext = createContext<I18nContextValue | null>(null);

const STORAGE_KEY = 'app_language';

export const I18nProvider: React.FC<{
  initialLang?: Language;
  onLanguageSync?: (lang: Language) => void;
  children: React.ReactNode;
}> = ({ initialLang, onLanguageSync, children }) => {
  const [lang, setLangState] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'ar' || saved === 'en') return saved;
    } catch {
      // ignore storage errors
    }
    return initialLang || 'ar';
  });

  const dir: 'rtl' | 'ltr' = lang === 'ar' ? 'rtl' : 'ltr';

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
    document.title =
      lang === 'ar'
        ? 'قوات الطوارئ — الفرقة الثالثة | نظام الموارد البشرية'
        : 'Emergency Forces — 3rd Division | HRMS';
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // ignore
    }
  }, [lang, dir]);

  const setLang = useCallback(
    (next: Language) => {
      setLangState(next);
      onLanguageSync?.(next);
    },
    [onLanguageSync]
  );

  const toggleLang = useCallback(() => {
    setLang(lang === 'ar' ? 'en' : 'ar');
  }, [lang, setLang]);

  const t = useCallback((ar: string, en: string) => (lang === 'ar' ? ar : en), [lang]);
  const pick = useCallback(<T extends string>(ar: T, en: T): T => (lang === 'ar' ? ar : en), [lang]);

  return (
    <I18nContext.Provider value={{ lang, dir, setLang, toggleLang, t, pick }}>
      {children}
    </I18nContext.Provider>
  );
};

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used within I18nProvider');
  }
  return ctx;
}
