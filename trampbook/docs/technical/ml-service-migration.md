# Technical Design Document: ML Service Migration

> **Status:** Draft  
> **Author:** Hermes Agent (sr-engineer profile)  
> **Date:** 2026-07-26  
> **Project:** IBEW Tramp Guide (Trampbook)  
> **Migration Branch:** `refactor/ibew-tramp-guide`

---

## 1. Executive Summary

Migrate Journeyman-Jobs' two Python ML pipelines — a spaCy NER extractor for structured job-field parsing and an SVM classifier for URL categorization — into a single Python sidecar microservice that Trampbook's Node.js/Express server calls over HTTP.

The new service, `ml-sidecar`, wraps both models in a FastAPI application, loads them once at startup, exposes a lean API, and runs as a Docker container alongside the existing Node.js server on the same deployment host. Trampbook's `generic.ts` adapter and scraper pipeline call the sidecar as a fallback when its Cheerio-based regex parsing yields low-confidence results, and the URL classifier replaces the current heuristic board-type detection.

---

## 2. Current Architecture (v3)

### 2.1 SpaCy NER Pipeline
- **Location:** `ml_webcrawler/scripts/scraper.py`
- **Model:** Custom-trained `en_core_web_trf` (RoBERTa-based transformer pipeline) with 22 custom NER labels
- **Labels extracted:** COMPANY, DATE_POSTED, CLASSIFICATION, NUMBER_OF_JOBS, LOCATION, HOURS, START_DATE, WAGE, START_TIME, SUB, QUALIFICATIONS, AGREEMENT, JOB_TITLE, DESCRIPTION, SHIFT, CALL_TYPE, JOBS_REQUESTED, WORK_TYPE, JOB_NUMBER, NOTES, CERTIFICATIONS
- **Pipeline components:** transformer → tagger → parser → attribute_ruler → lemmatizer → ner
- **Load pattern:** `spacy.load("models/spacy_model")` on each invocation
- **Preprocessing:** BeautifulSoup HTML extraction → body text → spaCy doc → entity extraction

### 2.2 SVM URL Classifier
- **Location:** `ml_url_identifier/model_training.py` + `scripts/final_url_classifier.py`
- **Model:** `SVC(kernel='linear', probability=True)` trained on spaCy `en_core_web_md` vectors
- **Alternate variant:** LogisticRegression + TF-IDF on URL path features
- **Training data:** Parquet from `DataPipeline.process_to_training_data()`, manual feedback data
- **Serialization:** joblib (`.joblib` files)

### 2.3 Data Pipeline (v3)
- `CrawledDataSchema` (Pydantic model): url, html, text_content, metadata, classification_label
- `DataPipeline`: JSON ingestion → validation → train/test split → Parquet output
- Batch-oriented: process URLs from JSON list → extract → store → train

### 2.4 Dependencies
```
spacy (en_core_web_trf + en_core_web_md)
scikit-learn
joblib
python-dotenv
beautifulsoup4
requests
```

---

## 3. Target Architecture (Trampbook)

```
┌──────────────────────────────────────────────────────┐
│                  Docker Host                          │
│                                                       │
│  ┌────────────────────┐    ┌──────────────────────┐  │
│  │  node-server        │    │  ml-sidecar          │  │
│  │  (Express + tRPC)   │───▶│  (FastAPI)           │  │
│  │                     │    │                      │  │
│  │  GenericAdapter     │    │  POST /extract       │  │
│  │  ↓ Cheerio parse    │    │  POST /classify-url  │  │
│  │  ↓ ML fallback      │    │  GET  /health        │  │
│  │                     │    │  GET  /metrics       │  │
│  └────────────────────┘    └──────────────────────┘  │
│                                                       │
│  ┌────────────────────┐    ┌──────────────────────┐  │
│  │  MySQL (Drizzle)   │    │  Shared Volume       │  │
│  │  postings + scrape  │    │  (model artifacts)   │  │
│  └────────────────────┘    └──────────────────────┘  │
└──────────────────────────────────────────────────────┘
```

