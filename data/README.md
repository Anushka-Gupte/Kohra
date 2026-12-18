# North India Curated Fog Corridor Datasets (Phase 1)

This folder will hold the curated static JSON datasets (0 API calls at runtime; synced to S3 in Phase 3):

- `corridors.json` — The 4 primary North India winter fog corridors
- `stations.json` — 20 key North India corridor junctions with coordinates (`lat`, `lon`)
- `trains.json` — ~45 major winter-affected trains with scheduled halts, timings, and priority tiers
- `rake_links.json` — Incoming pairing train links and scheduled turnaround buffers
- `delay_model.json` — Exported pure-JSON `P25 / P50 / P85` Quantile GBDT model (`kohra-gbdt-q-v1.0`, ~178 KB) for zero-Docker AWS Lambda inference
