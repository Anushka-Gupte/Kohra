"""Unit tests for RailRadar real-schema parsing, Station-Board Fan-Out, and quota guards."""

from __future__ import annotations

import json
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
    parse_live_train_response,
    parse_station_board_response,
    parse_train_schedule_response,
    parse_trains_between_response,
)

FIXTURES_DIR = Path(__file__).resolve().parent / "fixtures"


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

        with self.assertRaises(QuotaExceededError):
            guard.acquire(allow_demo_reserve=True)

        fake_now["t"] += 61.0
        with self.assertRaises(QuotaExceededError):
            guard.acquire(allow_demo_reserve=False)

        status = guard.acquire(allow_demo_reserve=True)
        self.assertEqual(status.used_this_month, 3)
        self.assertEqual(status.remaining_before_hard_cap, 0)

        fake_now["t"] += 61.0
        with self.assertRaises(QuotaExceededError):
            guard.acquire(allow_demo_reserve=True)

    def test_real_railradar_station_board_and_train_fixtures_parse_accurately(self) -> None:
        cnb_path = FIXTURES_DIR / "railradar_cnb_board.json"
        if cnb_path.exists():
            raw_board = json.loads(cnb_path.read_text(encoding="utf-8"))
            snaps = parse_station_board_response("CNB", raw_board, self.ds)
            self.assertGreaterEqual(len(snaps), 40)
            by_num = {s.train_number: s for s in snaps}
            self.assertIn("11110", by_num)
            self.assertEqual(by_num["11110"].delay_min, 7)

        train_path = FIXTURES_DIR / "railradar_12301_live.json"
        if train_path.exists():
            raw_train = json.loads(train_path.read_text(encoding="utf-8"))
            snap = parse_live_train_response("12301", raw_train, self.ds)
            self.assertEqual(snap.train_number, "12301")
            self.assertEqual(snap.delay_min, 3)
            self.assertEqual(snap.current_station, "RBH")
            self.assertEqual(snap.corridor_id, "DEL-HWH")

        sched_path = FIXTURES_DIR / "railradar_12418_schedule.json"
        if sched_path.exists():
            raw_sched = json.loads(sched_path.read_text(encoding="utf-8"))
            schedule, stations_map, rake = parse_train_schedule_response(raw_sched)
            self.assertEqual(schedule.number, "12418")
            self.assertEqual(schedule.origin, "NDLS")
            self.assertEqual(schedule.destination, "PRYJ")
            self.assertGreaterEqual(len(schedule.stops), 6)
            self.assertEqual(rake.incoming_train_number, "12417")
            self.assertIn("CNB", stations_map)
            self.assertGreater(stations_map["CNB"].lat, 25.0)

        between_path = FIXTURES_DIR / "railradar_ndls_pryj_between.json"
        if between_path.exists():
            raw_between = json.loads(between_path.read_text(encoding="utf-8"))
            trains = parse_trains_between_response(raw_between)
            self.assertGreaterEqual(len(trains), 10)
            nums = {t.number for t in trains}
            self.assertIn("22436", nums)

    def test_station_board_fanout_caches_nested_real_payload_with_one_api_call(self) -> None:
        calls = {"count": 0}
        board_payload = {
            "success": True,
            "data": {
                "trains": [
                    {"train": {"number": "12301"}, "live": {"delayMinutes": 315, "type": "running"}},
                    {"train": {"number": "12560"}, "live": {"delayMinutes": 240, "type": "running"}},
                    {"train": {"number": "22436"}, "live": {"delayMinutes": 15, "type": "running"}},
                ]
            },
        }

        def fake_get(path: str) -> dict:
            calls["count"] += 1
            self.assertEqual(path, "/v1/stations/CNB/live")
            return board_payload

        settings = Settings(data_mode="LIVE", railradar_api_key="rg_test_key")
        provider = RailRadarProvider(
            settings=settings, dataset=self.ds, http_get_fn=fake_get
        )

        summary = provider.get_station_board_summary("CNB")
        self.assertEqual(summary.train_count, 3)
        self.assertAlmostEqual(summary.avg_delay_min, 190.0)
        self.assertEqual(calls["count"], 1)
        self.assertEqual(provider.quota_guard.status().used_this_month, 1)

        # Follow-up per-train lookups MUST hit 4h cache -> 0 additional API calls!
        snap_12301 = provider.get_train_status("12301")
        snap_12560 = provider.get_train_status("12560")
        self.assertEqual(calls["count"], 1)
        self.assertEqual(snap_12301.source, "CACHED_LIVE")
        self.assertEqual(snap_12301.delay_min, 315)
        self.assertEqual(snap_12560.delay_min, 240)

    def test_live_mode_never_fabricates_fake_data_when_quota_exhausted(self) -> None:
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
        with self.assertRaises(RuntimeError):
            provider.get_train_status("12302")


if __name__ == "__main__":
    unittest.main()
