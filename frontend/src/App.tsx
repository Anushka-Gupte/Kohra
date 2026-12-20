import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  analyzeJourneyApi,
  createWatchedJourneyApi,
  deleteWatchedJourneyApi,
  fetchCatalog,
  listWatchedJourneysApi,
  sendPreviewAlertApi,
} from './api/client';
import { AlertWatchPanel } from './components/AlertWatchPanel';
import { AlternativesSection } from './components/AlternativesSection';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FullScreenHero } from './components/FullScreenHero';
import { JourneyPlannerForm } from './components/JourneyPlannerForm';
import PixelSnow from './components/PixelSnow';
import { VerdictAndTimeline } from './components/VerdictAndTimeline';
import { WinterBackdrop } from './components/WinterBackdrop';
import { WinterComfortTips } from './components/WinterComfortTips';

const DelayStoryAndChart = lazy(() =>
  import('./components/DelayStoryAndChart').then((m) => ({ default: m.DelayStoryAndChart }))
);
import type {
  AlternativeOption,
  AnalyzeRequest,
  JourneyAnalysisReport,
  Station,
  WatchedJourney,
} from './types';

export function App() {
  const [stations, setStations] = useState<Station[]>([]);
  const [watchedJourneys, setWatchedJourneys] = useState<WatchedJourney[]>([]);

  const [lastRequest, setLastRequest] = useState<AnalyzeRequest | null>(null);
  const [report, setReport] = useState<JourneyAnalysisReport | null>(null);
  const [previewBackup, setPreviewBackup] = useState<AlternativeOption | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const plannerRef = useRef<HTMLElement | null>(null);
  const resultsRef = useRef<HTMLDivElement | null>(null);

  const stationsByCode = useMemo(() => {
    const map: Record<string, Station> = {};
    for (const st of stations) {
      map[st.code] = st;
    }
    return map;
  }, [stations]);

  const handleRegisterStations = useCallback((newStations: Station[]) => {
    setStations((prev) => {
      const merged = new Map<string, Station>();
      for (const s of prev) merged.set(s.code, s);
      for (const s of newStations) merged.set(s.code, s);
      return Array.from(merged.values());
    });
  }, []);

  const heavyFogActive = Boolean(report && report.prediction.min_route_visibility_m <= 220);

  // Load initial station names + saved watched trips (0 RailRadar calls)
  useEffect(() => {
    let active = true;
    Promise.all([
      fetchCatalog().catch(() => ({ corridors: [], stations: [], trains: [] })),
      listWatchedJourneysApi().catch(() => ({ count: 0, journeys: [] })),
    ]).then(([catalog, watched]) => {
      if (!active) return;
      if (catalog.stations.length) handleRegisterStations(catalog.stations);
      setWatchedJourneys(watched.journeys);
    });
    return () => {
      active = false;
    };
  }, [handleRegisterStations]);

  const runAnalysis = useCallback(async (req: AnalyzeRequest) => {
    setAnalyzing(true);
    setErrorMsg(null);
    setPreviewBackup(null);
    const payload: AnalyzeRequest = {
      ...req,
      scenario_override: null,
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
  }, []);

  const handlePreviewBackup = (alt: AlternativeOption | null) => {
    setPreviewBackup(alt);
    if (alt) {
      resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleSubscribe = async (email: string): Promise<string> => {
    if (!lastRequest) {
      throw new Error('Please check a journey first.');
    }
    const res = await createWatchedJourneyApi({
      ...lastRequest,
      scenario_override: null,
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
    const res = await sendPreviewAlertApi(journeyId, null);
    const updated = await listWatchedJourneysApi().catch(() => null);
    if (updated) setWatchedJourneys(updated.journeys);
    if (res.alert.sent) {
      return 'Alert email sent! Check your inbox in a few seconds.';
    }
    return 'Check complete — once you confirm your subscription email, alerts will arrive in your inbox.';
  };

  const handleRemoveJourney = async (journeyId: string): Promise<void> => {
    await deleteWatchedJourneyApi(journeyId);
    setWatchedJourneys((prev) => prev.filter((j) => j.journey_id !== journeyId));
  };

  return (
    <div className="relative flex min-h-screen flex-col">
      {/* Continuous Living Winter Mist & Railway Horizon Backdrop (matches hero palette seamlessly) */}
      <WinterBackdrop />

      {/* Interactive WebGL2 Winter PixelSnow Overlay (Light Mode, cursor-reactive, non-blocking) */}
      <ErrorBoundary silent>
        <div className="pointer-events-none fixed inset-0 z-30" aria-hidden="true">
          <PixelSnow
            color={heavyFogActive ? '#475569' : '#0284C7'}
            variant="snowflake"
            density={heavyFogActive ? 0.42 : 0.26}
            speed={heavyFogActive ? 0.95 : 0.65}
            wind={heavyFogActive ? 0.42 : 0.2}
            sway={0.55}
            flakeSize={0.9}
            pixelSize={2}
            depth={0.65}
            brightness={0.95}
            glow={0.55}
            twinkle={0.4}
            fade={0.18}
            opacity={heavyFogActive ? 0.68 : 0.58}
            lightMode={true}
            mouseInteraction={true}
          />
        </div>
      </ErrorBoundary>

      <ErrorBoundary>
      <div className="relative z-10 flex min-h-screen flex-col">
        {/* Full-Screen Winter Hero ("Kohra · कोहरा") */}
        <FullScreenHero heavyFogActive={heavyFogActive} />

        <main
          ref={plannerRef}
          id="planner"
          className="mx-auto w-full max-w-5xl flex-1 scroll-mt-4 space-y-7 px-4 py-10 sm:px-6 sm:py-12"
        >
          {/* Error Notice */}
          {errorMsg && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-800">
              {errorMsg}
            </div>
          )}

          {/* Live 5-Digit Any-Train Journey Form */}
          <JourneyPlannerForm
            stationsByCode={stationsByCode}
            onRegisterStations={handleRegisterStations}
            loading={analyzing}
            onSubmit={(req) => void runAnalysis(req)}
          />

          {/* Analysis Results (Verdict + Frosted Window + Track Animation + Backups + Story + Tips) */}
          {report && (
            <div ref={resultsRef} className="space-y-6 scroll-mt-6">
              <VerdictAndTimeline
                report={report}
                stationsByCode={stationsByCode}
                previewBackup={previewBackup}
                onClearPreview={() => setPreviewBackup(null)}
              />
              <AlternativesSection
                alternatives={report.alternatives}
                primaryRiskLevel={report.connection_risk.risk_level}
                previewBackup={previewBackup}
                onPreviewBackup={handlePreviewBackup}
              />
              <Suspense
                fallback={
                  <div className="frost-card h-56 animate-pulse p-6" aria-hidden="true" />
                }
              >
                <DelayStoryAndChart
                  prediction={report.prediction}
                  stationsByCode={stationsByCode}
                />
              </Suspense>
              <WinterComfortTips
                report={report}
                stationsByCode={stationsByCode}
              />
            </div>
          )}

          {/* Email Watch Panel */}
          <AlertWatchPanel
            hasActiveJourney={Boolean(lastRequest)}
            watchedJourneys={watchedJourneys}
            stationsByCode={stationsByCode}
            onSubscribe={handleSubscribe}
            onSendPreviewAlert={handleSendPreviewAlert}
            onRemoveJourney={handleRemoveJourney}
          />
        </main>

        <footer className="mt-12 border-t border-white/60 bg-white/40 py-5 text-center text-xs text-slate-600 backdrop-blur-md">
          Kohra <span className="font-hindi">(कोहरा)</span> · Built to help North India’s winter
          travelers stay ahead of December fog
        </footer>
      </div>
      </ErrorBoundary>
    </div>
  );
}

export default App;
