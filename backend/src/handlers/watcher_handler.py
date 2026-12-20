"""JourneyWatcherFn Lambda handler — triggered by EventBridge Scheduler or Demo API."""

from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from typing import Any

from analyzer.alternatives import analyze_journey
from analyzer.connection_risk import ConnectionSpec
from handlers.http_utils import (
    KohraRuntime,
    build_runtime,
    error_response,
    extract_client_id,
    json_response,
    parse_json_body,
)

LOGGER = logging.getLogger(__name__)
IST = timezone(timedelta(hours=5, minutes=30))


def _evaluate_and_notify(
    rt: KohraRuntime,
    journey_id: str,
    check_label: str = "Pre-Departure Check",
    scenario_override: str | None = None,
    force_send_alert: bool = False,
) -> dict[str, Any]:
    journey = rt.store.get_watched_journey(journey_id)
    if journey is None:
        raise LookupError(f"Watched journey '{journey_id}' not found.")

    raw_conn = journey["connection"]
    connection = ConnectionSpec(
        mode=str(raw_conn["mode"]),
        departure_iso=str(raw_conn["departure_iso"]),
        label=str(raw_conn.get("label", "Onward Connection")),
        train_number=raw_conn.get("train_number"),
        destination_station=raw_conn.get("destination_station"),
        min_transfer_override_min=raw_conn.get("min_transfer_override_min"),
    )

    effective_scenario = scenario_override or journey.get("scenario_override")
    report = analyze_journey(
        engine=rt.engine,
        train_number=str(journey["train_number"]),
        boarding_station=str(journey["boarding_station"]),
        alighting_station=str(journey["alighting_station"]),
        travel_date_iso=str(journey["travel_date"]),
        connection=connection,
        scenario_override=effective_scenario,
    )

    should_notify = force_send_alert or report.connection_risk.should_alert_before_leaving
    alert_result: dict[str, Any] = {"sent": False, "status": "NOT_NEEDED"}
    if should_notify:
        station_names = {code: st.name for code, st in rt.dataset.stations.items()}
        alert_result = rt.notifier.publish_email_alert(
            email=str(journey["email"]),
            journey_id=journey_id,
            report=report,
            check_label=check_label,
            station_names=station_names,
            language=str(journey.get("language") or "en"),
        )

    now_iso = datetime.now(IST).isoformat(timespec="seconds")
    updated = {
        **journey,
        "last_risk_level": report.connection_risk.risk_level,
        "last_miss_probability_pct": report.connection_risk.miss_probability_pct,
        "last_predicted_delay_p50_min": report.prediction.total_p50_min,
        "last_checked_at_iso": now_iso,
        "alert_sent": bool(journey.get("alert_sent")) or bool(alert_result.get("sent")),
        "last_alert_result": alert_result,
    }
    rt.store.save_watched_journey(updated)

    return {
        "journey_id": journey_id,
        "check_label": check_label,
        "risk_level": report.connection_risk.risk_level,
        "miss_probability_pct": report.connection_risk.miss_probability_pct,
        "predicted_delay_p50_min": report.prediction.total_p50_min,
        "alert": alert_result,
        "analysis": report.to_dict(),
    }


def lambda_handler(
    event: dict[str, Any],
    context: Any,
    runtime: KohraRuntime | None = None,
) -> dict[str, Any]:
    """Handle both EventBridge Scheduler payloads and POST /api/demo/trigger-check HTTP calls."""
    rt = runtime or build_runtime()
    is_http = "requestContext" in event or "httpMethod" in event

    try:
        if is_http:
            body = parse_json_body(event)
            journey_id = str(body.get("journey_id", "")).strip()
            check_label = str(body.get("check_label") or "Demo Fog Surge Check")[:80]
            scenario = body.get("scenario_override")
            scenario_str = str(scenario).upper() if scenario else None
            force_send = bool(body.get("force_send_alert", False))

            if journey_id:
                existing = rt.store.get_watched_journey(journey_id)
                if existing is not None:
                    owner = str(existing.get("owner_id") or "").strip()
                    caller = extract_client_id(event, body) or ""
                    if owner and owner != caller:
                        return error_response(
                            403,
                            "You can only trigger alerts for trips watched from this device.",
                        )
        else:
            journey_id = str(event.get("journey_id", "")).strip()
            check_label = str(event.get("check_label") or "Scheduled Pre-Departure Check")
            scenario = event.get("scenario_override")
            scenario_str = str(scenario).upper() if scenario else None
            force_send = bool(event.get("force_send_alert", False))

        if not journey_id:
            if is_http:
                return error_response(400, "journey_id is required.")
            raise ValueError("journey_id missing in EventBridge payload.")

        result = _evaluate_and_notify(
            rt=rt,
            journey_id=journey_id,
            check_label=check_label,
            scenario_override=scenario_str,
            force_send_alert=force_send,
        )
        return json_response(200, result) if is_http else result
    except LookupError as exc:
        if is_http:
            return error_response(404, str(exc))
        raise
    except ValueError as exc:
        if is_http:
            return error_response(400, str(exc))
        raise
    except Exception:
        LOGGER.exception("watcher_handler unexpected failure")
        if is_http:
            return error_response(500, "Could not run the alert check right now. Please try again.")
        raise
