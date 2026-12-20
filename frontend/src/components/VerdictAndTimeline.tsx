import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Home,
  MessageCircle,
  ShieldAlert,
  Square,
  Volume2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useLanguage } from '../i18n/LanguageContext';
import { useVoice } from '../i18n/VoiceContext';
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
  const { lang, isHi, t } = useLanguage();
  const { isSupported: voiceSupported, speakingSource, speakSummary, stop: stopVoice } = useVoice();
  const [copied, setCopied] = useState(false);
  const { prediction, connection_risk: risk, alternatives } = report;
  const isCritical = risk.risk_level === 'CRITICAL';
  const isRisky = risk.risk_level === 'AT_RISK';
  const isSpeakingSummary = speakingSource === 'summary';

  const boardCity = stationName(prediction.boarding_station, stationsByCode, lang);
  const transferCity = stationName(prediction.alighting_station, stationsByCode, lang);

  useEffect(() => {
    stopVoice();
  }, [prediction.train_number, prediction.travel_date, stopVoice]);
  const worstStop =
    prediction.stop_fog_trace.length > 0
      ? prediction.stop_fog_trace.reduce((min, cur) =>
          cur.visibility_m < min.visibility_m ? cur : min
        )
      : null;
  const worstCity = worstStop
    ? stationName(worstStop.station, stationsByCode, lang)
    : transferCity;

  const bannerTheme = isCritical
    ? {
        pill: 'bg-rose-600 text-white',
        leaveBanner: 'bg-rose-600 text-white',
        leaveText: t(
          "Don't head to the station yet — switch before you leave home",
          'अभी स्टेशन के लिए न निकलें — घर से निकलने से पहले ट्रेन बदलें'
        ),
        icon: ShieldAlert,
        iconColor: 'text-rose-600',
        verdictTitle: t(
          'High chance of missing your connection',
          'आपका आगे का कनेक्शन छूटने की पूरी संभावना है'
        ),
        verdictSub: t(
          'Heavy winter fog and incoming delays will likely make you miss this connection. Switch to a safer backup below before leaving home.',
          'घने कोहरे और पिछली ट्रेन की देरी के कारण यह कनेक्शन छूट सकता है। घर से निकलने से पहले नीचे दिया गया सुरक्षित विकल्प चुनें।'
        ),
      }
    : isRisky
      ? {
          pill: 'bg-amber-500 text-white',
          leaveBanner: 'bg-amber-500 text-white',
          leaveText: t(
            'Check once more before booking your cab — keep a backup ready',
            'कैब बुक करने से पहले एक बार फिर जांचें — बैकअप ट्रेन तैयार रखें'
          ),
          icon: AlertTriangle,
          iconColor: 'text-amber-600',
          verdictTitle: t(
            'Tight connection — keep a backup ready',
            'समय कम है — एक बैकअप विकल्प तैयार रखें'
          ),
          verdictSub: t(
            'Your transfer margin is close to tomorrow’s fog delay range. Keep one of the safer options below ready in case delays grow.',
            'आपका ट्रांसफ़र समय कोहरे की संभावित देरी के बहुत क़रीब है। अगर देरी बढ़े तो नीचे दिया सुरक्षित विकल्प तैयार रखें।'
          ),
        }
      : {
          pill: 'bg-emerald-600 text-white',
          leaveBanner: 'bg-emerald-600 text-white',
          leaveText: t(
            'All clear — head to the station as planned',
            'सब ठीक है — तय समय पर स्टेशन के लिए निकलें'
          ),
          icon: CheckCircle2,
          iconColor: 'text-emerald-600',
          verdictTitle: t(
            'You’re good to go — connection looks safe',
            'निश्चिंत रहें — आपका आगे का कनेक्शन सुरक्षित है'
          ),
          verdictSub: t(
            'Your transfer buffer should comfortably cover tomorrow’s expected winter weather conditions.',
            'आपके पास पर्याप्त समय है और कल के मौसम में कनेक्शन आराम से मिल जाना चाहिए।'
          ),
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
  const isPreviewLeg1 = Boolean(
    previewBackup && previewBackup.category === 'FRESH_RAKE_LEG1' && previewBackup.arrival_iso
  );
  const isPreviewLeg2 = Boolean(
    previewBackup && previewBackup.category === 'LATER_LEG2_CONNECTION' && previewBackup.departure_iso
  );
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
  const shownConnLabel = isPreviewLeg2
    ? previewBackup!.title.replace(/^Rebook Leg 2 ->\s*/i, '')
    : risk.connection_label;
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

  // Build warm Family / WhatsApp Update message in English OR natural Hindi
  const buildFamilyUpdateText = (): string => {
    const topAlt = previewBackup || alternatives[0];
    if (isHi) {
      const delayPart =
        prediction.total_p50_min >= 15
          ? `कोहरे की वजह से लगभग ${formatDuration(prediction.total_p50_min, 'hi')} लेट होने की संभावना है (${transferCity} पहुँचने का अनुमान: ${formatClockTime(prediction.predicted_arrival_p50_iso, 'hi')})`
          : `लगभग समय पर पहुँचने की उम्मीद है`;

      if (isCritical || isRisky) {
        const swapPart = topAlt
          ? ` इसलिए हम पहले से ही "${topAlt.title}" लेने की सोच रहे हैं ताकि ${formatClockTime(risk.connection_departure_iso, 'hi')} वाला कनेक्शन न छूटे।`
          : ` इसलिए हम ${transferCity} पर ${formatClockTime(risk.connection_departure_iso, 'hi')} वाले कनेक्शन के लिए दूसरा विकल्प देख रहे हैं।`;
        return `नमस्ते! यात्रा अपडेट (कोहरा ऐप): मेरी ट्रेन ${prediction.train_number} ${prediction.train_name} ${delayPart}।${swapPart}`;
      }
      return `नमस्ते! यात्रा अपडेट (कोहरा ऐप): मेरी ट्रेन ${prediction.train_number} ${prediction.train_name} ${delayPart}। ${transferCity} पर ${formatClockTime(risk.connection_departure_iso, 'hi')} वाला आगे का कनेक्शन सुरक्षित लग रहा है।`;
    }

    const delayPart =
      prediction.total_p50_min >= 15
        ? `likely ~${formatDuration(prediction.total_p50_min)} late in winter fog (expected around ${formatClockTime(prediction.predicted_arrival_p50_iso)})`
        : `expected mostly on time`;

    if (isCritical || isRisky) {
      const swapPart = topAlt
        ? ` Switching/planning "${topAlt.title}" so I don't miss my ${formatClockTime(risk.connection_departure_iso)} connection at ${transferCity}.`
        : ` Keeping a backup plan ready for my ${formatClockTime(risk.connection_departure_iso)} connection at ${transferCity}.`;
      return `Winter travel update via Kohra: Train ${prediction.train_number} ${prediction.train_name} is ${delayPart}.${swapPart}`;
    }

    return `Winter travel update via Kohra: Train ${prediction.train_number} ${prediction.train_name} is ${delayPart}. My ${formatClockTime(risk.connection_departure_iso)} connection at ${transferCity} looks comfortable!`;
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

  // Calm, natural 15-second spoken travel briefing (en-IN or hi-IN)
  const buildSpokenSummaryText = (): string => {
    const spacedTrainNo = prediction.train_number.split('').join(' ');
    const topAlt = previewBackup || alternatives[0];
    const expArr = formatClockTime(prediction.predicted_arrival_p50_iso, lang);
    const connDep = formatClockTime(risk.connection_departure_iso, lang);

    if (isHi) {
      const delaySentence =
        prediction.total_p50_min >= 10
          ? `सर्दियों के कोहरे में लगभग ${formatDuration(prediction.total_p50_min, 'hi')} देरी से चलने की संभावना है और ${transferCity} पर आगमन लगभग ${expArr} के आसपास हो सकता है।`
          : `फिलहाल लगभग समय पर चलने की उम्मीद है और ${transferCity} पर आगमन ${expArr} के आसपास संभावित है।`;

      if (isCritical) {
        const altSentence = topAlt
          ? ` अभी स्टेशन के लिए न निकलें — इसके बजाय ${topAlt.title} का सुरक्षित विकल्प देखें।`
          : ' अभी स्टेशन के लिए न निकलें और नीचे दिए गए सुरक्षित विकल्प देखें।';
        return `कोहरा यात्रा अपडेट। आपकी ट्रेन ${spacedTrainNo} ${prediction.train_name}, ${boardCity} से ${transferCity} के लिए, ${delaySentence} आपके ${connDep} वाले आगे के कनेक्शन के छूटने का ${risk.miss_probability_pct} प्रतिशत जोखिम है।${altSentence}`;
      }
      if (isRisky) {
        const altSentence = topAlt
          ? ` कैब बुक करने से पहले एक बार फिर जांचें और ${topAlt.title} को बैकअप के तौर पर तैयार रखें।`
          : ' कैब बुक करने से पहले एक बार फिर जांच लें और बैकअप विकल्प तैयार रखें।';
        return `कोहरा यात्रा अपडेट। आपकी ट्रेन ${spacedTrainNo} ${prediction.train_name}, ${boardCity} से ${transferCity} के लिए, ${delaySentence} आपके ${connDep} वाले आगे के कनेक्शन के लिए समय काफी कम है और छूटने का ${risk.miss_probability_pct} प्रतिशत जोखिम है।${altSentence}`;
      }
      return `कोहरा यात्रा अपडेट। आपकी ट्रेन ${spacedTrainNo} ${prediction.train_name}, ${boardCity} से ${transferCity} के लिए, ${delaySentence} आपके ${connDep} वाले आगे के कनेक्शन के लिए पर्याप्त समय है। सब ठीक है — आप तय समय पर स्टेशन के लिए निकल सकते हैं।`;
    }

    const delaySentence =
      prediction.total_p50_min >= 10
        ? `is expected to run about ${formatDuration(prediction.total_p50_min)} late in winter fog, arriving at ${transferCity} around ${expArr}.`
        : `is currently expected to run mostly on time, arriving at ${transferCity} around ${expArr}.`;

    if (isCritical) {
      const altSentence = topAlt
        ? ` Don't head to the station yet — consider ${topAlt.title} instead before leaving home.`
        : " Don't head to the station yet — check the safer backup options below before leaving home.";
      return `Kohra travel briefing. Your train ${spacedTrainNo} ${prediction.train_name} from ${boardCity} to ${transferCity} ${delaySentence} Your ${connDep} onward connection has a ${risk.miss_probability_pct} percent chance of being missed.${altSentence}`;
    }
    if (isRisky) {
      const altSentence = topAlt
        ? ` Check once more before booking your cab and keep ${topAlt.title} ready as a backup.`
        : ' Check once more before booking your cab and keep a backup option ready.';
      return `Kohra travel briefing. Your train ${spacedTrainNo} ${prediction.train_name} from ${boardCity} to ${transferCity} ${delaySentence} Your ${connDep} onward connection is tight with a ${risk.miss_probability_pct} percent miss risk.${altSentence}`;
    }
    return `Kohra travel briefing. Your train ${spacedTrainNo} ${prediction.train_name} from ${boardCity} to ${transferCity} ${delaySentence} Your ${connDep} onward connection looks comfortable. All clear — you can head to the station as planned.`;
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
      {/* Before You Leave Home Action Strip */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 text-xs font-bold ${bannerTheme.leaveBanner}`}
      >
        <span className="inline-flex items-center gap-2">
          <Home className="h-3.5 w-3.5" />
          {t('Before you leave home:', 'घर से निकलने से पहले:')} {bannerTheme.leaveText}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {voiceSupported && (
            <StarBorder
              type="button"
              data-no-speak="true"
              theme="dark"
              color="#FFFFFF"
              trailColor="#BAE6FD"
              backgroundColor={isSpeakingSummary ? 'rgba(255, 255, 255, 0.34)' : 'rgba(255, 255, 255, 0.18)'}
              textColor="#FFFFFF"
              borderColor={isSpeakingSummary ? 'rgba(255, 255, 255, 0.7)' : 'rgba(255, 255, 255, 0.35)'}
              radius={999}
              thickness={1.2}
              duration={4.2}
              glow={0.5}
              hover="lap"
              clickPulse={true}
              aria-pressed={isSpeakingSummary}
              onClick={() => speakSummary(buildSpokenSummaryText())}
              className="px-3 py-1 text-[11px] font-semibold backdrop-blur-sm"
            >
              {isSpeakingSummary ? (
                <Square className="h-3 w-3 fill-current" />
              ) : (
                <Volume2 className="h-3.5 w-3.5" />
              )}
              {isSpeakingSummary
                ? t('Stop Audio', 'आवाज़ रोकें')
                : t('Listen Summary', 'सारांश सुनें')}
            </StarBorder>
          )}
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
            {t('Share on WhatsApp', 'WhatsApp पर भेजें')}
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
            {copied
              ? t('Copied!', 'कॉपी हो गया!')
              : t('Copy Family Update', 'परिवार के लिए कॉपी करें')}
          </StarBorder>
        </div>
      </div>

      <div className="space-y-5 p-5 sm:p-7">
        {/* Top verdict + Frosted Window Graphic */}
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
                      ? t(
                          `${risk.miss_probability_pct}% chance of missing`,
                          `${risk.miss_probability_pct}% छूटने की संभावना`
                        )
                      : isRisky
                        ? t(
                            `${risk.miss_probability_pct}% miss risk`,
                            `${risk.miss_probability_pct}% छूटने का जोखिम`
                          )
                        : t('Safe connection', 'कनेक्शन सुरक्षित')}
                  </span>
                  <span className="text-xs font-medium text-slate-500">
                    {prediction.train_number} · {prediction.train_name}
                  </span>
                </div>
                <h2 className="mt-2 text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
                  {bannerTheme.verdictTitle}
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                  {bannerTheme.verdictSub}
                </p>
              </div>
            </div>

            {/* Clean expected delay readout */}
            <div className="mt-4 inline-flex flex-wrap items-center gap-3 rounded-xl border border-slate-200/80 bg-white/95 px-4 py-2.5 shadow-sm">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  {t('Expected fog delay', 'कोहरे से संभावित देरी')}
                </div>
                <div className="text-xl font-extrabold text-slate-900">
                  {prediction.total_p50_min >= 10
                    ? `~${formatDuration(prediction.total_p50_min, lang)}`
                    : t('On time', 'समय पर')}
                </div>
              </div>
              {prediction.total_p85_min > prediction.total_p50_min + 15 && (
                <div className="border-l border-slate-200 pl-3 text-xs text-slate-500">
                  {t('In heavier fog, could reach', 'अधिक कोहरे में बढ़कर हो सकती है')}{' '}
                  <strong className="text-slate-800">
                    {formatDuration(prediction.total_p85_min, lang)}
                  </strong>
                </div>
              )}
            </div>
          </div>

          {/* Photorealistic Look Out the Train Window */}
          <div className="lg:col-span-5">
            <FogWindowGraphic
              visibilityM={prediction.min_route_visibility_m}
              worstStationName={worstCity}
            />
          </div>
        </div>

        {/* Animated Indian Railways Train vs. Fog Track */}
        <JourneyTrackAnimation
          prediction={prediction}
          risk={risk}
          stationsByCode={stationsByCode}
          previewBackup={previewBackup}
          onClearPreview={onClearPreview}
        />

        {/* Clear Chronological Arrival vs. Connection Cards */}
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
              {t(`At ${transferCity}`, `${transferCity} पर`)} ({prediction.alighting_station})
              {isPreviewActive && (
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                  {t('Backup preview', 'बैकअप प्रीव्यू')}
                </span>
              )}
            </span>
            <span>
              {shownRawGapMin <= 0 ? (
                <span className="text-rose-600">
                  {t(
                    `Arrives ~${formatMinutesExact(Math.abs(shownRawGapMin), lang)} after your connection leaves`,
                    `कनेक्शन छूटने के ~${formatMinutesExact(Math.abs(shownRawGapMin), lang)} बाद पहुँचेगी`
                  )}
                </span>
              ) : shownMissedByMin > 0 ? (
                <span className="text-rose-600">
                  {t(
                    `Only ~${formatMinutesExact(shownRawGapMin, lang)} left (needs ${risk.min_transfer_required_min} min — ${formatMinutesExact(shownMissedByMin, lang)} short)`,
                    `सिर्फ़ ~${formatMinutesExact(shownRawGapMin, lang)} बचे (${risk.min_transfer_required_min} मिनट चाहिए — ${formatMinutesExact(shownMissedByMin, lang)} कम)`
                  )}
                </span>
              ) : (
                <span className="text-emerald-700">
                  {t(
                    `~${formatMinutesExact(shownSlackMin, lang)} comfortable margin left${isPreviewActive ? ' with backup' : ''}`,
                    `${isPreviewActive ? 'बैकअप के साथ ' : ''}~${formatMinutesExact(shownSlackMin, lang)} का आरामदायक समय बचेगा`
                  )}
                </span>
              )}
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            {/* 1. Scheduled Arrival */}
            <div className="rounded-xl bg-white/90 p-3.5 ring-1 ring-slate-200/70">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                1 ·{' '}
                {isPreviewLeg1
                  ? t('Backup scheduled', 'बैकअप निर्धारित')
                  : t('Scheduled arrival', 'निर्धारित आगमन')}
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-xl font-extrabold text-slate-800">
                  {formatClockTime(shownScheduledArrivalIso, lang)}
                </span>
                <span className="text-xs font-medium text-slate-500">
                  {formatFriendlyDateTime(shownScheduledArrivalIso, lang).split('·')[1]?.trim()}
                </span>
              </div>
              <div className="mt-1 text-[11px] text-slate-400">
                {t(`Timetable arrival at ${transferCity}`, `${transferCity} का तय समय`)}
              </div>
            </div>

            {/* 2. Expected Arrival in Fog */}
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
                2 ·{' '}
                {isPreviewLeg1
                  ? t('Backup expected', 'बैकअप संभावित')
                  : t('Expected in fog', 'कोहरे में अनुमानित')}
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span
                  className={`text-xl font-extrabold ${
                    shownCritical ? 'text-rose-900' : shownRisky ? 'text-amber-950' : 'text-emerald-900'
                  }`}
                >
                  {formatClockTime(shownExpectedArrivalIso, lang)}
                </span>
                <span
                  className={`text-xs font-medium ${
                    shownCritical ? 'text-rose-700/80' : shownRisky ? 'text-amber-800/80' : 'text-emerald-700/80'
                  }`}
                >
                  {formatFriendlyDateTime(shownExpectedArrivalIso, lang).split('·')[1]?.trim()}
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
                  ? t(
                      `About ${formatDuration(shownDelayMin, lang)} late`,
                      `लगभग ${formatDuration(shownDelayMin, lang)} लेट`
                    )
                  : t('Expected right on time', 'लगभग समय पर पहुँचने की उम्मीद')}
              </div>
            </div>

            {/* 3. Onward Connection Leaves */}
            <div className="rounded-xl bg-sky-50/80 p-3.5 ring-1 ring-sky-200/80">
              <div className="truncate text-[11px] font-semibold uppercase tracking-wide text-sky-700">
                3 · {shownConnLabel} {t('leaves', 'छूटने का समय')}
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-xl font-extrabold text-sky-950">
                  {formatClockTime(shownConnDepIso, lang)}
                </span>
                <span className="text-xs font-semibold text-sky-800">
                  {formatFriendlyDateTime(shownConnDepIso, lang).split('·')[1]?.trim()}
                </span>
              </div>
              <div className="mt-1 text-[11px] text-sky-700/85">
                {t(
                  `Needs ${risk.min_transfer_required_min} min transfer buffer`,
                  `ट्रांसफ़र के लिए ${risk.min_transfer_required_min} मिनट आवश्यक`
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Visual Incoming Rake Domino Chain */}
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
