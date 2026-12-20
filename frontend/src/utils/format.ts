import type { Language } from '../i18n/LanguageContext';
import { STATION_HINDI_NAMES } from '../i18n/stationHindi';
import type { AlternativeOption, Station } from '../types';

const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_HI = ['जन', 'फर', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुल', 'अग', 'सित', 'अक्टू', 'नव', 'दिस'];
const DAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAYS_HI = ['रवि', 'सोम', 'मंगल', 'बुध', 'गुरु', 'शुक्र', 'शनि'];

const CORRIDOR_SHORT_NAMES: Record<string, string> = {
  'DEL-HWH': 'Delhi – Prayagraj',
  'DEL-GKP': 'Delhi – Lucknow',
  'DEL-ASR': 'Delhi – Amritsar',
  'DEL-BPL': 'Delhi – Bhopal',
};

export function friendlyCorridorName(corridorId: string): string {
  return CORRIDOR_SHORT_NAMES[corridorId] ?? corridorId;
}

export function stationName(
  code: string,
  stationsByCode: Record<string, Station>,
  lang: Language = 'en'
): string {
  const upper = code.trim().toUpperCase();
  if (lang === 'hi' && STATION_HINDI_NAMES[upper]) {
    return STATION_HINDI_NAMES[upper];
  }
  const st = stationsByCode[code] || stationsByCode[upper];
  if (!st) return code;
  return st.name.replace(/\s+Junction$/i, '').replace(/\s+Central$/i, '');
}

export function stationFullLabel(
  code: string,
  stationsByCode: Record<string, Station>,
  lang: Language = 'en'
): string {
  const upper = code.trim().toUpperCase();
  if (lang === 'hi' && STATION_HINDI_NAMES[upper]) {
    return `${STATION_HINDI_NAMES[upper]} (${upper})`;
  }
  const st = stationsByCode[code] || stationsByCode[upper];
  if (!st) return code;
  return `${st.name} (${st.code})`;
}

export function formatClockTime(iso: string | null | undefined, lang: Language = 'en'): string {
  if (!iso) return '--:--';
  const match = iso.match(/(\d{2}):(\d{2})/);
  if (!match) return iso;
  const rawHour = parseInt(match[1], 10);
  const minute = match[2];
  const hour12 = rawHour % 12 || 12;
  if (lang === 'hi') {
    const period = rawHour < 12 ? 'सुबह' : rawHour < 17 ? 'दोपहर' : rawHour < 20 ? 'शाम' : 'रात';
    return `${period} ${hour12}:${minute}`;
  }
  const suffix = rawHour >= 12 ? 'PM' : 'AM';
  return `${hour12}:${minute} ${suffix}`;
}

export function formatFriendlyDateTime(
  iso: string | null | undefined,
  lang: Language = 'en'
): string {
  if (!iso) return '--';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return formatClockTime(iso, lang);
  const day = (lang === 'hi' ? DAYS_HI : DAYS_EN)[dt.getDay()];
  const dateNum = dt.getDate();
  const mon = (lang === 'hi' ? MONTHS_HI : MONTHS_EN)[dt.getMonth()];
  return `${formatClockTime(iso, lang)} · ${day}, ${dateNum} ${mon}`;
}

export function formatDuration(
  minutes: number | null | undefined,
  lang: Language = 'en'
): string {
  if (minutes === null || minutes === undefined) {
    return lang === 'hi' ? 'कम देरी' : 'Minimal delay';
  }
  const rounded = Math.max(0, Math.round(minutes));
  if (rounded < 10) return lang === 'hi' ? 'समय पर' : 'On time';
  return formatMinutesExact(rounded, lang);
}

export function formatMinutesExact(minutes: number, lang: Language = 'en'): string {
  const rounded = Math.max(0, Math.round(minutes));
  const hrs = Math.floor(rounded / 60);
  const mins = rounded % 60;
  if (lang === 'hi') {
    if (hrs === 0) return `${mins} मिनट`;
    if (mins === 0) return `${hrs} घंटे`;
    return `${hrs} घं ${mins} मि`;
  }
  if (hrs === 0) return `${mins} min`;
  if (mins === 0) return `${hrs} hr`;
  return `${hrs}h ${mins}m`;
}

export function friendlyFogLabel(
  visibilityM: number,
  lang: Language = 'en'
): {
  label: string;
  tone: 'severe' | 'moderate' | 'clear';
} {
  if (visibilityM <= 180) {
    return { label: lang === 'hi' ? 'घना कोहरा' : 'Dense Fog', tone: 'severe' };
  }
  if (visibilityM <= 550) {
    return { label: lang === 'hi' ? 'मध्यम कोहरा' : 'Moderate Fog', tone: 'moderate' };
  }
  if (visibilityM <= 1200) {
    return { label: lang === 'hi' ? 'हल्की धुंध' : 'Light Mist', tone: 'moderate' };
  }
  return { label: lang === 'hi' ? 'साफ़ मौसम' : 'Clear', tone: 'clear' };
}

export function friendlyFactorTitle(rawName: string, lang: Language = 'en'): string {
  const lower = rawName.toLowerCase();
  if (lower.includes('rake') || lower.includes('turnaround')) {
    return lang === 'hi' ? 'पिछली ट्रेन की देरी' : 'Previous train running late';
  }
  if (lower.includes('fog') || lower.includes('weather')) {
    return lang === 'hi' ? 'रूट पर कोहरे का असर' : 'Heavy fog along your route';
  }
  if (lower.includes('corridor') || lower.includes('congestion')) {
    return lang === 'hi' ? 'इस रूट पर अन्य ट्रेनों की देरी' : 'Route traffic & winter congestion';
  }
  return rawName;
}

export function friendlyAlternativeBadge(
  alt: AlternativeOption,
  index: number,
  lang: Language = 'en'
): string {
  if (index === 0 && alt.new_risk_level === 'SAFE') {
    return lang === 'hi' ? 'सबसे सुरक्षित विकल्प' : 'Best Choice';
  }
  if (alt.category === 'FRESH_RAKE_LEG1') {
    return lang === 'hi' ? 'कम कोहरे वाली ट्रेन' : 'Safer Train Option';
  }
  if (alt.category === 'LATER_LEG2_CONNECTION') {
    return lang === 'hi' ? 'बाद की कनेक्टिंग ट्रेन' : 'Later Connecting Train';
  }
  return lang === 'hi' ? 'दिन की यात्रा सलाह' : 'Daytime Travel Tip';
}

export function getTomorrowDateIso(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}

export function addDaysIso(dateIso: string, deltaDays: number): string {
  const d = new Date(`${dateIso}T12:00:00`);
  d.setDate(d.getDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}
