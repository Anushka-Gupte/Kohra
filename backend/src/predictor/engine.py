"""Hybrid tomorrow delay predictor combining rake-turnaround cascade + Quantile GBDT."""

from __future__ import annotations

from dataclasses import asdict, dataclass
from datetime import datetime, timedelta
from typing import Any

from common.dataset import CorridorDataset, get_default_dataset
from common.models import RakeLink, Station, StationFogForecast, TrainSchedule
from ingestor.open_meteo import OpenMeteoClient, generate_simulated_fog_forecast
from ingestor.railradar_provider import RailRadarProvider
from predictor.features import extract_journey_features, stop_datetime
from predictor.model_inference import JsonQuantileDelayModel, load_default_delay_model


@dataclass(frozen=True)
class DelayFactor:
    """Single explainable driver contributing to tomorrow's predicted delay."""

    name: str
    contribution_min: int
    severity: str  # LOW | MEDIUM | HIGH
    detail: str


@dataclass(frozen=True)
class DelayPredictionResult:
    """Full explainable delay forecast for a train journey leg."""

    train_number: str
    train_name: str
    corridor_id: str
    priority_tier: str
    boarding_station: str
    alighting_station: str
    travel_date: str
    scheduled_departure_iso: str
    scheduled_arrival_iso: str
    origin_spillover_min: int
    enroute_p25_min: int
    enroute_p50_min: int
    enroute_p85_min: int
    total_p25_min: int
    total_p50_min: int
    total_p85_min: int
    predicted_arrival_p50_iso: str
    predicted_arrival_p85_iso: str
    incoming_train_number: str | None
    incoming_delay_min: int
    is_fresh_origin_rake: bool
    corridor_avg_delay_min: int
    max_route_fog_score: float
    min_route_visibility_m: float
    data_sources: dict[str, str]
    factors: tuple[DelayFactor, ...]
    stop_fog_trace: tuple[dict[str, Any], ...]
    model_version: str

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def _fmt_duration(minutes: int) -> str:
    hrs, mins = divmod(max(0, int(round(minutes))), 60)
    if hrs == 0:
        return f"{mins}m"
    if mins == 0:
        return f"{hrs}h"
    return f"{hrs}h {mins}m"


