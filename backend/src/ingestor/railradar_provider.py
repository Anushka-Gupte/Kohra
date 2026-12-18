"""RailRadar live status adapter with Station-Board Fan-Out, quota/rate guards, and fog replay.

API Limits:
  - Monthly limit: 500 requests/month (default soft cap: 425, reserving 75 for final demo)
  - Rate limit: 30 requests/minute (default client ceiling: 20 req/min)
"""

from __future__ import annotations

import hashlib
import json
import time
import urllib.error
import urllib.request
from collections import deque
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any

from common.config import Settings
from common.dataset import CorridorDataset, get_default_dataset
from common.models import LiveTrainSnapshot

IST = timezone(timedelta(hours=5, minutes=30))


class QuotaExceededError(RuntimeError):
    """Raised internally when a live RailRadar call would exceed monthly or per-minute limits."""


@dataclass(frozen=True)
class QuotaStatus:
    """Snapshot of RailRadar API quota consumption."""

    month_key: str
    used_this_month: int
    soft_cap: int
    hard_cap: int
    remaining_before_soft_cap: int
    remaining_before_hard_cap: int
    requests_last_minute: int
    max_req_per_min: int


class MonthlyQuotaGuard:
    """Enforces monthly soft/hard caps and a sliding 60-second rate-limit window.

    Uses an in-memory store locally; Phase 3 plugs in an atomic DynamoDB counter backend.
    """

    def __init__(
        self,
        soft_cap: int = 425,
        hard_cap: int = 500,
        max_req_per_min: int = 20,
        clock_fn: Any | None = None,
    ) -> None:
        if soft_cap > hard_cap:
            raise ValueError("soft_cap cannot exceed hard_cap")
        if max_req_per_min <= 0 or max_req_per_min > 30:
            raise ValueError("max_req_per_min must be between 1 and 30")
        self.soft_cap = soft_cap
        self.hard_cap = hard_cap
        self.max_req_per_min = max_req_per_min
        self._clock = clock_fn or time.time
        self._monthly_counts: dict[str, int] = {}
        self._recent_timestamps: deque[float] = deque()

    def _current_month_key(self) -> str:
        return datetime.fromtimestamp(self._clock(), tz=IST).strftime("%Y-%m")

    def _prune_minute_window(self, now: float) -> None:
        cutoff = now - 60.0
        while self._recent_timestamps and self._recent_timestamps[0] <= cutoff:
            self._recent_timestamps.popleft()

    def status(self) -> QuotaStatus:
        now = self._clock()
        self._prune_minute_window(now)
        month = self._current_month_key()
        used = self._monthly_counts.get(month, 0)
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
        """Reserve 1 RailRadar API call slot or raise QuotaExceededError."""
        now = self._clock()
        self._prune_minute_window(now)
        if len(self._recent_timestamps) >= self.max_req_per_min:
            raise QuotaExceededError(
                f"RailRadar rate limit guard triggered ({self.max_req_per_min} req/min)."
            )

        month = self._current_month_key()
        used = self._monthly_counts.get(month, 0)
        limit = self.hard_cap if allow_demo_reserve else self.soft_cap
        if used >= limit:
            raise QuotaExceededError(
                f"RailRadar monthly quota cap reached ({used}/{limit} for {month})."
            )

        self._monthly_counts[month] = used + 1
        self._recent_timestamps.append(now)
        return self.status()


def _extract_int_delay(entry: dict[str, Any]) -> int:
    """Normalize delay minutes from common RailRadar response field shapes."""
    for key in (
        "delayMinutes",
        "delay_minutes",
        "delay_min",
        "delayMin",
        "delay",
        "arrivalDelay",
        "departureDelay",
    ):
        val = entry.get(key)
        if isinstance(val, (int, float)):
            return max(0, int(round(val)))
        if isinstance(val, str):
            cleaned = val.strip().lower().replace("min", "").replace("m", "").strip()
            if cleaned.lstrip("+-").isdigit():
                return max(0, int(cleaned))
    return 0


def parse_live_train_response(
    train_number: str,
    payload: dict[str, Any],
    dataset: CorridorDataset,
    source: str = "RAILRADAR_LIVE",
) -> LiveTrainSnapshot:
    """Defensively parse `GET /v1/trains/{number}/live` into LiveTrainSnapshot."""
    data = payload.get("data", payload) if isinstance(payload, dict) else {}
    if not isinstance(data, dict):
        data = {}

    delay_min = _extract_int_delay(data)
    current_station = str(
        data.get("currentStationCode")
        or data.get("current_station_code")
        or data.get("currentStation")
        or data.get("lastStation")
        or data.get("stationCode")
        or ""
    ).upper()

    train = dataset.get_train(train_number)
    corridor_id = train.corridor_id if train else "UNKNOWN"
    if not current_station and train:
        current_station = train.origin

    note = str(data.get("statusMessage") or data.get("status") or "Live telemetry")
    return LiveTrainSnapshot(
        train_number=train_number.strip(),
        delay_min=delay_min,
        current_station=current_station,
        corridor_id=corridor_id,
        captured_at_iso=datetime.now(IST).isoformat(timespec="seconds"),
        source=source,
        status_note=note,
    )


