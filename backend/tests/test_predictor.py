"""Unit tests for Phase 2 feature extraction, pure-Python JSON GBDT, and hybrid predictor."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

SRC_DIR = str(Path(__file__).resolve().parents[1] / "src")
if SRC_DIR not in sys.path:
    sys.path.insert(0, SRC_DIR)

from common.config import Settings  # noqa: E402
from common.dataset import load_dataset  # noqa: E402
from ingestor.railradar_provider import RailRadarProvider  # noqa: E402
from predictor.engine import DelayPredictorEngine  # noqa: E402
from predictor.model_inference import load_default_delay_model  # noqa: E402


class TestDelayPredictor(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.ds = load_dataset()
        cls.model = load_default_delay_model()
        cls.provider = RailRadarProvider(settings=Settings(data_mode="SIMULATED"), dataset=cls.ds)
        cls.engine = DelayPredictorEngine(
            dataset=cls.ds, model=cls.model, rail_provider=cls.provider
        )

    def test_exported_json_model_metadata_and_parity(self) -> None:
        meta = self.model.metadata
        self.assertLessEqual(meta["pure_python_parity_max_err_min"], 0.05)
        self.assertGreater(meta["test_p50_r2"], 0.70)
        coverage = meta["test_empirical_coverage"]["between_p25_p85_pct"]
        self.assertGreaterEqual(coverage, 48.0)
        self.assertLessEqual(coverage, 72.0)

    def test_severe_fog_with_late_incoming_rake_triggers_spillover_and_high_delay(self) -> None:
        # 12302 turnaround=405m, maintenance=180m -> absorbable=225m; 360m incoming => 135m spillover
        result = self.engine.predict_train_delay(
            train_number="12302",
            boarding_station="NDLS",
            alighting_station="PRYJ",
            travel_date_iso="2026-12-20",
            scenario_override="SEVERE_FOG_WAVE",
            incoming_delay_override_min=360,
        )
        self.assertEqual(result.origin_spillover_min, 135)
        self.assertLessEqual(result.total_p25_min, result.total_p50_min)
        self.assertLessEqual(result.total_p50_min, result.total_p85_min)
        self.assertGreater(result.total_p50_min, 200)
        self.assertEqual(len(result.factors), 3)
        self.assertEqual(result.factors[0].contribution_min, 135)
        self.assertEqual(result.factors[0].severity, "HIGH")
        self.assertGreaterEqual(len(result.stop_fog_trace), 3)

    def test_daytime_fresh_rake_vande_bharat_beats_overnight_fog_train(self) -> None:
        overnight = self.engine.predict_train_delay(
            train_number="12560",
            boarding_station="NDLS",
            alighting_station="BSB",
            travel_date_iso="2026-12-20",
            scenario_override="SEVERE_FOG_WAVE",
        )
        vande_bharat = self.engine.predict_train_delay(
            train_number="22436",
            boarding_station="NDLS",
            alighting_station="BSB",
            travel_date_iso="2026-12-20",
            scenario_override="SEVERE_FOG_WAVE",
        )
        self.assertGreater(overnight.total_p50_min, vande_bharat.total_p50_min + 75)
        self.assertTrue(vande_bharat.is_fresh_origin_rake)

    def test_normal_weather_predicts_low_delay(self) -> None:
        normal = self.engine.predict_train_delay(
            train_number="12418",
            boarding_station="NDLS",
            alighting_station="PRYJ",
            travel_date_iso="2026-12-20",
            scenario_override="NORMAL",
            incoming_delay_override_min=15,
        )
        self.assertEqual(normal.origin_spillover_min, 0)
        self.assertLess(normal.total_p50_min, 60)


if __name__ == "__main__":
    unittest.main()
