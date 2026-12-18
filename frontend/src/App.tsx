import { CloudFog } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  analyzeJourneyApi,
  createWatchedJourneyApi,
  deleteWatchedJourneyApi,
  fetchCatalog,
  fetchCorridorsStatus,
  listWatchedJourneysApi,
  sendPreviewAlertApi,
} from './api/client';
import { AlertWatchPanel } from './components/AlertWatchPanel';
import { AlternativesSection } from './components/AlternativesSection';
import { DelayStoryAndChart } from './components/DelayStoryAndChart';
import { HeaderAndFogStrip, type WeatherMode } from './components/HeaderAndFogStrip';
import { JourneyPlannerForm } from './components/JourneyPlannerForm';
import { VerdictAndTimeline } from './components/VerdictAndTimeline';
import type {
  AnalyzeRequest,
  CorridorStatusCard,
  JourneyAnalysisReport,
  Station,
  TrainSchedule,
  WatchedJourney,
} from './types';

export function App() {
  const [weatherMode, setWeatherMode] = useState<WeatherMode>('LIVE');
  const [trains, setTrains] = useState<TrainSchedule[]>([]);
  const [stations, setStations] = useState<Station[]>([]);
  const [corridors, setCorridors] = useState<CorridorStatusCard[]>([]);
  const [watchedJourneys, setWatchedJourneys] = useState<WatchedJourney[]>([]);

  const [lastRequest, setLastRequest] = useState<AnalyzeRequest | null>(null);
  const [report, setReport] = useState<JourneyAnalysisReport | null>(null);
  const [bootLoading, setBootLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const resultsRef = useRef<HTMLDivElement | null>(null);

  const stationsByCode = useMemo(() => {
    const map: Record<string, Station> = {};
    for (const st of stations) {
      map[st.code] = st;
    }
    return map;
  }, [stations]);

  const scenarioParam = weatherMode === 'SEVERE_FOG_WAVE' ? 'SEVERE_FOG_WAVE' : null;

  // Initial catalog + watched trips load
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [catalog, watched] = await Promise.all([
          fetchCatalog(),
          listWatchedJourneysApi().catch(() => ({ count: 0, journeys: [] })),
        ]);
        if (!active) return;
        setTrains(catalog.trains);
        setStations(catalog.stations);
        setWatchedJourneys(watched.journeys);
      } catch (err) {
        if (!active) return;
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Unable to load train schedules right now. Please refresh in a moment.'
        );
      } finally {
        if (active) setBootLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Refresh corridor fog ribbon whenever weather mode toggles
  useEffect(() => {
    let active = true;
    fetchCorridorsStatus(scenarioParam)
      .then((res) => {
        if (active) setCorridors(res.corridors);
      })
      .catch(() => {
        // Keep strip hidden silently if unreachable
      });
    return () => {
      active = false;
    };
  }, [scenarioParam]);

  const runAnalysis = useCallback(
    async (req: AnalyzeRequest, overrideMode?: WeatherMode) => {
      setAnalyzing(true);
      setErrorMsg(null);
      const effectiveMode = overrideMode ?? weatherMode;
      const payload: AnalyzeRequest = {
        ...req,
        scenario_override: effectiveMode === 'SEVERE_FOG_WAVE' ? 'SEVERE_FOG_WAVE' : null,
      };
      setLastRequest(payload);
      try {
        const res = await analyzeJourneyApi(payload);
        setReport(res);
        setTimeout(() => {
          resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 80);
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Could not check this journey. Please try again.'
        );
      } finally {
        setAnalyzing(false);
      }
    },
    [weatherMode]
  );

  const handleWeatherModeChange = (nextMode: WeatherMode) => {
    setWeatherMode(nextMode);
    if (lastRequest) {
      void runAnalysis(lastRequest, nextMode);
    }
  };

  const handleSubscribe = async (email: string): Promise<string> => {
    if (!lastRequest) {
      throw new Error('Please check a journey first.');
    }
    const res = await createWatchedJourneyApi({
      ...lastRequest,
      scenario_override: scenarioParam,
      email,
    });
    setWatchedJourneys((prev) => [
      res.journey,
      ...prev.filter((j) => j.journey_id !== res.journey.journey_id),
    ]);
    return (
      res.journey.sns_subscription?.note ||
      'We are now watching your trip and will email you if fog threatens your connection.'
    );
  };

  const handleSendPreviewAlert = async (journeyId: string): Promise<string> => {
    const res = await sendPreviewAlertApi(journeyId, scenarioParam);
    const updated = await listWatchedJourneysApi().catch(() => null);
    if (updated) setWatchedJourneys(updated.journeys);
    if (res.alert.sent) {
      return 'Preview alert sent! Check your inbox in a few seconds.';
    }
    return 'Preview check complete — once you confirm your subscription email, alerts will be delivered to your inbox.';
  };

  const handleRemoveJourney = async (journeyId: string): Promise<void> => {
    await deleteWatchedJourneyApi(journeyId);
    setWatchedJourneys((prev) => prev.filter((j) => j.journey_id !== journeyId));
  };

  return (
    <div className="min-h-screen flex flex-col">
      <HeaderAndFogStrip
        weatherMode={weatherMode}
        onChangeWeatherMode={handleWeatherModeChange}
        corridors={corridors}
      />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        {/* Friendly Intro Hero */}
        <div className="mb-7 max-w-2xl">
          <h2 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Will winter fog make you miss your connection?
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 sm:text-base">
            Enter your train and onward connection below. We check tomorrow’s fog along your route
            and warn you before you leave home — with safer trains to take instead.
          </p>
        </div>

        {/* Error Notice */}
        {errorMsg && (
          <div className="mb-6 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-800">
            {errorMsg}
          </div>
        )}

        {/* Guided Journey Form */}
        {bootLoading ? (
          <div className="frost-card flex items-center justify-center gap-3 p-12 text-sm text-slate-500">
            <CloudFog className="h-5 w-5 animate-pulse text-sky-500" />
            Loading North India winter train routes...
          </div>
        ) : (
          <JourneyPlannerForm
            trains={trains}
            stationsByCode={stationsByCode}
            loading={analyzing}
            onSubmit={(req) => void runAnalysis(req)}
          />
        )}

        {/* Analysis Results */}
        {report && (
          <div ref={resultsRef} className="mt-8 space-y-6">
            <VerdictAndTimeline report={report} stationsByCode={stationsByCode} />
            <AlternativesSection
              alternatives={report.alternatives}
              primaryRiskLevel={report.connection_risk.risk_level}
            />
            <DelayStoryAndChart
              prediction={report.prediction}
              stationsByCode={stationsByCode}
            />
          </div>
        )}

        {/* Email Watch Panel */}
        <div className="mt-8">
          <AlertWatchPanel
            hasActiveJourney={Boolean(lastRequest)}
            watchedJourneys={watchedJourneys}
            stationsByCode={stationsByCode}
            onSubscribe={handleSubscribe}
            onSendPreviewAlert={handleSendPreviewAlert}
            onRemoveJourney={handleRemoveJourney}
          />
        </div>
      </main>

      <footer className="mt-12 border-t border-slate-200/70 bg-white/60 py-5 text-center text-xs text-slate-400">
        Fog Mode · Built to help North India’s winter travelers stay ahead of December fog
      </footer>
    </div>
  );
}

export default App;
