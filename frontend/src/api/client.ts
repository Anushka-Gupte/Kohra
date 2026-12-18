import type {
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

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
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
  payload: AnalyzeRequest & { email: string }
): Promise<WatchCreateResponse> {
  return requestJson<WatchCreateResponse>('/api/watch', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function listWatchedJourneysApi(
  email?: string
): Promise<{ count: number; journeys: WatchedJourney[] }> {
  const qs = email ? `?email=${encodeURIComponent(email)}` : '';
  return requestJson<{ count: number; journeys: WatchedJourney[] }>(`/api/watch${qs}`);
}

export function deleteWatchedJourneyApi(journeyId: string): Promise<{ deleted: boolean }> {
  return requestJson<{ deleted: boolean }>(`/api/watch/${encodeURIComponent(journeyId)}`, {
    method: 'DELETE',
  });
}

export function sendPreviewAlertApi(
  journeyId: string,
  scenarioOverride?: 'SEVERE_FOG_WAVE' | 'MODERATE_FOG' | 'NORMAL' | null
): Promise<TriggerCheckResponse> {
  return requestJson<TriggerCheckResponse>('/api/demo/trigger-check', {
    method: 'POST',
    body: JSON.stringify({
      journey_id: journeyId,
      check_label: 'Pre-Departure Check',
      scenario_override: scenarioOverride || undefined,
      force_send_alert: true,
    }),
  });
}
