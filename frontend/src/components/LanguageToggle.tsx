import { Languages } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';

export function LanguageToggle() {
  const { lang, setLang } = useLanguage();

  return (
    <div
      role="group"
      aria-label="Language selector"
      className="fixed right-4 top-4 z-40 inline-flex items-center gap-1 rounded-full border border-[#4A749C]/30 bg-white/85 p-1 shadow-[0_8px_24px_-10px_rgba(14,116,144,0.22)] ring-1 ring-inset ring-white backdrop-blur-md sm:right-6 sm:top-5"
    >
      <span className="flex h-7 w-7 items-center justify-center rounded-full text-sky-700" aria-hidden="true">
        <Languages className="h-3.5 w-3.5" />
      </span>
      <button
        type="button"
        onClick={() => setLang('en')}
        aria-pressed={lang === 'en'}
        className={`rounded-full px-3 py-1 text-xs font-bold transition ${
          lang === 'en'
            ? 'bg-gradient-to-br from-[#0284C7] to-[#1D4ED8] text-white shadow-sm'
            : 'text-slate-600 hover:bg-sky-50 hover:text-sky-900'
        }`}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => setLang('hi')}
        aria-pressed={lang === 'hi'}
        className={`font-hindi rounded-full px-3 py-1 text-xs font-bold transition ${
          lang === 'hi'
            ? 'bg-gradient-to-br from-[#0284C7] to-[#1D4ED8] text-white shadow-sm'
            : 'text-slate-600 hover:bg-sky-50 hover:text-sky-900'
        }`}
      >
        हिंदी
      </button>
    </div>
  );
}
