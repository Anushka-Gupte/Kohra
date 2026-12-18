"""Open-Meteo live forecast, historical archive, and fog-severity scoring client.

Free tier limits (non-commercial): 10,000 req/day, 5,000/hr, 600/min per IP.
With 20 corridor stations cached for 3 hours, Kohra uses ~160 req/day (1.6% of limit).
"""

from __future__ import annotations

import json
import math
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from typing import Any

from common.models import HourlyFogPoint, Station, StationFogForecast

IST = timezone(timedelta(hours=5, minutes=30))
OPEN_METEO_FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
OPEN_METEO_ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive"


def estimate_visibility_from_met(
    temp_c: float,
    dew_point_c: float,
    humidity_pct: float,
    wind_speed_kmh: float,
) -> float:
    """Estimate visibility (m) when historical reanalysis omits direct visibility."""
    spread = max(0.0, temp_c - dew_point_c)
    if humidity_pct >= 96.0 and spread <= 0.8 and wind_speed_kmh <= 6.0:
        return 75.0
    if humidity_pct >= 92.0 and spread <= 1.5 and wind_speed_kmh <= 9.0:
        return 180.0
    if humidity_pct >= 86.0 and spread <= 2.5 and wind_speed_kmh <= 12.0:
        return 450.0
    if humidity_pct >= 78.0 and spread <= 4.0:
        return 1200.0
    return 6000.0


def compute_fog_severity_score(
    visibility_m: float,
    temp_c: float,
    dew_point_c: float,
    humidity_pct: float,
    wind_speed_kmh: float,
) -> float:
    """Compute a physically grounded radiation-fog severity score in [0.0, 100.0].

    Weights:
      - Visibility (0..65): <200m triggers Indian Railways fog speed restrictions (~60 km/h)
      - Dew-point spread T - Td (0..15): <1.5 C strongly indicates condensation/fog
      - Relative humidity (0..10): >90% sustains dense fog droplets
      - Calm wind trap (0..10): <5 km/h prevents fog dispersion
    """
    vis = max(0.0, float(visibility_m))
    if vis <= 50.0:
        vis_score = 65.0
    elif vis <= 200.0:
        vis_score = 65.0 - ((vis - 50.0) / 150.0) * 20.0  # 65 -> 45
    elif vis <= 500.0:
        vis_score = 45.0 - ((vis - 200.0) / 300.0) * 20.0  # 45 -> 25
    elif vis <= 1000.0:
        vis_score = 25.0 - ((vis - 500.0) / 500.0) * 15.0  # 25 -> 10
    elif vis <= 3000.0:
        vis_score = 10.0 - ((vis - 1000.0) / 2000.0) * 10.0  # 10 -> 0
    else:
        vis_score = 0.0

    spread = max(0.0, float(temp_c) - float(dew_point_c))
    if spread <= 1.0:
        spread_score = 15.0
    elif spread <= 3.5:
        spread_score = 15.0 * (1.0 - (spread - 1.0) / 2.5)
    else:
        spread_score = 0.0

    rh = float(humidity_pct)
    if rh >= 95.0:
        rh_score = 10.0
    elif rh >= 80.0:
        rh_score = 10.0 * ((rh - 80.0) / 15.0)
    else:
        rh_score = 0.0

    wind = max(0.0, float(wind_speed_kmh))
    if wind <= 5.0:
        wind_score = 10.0
    elif wind <= 15.0:
        wind_score = 10.0 * (1.0 - (wind - 5.0) / 10.0)
    else:
        wind_score = 0.0

    # Calm winds/humidity alone on a clear dry afternoon should not read as dense fog
    if vis > 2500.0:
        return round(min(20.0, vis_score + 0.35 * (spread_score + rh_score + wind_score)), 1)

    return round(min(100.0, vis_score + spread_score + rh_score + wind_score), 1)


