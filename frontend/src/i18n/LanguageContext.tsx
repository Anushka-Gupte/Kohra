import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

export type Language = 'en' | 'hi';

interface LanguageContextValue {
  lang: Language;
  isHi: boolean;
  setLang: (next: Language) => void;
  t: (en: string, hi: string) => string;
}

const STORAGE_KEY = 'kohra_lang';

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'en',
  isHi: false,
  setLang: () => {},
  t: (en) => en,
});

function readInitialLang(): Language {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'hi' || saved === 'en') return saved;
  } catch {
    // Ignore storage restriction
  }
  return 'en';
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Language>(readInitialLang);

  const setLang = useCallback((next: Language) => {
    setLangState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage restriction
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const value = useMemo<LanguageContextValue>(
    () => ({
      lang,
      isHi: lang === 'hi',
      setLang,
      t: (en: string, hi: string) => (lang === 'hi' ? hi : en),
    }),
    [lang, setLang]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}