class DelayPredictorEngine:
    """Orchestrates live/simulated inputs, rake cascade physics, and pure-Python GBDT inference."""

    def __init__(
        self,
        dataset: CorridorDataset | None = None,
        model: JsonQuantileDelayModel | None = None,
        rail_provider: RailRadarProvider | None = None,
        weather_client: OpenMeteoClient | None = None,
    ) -> None:
        self.dataset = dataset or get_default_dataset()
        self.model = model or load_default_delay_model()
        self.rail_provider = rail_provider or RailRadarProvider(dataset=self.dataset)
        self.weather_client = weather_client or OpenMeteoClient()

    def _get_station_forecasts(
        self,
        station_codes: tuple[str, ...],
        scenario_override: str | None = None,
        travel_date_iso: str | None = None,
        extra_stations: dict[str, Station] | None = None,
    ) -> tuple[dict[str, StationFogForecast], str]:
        forecasts: dict[str, StationFogForecast] = {}
        weather_sources: set[str] = set()
        start_dt = (
            datetime.strptime(travel_date_iso, "%Y-%m-%d")
            if travel_date_iso
            else None
        )

        # Sample up to 6 evenly spaced halts if a long-distance train has 25+ stops
        # (keeps Open-Meteo latency fast while covering the full route fog profile)
        codes_to_fetch = station_codes
        if len(station_codes) > 6:
            idxs = sorted(
                {0, len(station_codes) - 1}
                | {round(i * (len(station_codes) - 1) / 5) for i in range(1, 5)}
            )
            codes_to_fetch = tuple(station_codes[i] for i in idxs)

        for code in codes_to_fetch:
            station = (extra_stations or {}).get(code) or self.dataset.get_station(code)
            if station is None:
                continue
            if scenario_override is not None:
                fc = generate_simulated_fog_forecast(
                    station, scenario=scenario_override, start_dt=start_dt, hours=48
                )
            else:
                fc = self.weather_client.get_station_forecast(station)
            forecasts[code] = fc
            weather_sources.add(fc.source)

        primary_source = (
            "OPEN_METEO_LIVE"
            if "OPEN_METEO_LIVE" in weather_sources
            else ("OPEN_METEO_CACHED" if "OPEN_METEO_CACHED" in weather_sources else "SIMULATED_FOG")
        )
        return forecasts, primary_source

    def _compute_corridor_avg_delay(
        self,
        corridor_id: str,
        scenario_override: str | None = None,
        allow_live_fetch: bool = True,
        route_hub_code: str | None = None,
    ) -> tuple[float, str]:
        corridor = self.dataset.get_corridor(corridor_id)

        # In LIVE mode (real data only), compute live average delay from a single
        # chokepoint station board (1 RailRadar call -> 30-50+ live trains, cached 4h).
        if scenario_override is None and self.rail_provider.settings.data_mode == "LIVE":
            chokepoint = route_hub_code or "NDLS"
            if corridor and corridor.chokepoint_stations:
                non_ndls = [c for c in corridor.chokepoint_stations if c != "NDLS"]
                chokepoint = non_ndls[0] if non_ndls else corridor.chokepoint_stations[0]
            summary = self.rail_provider.get_station_board_summary(
                chokepoint, allow_live_fetch=allow_live_fetch
            )
            return summary.avg_delay_min, summary.source

        corridor_trains = self.dataset.find_trains_in_corridor(corridor_id)
        if not corridor_trains:
            return 0.0, "SIMULATED_FOG"

        delays = [
            self.rail_provider.get_train_status(
                train.number, force_scenario=scenario_override
            ).delay_min
            for train in corridor_trains[:6]
        ]
        return sum(delays) / len(delays), "SIMULATED_FOG"

    def predict_train_delay(
        self,
        train_number: str,
        boarding_station: str,
        alighting_station: str,
        travel_date_iso: str,
        scenario_override: str | None = None,
        incoming_delay_override_min: int | None = None,
        allow_live_fetch: bool = True,
        train_override: TrainSchedule | None = None,
        stations_override: dict[str, Station] | None = None,
        rake_link_override: RakeLink | None = None,
        precomputed_forecasts: dict[str, StationFogForecast] | None = None,
        corridor_avg_override: float | None = None,
    ) -> DelayPredictionResult:
        """Predict tomorrow's delay quantiles (P25/P50/P85) for ANY real Indian Railways train."""
        extra_stations: dict[str, Station] = dict(stations_override or {})
        rake_link: RakeLink | None = rake_link_override

        if train_override is not None:
            train = train_override
            if rake_link is None:
                rake_link = self.dataset.get_rake_link(train.number)
        elif scenario_override is None and self.rail_provider.settings.data_mode == "LIVE":
            train, real_stations, real_rake = self.rail_provider.get_train_schedule(train_number)
            extra_stations.update(real_stations)
            rake_link = real_rake
        else:
            train = self.dataset.get_train(train_number)
            if train is None:
                raise ValueError(f"Train '{train_number}' not found.")
            rake_link = self.dataset.get_rake_link(train.number)

        b_code = boarding_station.upper()
        a_code = alighting_station.upper()
        if not train.serves_segment(b_code, a_code):
            raise ValueError(f"Train {train.number} does not run from {b_code} to {a_code}.")

        # Choose a real hub station on this segment for station-board congestion lookup
        codes = train.stop_codes()
        seg_codes = codes[codes.index(b_code) : codes.index(a_code) + 1]
        mid_hub = seg_codes[len(seg_codes) // 2] if len(seg_codes) >= 3 else a_code

        # 1. Corridor congestion momentum (1 real RailRadar station board -> 4h cache)
        if corridor_avg_override is not None:
            corridor_avg_delay = corridor_avg_override
            corridor_rail_src = "CACHED_LIVE"
        else:
            corridor_avg_delay, corridor_rail_src = self._compute_corridor_avg_delay(
                train.corridor_id,
                scenario_override=scenario_override,
                allow_live_fetch=allow_live_fetch,
                route_hub_code=mid_hub,
            )

        # 2. Incoming pairing rake delay & deterministic turnaround spillover
        incoming_train_num = rake_link.incoming_train_number if rake_link else None
        is_fresh = rake_link.is_fresh_origin_rake if rake_link else True

        rail_source = corridor_rail_src
        if incoming_delay_override_min is not None:
            incoming_delay_min = max(0, int(incoming_delay_override_min))
            rail_source = "MANUAL_OVERRIDE"
        elif incoming_train_num is not None:
            incoming_snap = self.rail_provider.get_train_status(
                incoming_train_num,
                force_scenario=scenario_override,
                allow_live_fetch=allow_live_fetch,
            )
            incoming_delay_min = incoming_snap.delay_min
            rail_source = incoming_snap.source
        else:
            incoming_delay_min = 0

        origin_spillover_min = (
            rake_link.compute_origin_spillover_min(incoming_delay_min) if rake_link else 0
        )

        # 3. Tomorrow's Open-Meteo fog forecast along the train's real segment stops
        if precomputed_forecasts is not None:
            station_forecasts = precomputed_forecasts
            weather_source = "OPEN_METEO_CACHED"
        else:
            station_forecasts, weather_source = self._get_station_forecasts(
                seg_codes,
                scenario_override=scenario_override,
                travel_date_iso=travel_date_iso,
                extra_stations=extra_stations,
            )

        # 4. Feature extraction & Pure-Python GBDT quantile inference
        features, stop_trace = extract_journey_features(
            train=train,
            boarding_station=b_code,
            alighting_station=a_code,
            travel_date_iso=travel_date_iso,
            station_forecasts=station_forecasts,
            corridor_avg_delay_min=corridor_avg_delay,
            incoming_rake_delay_min=incoming_delay_min,
            is_fresh_origin_rake=is_fresh,
        )
        q_pred = self.model.predict(features)

        enroute_p25 = int(round(q_pred.p25_min))
        enroute_p50 = int(round(q_pred.p50_min))
        enroute_p85 = int(round(q_pred.p85_min))

        total_p25 = origin_spillover_min + enroute_p25
        total_p50 = origin_spillover_min + enroute_p50
        total_p85 = origin_spillover_min + enroute_p85

        # 5. Scheduled & predicted timestamps
        b_stop = train.get_stop(b_code)
        a_stop = train.get_stop(a_code)
        assert b_stop is not None and a_stop is not None
        day_shift = b_stop.day - 1
        sched_dep = stop_datetime(travel_date_iso, b_stop, use_arrival=False) - timedelta(
            days=day_shift
        )
        sched_arr = stop_datetime(travel_date_iso, a_stop, use_arrival=True) - timedelta(
            days=day_shift
        )
        pred_arr_p50 = sched_arr + timedelta(minutes=total_p50)
        pred_arr_p85 = sched_arr + timedelta(minutes=total_p85)

        # 6. Build 3 structured explainability drivers
        factors = self._build_factors(
            incoming_train_num=incoming_train_num,
            incoming_delay_min=incoming_delay_min,
            origin_spillover_min=origin_spillover_min,
            is_fresh=is_fresh,
            max_fog_score=features.max_route_fog_score,
            min_vis_m=features.min_route_visibility_m,
            overnight_hours=features.overnight_fog_hours,
            corridor_id=train.corridor_id,
            corridor_avg_delay=corridor_avg_delay,
            enroute_p50=enroute_p50,
            stop_trace=stop_trace,
        )

        return DelayPredictionResult(
            train_number=train.number,
            train_name=train.name,
            corridor_id=train.corridor_id,
            priority_tier=train.priority_tier,
            boarding_station=b_code,
            alighting_station=a_code,
            travel_date=travel_date_iso,
            scheduled_departure_iso=sched_dep.strftime("%Y-%m-%dT%H:%M"),
            scheduled_arrival_iso=sched_arr.strftime("%Y-%m-%dT%H:%M"),
            origin_spillover_min=origin_spillover_min,
            enroute_p25_min=enroute_p25,
            enroute_p50_min=enroute_p50,
            enroute_p85_min=enroute_p85,
            total_p25_min=total_p25,
            total_p50_min=total_p50,
            total_p85_min=total_p85,
            predicted_arrival_p50_iso=pred_arr_p50.strftime("%Y-%m-%dT%H:%M"),
            predicted_arrival_p85_iso=pred_arr_p85.strftime("%Y-%m-%dT%H:%M"),
            incoming_train_number=incoming_train_num,
            incoming_delay_min=incoming_delay_min,
            is_fresh_origin_rake=is_fresh,
            corridor_avg_delay_min=int(round(corridor_avg_delay)),
            max_route_fog_score=features.max_route_fog_score,
            min_route_visibility_m=features.min_route_visibility_m,
            data_sources={"rail": rail_source, "weather": weather_source},
            factors=factors,
            stop_fog_trace=tuple(stop_trace),
            model_version=q_pred.model_version,
        )

    def _build_factors(
        self,
        incoming_train_num: str | None,
        incoming_delay_min: int,
        origin_spillover_min: int,
        is_fresh: bool,
        max_fog_score: float,
        min_vis_m: float,
        overnight_hours: float,
        corridor_id: str,
        corridor_avg_delay: float,
        enroute_p50: int,
        stop_trace: list[dict[str, Any]],
    ) -> tuple[DelayFactor, ...]:
        # Factor 1: Incoming Rake Cascade
        if origin_spillover_min > 0 and incoming_train_num:
            rake_sev = "HIGH" if origin_spillover_min >= 60 else "MEDIUM"
            rake_detail = (
                f"Pairing rake {incoming_train_num} is running +{_fmt_duration(incoming_delay_min)} "
                f"late, exceeding turnaround buffer by +{_fmt_duration(origin_spillover_min)}."
            )
        elif is_fresh:
            rake_sev = "LOW"
            rake_detail = (
                "Originates with an overnight/fresh rake buffer — low risk of late start."
            )
        elif incoming_train_num:
            rake_sev = "LOW" if incoming_delay_min < 120 else "MEDIUM"
            rake_detail = (
                f"Pairing rake {incoming_train_num} is +{_fmt_duration(incoming_delay_min)} late, "
                "currently absorbed by scheduled turnaround margin."
            )
        else:
            rake_sev = "LOW"
            rake_detail = "Local originating rake with no upstream turnaround cascade."

        # Factor 2: Tomorrow's Fog Visibility Belt
        worst_stop = min(stop_trace, key=lambda s: s["visibility_m"]) if stop_trace else None
        fog_est = int(round(enroute_p50 * 0.62))
        if min_vis_m <= 150 or max_fog_score >= 75:
            fog_sev = "HIGH"
        elif min_vis_m <= 450 or max_fog_score >= 45:
            fog_sev = "MEDIUM"
        else:
            fog_sev = "LOW"

        if worst_stop:
            fog_detail = (
                f"Lowest visibility ~{int(worst_stop['visibility_m'])}m near "
                f"{worst_stop['station']} (fog index {int(round(max_fog_score))}/100, "
                f"{overnight_hours:.1f}h in peak 00:00-08:00 fog window)."
            )
        else:
            fog_detail = f"Peak route fog index {int(round(max_fog_score))}/100."

        # Factor 3: Live Corridor Congestion Momentum
        cong_est = max(0, enroute_p50 - fog_est)
        if corridor_avg_delay >= 180:
            cong_sev = "HIGH"
        elif corridor_avg_delay >= 75:
            cong_sev = "MEDIUM"
        else:
            cong_sev = "LOW"
        cong_detail = (
            f"Active trains on {corridor_id} are averaging "
            f"+{_fmt_duration(int(round(corridor_avg_delay)))} delay today, adding backlog carryover."
        )

        return (
            DelayFactor(
                name="Incoming Rake Turnaround Cascade",
                contribution_min=origin_spillover_min,
                severity=rake_sev,
                detail=rake_detail,
            ),
            DelayFactor(
                name="Tomorrow's Fog Visibility Belt",
                contribution_min=fog_est,
                severity=fog_sev,
                detail=fog_detail,
            ),
            DelayFactor(
                name="Corridor Congestion Momentum",
                contribution_min=cong_est,
                severity=cong_sev,
                detail=cong_detail,
            ),
        )
