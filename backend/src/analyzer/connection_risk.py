"""Multi-leg connection miss risk evaluator (Train -> Train / Flight / Bus)."""

from __future__ import annotations

from dataclasses import asdict, dataclass
from datetime import datetime
from typing import Any

from predictor.engine import DelayPredictionResult

MIN_TRANSFER_BUFFER_MIN: dict[str, int] = {
    "TRAIN": 30,
    "BUS": 45,
    "FLIGHT": 120,
    "CUSTOM": 30,
}


@dataclass(frozen=True)
class ConnectionSpec:
    """User's onward connection from Leg 1's alighting station."""

    mode: str  # TRAIN | FLIGHT | BUS | CUSTOM
    departure_iso: str  # YYYY-MM-DDTHH:MM (IST)
    label: str = "Onward Connection"
    train_number: str | None = None
    destination_station: str | None = None
    min_transfer_override_min: int | None = None


@dataclass(frozen=True)
class ConnectionRiskAssessment:
    """Evaluated risk of missing the onward connection."""

    connection_mode: str
    connection_label: str
    connection_departure_iso: str
    scheduled_buffer_min: int
    min_transfer_required_min: int
    effective_slack_min: int
    predicted_slack_p50_min: int
    predicted_slack_p85_min: int
    miss_probability_pct: int
    risk_level: str  # SAFE | AT_RISK | CRITICAL
    should_alert_before_leaving: bool
    headline: str
    action_summary: str

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def compute_miss_probability_pct(
    effective_slack_min: int,
    p25_min: int,
    p50_min: int,
    p85_min: int,
) -> int:
    """Estimate P(Delay > effective_slack_min) via piecewise quantile interpolation.

    Anchor points on the cumulative delay distribution:
      - Delay <= 0         -> P(miss) <= 5%
      - Delay == p25_min   -> P(miss) = 75%
      - Delay == p50_min   -> P(miss) = 50%
      - Delay == p85_min   -> P(miss) = 15%
      - Delay >= p85 + tail -> P(miss) = 3%
    """
    slack = float(effective_slack_min)
    q25 = float(max(0, p25_min))
    q50 = float(max(q25, p50_min))
    q85 = float(max(q50, p85_min))
    upper_tail = q85 + max(35.0, (q85 - q25) * 0.75)

    if slack <= 0.0:
        return 98

    if slack <= q25:
        if q25 == 0.0:
            prob = 0.75
        else:
            # Interpolate from 96% at slack=0 down to 75% at slack=q25
            prob = 0.96 - 0.21 * (slack / q25)
    elif slack <= q50:
        if q50 == q25:
            prob = 0.50
        else:
            # Interpolate from 75% at q25 down to 50% at q50
            prob = 0.75 - 0.25 * ((slack - q25) / (q50 - q25))
    elif slack <= q85:
        if q85 == q50:
            prob = 0.15
        else:
            # Interpolate from 50% at q50 down to 15% at q85
            prob = 0.50 - 0.35 * ((slack - q50) / (q85 - q50))
    elif slack <= upper_tail:
        # Interpolate from 15% at q85 down to 4% at upper_tail
        prob = 0.15 - 0.11 * ((slack - q85) / (upper_tail - q85))
    else:
        prob = 0.03

    return int(round(max(2.0, min(98.0, prob * 100.0))))


def evaluate_connection_risk(
    prediction: DelayPredictionResult,
    connection: ConnectionSpec,
) -> ConnectionRiskAssessment:
    """Assess whether Leg 1's predicted fog delay causes a missed onward connection."""
    mode = connection.mode.upper()
    if mode not in MIN_TRANSFER_BUFFER_MIN:
        raise ValueError(f"Unsupported connection mode '{connection.mode}'")

    sched_arr = datetime.strptime(prediction.scheduled_arrival_iso, "%Y-%m-%dT%H:%M")
    conn_dep = datetime.strptime(connection.departure_iso, "%Y-%m-%dT%H:%M")

    scheduled_buffer_min = int((conn_dep - sched_arr).total_seconds() // 60)
    min_transfer = (
        connection.min_transfer_override_min
        if connection.min_transfer_override_min is not None
        else MIN_TRANSFER_BUFFER_MIN[mode]
    )
    effective_slack = scheduled_buffer_min - min_transfer

    miss_pct = compute_miss_probability_pct(
        effective_slack_min=effective_slack,
        p25_min=prediction.total_p25_min,
        p50_min=prediction.total_p50_min,
        p85_min=prediction.total_p85_min,
    )

    if miss_pct >= 65:
        risk_level = "CRITICAL"
        should_alert = True
        headline = (
            f"High Risk ({miss_pct}%): You are likely to miss {connection.label} "
            f"at {prediction.alighting_station}."
        )
        action_summary = (
            f"Train {prediction.train_number} is projected +{prediction.total_p50_min}m "
            f"(up to +{prediction.total_p85_min}m) late, wiping out your "
            f"{scheduled_buffer_min}m buffer. Switch before leaving home."
        )
    elif miss_pct >= 25:
        risk_level = "AT_RISK"
        should_alert = True
        headline = (
            f"Tight Connection ({miss_pct}% miss risk): Watch {connection.label} closely."
        )
        action_summary = (
            f"Worst-case fog delay (+{prediction.total_p85_min}m) could breach your "
            f"{scheduled_buffer_min}m transfer margin. Keep a backup option ready."
        )
    else:
        risk_level = "SAFE"
        should_alert = False
        headline = f"Connection Looks Safe ({miss_pct}% miss risk)."
        action_summary = (
            f"Your {scheduled_buffer_min}m buffer comfortably absorbs the predicted "
            f"+{prediction.total_p50_min}m to +{prediction.total_p85_min}m delay band."
        )

    return ConnectionRiskAssessment(
        connection_mode=mode,
        connection_label=connection.label,
        connection_departure_iso=connection.departure_iso,
        scheduled_buffer_min=scheduled_buffer_min,
        min_transfer_required_min=min_transfer,
        effective_slack_min=effective_slack,
        predicted_slack_p50_min=effective_slack - prediction.total_p50_min,
        predicted_slack_p85_min=effective_slack - prediction.total_p85_min,
        miss_probability_pct=miss_pct,
        risk_level=risk_level,
        should_alert_before_leaving=should_alert,
        headline=headline,
        action_summary=action_summary,
    )