def parse_station_board_response(
    station_code: str,
    payload: dict[str, Any],
    dataset: CorridorDataset,
) -> list[LiveTrainSnapshot]:
    """Fan out `GET /v1/stations/{code}/live` into many per-train LiveTrainSnapshots."""
    data = payload.get("data", payload) if isinstance(payload, dict) else {}
    entries: list[dict[str, Any]] = []

    if isinstance(data, list):
        entries = [e for e in data if isinstance(e, dict)]
    elif isinstance(data, dict):
        for list_key in ("trains", "board", "items", "arrivals", "departures"):
            raw_list = data.get(list_key)
            if isinstance(raw_list, list):
                entries.extend(e for e in raw_list if isinstance(e, dict))

    captured_at = datetime.now(IST).isoformat(timespec="seconds")
    snapshots_by_train: dict[str, LiveTrainSnapshot] = {}

    for entry in entries:
        t_num = str(
            entry.get("trainNumber")
            or entry.get("train_number")
            or entry.get("number")
            or ""
        ).strip()
        if not t_num:
            continue

        train = dataset.get_train(t_num)
        corridor_id = train.corridor_id if train else "OTHER"
        delay_min = _extract_int_delay(entry)
        snapshots_by_train[t_num] = LiveTrainSnapshot(
            train_number=t_num,
            delay_min=delay_min,
            current_station=station_code.upper(),
            corridor_id=corridor_id,
            captured_at_iso=captured_at,
            source="RAILRADAR_STATION_BOARD",
            status_note=f"Captured from {station_code.upper()} live station board",
        )

    return list(snapshots_by_train.values())


