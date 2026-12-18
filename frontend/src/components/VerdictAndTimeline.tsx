import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Home,
  MessageCircle,
  ShieldAlert,
} from 'lucide-react';
import { useState } from 'react';
import type { AlternativeOption, JourneyAnalysisReport, Station } from '../types';
import {
  formatClockTime,
  formatDuration,
  formatFriendlyDateTime,
  stationName,
} from '../utils/format';
import { FogWindowGraphic } from './FogWindowGraphic';
import { JourneyTrackAnimation } from './JourneyTrackAnimation';
import StarBorder from './StarBorder';

interface Props {
  report: JourneyAnalysisReport;
  stationsByCode: Record<string, Station>;
  previewBackup: AlternativeOption | null;
  onClearPreview: () => void;
}

export function VerdictAndTimeline({
  report,
  stationsByCode,
  previewBackup,
  onClearPreview,
}: Props) {
  const [copied, setCopied] = useState(false);
  const { prediction, connection_risk: risk, alternatives } = report;
  const isCritical = risk.risk_level === 'CRITICAL';
  const isRisky = risk.risk_level === 'AT_RISK';

  const transferCity = stationName(prediction.alighting_station, stationsByCode);
  const worstStop =
    prediction.stop_fog_trace.length > 0
      ? prediction.stop_fog_trace.reduce((min, cur) =>
          cur.visibility_m < min.visibility_m ? cur : min
        )
      : null;
  const worstCity = worstStop
    ? stationName(worstStop.station, stationsByCode)
    : transferCity;

  const bannerTheme = isCritical
    ? {
        box: 'border-rose-200 bg-gradient-to-br from-rose-50 via-white to-rose-50/40',
        pill: 'bg-rose-600 text-white',
        leaveBanner: 'bg-rose-600 text-white',
        leaveText: "Don't head to the station yet — switch before you leave home",
        icon: ShieldAlert,
        iconColor: 'text-rose-600',
        verdictTitle: 'High chance of missing your connection',
        verdictSub:
          'Heavy winter fog and incoming delays will likely make you miss this connection. Switch to a safer backup below before leaving home.',
      }
    : isRisky
      ? {
          box: 'border-amber-200 bg-gradient-to-br from-amber-50 via-white to-amber-50/40',
          pill: 'bg-amber-500 text-white',
          leaveBanner: 'bg-amber-500 text-white',
          leaveText: 'Check once more before booking your cab — keep a backup ready',
          icon: AlertTriangle,
          iconColor: 'text-amber-600',
          verdictTitle: 'Tight connection — keep a backup ready',
          verdictSub:
            'Your transfer margin is close to tomorrow’s fog delay range. Keep one of the safer options below ready in case delays grow.',
        }
      : {
          box: 'border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-emerald-50/40',
          pill: 'bg-emerald-600 text-white',
          leaveBanner: 'bg-emerald-600 text-white',
          leaveText: 'All clear — head to the station as planned',
          icon: CheckCircle2,
          iconColor: 'text-emerald-600',
          verdictTitle: 'You’re good to go — connection looks safe',
          verdictSub:
            'Your transfer buffer should comfortably cover tomorrow’s expected winter weather conditions.',
        };

  const StatusIcon = bannerTheme.icon;
  const missedByMin = risk.predicted_slack_p50_min < 0 ? Math.abs(risk.predicted_slack_p50_min) : 0;

  // Build warm Family / WhatsApp Update message (Idea #6)
  const buildFamilyUpdateText = (): string => {
    const topAlt = previewBackup || alternatives[0];
    const delayPart =
      prediction.total_p50_min >= 15
        ? `likely ~${formatDuration(prediction.total_p50_min)} late in winter fog (expected around ${formatClockTime(prediction.predicted_arrival_p50_iso)})`
        : `expected mostly on time`;

    if (isCritical || isRisky) {
      const backupNote = topAlt
        ? ` Planning to switch to "${topAlt.title}" instead so I don't miss my onward trip.`
        : '';
      return `Hi! Quick travel update from Kohra: My train ${prediction.train_number} ${prediction.train_name} to ${transferCity} is ${delayPart}, so I may miss ${risk.connection_label} (${formatClockTime(risk.connection_departure_iso)}).${backupNote}`;
    }
    return `Hi! Quick travel update from Kohra: My train ${prediction.train_number} ${prediction.train_name} to ${transferCity} is ${delayPart}, and my connection (${risk.connection_label} at ${formatClockTime(risk.connection_departure_iso)}) looks safe!`;
  };

  const handleCopyFamilyUpdate = async () => {
    try {
      await navigator.clipboard.writeText(buildFamilyUpdateText());
      setCopied(true);
      setTimeout(() => setCopied(false), 2400);
    } catch {
      // Fallback ignored silently if clipboard blocked
    }
  };

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(buildFamilyUpdateText())}`;

  return (
    <section className={`overflow-hidden rounded-2xl border shadow-soft ${bannerTheme.box}`}>
      {/* Idea #8: Leave Home or Wait? Smart Action Strip */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 text-xs font-bold ${bannerTheme.leaveBanner}`}
      >
        <span className="inline-flex items-center gap-2">
          <Home className="h-3.5 w-3.5" />
          Before you leave home: {bannerTheme.leaveText}
        </span>
        <div className="flex items-center gap-2">
          {/* Idea #6: Share with Family / WhatsApp */}
          <StarBorder
            as="a"
            href={whatsappUrl}
            target="_blank"
            rel="noreferrer"
            theme="dark"
            color="#FFFFFF"
            trailColor="#BAE6FD"
            backgroundColor="rgba(255, 255, 255, 0.18)"
            textColor="#FFFFFF"
            borderColor="rgba(255, 255, 255, 0.35)"
            radius={999}
            thickness={1.2}
            duration={4.2}
            glow={0.5}
            hover="lap"
            clickPulse={true}
            className="px-3 py-1 text-[11px] font-semibold backdrop-blur-sm"
          >
            <MessageCircle className="h-3.5 w-3.5" />
            Share on WhatsApp
          </StarBorder>
          <StarBorder
            type="button"
            theme="dark"
            color="#FFFFFF"
            trailColor="#BAE6FD"
            backgroundColor="rgba(255, 255, 255, 0.18)"
            textColor="#FFFFFF"
            borderColor="rgba(255, 255, 255, 0.35)"
            radius={999}
            thickness={1.2}
            duration={4.2}
            glow={0.5}
            hover="lap"
            clickPulse={true}
            onClick={() => void handleCopyFamilyUpdate()}
            className="px-3 py-1 text-[11px] font-semibold backdrop-blur-sm"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied!' : 'Copy Family Update'}
          </StarBorder>
        </div>
      </div>

      <div className="space-y-5 p-5 sm:p-7">
        {/* Top verdict + Frosted Window Graphic (Idea #3) */}
        <div className="grid items-center gap-5 lg:grid-cols-12">
          <div className="lg:col-span-7">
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
                <p className="mt-1 text-sm text-slate-600">{bannerTheme.verdictSub}</p>
              </div>
            </div>

            {/* Expected Delay Pill */}
            <div className="mt-4 inline-flex flex-wrap items-center gap-3 rounded-xl border border-slate-200/80 bg-white/95 px-4 py-2.5">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  Expected fog delay
                </div>
                <div className="text-xl font-extrabold text-slate-900">
                  {prediction.total_p50_min >= 10
                    ? `~${formatDuration(prediction.total_p50_min)}`
                    : 'On time'}
                </div>
              </div>
              {prediction.total_p85_min > prediction.total_p50_min + 15 && (
                <div className="border-l border-slate-200 pl-3 text-xs text-slate-500">
                  In heavier fog, could reach{' '}
                  <strong className="text-slate-800">
                    {formatDuration(prediction.total_p85_min)}
                  </strong>
                </div>
              )}
            </div>
          </div>

          {/* Idea #3: Look Out the Train Window */}
          <div className="lg:col-span-5">
            <FogWindowGraphic
              visibilityM={prediction.min_route_visibility_m}
              worstStationName={worstCity}
            />
          </div>
        </div>

        {/* Idea #4: Animated Train vs. Fog Journey Track */}
        <JourneyTrackAnimation
          prediction={prediction}
          risk={risk}
          stationsByCode={stationsByCode}
          previewBackup={previewBackup}
          onClearPreview={onClearPreview}
        />

        {/* Clear Human Arrival vs. Connection Cards */}
        <div className="rounded-xl border border-slate-200/80 bg-white/95 p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-500">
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
            <div className="rounded-xl bg-slate-50 p-3.5 ring-1 ring-slate-200/60">
              <div className="text-xs font-medium text-slate-500">Scheduled arrival</div>
              <div className="mt-1 text-lg font-bold text-slate-800">
                {formatClockTime(prediction.scheduled_arrival_iso)}
              </div>
              <div className="text-[11px] text-slate-400">
                {formatFriendlyDateTime(prediction.scheduled_arrival_iso).split('·')[1]?.trim()}
              </div>
            </div>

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
      </div>
    </section>
  );
}