def generate_simulated_fog_forecast(
    station: Station,
    scenario: str = "SEVERE_FOG_WAVE",
    start_dt: datetime | None = None,
    hours: int = 48,
) -> StationFogForecast:
    """Generate a realistic 48h North India winter fog curve for offline dev & demo replay.

    Scenarios:
      - NORMAL: Clear/light mist (min visibility ~900-1500m)
      - MODERATE_FOG: Typical Dec morning fog (min visibility ~180-350m between 02:00-08:00)
      - SEVERE_FOG_WAVE: Dense Dec cold wave (min visibility ~45-100m between 00:00-09:00)
    """
    scenario_key = scenario.upper()
    if scenario_key not in {"NORMAL", "MODERATE_FOG", "SEVERE_FOG_WAVE"}:
        raise ValueError(f"Unsupported fog scenario: {scenario}")

    base_dt = (start_dt or datetime.now(IST)).replace(minute=0, second=0, microsecond=0)
    proneness = station.fog_proneness
    points: list[HourlyFogPoint] = []

    for offset in range(hours):
        ts = base_dt + timedelta(hours=offset)
        hour = ts.hour
        # Diurnal radiation fog curve peaks around 04:00-06:00 IST, clears around 13:00-16:00 IST
        diurnal = 0.5 * (1.0 + math.cos((hour - 5) * math.pi / 12.0))  # 1.0 at 05:00, 0.0 at 17:00

        if scenario_key == "SEVERE_FOG_WAVE":
            min_vis = 45.0 + (1.0 - proneness) * 260.0
            max_vis = 1800.0
            visibility_m = round(min_vis + (1.0 - diurnal) ** 1.7 * (max_vis - min_vis), 0)
            temp_c = round(5.5 + (1.0 - diurnal) * 9.0, 1)
            spread = round(0.4 + (1.0 - diurnal) * 3.0, 1)
            rh = round(min(99.0, 74.0 + diurnal * 25.0 * proneness), 1)
            wind = round(2.5 + (1.0 - diurnal) * 6.0, 1)
        elif scenario_key == "MODERATE_FOG":
            min_vis = 180.0 + (1.0 - proneness) * 450.0
            max_vis = 3800.0
            visibility_m = round(min_vis + (1.0 - diurnal) ** 1.4 * (max_vis - min_vis), 0)
            temp_c = round(7.5 + (1.0 - diurnal) * 11.0, 1)
            spread = round(1.1 + (1.0 - diurnal) * 4.5, 1)
            rh = round(min(96.0, 65.0 + diurnal * 28.0 * proneness), 1)
            wind = round(4.5 + (1.0 - diurnal) * 7.5, 1)
        else:  # NORMAL
            min_vis = 950.0 + (1.0 - proneness) * 1500.0
            max_vis = 8000.0
            visibility_m = round(min_vis + (1.0 - diurnal) * (max_vis - min_vis), 0)
            temp_c = round(10.0 + (1.0 - diurnal) * 12.0, 1)
            spread = round(2.8 + (1.0 - diurnal) * 6.0, 1)
            rh = round(min(85.0, 50.0 + diurnal * 30.0 * proneness), 1)
            wind = round(8.0 + (1.0 - diurnal) * 8.0, 1)

        dew_point_c = round(temp_c - spread, 1)
        score = compute_fog_severity_score(visibility_m, temp_c, dew_point_c, rh, wind)
        points.append(
            HourlyFogPoint(
                station_code=station.code,
                timestamp_iso=ts.strftime("%Y-%m-%dT%H:%M"),
                visibility_m=visibility_m,
                temperature_c=temp_c,
                dew_point_c=dew_point_c,
                relative_humidity_pct=rh,
                wind_speed_kmh=wind,
                fog_severity_score=score,
            )
        )

    return StationFogForecast(
        station_code=station.code,
        fetched_at_iso=datetime.now(IST).isoformat(timespec="seconds"),
        source="SIMULATED_FOG",
        hourly=tuple(points),
    )


def parse_open_meteo_hourly(
    station_code: str,
    payload: dict[str, Any],
    source: str = "OPEN_METEO_LIVE",
) -> StationFogForecast:
    """Parse an Open-Meteo Forecast or Archive JSON payload into StationFogForecast."""
    hourly = payload.get("hourly", {})
    times = hourly.get("time", [])
    temps = hourly.get("temperature_2m", [])
    dews = hourly.get("dew_point_2m", [])
    rhs = hourly.get("relative_humidity_2m", [])
    winds = hourly.get("wind_speed_10m", [])
    visibilities = hourly.get("visibility")  # Present on Forecast API; may be absent on Archive API

    points: list[HourlyFogPoint] = []
    for i, ts in enumerate(times):
        temp_c = float(temps[i]) if i < len(temps) and temps[i] is not None else 10.0
        dew_c = float(dews[i]) if i < len(dews) and dews[i] is not None else temp_c - 2.0
        rh = float(rhs[i]) if i < len(rhs) and rhs[i] is not None else 80.0
        wind = float(winds[i]) if i < len(winds) and winds[i] is not None else 6.0

        if visibilities is not None and i < len(visibilities) and visibilities[i] is not None:
            vis_m = float(visibilities[i])
        else:
            vis_m = estimate_visibility_from_met(temp_c, dew_c, rh, wind)

        score = compute_fog_severity_score(vis_m, temp_c, dew_c, rh, wind)
        points.append(
            HourlyFogPoint(
                station_code=station_code.upper(),
                timestamp_iso=str(ts),
                visibility_m=vis_m,
                temperature_c=temp_c,
                dew_point_c=dew_c,
                relative_humidity_pct=rh,
                wind_speed_kmh=wind,
                fog_severity_score=score,
            )
        )

    return StationFogForecast(
        station_code=station_code.upper(),
        fetched_at_iso=datetime.now(IST).isoformat(timespec="seconds"),
        source=source,
        hourly=tuple(points),
    )


