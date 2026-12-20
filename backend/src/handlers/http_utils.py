"""Shared HTTP API response helpers and DynamoDB-backed runtime factory for Lambda handlers."""

from __future__ import annotations

import json
import os
from dataclasses import dataclass
from typing import Any

from advisor.agent import KohraTravelAdvisor
from common.aws_store import KohraStore
from common.config import Settings
from common.dataset import CorridorDataset, get_default_dataset
from common.models import LiveTrainSnapshot, Station, StationFogForecast
from ingestor.open_meteo import OpenMeteoClient
from ingestor.railradar_provider import RailRadarProvider, StationBoardSummary
from predictor.engine import DelayPredictorEngine
from predictor.model_inference import JsonQuantileDelayModel, load_default_delay_model
from watcher.notifier import AlertAndScheduleManager

def _default_headers() -> dict[str, str]:
    allowed_origin = os.getenv("ALLOWED_ORIGIN", "*").strip() or "*"
    return {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": allowed_origin,
        "Access-Control-Allow-Methods": "GET,POST,DELETE,OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Kohra-Client-Id",
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
        "Referrer-Policy": "strict-origin-when-cross-origin",
        "Cache-Control": "no-store",
    }


CORS_HEADERS = _default_headers()


def extract_client_id(
    event: dict[str, Any],
    body: dict[str, Any] | None = None,
) -> str | None:
    """Extract optional per-browser ownership token from header, query param, or JSON body."""
    headers = event.get("headers") or {}
    if isinstance(headers, dict):
        for k, v in headers.items():
            if str(k).lower() == "x-kohra-client-id" and v:
                cleaned = str(v).strip()
                if 8 <= len(cleaned) <= 80:
                    return cleaned

    params = event.get("queryStringParameters") or {}
    if isinstance(params, dict) and params.get("client_id"):
        cleaned = str(params["client_id"]).strip()
        if 8 <= len(cleaned) <= 80:
            return cleaned

    if isinstance(body, dict) and body.get("client_id"):
        cleaned = str(body["client_id"]).strip()
        if 8 <= len(cleaned) <= 80:
            return cleaned
    return None


def mask_email(email: str) -> str:
    """Mask email local-part for safe UI display (e.g. t***@example.com)."""
    s = email.strip()
    if "@" not in s:
        return "***"
    local, domain = s.split("@", 1)
    if len(local) <= 1:
        masked_local = "*"
    elif len(local) == 2:
        masked_local = f"{local[0]}*"
    else:
        masked_local = f"{local[0]}***{local[-1]}"
    return f"{masked_local}@{domain}"


def sanitize_journey_for_client(record: dict[str, Any]) -> dict[str, Any]:
    """Strip internal fields and mask PII before returning a watched journey over HTTP."""
    safe = {k: v for k, v in record.items() if k not in {"PK", "SK", "owner_id", "ttl"}}
    if "email" in safe and isinstance(safe["email"], str):
        safe["email"] = mask_email(safe["email"])
    return safe


def json_response(status_code: int, payload: dict[str, Any]) -> dict[str, Any]:
    return {
        "statusCode": status_code,
        "headers": _default_headers(),
        "body": json.dumps(payload, default=str),
    }


def error_response(status_code: int, message: str, detail: str | None = None) -> dict[str, Any]:
    body: dict[str, Any] = {"error": message}
    if detail:
        body["detail"] = detail
    return json_response(status_code, body)


def parse_json_body(event: dict[str, Any]) -> dict[str, Any]:
    raw = event.get("body")
    if not raw:
        return {}
    if isinstance(raw, dict):
        return raw
    if event.get("isBase64Encoded"):
        import base64

        raw = base64.b64decode(raw).decode("utf-8")
    parsed = json.loads(raw)
    if not isinstance(parsed, dict):
        raise ValueError("Request body must be a JSON object.")
    return parsed


