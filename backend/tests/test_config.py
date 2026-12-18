"""Sanity tests for Phase 0 configuration and health-check Lambda handler."""

from __future__ import annotations

import json
import os
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

# Allow importing Lambda modules the same way SAM packages `src/`
SRC_DIR = str(Path(__file__).resolve().parents[1] / "src")
if SRC_DIR not in sys.path:
    sys.path.insert(0, SRC_DIR)

from common.config import Settings  # noqa: E402
from common.health import lambda_handler  # noqa: E402


class TestPhase0ConfigAndHealth(unittest.TestCase):
    def test_default_settings_are_safe(self) -> None:
        with patch.dict(os.environ, {}, clear=True):
            settings = Settings.from_env()
        self.assertEqual(settings.aws_region, "ap-south-1")
        self.assertEqual(settings.data_mode, "SIMULATED")
        self.assertEqual(settings.railradar_monthly_soft_cap, 85)
        self.assertEqual(settings.railradar_monthly_hard_cap, 100)

    def test_invalid_data_mode_raises(self) -> None:
        with patch.dict(os.environ, {"DATA_MODE": "INVALID"}, clear=True):
            with self.assertRaises(ValueError):
                Settings.from_env()

    def test_soft_cap_cannot_exceed_hard_cap(self) -> None:
        with patch.dict(
            os.environ,
            {"RAILRADAR_MONTHLY_SOFT_CAP": "120", "RAILRADAR_MONTHLY_HARD_CAP": "100"},
            clear=True,
        ):
            with self.assertRaises(ValueError):
                Settings.from_env()

    def test_health_handler_returns_200(self) -> None:
        with patch.dict(os.environ, {"ENV_NAME": "dev", "DATA_MODE": "SIMULATED"}, clear=True):
            response = lambda_handler({}, None)
        self.assertEqual(response["statusCode"], 200)
        body = json.loads(response["body"])
        self.assertEqual(body["status"], "ok")
        self.assertEqual(body["region"], "ap-south-1")
        self.assertEqual(body["data_mode"], "SIMULATED")


if __name__ == "__main__":
    unittest.main()
