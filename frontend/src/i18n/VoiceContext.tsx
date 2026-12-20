import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useLanguage, type Language as Lang } from './LanguageContext';

export type SpeakingSource = 'summary' | 'hover' | 'confirm' | null;

interface VoiceContextValue {
  isSupported: boolean;
  hoverReadEnabled: boolean;
  isSpeaking: boolean;
  speakingSource: SpeakingSource;
  toggleHoverRead: () => void;
  speakSummary: (text: string) => void;
  stop: () => void;
}

const VoiceContext = createContext<VoiceContextValue | null>(null);

const HOVER_STORAGE_KEY = 'kohra_hover_read';
const DWELL_DELAY_MS = 280;
const READABLE_SELECTOR =
  '[data-speak], h1, h2, h3, h4, p, li, button, a, label, [role="button"], select, input';

function getSynth(): SpeechSynthesis | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return null;
  }
  return window.speechSynthesis;
}

function pickVoice(voices: SpeechSynthesisVoice[], lang: Lang): SpeechSynthesisVoice | null {
  if (!voices.length) return null;

  if (lang === 'hi') {
    const preferredHi = [
      (v: SpeechSynthesisVoice) => /hi[-_]in/i.test(v.lang) && /google|swara|madhur|natural/i.test(v.name),
      (v: SpeechSynthesisVoice) => /hi[-_]in/i.test(v.lang),
      (v: SpeechSynthesisVoice) => /^hi\b/i.test(v.lang),
    ];
    for (const test of preferredHi) {
      const match = voices.find(test);
      if (match) return match;
    }
    return null;
  }

  const preferredEn = [
    (v: SpeechSynthesisVoice) => /en[-_]in/i.test(v.lang) && /google|neerja|prabhat|natural/i.test(v.name),
    (v: SpeechSynthesisVoice) => /en[-_]in/i.test(v.lang),
    (v: SpeechSynthesisVoice) => /en[-_](gb|us)/i.test(v.lang) && /google|natural|aria|jenny/i.test(v.name),
    (v: SpeechSynthesisVoice) => /^en\b/i.test(v.lang),
  ];
  for (const test of preferredEn) {
    const match = voices.find(test);
    if (match) return match;
  }
  return null;
}

const MONTH_MAP: Record<string, string> = {
  Jan: 'January',
  Feb: 'February',
  Mar: 'March',
  Apr: 'April',
  Jun: 'June',
  Jul: 'July',
  Aug: 'August',
  Sep: 'September',
  Oct: 'October',
  Nov: 'November',
  Dec: 'December',
};

const WEEKDAY_MAP: Record<string, string> = {
  Mon: 'Monday',
  Tue: 'Tuesday',
  Wed: 'Wednesday',
  Thu: 'Thursday',
  Fri: 'Friday',
  Sat: 'Saturday',
  Sun: 'Sunday',
};

