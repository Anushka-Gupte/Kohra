import { CloudFog, Snowflake, Sun } from 'lucide-react';
import type { CorridorStatusCard } from '../types';
import { formatDuration, friendlyCorridorName } from '../utils/format';

export type WeatherMode = 'LIVE' | 'SEVERE_FOG_WAVE';

interface Props {
  weatherMode: WeatherMode;
  onChangeWeatherMode: (mode: WeatherMode) => void;
  corridors: CorridorStatusCard[];
}

export function HeaderAndFogStrip({ weatherMode, onChangeWeatherMode, corridors }: Props) {
  return (
    <header className="border-b border-slate-200/80 bg-white/80 backdrop-blur-md">
      <div className="mx-auto max-w-5xl px-4 py-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {/* Brand */}
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-blue-700 text-white shadow-sm">
              <CloudFog className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold tracking-tight text-slate-900">Fog Mode</h1>
                <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-sky-700 ring-1 ring-sky-200/70">
                  North India Winter
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Know if winter fog will break your connection — before you leave home
              </p>
            </div>
          </div>

          {/* Discreet Weather Mode Toggle */}
          <div
            className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100/80 p-1 text-xs font-medium"
            title="Switch between live winter weather and a heavy December fog wave preview"
          >
            <button
              type="button"
              onClick={() => onChangeWeatherMode('LIVE')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 transition ${
                weatherMode === 'LIVE'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Sun className="h-3.5 w-3.5 text-amber-500" />
              Live Weather
            </button>
            <button
              type="button"
              onClick={() => onChangeWeatherMode('SEVERE_FOG_WAVE')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 transition ${
                weatherMode === 'SEVERE_FOG_WAVE'
                  ? 'bg-sky-700 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Snowflake className="h-3.5 w-3.5" />
              Dec Fog Wave
            </button>
          </div>
        </div>

        {/* Friendly Fog Status Strip */}
        {corridors.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
            <span className="mr-1 text-xs font-semibold uppercase tracking-wide text-slate-400">
              Fog right now:
            </span>
            {corridors.map((c) => {
              const badgeStyles =
                c.fog_level === 'SEVERE'
                  ? 'bg-rose-50 text-rose-700 ring-rose-200/80'
                  : c.fog_level === 'MODERATE'
                    ? 'bg-amber-50 text-amber-800 ring-amber-200/80'
                    : 'bg-emerald-50 text-emerald-700 ring-emerald-200/80';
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
                  <span className="opacity-75">·</span>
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
