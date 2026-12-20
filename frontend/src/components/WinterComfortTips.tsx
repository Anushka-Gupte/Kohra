import {
  Clock,
  Coffee,
  Compass,
  Loader2,
  MessageCircleQuestion,
  Send,
  Sparkles,
  ThermometerSnowflake,
  Train,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchTravelAdviceApi } from '../api/client';
import type { AdvisorResponse, AdvisorTip, JourneyAnalysisReport, Station } from '../types';
import { formatClockTime, formatDuration, stationName } from '../utils/format';
import ElectricBorder from './ElectricBorder';
import StarBorder from './StarBorder';

interface Props {
  report: JourneyAnalysisReport;
  stationsByCode: Record<string, Station>;
}

function tipIcon(category: AdvisorTip['category']) {
  switch (category) {
    case 'timing':
      return Clock;
    case 'backup':
      return Train;
    case 'transfer':
      return Compass;
    case 'comfort':
      return ThermometerSnowflake;
    default:
      return Coffee;
  }
}

const OFF_TOPIC_REFUSAL =
  'I can only help with questions about your train journey, winter fog delays, transfers, and backup options. Try asking when to leave home, where fog is heaviest, or whether to switch trains.';

const TRAVEL_KEYWORDS = [
  'train', 'fog', 'kohra', 'delay', 'late', 'time', 'timing', 'leave', 'home',
  'depart', 'arrival', 'arrive', 'reach', 'miss', 'safe', 'risk', 'margin',
  'buffer', 'connect', 'connection', 'transfer', 'platform', 'station', 'stop',
  'backup', 'switch', 'alternative', 'rebook', 'cancel', 'refund', 'ticket',
  'seat', 'coach', 'rake', 'flight', 'airport', 'metro', 'bus', 'cab', 'taxi',
  'auto', 'uber', 'ola', 'road', 'lounge', 'wait', 'waiting', 'weather',
  'visibility', 'mist', 'cold', 'winter', 'shawl', 'blanket', 'jacket', 'pack',
  'luggage', 'bag', 'food', 'snack', 'water', 'kids', 'family', 'elderly',
  'overnight', 'morning', 'night', 'route', 'trip', 'journey', 'travel',
  'schedule', 'reschedule', 'express', 'rajdhani', 'vande', 'shatabdi',
];

function isTravelRelatedQuestion(question: string, extraTerms: string[]): boolean {
  const q = question.trim().toLowerCase();
  if (!q) return true;
  if (TRAVEL_KEYWORDS.some((kw) => q.includes(kw))) return true;
  return extraTerms.some((t) => {
    const cleaned = t.trim().toLowerCase();
    return cleaned.length >= 3 && q.includes(cleaned);
  });
}

