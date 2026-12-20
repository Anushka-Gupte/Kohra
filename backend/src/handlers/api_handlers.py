"""AWS Lambda HTTP API handlers for Fog Mode (Kohra)."""

from __future__ import annotations

import logging
import re
import uuid
from dataclasses import asdict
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
    sanitize_journey_for_client,
)

LOGGER = logging.getLogger(__name__)
IST = timezone(timedelta(hours=5, minutes=30))
EMAIL_RE = re.compile(r"^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$")
STATION_RE = re.compile(r"^[A-Z0-9]{2,6}$")
ALLOWED_MODES = {"TRAIN", "FLIGHT", "BUS", "CUSTOM"}


def _build_connection_spec(raw_conn: dict[str, Any]) -> ConnectionSpec:
    mode = str(raw_conn.get("mode", "TRAIN")).upper()
    if mode not in ALLOWED_MODES:
        raise ValueError(f"Unsupported connection mode '{mode}'.")
    departure_iso = str(raw_conn.get("departure_iso", "")).strip()
    if not departure_iso:
        raise ValueError("connection.departure_iso is required (YYYY-MM-DDTHH:MM).")
    # Validate timestamp format eagerly
    datetime.strptime(departure_iso, "%Y-%m-%dT%H:%M")

    label = str(raw_conn.get("label") or f"Onward {mode.title()}").strip()[:100]
    dest_raw = str(raw_conn["destination_station"]).strip().upper() if raw_conn.get("destination_station") else None
    if dest_raw and not STATION_RE.match(dest_raw):
        raise ValueError("destination_station must be a valid 2-6 character station code.")

    min_override = raw_conn.get("min_transfer_override_min")
    return ConnectionSpec(
        mode=mode,
        departure_iso=departure_iso,
        label=label,
        train_number=(
            str(raw_conn["train_number"]).strip()[:10] if raw_conn.get("train_number") else None
        ),
        destination_station=dest_raw,
        min_transfer_override_min=int(min_override) if min_override is not None else None,
    )


def health_handler(
    event: dict[str, Any],
    context: Any,
    runtime: KohraRuntime | None = None,
) -> dict[str, Any]:
    """GET /api/health — service health, active mode, and RailRadar quota summary."""
    rt = runtime or build_runtime()
    quota = rt.store.quota_guard.status()
    return json_response(
        200,
        {
            "service": "kohra-fog-mode",
            "status": "ok",
            "env": rt.settings.env_name,
            "region": rt.settings.aws_region,
            "data_mode": rt.settings.data_mode,
            "model_version": rt.model.version,
            "railradar_quota": asdict(quota),
        },
    )


def catalog_handler(
    event: dict[str, Any],
    context: Any,
    runtime: KohraRuntime | None = None,
) -> dict[str, Any]:
    """GET /api/catalog — returns curated corridors, stations, trains, and rake links."""
    rt = runtime or build_runtime()
    ds = rt.dataset
    return json_response(
        200,
        {
            "corridors": [asdict(c) for c in ds.corridors.values()],
            "stations": [asdict(s) for s in ds.stations.values()],
            "trains": [asdict(t) for t in ds.trains.values()],
            "rake_links": [asdict(r) for r in ds.rake_links.values()],
        },
    )


def train_lookup_handler(
    event: dict[str, Any],
    context: Any,
    runtime: KohraRuntime | None = None,
) -> dict[str, Any]:
    """GET /api/train/{train_number} — fetch real timetable & halts for ANY 5-digit Indian train."""
    rt = runtime or build_runtime()
    path_params = event.get("pathParameters") or {}
    train_number = str(path_params.get("train_number", "")).strip()
    if not (train_number.isdigit() and len(train_number) == 5):
        return error_response(400, "Please enter a valid 5-digit Indian Railways train number.")

    try:
        schedule, stations_map, rake_link = rt.rail_provider.get_train_schedule(train_number)
        return json_response(
            200,
            {
                "train": asdict(schedule),
                "stations": [asdict(st) for st in stations_map.values()],
                "rake_link": asdict(rake_link),
            },
        )
    except ValueError as exc:
        return error_response(404, str(exc))
    except Exception:
        LOGGER.exception("train_lookup_handler failed for train %s", train_number)
        return error_response(502, "Could not fetch live train schedule right now. Please try again.")


