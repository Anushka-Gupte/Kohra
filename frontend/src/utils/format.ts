import type { AlternativeOption, Station } from '../types';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const CORRIDOR_SHORT_NAMES: Record<string, string> = {
  'DEL-HWH': 'Delhi – Prayagraj',
  'DEL-GKP': 'Delhi – Lucknow',
  'DEL-ASR': 'Delhi – Amritsar',
  'DEL-BPL': 'Delhi – Bhopal',
};

export function friendlyCorridorName(corridorId: string): string {
  return CORRIDOR_SHORT_NAMES[corridorId] ?? corridorId;
}

export function stationName(code: string, stationsByCode: Record<string, Station>): string {
  const st = stationsByCode[code];
  if (!st) return code;
  return st.name.replace(/\s+Junction$/i, '').replace(/\s+Central$/i, '');
}

export function stationFullLabel(code: string, stationsByCode: Record<string, Station>): string {
  const st = stationsByCode[code];
  if (!st) return code;
  return `${st.name} (${st.code})`;
}

export function formatClockTime(iso: string | null | undefined): string {
  if (!iso) return '--:--';
  const match = iso.match(/(\d{2}):(\d{2})/);
  if (!match) return iso;
  let hour = parseInt(match[1], 10);
  const minute = match[2];
  const suffix = hour >= 12 ? 'PM' : 'AM';
  hour = hour % 12 || 12;
  return `${hour}:${minute} ${suffix}`;
}

export function formatFriendlyDateTime(iso: string | null | undefined): string {
  if (!iso) return '--';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return formatClockTime(iso);
  const day = DAYS[dt.getDay()];
  const dateNum = dt.getDate();
  const mon = MONTHS[dt.getMonth()];
  return `${formatClockTime(iso)} · ${day}, ${dateNum} ${mon}`;
}

export function formatDuration(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined) return 'Minimal delay';
  const rounded = Math.max(0, Math.round(minutes));
  if (rounded < 10) return 'On time';
  const hrs = Math.floor(rounded / 60);
  const mins = rounded % 60;
  if (hrs === 0) return `${mins} min`;
  if (mins === 0) return `${hrs} hr`;
  return `${hrs}h ${mins}m`;
}

export function formatMinutesExact(minutes: number): string {
  const rounded = Math.max(0, Math.round(minutes));
  const hrs = Math.floor(rounded / 60);
  const mins = rounded % 60;
  if (hrs === 0) return `${mins} min`;
  if (mins === 0) return `${hrs} hr`;
  return `${hrs}h ${mins}m`;
}

export function friendlyFogLabel(visibilityM: number): {
  label: string;
  tone: 'severe' | 'moderate' | 'clear';
} {
  if (visibilityM <= 180) return { label: 'Dense Fog', tone: 'severe' };
  if (visibilityM <= 550) return { label: 'Moderate Fog', tone: 'moderate' };
  if (visibilityM <= 1200) return { label: 'Light Mist', tone: 'moderate' };
  return { label: 'Clear', tone: 'clear' };
}

export function friendlyFactorTitle(rawName: string): string {
  const lower = rawName.toLowerCase();
  if (lower.includes('rake') || lower.includes('turnaround')) {
    return 'Previous train running late';
  }
  if (lower.includes('visibility') || lower.includes('fog')) {
    return 'Heavy morning fog on your route';
  }
  if (lower.includes('congestion')) {
    return 'Heavy fog delays across this route today';
  }
  return rawName;
}

export function friendlyAlternativeBadge(alt: AlternativeOption, index: number): string {
  if (index === 0 && alt.new_risk_level === 'SAFE') return 'Best Backup';
  if (alt.category === 'FRESH_RAKE_LEG1') return 'Starts Fresh · Less Fog';
  if (alt.category === 'LATER_LEG2_CONNECTION') return 'Safe Later Connection';
  return 'Alternate Travel Plan';
}

export function getTomorrowDateIso(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function addDaysIso(dateIso: string, days: number): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  const yyyy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}
