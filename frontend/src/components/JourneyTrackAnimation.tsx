import { RotateCcw, Sparkles } from 'lucide-react';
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

export function JourneyTrackAnimation({
  prediction,
  risk,
  stationsByCode,
  previewBackup,
  onClearPreview,
}: Props) {
  const isBackup = Boolean(previewBackup);
  const startCity = stationName(prediction.boarding_station, stationsByCode);
  const endCity = stationName(prediction.alighting_station, stationsByCode);

  const midStop =
    prediction.stop_fog_trace.length >= 3
      ? stationName(
          prediction.stop_fog_trace[Math.floor(prediction.stop_fog_trace.length / 2)].station,
          stationsByCode
        )
      : 'Fog Zone';

  const activeRisk = isBackup ? previewBackup!.new_risk_level : risk.risk_level;
  const isSlowed = !isBackup && prediction.total_p50_min >= 45;
  const activeDelay = isBackup
    ? (previewBackup?.predicted_delay_p50_min ?? 20)
    : prediction.total_p50_min;

  const trainColor = isBackup ? '#0284C7' : activeRisk === 'CRITICAL' ? '#E11D48' : '#2563EB';
  const trackHighlight =
    activeRisk === 'SAFE' ? '#10B981' : activeRisk === 'AT_RISK' ? '#F59E0B' : '#F43F5E';

  return (
    <div className="rounded-xl border border-slate-200/80 bg-white/95 p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
          {isBackup ? (
            <>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-emerald-700 ring-1 ring-emerald-200">
                <Sparkles className="h-3 w-3" />
                Previewing Backup
              </span>
              <span className="text-slate-900">{previewBackup?.title}</span>
            </>
          ) : (
            <span>
              Live Journey Simulation · {prediction.train_number} {prediction.train_name}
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
            Back to original train
          </StarBorder>
        ) : (
          <span className="text-[11px] font-medium text-slate-500">
            {isSlowed
              ? `Slows in fog near ${midStop} (~${formatDuration(activeDelay)} delay)`
              : 'Glides smoothly to transfer station'}
          </span>
        )}
      </div>

      {/* Animated SVG Railway Track */}
      <svg viewBox="0 0 520 98" className="h-auto w-full overflow-visible" aria-hidden="true">
        <defs>
          <radialGradient id="trackFogPocket" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#94A3B8" stopOpacity="0.48" />
            <stop offset="70%" stopColor="#CBD5E1" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Fog pocket cloud around midpoint when fog is heavy */}
        {!isBackup && prediction.max_route_fog_score >= 45 && (
          <g>
            <ellipse
              cx="248"
              cy="46"
              rx="86"
              ry="32"
              fill="url(#trackFogPocket)"
              className="animate-kohra-slow"
            />
            <text
              x="248"
              y="18"
              textAnchor="middle"
              fontSize="10"
              fontWeight="700"
              fill="#64748B"
            >
              Dense Fog Pocket ({midStop})
            </text>
          </g>
        )}

        {isBackup && (
          <text x="248" y="18" textAnchor="middle" fontSize="10" fontWeight="700" fill="#059669">
            Lighter Daylight Visibility · Reaches Before Connection!
          </text>
        )}

        {/* Base Railway Track & Sleepers */}
        <line x1="48" y1="54" x2="465" y2="54" stroke="#CBD5E1" strokeWidth="6" strokeLinecap="round" />
        <line
          x1="48"
          y1="54"
          x2="465"
          y2="54"
          stroke={trackHighlight}
          strokeWidth="2.5"
          strokeDasharray="6 6"
          opacity="0.7"
        />

        {/* Boarding Station Pin */}
        <circle cx="48" cy="54" r="6" fill="#0F172A" stroke="#FFFFFF" strokeWidth="2.5" />
        <text x="48" y="76" textAnchor="middle" fontSize="11" fontWeight="700" fill="#0F172A">
          {startCity}
        </text>
        <text x="48" y="90" textAnchor="middle" fontSize="10" fill="#64748B">
          {formatClockTime(
            isBackup && previewBackup?.departure_iso
              ? previewBackup.departure_iso
              : prediction.scheduled_departure_iso
          )}
        </text>

        {/* Connection Departure Flag (before or at transfer city) */}
        <g transform="translate(396, 18)">
          <line x1="0" y1="8" x2="0" y2="36" stroke={trackHighlight} strokeWidth="2" />
          <rect x="0" y="6" width="66" height="17" rx="4" fill={trackHighlight} />
          <text x="33" y="18" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#FFFFFF">
            Dep {formatClockTime(risk.connection_departure_iso)}
          </text>
        </g>

        {/* Transfer Station Pin */}
        <circle cx="465" cy="54" r="7" fill={trackHighlight} stroke="#FFFFFF" strokeWidth="2.5" />
        <text x="465" y="76" textAnchor="middle" fontSize="11" fontWeight="700" fill="#0F172A">
          {endCity}
        </text>
        <text x="465" y="90" textAnchor="middle" fontSize="10" fontWeight="600" fill={trackHighlight}>
          {isBackup
            ? activeRisk === 'SAFE'
              ? 'Makes connection!'
              : 'Tighter margin'
            : activeRisk === 'CRITICAL'
              ? 'Likely missed'
              : activeRisk === 'AT_RISK'
                ? 'Very tight'
                : 'Arrives safely'}
        </text>

        {/* Animated Gliding Train SVG */}
        <g
          key={isBackup ? `backup-${previewBackup?.title}` : `primary-${prediction.train_number}`}
          className={isSlowed ? 'animate-train-delayed' : 'animate-train-backup'}
        >
          <g transform="translate(36, 36)">
            {/* Subtle headlight beam */}
            <polygon points="48,10 68,2 68,18" fill="#FEF08A" opacity="0.65" />
            {/* Sleek train body */}
            <rect x="0" y="3" width="46" height="14" rx="4" fill={trainColor} />
            {/* Aerodynamic nose */}
            <path d="M40,3 L48,6 C51,8 51,14 48,16 L40,17 Z" fill={trainColor} />
            {/* Coach windows */}
            <rect x="6" y="6.5" width="7" height="4.5" rx="1" fill="#E0F2FE" />
            <rect x="16" y="6.5" width="7" height="4.5" rx="1" fill="#E0F2FE" />
            <rect x="26" y="6.5" width="7" height="4.5" rx="1" fill="#E0F2FE" />
            <rect x="36" y="6.5" width="7" height="4.5" rx="1" fill="#FFFFFF" />
            {/* Headlight dot */}
            <circle cx="48.5" cy="12" r="1.6" fill="#FDE047" />
          </g>
        </g>
      </svg>
    </div>
  );
}