def corridors_status_handler(
    event: dict[str, Any],
    context: Any,
    runtime: KohraRuntime | None = None,
) -> dict[str, Any]:
    """GET /api/corridors/status — fog severity & delay summary across North India corridors."""
    rt = runtime or build_runtime()
    params = event.get("queryStringParameters") or {}
    scenario_override = params.get("scenario")
    if scenario_override:
        scenario_override = str(scenario_override).upper()

    corridor_cards: list[dict[str, Any]] = []
    for corridor in rt.dataset.corridors.values():
        chokepoint_forecasts, weather_src = rt.engine._get_station_forecasts(
            corridor.chokepoint_stations,
            scenario_override=scenario_override,
        )
        avg_delay, rail_src = rt.engine._compute_corridor_avg_delay(
            corridor.corridor_id,
            scenario_override=scenario_override,
        )

        peak_fog = max(
            (fc.peak_fog_score() for fc in chokepoint_forecasts.values()),
            default=0.0,
        )
        min_vis = min(
            (fc.min_visibility_m() for fc in chokepoint_forecasts.values()),
            default=5000.0,
        )

        if peak_fog >= 75 or min_vis <= 150:
            fog_level = "SEVERE"
        elif peak_fog >= 45 or min_vis <= 450:
            fog_level = "MODERATE"
        else:
            fog_level = "CLEAR"

        corridor_cards.append(
            {
                "corridor_id": corridor.corridor_id,
                "name": corridor.name,
                "chokepoint_stations": list(corridor.chokepoint_stations),
                "fog_level": fog_level,
                "peak_fog_score": round(peak_fog, 1),
                "min_visibility_m": int(round(min_vis)),
                "avg_delay_min": int(round(avg_delay)),
                "weather_source": weather_src,
                "rail_source": rail_src,
            }
        )

    quota = rt.store.quota_guard.status()
    return json_response(
        200,
        {
            "updated_at_iso": datetime.now(IST).isoformat(timespec="seconds"),
            "scenario_override": scenario_override,
            "corridors": corridor_cards,
            "railradar_quota": asdict(quota),
        },
    )


def analyze_handler(
    event: dict[str, Any],
    context: Any,
    runtime: KohraRuntime | None = None,
) -> dict[str, Any]:
    """POST /api/analyze — predict tomorrow's delay, connection miss risk, and alternatives."""
    rt = runtime or build_runtime()
    try:
        body = parse_json_body(event)
        train_number = str(body.get("train_number", "")).strip()
        boarding = str(body.get("boarding_station", "")).strip().upper()
        alighting = str(body.get("alighting_station", "")).strip().upper()
        travel_date = str(body.get("travel_date", "")).strip()
        raw_conn = body.get("connection")

        if not (train_number and boarding and alighting and travel_date and isinstance(raw_conn, dict)):
            return error_response(
                400,
                "Missing required fields.",
                "Required: train_number, boarding_station, alighting_station, travel_date, connection",
            )
        datetime.strptime(travel_date, "%Y-%m-%d")
        connection = _build_connection_spec(raw_conn)

        scenario = body.get("scenario_override")
        scenario_str = str(scenario).upper() if scenario else None
        inc_override = body.get("incoming_delay_override_min")
        inc_override_int = int(inc_override) if inc_override is not None else None

        report = analyze_journey(
            engine=rt.engine,
            train_number=train_number,
            boarding_station=boarding,
            alighting_station=alighting,
            travel_date_iso=travel_date,
            connection=connection,
            scenario_override=scenario_str,
            incoming_delay_override_min=inc_override_int,
        )
        return json_response(200, report.to_dict())
    except ValueError as exc:
        return error_response(400, "Invalid journey analysis request.", str(exc))
    except Exception:
        LOGGER.exception("analyze_handler unexpected failure")
        return error_response(500, "Could not analyze this journey right now. Please try again.")


