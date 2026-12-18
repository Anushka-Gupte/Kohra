"""Alternative route recommender ('What to Take Instead') and unified journey analyzer."""

from __future__ import annotations

from dataclasses import asdict, dataclass
from datetime import datetime, timedelta
from typing import Any

from analyzer.connection_risk import (
    ConnectionRiskAssessment,
    ConnectionSpec,
    evaluate_connection_risk,
)
from predictor.engine import DelayPredictionResult, DelayPredictorEngine
from predictor.features import stop_datetime


@dataclass(frozen=True)
class AlternativeOption:
    """Ranked backup option to avoid a missed winter fog connection."""

    category: str  # FRESH_RAKE_LEG1 | LATER_LEG2_CONNECTION | CORRIDOR_ESCAPE
    title: str
    badge: str
    train_number: str | None
    departure_iso: str | None
    arrival_iso: str | None
    predicted_delay_p50_min: int | None
    new_miss_probability_pct: int | None
    new_risk_level: str
    reason: str

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True)
class JourneyAnalysisReport:
    """Complete Phase 2 analysis payload returned by `/api/analyze` and `JourneyWatcherFn`."""

    prediction: DelayPredictionResult
    connection_risk: ConnectionRiskAssessment
    alternatives: tuple[AlternativeOption, ...]

    def to_dict(self) -> dict[str, Any]:
        return {
            "prediction": self.prediction.to_dict(),
            "connection_risk": self.connection_risk.to_dict(),
            "alternatives": [alt.to_dict() for alt in self.alternatives],
        }