class StoreBackedOpenMeteoClient(OpenMeteoClient):
    """Open-Meteo client that reads/writes 3-hour cached forecasts via KohraStore (DynamoDB)."""

    def __init__(self, store: KohraStore, **kwargs: Any) -> None:
        super().__init__(
            cache_ttl_hours=store.settings.open_meteo_cache_ttl_hours,
            strict_live=(store.settings.data_mode == "LIVE"),
            **kwargs,
        )
        self._store = store

    def get_station_forecast(
        self,
        station: Station,
        forecast_days: int = 2,
        fallback_scenario: str = "MODERATE_FOG",
    ) -> StationFogForecast:
        cached = self._store.get_station_forecast(station.code, allow_stale=False)
        if cached is not None:
            return cached

        try:
            forecast = super().get_station_forecast(
                station, forecast_days=forecast_days, fallback_scenario=fallback_scenario
            )
        except RuntimeError:
            stale = self._store.get_station_forecast(station.code, allow_stale=True)
            if stale is not None:
                return stale
            raise

        if forecast.source == "OPEN_METEO_LIVE":
            try:
                self._store.save_station_forecast(forecast)
            except Exception:
                pass
            return forecast

        stale = self._store.get_station_forecast(station.code, allow_stale=True)
        return stale or forecast


class StoreBackedRailRadarProvider(RailRadarProvider):
    """RailRadar adapter backed by KohraStore for cross-Lambda cache & atomic monthly quota."""

    def __init__(
        self,
        store: KohraStore,
        dataset: CorridorDataset,
        **kwargs: Any,
    ) -> None:
        super().__init__(
            settings=store.settings,
            dataset=dataset,
            quota_guard=store.quota_guard,
            **kwargs,
        )
        self._store = store

    def _get_cached_train(self, train_number: str) -> LiveTrainSnapshot | None:
        mem = super()._get_cached_train(train_number)
        if mem is not None:
            return mem
        return self._store.get_train_snapshot(train_number)

    def _get_cached_board_summary(self, station_code: str) -> StationBoardSummary | None:
        mem = super()._get_cached_board_summary(station_code)
        if mem is not None:
            return mem
        rec = self._store.get_board_summary(station_code)
        if rec is None:
            return None
        return StationBoardSummary(
            station_code=str(rec["station_code"]),
            avg_delay_min=float(rec["avg_delay_min"]),
            train_count=int(rec["train_count"]),
            captured_at_iso=str(rec["captured_at_iso"]),
            source="CACHED_LIVE",
        )

    def _get_cached_schedule_payload(self, train_number: str) -> dict[str, Any] | None:
        mem = super()._get_cached_schedule_payload(train_number)
        if mem is not None:
            return mem
        return self._store.get_cached_json(f"SCHEDULE#{train_number.strip()}", "V1")

    def _save_cached_schedule_payload(self, train_number: str, payload: dict[str, Any]) -> None:
        super()._save_cached_schedule_payload(train_number, payload)
        try:
            self._store.save_cached_json(
                f"SCHEDULE#{train_number.strip()}", "V1", payload, ttl_hours=24
            )
        except Exception:
            pass

    def _get_cached_between_payload(self, origin: str, dest: str) -> dict[str, Any] | None:
        mem = super()._get_cached_between_payload(origin, dest)
        if mem is not None:
            return mem
        return self._store.get_cached_json(f"BETWEEN#{origin.upper()}#{dest.upper()}", "V1")

    def _save_cached_between_payload(
        self, origin: str, dest: str, payload: dict[str, Any]
    ) -> None:
        super()._save_cached_between_payload(origin, dest, payload)
        try:
            self._store.save_cached_json(
                f"BETWEEN#{origin.upper()}#{dest.upper()}", "V1", payload, ttl_hours=24
            )
        except Exception:
            pass

    def fetch_station_board_fanout(
        self,
        station_code: str,
        allow_demo_reserve: bool = False,
        fallback_scenario: str = "SEVERE_FOG_WAVE",
    ) -> list[LiveTrainSnapshot]:
        snapshots = super().fetch_station_board_fanout(
            station_code=station_code,
            allow_demo_reserve=allow_demo_reserve,
            fallback_scenario=fallback_scenario,
        )
        if self.settings.data_mode == "LIVE":
            avg_delay = (
                round(sum(s.delay_min for s in snapshots) / len(snapshots), 1)
                if snapshots
                else 0.0
            )
            captured = snapshots[0].captured_at_iso if snapshots else ""
            try:
                self._store.save_board_summary(
                    station_code=station_code,
                    avg_delay_min=avg_delay,
                    train_count=len(snapshots),
                    captured_at_iso=captured,
                )
            except Exception:
                pass
            for snap in snapshots:
                if snap.source == "RAILRADAR_STATION_BOARD":
                    try:
                        self._store.save_train_snapshot(snap)
                    except Exception:
                        pass
        return snapshots

    def get_train_status(
        self,
        train_number: str,
        force_scenario: str | None = None,
        allow_demo_reserve: bool = False,
        allow_live_fetch: bool = True,
    ) -> LiveTrainSnapshot:
        snap = super().get_train_status(
            train_number=train_number,
            force_scenario=force_scenario,
            allow_demo_reserve=allow_demo_reserve,
            allow_live_fetch=allow_live_fetch,
        )
        if snap.source == "RAILRADAR_LIVE":
            try:
                self._store.save_train_snapshot(snap)
            except Exception:
                pass
        return snap