### 3.1 Deployment Principle
Both containers run on the **same deployment server** (no external service mesh). The Node.js server calls the sidecar via `http://ml-sidecar:8000` on the internal Docker network. No BrightData proxy in the critical path — the sidecar only sees text that has already been fetched and pre-processed by the Node.js scraper.

---

## 4. Service Design: `ml-sidecar`

### 4.1 Framework & Runtime
| Aspect | Choice |
|---|---|
| Framework | **FastAPI** (async-native, automatic OpenAPI docs, Pydantic integration) |
| Server | **Uvicorn** (ASGI, production-grade) |
| Python | **3.11+** (match v3, ensure spaCy+transformer support) |
| Model loading | Lazy initialization at startup via `@app.on_event("startup")` |

### 4.2 Model Loading Strategy
```python
# pseudocode
class ModelManager:
    def __init__(self):
        self.spacy_nlp: Optional[spacy.Language] = None
        self.url_classifier: Optional[Pipeline] = None
        self.url_vectorizer: Optional[TfidfVectorizer] = None
        self._loaded = False

    async def load(self):
        # 1. Load spaCy NER model
        self.spacy_nlp = spacy.load(SPACY_MODEL_PATH)

        # 2. Load SVM/LogisticRegression URL classifier
        with open(URL_CLASSIFIER_PATH, "rb") as f:
            self.url_classifier = joblib.load(f)

        # 3. Load vectorizer vocabulary if TF-IDF variant
        if URL_VECTORIZER_PATH.exists():
            with open(URL_VECTORIZER_PATH, "rb") as f:
                self.url_vectorizer = joblib.load(f)

        self._loaded = True
```

- Models are loaded once on container startup and cached in memory for the lifetime of the process.
- `SPACY_MODEL_PATH` and `URL_CLASSIFIER_PATH` are injected via environment variables (not hard-coded).
- The spaCy model (~700 MB with transformer weights) pins ~1.2 GB RSS. The URL classifier is negligible (~50 KB).
- On `load()` failure, the service starts in degraded mode — health check returns `200` but with `"models_loaded": false`. Downstream callers check this flag.

### 4.3 Directory Structure
```
services/ml-sidecar/
├── Dockerfile
├── pyproject.toml
├── requirements.txt
├── .env.example
├── app/
│   ├── __init__.py
│   ├── main.py              # FastAPI app factory, startup events
│   ├── config.py            # Pydantic Settings (env vars)
│   ├── models/
│   │   ├── __init__.py
│   │   ├── manager.py       # ModelManager (load, unload, get)
│   │   ├── schemas.py       # Request/response Pydantic models
│   │   └── extractors.py    # NER entity mapping + post-processing
│   ├── routers/
│   │   ├── __init__.py
│   │   ├── extract.py       # POST /extract
│   │   ├── classify.py      # POST /classify-url
│   │   └── health.py        # GET /health, GET /metrics
│   └── utils/
│       ├── __init__.py
│       └── caching.py       # LRU cache for NER results
└── tests/
    ├── test_extract.py
    ├── test_classify.py
    └── test_health.py
```

---

## 5. API Contract

### 5.1 `POST /extract`

Extract structured job fields from raw HTML text using the spaCy NER model.

**Request:**
```json
{
  "html": "<html>...full HTML page...</html>",
  "text": "optional pre-extracted plain text (skip HTML parsing)",
  "options": {
    "include_raw_entities": false,
    "confidence_threshold": 0.5
  }
}
```

