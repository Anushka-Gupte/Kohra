"""DynamoDB persistence and atomic RailRadar quota counter (with in-memory dev fallback).

Tables (On-Demand + TTL):
  1. TrainStatusSnapshots:
       - Per-train cache: PK = TRAIN#<num>, SK = LATEST (4h TTL)
       - Monthly RailRadar quota counter: PK = QUOTA#RAILRADAR, SK = MONTH#<YYYY-MM>
  2. CorridorFogState:
       - Per-station 48h Open-Meteo forecast: PK = STATION#<code>, SK = FORECAST (3h TTL)
  3. WatchedJourneys:
       - User watched itineraries: PK = JOURNEY#<id>, SK = META (14d TTL)
"""

from __future__ import annotations

import json
import time
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Any

from common.config import Settings
from common.models import HourlyFogPoint, LiveTrainSnapshot, StationFogForecast
from ingestor.railradar_provider import MonthlyQuotaGuard, QuotaExceededError, QuotaStatus

IST = timezone(timedelta(hours=5, minutes=30))


def _to_ddb(obj: Any) -> Any:
    """Recursively convert floats to Decimal for DynamoDB serialization."""
    if isinstance(obj, float):
        return Decimal(str(obj))
    if isinstance(obj, dict):
        return {k: _to_ddb(v) for k, v in obj.items() if v is not None}
    if isinstance(obj, (list, tuple)):
        return [_to_ddb(v) for v in obj]
    return obj


