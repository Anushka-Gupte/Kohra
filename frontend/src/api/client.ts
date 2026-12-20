import type {
  AdvisorResponse,
  AnalyzeRequest,
  CatalogResponse,
  CorridorsStatusResponse,
  JourneyAnalysisReport,
  TrainLookupResponse,
  TriggerCheckResponse,
  WatchCreateResponse,
  WatchedJourney,
} from '../types';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');
const CLIENT_ID_STORAGE_KEY = 'kohra_client_id';

function getClientId(): string {
  try {
    const existing = window.localStorage.getItem(CLIENT_ID_STORAGE_KEY);
    if (existing && existing.length >= 8) return existing;
    const created =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `kohra-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    window.localStorage.setItem(CLIENT_ID_STORAGE_KEY, created);
    return created;
  } catch {
    return 'kohra-ephemeral-client';
  }
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const hasBody = init?.body !== undefined;
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers || {}),
    },
  });

  const text = await response.text();
  const data = text ? JSON.parse(text) : {};

  if (!response.ok) {
    const message =
      data?.detail || data?.error || 'Could not reach Fog Mode right now. Please try again.';
    throw new Error(message);
  }
  return data as T;
}

export function fetchCatalog(): Promise<CatalogResponse> {
  return requestJson<CatalogResponse>('/api/catalog');
}

export function lookupTrainApi(trainNumber: string): Promise<TrainLookupResponse> {
  return requestJson<TrainLookupResponse>(`/api/train/${encodeURIComponent(trainNumber.trim())}`);
}

export function fetchCorridorsStatus(
  scenario?: 'SEVERE_FOG_WAVE' | 'MODERATE_FOG' | 'NORMAL' | null
): Promise<CorridorsStatusResponse> {
  const qs = scenario ? `?scenario=${encodeURIComponent(scenario)}` : '';
  return requestJson<CorridorsStatusResponse>(`/api/corridors/status${qs}`);
}

export function analyzeJourneyApi(payload: AnalyzeRequest): Promise<JourneyAnalysisReport> {
  return requestJson<JourneyAnalysisReport>('/api/analyze', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function createWatchedJourneyApi(
  payload: AnalyzeRequest & { email: string; language?: 'en' | 'hi' }
): Promise<WatchCreateResponse> {
  return requestJson<WatchCreateResponse>('/api/watch', {
    method: 'POST',
    body: JSON.stringify({ ...payload, client_id: getClientId() }),
  });
}

export function listWatchedJourneysApi(
  email?: string
): Promise<{ count: number; journeys: WatchedJourney[] }> {
  const params = new URLSearchParams({ client_id: getClientId() });
  if (email) params.set('email', email);
  return requestJson<{ count: number; journeys: WatchedJourney[] }>(`/api/watch?${params.toString()}`);
}

export function deleteWatchedJourneyApi(journeyId: string): Promise<{ deleted: boolean }> {
  const params = new URLSearchParams({ client_id: getClientId() });
  return requestJson<{ deleted: boolean }>(
    `/api/watch/${encodeURIComponent(journeyId)}?${params.toString()}`,
    { method: 'DELETE' }
  );
}

export function sendPreviewAlertApi(
  journeyId: string,
  scenarioOverride?: 'SEVERE_FOG_WAVE' | 'MODERATE_FOG' | 'NORMAL' | null
): Promise<TriggerCheckResponse> {
  return requestJson<TriggerCheckResponse>('/api/demo/trigger-check', {
    method: 'POST',
    body: JSON.stringify({
      journey_id: journeyId,
      client_id: getClientId(),
      check_label: 'Pre-Departure Check',
      scenario_override: scenarioOverride || undefined,
      force_send_alert: true,
    }),
  });
}

export function fetchTravelAdviceApi(
  analysis: JourneyAnalysisReport,
  stationNames: Record<string, string>,
  question?: string,
  language: 'en' | 'hi' = 'en'
): Promise<AdvisorResponse> {
  return requestJson<AdvisorResponse>('/api/advise', {
    method: 'POST',
    body: JSON.stringify({
      analysis,
      station_names: stationNames,
      question: question?.trim() || undefined,
      language,
    }),
  });
}