function expandEnglishSpeech(text: string): string {
  return (
    text
      // Everyday abbreviations
      .replace(/\be\.g\.?(?=\s|,|$)/gi, 'for example')
      .replace(/\bi\.e\.?(?=\s|,|$)/gi, 'that is')
      .replace(/\bvs\.?(?=\s|$)/gi, 'versus')
      .replace(/\bapprox\.?(?=\s|$)/gi, 'approximately')
      .replace(/\bDr\.(?=\s)/g, 'Doctor')
      .replace(/\bPt\.(?=\s)/g, 'Pandit')
      // Indian Railways & station abbreviations
      .replace(/\bJn\.?(?=\s|,|\)|$)/gi, 'Junction')
      .replace(/\bCantt\.?(?=\s|,|\)|$)/gi, 'Cantonment')
      .replace(/\bTerm\.?(?=\s|,|\)|$)/gi, 'Terminal')
      .replace(/\bTrm\.?(?=\s|,|\)|$)/gi, 'Terminal')
      .replace(/\bCtrl\.?(?=\s|,|\)|$)/gi, 'Central')
      .replace(/\bStn\.?(?=\s|,|\)|$)/gi, 'Station')
      .replace(/\bSF\b/g, 'Superfast')
      .replace(/\bExp\.?(?=\s|,|\)|$)/g, 'Express')
      .replace(/\bDep\.?(?=\s)/g, 'Departure')
      .replace(/\bArr\.?(?=\s)/g, 'Arrival')
      // Durations & units (e.g. 2h 15m, 1h, 45 min, 180m)
      .replace(/\b(\d+)\s*h\s*(\d+)\s*m\b/gi, (_, h: string, m: string) => {
        const hUnit = Number(h) === 1 ? 'hour' : 'hours';
        const mUnit = Number(m) === 1 ? 'minute' : 'minutes';
        return `${h} ${hUnit} ${m} ${mUnit}`;
      })
      .replace(/\b(\d+)\s*h\b/gi, (_, h: string) => `${h} ${Number(h) === 1 ? 'hour' : 'hours'}`)
      .replace(/\b(\d+)\s*hrs?\b/gi, (_, h: string) => `${h} ${Number(h) === 1 ? 'hour' : 'hours'}`)
      .replace(/\b(\d+)\s*mins?\b/gi, (_, m: string) => `${m} ${Number(m) === 1 ? 'minute' : 'minutes'}`)
      .replace(/\b(\d+)\s*m\b/g, (_, d: string) => `${d} meters`)
      .replace(/\b(\d+)\s*km\b/gi, (_, d: string) => `${d} kilometers`)
      // Short weekdays & months next to dates (e.g. Mon, 21 Dec)
      .replace(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)(?=,|\s+\d)/g, (w) => WEEKDAY_MAP[w] ?? w)
      .replace(
        /\b(\d{1,2})\s+(Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/g,
        (_, day: string, mon: string) => `${day} ${MONTH_MAP[mon] ?? mon}`
      )
      // Pronounce 5-digit Indian Railways train numbers digit-by-digit
      .replace(/\b([012]\d{4})\b(?!\s*(?:meters|kilometers|m|km))/g, (_, num: string) =>
        num.split('').join(' ')
      )
  );
}

function expandHindiSpeech(text: string): string {
  return text
    .replace(/जं\./g, 'जंक्शन')
    .replace(/पं\./g, 'पंडित')
    .replace(/डॉ\./g, 'डॉक्टर')
    .replace(/\b(\d+)\s*घं\s*(\d+)\s*मि\b/g, '$1 घंटे $2 मिनट')
    .replace(/\b(\d+)\s*m\b/g, '$1 मीटर')
    .replace(/\b([012]\d{4})\b(?!\s*(?:मीटर|m|km))/g, (_, num: string) => num.split('').join(' '));
}

function cleanSpokenText(raw: string, lang: Lang): string {
  const arrowWord = lang === 'hi' ? ' से ' : ' to ';
  const base = raw
    .replace(/\u00a0/g, ' ')
    .replace(/[→➔➜]|->/g, arrowWord)
    .replace(/[·•|]/g, ', ')
    .replace(/~/g, lang === 'hi' ? 'लगभग ' : 'about ')
    .replace(/\s+/g, ' ')
    .trim();
  const expanded = lang === 'hi' ? expandHindiSpeech(base) : expandEnglishSpeech(base);
  return expanded.replace(/\s+/g, ' ').trim();
}

function extractReadableText(el: HTMLElement, lang: Lang): string {
  const explicit = el.getAttribute('data-speak');
  if (explicit) return cleanSpokenText(explicit, lang);

  if (el instanceof HTMLInputElement) {
    const label = el.getAttribute('aria-label') || el.placeholder || el.value;
    return cleanSpokenText(label || '', lang);
  }

  if (el instanceof HTMLSelectElement) {
    const selected = el.options[el.selectedIndex]?.text || el.getAttribute('aria-label') || '';
    return cleanSpokenText(selected, lang);
  }

  const aria = el.getAttribute('aria-label');
  const inner = (el.innerText || el.textContent || '').trim();
  const candidate = inner || aria || '';
  const cleaned = cleanSpokenText(candidate, lang);

  // Skip overly broad containers or tiny single-character icons
  if (cleaned.length < 2 || cleaned.length > 260) return '';
  if (/^[\d\s.,:%+-]+$/.test(cleaned) && cleaned.length <= 3) return '';
  return cleaned;
}

