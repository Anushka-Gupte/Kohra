"""Shared read-only domain tools for Kohra's Strands Agent & Bedrock Converse runtime."""

from __future__ import annotations

from typing import Any

HUB_STATION_GUIDES: dict[str, dict[str, str]] = {
    "NDLS": {
        "city": "New Delhi",
        "lounge": "IRCTC Executive Lounge on Platform 1 (Paharganj side) & Platform 16 (Ajmeri Gate side).",
        "airport_transfer": "Walk to New Delhi Airport Express Metro (Ajmeri Gate side) — reaches IGI Terminal 3 in ~22 minutes, unaffected by winter road fog.",
        "winter_note": "Platforms get brisk after midnight; Ajmeri Gate side has sheltered waiting halls and prepaid taxis.",
    },
    "CNB": {
        "city": "Kanpur Central",
        "lounge": "IRCTC Executive Lounge and AC Waiting Room near Platform 1 (Cantt side).",
        "airport_transfer": "Kanpur Airport is ~35–45 min by cab; add 25 min extra buffer on foggy mornings.",
        "winter_note": "Kanpur–Tundla is one of North India's densest radiation-fog belts between 2:00 AM and 8:30 AM.",
    },
    "PRYJ": {
        "city": "Prayagraj Junction",
        "lounge": "AC Waiting Hall & Retiring Rooms near Platform 1 (Civil Lines side).",
        "airport_transfer": "Prayagraj Airport (Bamrauli) is ~30–40 min by cab; pre-book before leaving the station.",
        "winter_note": "River-valley humidity near the Sangam causes sudden early-morning mist drops.",
    },
    "LKO": {
        "city": "Lucknow Charbagh",
        "lounge": "IRCTC Executive Lounge & AC Waiting Room near Platform 1.",
        "airport_transfer": "Lucknow Metro from Charbagh reaches Chaudhary Charan Singh Airport in ~20 min — avoids foggy Kanpur Road traffic.",
        "winter_note": "Early morning dew & mist settle heavily around Charbagh between 3:00 AM and 8:00 AM.",
    },
    "BSB": {
        "city": "Varanasi Junction",
        "lounge": "IRCTC Executive Lounge & AC Waiting Hall near Platform 1 (Cantt side).",
        "airport_transfer": "Varanasi Airport (Babatpur) is ~45–60 min away; leave extra road margin in winter haze.",
        "winter_note": "Cantt station gets chilly before sunrise; indoor waiting halls near Platform 1 stay warmer.",
    },
    "BSBS": {
        "city": "Banaras",
        "lounge": "Clean AC waiting hall and sheltered concourse near the main entrance.",
        "airport_transfer": "Varanasi Airport (Babatpur) is ~50–65 min by cab; allow extra morning road buffer.",
        "winter_note": "Quieter terminal than Varanasi Cantt, with smoother cab pickup outside the main porch.",
    },
    "PNBE": {
        "city": "Patna Junction",
        "lounge": "IRCTC Executive Lounge & AC Waiting Rooms near Platform 1 (Mahavir Mandir side).",
        "airport_transfer": "Patna Airport is ~20–30 min by cab; morning visibility near the airport can dip below 300m.",
        "winter_note": "Gangetic fog lingers past 8:30 AM in peak December cold waves.",
    },
    "AGC": {
        "city": "Agra Cantt",
        "lounge": "IRCTC Executive Lounge & AC Waiting Hall on Platform 1.",
        "airport_transfer": "Allow extra cab buffer on Yamuna-side arterial roads during morning mist.",
        "winter_note": "Mathura–Agra–Tundla belt sees rapid fog buildup between 1:00 AM and 7:30 AM.",
    },
    "UMB": {
        "city": "Ambala Cantt",
        "lounge": "AC Waiting Room & Retiring Rooms near Platform 1.",
        "airport_transfer": "Chandigarh Airport is ~55–75 min via NH-152; fog on highway stretches slows cabs.",
        "winter_note": "Cold-wave winds drop night platform temperatures to 5–7°C in December.",
    },
    "ASR": {
        "city": "Amritsar Junction",
        "lounge": "AC Waiting Room near Platform 1.",
        "airport_transfer": "Amritsar Airport is ~25–35 min by cab; morning flights may also see fog holds.",
        "winter_note": "Punjab plains experience dense ground fog from midnight through 9:00 AM.",
    },
    "SVDK": {
        "city": "Shri Mata Vaishno Devi Katra",
        "lounge": "Clean indoor waiting concourse and Yatra Parchi counter right inside the terminal.",
        "airport_transfer": "Jammu Airport is ~75–90 min downhill; start early if connecting to a flight.",
        "winter_note": "Foothill winter nights drop near 3–5°C; pack thermal layers for early arrivals.",
    },
}