def _from_ddb(obj: Any) -> Any:
    """Recursively convert DynamoDB Decimals back to native int/float."""
    if isinstance(obj, Decimal):
        return int(obj) if obj == int(obj) else float(obj)
    if isinstance(obj, dict):
        return {k: _from_ddb(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_from_ddb(v) for v in obj]
    return obj


class DynamoQuotaGuard(MonthlyQuotaGuard):
    """Atomic DynamoDB-backed RailRadar monthly quota guard across all Lambda instances."""

    def __init__(
        self,
        snapshots_table: Any,
        soft_cap: int = 425,
        hard_cap: int = 500,
        max_req_per_min: int = 20,
    ) -> None:
        super().__init__(soft_cap=soft_cap, hard_cap=hard_cap, max_req_per_min=max_req_per_min)
        self._table = snapshots_table

    def _read_month_count(self, month: str) -> int:
        resp = self._table.get_item(
            Key={"PK": "QUOTA#RAILRADAR", "SK": f"MONTH#{month}"},
            ConsistentRead=True,
        )
        item = resp.get("Item")
        if not item:
            return 0
        return int(item.get("used_count", 0))

    def status(self) -> QuotaStatus:
        now = self._clock()
        self._prune_minute_window(now)
        month = self._current_month_key()
        used = self._read_month_count(month)
        return QuotaStatus(
            month_key=month,
            used_this_month=used,
            soft_cap=self.soft_cap,
            hard_cap=self.hard_cap,
            remaining_before_soft_cap=max(0, self.soft_cap - used),
            remaining_before_hard_cap=max(0, self.hard_cap - used),
            requests_last_minute=len(self._recent_timestamps),
            max_req_per_min=self.max_req_per_min,
        )

    def acquire(self, allow_demo_reserve: bool = False) -> QuotaStatus:
        now = self._clock()
        self._prune_minute_window(now)
        if len(self._recent_timestamps) >= self.max_req_per_min:
            raise QuotaExceededError(
                f"RailRadar rate limit guard triggered ({self.max_req_per_min} req/min)."
            )

        month = self._current_month_key()
        limit = self.hard_cap if allow_demo_reserve else self.soft_cap
        ttl_epoch = int(now + 45 * 86400)

        try:
            resp = self._table.update_item(
                Key={"PK": "QUOTA#RAILRADAR", "SK": f"MONTH#{month}"},
                UpdateExpression=(
                    "SET used_count = if_not_exists(used_count, :zero) + :one, "
                    "updated_at = :ts, #ttl = :ttl"
                ),
                ConditionExpression="attribute_not_exists(used_count) OR used_count < :limit",
                ExpressionAttributeNames={"#ttl": "ttl"},
                ExpressionAttributeValues={
                    ":zero": 0,
                    ":one": 1,
                    ":limit": limit,
                    ":ts": datetime.fromtimestamp(now, tz=IST).isoformat(timespec="seconds"),
                    ":ttl": ttl_epoch,
                },
                ReturnValues="UPDATED_NEW",
            )
            used = int(resp["Attributes"]["used_count"])
        except Exception as exc:
            if "ConditionalCheckFailedException" in type(exc).__name__ or (
                "ConditionalCheckFailedException" in str(exc)
            ):
                raise QuotaExceededError(
                    f"RailRadar monthly quota cap reached ({limit}/{limit} for {month})."
                ) from exc
            raise

        self._recent_timestamps.append(now)
        return QuotaStatus(
            month_key=month,
            used_this_month=used,
            soft_cap=self.soft_cap,
            hard_cap=self.hard_cap,
            remaining_before_soft_cap=max(0, self.soft_cap - used),
            remaining_before_hard_cap=max(0, self.hard_cap - used),
            requests_last_minute=len(self._recent_timestamps),
            max_req_per_min=self.max_req_per_min,
        )


class KohraStore:
    """Unified storage facade backed by DynamoDB (AWS) or in-memory dicts (local tests)."""

    def __init__(
        self,
        settings: Settings | None = None,
        use_memory: bool = False,
        dynamodb_resource: Any | None = None,
    ) -> None:
        self.settings = settings or Settings.from_env()
        self.use_memory = use_memory

        self._mem_trains: dict[str, tuple[float, dict[str, Any]]] = {}
        self._mem_boards: dict[str, tuple[float, dict[str, Any]]] = {}
        self._mem_json: dict[str, tuple[float, dict[str, Any]]] = {}
        self._mem_weather: dict[str, tuple[float, dict[str, Any]]] = {}
        self._mem_journeys: dict[str, dict[str, Any]] = {}
        self._mem_quota = MonthlyQuotaGuard(
            soft_cap=self.settings.railradar_monthly_soft_cap,
            hard_cap=self.settings.railradar_monthly_hard_cap,
            max_req_per_min=self.settings.railradar_max_req_per_min,
        )

        self._snapshots_table: Any = None
        self._fog_table: Any = None
        self._journeys_table: Any = None
        self._quota_guard: MonthlyQuotaGuard = self._mem_quota

        if not use_memory:
            if dynamodb_resource is None:
                import boto3

                dynamodb_resource = boto3.resource("dynamodb", region_name=self.settings.aws_region)
            self._snapshots_table = dynamodb_resource.Table(self.settings.train_snapshots_table)
            self._fog_table = dynamodb_resource.Table(self.settings.corridor_fog_table)
            self._journeys_table = dynamodb_resource.Table(self.settings.watched_journeys_table)
            self._quota_guard = DynamoQuotaGuard(
                snapshots_table=self._snapshots_table,
                soft_cap=self.settings.railradar_monthly_soft_cap,
                hard_cap=self.settings.railradar_monthly_hard_cap,
                max_req_per_min=self.settings.railradar_max_req_per_min,
            )

    @property
    def quota_guard(self) -> MonthlyQuotaGuard:
        return self._quota_guard

    # --- Train Status Snapshots (4h TTL) ---

    def save_train_snapshot(self, snapshot: LiveTrainSnapshot, ttl_hours: int | None = None) -> None:
        ttl_h = ttl_hours if ttl_hours is not None else self.settings.railradar_cache_ttl_hours
        expires_at = int(time.time() + ttl_h * 3600)
        record = snapshot.to_dict()
        record["expires_at"] = expires_at

        if self.use_memory:
            self._mem_trains[snapshot.train_number] = (float(expires_at), record)
            return

        self._snapshots_table.put_item(
            Item=_to_ddb(
                {
                    "PK": f"TRAIN#{snapshot.train_number}",
                    "SK": "LATEST",
                    **record,
                    "ttl": expires_at,
                }
            )
        )

    def get_train_snapshot(self, train_number: str) -> LiveTrainSnapshot | None:
        num = train_number.strip()
        now = time.time()

        if self.use_memory:
            entry = self._mem_trains.get(num)
            if not entry or entry[0] < now:
                return None
            rec = entry[1]
        else:
            resp = self._snapshots_table.get_item(Key={"PK": f"TRAIN#{num}", "SK": "LATEST"})
            item = resp.get("Item")
            if not item:
                return None
            rec = _from_ddb(item)
            if float(rec.get("expires_at", 0)) < now:
                return None

        return LiveTrainSnapshot(
            train_number=str(rec["train_number"]),
            delay_min=int(rec["delay_min"]),
            current_station=str(rec["current_station"]),
            corridor_id=str(rec["corridor_id"]),
            captured_at_iso=str(rec["captured_at_iso"]),
            source="CACHED_LIVE" if rec.get("source") != "SIMULATED_FOG" else "SIMULATED_FOG",
            status_note=str(rec.get("status_note", "")),
        )

    def save_board_summary(
        self,
        station_code: str,
        avg_delay_min: float,
        train_count: int,
        captured_at_iso: str,
        ttl_hours: int | None = None,
    ) -> None:
        code = station_code.upper()
        ttl_h = ttl_hours if ttl_hours is not None else self.settings.railradar_cache_ttl_hours
        expires_at = int(time.time() + ttl_h * 3600)
        rec = {
            "station_code": code,
            "avg_delay_min": float(avg_delay_min),
            "train_count": int(train_count),
            "captured_at_iso": captured_at_iso,
            "expires_at": expires_at,
        }
        if self.use_memory:
            self._mem_boards[code] = (float(expires_at), rec)
            return
        self._snapshots_table.put_item(
            Item=_to_ddb({"PK": f"BOARD#{code}", "SK": "LATEST", **rec, "ttl": expires_at})
        )

    def get_board_summary(self, station_code: str) -> dict[str, Any] | None:
        code = station_code.upper()
        now = time.time()
        if self.use_memory:
            entry = self._mem_boards.get(code)
            if not entry or entry[0] < now:
                return None
            return entry[1]
        resp = self._snapshots_table.get_item(Key={"PK": f"BOARD#{code}", "SK": "LATEST"})
        item = resp.get("Item")
        if not item:
            return None
        rec = _from_ddb(item)
        if float(rec.get("expires_at", 0)) < now:
            return None
        return rec

    # --- Generic 24h JSON Cache (Real RailRadar Schedules & Trains-Between) ---

    def save_cached_json(
        self,
        pk: str,
        sk: str,
        payload: dict[str, Any],
        ttl_hours: int = 24,
    ) -> None:
        expires_at = int(time.time() + ttl_hours * 3600)
        key = f"{pk}|{sk}"
        if self.use_memory:
            self._mem_json[key] = (float(expires_at), payload)
            return
        self._snapshots_table.put_item(
            Item=_to_ddb(
                {
                    "PK": pk,
                    "SK": sk,
                    "payload_json": json.dumps(payload, separators=(",", ":")),
                    "expires_at": expires_at,
                    "ttl": expires_at,
                }
            )
        )

    def get_cached_json(self, pk: str, sk: str) -> dict[str, Any] | None:
        now = time.time()
        key = f"{pk}|{sk}"
        if self.use_memory:
            entry = self._mem_json.get(key)
            if not entry or entry[0] < now:
                return None
            return entry[1]
        resp = self._snapshots_table.get_item(Key={"PK": pk, "SK": sk})
        item = resp.get("Item")
        if not item:
            return None
        rec = _from_ddb(item)
        if float(rec.get("expires_at", 0)) < now:
            return None
        raw = rec.get("payload_json")
        return json.loads(str(raw)) if raw else None

    # --- Station Fog Forecasts (3h TTL) ---

    def save_station_forecast(
        self, forecast: StationFogForecast, ttl_hours: int | None = None
    ) -> None:
        ttl_h = ttl_hours if ttl_hours is not None else self.settings.open_meteo_cache_ttl_hours
        expires_at = int(time.time() + ttl_h * 3600)
        hourly_json = json.dumps([pt.to_dict() for pt in forecast.hourly], separators=(",", ":"))
        payload = {
            "station_code": forecast.station_code,
            "fetched_at_iso": forecast.fetched_at_iso,
            "source": forecast.source,
            "peak_fog_score": forecast.peak_fog_score(),
            "min_visibility_m": forecast.min_visibility_m(),
            "hourly_json": hourly_json,
            "expires_at": expires_at,
        }

        if self.use_memory:
            self._mem_weather[forecast.station_code] = (float(expires_at), payload)
            return

        self._fog_table.put_item(
            Item=_to_ddb(
                {
                    "PK": f"STATION#{forecast.station_code}",
                    "SK": "FORECAST",
                    **payload,
                    "ttl": expires_at,
                }
            )
        )

    def get_station_forecast(
        self, station_code: str, allow_stale: bool = False
    ) -> StationFogForecast | None:
        code = station_code.upper()
        now = time.time()

        if self.use_memory:
            entry = self._mem_weather.get(code)
            if not entry:
                return None
            if not allow_stale and entry[0] < now:
                return None
            rec = entry[1]
        else:
            resp = self._fog_table.get_item(Key={"PK": f"STATION#{code}", "SK": "FORECAST"})
            item = resp.get("Item")
            if not item:
                return None
            rec = _from_ddb(item)
            if not allow_stale and float(rec.get("expires_at", 0)) < now:
                return None

        raw_hourly = json.loads(str(rec["hourly_json"]))
        points = tuple(
            HourlyFogPoint(
                station_code=str(p["station_code"]),
                timestamp_iso=str(p["timestamp_iso"]),
                visibility_m=float(p["visibility_m"]),
                temperature_c=float(p["temperature_c"]),
                dew_point_c=float(p["dew_point_c"]),
                relative_humidity_pct=float(p["relative_humidity_pct"]),
                wind_speed_kmh=float(p["wind_speed_kmh"]),
                fog_severity_score=float(p["fog_severity_score"]),
            )
            for p in raw_hourly
        )
        return StationFogForecast(
            station_code=code,
            fetched_at_iso=str(rec["fetched_at_iso"]),
            source="OPEN_METEO_CACHED",
            hourly=points,
        )

    # --- Watched Journeys (14-day TTL) ---

    def save_watched_journey(self, journey: dict[str, Any]) -> dict[str, Any]:
        journey_id = str(journey["journey_id"])
        ttl_epoch = int(time.time() + 14 * 86400)
        item = {**journey, "ttl": ttl_epoch}

        if self.use_memory:
            self._mem_journeys[journey_id] = item
            return item

        self._journeys_table.put_item(
            Item=_to_ddb({"PK": f"JOURNEY#{journey_id}", "SK": "META", **item})
        )
        return item

    def get_watched_journey(self, journey_id: str) -> dict[str, Any] | None:
        if self.use_memory:
            return self._mem_journeys.get(journey_id)
        resp = self._journeys_table.get_item(
            Key={"PK": f"JOURNEY#{journey_id}", "SK": "META"}
        )
        item = resp.get("Item")
        return _from_ddb(item) if item else None

    def list_watched_journeys(
        self,
        email: str | None = None,
        owner_id: str | None = None,
    ) -> list[dict[str, Any]]:
        if not email and not owner_id:
            return []

        if self.use_memory:
            items = list(self._mem_journeys.values())
        else:
            resp = self._journeys_table.scan(Limit=100)
            items = [_from_ddb(it) for it in resp.get("Items", [])]

        if owner_id:
            target_owner = owner_id.strip()
            items = [it for it in items if str(it.get("owner_id", "")).strip() == target_owner]
        elif email:
            target = email.strip().lower()
            items = [it for it in items if str(it.get("email", "")).strip().lower() == target]
        items.sort(key=lambda x: str(x.get("created_at_iso", "")), reverse=True)
        return items

    def delete_watched_journey(self, journey_id: str) -> bool:
        if self.use_memory:
            return self._mem_journeys.pop(journey_id, None) is not None
        self._journeys_table.delete_item(
            Key={"PK": f"JOURNEY#{journey_id}", "SK": "META"}
        )
        return True
