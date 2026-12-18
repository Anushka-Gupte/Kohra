# Fog Mode (Kohra) — Architecture & Quota Guardrails

## Target Region & Budget
- **AWS Region:** `ap-south-1` (Asia Pacific — Mumbai)
- **AWS Credit Cap:** Max \$100 (target total dev + demo spend: **< \$15**)
- **Cost Rule:** 100% scale-to-zero serverless (`Lambda`, `API Gateway HTTP API`, `DynamoDB On-Demand`, `EventBridge`, `SNS`, `S3`, `Amplify`). No NAT Gateways, no RDS, no always-on SageMaker endpoints, no OpenSearch clusters.

## RailRadar API Budget (500 Requests / Month, 30 Requests / Minute)
- **Never call RailRadar for static routes/timetables.** All schedules, coordinates, and rake pairings are served from curated JSON files in `data/` (synced to S3).
- **Never run periodic EventBridge cron polling against RailRadar.**
- **Station-Board Fan-Out:** Call `GET /v1/stations/{code}/live` at major fog chokepoints (`NDLS`, `CNB`, `PRYJ`, `LKO`, `UMB`) to capture 15–40+ train delays per single request and fan them out into DynamoDB (`4h` TTL).
- **Rate-Limit Guard:** Client enforces a sliding window of `<= 20 req/min` (safely below 30 req/min) with automatic backoff on HTTP `429`.
- **Monthly Quota Allocation (enforced by DynamoDB atomic counter):**
  - `25` calls: One-time dev schema verification (saved as offline JSON fixtures in `backend/tests/fixtures/`)
  - `150` calls: Real winter station-board calibration snapshots
  - `250` calls: On-demand live app / judge requests (cache-first, 4h TTL)
  - `75` calls: Permanently reserved for final demo video recording (`425` soft cap / `500` hard cap)

## Open-Meteo Budget (10,000 Requests / Day Free Tier)
- Poll **20 North India corridor checkpoints** once every **3 hours** via EventBridge (`WeatherIngestorFn`) = **160 requests/day (1.6% of free limit)**.
- Cache forecasts in DynamoDB (`CorridorFogState`, 3-hour TTL) and keep last valid snapshot as fallback against shared-IP `429` responses.
- Pull real December 2023–2025 historical fog weather via `archive-api.open-meteo.com` (~20 one-time requests) for ML training in Phase 2.
