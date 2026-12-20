import { RotateCcw, Sparkles } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import type { AlternativeOption, ConnectionRisk, DelayPrediction, Station } from '../types';
import { formatClockTime, formatDuration, stationName } from '../utils/format';
import StarBorder from './StarBorder';

interface Props {
  prediction: DelayPrediction;
  risk: ConnectionRisk;
  stationsByCode: Record<string, Station>;
  previewBackup: AlternativeOption | null;
  onClearPreview: () => void;
}

const SLEEPERS = Array.from({ length: 34 }, (_, i) => 56 + i * 13.5);
const CATENARY_MASTS = [132, 232, 332, 432];

export function JourneyTrackAnimation({
  prediction,
  risk,
  stationsByCode,
  previewBackup,
  onClearPreview,
}: Props) {
  const { lang, isHi, t } = useLanguage();
  const isBackup = Boolean(previewBackup);
  const startCity = stationName(prediction.boarding_station, stationsByCode, lang);
  const endCity = stationName(prediction.alighting_station, stationsByCode, lang);

  const midStop =
    prediction.stop_fog_trace.length >= 3
      ? stationName(
          prediction.stop_fog_trace[Math.floor(prediction.stop_fog_trace.length / 2)].station,
          stationsByCode,
          lang
        )
      : t('Fog Zone', 'कोहरा क्षेत्र');

  const activeRisk = isBackup ? previewBackup!.new_risk_level : risk.risk_level;
  const isSlowed = !isBackup && prediction.total_p50_min >= 45;
  const activeDelay = isBackup
    ? (previewBackup?.predicted_delay_p50_min ?? 20)
    : prediction.total_p50_min;

  // Authentic Indian Railways livery:
  // Original train: classic LHB Crimson & Stainless Steel + WAP-7 White/Crimson locomotive
  // Backup train: classic Shatabdi / LHB Royal Blue & Silver + WAP-7 White/Blue locomotive
  const coachMain = isBackup ? '#1D63A8' : '#B91C1C';
  const coachAccent = isBackup ? '#E0F2FE' : '#E2E8F0';
  const locoBand = isBackup ? '#0284C7' : '#C81E1E';
  const locoTrim = isBackup ? '#0369A1' : '#7F1D1D';

  const statusColor =
    activeRisk === 'SAFE' ? '#059669' : activeRisk === 'AT_RISK' ? '#D97706' : '#E11D48';

  const statusSoftBg =
    activeRisk === 'SAFE' ? '#ECFDF5' : activeRisk === 'AT_RISK' ? '#FFFBEB' : '#FFF1F2';

  const showFogPocket = !isBackup && prediction.max_route_fog_score >= 45;

  const renderLhbCoach = (offsetX: number) => (
    <g transform={`translate(${offsetX}, 0)`}>
      {/* Slightly domed stainless-steel LHB roof + twin AC roof pods */}
      <path
        d="M1,5.2 Q17,3.4 33,5.2 L33,7 L1,7 Z"
        fill="#CBD5E1"
        stroke="#94A3B8"
        strokeWidth="0.45"
      />
      <rect x="6" y="3.6" width="6.5" height="1.6" rx="0.6" fill="#94A3B8" />
      <rect x="21.5" y="3.6" width="6.5" height="1.6" rx="0.6" fill="#94A3B8" />

      {/* Main LHB Coach Shell */}
      <rect
        x="0.5"
        y="6.2"
        width="33"
        height="13.8"
        rx="1.2"
        fill={coachMain}
        stroke="#475569"
        strokeWidth="0.45"
      />

      {/* Signature LHB Grey/Silver Window Belt */}
      <rect x="0.8" y="8.2" width="32.4" height="6.2" fill={coachAccent} opacity="0.92" />
      {/* Thin dark lower pinstripe */}
      <line x1="0.8" y1="17.2" x2="33.2" y2="17.2" stroke="#F8FAFC" strokeWidth="0.6" opacity="0.7" />

      {/* End Vestibule Doors */}
      <rect x="1.6" y="8.4" width="2.4" height="10.2" rx="0.4" fill="#334155" opacity="0.45" />
      <rect x="30" y="8.4" width="2.4" height="10.2" rx="0.4" fill="#334155" opacity="0.45" />

      {/* 5 Neat Recessed AC Coach Windows with warm interior hint */}
      {[5.2, 10.2, 15.2, 20.2, 25.2].map((wx) => (
        <g key={wx}>
          <rect x={wx} y="9.1" width="3.8" height="4.4" rx="0.6" fill="#1E293B" />
          {/* Warm cabin glow hint inside winter AC window */}
          <rect x={wx + 0.5} y="9.8" width="2.8" height="3" rx="0.3" fill="#FEF3C7" opacity="0.28" />
          {/* Top glass reflection */}
          <line x1={wx + 0.4} y1="9.6" x2={wx + 3.4} y2="9.6" stroke="#E0F2FE" strokeWidth="0.45" opacity="0.65" />
        </g>
      ))}

      {/* Underframe Battery / AC Box & Twin FIAT Bogies */}
      <rect x="12.5" y="20" width="9" height="2" rx="0.4" fill="#334155" />
      <rect x="3" y="20" width="7.2" height="1.7" rx="0.5" fill="#475569" />
      <rect x="23.8" y="20" width="7.2" height="1.7" rx="0.5" fill="#475569" />
      <g fill="#0F172A">
        <circle cx="4.8" cy="22.1" r="1.5" />
        <circle cx="8.6" cy="22.1" r="1.5" />
        <circle cx="25.4" cy="22.1" r="1.5" />
        <circle cx="29.2" cy="22.1" r="1.5" />
      </g>
    </g>
  );

  return (
    <div className="rounded-xl border border-[#4A749C]/20 bg-white/85 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] backdrop-blur-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
          {isBackup ? (
            <>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-emerald-700 ring-1 ring-emerald-200/80">
                <Sparkles className="h-3 w-3" />
                {t('Previewing Backup', 'विकल्प का प्रीव्यू')}
              </span>
              <span className="text-slate-900">{previewBackup?.title}</span>
            </>
          ) : (
            <span>
              {t('Route Preview', 'रूट प्रीव्यू')} · {prediction.train_number} {prediction.train_name}
            </span>
          )}
        </div>

        {isBackup ? (
          <StarBorder
            type="button"
            theme="light"
            color="#0284C7"
            trailColor="#7DD3FC"
            backgroundColor="#F8FAFC"
            textColor="#334155"
            borderColor="rgba(148, 163, 184, 0.45)"
            radius={999}
            thickness={1.2}
            duration={4}
            glow={0.45}
            hover="lap"
            clickPulse={true}
            onClick={onClearPreview}
            className="px-3 py-1 text-[11px] font-semibold"
          >
            <RotateCcw className="h-3 w-3" />
            {t('Back to original train', 'मूल ट्रेन पर वापस जाएं')}
          </StarBorder>
        ) : (
          <span className="text-[11px] font-medium text-slate-500">
            {isSlowed
              ? t(
                  `Slows through winter fog near ${midStop} (~${formatDuration(activeDelay, lang)} delay)`,
                  `${midStop} के पास घने कोहरे में धीमी (~${formatDuration(activeDelay, lang)} देरी)`
                )
              : t('Smooth run toward your transfer station', 'ट्रांसफर स्टेशन की ओर सुचारु यात्रा')}
          </span>
        )}
      </div>

      {/* Refined Indian Railways Electrified Track + WAP-7 / LHB Express Consist */}
      <svg viewBox="0 0 560 90" className="block h-auto w-full" aria-hidden="true">
        <defs>
          <linearGradient id="railStageBg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#EFF6FD" stopOpacity="0.6" />
            <stop offset="72%" stopColor="#F8FBFF" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>

          {/* WAP-7 Crisp White Metallic Shell */}
          <linearGradient id="wap7Body" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="65%" stopColor="#F1F5F9" />
            <stop offset="100%" stopColor="#CBD5E1" />
          </linearGradient>

          {/* Warm Halogen Twin-Beam Headlight Cone */}
          <linearGradient id="indianHeadlight" x1="0" y1="0.5" x2="1" y2="0.5">
            <stop offset="0%" stopColor="#FEF08A" stopOpacity="0.88" />
            <stop offset="32%" stopColor="#FDE68A" stopOpacity="0.38" />
            <stop offset="100%" stopColor="#FEF9C3" stopOpacity="0" />
          </linearGradient>

          <linearGradient id="railSteel" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#64748B" stopOpacity="0.45" />
            <stop offset="50%" stopColor={statusColor} stopOpacity="0.85" />
            <stop offset="100%" stopColor={statusColor} stopOpacity="0.95" />
          </linearGradient>

          <radialGradient id="mistPocketSoft" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.92" />
            <stop offset="55%" stopColor="#DCE8F4" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#DCE8F4" stopOpacity="0" />
          </radialGradient>

          <filter id="trainShadow" x="-10%" y="-30%" width="135%" height="200%">
            <feDropShadow dx="0" dy="2.2" stdDeviation="1.6" floodColor="#0F172A" floodOpacity="0.22" />
          </filter>
          <filter id="mistBlur" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="4" />
          </filter>
        </defs>

        {/* Soft tinted winter track stage backdrop */}
        <rect x="20" y="28" width="520" height="58" rx="10" fill="url(#railStageBg)" />

        {/* Status / Fog Caption cleanly centered at top */}
        {showFogPocket && (
          <text x="256" y="16" textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#475569">
            {t(`Dense Fog Zone · ${midStop}`, `घना कोहरा क्षेत्र · ${midStop}`)}
          </text>
        )}
        {isBackup && (
          <text x="256" y="16" textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#047857">
            {t(
              'Clearer Daylight Window · Reaches Before Your Connection',
              'साफ़ दिन का समय · आपके कनेक्शन से पहले पहुंचती है'
            )}
          </text>
        )}

        {/* Overhead Electrified OHE Catenary Masts & Contact Wire */}
        <g stroke="#94A3B8" strokeOpacity="0.34" fill="none">
          <line x1="52" y1="42" x2="508" y2="42" strokeWidth="0.9" />
          <path d="M52,37 Q132,42 232,37 T432,37 L508,40" strokeWidth="0.7" strokeOpacity="0.45" />
          {CATENARY_MASTS.map((mx) => (
            <g key={mx}>
              <line x1={mx} y1="35" x2={mx} y2="75" strokeWidth="1.2" />
              <line x1={mx - 5} y1="37" x2={mx + 5} y2="37" strokeWidth="1" />
            </g>
          ))}
        </g>

        {/* Crushed Ballast Bed + Concrete Sleepers + Twin Steel Rail */}
        <rect x="48" y="73" width="464" height="6" rx="3" fill="#CBD5E1" opacity="0.48" />
        <g stroke="#94A3B8" strokeOpacity="0.65" strokeWidth="1.6" strokeLinecap="round">
          {SLEEPERS.map((sx) => (
            <line key={sx} x1={sx} y1="73.5" x2={sx} y2="78.5" />
          ))}
        </g>
        <line x1="52" y1="74" x2="508" y2="74" stroke="#64748B" strokeWidth="1.6" opacity="0.5" />
        <line
          x1="52"
          y1="75.2"
          x2="508"
          y2="75.2"
          stroke="url(#railSteel)"
          strokeWidth="2.4"
          strokeLinecap="round"
        />

        {/* Animated Authentic Indian Railways Express Consist (2 LHB Coaches + WAP-7 Electric Locomotive) */}
        <g
          key={isBackup ? `backup-${previewBackup?.title}` : `primary-${prediction.train_number}`}
          className={isSlowed ? 'animate-train-delayed' : 'animate-train-backup'}
        >
          <g transform="translate(38, 51)" filter="url(#trainShadow)">
            {/* Warm Golden Halogen Headlight Beam */}
            <polygon points="113,12.5 162,4 162,22" fill="url(#indianHeadlight)" />

            {/* Coach 2 (Rear LHB AC Coach) */}
            {renderLhbCoach(0)}

            {/* Accordion Vestibule Bellows */}
            <rect x="33.8" y="7.2" width="2.8" height="12.2" rx="0.4" fill="#334155" />
            <line x1="35.2" y1="7.2" x2="35.2" y2="19.4" stroke="#64748B" strokeWidth="0.6" />

            {/* Coach 1 (Front LHB AC Coach) */}
            {renderLhbCoach(36.4)}

            {/* Steel Coupler to Locomotive */}
            <rect x="70.2" y="15.8" width="3.8" height="2" rx="0.4" fill="#334155" />

            {/* Authentic Indian Railways WAP-7 Electric Locomotive (x: 73.5 -> 114) */}
            <g transform="translate(73.5, 0)">
              {/* Rear Active Pantograph (raised in Z-shape touching OHE wire at y=-9) */}
              <g stroke="#475569" strokeWidth="1.1" fill="none" strokeLinecap="round">
                <polyline points="8,4.6 12,-2.2 7,-8.6" />
                <line x1="3.5" y1="-8.8" x2="11.5" y2="-8.8" stroke="#334155" strokeWidth="1.35" />
              </g>
              {/* Front Folded Pantograph resting flat on locomotive roof */}
              <g stroke="#64748B" strokeWidth="0.9" fill="none" strokeLinecap="round">
                <polyline points="26,4.6 30,2.7 25.5,2.4" />
                <line x1="24" y1="2.2" x2="31" y2="2.2" stroke="#475569" strokeWidth="1" />
              </g>

              {/* Roof Equipment Busbars & Insulators */}
              <rect x="13.5" y="3.4" width="9" height="1.5" rx="0.5" fill="#94A3B8" />

              {/* Iconic Trapezoidal WAP-7 Locomotive Body */}
              <path
                d="M2.2,4.8 L35.2,4.8 L38.4,9.8 L39.2,19.4 L0.6,19.4 L1.1,9.8 Z"
                fill="url(#wap7Body)"
                stroke="#64748B"
                strokeWidth="0.55"
              />

              {/* Signature Indian Railways WAP-7 Horizontal Waist Band */}
              <polygon points="0.8,13.6 38.8,13.6 39,16.8 0.7,16.8" fill={locoBand} />
              <line x1="0.7" y1="16.8" x2="39" y2="16.8" stroke={locoTrim} strokeWidth="0.7" />

              {/* Engine Room Side Louvers / Vents */}
              <g stroke="#94A3B8" strokeWidth="0.65" opacity="0.85">
                {[11.5, 13.3, 15.1, 16.9, 18.7, 20.5, 22.3, 24.1].map((lx) => (
                  <line key={lx} x1={lx} y1="7.2" x2={lx} y2="12.2" />
                ))}
              </g>

              {/* Rear Cab Side Window */}
              <rect x="4" y="7.2" width="4.4" height="4.2" rx="0.7" fill="#1E293B" />

              {/* Front Cab Side Window & Crew Door */}
              <rect x="28.2" y="7.2" width="4.8" height="4.2" rx="0.7" fill="#1E293B" />
              <line x1="28.8" y1="7.8" x2="32.4" y2="7.8" stroke="#BAE6FD" strokeWidth="0.45" opacity="0.6" />

              {/* Sloped Front Cab Windshield */}
              <polygon points="34.2,6.2 35.8,6.2 38,10.5 34.2,10.5" fill="#0F172A" />
              <line x1="35.3" y1="6.8" x2="37.1" y2="10" stroke="#BAE6FD" strokeWidth="0.6" opacity="0.7" />

              {/* Front Buffer Beam + Classic Indian Yellow/Black Cattle Guard */}
              <rect x="37.2" y="18.2" width="3.2" height="2.4" rx="0.4" fill="#FACC15" />
              <line x1="38.2" y1="18.2" x2="38.2" y2="20.6" stroke="#0F172A" strokeWidth="0.75" />
              <line x1="39.5" y1="18.2" x2="39.5" y2="20.6" stroke="#0F172A" strokeWidth="0.75" />

              {/* Twin Indian Railways Headlight + Upper Marker Lamp */}
              <circle cx="38.8" cy="12.2" r="1.45" fill="#FEF08A" />
              <circle cx="39" cy="12.2" r="0.75" fill="#FFFFFF" />
              <circle cx="37.2" cy="7.1" r="0.65" fill="#FDE68A" />

              {/* Heavy Co-Co 6-Axle Electric Locomotive Bogies (3 wheels per bogie — iconic WAP-7 look!) */}
              <rect x="3.2" y="19.5" width="12.2" height="2" rx="0.5" fill="#334155" />
              <rect x="23.4" y="19.5" width="12.2" height="2" rx="0.5" fill="#334155" />
              <rect x="16.5" y="19.5" width="5.8" height="2.2" rx="0.4" fill="#1E293B" />
              <g fill="#0F172A">
                <circle cx="5.2" cy="22.1" r="1.65" />
                <circle cx="9.3" cy="22.1" r="1.65" />
                <circle cx="13.4" cy="22.1" r="1.65" />
                <circle cx="25.4" cy="22.1" r="1.65" />
                <circle cx="29.5" cy="22.1" r="1.65" />
                <circle cx="33.6" cy="22.1" r="1.65" />
              </g>
            </g>
          </g>
        </g>

        {/* Drifting Volumetric Fog Bank layered partially over track when fog is dense */}
        {showFogPocket && (
          <g filter="url(#mistBlur)" className="animate-kohra-slow" opacity="0.88">
            <ellipse cx="255" cy="64" rx="74" ry="20" fill="url(#mistPocketSoft)" />
            <ellipse cx="290" cy="56" rx="58" ry="16" fill="#FFFFFF" opacity="0.65" />
            <ellipse cx="222" cy="70" rx="52" ry="14" fill="#E2EEF9" opacity="0.7" />
          </g>
        )}

        {/* Onward Connection Departure Marker — cleanly above overhead wire */}
        <g transform={isHi ? 'translate(444, 2)' : 'translate(466, 2)'}>
          <line
            x1={isHi ? 64 : 42}
            y1="21"
            x2={isHi ? 64 : 42}
            y2="67"
            stroke={statusColor}
            strokeWidth="1.5"
            strokeDasharray="3 3"
            opacity="0.75"
          />
          <rect
            x="0"
            y="1"
            width={isHi ? 108 : 84}
            height="20"
            rx="10"
            fill={statusSoftBg}
            stroke={statusColor}
            strokeWidth="1.2"
          />
          <circle cx="11" cy="11" r="3" fill={statusColor} />
          <text
            x={isHi ? 59 : 48}
            y="14.5"
            textAnchor="middle"
            fontSize={isHi ? '8.6' : '9.5'}
            fontWeight="700"
            fill={statusColor}
          >
            {t(
              `Dep ${formatClockTime(risk.connection_departure_iso, lang)}`,
              `प्रस्थान ${formatClockTime(risk.connection_departure_iso, lang)}`
            )}
          </text>
        </g>

        {/* Boarding Station Beacon */}
        <g transform="translate(52, 75)">
          <circle r="8.5" fill="#0F172A" opacity="0.1" />
          <circle r="5.5" fill="#0F172A" stroke="#FFFFFF" strokeWidth="2.2" />
        </g>

        {/* Transfer Station Beacon */}
        <g transform="translate(508, 75)">
          <circle r="10" fill={statusColor} opacity="0.16" />
          <circle r="6" fill={statusColor} stroke="#FFFFFF" strokeWidth="2.2" />
        </g>
      </svg>

      {/* Responsive Origin & Destination Labels — cleanly contained inside the box for any station name length */}
      <div className="mt-1 flex items-start justify-between gap-4 px-1 sm:px-3">
        <div className="max-w-[46%] text-left">
          <div className="text-xs font-bold leading-snug text-slate-900 sm:text-sm">
            {startCity}
          </div>
          <div className="mt-0.5 text-[11px] font-medium text-slate-500">
            {formatClockTime(
              isBackup && previewBackup?.departure_iso
                ? previewBackup.departure_iso
                : prediction.scheduled_departure_iso,
              lang
            )}
          </div>
        </div>

        <div className="max-w-[46%] text-right">
          <div className="text-xs font-bold leading-snug text-slate-900 sm:text-sm">
            {endCity}
          </div>
          <div className="mt-0.5 text-[11px] font-bold" style={{ color: statusColor }}>
            {isBackup
              ? activeRisk === 'SAFE'
                ? t('Makes connection!', 'कनेक्शन मिल जाएगा!')
                : t('Tighter margin', 'कम अंतर')
              : activeRisk === 'CRITICAL'
                ? t('Likely missed', 'छूटने की संभावना')
                : activeRisk === 'AT_RISK'
                  ? t('Very tight', 'काफी कम समय')
                  : t('Arrives safely', 'सुरक्षित पहुंचेगी')}
          </div>
        </div>
      </div>
    </div>
  );
}
