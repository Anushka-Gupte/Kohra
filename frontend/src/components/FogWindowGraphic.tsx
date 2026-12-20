import { Eye } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { friendlyFogLabel } from '../utils/format';

interface Props {
  visibilityM: number;
  worstStationName: string;
}

export function FogWindowGraphic({ visibilityM, worstStationName }: Props) {
  const { lang, t } = useLanguage();
  const { label, tone } = friendlyFogLabel(visibilityM, lang);
  const vis = Math.max(40, Math.min(4000, visibilityM));

  // Real optical atmosphere scaling based on actual visibility (meters)
  const blurPx =
    vis <= 100 ? 4.4 : vis <= 220 ? 3.0 : vis <= 500 ? 1.8 : vis <= 1000 ? 0.9 : 0;
  const mistVeilOpacity =
    vis <= 100 ? 0.72 : vis <= 220 ? 0.54 : vis <= 500 ? 0.34 : vis <= 1000 ? 0.18 : 0.04;
  const frostEdgeOpacity =
    vis <= 220 ? 0.55 : vis <= 600 ? 0.32 : 0.14;
  const photoFilter =
    vis <= 100
      ? `blur(${blurPx}px) saturate(0.48) contrast(0.72) brightness(1.18)`
      : vis <= 220
        ? `blur(${blurPx}px) saturate(0.62) contrast(0.8) brightness(1.12)`
        : vis <= 500
          ? `blur(${blurPx}px) saturate(0.76) contrast(0.88) brightness(1.07)`
          : vis <= 1000
            ? `blur(${blurPx}px) saturate(0.88) contrast(0.95) brightness(1.03)`
            : 'saturate(0.96) contrast(1.03) brightness(1.02)';

  const signalHex =
    tone === 'severe' ? '#F43F5E' : tone === 'moderate' ? '#F59E0B' : '#22C55E';
  const signalTopClass =
    tone === 'severe' ? 'top-[33.6%]' : tone === 'moderate' ? 'top-[32.0%]' : 'top-[30.4%]';
  const signalGlow =
    tone === 'severe'
      ? '0 0 8px 3px rgba(244, 63, 94, 0.9), 0 0 20px 7px rgba(244, 63, 94, 0.45)'
      : tone === 'moderate'
        ? '0 0 8px 3px rgba(245, 158, 11, 0.9), 0 0 18px 6px rgba(251, 191, 36, 0.45)'
        : '0 0 7px 2.5px rgba(34, 197, 94, 0.9), 0 0 16px 5px rgba(34, 197, 94, 0.4)';

  return (
    <div className="rounded-2xl border border-[#4A749C]/25 bg-white/88 p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] backdrop-blur-sm">
      <div className="mb-2.5 flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-600">
        <span className="inline-flex items-center gap-1.5 truncate">
          <Eye className="h-3.5 w-3.5 shrink-0 text-sky-600" />
          <span className="truncate">
            {t(`View outside near ${worstStationName}`, `${worstStationName} के पास बाहर का दृश्य`)}
          </span>
        </span>
        <span
          className={`shrink-0 rounded-full px-2.5 py-0.5 font-bold ring-1 ${
            tone === 'severe'
              ? 'bg-rose-50 text-rose-700 ring-rose-200/80'
              : tone === 'moderate'
                ? 'bg-amber-50 text-amber-800 ring-amber-200/80'
                : 'bg-emerald-50 text-emerald-700 ring-emerald-200/80'
          }`}
        >
          ~{Math.round(visibilityM)}{t('m', 'मी')} · {label}
        </span>
      </div>

      {/* Realistic AC Train Coach Window Bezel (locked to exact 16:9 photo ratio so signal lamp stays pixel-locked) */}
      <div className="rounded-[18px] bg-gradient-to-b from-slate-300 via-slate-200 to-slate-300 p-[4px] shadow-[0_4px_14px_-6px_rgba(15,23,42,0.28)]">
        <div className="relative aspect-video w-full overflow-hidden rounded-[14px] bg-slate-200 ring-1 ring-slate-900/20">
          {/* Shared scaled stage so photo and signal lamp stay 100% locked at every viewport width */}
          <div className="relative h-full w-full scale-[1.04]">
            <img
              src="/window-winter-tracks.jpg"
              alt={`Winter visibility view near ${worstStationName}`}
              loading="lazy"
              decoding="async"
              className="block h-full w-full object-fill transition-all duration-700"
              style={{ filter: photoFilter }}
            />

            {/* Live Signal Aspect Lamp pixel-locked onto the real 3-aspect railway signal head */}
            <span
              className={`animate-headlight pointer-events-none absolute left-[69.7%] ${signalTopClass} h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full transition-all duration-500`}
              style={{
                backgroundColor: signalHex,
                boxShadow: signalGlow,
              }}
              aria-hidden="true"
            />
          </div>

          {/* Dynamic Atmospheric Fog Whiteout Veil */}
          <div
            className="pointer-events-none absolute inset-0 transition-opacity duration-700"
            style={{
              opacity: mistVeilOpacity,
              background:
                'linear-gradient(180deg, rgba(236, 244, 252, 0.88) 0%, rgba(244, 248, 252, 0.94) 58%, rgba(226, 236, 246, 0.85) 100%)',
            }}
            aria-hidden="true"
          />

          {/* Slowly Drifting Volumetric Mist Band Across the Glass */}
          {vis < 1500 && (
            <div
              className="animate-kohra-slow pointer-events-none absolute -inset-x-12 bottom-0 top-[22%] blur-xl transition-opacity duration-700"
              style={{
                opacity: Math.min(0.85, mistVeilOpacity + 0.14),
                background:
                  'radial-gradient(ellipse 65% 55% at 45% 65%, rgba(255,255,255,0.92) 0%, rgba(235,244,252,0.5) 55%, transparent 80%)',
              }}
              aria-hidden="true"
            />
          )}

          {/* Subtle Cold-Window Condensation Vignette Along Glass Edges */}
          <div
            className="pointer-events-none absolute inset-0 transition-opacity duration-700"
            style={{
              opacity: frostEdgeOpacity,
              boxShadow: 'inset 0 0 24px 8px rgba(241, 248, 255, 0.85)',
            }}
            aria-hidden="true"
          />

          {/* Crisp Curved Coach Window Glass Reflection Streak + Inner Rubber Gasket Shadow */}
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'linear-gradient(118deg, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0.06) 24%, transparent 32%, transparent 74%, rgba(255,255,255,0.1) 100%)',
              boxShadow: 'inset 0 2px 8px rgba(15, 23, 42, 0.28)',
            }}
            aria-hidden="true"
          />
        </div>
      </div>
    </div>
  );
}
