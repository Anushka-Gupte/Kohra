"""Feature engineering for tomorrow's North India winter fog delay prediction."""

from __future__ import annotations

from dataclasses import asdict, dataclass
from datetime import datetime, timedelta
from typing import Any

from common.models import StationFogForecast, TrainSchedule, TrainStop

FEATURE_NAMES: tuple[str, ...] = (
    "fog_weighted_km",
    "max_route_fog_score",
    "min_route_visibility_m",
    "overnight_fog_hours",
    "corridor_avg_delay_min",
    "incoming_rake_delay_min",
    "priority_rank",
    "segment_distance_km",
    "is_fresh_origin_rake",
    "departure_hour",
)

PRIORITY_RANK_MAP: dict[str, float] = {
    "VANDE_BHARAT": 1.0,
    "SHATABDI": 2.0,
    "RAJDHANI": 3.0,
    "SUPERFAST": 4.0,
    "EXPRESS": 5.0,
}


def parse_hhmm(time_str: str) -> tuple[int, int]:
    """Parse 'HH:MM' into (hour, minute)."""
    parts = time_str.strip().split(":")
    return int(parts[0]), int(parts[1])


def stop_datetime(travel_date_iso: str, stop: TrainStop, use_arrival: bool = False) -> datetime:
    """Resolve a train stop's scheduled timestamp on a given journey start date (YYYY-MM-DD)."""
    base_date = datetime.strptime(travel_date_iso, "%Y-%m-%d")
    time_str = stop.arr if (use_arrival and stop.arr) else (stop.dep or stop.arr)
    if not time_str:
        raise ValueError(f"Stop {stop.station} missing both arrival and departure times")
    hour, minute = parse_hhmm(time_str)
    return base_date + timedelta(days=stop.day - 1, hours=hour, minutes=minute)


def compute_overnight_fog_hours(start_dt: datetime, end_dt: datetime) -> float:
    """Compute how many hours between start_dt and end_dt fall inside 00:00-08:00 IST."""
    if end_dt <= start_dt:
        return 0.0
    total_minutes = int((end_dt - start_dt).total_seconds() // 60)
    fog_window_minutes = 0
    step = 15
    cursor = start_dt
    for _ in range(0, total_minutes, step):
        if 0 <= cursor.hour < 8:
            fog_window_minutes += min(step, int((end_dt - cursor).total_seconds() // 60))
        cursor += timedelta(minutes=step)
    return round(fog_window_minutes / 60.0, 2)


def _lookup_hourly_fog(
    forecast: StationFogForecast | None,
    target_dt: datetime,
) -> tuple[float, float]:
    """Return (fog_severity_score, visibility_m) closest to target_dt."""
    if forecast is None or not forecast.hourly:
        return 25.0, 1500.0

    target_key = target_dt.strftime("%Y-%m-%dT%H:00")
    for pt in forecast.hourly:
        if pt.timestamp_iso == target_key:
            return pt.fog_severity_score, pt.visibility_m

    # Fallback: match closest hour-of-day in forecast
    target_hour = target_dt.hour
    best = min(
        forecast.hourly,
        key=lambda p: abs(int(p.timestamp_iso[11:13]) - target_hour),
    )
    return best.fog_severity_score, best.visibility_m


@dataclass(frozen=True)
class DelayFeatures:
    """Structured feature vector for ML quantile delay prediction."""

    fog_weighted_km: float
    max_route_fog_score: float
    min_route_visibility_m: float
    overnight_fog_hours: float
    corridor_avg_delay_min: float
    incoming_rake_delay_min: float
    priority_rank: float
    segment_distance_km: float
    is_fresh_origin_rake: float
    departure_hour: float

    def to_vector(self) -> list[float]:
        return [
            self.fog_weighted_km,
            self.max_route_fog_score,
            self.min_route_visibility_m,
            self.overnight_fog_hours,
            self.corridor_avg_delay_min,
            self.incoming_rake_delay_min,
            self.priority_rank,
            self.segment_distance_km,
            self.is_fresh_origin_rake,
            self.departure_hour,
        ]

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def extract_journey_features(
    train: TrainSchedule,
    boarding_station: str,
    alighting_station: str,
    travel_date_iso: str,
    station_forecasts: dict[str, StationFogForecast],
    corridor_avg_delay_min: float,
    incoming_rake_delay_min: float,
    is_fresh_origin_rake: bool,
) -> tuple[DelayFeatures, list[dict[str, Any]]]:
    """Build ML feature vector plus per-stop fog trace for explainability charts."""
    codes = train.stop_codes()
    b_code = boarding_station.upper()
    a_code = alighting_station.upper()
    if b_code not in codes or a_code not in codes:
        raise ValueError(f"Train {train.number} does not serve {b_code} -> {a_code}")
    b_idx = codes.index(b_code)
    a_idx = codes.index(a_code)
    if b_idx >= a_idx:
        raise ValueError(f"Boarding {b_code} must precede alighting {a_code} on train {train.number}")

    segment_stops = train.stops[b_idx : a_idx + 1]
    start_dt = stop_datetime(travel_date_iso, segment_stops[0], use_arrival=False)
    end_dt = stop_datetime(travel_date_iso, segment_stops[-1], use_arrival=True)

    # Adjust if boarding happens on Day 2 of the train's run: travel_date_iso is passenger boarding date
    day_shift = segment_stops[0].day - 1
    if day_shift > 0:
        start_dt -= timedelta(days=day_shift)
        end_dt -= timedelta(days=day_shift)

    fog_scores: list[float] = []
    visibilities: list[float] = []
    stop_trace: list[dict[str, Any]] = []
    fog_weighted_km = 0.0

    for i, stop in enumerate(segment_stops):
        use_arr = i > 0 and stop.arr is not None
        ts = stop_datetime(travel_date_iso, stop, use_arrival=use_arr) - timedelta(days=day_shift)
        score, vis_m = _lookup_hourly_fog(station_forecasts.get(stop.station), ts)
        fog_scores.append(score)
        visibilities.append(vis_m)
        stop_trace.append(
            {
                "station": stop.station,
                "scheduled_time": ts.strftime("%Y-%m-%dT%H:%M"),
                "fog_severity_score": round(score, 1),
                "visibility_m": round(vis_m, 0),
            }
        )
        if i > 0:
            leg_km = max(0, stop.km - segment_stops[i - 1].km)
            avg_leg_fog = 0.5 * (fog_scores[i - 1] + score) / 100.0
            fog_weighted_km += leg_km * avg_leg_fog

    segment_distance_km = float(max(1, segment_stops[-1].km - segment_stops[0].km))
    overnight_hours = compute_overnight_fog_hours(start_dt, end_dt)
    dep_hour = round(start_dt.hour + start_dt.minute / 60.0, 2)

    features = DelayFeatures(
        fog_weighted_km=round(fog_weighted_km, 2),
        max_route_fog_score=round(max(fog_scores), 2),
        min_route_visibility_m=round(min(10000.0, min(visibilities)), 1),
        overnight_fog_hours=overnight_hours,
        corridor_avg_delay_min=round(max(0.0, float(corridor_avg_delay_min)), 1),
        incoming_rake_delay_min=round(max(0.0, float(incoming_rake_delay_min)), 1),
        priority_rank=PRIORITY_RANK_MAP.get(train.priority_tier, 4.0),
        segment_distance_km=segment_distance_km,
        is_fresh_origin_rake=1.0 if is_fresh_origin_rake else 0.0,
        departure_hour=dep_hour,
    )
    return features, stop_trace