@dataclass
class KohraRuntime:
    """Wired runtime dependencies shared by API and EventBridge Lambda handlers."""

    settings: Settings
    dataset: CorridorDataset
    model: JsonQuantileDelayModel
    store: KohraStore
    weather_client: StoreBackedOpenMeteoClient
    rail_provider: StoreBackedRailRadarProvider
    engine: DelayPredictorEngine
    notifier: AlertAndScheduleManager
    advisor: KohraTravelAdvisor


_CACHED_RUNTIME: KohraRuntime | None = None


def build_runtime(
    use_memory: bool | None = None,
    dry_run_alerts: bool | None = None,
    settings: Settings | None = None,
    force_new: bool = False,
) -> KohraRuntime:
    """Create or reuse warm Lambda runtime dependencies."""
    global _CACHED_RUNTIME
    if _CACHED_RUNTIME is not None and not force_new and use_memory is None:
        return _CACHED_RUNTIME

    cfg = settings or Settings.from_env()
    mem_mode = (
        use_memory
        if use_memory is not None
        else os.getenv("KOHRA_LOCAL_MEMORY", "false").lower() == "true"
    )
    dry_alerts = dry_run_alerts if dry_run_alerts is not None else mem_mode

    dataset = get_default_dataset()
    model = load_default_delay_model()
    store = KohraStore(settings=cfg, use_memory=mem_mode)
    weather_client = StoreBackedOpenMeteoClient(store=store)
    rail_provider = StoreBackedRailRadarProvider(store=store, dataset=dataset)
    engine = DelayPredictorEngine(
        dataset=dataset,
        model=model,
        rail_provider=rail_provider,
        weather_client=weather_client,
    )
    notifier = AlertAndScheduleManager(
        region=cfg.aws_region,
        topic_arn=cfg.alerts_topic_arn,
        dry_run=dry_alerts,
    )
    advisor = KohraTravelAdvisor(
        region=cfg.aws_region,
        model_id=cfg.bedrock_model_id,
        enabled=cfg.advisor_enabled,
    )
    runtime = KohraRuntime(
        settings=cfg,
        dataset=dataset,
        model=model,
        store=store,
        weather_client=weather_client,
        rail_provider=rail_provider,
        engine=engine,
        notifier=notifier,
        advisor=advisor,
    )
    if not force_new and use_memory is None:
        _CACHED_RUNTIME = runtime
    return runtime
