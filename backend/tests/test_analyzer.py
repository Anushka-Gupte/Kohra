"""Unit tests for Phase 2 connection miss risk and alternative route recommender."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

SRC_DIR = str(Path(__file__).resolve().parents[1] / "src")
if SRC_DIR not in sys.path:
    sys.path.insert(0, SRC_DIR)

from analyzer.alternatives import analyze_journey  # noqa: E402
from analyzer.connection_risk import ConnectionSpec, compute_miss_probability_pct  # noqa: E402
from common.config import Settings  # noqa: E402
from common.dataset import load_dataset  # noqa: E402
from ingestor.railradar_provider import RailRadarProvider  # noqa: E402
from predictor.engine import DelayPredictorEngine  # noqa: E402
from predictor.model_inference import load_default_delay_model  # noqa: E402


class TestConnectionRiskAndAlternatives(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.ds = load_dataset()
        cls.model = load_default_delay_model()
        cls.provider = RailRadarProvider(settings=Settings(data_mode="SIMULATED"), dataset=cls.ds)
        cls.engine = DelayPredictorEngine(
            dataset=cls.ds, model=cls.model, rail_provider=cls.provider
        )

    def test_miss_probability_monotonic_across_slack(self) -> None:
        p_tight = compute_miss_probability_pct(30, p25_min=120, p50_min=180, p85_min=260)
        p_mid = compute_miss_probability_pct(180, p25_min=120, p50_min=180, p85_min=260)
        p_safe = compute_miss_probability_pct(340, p25_min=120, p50_min=180, p85_min=260)
        self.assertGreaterEqual(p_tight, 85)
        self.assertEqual(p_mid, 50)
        self.assertLessEqual(p_safe, 12)

    def test_severe_december_fog_train_to_train_triggers_critical_and_backups(self) -> None:
        # Leg 1: 12418 Prayagraj Exp (NDLS 22:10 -> PRYJ 07:00 next day)
        # Leg 2: 15003 Chauri Chaura Exp (PRYJ 09:15 -> BSB) -> 135m buffer wiped out in fog!
        conn = ConnectionSpec(
            mode="TRAIN",
            departure_iso="2026-12-21T09:15",
            label="15003 Chauri Chaura Express",
            train_number="15003",
            destination_station="BSB",
        )
        report = analyze_journey(
            engine=self.engine,
            train_number="12418",
            boarding_station="NDLS",
            alighting_station="PRYJ",
            travel_date_iso="2026-12-20",
            connection=conn,
            scenario_override="SEVERE_FOG_WAVE",
        )
        self.assertEqual(report.connection_risk.risk_level, "CRITICAL")
        self.assertTrue(report.connection_risk.should_alert_before_leaving)
        self.assertGreaterEqual(report.connection_risk.miss_probability_pct, 65)
        self.assertGreaterEqual(len(report.alternatives), 1)
        # Should suggest later onward train 15160 or safer Leg 1 swap
        categories = {alt.category for alt in report.alternatives}
        self.assertTrue(
            "LATER_LEG2_CONNECTION" in categories or "FRESH_RAKE_LEG1" in categories,
            f"Expected rail alternative in {categories}",
        )

    def test_normal_weather_connection_is_safe(self) -> None:
        conn = ConnectionSpec(
            mode="TRAIN",
            departure_iso="2026-12-21T09:15",
            label="15003 Chauri Chaura Express",
            train_number="15003",
            destination_station="BSB",
        )
        report = analyze_journey(
            engine=self.engine,
            train_number="12418",
            boarding_station="NDLS",
            alighting_station="PRYJ",
            travel_date_iso="2026-12-20",
            connection=conn,
            scenario_override="NORMAL",
            incoming_delay_override_min=10,
        )
        self.assertEqual(report.connection_risk.risk_level, "SAFE")
        self.assertFalse(report.connection_risk.should_alert_before_leaving)

    def test_flight_connection_applies_120_min_transfer_buffer(self) -> None:
        # 12417 arrives NDLS 07:00; flight departs 11:00 (240m buffer - 120m airport = 120m slack)
        conn = ConnectionSpec(
            mode="FLIGHT",
            departure_iso="2026-12-21T11:00",
            label="IndiGo 6E-2041 (DEL -> BLR)",
        )
        report = analyze_journey(
            engine=self.engine,
            train_number="12417",
            boarding_station="PRYJ",
            alighting_station="NDLS",
            travel_date_iso="2026-12-20",
            connection=conn,
            scenario_override="SEVERE_FOG_WAVE",
        )
        self.assertEqual(report.connection_risk.min_transfer_required_min, 120)
        self.assertEqual(report.connection_risk.risk_level, "CRITICAL")
        payload = report.to_dict()
        self.assertIn("prediction", payload)
        self.assertIn("connection_risk", payload)
        self.assertIn("alternatives", payload)


if __name__ == "__main__":
    unittest.main()