def simulate_train_status(
    train_number: str,
    dataset: CorridorDataset,
    scenario: str = "SEVERE_FOG_WAVE",
) -> LiveTrainSnapshot:
    """Deterministic December fog delay simulator (0 live API calls)."""
    scenario_key = scenario.upper()
    if scenario_key not in {"NORMAL", "MODERATE_FOG", "SEVERE_FOG_WAVE"}:
        raise ValueError(f"Unsupported simulation scenario: {scenario}")

    train = dataset.get_train(train_number)
    if train is None:
        return LiveTrainSnapshot(
            train_number=train_number.strip(),
            delay_min=0 if scenario_key == "NORMAL" else 120,
            current_station="NDLS",
            corridor_id="UNKNOWN",
            captured_at_iso=datetime.now(IST).isoformat(timespec="seconds"),
            source="SIMULATED_FOG",
            status_note=f"Simulated ({scenario_key})",
        )

    corridor = dataset.get_corridor(train.corridor_id)
    rake_link = dataset.get_rake_link(train.number)

    # Priority multiplier: Vande Bharat & Shatabdi get track priority over Mail/Express
    tier_mult = {
        "VANDE_BHARAT": 0.42,
        "SHATABDI": 0.50,
        "RAJDHANI": 0.80,
        "SUPERFAST": 1.00,
        "EXPRESS": 1.15,
    }.get(train.priority_tier, 1.0)

    # Overnight trains running through 00:00-07:00 IST absorb full dense radiation fog;
    # daytime trains (e.g. morning Vande Bharat / Shatabdi) largely avoid peak fog hours.
    is_overnight = any(stop.day > 1 for stop in train.stops)
    time_of_day_mult = 1.0 if is_overnight else 0.50
    fresh_mult = 0.80 if (rake_link and rake_link.is_fresh_origin_rake) else 1.0

    # Deterministic small per-train jitter (-15 to +25 min) so trains aren't identical
    digest = hashlib.sha256(f"{train.number}:{scenario_key}".encode()).digest()
    jitter = (digest[0] % 41) - 15

    if scenario_key == "NORMAL":
        base = 20
        delay_min = max(0, int(round(base * tier_mult + jitter * 0.4)))
    elif scenario_key == "MODERATE_FOG":
        base = corridor.historical_dec_avg_delay_min if corridor else 150
        delay_min = max(
            10, int(round(base * tier_mult * time_of_day_mult * fresh_mult + jitter))
        )
    else:  # SEVERE_FOG_WAVE
        base = corridor.historical_severe_fog_delay_min if corridor else 360
        delay_min = max(
            20, int(round(base * tier_mult * time_of_day_mult * fresh_mult + jitter))
        )

    mid_idx = min(len(train.stops) - 1, max(0, len(train.stops) // 2))
    current_station = train.stops[mid_idx].station

    return LiveTrainSnapshot(
        train_number=train.number,
        delay_min=delay_min,
        current_station=current_station,
        corridor_id=train.corridor_id,
        captured_at_iso=datetime.now(IST).isoformat(timespec="seconds"),
        source="SIMULATED_FOG",
        status_note=f"Simulated North India {scenario_key.replace('_', ' ').title()}",
    )


class RailRadarProvider:
    """Cache-first, quota-guarded RailRadar client with Station-Board Fan-Out."""

    def __init__(
        self,
        settings: Settings | None = None,
        dataset: CorridorDataset | None = None,
        quota_guard: MonthlyQuotaGuard | None = None,
        http_get_fn: Any | None = None,
        timeout_sec: float = 10.0,
    ) -> None:
        self.settings = settings or Settings.from_env()
        self.dataset = dataset or get_default_dataset()
        self.quota_guard = quota_guard or MonthlyQuotaGuard(
            soft_cap=self.settings.railradar_monthly_soft_cap,
            hard_cap=self.settings.railradar_monthly_hard_cap,
            max_req_per_min=self.settings.railradar_max_req_per_min,
        )
        self.cache_ttl_sec = self.settings.railradar_cache_ttl_hours * 3600
        self.timeout_sec = timeout_sec
        self._http_get = http_get_fn or self._default_http_get
        self._train_cache: dict[str, tuple[float, LiveTrainSnapshot]] = {}

    def _default_http_get(self, path: str) -> dict[str, Any]:
        if not self.settings.railradar_api_key:
            raise ValueError("RAILRADAR_API_KEY is not configured.")
        url = f"{self.settings.railradar_base_url}{path}"
        req = urllib.request.Request(
            url,
            headers={
                "Authorization": f"Bearer {self.settings.railradar_api_key}",
                "Accept": "application/json",
                "User-Agent": "KohraFogMode/0.1",
            },
        )
        with urllib.request.urlopen(req, timeout=self.timeout_sec) as resp:
            return json.loads(resp.read().decode("utf-8"))

    def _get_cached_train(self, train_number: str) -> LiveTrainSnapshot | None:
        cached = self._train_cache.get(train_number.strip())
        if cached is None:
            return None
        cached_ts, snapshot = cached
        if (time.time() - cached_ts) < self.cache_ttl_sec:
            return LiveTrainSnapshot(
                train_number=snapshot.train_number,
                delay_min=snapshot.delay_min,
                current_station=snapshot.current_station,
                corridor_id=snapshot.corridor_id,
                captured_at_iso=snapshot.captured_at_iso,
                source="CACHED_LIVE",
                status_note=snapshot.status_note,
            )
        return None

    def fetch_station_board_fanout(
        self,
        station_code: str,
        allow_demo_reserve: bool = False,
        fallback_scenario: str = "SEVERE_FOG_WAVE",
    ) -> list[LiveTrainSnapshot]:
        """Fetch 1 chokepoint station board and cache 15-40+ train delays at once."""
        code = station_code.upper()
        if self.settings.data_mode != "LIVE":
            trains_at_hub = [
                t for t in self.dataset.trains.values() if t.get_stop(code) is not None
            ]
            return [
                simulate_train_status(t.number, self.dataset, scenario=fallback_scenario)
                for t in trains_at_hub
            ]

        try:
            self.quota_guard.acquire(allow_demo_reserve=allow_demo_reserve)
            payload = self._http_get(f"/v1/stations/{code}/live")
            snapshots = parse_station_board_response(code, payload, self.dataset)
            now = time.time()
            for snap in snapshots:
                self._train_cache[snap.train_number] = (now, snap)
            return snapshots
        except (
            QuotaExceededError,
            urllib.error.URLError,
            urllib.error.HTTPError,
            TimeoutError,
            ValueError,
        ):
            trains_at_hub = [
                t for t in self.dataset.trains.values() if t.get_stop(code) is not None
            ]
            return [
                self._get_cached_train(t.number)
                or simulate_train_status(t.number, self.dataset, scenario=fallback_scenario)
                for t in trains_at_hub
            ]

    def get_train_status(
        self,
        train_number: str,
        force_scenario: str | None = None,
        allow_demo_reserve: bool = False,
    ) -> LiveTrainSnapshot:
        """Cache-first live train status lookup with automatic quota protection & fallback."""
        num = train_number.strip()
        if force_scenario is not None or self.settings.data_mode != "LIVE":
            scenario = force_scenario or "SEVERE_FOG_WAVE"
            return simulate_train_status(num, self.dataset, scenario=scenario)

        cached = self._get_cached_train(num)
        if cached is not None:
            return cached

        try:
            self.quota_guard.acquire(allow_demo_reserve=allow_demo_reserve)
            payload = self._http_get(f"/v1/trains/{num}/live")
            snapshot = parse_live_train_response(num, payload, self.dataset)
            self._train_cache[num] = (time.time(), snapshot)
            return snapshot
        except (
            QuotaExceededError,
            urllib.error.URLError,
            urllib.error.HTTPError,
            TimeoutError,
            ValueError,
        ):
            # Return stale cache if present, otherwise realistic fog fallback
            stale = self._train_cache.get(num)
            if stale is not None:
                _, snap = stale
                return LiveTrainSnapshot(
                    train_number=snap.train_number,
                    delay_min=snap.delay_min,
                    current_station=snap.current_station,
                    corridor_id=snap.corridor_id,
                    captured_at_iso=snap.captured_at_iso,
                    source="CACHED_LIVE",
                    status_note=f"Stale cache fallback ({snap.status_note})",
                )
            return simulate_train_status(num, self.dataset, scenario="MODERATE_FOG")