**Response (200):**
```json
{
  "success": true,
  "extracted": {
    "company": "M.J. Electric",
    "classification": "Journeyman Lineman",
    "location": "Lansing, MI",
    "wage": "$48.50/hr",
    "hours": "5x10s",
    "start_date": "2026-08-01",
    "start_time": "7:00 AM",
    "shift": "Day",
    "number_of_jobs": 3,
    "job_number": "24-078",
    "call_type": "Out-of-Town",
    "agreement": "Outside Line Construction",
    "sub": "N/A",
    "qualifications": ["CDL-A", "OSHA 10"],
    "certifications": ["JW", "CPR"],
    "notes": ["Per diem after 60 miles"],
    "title": "Journeyman Lineman — M.J. Electric",
    "description": "...",
    "work_type": "Distribution",
    "worksite": "Lansing Service Center",
    "date_posted": "2026-07-20",
    "request_date": "2026-07-19",
    "hourly_wage": "$48.50",
    "benefits": "Full package"
  },
  "entities": [
    {"text": "M.J. Electric", "label": "COMPANY", "start": 10, "end": 22, "confidence": 0.97}
  ],
  "model": "en_core_web_trf",
  "processing_ms": 145
}
```

**Response (4xx — validation error):**
```json
{
  "success": false,
  "error": "Invalid input: 'html' and 'text' cannot both be empty",
  "code": "INVALID_INPUT"
}
```

**Response (503 — model not loaded):**
```json
{
  "success": false,
  "error": "NER model not loaded — service in degraded mode",
  "code": "MODEL_UNAVAILABLE"
}
```

### 5.2 `POST /classify-url`

