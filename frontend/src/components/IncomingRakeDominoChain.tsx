import { ArrowRight, CloudFog, Flag, RefreshCw, TrainFront } from 'lucide-react';
import { motion } from 'motion/react';
import type { ConnectionRisk, DelayPrediction, Station } from '../types';
import { formatDuration, stationName } from '../utils/format';

interface Props {
  prediction: DelayPrediction;
  risk: ConnectionRisk;
  stationsByCode: Record<string, Station>;
  worstCity: string;
}

interface DominoStep {
  tag: string;
  title: string;
  metric: string;
  detail: string;
  tone: 'emerald' | 'sky' | 'amber' | 'rose';
  icon: typeof TrainFront;
}

const TONE_STYLES: Record<
  DominoStep['tone'],
  { card: string; badge: string; metric: string; iconBg: string }
> = {
  emerald: {
    card: 'border-emerald-200/80 bg-gradient-to-br from-emerald-50/75 via-white to-white',
    badge: 'bg-emerald-100/90 text-emerald-800',
    metric: 'text-emerald-800',
    iconBg: 'bg-emerald-50 text-emerald-700 ring-emerald-200/80',
  },
  sky: {
    card: 'border-sky-200/80 bg-gradient-to-br from-sky-50/75 via-white to-white',
    badge: 'bg-sky-100/90 text-sky-800',
    metric: 'text-sky-900',
    iconBg: 'bg-sky-50 text-sky-700 ring-sky-200/80',
  },
  amber: {
    card: 'border-amber-200/90 bg-gradient-to-br from-amber-50/80 via-white to-white',
    badge: 'bg-amber-100 text-amber-900',
    metric: 'text-amber-900',
    iconBg: 'bg-amber-50 text-amber-700 ring-amber-200/80',
  },
  rose: {
    card: 'border-rose-200/90 bg-gradient-to-br from-rose-50/80 via-white to-white',
    badge: 'bg-rose-100 text-rose-800',
    metric: 'text-rose-800',
    iconBg: 'bg-rose-50 text-rose-700 ring-rose-200/80',
  },
};

