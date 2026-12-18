"""Referential integrity and query tests for curated North India fog corridor datasets."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

SRC_DIR = str(Path(__file__).resolve().parents[1] / "src")
if SRC_DIR not in sys.path:
    sys.path.insert(0, SRC_DIR)

from common.dataset import load_dataset  # noqa: E402


class TestCuratedDatasetIntegrity(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.ds = load_dataset()

    def test_expected_dataset_counts(self) -> None:
        self.assertEqual(len(self.ds.corridors), 4)
        self.assertEqual(len(self.ds.stations), 20)
        self.assertEqual(len(self.ds.trains), 40)
        self.assertEqual(len(self.ds.rake_links), 40)

    def test_corridors_reference_valid_stations(self) -> None:
        for cid, corridor in self.ds.corridors.items():
            for st in corridor.stations:
                self.assertIn(st, self.ds.stations, f"{cid} references unknown station {st}")
            for cp in corridor.chokepoint_stations:
                self.assertIn(cp, corridor.stations, f"{cid} chokepoint {cp} not in corridor")

    def test_trains_reference_valid_corridors_and_monotonic_stops(self) -> None:
        for num, train in self.ds.trains.items():
            self.assertIn(train.corridor_id, self.ds.corridors, f"Train {num} bad corridor")
            self.assertEqual(train.stops[0].station, train.origin)
            self.assertEqual(train.stops[-1].station, train.destination)
            prev_km = -1
            prev_day = 1
            for stop in train.stops:
                self.assertIn(stop.station, self.ds.stations, f"Train {num} unknown {stop.station}")
                self.assertGreater(stop.km, prev_km, f"Train {num} non-increasing km")
                self.assertGreaterEqual(stop.day, prev_day, f"Train {num} decreasing day")
                prev_km = stop.km
                prev_day = stop.day

    def test_rake_links_match_trains_and_spillover_math(self) -> None:
        for num, train in self.ds.trains.items():
            link = self.ds.get_rake_link(num)
            self.assertIsNotNone(link, f"Missing rake link for train {num}")
            assert link is not None
            self.assertEqual(link.origin_station, train.origin)
            if link.incoming_train_number is not None:
                self.assertIn(link.incoming_train_number, self.ds.trains)

        # 12302 turnaround=405, maintenance=180 -> absorbable buffer = 225 min
        link_12302 = self.ds.get_rake_link("12302")
        assert link_12302 is not None
        self.assertEqual(link_12302.compute_origin_spillover_min(180), 0)
        self.assertEqual(link_12302.compute_origin_spillover_min(345), 120)

    def test_segment_and_connector_queries(self) -> None:
        ndls_pryj = self.ds.find_trains_between("NDLS", "PRYJ")
        numbers = {t.number for t in ndls_pryj}
        self.assertIn("12302", numbers)
        self.assertIn("22436", numbers)  # Fresh-rake Vande Bharat alternative!
        self.assertIn("12418", numbers)

        pryj_departures = {t.number for t in self.ds.find_trains_departing_from("PRYJ")}
        self.assertIn("15003", pryj_departures)
        self.assertIn("15160", pryj_departures)


if __name__ == "__main__":
    unittest.main()