def watchlist_handler(
    event: dict[str, Any],
    context: Any,
    runtime: KohraRuntime | None = None,
) -> dict[str, Any]:
    """POST/GET/DELETE /api/watch — manage watched journeys, EventBridge schedules & SNS email."""
    rt = runtime or build_runtime()
    client_id = extract_client_id(event)
    method = str(
        event.get("requestContext", {}).get("http", {}).get("method")
        or event.get("httpMethod")
        or "GET"
    ).upper()

    if method == "GET":
        params = event.get("queryStringParameters") or {}
        email = params.get("email")
        journeys = rt.store.list_watched_journeys(email=email, owner_id=client_id)
        safe_journeys = [sanitize_journey_for_client(j) for j in journeys]
        return json_response(200, {"count": len(safe_journeys), "journeys": safe_journeys})

    if method == "DELETE":
        path_params = event.get("pathParameters") or {}
        journey_id = str(path_params.get("journey_id", "")).strip()
        if not journey_id:
            return error_response(400, "journey_id path parameter is required.")
        existing = rt.store.get_watched_journey(journey_id)
        if existing:
            owner = str(existing.get("owner_id") or "").strip()
            if owner and owner != (client_id or ""):
                return error_response(403, "You can only remove trips watched from this device.")
            sched_names = [
                s["schedule_name"]
                for s in existing.get("schedules", [])
                if isinstance(s, dict) and s.get("schedule_name")
            ]
            rt.notifier.delete_schedules(sched_names)
            rt.store.delete_watched_journey(journey_id)
        return json_response(200, {"deleted": True, "journey_id": journey_id})

    if method == "POST":
        try:
            body = parse_json_body(event)
            client_id = client_id or extract_client_id(event, body)
            email = str(body.get("email", "")).strip().lower()
            train_number = str(body.get("train_number", "")).strip()
            boarding = str(body.get("boarding_station", "")).strip().upper()
            alighting = str(body.get("alighting_station", "")).strip().upper()
            travel_date = str(body.get("travel_date", "")).strip()
            raw_conn = body.get("connection")

            if not (email and len(email) <= 120 and EMAIL_RE.match(email)):
                return error_response(400, "Please enter a valid email address for alerts.")
            if not (train_number.isdigit() and len(train_number) == 5):
                return error_response(400, "Please provide a valid 5-digit train number.")
            if not (STATION_RE.match(boarding) and STATION_RE.match(alighting)):
                return error_response(400, "Please provide valid boarding and arrival station codes.")
            if not (travel_date and isinstance(raw_conn, dict)):
                return error_response(400, "Missing journey details for watchlist signup.")

            datetime.strptime(travel_date, "%Y-%m-%d")
            connection = _build_connection_spec(raw_conn)
            scenario = body.get("scenario_override")
            scenario_str = str(scenario).upper() if scenario else None
            language = "hi" if str(body.get("language") or "en").strip().lower().startswith("hi") else "en"

            # Run initial risk evaluation right away
            report = analyze_journey(
                engine=rt.engine,
                train_number=train_number,
                boarding_station=boarding,
                alighting_station=alighting,
                travel_date_iso=travel_date,
                connection=connection,
                scenario_override=scenario_str,
            )

            journey_id = uuid.uuid4().hex[:10]
            sub_status = rt.notifier.ensure_email_subscription(email)
            schedules = rt.notifier.schedule_pre_departure_checks(
                journey_id=journey_id,
                scheduled_departure_iso=report.prediction.scheduled_departure_iso,
            )

            now_iso = datetime.now(IST).isoformat(timespec="seconds")
            record = {
                "journey_id": journey_id,
                "owner_id": client_id or "",
                "email": email,
                "language": language,
                "train_number": train_number,
                "train_name": report.prediction.train_name,
                "boarding_station": boarding,
                "alighting_station": alighting,
                "travel_date": travel_date,
                "scheduled_departure_iso": report.prediction.scheduled_departure_iso,
                "scheduled_arrival_iso": report.prediction.scheduled_arrival_iso,
                "connection": asdict(connection),
                "scenario_override": scenario_str,
                "last_risk_level": report.connection_risk.risk_level,
                "last_miss_probability_pct": report.connection_risk.miss_probability_pct,
                "last_predicted_delay_p50_min": report.prediction.total_p50_min,
                "last_checked_at_iso": now_iso,
                "created_at_iso": now_iso,
                "alert_sent": False,
                "schedules": schedules,
                "sns_subscription": sub_status,
            }
            rt.store.save_watched_journey(record)

            return json_response(
                201,
                {
                    "journey": sanitize_journey_for_client(record),
                    "initial_analysis": report.to_dict(),
                },
            )
        except ValueError as exc:
            return error_response(400, "Invalid watchlist request.", str(exc))
        except Exception:
            LOGGER.exception("watchlist_handler unexpected failure")
            return error_response(500, "Could not save your alert right now. Please try again.")

    return error_response(405, f"Method {method} not allowed.")


