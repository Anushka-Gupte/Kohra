"""Sanity tests for configuration and health-check Lambda handler."""

from __future__ import annotations

import json
import os
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

SRC_DIR = str(Path(__file__).resolve().parents[1] / "src")
if SRC_DIR not in sys.path:
    sys.path.insert(0, SRC_DIR)

from common.config import Settings  # noqa: E402
from common.health import lambda_handler  # noqa: E402


class TestConfigAndHealth(unittest.TestCase):
    def test_default_settings_are_safe(self) -> None:
        with patch.dict(os.environ, {}, clear=True):
            settings = Settings.from_env()
        self.assertEqual(settings.aws_region, "ap-south-1")
        self.assertEqual(settings.data_mode, "SIMULATED")
        self.assertEqual(settings.railradar_monthly_soft_cap, 425)
        self.assertEqual(settings.railradar_monthly_hard_cap, 500)
        self.assertEqual(settings.railradar_max_req_per_min, 20)

    def test_invalid_data_mode_raises(self) -> None:
        with patch.dict(os.environ, {"DATA_MODE": "INVALID"}, clear=True):
            with self.assertRaises(ValueError):
                Settings.from_env()

    def test_soft_cap_cannot_exceed_hard_cap(self) -> None:
        with patch.dict(
            os.environ,
            {"RAILRADAR_MONTHLY_SOFT_CAP": "520", "RAILRADAR_MONTHLY_HARD_CAP": "500"},
            clear=True,
        ):
            with self.assertRaises(ValueError):
                Settings.from_env()

    def test_rpm_cannot_exceed_provider_limit(self) -> None:
        with patch.dict(os.environ, {"RAILRADAR_MAX_REQ_PER_MIN": "35"}, clear=True):
            with self.assertRaises(ValueError):
                Settings.from_env()

    def test_health_handler_returns_200(self) -> None:
        with patch.dict(os.environ, {"ENV_NAME": "dev", "DATA_MODE": "SIMULATED"}, clear=True):
            response = lambda_handler({}, None)
        self.assertEqual(response["statusCode"], 200)
        body = json.loads(response["body"])
        self.assertEqual(body["status"], "ok")
        self.assertEqual(body["region"], "ap-south-1")
        self.assertEqual(body["railradar_monthly_soft_cap"], 425)


if __name__ == "__main__":
    unittest.main()
