# Fog Mode (Kohra)

**North India Winter Train Delay Predictor & Missed-Connection Early Warning System on AWS**

> *It's December and North India's trains are running six hours late. Tell Fog Mode your journey and it warns you—before you leave home—which connection you are about to miss and what to take instead.*

## Core Architecture (AWS `ap-south-1`, Scale-to-Zero Serverless)

- **Frontend:** React + TypeScript + Vite + Tailwind CSS hosted on **AWS Amplify**
- **API & Compute:** **Amazon API Gateway (HTTP API)** + **AWS Lambda (Python 3.13)** managed via **AWS SAM**
- **Storage & State:** **Amazon DynamoDB** (On-Demand + TTL) + **Amazon S3** (curated datasets & ML model artifact)
- **Proactive Alerts:** **Amazon EventBridge (Rules + Scheduler)** + **Amazon SNS** (`T-12h`, `T-6h`, `T-3h` pre-departure checks)
- **AI Advisor (Phase 5):** **Strands Agents** (AWS Open Source) + **Amazon Bedrock**

## 3-Layer Zero-Waste Data Strategy

1. **Curated Static Dataset (`data/` → S3):** ~45 North India fog-corridor trains, 20 major junctions, schedules, and rake-pairing links (**0 API calls**).
2. **Open-Meteo Weather API:** Live 48-hour visibility/dew-point forecasts across 20 corridor junctions polled every 3 hours (~**160 reqs/day** out of 10,000 free/day) + Historical Archive for ML training.
3. **RailRadar Live API (500 reqs/month, 30 reqs/min):** Strictly on-demand + **Station-Board Fan-Out** (`GET /v1/stations/{code}/live`) + 4h DynamoDB caching + atomic monthly quota guard (`425` soft cap, reserving `75` calls for the final demo).

## Repository Layout

```text
Kohra/
├── backend/
│   ├── template.yaml          # AWS SAM infrastructure definition
│   ├── pyproject.toml         # Python linting (ruff) & test (pytest) config
│   ├── requirements.txt       # Lambda runtime dependencies
│   ├── requirements-dev.txt   # Local dev, test, and ML training dependencies
│   ├── ml/                    # Historical data prep & delay predictor training
│   ├── src/
│   │   ├── common/            # Shared config, schemas, DynamoDB & quota helpers
│   │   ├── ingestor/          # Open-Meteo weather & RailRadar station-board ingestors
│   │   ├── predictor/         # Hybrid rake-cascade + ML delay prediction engine
│   │   ├── analyzer/          # Multi-leg connection risk & backup route recommender
│   │   └── watcher/           # EventBridge pre-departure check & SNS alert dispatcher
│   └── tests/                 # Unit and integration tests
├── data/                      # Curated North India corridor schedules & rake pairings
├── docs/                      # Architecture and API budget documentation
└── frontend/                  # React + TypeScript + Vite + Tailwind web app (Phase 4)
```

## Build Phases

- [x] **Phase 0:** Environment Check, AWS Cost Guardrails & Monorepo Setup
- [x] **Phase 1:** Data Foundation, Curated North India Corridors, Open-Meteo & RailRadar Adapter
- [ ] **Phase 2:** Tomorrow's Delay Prediction Engine & Alternative Route Recommender
- [ ] **Phase 3:** Serverless AWS Backend (`SAM` + `Lambda` + `DynamoDB` + `EventBridge` + `SNS`)
- [ ] **Phase 4:** Fog Mode Web App (`React + Vite + Tailwind`) on AWS Amplify
- [ ] **Phase 5:** Strands Agents + Amazon Bedrock Travel Copilot Layer
- [ ] **Phase 6:** End-to-End Verification, Cost Audit & Demo Video