Classify a URL into a job-board category (or determine if it's non-job content).

**Request:**
```json
{
  "url": "https://ibew17.org/job-calls/",
  "text": "optional page text for content-based classification",
  "options": {
    "return_proba": false
  }
}
```

**Response (200):**
```json
{
  "success": true,
  "url": "https://ibew17.org/job-calls/",
  "category": "job_board",
  "confidence": 0.94,
  "probabilities": null,
  "model": "linear_svc_spacy",
  "processing_ms": 32
}
```

**Category values:** `"job_board"`, `"news"`, `"about"`, `"contact"`, `"member_resources"`, `"non_job"`, `"auth_wall"`, `"unknown"`

### 5.3 `GET /health`

**Response (200 — healthy):**
```json
{
  "status": "healthy",
  "models_loaded": true,
  "spacy_model": "en_core_web_trf",
  "url_classifier": "linear_svc_spacy",
  "uptime_seconds": 84321,
  "cache_stats": {
    "size": 47,
    "hits": 892,
    "misses": 154
  }
}
```

**Response (200 — degraded, models not loaded):**
```json
{
  "status": "degraded",
  "models_loaded": false,
  "error": "spaCy model failed to load: file not found at /models/spacy_model",
  "uptime_seconds": 12
}
```

(The service returns 200 even in degraded mode so the orchestrator sees it as "up" and can investigate readiness via the `models_loaded` field.)

### 5.4 `GET /metrics`

Returns Prometheus-formatted metrics (see §9 — Monitoring).

---

## 6. Integration with Trampbook Scraper

### 6.1 Generic Adapter Integration (`scrapers/adapters/generic.ts`)

The `generic.ts` adapter currently uses 5 Cheerio-based parsing strategies plus heuristic signal scoring (lines 54–73 in `generic.ts`). When the signal score is `>= 2` but below a new `ML_FALLBACK_THRESHOLD` (configurable, default `4`), the adapter calls the ML sidecar as a fallback.

```
Flow:
  Fetch HTML from URL
  ↓
  Cheerio parse (5 strategies)
  ↓
  Has listings AND signal_score >= ML_FALLBACK_THRESHOLD?
    YES → return listings (Cheerio was confident enough)
    NO  → call POST /extract on ml-sidecar with HTML text
  ↓
  ml-sidecar returns structured job data
  ↓
  Merge: prefer ML-extracted fields for classification,
  contractor, location, wage; fall back to Cheerio for fields
  the ML model doesn't extract (num_positions, duration, etc.)
```

**Implementation sketch:**
```typescript
// In generic.ts adapter
async function mlFallbackExtract(
  html: string,
  config: MlSidecarConfig
): Promise<Partial<NormalizedJobListing> | null> {
  const url = `${config.baseUrl}/extract`;
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ html, options: { include_raw_entities: false } }),
      signal: AbortSignal.timeout(config.timeoutMs),
    });
    if (!response.ok) return null;
    const data = await response.json();
    if (!data.success) return null;
    return mlToNormalizedListing(data.extracted);
  } catch {
    return null; // Graceful degradation — don't blow up the scrape
  }
}
```

### 6.2 Configuration

Added to Trampbook's existing `.env`:
```env
ML_SIDECAR_URL=http://ml-sidecar:8000
ML_SIDECAR_TIMEOUT_MS=5000
ML_SIDECAR_ENABLED=true
ML_FALLBACK_THRESHOLD=4        # signal score threshold for ML fallback
ML_MIN_CONFIDENCE=0.6          # ignore ML results below this confidence
```

### 6.3 Feature Flag

A kill switch `ML_SIDECAR_ENABLED` controls all ML sidecar calls. When `false` (or when the sidecar is unreachable), the scraper falls back to pure Cheerio parsing exactly as it works today. This ensures zero regression risk during deployment.

---

## 7. Error Handling & Graceful Degradation

### 7.1 Sidecar Siding (Degradation Ladder)

| Failure Mode | Behavior |
|---|---|
| Sidecar unreachable (connection refused, DNS failure) | Skip ML call, proceed with Cheerio-only output. Log warning once per scrape cycle. |
| Sidecar returns 503 (model not loaded) | Same as unreachable — skip, use Cheerio. |
| Sidecar returns 422 (invalid input) | Log error with input hash (no PII). Proceed with Cheerio. |
| Sidecar returns 500 (internal error) | Log full error. Retry once after 500ms backoff. If still failing, skip. |
| Sidecar response > timeout | Abort the request, log timeout, proceed with Cheerio. |
| Sidecar returns low-confidence extraction | Merge only high-confidence fields, keep Cheerio values for the rest. |

### 7.2 Node.js Client Retry Wrapper

```typescript
async function callMlSidecar<T>(
  url: string,
  body: unknown,
  config: { timeout: number; maxRetries: number }
): Promise<MlResult<T> | "service_unavailable"> {
  for (let attempt = 0; attempt <= config.maxRetries; attempt++) {
    try {
      const res = await fetch(url, { /* ... */, signal: AbortSignal.timeout(config.timeout) });
      if (res.ok) return { ok: true, data: await res.json() };
      if (res.status === 422) return { ok: false, error: "invalid_input" };
    } catch (err) {
      if (attempt < config.maxRetries) await sleep(500 * Math.pow(2, attempt));
    }
  }
  return "service_unavailable";
}
```

### 7.3 Sidecar Internal Error Handling

- All routes are wrapped in a global exception handler (`@app.exception_handler`) that returns structured JSON errors (never HTML).
- Model inference is wrapped in `try/except` with per-model fallback: if the NER model fails but the URL classifier is healthy, the classifier still works.
- A watchdog timer on the spaCy `nlp()` call prevents the transformer from hanging on pathological input (fallback: re-parse with the non-transformer pipeline).
- Health check always returns 200 — the `models_loaded` field signals readiness. The Node.js server uses this for circuit-breaker logic.

---

## 8. Performance Targets

| Metric | Target | Measurement |
|---|---|---|
| POST /extract (p50) | **< 300 ms** | Structured logging + Prometheus histogram |
| POST /extract (p99) | **< 800 ms** | Same |
| POST /classify-url (p50) | **< 50 ms** | Same |
| POST /classify-url (p99) | **< 150 ms** | Same |
| Model load time | **< 15 s** (on container start) | Uptime tracking in health |
| Peak memory (RSS) | **< 1.5 GB** | Docker stats / cAdvisor |
| Concurrent requests | **< 10** (serialized per-container) | Node.js connection pooling; scale via Docker replicas |

### 8.1 Caching Strategy

An in-memory LRU cache sits in front of the spaCy NER:

| Aspect | Value |
|---|---|
| Cache type | `functools.lru_cache` wrapper (maxsize 128), keyed on SHA-256 of input text |
| TTL | None (bounded by `maxsize` — natural LRU eviction) |
| Hit/miss tracking | Decorator updates Prometheus counter `ml_cache_hits_total` / `ml_cache_misses_total` |
| Exposed via | `GET /health` returns `cache_stats` object |

**Rationale:** Multiple job boards share similar structural HTML (e.g. WorkingSystems templates). Identical pages re-scraped in a single cycle hit the cache. At ~300 ms per NER call, a 128-entry cache saves ~38 seconds per full scrape cycle when many pages share a template.

### 8.2 Connection Pooling (Node.js Side)

Use an HTTP agent with `keepAlive: true` and `maxSockets: 10` to reuse connections:
```typescript
import { Agent } from "node:http";
const mlAgent = new Agent({ keepAlive: true, maxSockets: 10, timeout: 5000 });
```

---

## 9. Monitoring

### 9.1 Structured Logging

Each request logs a JSON line with:
```json
{
  "ts": "2026-07-26T10:00:00Z",
  "level": "info",
  "logger": "ml-sidecar.extract",
  "method": "POST",
  "path": "/extract",
  "status": 200,
  "duration_ms": 145,
  "model": "en_core_web_trf",
  "input_bytes": 12400,
  "entities_found": 14,
  "cache_hit": false,
  "error": null
}
```

Logs to stdout (Docker-native). No log file rotation needed.

### 9.2 Prometheus Metrics

Exposed at `GET /metrics` via `prometheus_client`:

| Metric | Type | Labels |
|---|---|---|
| `ml_requests_total` | Counter | `endpoint`, `status` |
| `ml_request_duration_seconds` | Histogram | `endpoint` |
| `ml_entities_extracted_total` | Counter | `label` (per NER label) |
| `ml_model_load_duration_seconds` | Gauge | `model_name` |
| `ml_cache_hits_total` | Counter | — |
| `ml_cache_misses_total` | Counter | — |
| `ml_up` | Gauge (0/1) | — |

---

## 10. Security

### 10.1 No Credentials in Code
- Database credentials, API keys, and model paths are injected via environment variables.
- `.env.example` documents all variables with placeholder values; `.env` is in `.gitignore`.
- Use the same pattern as Trampbook's existing `dotenv` configuration.

### 10.2 Input Validation
- FastAPI's Pydantic models enforce schema on both the request body and query parameters.
- Request body size is limited to **1 MB** (configurable via `MAX_INPUT_SIZE` env var).
- Text is sanitized with a length cap (100k characters) before being passed to spaCy — prevents OOM on degenerate input.
- No raw HTML is ever returned in responses; the model receives only extracted plain text.

### 10.3 Rate Limiting
- A lightweight in-process rate limiter (`slowapi` or a middleware token-bucket) limits each source IP to **60 requests/minute** on `/extract` and **120 requests/minute** on `/classify-url`.
- The Node.js server is on the Docker internal network and is exempted from the rate limit (header-based or IP-based exemption).

### 10.4 Network Isolation
- The `ml-sidecar` container exposes **no public ports**. It is only reachable from other containers on the same Docker network.
- No authentication token is needed for internal Docker traffic. If the sidecar must be exposed externally in the future, add an API key via an `X-API-Key` header.

---

## 11. Deployment

### 11.1 Dockerfile

```dockerfile
FROM python:3.11-slim AS base

WORKDIR /app

# Install system dependencies for spaCy transformers
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    && rm -rf /var/lib/apt/lists/*

# Python dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Download spaCy models
RUN python -m spacy download en_core_web_trf && \
    python -m spacy download en_core_web_md

# Application code
COPY app/ app/

# Model artifacts (mounted as a volume in production)
# COPY models/ ./models/

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]
```

**Notes:**
- Single worker (`--workers 1`) because spaCy models are not fork-safe. Scale with container replicas if needed.
- The custom spaCy NER model (`spacy_model/`) is a volume mount, not baked into the image, so it can be updated without rebuilding the container.
- `en_core_web_trf` is a ~700 MB download — factor this into CI cache strategy.

### 11.2 Docker Compose Integration

```yaml
# docker-compose.yml (Trampbook root)
services:
  app:
    build: .
    ports: ["3000:3000"]
    env_file: .env
    depends_on:
      ml-sidecar:
        condition: service_healthy

  ml-sidecar:
    build: services/ml-sidecar
    expose: ["8000"]
    env_file: .env
    volumes:
      - ./services/ml-sidecar/models:/models:ro
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:8000/health"]
      interval: 30s
      timeout: 5s
      retries: 3
      start_period: 30s
```

### 11.3 Environment Variables

| Variable | Default | Description |
|---|---|---|
| `ML_SIDECAR_HOST` | `0.0.0.0` | Bind address |
| `ML_SIDECAR_PORT` | `8000` | Listen port |
| `SPACY_MODEL_PATH` | `/models/spacy_model` | Path to custom spaCy NER model |
| `URL_CLASSIFIER_PATH` | `/models/url_classifier.joblib` | Path to URL classifier |
| `URL_VECTORIZER_PATH` | `/models/url_vectorizer.joblib` | Path to TF-IDF vectorizer (if used) |
| `LOG_LEVEL` | `info` | Python logging level |
| `MAX_INPUT_SIZE` | `1048576` | Max request body in bytes (1 MB) |
| `CACHE_MAXSIZE` | `128` | LRU cache max entries |
| `METRICS_ENABLED` | `true` | Expose /metrics endpoint |

### 11.4 CI/CD (Same Pipeline as Trampbook)

- Image is built and pushed alongside the Node.js app during the existing CI workflow.
- Model artifacts are **not** in the image — they live on a named Docker volume or S3-backed persistent disk mounted at `/models/`.
- Model updates trigger a `docker compose up -d --no-deps ml-sidecar` to restart only the sidecar.

---

## 12. Migration Steps

### Phase 1: Scaffold (Week 1)

| # | Step | Detail |
|---|---|---|
| 1.1 | Create `services/ml-sidecar/` in trampbook repo | Directory structure as defined in §4.3 |
| 1.2 | Write `pyproject.toml` + `requirements.txt` | Pin spaCy 3.8.x, scikit-learn 1.x, FastAPI, uvicorn, pydantic-settings, prometheus-client, joblib |
| 1.3 | Copy custom spaCy NER model to `services/ml-sidecar/models/` | Copy from v3 `ml_webcrawler/models/spacy_model/` |
| 1.4 | Copy URL classifier + vectorizer | Copy `.joblib` files from v3 `ml_url_identifier/models/` |
| 1.5 | Write FastAPI app factory with `ModelManager` | Startup loading, env-driven paths |
| 1.6 | Implement `POST /extract` | Port `scraper.py` logic: HTML/plaintext → spaCy doc → entity extraction → field mapping |
| 1.7 | Implement `POST /classify-url` | Port URL classifier: URL features + text features → prediction |
| 1.8 | Implement `GET /health` | Status, model loaded flags, uptime, cache stats |
| 1.9 | Write unit tests | Cover extraction for each NER label, classification for each category, health endpoint |

### Phase 2: Integrate (Week 2)

| # | Step | Detail |
|---|---|---|
| 2.1 | Write Node.js ML client wrapper | `server/ml/client.ts` — fetch wrapper with retry, timeout, fallback |
| 2.2 | Add config/env vars to Trampbook | `ML_SIDECAR_URL`, `ML_SIDECAR_TIMEOUT_MS`, `ML_SIDECAR_ENABLED`, `ML_FALLBACK_THRESHOLD` |
| 2.3 | Modify `generic.ts` adapter | Add ML fallback call after Cheerio signal scoring (see §6.1) |
| 2.4 | Integrate URL classifier into `detectSiteType()` | Call `POST /classify-url` as additional signal when URL heuristics are ambiguous |
| 2.5 | Write Dockerfile + integration test | `docker-compose up` smoke test with canned HTML |
| 2.6 | Add health check dependency to docker-compose | Node.js waits for `ml-sidecar` healthy before starting |

### Phase 3: Validate (Week 3)

| # | Step | Detail |
|---|---|---|
| 3.1 | Frozen-HTML gold drafting | Run the same pages through: (a) Cheerio-only, (b) ML-only, (c) hybrid. Compare against hand-labeled gold set. |
| 3.2 | Performance benchmark | Run scrape cycle on a copy of production data, measure p50/p99 with and without ML sidecar |
| 3.3 | Tune `ML_FALLBACK_THRESHOLD` | Adjust threshold to maximize field coverage without degrading scrape speed |
| 3.4 | Tune cache size | Run with empty cache, then 128-entry cache; compare load on spaCy |
| 3.5 | Stress test | Hammer `/extract` with concurrent requests, verify graceful degradation and memory stability |

### Phase 4: Ship (Week 3–4)

| # | Step | Detail |
|---|---|---|
| 4.1 | Merge to `refactor/ibew-tramp-guide` branch | Code review, squashed commit |
| 4.2 | Deploy to staging | `docker compose up` on staging server with env `ML_SIDECAR_ENABLED=true` but `ML_FALLBACK_THRESHOLD=10` (essentially disabled) |
| 4.3 | Monitor metrics | Check logs, Prometheus dashboards for ML calls |
| 4.4 | Gradually lower threshold | `ML_FALLBACK_THRESHOLD` from 10 → 6 → 4 over 3 days, monitoring scrape quality |
| 4.5 | Production deployment | Same gradual rollout on production |

---

## 13. Open Questions & Edge Cases

### 13.1 Open Questions

| # | Question | Decision Needed |
|---|---|---|
| Q1 | Should the spaCy model be retrained on Trampbook's actual scraped data before go-live? | The v3 model was trained on NECA/IBEW job board data; if Trampbook scrapes different sites, accuracy may drop. **Recommendation:** Run gold-draft eval first (§12 Phase 3), then decide. |
| Q2 | Should we port the RLHF feedback loop (v3 `url_rhlf.py`) to the new service? | The v3 RLHF was experimental and had low data volume. **Recommendation:** Skip for v1. Add a `POST /feedback` endpoint in a follow-up if needed. |
| Q3 | Model versioning strategy — how to roll back? | Use named Docker volumes for model artifacts. Keep the previous model at `/models/spacy_model_v1/`. The env var `SPACY_MODEL_PATH` can be changed without a rebuild. |
| Q4 | Should the sidecar serve multiple replicas? | With 1 worker per container, scale via Docker Compose replicas or Kubernetes. For now, 1 replica is sufficient — scrape cycles are sequential per local. |

### 13.2 Edge Cases

| # | Case | Handling |
|---|---|---|
| EC1 | **Empty HTML / blank text** | Return `INVALID_INPUT` (422) — the caller should not have sent a blank page. The Node.js wrapper checks `text.length > 0` before calling. |
| EC2 | **Malicious HTML (XSS attempts)** | FastAPI/Pydantic validation limits input size. The spaCy pipeline treats HTML as plain text (removed by BeautifulSoup pre-processing in v3; in the sidecar we strip tags with `BeautifulSoup(text, 'html.parser').get_text()`). No HTML is returned. |
| EC3 | **Very short input (< 10 chars)** | Return empty extraction object — no entities to find. Not an error. |
| EC4 | **Non-English text** | The spaCy model is English-only (`en_core_web_trf`). Non-English text produces fewer/fewer-quality entities. Log a warning if entity count is 0 for input > 500 chars. Not an error. |
| EC5 | **Model file corruption on disk** | The startup loading fails, `models_loaded` is `false`, health returns degraded. The Node.js server skips ML calls. No crash. |
| EC6 | **Both Cheerio and ML return empty** | `generic.ts` returns `{ listings: [], empty: true }` — the same behavior as today. The scrape cycle continues to the next board. |
| EC7 | **Duplicate postings** | The ML extractor may yield a listing that closely matches a Cheerio listing. Merging logic in `mlToNormalizedListing()` deduplicates by contractor + classification + location within the same board. |
| EC8 | **Sidecar goes down mid-scrape** | The Node.js client's per-request timeout + retry handles this. If the entire sidecar crashes, Docker's `restart: unless-stopped` policy restarts it. During downtime, all boards fall back to Cheerio-only parsing. |
| EC9 | **spaCy OOM on large inputs** | Input capped at 100k characters (configurable). If spaCy still OOMs, the OS kills the process → Docker restart → container comes back within ~20 seconds. |

---

## 14. Rollback Plan

1. **Set `ML_SIDECAR_ENABLED=false`** in the `.env` file and restart the Node.js container. This immediately reverts to the current Cheerio-only scraping with zero code changes.
2. If the sidecar image is broken, revert the `docker-compose.yml` to remove the `ml-sidecar` service and comment out the dependency in the `app` service.
3. Model artifacts can be rolled back by re-mounting the previous version's volume path.

No database migrations are required for this change. The scraped data schema (`NormalizedJobListing`) is unchanged.

---

## 15. Appendices

### A. NER Label Mapping (v3 → Trampbook `NormalizedJobListing`)

| v3 spaCy Label | v3 Field | Trampbook Field | Notes |
|---|---|---|---|
| COMPANY | `company` | `contractor` | Direct map |
| CLASSIFICATION | `classification` | `classification` | Direct map |
| LOCATION | `location` | `location` | Direct map |
| WAGE | `wage` / `hourly_wage` | `wage` | v3 has both fields; map to `wage` |
| HOURS | `hours` | `schedule` | Semantic merge |
| START_DATE | `start_date` | `start_date` | Direct map |
| START_TIME | `start_time` | `report_time` | Semantic map |
| NUMBER_OF_JOBS | `number_of_jobs` | `num_positions` | Direct map |
| JOB_TITLE | `title` | `job_title` | Direct map |
| SHIFT | `shift` | `schedule` | Append to schedule |
| CALL_TYPE | `call_type` | `work_type` | Semantic map |
| DATE_POSTED | `date_posted` | `post_date` | Direct map |
| QUALIFICATIONS | `qualifications[]` | `requirements` | Join array to string |
| CERTIFICATIONS | `certifications[]` | `requirements` | Append to requirements |
| AGREEMENT | `agreement` | (not mapped) | Store in `raw_description` |
| SUB | `sub` | (not mapped) | Store in `raw_description` |
| NOTES | `notes[]` | `raw_description` | Concatenate |
| DESCRIPTION | `description` | `raw_description` | Primary content |
| JOB_NUMBER | `job_number` | `external_id` | Direct map |
| WORK_TYPE | `work_type` | `work_type` | Direct map |
| JOBS_REQUESTED | `jobs_requested` | (not mapped) | Merged into `num_positions` |
| BENEFITS | `benefits` | `benefits` | Direct map |

### B. Training Data Format (for future retraining)

```json
{
  "text": "Journeyman Lineman needed for M.J. Electric in Lansing, MI. $48.50/hr, 5x10s. CDL-A required.",
  "entities": [
    {"start": 0, "end": 17, "label": "CLASSIFICATION"},
    {"start": 31, "end": 44, "label": "COMPANY"},
    {"start": 48, "end": 53, "label": "GPE"},
    {"start": 55, "end": 64, "label": "WAGE"},
    {"start": 66, "end": 71, "label": "HOURS"},
    {"start": 82, "end": 88, "label": "QUALIFICATIONS"}
  ]
}
```

### C. Health Check State Machine

```
                   ┌──────────────┐
                   │  STARTING    │  Container boot, models loading
                   └──────┬───────┘
                          │ models loaded?
                     ┌────┴────┐
                     ▼         ▼
             ┌────────────┐  ┌────────────┐
             │  HEALTHY   │  │  DEGRADED  │  Models failed to load
             │ loaded: T  │  │ loaded: F  │
             └──────┬─────┘  └──────┬─────┘
                    │               │
                    │ retry (cron)  │
                    └──────┬────────┘
                           │
                      ┌────┴────┐
                      │ STARTING│ (model file replaced on disk → Docker restart)
                      └─────────┘
```