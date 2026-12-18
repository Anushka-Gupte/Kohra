import { Eye } from 'lucide-react';
import { friendlyFogLabel } from '../utils/format';

interface Props {
  visibilityM: number;
  worstStationName: string;
}

export function FogWindowGraphic({ visibilityM, worstStationName }: Props) {
  const { label, tone } = friendlyFogLabel(visibilityM);
  const clampedVis = Math.max(40, Math.min(2000, visibilityM));
  // Lower visibility = stronger mist veil & blur
  const mistOpacity =
    clampedVis <= 120 ? 0.88 : clampedVis <= 250 ? 0.72 : clampedVis <= 600 ? 0.48 : 0.14;
  const blurPx = clampedVis <= 120 ? 3.2 : clampedVis <= 250 ? 2.1 : clampedVis <= 600 ? 1.1 : 0.2;
  const signalColor = tone === 'severe' ? '#F59E0B' : tone === 'moderate' ? '#FBBF24' : '#22C55E';

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white/95 p-3.5 shadow-sm">
      <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-slate-500">
        <span className="inline-flex items-center gap-1.5">
          <Eye className="h-3.5 w-3.5 text-sky-600" />
          View outside near {worstStationName}
        </span>
        <span
          className={`rounded-full px-2 py-0.5 font-bold ${
            tone === 'severe'
              ? 'bg-rose-50 text-rose-700'
              : tone === 'moderate'
                ? 'bg-amber-50 text-amber-800'
                : 'bg-emerald-50 text-emerald-700'
          }`}
        >
          ~{Math.round(visibilityM)}m · {label}
        </span>
      </div>

      {/* Illustrated Frosted Indian Train Coach Window */}
      <div className="relative overflow-hidden rounded-xl border-[5px] border-slate-300/90 bg-slate-100 shadow-inner">
        <svg viewBox="0 0 280 120" className="block h-28 w-full" aria-hidden="true">
          <defs>
            <linearGradient id="winterWindowSky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={tone === 'clear' ? '#BAE6FD' : '#CBD5E1'} />
              <stop offset="65%" stopColor={tone === 'clear' ? '#E0F2FE' : '#E2E8F0'} />
              <stop offset="100%" stopColor="#F1F5F9" />
            </linearGradient>
            <radialGradient id="trainLightGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FEF08A" stopOpacity="0.95" />
              <stop offset="50%" stopColor="#FDE047" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </radialGradient>
            <filter id="fogSceneBlur">
              <feGaussianBlur stdDeviation={blurPx} />
            </filter>
          </defs>

          {/* Sky + Horizon */}
          <rect width="280" height="120" fill="url(#winterWindowSky)" />

          {/* Blurred outside scene (trees, tracks, railway signal) */}
          <g filter="url(#fogSceneBlur)">
            {/* Distant North India winter trees & field horizon */}
            <path
              d="M0,78 Q40,66 75,76 Q115,62 155,75 Q210,64 280,78 L280,120 L0,120 Z"
              fill="#94A3B8"
              opacity="0.45"
            />
            <rect x="0" y="82" width="280" height="38" fill="#CBD5E1" opacity="0.6" />

            {/* Perspective Railway Tracks */}
            <line x1="88" y1="120" x2="132" y2="79" stroke="#475569" strokeWidth="2.4" />
            <line x1="192" y1="120" x2="148" y2="79" stroke="#475569" strokeWidth="2.4" />
            {[86, 94, 104, 115].map((y, idx) => (
              <line
                key={y}
                x1={124 - idx * 10}
                y1={y}
                x2={156 + idx * 10}
                y2={y}
                stroke="#64748B"
                strokeWidth="1.8"
                opacity="0.7"
              />
            ))}

            {/* Railway Signal Post */}
            <rect x="206" y="42" width="3.5" height="44" fill="#334155" />
            <rect x="202" y="36" width="11" height="22" rx="3" fill="#1E293B" />
            <circle cx="207.5" cy="46" r="3.2" fill={signalColor} />

            {/* Distant approaching headlight */}
            <circle cx="140" cy="74" r="18" fill="url(#trainLightGlow)" className="animate-headlight" />
            <circle cx="140" cy="74" r="2.6" fill="#FEF9C3" />
          </g>

          {/* Dynamic Fog Veil Layer */}
          <rect
            width="280"
            height="120"
            fill="#F8FAFC"
            opacity={mistOpacity}
            className="transition-opacity duration-700"
          />

          {/* Soft drifting mist wave inside window */}
          <path
            d="M-30,72 Q60,55 150,74 T310,68 L310,120 L-30,120 Z"
            fill="#FFFFFF"
            opacity={Math.min(0.85, mistOpacity + 0.1)}
            className="animate-kohra-slow"
          />

          {/* Cozy AC Coach Window Curtains on left & right edges */}
          <path d="M0,0 L28,0 Q20,60 12,120 L0,120 Z" fill="#1E3A5F" opacity="0.22" />
          <path d="M280,0 L252,0 Q260,60 268,120 L280,120 Z" fill="#1E3A5F" opacity="0.22" />
          {/* Subtle glass reflection streak */}
          <polygon points="50,0 82,0 38,120 12,120" fill="#FFFFFF" opacity="0.16" />
        </svg>
      </div>
    </div>
  );
}
