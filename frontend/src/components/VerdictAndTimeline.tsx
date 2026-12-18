import { AlertTriangle, CheckCircle2, Clock, ShieldAlert } from 'lucide-react';
import type { JourneyAnalysisReport, Station } from '../types';
import {
  formatClockTime,
  formatDuration,
  formatFriendlyDateTime,
  stationName,
} from '../utils/format';

interface Props {
  report: JourneyAnalysisReport;
  stationsByCode: Record<string, Station>;
}

export function VerdictAndTimeline({ report, stationsByCode }: Props) {
  const { prediction, connection_risk: risk } = report;
  const isCritical = risk.risk_level === 'CRITICAL';
  const isRisky = risk.risk_level === 'AT_RISK';

  const bannerTheme = isCritical
    ? {
        box: 'border-rose-200 bg-gradient-to-br from-rose-50 via-white to-rose-50/40',
        pill: 'bg-rose-600 text-white',
        icon: ShieldAlert,
        iconColor: 'text-rose-600',
        verdictTitle: 'High chance of missing your connection',
        verdictSub:
          'Heavy fog and incoming delays will likely make you miss this connection. Switch to a safer backup before leaving home.',
      }
    : isRisky
      ? {
          box: 'border-amber-200 bg-gradient-to-br from-amber-50 via-white to-amber-50/40',
          pill: 'bg-amber-500 text-white',
          icon: AlertTriangle,
          iconColor: 'text-amber-600',
          verdictTitle: 'Tight connection — keep a backup ready',
          verdictSub:
            'Your buffer is close to tomorrow’s fog delay range. Keep one of the backup options below ready in case delays worsen.',
        }
      : {
          box: 'border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-emerald-50/40',
          pill: 'bg-emerald-600 text-white',
          icon: CheckCircle2,
          iconColor: 'text-emerald-600',
          verdictTitle: 'You’re good to go — connection looks safe',
          verdictSub:
            'Your transfer buffer should comfortably cover tomorrow’s expected winter weather conditions.',
        };

  const StatusIcon = bannerTheme.icon;
  const transferCity = stationName(prediction.alighting_station, stationsByCode);

  const missedByMin = risk.predicted_slack_p50_min < 0 ? Math.abs(risk.predicted_slack_p50_min) : 0;

  return (
    <section className={`rounded-2xl border p-5 shadow-soft sm:p-7 ${bannerTheme.box}`}>
      {/* Top verdict header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="mt-0.5 rounded-xl bg-white p-2.5 shadow-sm ring-1 ring-slate-200/70">
            <StatusIcon className={`h-6 w-6 ${bannerTheme.iconColor}`} />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-full px-3 py-0.5 text-xs font-bold tracking-wide ${bannerTheme.pill}`}
              >
                {isCritical
                  ? `${risk.miss_probability_pct}% chance of missing`
                  : isRisky
                    ? `${risk.miss_probability_pct}% miss risk`
                    : 'Safe Connection'}
              </span>
              <span className="text-xs font-medium text-slate-500">
                {prediction.train_number} · {prediction.train_name}
              </span>
            </div>
            <h2 className="mt-2 text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
              {bannerTheme.verdictTitle}
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-slate-600">{bannerTheme.verdictSub}</p>
          </div>
        </div>

        {/* Delay Summary Box */}
        <div className="rounded-xl border border-slate-200/80 bg-white px-4 py-3 text-left sm:text-right">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            Expected fog delay
          </div>
          <div className="mt-0.5 text-2xl font-extrabold text-slate-900">
            {prediction.total_p50_min >= 10
              ? `~${formatDuration(prediction.total_p50_min)}`
              : 'On time'}
          </div>
          {prediction.total_p85_min > prediction.total_p50_min + 15 && (
            <div className="text-xs text-slate-500">
              Could reach {formatDuration(prediction.total_p85_min)}
            </div>
          )}
        </div>
      </div>

      {/* Clear Human Timeline Card */}
      <div className="mt-6 rounded-xl border border-slate-200/80 bg-white/95 p-4 sm:p-5">
        <div className="mb-3 flex items-center justify-between text-xs font-semibold text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-sky-600" />
            At {transferCity} ({prediction.alighting_station})
          </span>
          <span>
            {missedByMin > 0 ? (
              <span className="text-rose-600">
                Expected ~{formatDuration(missedByMin)} too late for transfer
              </span>
            ) : (
              <span className="text-emerald-700">
                ~{formatDuration(risk.predicted_slack_p50_min)} comfortable margin left
              </span>
            )}
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          {/* Scheduled Arrival */}
          <div className="rounded-xl bg-slate-50 p-3.5 ring-1 ring-slate-200/60">
            <div className="text-xs font-medium text-slate-500">Scheduled arrival</div>
            <div className="mt-1 text-lg font-bold text-slate-800">
              {formatClockTime(prediction.scheduled_arrival_iso)}
            </div>
            <div className="text-[11px] text-slate-400">
              {formatFriendlyDateTime(prediction.scheduled_arrival_iso).split('·')[1]?.trim()}
            </div>
          </div>

          {/* Onward Connection */}
          <div className="rounded-xl bg-sky-50/70 p-3.5 ring-1 ring-sky-200/70">
            <div className="truncate text-xs font-medium text-sky-800">
              {risk.connection_label} leaves
            </div>
            <div className="mt-1 text-lg font-bold text-sky-950">
              {formatClockTime(risk.connection_departure_iso)}
            </div>
            <div className="text-[11px] text-sky-700/80">
              Needs {risk.min_transfer_required_min} min transfer time
            </div>
          </div>

          {/* Expected Arrival in Fog */}
          <div
            className={`rounded-xl p-3.5 ring-1 ${
              isCritical
                ? 'bg-rose-50 ring-rose-200'
                : isRisky
                  ? 'bg-amber-50 ring-amber-200'
                  : 'bg-emerald-50 ring-emerald-200'
            }`}
          >
            <div
              className={`text-xs font-medium ${
                isCritical ? 'text-rose-700' : isRisky ? 'text-amber-800' : 'text-emerald-700'
              }`}
            >
              Expected arrival in fog
            </div>
            <div
              className={`mt-1 text-lg font-bold ${
                isCritical ? 'text-rose-900' : isRisky ? 'text-amber-950' : 'text-emerald-900'
              }`}
            >
              {formatClockTime(prediction.predicted_arrival_p50_iso)}
            </div>
            <div
              className={`text-[11px] ${
                isCritical
                  ? 'text-rose-700/80'
                  : isRisky
                    ? 'text-amber-800/80'
                    : 'text-emerald-700/80'
              }`}
            >
              {prediction.total_p50_min >= 10
                ? `About ${formatDuration(prediction.total_p50_min)} behind schedule`
                : 'Expected right on time'}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