export function IncomingRakeDominoChain({
  prediction,
  risk,
  stationsByCode,
  worstCity,
}: Props) {
  const boardCity = stationName(prediction.boarding_station, stationsByCode);
  const incomingNum = prediction.incoming_train_number;
  const incomingDelay = Math.max(0, Math.round(prediction.incoming_delay_min));
  const spillover = Math.max(0, Math.round(prediction.origin_spillover_min));
  const totalDelay = Math.max(0, Math.round(prediction.total_p50_min));
  const enRouteFogAdded = Math.max(0, totalDelay - spillover);
  const minVis = Math.round(prediction.min_route_visibility_m);
  const isFresh = prediction.is_fresh_origin_rake && !incomingNum;

  const step1Tone: DominoStep['tone'] = isFresh
    ? 'emerald'
    : incomingDelay >= 90
      ? 'rose'
      : incomingDelay >= 30
        ? 'amber'
        : 'emerald';

  const step2Tone: DominoStep['tone'] =
    spillover >= 60 ? 'rose' : spillover >= 15 ? 'amber' : 'emerald';

  const step3Tone: DominoStep['tone'] =
    minVis <= 220 || enRouteFogAdded >= 90
      ? 'rose'
      : minVis <= 600 || enRouteFogAdded >= 35
        ? 'amber'
        : 'sky';

  const step4Tone: DominoStep['tone'] =
    risk.risk_level === 'CRITICAL'
      ? 'rose'
      : risk.risk_level === 'AT_RISK'
        ? 'amber'
        : 'emerald';

  const steps: DominoStep[] = [
    {
      tag: 'TODAY',
      title: incomingNum ? `Incoming Train ${incomingNum}` : 'Fresh Origin Coaches',
      metric: isFresh
        ? 'Ready at yard'
        : incomingDelay >= 10
          ? `~${formatDuration(incomingDelay)} late now`
          : 'Running on time',
      detail: incomingNum
        ? `Same coaches turn around at ${boardCity}`
        : `No late incoming train linked at ${boardCity}`,
      tone: step1Tone,
      icon: TrainFront,
    },
    {
      tag: 'TURNAROUND',
      title: `At ${boardCity}`,
      metric: spillover >= 15 ? `+${formatDuration(spillover)} carried over` : 'Starts on schedule',
      detail:
        spillover >= 15
          ? 'Inherited delay after cleaning & turnaround'
          : 'Turnaround buffer absorbs today’s status',
      tone: step2Tone,
      icon: RefreshCw,
    },
    {
      tag: 'TOMORROW',
      title: `Fog near ${worstCity}`,
      metric: enRouteFogAdded >= 10 ? `+~${formatDuration(enRouteFogAdded)} in fog` : 'Minimal fog delay',
      detail: `Lowest route visibility ~${minVis}m`,
      tone: step3Tone,
      icon: CloudFog,
    },
    {
      tag: 'CONNECTION',
      title: risk.connection_label,
      metric:
        risk.risk_level === 'CRITICAL'
          ? `${risk.miss_probability_pct}% likely missed`
          : risk.risk_level === 'AT_RISK'
            ? `Tight · ${risk.miss_probability_pct}% risk`
            : 'Safe to catch',
      detail:
        totalDelay >= 10
          ? `Total expected delay: ~${formatDuration(totalDelay)}`
          : 'Expected mostly on time',
      tone: step4Tone,
      icon: Flag,
    },
  ];

  const headerPill =
    spillover >= 45
      ? { text: `+${formatDuration(spillover)} ripple from today`, cls: 'bg-rose-50 text-rose-700 ring-rose-200/80' }
      : spillover >= 15
        ? { text: `+${formatDuration(spillover)} carryover delay`, cls: 'bg-amber-50 text-amber-800 ring-amber-200/80' }
        : { text: 'No carryover delay from today', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200/80' };

  const summarySentence =
    spillover >= 15 && incomingNum
      ? `Because incoming train ${incomingNum} is running ~${formatDuration(incomingDelay)} late today, tomorrow’s ${prediction.train_number} inherits ~${formatDuration(spillover)} before even entering morning fog near ${worstCity}.`
      : incomingNum
        ? `Incoming train ${incomingNum} isn’t adding departure delay at ${boardCity} — tomorrow’s arrival mainly depends on winter visibility (~${minVis}m) near ${worstCity}.`
        : `${prediction.train_number} starts with fresh coaches at ${boardCity}, so tomorrow’s timing depends mainly on route fog (~${minVis}m) near ${worstCity}.`;

  return (
    <div className="rounded-xl border border-[#4A749C]/22 bg-white/88 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.92)] backdrop-blur-sm sm:p-5">
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wide text-[#0C4A6E]">
            Today → Tomorrow Delay Ripple
          </h4>
          <p className="mt-0.5 text-xs text-slate-500">
            How today’s live incoming train status carries into tomorrow’s connection
          </p>
        </div>
        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ring-1 ${headerPill.cls}`}>
          {headerPill.text}
        </span>
      </div>

      {/* 4-Step Animated Domino Chain */}
      <div className="grid gap-2.5 md:grid-cols-4 md:gap-3">
        {steps.map((step, index) => {
          const style = TONE_STYLES[step.tone];
          const Icon = step.icon;
          const isLast = index === steps.length - 1;

          return (
            <motion.div
              key={step.tag}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, delay: index * 0.08, ease: [0.22, 1, 0.36, 1] }}
              className="relative flex flex-col"
            >
              <div
                className={`flex h-full flex-col justify-between rounded-xl border p-3.5 shadow-sm ${style.card}`}
              >
                <div>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-bold tracking-wider ${style.badge}`}
                    >
                      {step.tag}
                    </span>
                    <span
                      className={`flex h-6 w-6 items-center justify-center rounded-lg ring-1 ${style.iconBg}`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                  </div>
                  <div className="truncate text-xs font-semibold text-slate-600">{step.title}</div>
                  <div className={`mt-1 text-sm font-extrabold leading-snug ${style.metric}`}>
                    {step.metric}
                  </div>
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-slate-500">{step.detail}</p>
              </div>

              {/* Subtle Domino Connector Arrow on Desktop */}
              {!isLast && (
                <div
                  className="pointer-events-none absolute -right-3 top-1/2 z-10 hidden h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full border border-[#4A749C]/25 bg-white text-sky-700 shadow-sm md:flex"
                  aria-hidden="true"
                >
                  <ArrowRight className="h-3 w-3" />
                </div>
              )}
            </motion.div>
          );
        })}
      </div>

      {/* Plain-English Takeaway Line */}
      <p className="mt-3 rounded-lg bg-[#F4F9FF]/90 px-3 py-2 text-xs leading-relaxed text-slate-600 ring-1 ring-sky-100">
        {summarySentence}
      </p>
    </div>
  );
}
