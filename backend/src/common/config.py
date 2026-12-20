"""Centralized runtime configuration with safe zero-waste defaults."""

from __future__ import annotations

import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    """Application settings loaded from environment variables."""

    env_name: str = "dev"
    aws_region: str = "ap-south-1"
    data_mode: str = "LIVE"  # LIVE (real data only) | SIMULATED (offline unit tests only)
    railradar_api_key: str = ""
    railradar_base_url: str = "https://api.railradar.in"
    railradar_monthly_soft_cap: int = 425
    railradar_monthly_hard_cap: int = 500
    railradar_max_req_per_min: int = 20
    railradar_cache_ttl_hours: int = 4
    open_meteo_cache_ttl_hours: int = 3
    train_snapshots_table: str = "kohra-train-snapshots"
    corridor_fog_table: str = "kohra-corridor-fog"
    watched_journeys_table: str = "kohra-watched-journeys"
    alerts_topic_arn: str = ""
    bedrock_model_id: str = "apac.amazon.nova-micro-v1:0"
    advisor_enabled: bool = True

    @classmethod
    def from_env(cls) -> Settings:
        """Load settings from OS environment variables with safe defaults."""
        data_mode = os.getenv("DATA_MODE", "LIVE").upper()
        if data_mode not in {"SIMULATED", "LIVE"}:
            raise ValueError(f"Unsupported DATA_MODE '{data_mode}'. Expected SIMULATED or LIVE.")

        soft_cap = int(os.getenv("RAILRADAR_MONTHLY_SOFT_CAP", "425"))
        hard_cap = int(os.getenv("RAILRADAR_MONTHLY_HARD_CAP", "500"))
        max_rpm = int(os.getenv("RAILRADAR_MAX_REQ_PER_MIN", "20"))
        if soft_cap > hard_cap:
            raise ValueError("RAILRADAR_MONTHLY_SOFT_CAP cannot exceed RAILRADAR_MONTHLY_HARD_CAP.")
        if max_rpm <= 0 or max_rpm > 30:
            raise ValueError("RAILRADAR_MAX_REQ_PER_MIN must be between 1 and 30.")

        return cls(
            env_name=os.getenv("ENV_NAME", "dev"),
            aws_region=os.getenv("AWS_REGION", "ap-south-1"),
            data_mode=data_mode,
            railradar_api_key=os.getenv("RAILRADAR_API_KEY", ""),
            railradar_base_url=os.getenv("RAILRADAR_BASE_URL", "https://api.railradar.in").rstrip(
                "/"
            ),
            railradar_monthly_soft_cap=soft_cap,
            railradar_monthly_hard_cap=hard_cap,
            railradar_max_req_per_min=max_rpm,
            railradar_cache_ttl_hours=int(os.getenv("RAILRADAR_CACHE_TTL_HOURS", "4")),
            open_meteo_cache_ttl_hours=int(os.getenv("OPEN_METEO_CACHE_TTL_HOURS", "3")),
            train_snapshots_table=os.getenv("TRAIN_SNAPSHOTS_TABLE", "kohra-train-snapshots"),
            corridor_fog_table=os.getenv("CORRIDOR_FOG_TABLE", "kohra-corridor-fog"),
            watched_journeys_table=os.getenv("WATCHED_JOURNEYS_TABLE", "kohra-watched-journeys"),
            alerts_topic_arn=os.getenv("ALERTS_TOPIC_ARN", ""),
            bedrock_model_id=os.getenv("BEDROCK_MODEL_ID", "apac.amazon.nova-micro-v1:0"),
            advisor_enabled=os.getenv("ADVISOR_ENABLED", "true").lower() == "true",
        )
