# Kohra (कोहरा) — Fog Mode

**North India Winter Train Delay Predictor & Missed-Connection Early Warning System on AWS**

**Live App:** https://kohra.amplify.app/ *(Hosted on AWS Amplify · Serverless Backend in AWS `ap-south-1`)*

> *It's December and North India's trains are running six hours late. Tell Kohra your journey and it warns you—before you leave home—which connection you are about to miss and what to take instead.*

---

## Live Architecture (AWS `ap-south-1`, Scale-to-Zero Serverless)

```mermaid
flowchart LR
  User["Passenger Browser<br/>(EN / हिंदी + Voice Assist)"] -->|HTTPS| Amplify["AWS Amplify Hosting<br/>React + TypeScript + Vite"]
  Amplify -->|REST + Throttle| APIGW["Amazon API Gateway<br/>HTTP API"]

  APIGW --> Lookup["TrainLookupFn<br/>Any 5-digit IR Train"]
  APIGW --> Analyze["JourneyAnalyzerFn<br/>Domino Chain + GBDT ML"]
  APIGW --> Advise["TravelAdvisorFn<br/>Strands / Bedrock Tool-Calling"]
  APIGW --> Watch["WatchlistFn<br/>Subscribe & Manage"]

  EB3h["EventBridge Rule<br/>Every 3h"] --> WeatherFn["WeatherIngestorFn"]
  WeatherFn -->|Free API| OpenMeteo["Open-Meteo<br/>48h Visibility & Dew Point"]
  WeatherFn --> DDBFog[("DynamoDB<br/>CorridorFogState")]

  Lookup --> RailRadar["RailRadar Live API<br/>Quota-Guarded"]
  Analyze --> DDBFog
  Analyze --> DDBSnap[("DynamoDB<br/>TrainSnapshots + Quota")]
  Analyze --> Layer["Lambda Layer<br/>Pure-JSON GBDT v2.0"]

  Advise --> Bedrock["Amazon Bedrock<br/>Nova Micro (apac)"]

  Watch --> DDBWatch[("DynamoDB<br/>WatchedJourneys")]
  Watch --> EBSched["EventBridge Scheduler<br/>T-12h / T-6h / T-3h IST"]
  EBSched --> WatcherFn["JourneyWatcherFn"]
  WatcherFn --> SNS["Amazon SNS<br/>FilterPolicy Email Alerts<br/>(EN & हिंदी)"]
```

---

## How Kohra Solves "The Hard Part" (Tomorrow's Delay from Today's Status)

Instead of guessing delays with static rules or ungrounded prompts, Kohra combines **railway turnaround physics**, **live winter meteorology**, and a **quantile ML model** compiled into zero-dependency Python inside AWS Lambda:

1. **Incoming Rake Domino Chain:** Today's incoming paired train delay minus scheduled turnaround buffer computes tomorrow's **departure carryover** before the train even leaves origin.
2. **Route-Weighted Fog Exposure:** Live 48-hour **Open-Meteo** visibility, dew-point spread, humidity, and overnight fog hours (00:00–08:00 IST) along every halt in the train's timetable.
3. **Quantile GBDT Model (`kohra-gbdt-q-v2.0-real`):**
   - **Real Training Data:** `14,880` real hourly weather observations across 10 North India hubs (Dec 2024 & Dec 2025 Open-Meteo Archive) + `16` real RailRadar historical train delay reports (`7,200` chronological date-grouped samples — zero future leakage).
   - **Validation & Test Metrics:** Validation P50 MAE `41.0 min`, Test P50 R² `0.68`, Test P25/P50/P85 empirical coverage `25.2% / 47.1% / 80.9%`.
   - **Zero-Docker Lambda Parity:** Exported to pure JSON (`data/delay_model.json`, ~190 KB) with **`0.0 min` max prediction parity error** against scikit-learn.
   - **Top Learned Signals:** Peak route fog severity (`29.7%`), corridor congestion (`18.9%`), fog-weighted km (`14.7%`), incoming rake delay (`11.4%`), and train priority (`10.6%`).
4. **Before-You-Leave Connection & Backup Engine:** Evaluates exact transfer buffers (`Train 30m`, `Bus 45m`, `Flight 120m`) and ranks daytime/fresh-origin backup trains & later connections with live track preview.

---

## Key Traveler-First Features