def advise_handler(
    event: dict[str, Any],
    context: Any,
    runtime: KohraRuntime | None = None,
) -> dict[str, Any]:
    """POST /api/advise — tailored winter travel guidance & Q&A via Strands / Bedrock."""
    rt = runtime or build_runtime()
    try:
        body = parse_json_body(event)
        question_raw = body.get("question")
        question = str(question_raw).strip() if question_raw is not None else None
        if question == "":
            question = None
        if question and len(question) > 300:
            return error_response(400, "Please keep your question under 300 characters.")

        analysis = body.get("analysis")
        if analysis is None:
            train_number = str(body.get("train_number", "")).strip()
            boarding = str(body.get("boarding_station", "")).strip().upper()
            alighting = str(body.get("alighting_station", "")).strip().upper()
            travel_date = str(body.get("travel_date", "")).strip()
            raw_conn = body.get("connection") or {}
            if not (train_number and boarding and alighting and travel_date):
                return error_response(
                    400,
                    "Provide either 'analysis' or train_number, boarding_station, alighting_station, travel_date, and connection.",
                )
            datetime.strptime(travel_date, "%Y-%m-%d")
            connection = _build_connection_spec(raw_conn)
            scenario = body.get("scenario_override")
            scenario_str = str(scenario).upper() if scenario else None
            report = analyze_journey(
                engine=rt.engine,
                train_number=train_number,
                boarding_station=boarding,
                alighting_station=alighting,
                travel_date_iso=travel_date,
                connection=connection,
                scenario_override=scenario_str,
            )
            analysis = report.to_dict()
        elif not isinstance(analysis, dict) or "prediction" not in analysis:
            return error_response(400, "analysis must include a prediction object.")

        station_names = {code: st.name for code, st in rt.dataset.stations.items()}
        extra_names = body.get("station_names")
        if isinstance(extra_names, dict):
            for k, v in extra_names.items():
                if isinstance(k, str) and isinstance(v, str) and v.strip():
                    station_names[k.strip().upper()] = v.strip()

        language = "hi" if str(body.get("language") or "en").strip().lower().startswith("hi") else "en"
        advice = rt.advisor.advise(
            analysis=analysis,
            question=question,
            station_names=station_names,
            language=language,
        )
        return json_response(200, advice.to_dict())
    except ValueError as exc:
        return error_response(400, "Invalid advisor request.", str(exc))
    except Exception:
        LOGGER.exception("advise_handler unexpected failure")
        return error_response(500, "Could not generate travel advice right now.")
