"""Starter Lambda handler for Phase 0 health check verification."""

from __future__ import annotations

import json
from typing import Any

from common.config import Settings


def lambda_handler(event: dict[str, Any], context: Any) -> dict[str, Any]:
    """Return service status and safe non-secret configuration metadata."""
    settings = Settings.from_env()
    payload = {
        "service": "kohra-fog-mode",
        "status": "ok",
        "env": settings.env_name,
        "region": settings.aws_region,
        "data_mode": settings.data_mode,
        "railradar_monthly_soft_cap": settings.railradar_monthly_soft_cap,
    }
    return {
        "statusCode": 200,
        "headers": {"Content-Type": "application/json"},
        "body": json.dumps(payload),
    }
