import { Languages, Square, Volume2, VolumeX } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { useVoice } from '../i18n/VoiceContext';

export function LanguageToggle() {
  const { lang, setLang, t } = useLanguage();
  const { isSupported, hoverReadEnabled, isSpeaking, toggleHoverRead, stop } = useVoice();

  return (
    <div
      data-no-speak="true"
      className="fixed right-4 top-4 z-40 flex items-center gap-2 sm:right-6 sm:top-5"
    >
      {/* Opt-in Hover-to-Read Voice Assist Toggle */}
      {isSupported && (
        <div className="inline-flex items-center gap-1 rounded-full border border-[#4A749C]/30 bg-white/85 p-1 shadow-[0_8px_24px_-10px_rgba(14,116,144,0.22)] ring-1 ring-inset ring-white backdrop-blur-md">
          <button
            type="button"
            onClick={toggleHoverRead}
            aria-pressed={hoverReadEnabled}
            title={t(
              'Hover-to-read voice assist — pause cursor over any text to hear it aloud (Esc to stop)',
              'होवर-टू-रीड आवाज़ सहायता — किसी भी टेक्स्ट पर कर्सर रोककर सुनें (रोकने के लिए Esc दबाएं)'
            )}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold transition ${
              hoverReadEnabled
                ? 'bg-gradient-to-br from-[#0284C7] to-[#1D4ED8] text-white shadow-sm'
                : 'text-slate-600 hover:bg-sky-50 hover:text-sky-900'
            }`}
          >
            {hoverReadEnabled ? (
              <Volume2 className={`h-3.5 w-3.5 ${isSpeaking ? 'animate-pulse' : ''}`} />
            ) : (
              <VolumeX className="h-3.5 w-3.5 text-sky-700" />
            )}
            <span className="hidden sm:inline">
              {hoverReadEnabled ? t('Voice On', 'आवाज़ चालू') : t('Voice', 'आवाज़')}
            </span>
          </button>

          {isSpeaking && (
            <button
              type="button"
              onClick={stop}
              aria-label={t('Stop speaking', 'आवाज़ रोकें')}
              title={t('Stop speaking (Esc)', 'आवाज़ रोकें (Esc)')}
              className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-rose-50 text-rose-600 transition hover:bg-rose-100"
            >
              <Square className="h-3 w-3 fill-current" />
            </button>
          )}
        </div>
      )}

      {/* Language Switcher Pill */}
      <div
        role="group"
        aria-label={t('Language selector', 'भाषा चुनें')}
        className="inline-flex items-center gap-1 rounded-full border border-[#4A749C]/30 bg-white/85 p-1 shadow-[0_8px_24px_-10px_rgba(14,116,144,0.22)] ring-1 ring-inset ring-white backdrop-blur-md"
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
    </div>
  );
}
