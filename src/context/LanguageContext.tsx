import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export type AppLang = 'en' | 'ar';

interface LanguageContextValue {
  lang: AppLang;
  isEn: boolean;
  dir: 'ltr' | 'rtl';
  setLang: (lang: AppLang) => void;
  toggleLang: () => void;
  t: (en: string, ar: string) => string;
}

const LanguageContext = createContext<LanguageContextValue | undefined>(undefined);

const STORAGE_KEY = 'egx_app_lang';

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<AppLang>(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved === 'ar' || saved === 'en' ? saved : 'en';
  });

  const setLang = (next: AppLang) => {
    setLangState(next);
    localStorage.setItem(STORAGE_KEY, next);
  };

  const toggleLang = () => setLang(lang === 'en' ? 'ar' : 'en');

  const dir: 'ltr' | 'rtl' = lang === 'en' ? 'ltr' : 'rtl';
  const isEn = lang === 'en';
  const t = (en: string, ar: string) => (isEn ? en : ar);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
  }, [lang, dir]);

  return (
    <LanguageContext.Provider value={{ lang, isEn, dir, setLang, toggleLang, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLang() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLang must be used inside LanguageProvider');
  return ctx;
}
