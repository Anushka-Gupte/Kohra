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
  formatMinutesExact,
  stationName,
} from '../utils/format';
import { FogWindowGraphic } from './FogWindowGraphic';
import { IncomingRakeDominoChain } from './IncomingRakeDominoChain';
import { JourneyTrackAnimation } from './JourneyTrackAnimation';
import ReflectiveCard from './ReflectiveCard';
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

  // Pure local-time ISO helpers (YYYY-MM-DDTHH:MM) so backup preview math never shifts timezones
  const parseLocalIsoMs = (iso: string | null | undefined): number | null => {
    if (!iso) return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso);
    if (!m) return null;
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5])).getTime();
  };

  const addMinutesIso = (iso: string, mins: number): string => {
    const ms = parseLocalIsoMs(iso);
    if (ms === null) return iso;
    const dt = new Date(ms + mins * 60_000);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
  };

  // Active Arrival vs. Connection figures — switches live when previewing a backup option!
  const isPreviewLeg1 = Boolean(previewBackup && previewBackup.category === 'FRESH_RAKE_LEG1' && previewBackup.arrival_iso);
  const isPreviewLeg2 = Boolean(previewBackup && previewBackup.category === 'LATER_LEG2_CONNECTION' && previewBackup.departure_iso);
  const isPreviewActive = isPreviewLeg1 || isPreviewLeg2;

  const shownScheduledArrivalIso = isPreviewLeg1
    ? previewBackup!.arrival_iso!
    : prediction.scheduled_arrival_iso;
  const shownDelayMin = isPreviewLeg1
    ? (previewBackup!.predicted_delay_p50_min ?? 0)
    : prediction.total_p50_min;
  const shownExpectedArrivalIso = isPreviewLeg1
    ? addMinutesIso(shownScheduledArrivalIso, shownDelayMin)
    : prediction.predicted_arrival_p50_iso;
  const shownConnLabel = isPreviewLeg2 ? previewBackup!.title.replace(/^Rebook Leg 2 ->\s*/i, '') : risk.connection_label;
  const shownConnDepIso = isPreviewLeg2 ? previewBackup!.departure_iso! : risk.connection_departure_iso;

  const shownSlackMin = (() => {
    if (!isPreviewActive) return risk.predicted_slack_p50_min;
    const arrMs = parseLocalIsoMs(shownExpectedArrivalIso);
    const depMs = parseLocalIsoMs(shownConnDepIso);
    if (arrMs === null || depMs === null) return risk.predicted_slack_p50_min;
    return Math.round((depMs - arrMs) / 60_000) - risk.min_transfer_required_min;
  })();

  const shownRawGapMin = (() => {
    const arrMs = parseLocalIsoMs(shownExpectedArrivalIso);
    const depMs = parseLocalIsoMs(shownConnDepIso);
    if (arrMs === null || depMs === null) {
      return shownSlackMin + risk.min_transfer_required_min;
    }
    return Math.round((depMs - arrMs) / 60_000);
  })();

  const shownMissedByMin = shownSlackMin < 0 ? Math.abs(shownSlackMin) : 0;
  const shownRiskLevel = isPreviewActive ? previewBackup!.new_risk_level : risk.risk_level;
  const shownCritical = shownRiskLevel === 'CRITICAL';
  const shownRisky = shownRiskLevel === 'AT_RISK';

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

  const cardTint = isCritical ? '#FFF7F8' : isRisky ? '#FFFDF5' : '#F4FDF9';

  return (
    <ReflectiveCard
      theme="light"
      tint={cardTint}
      metalness={0.72}
      roughness={0.24}
      blurStrength={6}
      shine={1.25}
      glare={0.78}
      bevel={2.5}
      enableTilt={false}
      width="100%"
      height="auto"
      radius={22}
      flush
    >
      <section className="overflow-hidden">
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

        {/* Clear Human Arrival vs. Connection Cards (updates live when previewing a backup!) */}
        <div
          className={`rounded-xl border p-4 transition-colors sm:p-5 ${
            isPreviewActive
              ? 'border-emerald-300/90 bg-emerald-50/35'
              : 'border-slate-200/80 bg-white/95'
          }`}
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-sky-600" />
              At {transferCity} ({prediction.alighting_station})
              {isPreviewActive && (
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                  Backup preview
                </span>
              )}
            </span>
            <span>
              {shownRawGapMin <= 0 ? (
                <span className="text-rose-600">
                  Arrives ~{formatMinutesExact(Math.abs(shownRawGapMin))} after your connection leaves
                </span>
              ) : shownMissedByMin > 0 ? (
                <span className="text-rose-600">
                  Only ~{formatMinutesExact(shownRawGapMin)} left (needs {risk.min_transfer_required_min} min — {formatMinutesExact(shownMissedByMin)} short)
                </span>
              ) : (
                <span className="text-emerald-700">
                  ~{formatMinutesExact(shownSlackMin)} comfortable margin left
                  {isPreviewActive ? ' with backup' : ''}
                </span>
              )}
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            {/* 1. Scheduled Arrival */}
            <div className="rounded-xl bg-white/90 p-3.5 ring-1 ring-slate-200/70">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                1 · {isPreviewLeg1 ? 'Backup scheduled' : 'Scheduled arrival'}
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-xl font-extrabold text-slate-800">
                  {formatClockTime(shownScheduledArrivalIso)}
                </span>
                <span className="text-xs font-medium text-slate-500">
                  {formatFriendlyDateTime(shownScheduledArrivalIso).split('·')[1]?.trim()}
                </span>
              </div>
              <div className="mt-1 text-[11px] text-slate-400">
                Timetable arrival at {transferCity}
              </div>
            </div>

            {/* 2. Expected Arrival in Fog (right next to Scheduled so shift is instant!) */}
            <div
              className={`rounded-xl p-3.5 ring-1 transition-colors ${
                shownCritical
                  ? 'bg-rose-50 ring-rose-200'
                  : shownRisky
                    ? 'bg-amber-50 ring-amber-200'
                    : 'bg-emerald-50 ring-emerald-200'
              }`}
            >
              <div
                className={`text-[11px] font-semibold uppercase tracking-wide ${
                  shownCritical ? 'text-rose-700' : shownRisky ? 'text-amber-800' : 'text-emerald-700'
                }`}
              >
                2 · {isPreviewLeg1 ? 'Backup expected' : 'Expected in fog'}
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span
                  className={`text-xl font-extrabold ${
                    shownCritical ? 'text-rose-900' : shownRisky ? 'text-amber-950' : 'text-emerald-900'
                  }`}
                >
                  {formatClockTime(shownExpectedArrivalIso)}
                </span>
                <span
                  className={`text-xs font-medium ${
                    shownCritical ? 'text-rose-700/80' : shownRisky ? 'text-amber-800/80' : 'text-emerald-700/80'
                  }`}
                >
                  {formatFriendlyDateTime(shownExpectedArrivalIso).split('·')[1]?.trim()}
                </span>
              </div>
              <div
                className={`mt-1 text-[11px] font-medium ${
                  shownCritical
                    ? 'text-rose-700/90'
                    : shownRisky
                      ? 'text-amber-800/90'
                      : 'text-emerald-700/90'
                }`}
              >
                {shownDelayMin >= 10
                  ? `About ${formatDuration(shownDelayMin)} late`
                  : 'Expected right on time'}
              </div>
            </div>

            {/* 3. Onward Connection Leaves (with explicit date so next-day is crystal clear!) */}
            <div className="rounded-xl bg-sky-50/80 p-3.5 ring-1 ring-sky-200/80">
              <div className="truncate text-[11px] font-semibold uppercase tracking-wide text-sky-700">
                3 · {shownConnLabel} leaves
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-xl font-extrabold text-sky-950">
                  {formatClockTime(shownConnDepIso)}
                </span>
                <span className="text-xs font-semibold text-sky-800">
                  {formatFriendlyDateTime(shownConnDepIso).split('·')[1]?.trim()}
                </span>
              </div>
              <div className="mt-1 text-[11px] text-sky-700/85">
                Needs {risk.min_transfer_required_min} min transfer buffer
              </div>
            </div>
          </div>
        </div>

        {/* Visual Incoming Rake Domino Chain: Today's Live Status -> Turnaround -> Tomorrow's Fog -> Connection */}
        <IncomingRakeDominoChain
          prediction={prediction}
          risk={risk}
          stationsByCode={stationsByCode}
          worstCity={worstCity}
        />
      </div>
      </section>
    </ReflectiveCard>
  );
}
