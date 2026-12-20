import { ArrowRight, CloudFog, Flag, RefreshCw, TrainFront } from 'lucide-react';
import { motion } from 'motion/react';
import { useLanguage } from '../i18n/LanguageContext';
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
  const { lang, t } = useLanguage();
  const boardCity = stationName(prediction.boarding_station, stationsByCode, lang);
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
      tag: t('TODAY', 'आज'),
      title: incomingNum
        ? t(`Incoming Train ${incomingNum}`, `आने वाली ट्रेन ${incomingNum}`)
        : t('Fresh Origin Coaches', 'ताज़ा डिब्बे तैयार'),
      metric: isFresh
        ? t('Ready at yard', 'यार्ड में तैयार')
        : incomingDelay >= 10
          ? t(`~${formatDuration(incomingDelay, lang)} late now`, `अभी ~${formatDuration(incomingDelay, lang)} लेट`)
          : t('Running on time', 'समय पर चल रही है'),
      detail: incomingNum
        ? t(
            `Same coaches turn around at ${boardCity}`,
            `यही डिब्बे ${boardCity} से वापस चलेंगे`
          )
        : t(
            `No late incoming train linked at ${boardCity}`,
            `${boardCity} से सीधे फ्रेश रेक चलेगा`
          ),
      tone: step1Tone,
      icon: TrainFront,
    },
    {
      tag: t('TURNAROUND', 'टर्नअराउंड'),
      title: t(`At ${boardCity}`, `${boardCity} स्टेशन पर`),
      metric:
        spillover >= 15
          ? t(`+${formatDuration(spillover, lang)} carried over`, `+${formatDuration(spillover, lang)} आगे की देरी`)
          : t('Starts on schedule', 'समय पर प्रस्थान'),
      detail:
        spillover >= 15
          ? t(
              'Inherited delay after cleaning & turnaround',
              'सफाई व तैयारी के बाद बची हुई शुरुआती देरी'
            )
          : t(
              'Turnaround buffer absorbs today’s status',
              'तैयारी का समय आज की देरी को कवर कर लेगा'
            ),
      tone: step2Tone,
      icon: RefreshCw,
    },
    {
      tag: t('TOMORROW', 'कल का कोहरा'),
      title: t(`Fog near ${worstCity}`, `${worstCity} के पास कोहरा`),
      metric:
        enRouteFogAdded >= 10
          ? t(`+~${formatDuration(enRouteFogAdded, lang)} in fog`, `+~${formatDuration(enRouteFogAdded, lang)} कोहरे से`)
          : t('Minimal fog delay', 'कोहरे का कम असर'),
      detail: t(
        `Lowest route visibility ~${minVis}m`,
        `सबसे कम दृश्यता ~${minVis} मीटर`
      ),
      tone: step3Tone,
      icon: CloudFog,
    },
    {
      tag: t('CONNECTION', 'आगे का कनेक्शन'),
      title: risk.connection_label,
      metric:
        risk.risk_level === 'CRITICAL'
          ? t(`${risk.miss_probability_pct}% likely missed`, `${risk.miss_probability_pct}% छूटने का ख़तरा`)
          : risk.risk_level === 'AT_RISK'
            ? t(`Tight · ${risk.miss_probability_pct}% risk`, `कम समय · ${risk.miss_probability_pct}% जोखिम`)
            : t('Safe to catch', 'आराम से पकड़ सकेंगे'),
      detail:
        totalDelay >= 10
          ? t(
              `Total expected delay: ~${formatDuration(totalDelay, lang)}`,
              `कुल संभावित देरी: ~${formatDuration(totalDelay, lang)}`
            )
          : t('Expected mostly on time', 'लगभग समय पर पहुँचने की उम्मीद'),
      tone: step4Tone,
      icon: Flag,
    },
  ];

  const headerPill =
    spillover >= 45
      ? {
          text: t(
            `+${formatDuration(spillover, lang)} ripple from today`,
            `आज की ट्रेन से +${formatDuration(spillover, lang)} असर`
          ),
          cls: 'bg-rose-50 text-rose-700 ring-rose-200/80',
        }
      : spillover >= 15
        ? {
            text: t(
              `+${formatDuration(spillover, lang)} carryover delay`,
              `+${formatDuration(spillover, lang)} शुरुआती देरी`
            ),
            cls: 'bg-amber-50 text-amber-800 ring-amber-200/80',
          }
        : {
            text: t('No carryover delay from today', 'आज की ट्रेन से कोई अतिरिक्त देरी नहीं'),
            cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200/80',
          };

  const summarySentence =
    spillover >= 15 && incomingNum
      ? t(
          `Because incoming train ${incomingNum} is running ~${formatDuration(incomingDelay, lang)} late today, tomorrow’s ${prediction.train_number} inherits ~${formatDuration(spillover, lang)} before even entering morning fog near ${worstCity}.`,
          `आज आने वाली ट्रेन ${incomingNum} लगभग ${formatDuration(incomingDelay, lang)} लेट है, इसलिए कल की ${prediction.train_number} को ${worstCity} के सुबह के कोहरे से पहले ही ~${formatDuration(spillover, lang)} की शुरुआती देरी मिल सकती है।`
        )
      : incomingNum
        ? t(
            `Incoming train ${incomingNum} isn’t adding departure delay at ${boardCity} — tomorrow’s arrival mainly depends on winter visibility (~${minVis}m) near ${worstCity}.`,
            `आने वाली ट्रेन ${incomingNum} की वजह से ${boardCity} से चलने में कोई बड़ी देरी नहीं है — कल का समय मुख्य रूप से ${worstCity} के पास कोहरे (~${minVis} मीटर दृश्यता) पर निर्भर करेगा।`
          )
        : t(
            `${prediction.train_number} starts with fresh coaches at ${boardCity}, so tomorrow’s timing depends mainly on route fog (~${minVis}m) near ${worstCity}.`,
            `${prediction.train_number} ${boardCity} से ताज़ा डिब्बों के साथ चलती है, इसलिए कल का समय मुख्य रूप से ${worstCity} के पास कोहरे (~${minVis} मीटर) पर निर्भर करेगा।`
          );

  return (
    <div className="rounded-xl border border-[#4A749C]/22 bg-white/88 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.92)] backdrop-blur-sm sm:p-5">
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wide text-[#0C4A6E]">
            {t('Today → Tomorrow Delay Ripple', 'आज से कल की देरी की कड़ी')}
          </h4>
          <p className="mt-0.5 text-xs text-slate-500">
            {t(
              'How today’s live incoming train status carries into tomorrow’s connection',
              'आज की लाइव ट्रेन स्थिति कल आपके कनेक्शन पर कैसे असर डालती है'
            )}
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
              key={`${step.tag}-${index}`}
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

      {/* Plain-English / Plain-Hindi Takeaway Line */}
      <p className="mt-3 rounded-lg bg-[#F4F9FF]/90 px-3 py-2 text-xs leading-relaxed text-slate-600 ring-1 ring-sky-100">
        {summarySentence}
      </p>
    </div>
  );
}
