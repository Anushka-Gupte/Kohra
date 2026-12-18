"""Loader and query helpers for curated North India fog corridor datasets."""

from __future__ import annotations

import json
import os
from functools import lru_cache
from pathlib import Path

from common.models import Corridor, RakeLink, Station, TrainSchedule, TrainStop


def resolve_data_dir(data_dir: str | Path | None = None) -> Path:
    """Locate the `data/` directory across local dev and AWS Lambda deployments."""
    if data_dir is not None:
        return Path(data_dir)
    env_dir = os.getenv("KOHRA_DATA_DIR")
    if env_dir:
        return Path(env_dir)

    # Walk upwards from this file to find the repository `data/` folder
    current = Path(__file__).resolve()
    for parent in current.parents:
        candidate = parent / "data"
        if (candidate / "stations.json").exists():
            return candidate
    raise FileNotFoundError(
        "Could not locate curated dataset directory (`data/stations.json`). "
        "Set KOHRA_DATA_DIR or pass data_dir explicitly."
    )


class CorridorDataset:
    """In-memory read-only index over curated North India corridors, stations, trains, and rakes."""

    def __init__(
        self,
        corridors: dict[str, Corridor],
        stations: dict[str, Station],
        trains: dict[str, TrainSchedule],
        rake_links: dict[str, RakeLink],
    ) -> None:
        self.corridors = corridors
        self.stations = stations
        self.trains = trains
        self.rake_links = rake_links

    def get_corridor(self, corridor_id: str) -> Corridor | None:
        return self.corridors.get(corridor_id.upper())

    def get_station(self, code: str) -> Station | None:
        return self.stations.get(code.upper())

    def get_train(self, train_number: str) -> TrainSchedule | None:
        return self.trains.get(train_number.strip())

    def get_rake_link(self, train_number: str) -> RakeLink | None:
        return self.rake_links.get(train_number.strip())

    def get_chokepoint_stations(self) -> list[Station]:
        return [s for s in self.stations.values() if s.is_chokepoint]

    def find_trains_between(self, origin_code: str, dest_code: str) -> list[TrainSchedule]:
        return [
            t for t in self.trains.values() if t.serves_segment(origin_code, dest_code)
        ]

    def find_trains_departing_from(self, station_code: str) -> list[TrainSchedule]:
        code = station_code.upper()
        results: list[TrainSchedule] = []
        for train in self.trains.values():
            stop = train.get_stop(code)
            if stop is not None and stop.dep is not None:
                results.append(train)
        return results

    def find_trains_in_corridor(self, corridor_id: str) -> list[TrainSchedule]:
        cid = corridor_id.upper()
        return [t for t in self.trains.values() if t.corridor_id == cid]


def load_dataset(data_dir: str | Path | None = None) -> CorridorDataset:
    """Load and parse all curated static JSON files."""
    base = resolve_data_dir(data_dir)

    raw_corridors = json.loads((base / "corridors.json").read_text(encoding="utf-8"))
    raw_stations = json.loads((base / "stations.json").read_text(encoding="utf-8"))
    raw_trains = json.loads((base / "trains.json").read_text(encoding="utf-8"))
    raw_rakes = json.loads((base / "rake_links.json").read_text(encoding="utf-8"))

    corridors = {
        c["corridor_id"]: Corridor(
            corridor_id=c["corridor_id"],
            name=c["name"],
            description=c["description"],
            chokepoint_stations=tuple(c["chokepoint_stations"]),
            stations=tuple(c["stations"]),
            historical_dec_avg_delay_min=int(c["historical_dec_avg_delay_min"]),
            historical_severe_fog_delay_min=int(c["historical_severe_fog_delay_min"]),
        )
        for c in raw_corridors
    }

    stations = {
        s["code"]: Station(
            code=s["code"],
            name=s["name"],
            state=s["state"],
            lat=float(s["lat"]),
            lon=float(s["lon"]),
            corridors=tuple(s["corridors"]),
            fog_proneness=float(s["fog_proneness"]),
            is_chokepoint=bool(s["is_chokepoint"]),
        )
        for s in raw_stations
    }

    trains = {
        t["number"]: TrainSchedule(
            number=t["number"],
            name=t["name"],
            corridor_id=t["corridor_id"],
            priority_tier=t["priority_tier"],
            direction=t["direction"],
            origin=t["origin"],
            destination=t["destination"],
            stops=tuple(
                TrainStop(
                    station=st["station"],
                    arr=st["arr"],
                    dep=st["dep"],
                    day=int(st["day"]),
                    km=int(st["km"]),
                )
                for st in t["stops"]
            ),
        )
        for t in raw_trains
    }

    rake_links = {
        r["train_number"]: RakeLink(
            train_number=r["train_number"],
            incoming_train_number=r["incoming_train_number"],
            origin_station=r["origin_station"],
            scheduled_turnaround_min=int(r["scheduled_turnaround_min"]),
            min_maintenance_min=int(r["min_maintenance_min"]),
            is_fresh_origin_rake=bool(r["is_fresh_origin_rake"]),
        )
        for r in raw_rakes
    }

    return CorridorDataset(
        corridors=corridors,
        stations=stations,
        trains=trains,
        rake_links=rake_links,
    )


@lru_cache(maxsize=4)
def get_default_dataset() -> CorridorDataset:
    """Cached singleton accessor for Lambda warm invocations."""
    return load_dataset()
