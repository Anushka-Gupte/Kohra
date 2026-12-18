"""WeatherIngestorFn Lambda handler — polls Open-Meteo every 3h (~160 req/day, 0 RailRadar calls)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from handlers.http_utils import KohraRuntime, build_runtime, json_response

IST = timezone(timedelta(hours=5, minutes=30))


def lambda_handler(
    event: dict[str, Any],
    context: Any,
    runtime: KohraRuntime | None = None,
) -> dict[str, Any]:
    """Refresh 48h hourly Open-Meteo forecasts for all 20 North India stations into DynamoDB."""
    rt = runtime or build_runtime()
    is_http = "requestContext" in event or "httpMethod" in event

    refreshed = 0
    cached_hits = 0
    fallbacks = 0
    summaries: list[dict[str, Any]] = []

    for station in rt.dataset.stations.values():
        fc = rt.weather_client.get_station_forecast(station)
        if fc.source == "OPEN_METEO_LIVE":
            refreshed += 1
        elif fc.source == "OPEN_METEO_CACHED":
            cached_hits += 1
        else:
            fallbacks += 1
        summaries.append(
            {
                "station": station.code,
                "source": fc.source,
                "peak_fog_score": fc.peak_fog_score(),
                "min_visibility_m": int(round(fc.min_visibility_m())),
            }
        )

    payload = {
        "ran_at_iso": datetime.now(IST).isoformat(timespec="seconds"),
        "stations_total": len(summaries),
        "live_fetched": refreshed,
        "cache_hits": cached_hits,
        "fallbacks": fallbacks,
        "railradar_calls_used": 0,
        "stations": summaries,
    }
    return json_response(200, payload) if is_http else payload