- **Works for Any 5-Digit Indian Railways Train:** Instant live timetable lookup + boarding/alighting/date/time selection.
- **Incoming Rake Domino Chain Visualizer:** Shows the 4-step ripple from *Today's Incoming Train → Turnaround → Tomorrow's Fog → Your Connection*.
- **Interactive Indian Railways Preview:** Authentic **WAP-7 Electric Locomotive + LHB Coaches** track animation that swaps livery & timings when previewing backups, paired with a photorealistic winter train window and fog-synced railway signal LED.
- **Full English (`EN`) ↔ Hindi (`हिंदी`) Experience:** Instant bilingual toggle across the entire UI, WhatsApp family updates, Amazon Bedrock travel advisor & Q&A, and Amazon SNS alert emails.
- **Voice Assist (`en-IN` / `hi-IN`):** One-click **Listen Summary / सारांश सुनें** briefing on the Verdict card + opt-in dwell-based **Hover to Read** accessibility mode (Web Speech API, \$0 AWS cost).
- **Grounded AI Travel Companion:** AWS Strands Agents + Amazon Bedrock (`apac.amazon.nova-micro-v1:0`) with real journey tools and off-topic guardrails.
- **Automated Pre-Departure Email Alerts:** Amazon EventBridge Scheduler (`T-12h`, `T-6h`, `T-3h` IST) + Amazon SNS per-recipient `FilterPolicy` delivering warm, plain-language **Before You Leave Home** emails.

---

## 3-Layer Zero-Waste Data & Cost Guardrails

- **Curated Corridor Catalog (`data/` → Lambda Layer):** 4 North India fog corridors, 20 major junctions, 40 flagship trains, and rake-pairing links (**0 API calls**).
- **Open-Meteo Weather Cache:** Polled every 3 hours via EventBridge (~160 reqs/day out of 10,000 free/day) and cached in DynamoDB.
- **RailRadar Quota Guard:** Atomic monthly counter in DynamoDB (`425` soft cap / `500` hard cap, 4h caching, 20 req/min rate limiter) — zero silent mock fabrication in `LIVE` mode.
- **Production Hardening:** API Gateway throttling (`5 req/sec`, burst `10`), per-device watchlist privacy with masked emails, strict input validation, and HSTS/CSP-ready security headers.
- **Total Serverless Cost:** Scale-to-zero AWS services (`Lambda`, `HTTP API`, `DynamoDB On-Demand`, `EventBridge`, `SNS`, `Bedrock Nova Micro`, `Amplify`) — estimated **< \$5** total spend.

---

## Repository Layout

```text
Kohra/
├── amplify.yml                # AWS Amplify Hosting build & security headers spec
├── backend/
│   ├── template.yaml          # AWS SAM infrastructure (9 Lambdas, 3 DynamoDB tables, EventBridge, SNS)
│   ├── ml/                    # Real Dec 2024–2025 Open-Meteo + RailRadar GBDT training pipeline
│   ├── src/
│   │   ├── advisor/           # AWS Strands Agents + Amazon Bedrock Converse tool-calling advisor
│   │   ├── analyzer/          # Connection miss-risk & safer backup recommender
│   │   ├── common/            # Config, schemas, DynamoDB store & atomic quota guard
│   │   ├── handlers/          # Lambda HTTP API, EventBridge watcher & weather ingestor handlers
│   │   ├── ingestor/          # Open-Meteo client & quota-guarded RailRadar live provider
│   │   ├── predictor/         # Hybrid incoming-rake cascade + pure-Python GBDT inference
│   │   └── watcher/           # EventBridge Scheduler & EN/HI Amazon SNS email notifier
│   └── tests/                 # 39 unit & integration tests
├── data/                      # Curated North India corridor datasets & exported delay_model.json
├── docs/                      # Architecture & API budget docs
└── frontend/                  # React + TypeScript + Vite + Tailwind + EN/HI + Voice Assist
```

---

## Quick Verification Commands

```bash
# Run all 39 backend unit & integration tests
python -m unittest discover -s backend/tests -v

# Validate and build AWS SAM Lambda artifacts (no Docker required)
cd backend && sam validate && sam build

# Build production frontend bundle
cd frontend && npm ci && npm run build
```

---

## Build Phases

- [x] **Phase 0:** Environment Check, AWS Cost Guardrails & Monorepo Setup
- [x] **Phase 1:** Data Foundation, Curated North India Corridors, Open-Meteo & RailRadar Adapter
- [x] **Phase 2:** Real-Data Quantile GBDT Delay Predictor (`v2.0`) & Backup Route Recommender
- [x] **Phase 3:** Serverless AWS Backend (`SAM` + `Lambda` + `DynamoDB` + `EventBridge` + `SNS`)
- [x] **Phase 4:** Traveler-First Light Winter Web App (`React + Vite + Tailwind`, Domino Chain, `EN/हिंदी`, Voice Assist)
- [x] **Phase 5:** AWS Strands Agents + Amazon Bedrock Grounded Travel Advisor & Production Security Hardening
- [x] **Phase 6:** Live AWS Redeploy (`LIVE` mode), AWS Amplify Hosting, End-to-End Verification & Demo Walkthrough