def inspect_journey_summary(analysis: dict[str, Any]) -> dict[str, Any]:
    """Return a concise structured summary of predicted delay, fog, and connection risk."""
    pred = analysis.get("prediction") or {}
    risk = analysis.get("connection_risk") or {}
    trace = pred.get("stop_fog_trace") or []

    worst_stop = None
    if trace:
        worst_stop = min(trace, key=lambda s: float(s.get("visibility_m", 9999)))

    return {
        "train_number": pred.get("train_number"),
        "train_name": pred.get("train_name"),
        "boarding_station": pred.get("boarding_station"),
        "alighting_station": pred.get("alighting_station"),
        "scheduled_departure": pred.get("scheduled_departure_iso"),
        "scheduled_arrival": pred.get("scheduled_arrival_iso"),
        "predicted_arrival_expected": pred.get("predicted_arrival_p50_iso"),
        "predicted_arrival_worst_case": pred.get("predicted_arrival_p85_iso"),
        "expected_delay_min": pred.get("total_p50_min", 0),
        "upper_delay_min": pred.get("total_p85_min", 0),
        "incoming_rake_delay_min": pred.get("origin_spillover_min", 0),
        "is_fresh_origin_rake": pred.get("is_fresh_origin_rake", False),
        "min_visibility_m": pred.get("min_route_visibility_m", 2000),
        "worst_fog_station": worst_stop.get("station") if worst_stop else pred.get("alighting_station"),
        "worst_fog_time": worst_stop.get("time_iso") if worst_stop else None,
        "connection_mode": risk.get("connection_mode", "TRAIN"),
        "connection_label": risk.get("connection_label", "Onward Connection"),
        "connection_departure": risk.get("connection_departure_iso"),
        "min_transfer_required_min": risk.get("min_transfer_required_min", 30),
        "predicted_slack_min": risk.get("predicted_slack_p50_min", 0),
        "miss_probability_pct": risk.get("miss_probability_pct", 0),
        "risk_level": risk.get("risk_level", "SAFE"),
    }


def inspect_backup_options(analysis: dict[str, Any]) -> dict[str, Any]:
    """Return the ranked safer backup trains/options discovered for this journey."""
    alts = analysis.get("alternatives") or []
    simplified = [
        {
            "title": a.get("title"),
            "category": a.get("category"),
            "departure": a.get("departure_iso"),
            "arrival": a.get("arrival_iso"),
            "expected_delay_min": a.get("predicted_delay_p50_min"),
            "new_miss_probability_pct": a.get("new_miss_probability_pct"),
            "new_risk_level": a.get("new_risk_level"),
            "reason": a.get("reason"),
        }
        for a in alts[:4]
    ]
    return {"count": len(simplified), "options": simplified}


def inspect_station_transfer_guide(station_code: str, connection_mode: str = "TRAIN") -> dict[str, Any]:
    """Return practical winter transfer, lounge, and cold-weather guidance for a station."""
    code = station_code.strip().upper()
    guide = HUB_STATION_GUIDES.get(code)
    mode = connection_mode.strip().upper()
    transfer_buffers = {"TRAIN": 30, "BUS": 45, "FLIGHT": 120, "CUSTOM": 30}
    if guide:
        return {
            "station_code": code,
            "connection_mode": mode,
            "recommended_transfer_buffer_min": transfer_buffers.get(mode, 30),
            **guide,
        }
    return {
        "station_code": code,
        "connection_mode": mode,
        "recommended_transfer_buffer_min": transfer_buffers.get(mode, 30),
        "city": code,
        "lounge": "Check the station's AC Waiting Hall near Platform 1 if delays extend past 1 hour.",
        "airport_transfer": "Pre-book a cab with 25–30 minutes extra winter road fog buffer.",
        "winter_note": "North India platforms cool rapidly after midnight; keep warm layers and a charged phone handy.",
    }


BEDROCK_TOOL_SPECS: list[dict[str, Any]] = [
    {
        "toolSpec": {
            "name": "inspect_journey_summary",
            "description": (
                "Inspect the traveler's real train schedule, expected and worst-case fog delay, "
                "route minimum visibility, incoming coach spillover, and onward connection risk."
            ),
            "inputSchema": {"json": {"type": "object", "properties": {}, "required": []}},
        }
    },
    {
        "toolSpec": {
            "name": "inspect_backup_options",
            "description": (
                "Inspect real safer backup Indian Railways trains or daytime options ranked for this journey."
            ),
            "inputSchema": {"json": {"type": "object", "properties": {}, "required": []}},
        }
    },
    {
        "toolSpec": {
            "name": "inspect_station_transfer_guide",
            "description": (
                "Look up practical winter station transfer tips, lounges, metro/airport links, "
                "and fog-belt notes for the arrival or boarding station."
            ),
            "inputSchema": {
                "json": {
                    "type": "object",
                    "properties": {
                        "station_code": {
                            "type": "string",
                            "description": "Indian Railways station code, e.g. NDLS, CNB, PRYJ, LKO, BSB.",
                        },
                        "connection_mode": {
                            "type": "string",
                            "description": "Onward connection mode: TRAIN, FLIGHT, or BUS.",
                        },
                    },
                    "required": ["station_code"],
                }
            },
        }
    },
]
