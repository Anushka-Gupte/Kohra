"""Collect real historical December weather (Open-Meteo Archive) + real RailRadar delay reports.

Budget:
  - Open-Meteo Archive API: 10 free requests (Dec 2023-2025 across 10 North India hubs)
  - RailRadar Delay History API: 15 requests (reuses existing 12418 fixture -> 16 real trains total)
"""

from __future__ import annotations

import json
import pathlib
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

BACKEND_DIR = pathlib.Path(__file__).resolve().parents[1]
SRC_DIR = BACKEND_DIR / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from common.dataset import load_dataset  # noqa: E402
from ingestor.open_meteo import parse_open_meteo_hourly  # noqa: E402

CORPUS_DIR = BACKEND_DIR / "ml" / "real_corpus"
FIXTURES_DIR = BACKEND_DIR / "tests" / "fixtures"

HUB_STATIONS = ("NDLS", "GZB", "ALJN", "TDL", "CNB", "PRYJ", "LKO", "UMB", "AGC", "PNBE")

# 15 diverse North India trains across all priority tiers (+ 12418 already in fixtures = 16 total)
CALIBRATION_TRAINS = (
    "22436",  # Vande Bharat (NDLS-BSB)
    "20172",  # Vande Bharat (NDLS-BPL)
    "12302",  # Howrah Rajdhani (Down)
    "12301",  # New Delhi Rajdhani (Up)
    "12310",  # Patna Tejas Rajdhani
    "12004",  # Lucknow Swarna Shatabdi
    "12002",  # Bhopal Shatabdi
    "12013",  # Amritsar Shatabdi
    "12560",  # Shiv Ganga Express
    "12394",  # Sampoorna Kranti Express
    "12556",  # Gorakhdham Superfast
    "12802",  # Purushottam Express
    "12622",  # Tamil Nadu Express
    "12903",  # Golden Temple Mail
    "15003",  # Chauri Chaura Express
)


def _load_railradar_key() -> str:
    dotenv = BACKEND_DIR.parent / ".env"
    if dotenv.exists():
        for line in dotenv.read_text(encoding="utf-8").splitlines():
            s = line.strip()
            if s.startswith("RAILRADAR_API_KEY="):
                return s.split("=", 1)[1].strip().strip('"').strip("'")
    raise RuntimeError("RAILRADAR_API_KEY missing in .env")


def collect_open_meteo_december_archive() -> dict[str, list[dict]]:
    """Fetch real December 2024 + December 2025 hourly winter weather for 10 North India hubs."""
    out_file = CORPUS_DIR / "open_meteo_dec_weather.json"
    if out_file.exists():
        print(f"Reusing cached real Open-Meteo archive: {out_file}")
        return json.loads(out_file.read_text(encoding="utf-8"))

    ds = load_dataset()
    weather_by_station: dict[str, list[dict]] = {}

    for code in HUB_STATIONS:
        st = ds.get_station(code)
        if st is None:
            continue
        station_points: list[dict] = []
        for start_d, end_d in (("2024-12-01", "2024-12-31"), ("2025-12-01", "2025-12-31")):
            params = urllib.parse.urlencode(
                {
                    "latitude": f"{st.lat:.4f}",
                    "longitude": f"{st.lon:.4f}",
                    "start_date": start_d,
                    "end_date": end_d,
                    "hourly": "temperature_2m,dew_point_2m,relative_humidity_2m,wind_speed_10m",
                    "timezone": "Asia/Kolkata",
                }
            )
            url = f"https://archive-api.open-meteo.com/v1/archive?{params}"
            req = urllib.request.Request(url, headers={"User-Agent": "Kohra/1.0"})
            with urllib.request.urlopen(req, timeout=20) as resp:
                raw = json.loads(resp.read().decode("utf-8"))
            parsed = parse_open_meteo_hourly(code, raw, source="OPEN_METEO_ARCHIVE")
            station_points.extend(pt.to_dict() for pt in parsed.hourly)
            time.sleep(0.25)

        weather_by_station[code] = station_points
        dense_hours = sum(1 for p in station_points if p["visibility_m"] <= 200)
        print(f"Open-Meteo Archive {code}: {len(station_points)} real Dec hours ({dense_hours} dense-fog <=200m)")

    CORPUS_DIR.mkdir(parents=True, exist_ok=True)
    out_file.write_text(json.dumps(weather_by_station), encoding="utf-8")
    return weather_by_station


def collect_railradar_delay_reports() -> dict[str, dict]:
    """Fetch real historical delay reports for 15 major North India trains (+ 12418 fixture)."""
    out_file = CORPUS_DIR / "railradar_delay_reports.json"
    existing: dict[str, dict] = {}
    if out_file.exists():
        existing = json.loads(out_file.read_text(encoding="utf-8"))

    # Seed 12418 from our already-verified fixture (0 extra API calls)
    f12418 = FIXTURES_DIR / "railradar_12418_delay.json"
    if "12418" not in existing and f12418.exists():
        raw = json.loads(f12418.read_text(encoding="utf-8"))
        if raw.get("data"):
            existing["12418"] = raw["data"]

    key = _load_railradar_key()
    headers = {
        "Authorization": f"Bearer {key}",
        "Accept": "application/json",
        "User-Agent": "Kohra/1.0",
    }

    calls_made = 0
    for num in CALIBRATION_TRAINS:
        if num in existing:
            continue
        url = f"https://api.railradar.in/v1/trains/{num}/delay"
        req = urllib.request.Request(url, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=20) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
            calls_made += 1
            data = payload.get("data", {})
            existing[num] = data
            summary = data.get("summary", {})
            print(
                f"RailRadar Delay {num}: avgArr={summary.get('averageArrivalDelayMinutes')}m, "
                f"punctuality={summary.get('punctualityPercentage')}%, "
                f"maxStation={summary.get('maxDelayStation', {}).get('stationCode')} "
                f"({summary.get('maxDelayStation', {}).get('delayMinutes')}m)"
            )
        except urllib.error.HTTPError as e:
            print(f"RailRadar Delay {num}: HTTP {e.code}")
        time.sleep(0.4)

    CORPUS_DIR.mkdir(parents=True, exist_ok=True)
    out_file.write_text(json.dumps(existing, indent=2), encoding="utf-8")
    print(f"Saved {len(existing)} real RailRadar delay profiles (spent {calls_made} new API calls).")
    return existing


if __name__ == "__main__":
    collect_open_meteo_december_archive()
    collect_railradar_delay_reports()
