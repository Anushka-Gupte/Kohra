"""Pure-Python typed domain models for Fog Mode (Kohra)."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any


@dataclass(frozen=True)
class Corridor:
    """A North India winter rail corridor."""

    corridor_id: str
    name: str
    description: str
    chokepoint_stations: tuple[str, ...]
    stations: tuple[str, ...]
    historical_dec_avg_delay_min: int
    historical_severe_fog_delay_min: int


@dataclass(frozen=True)
class Station:
    """A railway junction along a North India fog corridor."""

    code: str
    name: str
    state: str
    lat: float
    lon: float
    corridors: tuple[str, ...]
    fog_proneness: float
    is_chokepoint: bool


@dataclass(frozen=True)
class TrainStop:
    """Scheduled halt on a train route."""

    station: str
    arr: str | None  # HH:MM IST
    dep: str | None  # HH:MM IST
    day: int
    km: int


@dataclass(frozen=True)
class TrainSchedule:
    """Curated static timetable for a train."""

    number: str
    name: str
    corridor_id: str
    priority_tier: str  # VANDE_BHARAT | RAJDHANI | SHATABDI | SUPERFAST | EXPRESS
    direction: str  # UP | DOWN
    origin: str
    destination: str
    stops: tuple[TrainStop, ...]

    def stop_codes(self) -> tuple[str, ...]:
        return tuple(stop.station for stop in self.stops)

    def get_stop(self, station_code: str) -> TrainStop | None:
        code = station_code.upper()
        for stop in self.stops:
            if stop.station == code:
                return stop
        return None

    def serves_segment(self, origin_code: str, dest_code: str) -> bool:
        codes = self.stop_codes()
        o_code = origin_code.upper()
        d_code = dest_code.upper()
        if o_code not in codes or d_code not in codes:
            return False
        return codes.index(o_code) < codes.index(d_code)


@dataclass(frozen=True)
class RakeLink:
    """Physical rake turnaround relationship driving tomorrow's origin spillover."""

    train_number: str
    incoming_train_number: str | None
    origin_station: str
    scheduled_turnaround_min: int
    min_maintenance_min: int
    is_fresh_origin_rake: bool

    def compute_origin_spillover_min(self, incoming_delay_min: int) -> int:
        """Compute guaranteed departure spillover delay in minutes."""
        if incoming_delay_min <= 0 or self.incoming_train_number is None:
            return 0
        absorbable_buffer = max(0, self.scheduled_turnaround_min - self.min_maintenance_min)
        return max(0, incoming_delay_min - absorbable_buffer)


@dataclass(frozen=True)
class HourlyFogPoint:
    """Single hourly weather observation/forecast and computed fog severity."""

    station_code: str
    timestamp_iso: str  # YYYY-MM-DDTHH:MM (Asia/Kolkata)
    visibility_m: float
    temperature_c: float
    dew_point_c: float
    relative_humidity_pct: float
    wind_speed_kmh: float
    fog_severity_score: float  # 0.0 (clear) to 100.0 (extreme zero-visibility fog)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True)
class StationFogForecast:
    """Multi-hour fog forecast for one station."""

    station_code: str
    fetched_at_iso: str
    source: str  # OPEN_METEO_LIVE | OPEN_METEO_CACHED | SIMULATED_FOG
    hourly: tuple[HourlyFogPoint, ...] = field(default_factory=tuple)

    def peak_fog_score(self) -> float:
        if not self.hourly:
            return 0.0
        return max(p.fog_severity_score for p in self.hourly)

    def min_visibility_m(self) -> float:
        if not self.hourly:
            return 10000.0
        return min(p.visibility_m for p in self.hourly)


@dataclass(frozen=True)
class LiveTrainSnapshot:
    """Point-in-time running status of a train (from RailRadar live, cache, or simulator)."""

    train_number: str
    delay_min: int
    current_station: str
    corridor_id: str
    captured_at_iso: str
    source: str  # RAILRADAR_LIVE | RAILRADAR_STATION_BOARD | CACHED_LIVE | SIMULATED_FOG
    status_note: str = ""

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)
