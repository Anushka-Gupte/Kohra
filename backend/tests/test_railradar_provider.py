"""Unit tests for RailRadar Station-Board Fan-Out, quota/rate guards, and fog simulator."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

SRC_DIR = str(Path(__file__).resolve().parents[1] / "src")
if SRC_DIR not in sys.path:
    sys.path.insert(0, SRC_DIR)

from common.config import Settings  # noqa: E402
from common.dataset import load_dataset  # noqa: E402
from ingestor.railradar_provider import (  # noqa: E402
    MonthlyQuotaGuard,
    QuotaExceededError,
    RailRadarProvider,
)


class TestRailRadarProvider(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.ds = load_dataset()

    def test_monthly_quota_and_rate_limit_enforcement(self) -> None:
        fake_now = {"t": 1_766_000_000.0}
        guard = MonthlyQuotaGuard(
            soft_cap=2, hard_cap=3, max_req_per_min=2, clock_fn=lambda: fake_now["t"]
        )

        guard.acquire()
        guard.acquire()

        # 3rd call inside same minute blocked by rate limit (2 req/min)
        with self.assertRaises(QuotaExceededError):
            guard.acquire(allow_demo_reserve=True)

        # Advance 61s -> rate window clears, but soft cap (2) blocks normal call
        fake_now["t"] += 61.0
        with self.assertRaises(QuotaExceededError):
            guard.acquire(allow_demo_reserve=False)

        # Demo reserve unlocks call #3 up to hard_cap=3
        status = guard.acquire(allow_demo_reserve=True)
        self.assertEqual(status.used_this_month, 3)
        self.assertEqual(status.remaining_before_hard_cap, 0)

        # Call #4 blocked even with demo reserve
        fake_now["t"] += 61.0
        with self.assertRaises(QuotaExceededError):
            guard.acquire(allow_demo_reserve=True)

    def test_simulated_mode_uses_zero_api_calls_and_separates_fresh_rakes(self) -> None:
        calls = {"count": 0}

        def fail_if_called(path: str) -> dict:
            calls["count"] += 1
            raise AssertionError("HTTP should never be called in SIMULATED mode")

        settings = Settings(data_mode="SIMULATED")
        provider = RailRadarProvider(
            settings=settings, dataset=self.ds, http_get_fn=fail_if_called
        )

        overnight = provider.get_train_status("12559", force_scenario="SEVERE_FOG_WAVE")
        vande_bharat = provider.get_train_status("22436", force_scenario="SEVERE_FOG_WAVE")

        self.assertEqual(calls["count"], 0)
        self.assertEqual(overnight.source, "SIMULATED_FOG")
        self.assertGreater(overnight.delay_min, vande_bharat.delay_min + 120)

    def test_station_board_fanout_caches_many_trains_with_one_api_call(self) -> None:
        calls = {"count": 0}
        board_payload = {
            "data": {
                "trains": [
                    {"trainNumber": "12301", "delayMinutes": 315},
                    {"trainNumber": "12560", "delayMinutes": 240},
                    {"trainNumber": "22436", "delayMinutes": 35},
                ]
            }
        }

        def fake_get(path: str) -> dict:
            calls["count"] += 1
            self.assertEqual(path, "/v1/stations/CNB/live")
            return board_payload

        settings = Settings(data_mode="LIVE", railradar_api_key="rg_test_key")
        provider = RailRadarProvider(
            settings=settings, dataset=self.ds, http_get_fn=fake_get
        )

        fanout = provider.fetch_station_board_fanout("CNB")
        self.assertEqual(len(fanout), 3)
        self.assertEqual(calls["count"], 1)
        self.assertEqual(provider.quota_guard.status().used_this_month, 1)

        # Follow-up per-train lookups MUST hit cache -> 0 additional API calls!
        snap_12301 = provider.get_train_status("12301")
        snap_12560 = provider.get_train_status("12560")
        self.assertEqual(calls["count"], 1)
        self.assertEqual(snap_12301.source, "CACHED_LIVE")
        self.assertEqual(snap_12301.delay_min, 315)
        self.assertEqual(snap_12560.delay_min, 240)

    def test_quota_exhaustion_falls_back_cleanly(self) -> None:
        settings = Settings(
            data_mode="LIVE",
            railradar_api_key="rg_test_key",
            railradar_monthly_soft_cap=0,
            railradar_monthly_hard_cap=10,
        )
        provider = RailRadarProvider(
            settings=settings,
            dataset=self.ds,
            http_get_fn=lambda _: (_ for _ in ()).throw(AssertionError("Should not hit HTTP")),
        )
        snap = provider.get_train_status("12302")
        self.assertEqual(snap.source, "SIMULATED_FOG")
        self.assertGreater(snap.delay_min, 0)


if __name__ == "__main__":
    unittest.main()
