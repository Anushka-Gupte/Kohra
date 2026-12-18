"""Unit tests for Open-Meteo radiation-fog scoring, 3h caching, and archive parsing."""

from __future__ import annotations

import sys
import unittest
import urllib.error
from pathlib import Path

SRC_DIR = str(Path(__file__).resolve().parents[1] / "src")
if SRC_DIR not in sys.path:
    sys.path.insert(0, SRC_DIR)

from common.dataset import load_dataset  # noqa: E402
from ingestor.open_meteo import (  # noqa: E402
    OpenMeteoClient,
    compute_fog_severity_score,
    generate_simulated_fog_forecast,
    parse_open_meteo_hourly,
)


class TestOpenMeteoClient(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.ds = load_dataset()
        cls.cnb = cls.ds.get_station("CNB")
        assert cls.cnb is not None

    def test_fog_severity_score_extremes(self) -> None:
        severe = compute_fog_severity_score(
            visibility_m=50.0, temp_c=6.0, dew_point_c=5.6, humidity_pct=98.0, wind_speed_kmh=2.0
        )
        clear = compute_fog_severity_score(
            visibility_m=9000.0,
            temp_c=19.0,
            dew_point_c=10.0,
            humidity_pct=52.0,
            wind_speed_kmh=14.0,
        )
        self.assertGreaterEqual(severe, 95.0)
        self.assertLessEqual(clear, 10.0)

    def test_forecast_caching_avoids_redundant_calls(self) -> None:
        calls = {"count": 0}
        sample_payload = {
            "hourly": {
                "time": ["2026-12-19T04:00", "2026-12-19T05:00"],
                "visibility": [90.0, 120.0],
                "temperature_2m": [6.5, 6.2],
                "dew_point_2m": [6.1, 5.9],
                "relative_humidity_2m": [97.0, 96.0],
                "wind_speed_10m": [3.2, 3.5],
            }
        }

        def fake_get(url: str) -> dict:
            calls["count"] += 1
            return sample_payload

        client = OpenMeteoClient(cache_ttl_hours=3, http_get_fn=fake_get)
        first = client.get_station_forecast(self.cnb)
        second = client.get_station_forecast(self.cnb)

        self.assertEqual(calls["count"], 1)
        self.assertEqual(first.source, "OPEN_METEO_LIVE")
        self.assertEqual(second.source, "OPEN_METEO_CACHED")
        self.assertGreater(first.peak_fog_score(), 80.0)

    def test_http_429_falls_back_gracefully(self) -> None:
        def failing_get(url: str) -> dict:
            raise urllib.error.HTTPError(url, 429, "Too Many Requests", {}, None)

        client = OpenMeteoClient(cache_ttl_hours=3, http_get_fn=failing_get)
        forecast = client.get_station_forecast(self.cnb, fallback_scenario="SEVERE_FOG_WAVE")
        self.assertEqual(forecast.source, "SIMULATED_FOG")
        self.assertEqual(len(forecast.hourly), 48)
        self.assertLess(forecast.min_visibility_m(), 150.0)

    def test_archive_payload_without_visibility_estimates_fog(self) -> None:
        archive_payload = {
            "hourly": {
                "time": ["2025-12-28T05:00", "2025-12-28T14:00"],
                "temperature_2m": [6.0, 18.0],
                "dew_point_2m": [5.5, 9.0],
                "relative_humidity_2m": [97.0, 50.0],
                "wind_speed_10m": [3.0, 13.0],
            }
        }
        parsed = parse_open_meteo_hourly("CNB", archive_payload, source="OPEN_METEO_ARCHIVE")
        self.assertEqual(len(parsed.hourly), 2)
        self.assertLess(parsed.hourly[0].visibility_m, 150.0)
        self.assertGreater(parsed.hourly[0].fog_severity_score, 85.0)
        self.assertGreater(parsed.hourly[1].visibility_m, 4000.0)

    def test_simulated_fog_wave_has_stronger_fog_than_normal(self) -> None:
        normal = generate_simulated_fog_forecast(self.cnb, scenario="NORMAL")
        severe = generate_simulated_fog_forecast(self.cnb, scenario="SEVERE_FOG_WAVE")
        self.assertGreater(severe.peak_fog_score(), normal.peak_fog_score() + 40.0)


if __name__ == "__main__":
    unittest.main()