class OpenMeteoClient:
    """HTTP client for Open-Meteo Forecast & Archive APIs with 3-hour TTL caching."""

    def __init__(
        self,
        cache_ttl_hours: int = 3,
        timeout_sec: float = 10.0,
        http_get_fn: Any | None = None,
        strict_live: bool = False,
    ) -> None:
        self.cache_ttl_sec = cache_ttl_hours * 3600
        self.timeout_sec = timeout_sec
        self.strict_live = strict_live
        self._http_get = http_get_fn or self._default_http_get
        self._cache: dict[str, tuple[float, StationFogForecast]] = {}

    def _default_http_get(self, url: str) -> dict[str, Any]:
        req = urllib.request.Request(
            url,
            headers={"User-Agent": "KohraFogMode/0.1 (AWS Serverless Weather Client)"},
        )
        with urllib.request.urlopen(req, timeout=self.timeout_sec) as resp:
            return json.loads(resp.read().decode("utf-8"))

    def get_station_forecast(
        self,
        station: Station,
        forecast_days: int = 2,
        fallback_scenario: str = "MODERATE_FOG",
    ) -> StationFogForecast:
        """Fetch 48h hourly fog forecast for a station with 3-hour caching and 429 fallback."""
        now = time.time()
        cached = self._cache.get(station.code)
        if cached is not None:
            cached_ts, cached_forecast = cached
            if (now - cached_ts) < self.cache_ttl_sec:
                return StationFogForecast(
                    station_code=cached_forecast.station_code,
                    fetched_at_iso=cached_forecast.fetched_at_iso,
                    source="OPEN_METEO_CACHED",
                    hourly=cached_forecast.hourly,
                )

        params = urllib.parse.urlencode(
            {
                "latitude": f"{station.lat:.4f}",
                "longitude": f"{station.lon:.4f}",
                "hourly": "visibility,temperature_2m,dew_point_2m,relative_humidity_2m,wind_speed_10m",
                "forecast_days": str(forecast_days),
                "timezone": "Asia/Kolkata",
            }
        )
        url = f"{OPEN_METEO_FORECAST_URL}?{params}"

        try:
            payload = self._http_get(url)
            forecast = parse_open_meteo_hourly(
                station.code, payload, source="OPEN_METEO_LIVE"
            )
            self._cache[station.code] = (now, forecast)
            return forecast
        except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, ValueError) as exc:
            # Shared Lambda IP 429 or transient network error: return stale real cache if available
            if cached is not None:
                _, stale_forecast = cached
                return StationFogForecast(
                    station_code=stale_forecast.station_code,
                    fetched_at_iso=stale_forecast.fetched_at_iso,
                    source="OPEN_METEO_CACHED",
                    hourly=stale_forecast.hourly,
                )
            if self.strict_live:
                raise RuntimeError(
                    f"Live Open-Meteo weather temporarily unavailable for {station.code}."
                ) from exc
            return generate_simulated_fog_forecast(station, scenario=fallback_scenario)

    def fetch_historical_archive(
        self,
        station: Station,
        start_date: str,
        end_date: str,
    ) -> StationFogForecast:
        """Fetch historical winter weather from Open-Meteo Archive API for Phase 2 ML training."""
        params = urllib.parse.urlencode(
            {
                "latitude": f"{station.lat:.4f}",
                "longitude": f"{station.lon:.4f}",
                "start_date": start_date,
                "end_date": end_date,
                "hourly": "temperature_2m,dew_point_2m,relative_humidity_2m,wind_speed_10m",
                "timezone": "Asia/Kolkata",
            }
        )
        url = f"{OPEN_METEO_ARCHIVE_URL}?{params}"
        payload = self._http_get(url)
        return parse_open_meteo_hourly(station.code, payload, source="OPEN_METEO_ARCHIVE")
