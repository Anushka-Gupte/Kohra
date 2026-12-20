export interface Corridor {
  corridor_id: string;
  name: string;
  description: string;
  chokepoint_stations: string[];
  stations: string[];
  historical_dec_avg_delay_min: number;
  historical_severe_fog_delay_min: number;
}

export interface Station {
  code: string;
  name: string;
  state: string;
  lat: number;
  lon: number;
  corridors: string[];
  fog_proneness: number;
  is_chokepoint: boolean;
}

export interface TrainStop {
  station: string;
  arr: string | null;
  dep: string | null;
  day: number;
  km: number;
}

export interface TrainSchedule {
  number: string;
  name: string;
  corridor_id: string;
  priority_tier: string;
  direction: string;
  origin: string;
  destination: string;
  stops: TrainStop[];
}

export interface CatalogResponse {
  corridors: Corridor[];
  stations: Station[];
  trains: TrainSchedule[];
}

export interface TrainLookupResponse {
  train: TrainSchedule;
  stations: Station[];
}

export interface CorridorStatusCard {
  corridor_id: string;
  name: string;
  chokepoint_stations: string[];
  fog_level: 'CLEAR' | 'MODERATE' | 'SEVERE';
  peak_fog_score: number;
  min_visibility_m: number;
  avg_delay_min: number;
}

export interface CorridorsStatusResponse {
  updated_at_iso: string;
  corridors: CorridorStatusCard[];
}

export type ConnectionMode = 'TRAIN' | 'FLIGHT' | 'BUS' | 'CUSTOM';

export interface ConnectionInput {
  mode: ConnectionMode;
  departure_iso: string;
  label: string;
  train_number?: string | null;
  destination_station?: string | null;
}

export interface AnalyzeRequest {
  train_number: string;
  boarding_station: string;
  alighting_station: string;
  travel_date: string;
  connection: ConnectionInput;
  scenario_override?: 'SEVERE_FOG_WAVE' | 'MODERATE_FOG' | 'NORMAL' | null;
}

export interface DelayFactor {
  name: string;
  contribution_min: number;
  severity: 'LOW' | 'MEDIUM' | 'HIGH';
  detail: string;
}

export interface StopFogTrace {
  station: string;
  scheduled_time: string;
  fog_severity_score: number;
  visibility_m: number;
}

export interface DelayPrediction {
  train_number: string;
  train_name: string;
  corridor_id: string;
  priority_tier: string;
  boarding_station: string;
  alighting_station: string;
  travel_date: string;
  scheduled_departure_iso: string;
  scheduled_arrival_iso: string;
  origin_spillover_min: number;
  total_p25_min: number;
  total_p50_min: number;
  total_p85_min: number;
  predicted_arrival_p50_iso: string;
  predicted_arrival_p85_iso: string;
  incoming_train_number: string | null;
  incoming_delay_min: number;
  is_fresh_origin_rake: boolean;
  corridor_avg_delay_min: number;
  max_route_fog_score: number;
  min_route_visibility_m: number;
  factors: DelayFactor[];
  stop_fog_trace: StopFogTrace[];
}

export interface ConnectionRisk {
  connection_mode: ConnectionMode;
  connection_label: string;
  connection_departure_iso: string;
  scheduled_buffer_min: number;
  min_transfer_required_min: number;
  effective_slack_min: number;
  predicted_slack_p50_min: number;
  predicted_slack_p85_min: number;
  miss_probability_pct: number;
  risk_level: 'SAFE' | 'AT_RISK' | 'CRITICAL';
  should_alert_before_leaving: boolean;
  headline: string;
  action_summary: string;
}

export interface AlternativeOption {
  category: 'FRESH_RAKE_LEG1' | 'LATER_LEG2_CONNECTION' | 'CORRIDOR_ESCAPE';
  title: string;
  badge: string;
  train_number: string | null;
  departure_iso: string | null;
  arrival_iso: string | null;
  predicted_delay_p50_min: number | null;
  new_miss_probability_pct: number | null;
  new_risk_level: 'SAFE' | 'AT_RISK' | 'CRITICAL';
  reason: string;
}

export interface JourneyAnalysisReport {
  prediction: DelayPrediction;
  connection_risk: ConnectionRisk;
  alternatives: AlternativeOption[];
}

export interface WatchedJourney {
  journey_id: string;
  email: string;
  train_number: string;
  train_name: string;
  boarding_station: string;
  alighting_station: string;
  travel_date: string;
  scheduled_departure_iso: string;
  scheduled_arrival_iso: string;
  connection: ConnectionInput;
  last_risk_level: 'SAFE' | 'AT_RISK' | 'CRITICAL';
  last_miss_probability_pct: number;
  last_predicted_delay_p50_min: number;
  last_checked_at_iso: string;
  alert_sent: boolean;
  sns_subscription?: {
    subscribed: boolean;
    status: string;
    note: string;
  };
}

export interface WatchCreateResponse {
  journey: WatchedJourney;
  initial_analysis: JourneyAnalysisReport;
}

export interface TriggerCheckResponse {
  journey_id: string;
  risk_level: 'SAFE' | 'AT_RISK' | 'CRITICAL';
  miss_probability_pct: number;
  predicted_delay_p50_min: number;
  alert: {
    sent: boolean;
    status: string;
    subject?: string;
  };
}

export interface AdvisorTip {
  category: 'timing' | 'transfer' | 'backup' | 'comfort';
  title: string;
  body: string;
}

export interface AdvisorResponse {
  headline: string;
  tips: AdvisorTip[];
  answer: string | null;
  suggested_questions: string[];
  advisor_engine: string;
}