/** Client-side safety net if /api/advise hasn't been deployed to the connected API stage yet. */
function buildLocalFallbackAdvice(
  report: JourneyAnalysisReport,
  stationsByCode: Record<string, Station>,
  question?: string
): AdvisorResponse {
  const { prediction, connection_risk: risk, alternatives } = report;
  const boardCity = stationName(prediction.boarding_station, stationsByCode);
  const alightCity = stationName(prediction.alighting_station, stationsByCode);
  const worstStop =
    prediction.stop_fog_trace.length > 0
      ? prediction.stop_fog_trace.reduce((min, cur) =>
          cur.visibility_m < min.visibility_m ? cur : min
        )
      : null;
  const worstCity = worstStop ? stationName(worstStop.station, stationsByCode) : alightCity;
  const minVis = Math.round(prediction.min_route_visibility_m);
  const topAlt = alternatives[0];
  const predArr = formatClockTime(prediction.predicted_arrival_p50_iso);
  const connDep = formatClockTime(risk.connection_departure_iso);
  const schedDep = formatClockTime(prediction.scheduled_departure_iso);

  const headline =
    risk.risk_level === 'CRITICAL'
      ? `Protect your ${connDep} connection at ${alightCity} before leaving ${boardCity}`
      : risk.risk_level === 'AT_RISK'
        ? `Tight transfer at ${alightCity} — keep a backup ready`
        : `Your ${boardCity} to ${alightCity} trip looks comfortable right now`;

  const tipTiming: AdvisorTip =
    prediction.origin_spillover_min >= 45
      ? {
          category: 'timing',
          title: `Wait at home before heading to ${boardCity}`,
          body: `Incoming coaches for ${prediction.train_number} ${prediction.train_name} are carrying ~${formatDuration(prediction.origin_spillover_min)} of turnaround delay. Check alerts before booking your cab.`,
        }
      : {
          category: 'timing',
          title:
            prediction.total_p50_min >= 45
              ? `Expect ~${formatDuration(prediction.total_p50_min)} arrival shift`
              : `Head to ${boardCity} as planned`,
          body: `Expected arrival at ${alightCity} is around ${predArr} (departure from ${boardCity} at ${schedDep}). Let family or your pickup know ahead of time.`,
        };

  const tipTransfer: AdvisorTip =
    topAlt && risk.risk_level !== 'SAFE'
      ? {
          category: 'backup',
          title: 'Safer backup train available',
          body: `${topAlt.title} is your safest swap${topAlt.new_miss_probability_pct !== null ? `, bringing miss risk down to ${topAlt.new_miss_probability_pct}%` : ''} for ${risk.connection_label}.`,
        }
      : risk.connection_mode === 'FLIGHT'
        ? {
            category: 'transfer',
            title: `Airport transfer buffer at ${alightCity}`,
            body:
              prediction.alighting_station === 'NDLS'
                ? 'Take the Airport Express Metro from New Delhi (Ajmeri Gate side) to reach IGI Terminal 3 in ~22 minutes without road fog delays.'
                : `Allow at least 2 hours between arrival at ${alightCity} and your ${connDep} flight so morning road fog does not cut it close.`,
          }
        : {
            category: 'transfer',
            title: `Smooth transfer at ${alightCity}`,
            body: `Check your onward platform or exit gate for ${risk.connection_label} (${connDep}) before reaching ${alightCity} around ${predArr}.`,
          };

  const tipComfort: AdvisorTip = {
    category: 'comfort',
    title: minVis <= 250 ? `Heavy fog prep near ${worstCity}` : `Winter station note for ${alightCity}`,
    body:
      minVis <= 250
        ? `Visibility dips near ~${minVis}m around ${worstCity}. Keep warm layers, snacks, and a charged power bank handy in case of fog halts.`
        : `Visibility around ${worstCity} is ~${minVis}m right now. Keep overnight alerts active since North India radiation fog can thicken quickly after 2:00 AM.`,
  };

  const suggested = [
    risk.risk_level !== 'SAFE' && topAlt
      ? 'Should I switch to the backup train now?'
      : `When should I leave home for ${boardCity}?`,
    risk.connection_mode === 'FLIGHT'
      ? `How should I reach the airport from ${alightCity}?`
      : `Is my transfer at ${alightCity} safe with luggage?`,
    `Where is the fog heaviest before ${alightCity}?`,
  ];

  let answer: string | null = null;
  if (question && question.trim()) {
    const q = question.toLowerCase();
    const routeTerms = [
      prediction.train_number,
      prediction.train_name,
      prediction.boarding_station,
      prediction.alighting_station,
      boardCity,
      alightCity,
      worstCity,
    ];
    if (!isTravelRelatedQuestion(q, routeTerms)) {
      answer = OFF_TOPIC_REFUSAL;
    } else if (q.includes('backup') || q.includes('switch')) {
      answer = topAlt
        ? `Yes — ${topAlt.title} is your strongest option to protect your ${connDep} connection at ${alightCity} (cutting miss risk from ${risk.miss_probability_pct}%${topAlt.new_miss_probability_pct !== null ? ` down to ${topAlt.new_miss_probability_pct}%` : ''}).`
        : `Your current train looks comfortable for the ${connDep} connection at ${alightCity}, so no swap is needed right now.`;
    } else if (q.includes('fog') || q.includes('where') || q.includes('visibility')) {
      answer = `Visibility is lowest near ${worstCity} (~${minVis}m), with expected total fog delay around ~${formatDuration(prediction.total_p50_min)} arriving into ${alightCity} near ${predArr}.`;
    } else {
      answer = `For ${prediction.train_number} ${prediction.train_name}, arrival into ${alightCity} is expected around ${predArr} (~${formatDuration(prediction.total_p50_min)} delay) against your ${connDep} onward departure (${risk.miss_probability_pct}% miss risk).`;
    }
  }

  return {
    headline,
    tips: [tipTiming, tipTransfer, tipComfort],
    answer,
    suggested_questions: suggested,
    advisor_engine: 'client_fallback',
  };
}