def recommend_alternatives(
    engine: DelayPredictorEngine,
    primary_prediction: DelayPredictionResult,
    primary_risk: ConnectionRiskAssessment,
    connection: ConnectionSpec,
    scenario_override: str | None = None,
) -> tuple[AlternativeOption, ...]:
    """Generate and rank up to 4 actionable alternatives when connection is AT_RISK or CRITICAL."""
    candidates: list[tuple[int, AlternativeOption]] = []
    dataset = engine.dataset
    conn_dep_dt = datetime.strptime(connection.departure_iso, "%Y-%m-%dT%H:%M")

    # 1. Leg 1 Swaps: Search real Indian Railways trains serving boarding -> alighting
    if scenario_override is None and engine.rail_provider.settings.data_mode == "LIVE":
        alt_leg1_trains = engine.rail_provider.get_trains_between(
            primary_prediction.boarding_station,
            primary_prediction.alighting_station,
        )
    else:
        alt_leg1_trains = dataset.find_trains_between(
            primary_prediction.boarding_station,
            primary_prediction.alighting_station,
        )

    for alt_train in alt_leg1_trains[:15]:
        if alt_train.number == primary_prediction.train_number:
            continue

        # Try same travel date and also the morning of connection date (for daytime fresh rakes!)
        candidate_dates = {primary_prediction.travel_date, connection.departure_iso[:10]}
        best_for_train: tuple[int, AlternativeOption] | None = None

        for c_date in sorted(candidate_dates):
            try:
                alt_pred = engine.predict_train_delay(
                    train_number=alt_train.number,
                    boarding_station=primary_prediction.boarding_station,
                    alighting_station=primary_prediction.alighting_station,
                    travel_date_iso=c_date,
                    scenario_override=scenario_override,
                    allow_live_fetch=False,
                    train_override=alt_train,
                    corridor_avg_override=float(primary_prediction.corridor_avg_delay_min),
                )
            except ValueError:
                continue

            alt_arr_dt = datetime.strptime(alt_pred.scheduled_arrival_iso, "%Y-%m-%dT%H:%M")
            # Must be scheduled to arrive before connection departs and within 24h prior
            buf_min = int((conn_dep_dt - alt_arr_dt).total_seconds() // 60)
            if buf_min < 25 or buf_min > 18 * 60:
                continue

            alt_risk = evaluate_connection_risk(alt_pred, connection)
            if alt_risk.miss_probability_pct >= primary_risk.miss_probability_pct - 10:
                continue

            badge = (
                "Fresh Rake • Daytime Priority"
                if alt_pred.is_fresh_origin_rake
                else f"Higher Margin ({alt_train.priority_tier.replace('_', ' ').title()})"
            )
            option = AlternativeOption(
                category="FRESH_RAKE_LEG1",
                title=f"Take {alt_train.number} {alt_train.name}",
                badge=badge,
                train_number=alt_train.number,
                departure_iso=alt_pred.scheduled_departure_iso,
                arrival_iso=alt_pred.scheduled_arrival_iso,
                predicted_delay_p50_min=alt_pred.total_p50_min,
                new_miss_probability_pct=alt_risk.miss_probability_pct,
                new_risk_level=alt_risk.risk_level,
                reason=(
                    f"Cuts miss risk from {primary_risk.miss_probability_pct}% to "
                    f"{alt_risk.miss_probability_pct}% (projected delay +{alt_pred.total_p50_min}m "
                    f"vs +{primary_prediction.total_p50_min}m)."
                ),
            )
            # Lower score = better rank
            rank_score = alt_risk.miss_probability_pct * 10 + (0 if alt_pred.is_fresh_origin_rake else 50)
            if best_for_train is None or rank_score < best_for_train[0]:
                best_for_train = (rank_score, option)

        if best_for_train is not None:
            candidates.append(best_for_train)

    # 2. Later Leg 2 Onward Connections (when user has an onward rail destination)
    if connection.destination_station:
        pred_p50_arr = datetime.strptime(
            primary_prediction.predicted_arrival_p50_iso, "%Y-%m-%dT%H:%M"
        )
        pred_p85_arr = datetime.strptime(
            primary_prediction.predicted_arrival_p85_iso, "%Y-%m-%dT%H:%M"
        )
        min_safe_dep = pred_p50_arr + timedelta(minutes=primary_risk.min_transfer_required_min)

        if scenario_override is None and engine.rail_provider.settings.data_mode == "LIVE":
            later_trains = engine.rail_provider.get_trains_between(
                primary_prediction.alighting_station,
                connection.destination_station,
            )
        else:
            later_trains = dataset.find_trains_between(
                primary_prediction.alighting_station,
                connection.destination_station,
            )
        for onward in later_trains[:12]:
            if connection.train_number and onward.number == connection.train_number:
                continue
            dep_stop = onward.get_stop(primary_prediction.alighting_station)
            arr_stop = onward.get_stop(connection.destination_station)
            if dep_stop is None or arr_stop is None or dep_stop.dep is None:
                continue

            onward_date = pred_p50_arr.strftime("%Y-%m-%d")
            day_shift = dep_stop.day - 1
            onward_dep_dt = stop_datetime(onward_date, dep_stop, use_arrival=False) - timedelta(
                days=day_shift
            )
            onward_arr_dt = stop_datetime(onward_date, arr_stop, use_arrival=True) - timedelta(
                days=day_shift
            )
            if onward_dep_dt < min_safe_dep:
                onward_dep_dt += timedelta(days=1)
                onward_arr_dt += timedelta(days=1)

            wait_after_p50 = int((onward_dep_dt - pred_p50_arr).total_seconds() // 60)
            if wait_after_p50 > 14 * 60:
                continue

            new_conn = ConnectionSpec(
                mode="TRAIN",
                departure_iso=onward_dep_dt.strftime("%Y-%m-%dT%H:%M"),
                label=f"{onward.number} {onward.name}",
                train_number=onward.number,
                destination_station=connection.destination_station,
            )
            new_risk = evaluate_connection_risk(primary_prediction, new_conn)
            clears_p85 = onward_dep_dt >= (
                pred_p85_arr + timedelta(minutes=primary_risk.min_transfer_required_min)
            )
            badge = "Safe Past P85 Delay" if clears_p85 else "Safe Backup Onward Train"
            option = AlternativeOption(
                category="LATER_LEG2_CONNECTION",
                title=f"Rebook Leg 2 -> {onward.number} {onward.name}",
                badge=badge,
                train_number=onward.number,
                departure_iso=onward_dep_dt.strftime("%Y-%m-%dT%H:%M"),
                arrival_iso=onward_arr_dt.strftime("%Y-%m-%dT%H:%M"),
                predicted_delay_p50_min=primary_prediction.total_p50_min,
                new_miss_probability_pct=new_risk.miss_probability_pct,
                new_risk_level=new_risk.risk_level,
                reason=(
                    f"Departs {primary_prediction.alighting_station} at "
                    f"{onward_dep_dt.strftime('%H:%M')} IST, lowering miss risk to "
                    f"{new_risk.miss_probability_pct}% even if Leg 1 runs late."
                ),
            )
            candidates.append((new_risk.miss_probability_pct * 10 + 120, option))

    # Sort best first and keep top 3 rail alternatives
    candidates.sort(key=lambda item: item[0])
    top_options = [opt for _, opt in candidates[:3]]

    # 3. Corridor Escape Advice when fog is extreme or rail alternatives remain risky
    best_rail_miss = min(
        (opt.new_miss_probability_pct for opt in top_options if opt.new_miss_probability_pct is not None),
        default=primary_risk.miss_probability_pct,
    )
    if (
        primary_risk.risk_level != "SAFE"
        and (primary_prediction.max_route_fog_score >= 75.0 or best_rail_miss >= 35)
    ):
        escape = AlternativeOption(
            category="CORRIDOR_ESCAPE",
            title=f"Daytime Flight / Expressway Bus Bypass ({primary_prediction.boarding_station} -> {primary_prediction.alighting_station})",
            badge="Dense Fog Rail Escape",
            train_number=None,
            departure_iso=None,
            arrival_iso=None,
            predicted_delay_p50_min=None,
            new_miss_probability_pct=15,
            new_risk_level="SAFE",
            reason=(
                f"Corridor {primary_prediction.corridor_id} shows extreme radiation fog "
                f"(min visibility ~{int(primary_prediction.min_route_visibility_m)}m). "
                "If your onward connection is non-refundable (e.g. flight), travel a day early "
                "or take a post-10:00 IST daytime flight/expressway bus after fog lifts."
            ),
        )
        top_options.append(escape)

    return tuple(top_options)


def analyze_journey(
    engine: DelayPredictorEngine,
    train_number: str,
    boarding_station: str,
    alighting_station: str,
    travel_date_iso: str,
    connection: ConnectionSpec,
    scenario_override: str | None = None,
    incoming_delay_override_min: int | None = None,
) -> JourneyAnalysisReport:
    """Unified entry point: predict Leg 1 delay, score connection risk, and rank alternatives."""
    prediction = engine.predict_train_delay(
        train_number=train_number,
        boarding_station=boarding_station,
        alighting_station=alighting_station,
        travel_date_iso=travel_date_iso,
        scenario_override=scenario_override,
        incoming_delay_override_min=incoming_delay_override_min,
    )
    risk = evaluate_connection_risk(prediction, connection)
    alternatives = recommend_alternatives(
        engine=engine,
        primary_prediction=prediction,
        primary_risk=risk,
        connection=connection,
        scenario_override=scenario_override,
    )
    return JourneyAnalysisReport(
        prediction=prediction,
        connection_risk=risk,
        alternatives=alternatives,
    )
