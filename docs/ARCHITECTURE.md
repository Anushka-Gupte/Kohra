# Fog Mode (Kohra) — Architecture & Quota Guardrails

## Target Region & Budget
- **AWS Region:** `ap-south-1` (Asia Pacific — Mumbai)
- **AWS Credit Cap:** Max \$100 (target total dev + demo spend: **< \$15**)
- **Cost Rule:** 100% scale-to-zero serverless (`Lambda`, `API Gateway HTTP API`, `DynamoDB On-Demand`, `EventBridge`, `SNS`, `S3`, `Amplify`). No NAT Gateways, no RDS, no always-on SageMaker endpoints, no OpenSearch clusters.

## RailRadar API Budget (100 Requests / Month)
- **Never call RailRadar for static routes/timetables.** All schedules, coordinates, and rake pairings are served from curated JSON files in `data/` (synced to S3).
- **Never run periodic EventBridge cron polling against RailRadar.**
- **Station-Board Fan-Out:** Call `GET /v1/stations/{code}/live` at major fog chokepoints (`NDLS`, `CNB`, `PRYJ`, `LKO`) to capture 15–40+ train delays per single request and fan them out into DynamoDB (`4–6h` TTL).
- **Monthly Quota Allocation (enforced by DynamoDB atomic counter):**
  - `15` calls: One-time dev schema verification (saved as offline JSON fixtures in `backend/tests/fixtures/`)
  - `35` calls: Real winter station-board calibration snapshots
  - `35` calls: On-demand live app / judge requests (cache-first)
  - `15` calls: Permanently reserved for final demo video recording

## Open-Meteo Budget (10,000 Requests / Day Free Tier)
- Poll **20 North India corridor checkpoints** once every **3 hours** via EventBridge (`WeatherIngestorFn`) = **160 requests/day (1.6% of free limit)**.
- Cache forecasts in DynamoDB (`CorridorFogState`, 3-hour TTL) and keep last valid snapshot as fallback against shared-IP `429` responses.
- Pull real December 2023–2025 historical fog weather via `archive-api.open-meteo.com` (~20 one-time requests) for ML training in Phase 2.