export function VoiceProvider({ children }: { children: ReactNode }) {
  const { lang } = useLanguage();
  const isSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  const [hoverReadEnabled, setHoverReadEnabled] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(HOVER_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [speakingSource, setSpeakingSource] = useState<SpeakingSource>(null);

  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const activeElRef = useRef<HTMLElement | null>(null);
  const dwellTimerRef = useRef<number | null>(null);
  const speakDelayRef = useRef<number | null>(null);
  const lastHoverElRef = useRef<HTMLElement | null>(null);
  const lastSpokenTextRef = useRef<string>('');
  const lastSpokenAtRef = useRef<number>(0);
  const sourceRef = useRef<SpeakingSource>(null);
  const utteranceIdRef = useRef<number>(0);

  sourceRef.current = speakingSource;

  const clearHighlight = useCallback(() => {
    if (activeElRef.current) {
      activeElRef.current.classList.remove('kohra-voice-reading');
      activeElRef.current = null;
    }
  }, []);

  const stop = useCallback(() => {
    if (dwellTimerRef.current !== null) {
      window.clearTimeout(dwellTimerRef.current);
      dwellTimerRef.current = null;
    }
    if (speakDelayRef.current !== null) {
      window.clearTimeout(speakDelayRef.current);
      speakDelayRef.current = null;
    }
    utteranceIdRef.current += 1;
    clearHighlight();
    setSpeakingSource(null);
    const synth = getSynth();
    if (synth && (synth.speaking || synth.pending)) {
      synth.cancel();
    }
  }, [clearHighlight]);

  // Load browser speech voices (handles async Chrome/Edge voiceschanged)
  useEffect(() => {
    const synth = getSynth();
    if (!synth) return;

    const loadVoices = () => {
      voicesRef.current = synth.getVoices();
    };
    loadVoices();
    synth.addEventListener?.('voiceschanged', loadVoices);
    return () => {
      synth.removeEventListener?.('voiceschanged', loadVoices);
    };
  }, []);

  const speakInternal = useCallback(
    (
      text: string,
      source: Exclude<SpeakingSource, null>,
      highlightEl?: HTMLElement | null,
      overrideLang?: Lang
    ) => {
      const synth = getSynth();
      const targetLang = overrideLang ?? lang;
      const cleaned = cleanSpokenText(text, targetLang);
      if (!synth || !cleaned) return;

      if (speakDelayRef.current !== null) {
        window.clearTimeout(speakDelayRef.current);
        speakDelayRef.current = null;
      }

      clearHighlight();
      const myId = ++utteranceIdRef.current;

      const startSpeaking = () => {
        if (myId !== utteranceIdRef.current) return;
        const voices = voicesRef.current.length ? voicesRef.current : synth.getVoices();
        const voice = pickVoice(voices, targetLang);

        const utterance = new SpeechSynthesisUtterance(cleaned);
        utterance.lang = voice?.lang || (targetLang === 'hi' ? 'hi-IN' : 'en-IN');
        if (voice) utterance.voice = voice;
        utterance.rate = targetLang === 'hi' ? 0.94 : 0.86;
        utterance.pitch = 1.0;

        utterance.onstart = () => {
          if (myId !== utteranceIdRef.current) return;
          setSpeakingSource(source);
          if (highlightEl) {
            highlightEl.classList.add('kohra-voice-reading');
            activeElRef.current = highlightEl;
          }
        };

        const finish = () => {
          if (myId !== utteranceIdRef.current) return;
          clearHighlight();
          setSpeakingSource(null);
        };
        utterance.onend = finish;
        utterance.onerror = finish;

        setSpeakingSource(source);
        if (highlightEl) {
          highlightEl.classList.add('kohra-voice-reading');
          activeElRef.current = highlightEl;
        }
        synth.speak(utterance);
      };

      if (synth.speaking || synth.pending) {
        synth.cancel();
        speakDelayRef.current = window.setTimeout(startSpeaking, 25);
      } else {
        startSpeaking();
      }
    },
    [clearHighlight, lang]
  );

  const speakSummary = useCallback(
    (text: string) => {
      if (sourceRef.current === 'summary') {
        stop();
        return;
      }
      speakInternal(text, 'summary');
    },
    [speakInternal, stop]
  );

  const toggleHoverRead = useCallback(() => {
    setHoverReadEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(HOVER_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage restrictions
      }
      if (!next) {
        stop();
      } else {
        const confirmText =
          lang === 'hi'
            ? 'आवाज़ सहायता चालू है। किसी भी भाग पर कर्सर रोकें।'
            : 'Hover to read is on. Pause over any section to hear it.';
        speakInternal(confirmText, 'confirm');
      }
      return next;
    });
  }, [lang, speakInternal, stop]);

  // Stop speech whenever language switches or component unmounts
  useEffect(() => {
    stop();
  }, [lang, stop]);

  // Esc key immediately stops any active voice playback
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && sourceRef.current !== null) {
        stop();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stop]);

  // Global dwell-based Hover-to-Read & Focus-to-Read listener
  useEffect(() => {
    if (!isSupported || !hoverReadEnabled) {
      lastHoverElRef.current = null;
      return;
    }

    const scheduleSpeakForTarget = (rawTarget: EventTarget | null, immediate = false) => {
      if (sourceRef.current === 'summary') return;
      if (!(rawTarget instanceof Element)) return;
      if (rawTarget.closest('[data-no-speak]')) return;

      const candidate = rawTarget.closest(READABLE_SELECTOR);
      if (!(candidate instanceof HTMLElement)) return;
      if (candidate.closest('[data-no-speak]')) return;

      if (candidate === lastHoverElRef.current && !immediate) return;
      lastHoverElRef.current = candidate;

      if (dwellTimerRef.current !== null) {
        window.clearTimeout(dwellTimerRef.current);
        dwellTimerRef.current = null;
      }

      const run = () => {
        if (sourceRef.current === 'summary') return;
        const text = extractReadableText(candidate, lang);
        if (!text) return;
        const now = Date.now();
        if (text === lastSpokenTextRef.current && now - lastSpokenAtRef.current < 1600) {
          return;
        }
        lastSpokenTextRef.current = text;
        lastSpokenAtRef.current = now;
        speakInternal(text, 'hover', candidate);
      };

      if (immediate) {
        run();
      } else {
        dwellTimerRef.current = window.setTimeout(run, DWELL_DELAY_MS);
      }
    };

    const handlePointerOver = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      scheduleSpeakForTarget(e.target, false);
    };

    const handlePointerOut = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      if (lastHoverElRef.current && e.target instanceof Node && lastHoverElRef.current.contains(e.target)) {
        const next = e.relatedTarget;
        if (!(next instanceof Node) || !lastHoverElRef.current.contains(next)) {
          if (dwellTimerRef.current !== null) {
            window.clearTimeout(dwellTimerRef.current);
            dwellTimerRef.current = null;
          }
          lastHoverElRef.current = null;
        }
      }
    };

    const handleFocusIn = (e: FocusEvent) => {
      scheduleSpeakForTarget(e.target, true);
    };

    document.addEventListener('pointerover', handlePointerOver, true);
    document.addEventListener('pointerout', handlePointerOut, true);
    document.addEventListener('focusin', handleFocusIn, true);

    return () => {
      document.removeEventListener('pointerover', handlePointerOver, true);
      document.removeEventListener('pointerout', handlePointerOut, true);
      document.removeEventListener('focusin', handleFocusIn, true);
      if (dwellTimerRef.current !== null) {
        window.clearTimeout(dwellTimerRef.current);
        dwellTimerRef.current = null;
      }
    };
  }, [hoverReadEnabled, isSupported, lang, speakInternal]);

  const value = useMemo<VoiceContextValue>(
    () => ({
      isSupported,
      hoverReadEnabled,
      isSpeaking: speakingSource !== null,
      speakingSource,
      toggleHoverRead,
      speakSummary,
      stop,
    }),
    [hoverReadEnabled, isSupported, speakSummary, speakingSource, stop, toggleHoverRead]
  );

  return <VoiceContext.Provider value={value}>{children}</VoiceContext.Provider>;
}

export function useVoice(): VoiceContextValue {
  const ctx = useContext(VoiceContext);
  if (!ctx) {
    throw new Error('useVoice must be used inside VoiceProvider');
  }
  return ctx;
}
