import { Compass } from 'lucide-react';
import type { CorridorStatusCard } from '../types';
import { formatDuration, friendlyCorridorName } from '../utils/format';

interface Props {
  corridors: CorridorStatusCard[];
  activeCorridorId?: string;
  onSelectCorridor: (corridorId: string) => void;
}

const CORRIDOR_COLORS = {
  SEVERE: { stroke: '#E11D48', halo: '#FB7185', badge: 'bg-rose-50 text-rose-700 ring-rose-200' },
  MODERATE: {
    stroke: '#D97706',
    halo: '#FBBF24',
    badge: 'bg-amber-50 text-amber-800 ring-amber-200',
  },
  CLEAR: {
    stroke: '#059669',
    halo: '#34D399',
    badge: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  },
};

export function NorthIndiaFogMap({ corridors, activeCorridorId, onSelectCorridor }: Props) {
  const byId: Record<string, CorridorStatusCard> = {};
  for (const c of corridors) {
    byId[c.corridor_id] = c;
  }

  const getTone = (id: string) => {
    const level = byId[id]?.fog_level ?? 'MODERATE';
    return CORRIDOR_COLORS[level];
  };

  const hwh = getTone('DEL-HWH');
  const gkp = getTone('DEL-GKP');
  const asr = getTone('DEL-ASR');
  const bpl = getTone('DEL-BPL');

  return (
    <section className="frost-card overflow-hidden p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <Compass className="h-4 w-4 text-sky-600" />
            <h3 className="text-base font-bold text-slate-900">North India Winter Fog Map</h3>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Click any route below to check a popular journey along that winter corridor
          </p>
        </div>

        <div className="flex items-center gap-3 text-[11px] font-medium text-slate-500">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-rose-500" /> Heavy Fog
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-amber-500" /> Moderate
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-emerald-500" /> Clear
          </span>
        </div>
      </div>

      <div className="grid items-center gap-5 lg:grid-cols-12">
        {/* Stylized Interactive SVG Schematic */}
        <div className="relative rounded-2xl border border-slate-200/70 bg-gradient-to-br from-sky-50/80 via-white to-slate-50 p-3 lg:col-span-7">
          <svg
            viewBox="0 0 560 250"
            className="h-auto w-full select-none"
            role="img"
            aria-label="Interactive schematic map of North India winter fog rail corridors"
          >
            <defs>
              <radialGradient id="fogGlowSevere" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#FB7185" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#FB7185" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="fogGlowMod" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#FBBF24" stopOpacity="0.42" />
                <stop offset="100%" stopColor="#FBBF24" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="fogGlowClear" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#34D399" stopOpacity="0.32" />
                <stop offset="100%" stopColor="#34D399" stopOpacity="0" />
              </radialGradient>
            </defs>

            {/* Subtle soft grid dots */}
            <g opacity="0.22" fill="#94A3B8">
              {[60, 140, 220, 300, 380, 460, 520].map((x) =>
                [40, 100, 160, 220].map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.2" />)
              )}
            </g>

            {/* Pulsing Fog Halos on major winter chokepoints */}
            <circle
              cx="195"
              cy="120"
              r="34"
              fill={
                byId['DEL-HWH']?.fog_level === 'SEVERE'
                  ? 'url(#fogGlowSevere)'
                  : byId['DEL-HWH']?.fog_level === 'CLEAR'
                    ? 'url(#fogGlowClear)'
                    : 'url(#fogGlowMod)'
              }
              className="animate-fog-halo"
            />
            <circle
              cx="325"
              cy="148"
              r="38"
              fill={
                byId['DEL-HWH']?.fog_level === 'SEVERE'
                  ? 'url(#fogGlowSevere)'
                  : byId['DEL-HWH']?.fog_level === 'CLEAR'
                    ? 'url(#fogGlowClear)'
                    : 'url(#fogGlowMod)'
              }
              className="animate-fog-halo"
            />
            <circle
              cx="360"
              cy="94"
              r="30"
              fill={
                byId['DEL-GKP']?.fog_level === 'SEVERE'
                  ? 'url(#fogGlowSevere)'
                  : byId['DEL-GKP']?.fog_level === 'CLEAR'
                    ? 'url(#fogGlowClear)'
                    : 'url(#fogGlowMod)'
              }
              className="animate-fog-halo"
            />
            <circle
              cx="132"
              cy="68"
              r="26"
              fill={
                byId['DEL-ASR']?.fog_level === 'SEVERE'
                  ? 'url(#fogGlowSevere)'
                  : byId['DEL-ASR']?.fog_level === 'CLEAR'
                    ? 'url(#fogGlowClear)'
                    : 'url(#fogGlowMod)'
              }
              className="animate-fog-halo"
            />

            {/* Route 1: Delhi - Amritsar (DEL-ASR) */}
            <g
              onClick={() => onSelectCorridor('DEL-ASR')}
              className="cursor-pointer transition-opacity hover:opacity-100"
              opacity={activeCorridorId && activeCorridorId !== 'DEL-ASR' ? 0.55 : 1}
            >
              <path
                d="M195 120 Q155 92 78 38"
                fill="none"
                stroke={asr.stroke}
                strokeWidth={activeCorridorId === 'DEL-ASR' ? 5 : 3.5}
                strokeLinecap="round"
              />
              <circle cx="132" cy="72" r="4.5" fill="#fff" stroke={asr.stroke} strokeWidth="2.5" />
              <circle cx="78" cy="38" r="5" fill="#fff" stroke={asr.stroke} strokeWidth="2.5" />
              <text x="64" y="26" fontSize="11" fontWeight="700" fill="#1E293B">
                Amritsar
              </text>
              <text x="142" y="68" fontSize="10" fontWeight="600" fill="#64748B">
                Ambala
              </text>
            </g>

            {/* Route 2: Delhi - Lucknow - Gorakhpur (DEL-GKP) */}
            <g
              onClick={() => onSelectCorridor('DEL-GKP')}
              className="cursor-pointer transition-opacity hover:opacity-100"
              opacity={activeCorridorId && activeCorridorId !== 'DEL-GKP' ? 0.55 : 1}
            >
              <path
                d="M195 120 Q285 95 478 86"
                fill="none"
                stroke={gkp.stroke}
                strokeWidth={activeCorridorId === 'DEL-GKP' ? 5 : 3.5}
                strokeLinecap="round"
              />
              <circle cx="358" cy="95" r="5" fill="#fff" stroke={gkp.stroke} strokeWidth="2.5" />
              <circle cx="478" cy="86" r="5" fill="#fff" stroke={gkp.stroke} strokeWidth="2.5" />
              <text x="342" y="80" fontSize="11" fontWeight="700" fill="#1E293B">
                Lucknow
              </text>
              <text x="444" y="72" fontSize="11" fontWeight="700" fill="#1E293B">
                Gorakhpur
              </text>
            </g>

            {/* Route 3: Delhi - Kanpur - Prayagraj - Varanasi - Patna (DEL-HWH) */}
            <g
              onClick={() => onSelectCorridor('DEL-HWH')}
              className="cursor-pointer transition-opacity hover:opacity-100"
              opacity={activeCorridorId && activeCorridorId !== 'DEL-HWH' ? 0.55 : 1}
            >
              <path
                d="M195 120 Q268 145 325 148 Q410 156 515 162"
                fill="none"
                stroke={hwh.stroke}
                strokeWidth={activeCorridorId === 'DEL-HWH' ? 5.5 : 4}
                strokeLinecap="round"
              />
              <circle cx="325" cy="148" r="5.5" fill="#fff" stroke={hwh.stroke} strokeWidth="2.5" />
              <circle cx="408" cy="155" r="5" fill="#fff" stroke={hwh.stroke} strokeWidth="2.5" />
              <circle cx="468" cy="159" r="4.5" fill="#fff" stroke={hwh.stroke} strokeWidth="2.5" />
              <circle cx="515" cy="162" r="5" fill="#fff" stroke={hwh.stroke} strokeWidth="2.5" />
              <text x="302" y="170" fontSize="11" fontWeight="700" fill="#1E293B">
                Kanpur
              </text>
              <text x="380" y="177" fontSize="11" fontWeight="700" fill="#1E293B">
                Prayagraj
              </text>
              <text x="454" y="146" fontSize="10" fontWeight="600" fill="#475569">
                Varanasi
              </text>
              <text x="498" y="182" fontSize="10" fontWeight="700" fill="#1E293B">
                Patna
              </text>
            </g>

            {/* Route 4: Delhi - Agra - Jhansi - Bhopal (DEL-BPL) */}
            <g
              onClick={() => onSelectCorridor('DEL-BPL')}
              className="cursor-pointer transition-opacity hover:opacity-100"
              opacity={activeCorridorId && activeCorridorId !== 'DEL-BPL' ? 0.55 : 1}
            >
              <path
                d="M195 120 Q205 178 216 226"
                fill="none"
                stroke={bpl.stroke}
                strokeWidth={activeCorridorId === 'DEL-BPL' ? 5 : 3.5}
                strokeLinecap="round"
              />
              <circle cx="204" cy="166" r="4.5" fill="#fff" stroke={bpl.stroke} strokeWidth="2.5" />
              <circle cx="216" cy="226" r="5" fill="#fff" stroke={bpl.stroke} strokeWidth="2.5" />
              <text x="216" y="170" fontSize="10" fontWeight="600" fill="#475569">
                Agra
              </text>
              <text x="228" y="230" fontSize="11" fontWeight="700" fill="#1E293B">
                Bhopal
              </text>
            </g>

            {/* Central Hub: New Delhi */}
            <g>
              <circle cx="195" cy="120" r="9" fill="#0F172A" />
              <circle cx="195" cy="120" r="4" fill="#38BDF8" />
              <text x="120" y="124" fontSize="12" fontWeight="800" fill="#0F172A">
                New Delhi
              </text>
            </g>
          </svg>
        </div>

        {/* Clickable Route Selector List */}
        <div className="space-y-2.5 lg:col-span-5">
          {corridors.map((c) => {
            const tone = CORRIDOR_COLORS[c.fog_level];
            const isSelected = activeCorridorId === c.corridor_id;
            const fogText =
              c.fog_level === 'SEVERE'
                ? 'Heavy Fog'
                : c.fog_level === 'MODERATE'
                  ? 'Moderate Fog'
                  : 'Mostly Clear';
            return (
              <button
                key={c.corridor_id}
                type="button"
                onClick={() => onSelectCorridor(c.corridor_id)}
                className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition ${
                  isSelected
                    ? 'border-sky-400 bg-sky-50/80 shadow-sm'
                    : 'border-slate-200/80 bg-white hover:border-sky-300 hover:bg-slate-50/80'
                }`}
              >
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    {friendlyCorridorName(c.corridor_id)}
                  </div>
                  <div className="text-xs text-slate-500">
                    Lowest visibility ~{c.min_visibility_m}m
                    {c.avg_delay_min >= 20 ? ` · ~${formatDuration(c.avg_delay_min)} avg delay` : ''}
                  </div>
                </div>
                <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ${tone.badge}`}>
                  {fogText}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
