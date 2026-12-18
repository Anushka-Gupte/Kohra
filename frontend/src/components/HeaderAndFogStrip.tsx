import { Snowflake, Sun } from 'lucide-react';
import type { CorridorStatusCard } from '../types';
import { formatDuration, friendlyCorridorName } from '../utils/format';

export type WeatherMode = 'LIVE' | 'SEVERE_FOG_WAVE';

interface Props {
  weatherMode: WeatherMode;
  onChangeWeatherMode: (mode: WeatherMode) => void;
  corridors: CorridorStatusCard[];
  heavyFogActive?: boolean;
}

export function HeaderAndFogStrip({
  weatherMode,
  onChangeWeatherMode,
  corridors,
  heavyFogActive = false,
}: Props) {
  const isDenseMist = weatherMode === 'SEVERE_FOG_WAVE' || heavyFogActive;

  return (
    <header
      className={`relative overflow-hidden border-b transition-colors duration-700 ${
        isDenseMist
          ? 'border-sky-200/90 bg-gradient-to-b from-slate-200/85 via-sky-50/90 to-white/90'
          : 'border-slate-200/80 bg-gradient-to-b from-sky-100/60 via-white/85 to-white/95'
      } backdrop-blur-md`}
    >
      {/* Reactive Living Winter Mist Layers (Idea #2) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <svg
          className={`animate-kohra-slow absolute -left-16 -top-8 h-48 w-[125%] transition-opacity duration-700 ${
            isDenseMist ? 'opacity-90' : 'opacity-45'
          }`}
          viewBox="0 0 1200 180"
          preserveAspectRatio="none"
        >
          <defs>
            <linearGradient id="mistBand1" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.1" />
              <stop offset="35%" stopColor="#E0F2FE" stopOpacity="0.75" />
              <stop offset="70%" stopColor="#FFFFFF" stopOpacity="0.85" />
              <stop offset="100%" stopColor="#CBD5E1" stopOpacity="0.2" />
            </linearGradient>
          </defs>
          <path
            d="M0,95 C190,45 360,140 600,85 C830,35 1010,125 1200,75 L1200,180 L0,180 Z"
            fill="url(#mistBand1)"
          />
        </svg>

        <svg
          className={`animate-kohra-reverse absolute -right-12 top-2 h-44 w-[125%] transition-opacity duration-700 ${
            isDenseMist ? 'opacity-80' : 'opacity-30'
          }`}
          viewBox="0 0 1200 160"
          preserveAspectRatio="none"
        >
          <path
            d="M0,70 C240,125 460,25 710,85 C930,130 1080,45 1200,70 L1200,160 L0,160 Z"
            fill="#FFFFFF"
            fillOpacity="0.65"
          />
        </svg>
      </div>

      {/* Main Header Content */}
      <div className="relative mx-auto max-w-5xl px-4 py-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {/* Dual-Script Kohra Emblem (Idea #1) */}
          <div className="flex items-center gap-3.5">
            <div className="relative flex h-11 w-11 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-slate-800 via-sky-900 to-blue-950 shadow-md ring-1 ring-white/40">
              {/* Custom SVG: Locomotive Headlight Beam Cutting Through Mist */}
              <svg viewBox="0 0 44 44" className="h-11 w-11" aria-hidden="true">
                <defs>
                  <linearGradient id="beamGrad" x1="0.2" y1="0.5" x2="1" y2="0.5">
                    <stop offset="0%" stopColor="#FEF08A" stopOpacity="0.95" />
                    <stop offset="55%" stopColor="#BAE6FD" stopOpacity="0.4" />
                    <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
                  </linearGradient>
                </defs>
                {/* Headlight cone */}
                <polygon
                  points="17,22 44,9 44,35"
                  fill="url(#beamGrad)"
                  className="animate-headlight"
                />
                {/* Minimalist locomotive nose */}
                <path
                  d="M7 15 C7 13.5 8.2 12.5 9.8 12.5 L15.5 12.5 C18 12.5 20 14.8 20 18 L20 26 C20 28.5 18.2 30.5 15.8 30.5 L9.8 30.5 C8.2 30.5 7 29.5 7 28 Z"
                  fill="#F8FAFC"
                />
                {/* Windshield */}
                <rect x="11" y="15.2" width="6.5" height="4.2" rx="1.2" fill="#0284C7" />
                {/* Glowing headlight */}
                <circle cx="17.2" cy="24.2" r="2.1" fill="#FDE047" />
                {/* Drifting mist wisps */}
                <line
                  x1="23"
                  y1="32"
                  x2="38"
                  y2="32"
                  stroke="#E0F2FE"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  opacity="0.75"
                />
                <line
                  x1="27"
                  y1="36"
                  x2="40"
                  y2="36"
                  stroke="#FFFFFF"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  opacity="0.55"
                />
              </svg>
            </div>

            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-extrabold tracking-tight text-slate-900">Kohra</h1>
                <span className="font-hindi rounded-full bg-white/85 px-2.5 py-0.5 text-xs font-bold text-sky-800 shadow-sm ring-1 ring-sky-200/80">
                  कोहरा
                </span>
                <span className="hidden rounded-full bg-sky-50/90 px-2.5 py-0.5 text-[11px] font-semibold text-sky-700 ring-1 ring-sky-200/60 sm:inline-flex">
                  North India Winter Rail
                </span>
              </div>
              <p className="text-xs text-slate-600">
                Know if December fog will break your connection — before you leave home
              </p>
            </div>
          </div>

          {/* Discreet Weather Mode Toggle */}
          <div
            className="inline-flex items-center rounded-full border border-slate-200/90 bg-white/85 p-1 text-xs font-medium shadow-sm backdrop-blur-sm"
            title="Compare today's forecast against a worst-case December fog night"
          >
            <button
              type="button"
              onClick={() => onChangeWeatherMode('LIVE')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 transition ${
                weatherMode === 'LIVE'
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Sun className="h-3.5 w-3.5 text-amber-400" />
              Today’s Weather
            </button>
            <button
              type="button"
              onClick={() => onChangeWeatherMode('SEVERE_FOG_WAVE')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 transition ${
                weatherMode === 'SEVERE_FOG_WAVE'
                  ? 'bg-sky-700 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Snowflake className="h-3.5 w-3.5" />
              Worst-Case Fog
            </button>
          </div>
        </div>

        {/* Friendly Fog Status Strip */}
        {corridors.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-200/60 pt-3">
            <span className="mr-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Winter fog right now:
            </span>
            {corridors.map((c) => {
              const badgeStyles =
                c.fog_level === 'SEVERE'
                  ? 'bg-rose-50/95 text-rose-700 ring-rose-200/90'
                  : c.fog_level === 'MODERATE'
                    ? 'bg-amber-50/95 text-amber-800 ring-amber-200/90'
                    : 'bg-emerald-50/95 text-emerald-700 ring-emerald-200/90';
              const dotStyles =
                c.fog_level === 'SEVERE'
                  ? 'bg-rose-500'
                  : c.fog_level === 'MODERATE'
                    ? 'bg-amber-500'
                    : 'bg-emerald-500';
              const fogWord =
                c.fog_level === 'SEVERE'
                  ? 'Heavy Fog'
                  : c.fog_level === 'MODERATE'
                    ? 'Moderate Fog'
                    : 'Clear';

              return (
                <div
                  key={c.corridor_id}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ring-1 ${badgeStyles}`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${dotStyles}`} />
                  <span className="font-semibold">{friendlyCorridorName(c.corridor_id)}</span>
                  <span className="opacity-60">·</span>
                  <span>{fogWord}</span>
                  {c.avg_delay_min >= 20 && (
                    <span className="opacity-75">(~{formatDuration(c.avg_delay_min)} late)</span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </header>
  );
}