export function WinterComfortTips({ report, stationsByCode }: Props) {
  const localFallback = useMemo(
    () => buildLocalFallbackAdvice(report, stationsByCode),
    [report, stationsByCode]
  );

  const [advice, setAdvice] = useState<AdvisorResponse>(localFallback);
  const [loadingInitial, setLoadingInitial] = useState(false);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [lastAsked, setLastAsked] = useState<string | null>(null);
  const [answerText, setAnswerText] = useState<string | null>(null);
  const [askError, setAskError] = useState<string | null>(null);

  const stationNames = useMemo(() => {
    const out: Record<string, string> = {};
    for (const [code, st] of Object.entries(stationsByCode)) {
      out[code] = st.name;
    }
    return out;
  }, [stationsByCode]);

  // Automatically fetch live Phase 5 advisor guidance (gracefully keeps 3 tailored cards if endpoint is unavailable)
  useEffect(() => {
    let active = true;
    setAdvice(localFallback);
    setLoadingInitial(true);
    setAskError(null);
    setAnswerText(null);
    setLastAsked(null);
    setQuestion('');

    fetchTravelAdviceApi(report, stationNames)
      .then((res) => {
        if (active && res.tips?.length) setAdvice(res);
      })
      .catch(() => {
        if (active) setAdvice(localFallback);
      })
      .finally(() => {
        if (active) setLoadingInitial(false);
      });

    return () => {
      active = false;
    };
  }, [report, stationNames, localFallback]);

  const askQuestion = useCallback(
    async (rawQuestion: string) => {
      const cleaned = rawQuestion.trim();
      if (!cleaned || asking) return;
      setAsking(true);
      setAskError(null);
      setLastAsked(cleaned);
      try {
        const res = await fetchTravelAdviceApi(report, stationNames, cleaned);
        if (res.tips?.length) setAdvice(res);
        setAnswerText(res.answer);
        setQuestion('');
      } catch {
        const fb = buildLocalFallbackAdvice(report, stationsByCode, cleaned);
        setAnswerText(fb.answer);
        setQuestion('');
      } finally {
        setAsking(false);
      }
    },
    [asking, report, stationNames, stationsByCode]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void askQuestion(question);
  };

  const tips = advice.tips;
  const suggestions = advice.suggested_questions;

  return (
    <section className="frost-card p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-sky-600" />
            <h3 className="text-base font-bold text-slate-900">Your winter travel guide</h3>
            {loadingInitial && (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-500" aria-label="Updating guide" />
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            {advice.headline || 'Practical station, timing, and fog guidance tailored to your route'}
          </p>
        </div>
      </div>

      {/* Always-balanced 3-card route-specific winter travel tips */}
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {tips.slice(0, 3).map((tip, idx) => {
          const Icon = tipIcon(tip.category);
          return (
            <div
              key={`${tip.title}-${idx}`}
              className="flex flex-col rounded-xl border border-[#4A749C]/20 bg-gradient-to-br from-[#F4F9FF]/90 via-white/95 to-[#EDF5FD]/75 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.95)]"
            >
              <div className="mb-2.5 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white text-sky-700 shadow-sm ring-1 ring-sky-200/80">
                <Icon className="h-4 w-4" />
              </div>
              <h4 className="text-sm font-bold text-slate-900">{tip.title}</h4>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{tip.body}</p>
            </div>
          );
        })}
      </div>

      {/* Quick Ask-About-This-Trip Q&A Prompt Box wrapped in Light Winter ElectricBorder */}
      <ElectricBorder
        theme="light"
        color="#0284C7"
        glowColor="#38BDF8"
        speed={0.65}
        chaos={0.28}
        spread={0.34}
        strands={2}
        thickness={1.25}
        glow={0.55}
        intensity={0.78}
        arcs={0.45}
        flicker={0.22}
        borderRadius={16}
        interactive={true}
        cursorRadius={110}
        className="mt-5"
      >
        <div className="rounded-2xl bg-gradient-to-br from-[#F7FBFF]/96 via-white/95 to-[#EDF6FE]/95 p-4 ring-1 ring-sky-200/45">
          <div className="mb-2.5 flex items-center gap-1.5 text-xs font-bold text-[#0C4A6E]">
            <MessageCircleQuestion className="h-4 w-4 text-sky-600" />
            Ask a quick question about this trip
          </div>

          {/* One-tap tailored question chips */}
          {suggestions.length > 0 && (
            <div className="mb-3 flex flex-wrap gap-2">
              {suggestions.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={asking}
                  onClick={() => void askQuestion(q)}
                  className="rounded-full border border-[#4A749C]/25 bg-white/90 px-3 py-1 text-xs font-medium text-sky-900 transition hover:border-sky-400 hover:bg-[#E0F2FE] disabled:opacity-50"
                >
                  {q}
                </button>
              ))}
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-2.5 sm:flex-row">
            <input
              type="text"
              maxLength={280}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="e.g. Should I leave for the station now, or wait at home?"
              className="flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-100"
            />
            <StarBorder
              type="submit"
              theme="dark"
              color="#E0F2FE"
              trailColor="#38BDF8"
              backgroundColor="#0369A1"
              textColor="#FFFFFF"
              borderColor="rgba(186, 230, 253, 0.35)"
              radius={12}
              thickness={1.3}
              duration={4}
              glow={0.55}
              hover="lap"
              clickPulse={true}
              disabled={asking || !question.trim()}
              className="px-5 py-2.5 text-xs font-semibold"
            >
              {asking ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Checking...
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" />
                  Ask Kohra
                </>
              )}
            </StarBorder>
          </form>

          {askError && <p className="mt-2.5 text-xs font-medium text-rose-700">{askError}</p>}

          {answerText && (
            <div className="mt-3.5 rounded-xl border border-sky-200/80 bg-white/95 p-3.5 shadow-sm">
              {lastAsked && (
                <div className="mb-1 text-[11px] font-semibold text-sky-700">“{lastAsked}”</div>
              )}
              <p className="text-sm leading-relaxed text-slate-800">{answerText}</p>
            </div>
          )}
        </div>
      </ElectricBorder>
    </section>
  );
}
