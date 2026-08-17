# IBEW Scraper Bake-Off Rubric (FROZEN)

**Status:** FROZEN for bake-off  
**Lane A canonical schema:** `shared/jobListingSchema.ts`  
**Lane B canonical schema:** `scripts/enrichment/EXTRACTION_SCHEMA.md`  
**Do not edit after criteria_hash freeze without Gatekeeper reset of both tracks.**

---

## 0. Sentinel conventions (LOCKED)

### Lane A — Job listings (`NormalizedJobListing`)

| Type | Missing / unextractable | FORBIDDEN |
|------|-------------------------|-----------|
| Text | `""` (empty string) | `null`, `undefined`, `"N/A"`, `"TBD"`, `"Unknown"`, `"—"`, whitespace-only |
| Number | `0` | `null` |
| Boolean | `false` | `null` |
| Array | `[]` | `null` |

- `is_active` default when visible on board: `true`
- Timestamps (`scraped_at`, `created_at`): ISO-8601 with **America/New_York** offset
- `post_date`: prefer `YYYY-MM-DD`; raw text fallback allowed
- Dedup identity: `buildDedupKey()` — **wage is NOT in the key**

**SOP conflict resolution:** Wiki / Tramp Guide may use `"N/A"` for Firestore/unified schema (Lane C export only). For PWA bake-off and winners, **Lane A always wins** (`""` / `0` / `false`). Mapping: `"N/A"` → `""` on import to Lane A; `""` → `"N/A"` only on export to Lane C.

### Lane B — Hall enrichment

- Only fill keys currently empty / in `missing[]`
- Omit unknown keys; note blockers in `notes`
- Prefer absolute `https://` URLs
- Object shape: `{ localNumber, updates, sources, confidence, notes }`

---

## 1. Dimensions (0–10 each) → weighted composite 0–100

| ID | Dimension | Weight | Measures | Automation |
|----|-----------|--------|----------|------------|
| D1 | Schema Compliance | **25%** | `validateJobListing` pass rate; empty-convention; types; sorted JSONL hygiene | auto |
| D2 | Accuracy / Fidelity | **20%** | Field P/R vs gold; hallucination penalty | auto + spot |
| D3 | Completeness / Coverage | **15%** | Listing recall vs gold; IMPORTANT field fill rate | auto |
| D4 | Performance | **10%** | wall-clock, p50/p95 latency, listings/sec | auto |
| D5 | Efficiency | **5%** | HTTP count, bytes, retries, Tavily credits, RAM | auto |
| D6 | Robustness | **10%** | 403/5xx/empty/auth/timeout handling; no hangs | auto |
| D7 | Complexity / Maintainability | **10%** | Lower complexity higher score if accuracy held; LOC, coupling, reuse | semi |
| D8 | Operational Hygiene | **5%** | UA, rate limit, logging, idempotency, dedup stability | auto/manual |

```
composite = 10 * (0.25*D1 + 0.20*D2 + 0.15*D3 + 0.10*D4 + 0.05*D5 + 0.10*D6 + 0.10*D7 + 0.05*D8)
# each Di in 0..10 → composite in 0..100
```

---

## 2. Letter grades

| Grade | Composite | Meaning |
|-------|-----------|---------|
| A | 90–100 | Production default candidate |
| B | 80–89 | Acceptable; minor gaps |
| C | 70–79 | Usable with supervision |
| D | 60–69 | Weak; only if no alternative |
| F | <60 | Fail track for that unit |

---

## 3. Hard gates (cannot win bake-off if any fail)

| Gate | Fail condition |
|------|----------------|
| HG-ACC | D2 < 6.0 |
| HG-SCH | D1 < 7.0 |
| HG-ROB | D6 < 5.0 OR unhandled exception rate > 5% |
| HG-FAB | ≥1 fabricated listing with no source support |
| HG-PERF | p95 board latency > 120s without documented proxy need |

---

## 4. Scoring bands

### D1 — Schema Compliance (25%)

| Score | Criteria |
|-------|----------|
| 0 | Not parseable JSON; nulls where sentinels required |
| 1 | Fails `validateJobListing()` on >50% of listings |
| 2 | Fails validation 30–50%; null/undefined in CRITICAL fields |
| 3 | Fails validation 15–30%; uses `"N/A"` instead of `""` |
| 4 | Fails validation 5–15%; mostly correct sentinels |
| 5 | Passes `validateJobListing()` for all; minor sentinel inconsistencies |
| 6 | All sentinels correct; key ordering inconsistent |
| 7 | All sentinels correct; deterministic key ordering; valid JSONL |
| 8 | + dedup_hash correctly computed (sidecar or field) |
| 9 | + SQLite export compatible; full format matrix |
| 10 | Perfect compliance; automated regression suite green |

**Master sketch (also valid):** 0 = majority invalid · 5 = 90% valid but N/A/null leaks · 7 = 98% valid empty-convention · 10 = 100% valid + stable key order + dedup_hash present.

### D2 — Accuracy / Fidelity (20%)

| Score | Criteria (vs gold after identity match) |
|-------|----------------------------------------|
| 0 | >70% CRITICAL fields incorrect or missing |
| 1 | 60–70% CRITICAL wrong |
| 2 | 50–60% CRITICAL wrong |
| 3 | 30–50% CRITICAL wrong |
| 4 | 20–30% CRITICAL wrong; IMPORTANT avg <60% |
| 5 | 15–20% CRITICAL wrong; IMPORTANT avg 60–75% |
| 6 | 10–15% CRITICAL wrong; IMPORTANT avg 75–85% |
| 7 | 5–10% CRITICAL wrong; IMPORTANT avg 85–90% |
| 8 | <5% CRITICAL wrong; IMPORTANT avg 90–95% |
| 9 | <2% CRITICAL wrong; IMPORTANT >95%; OPTIONAL >70% |
| 10 | 0% CRITICAL wrong; fields match gold (fuzzy date OK) |

**Algorithm notes:**
- Identity match via `buildDedupKey()` or fuzzy contractor+class+location
- Listing-level identity F1 weighted 40%; field micro-F1 60%
- Hallucinated field value: −0.5 per incident (capped)

### D3 — Completeness (15%)

| Score | Criteria |
|-------|----------|
| 0 | 0 listings from board known to have listings |
| 1 | <10% of expected count |
| 2 | 10–20% |
| 3 | 20–35% |
| 4 | 35–50% |
| 5 | 50–65% |
| 6 | 65–75% |
| 7 | 75–85% |
| 8 | 85–92% |
| 9 | 92–98% |
| 10 | ≥98% (1–2 listing tolerance for dynamic boards) |

**Formula:** `0.5 * listing_recall + 0.5 * mean(IMPORTANT fields non-empty | listing in intersection)` mapped to 0–10 bands above when discrete scoring preferred.

### D4 — Performance (10%)

| Score | Per-board wall-clock (concurrency=1 fairness) |
|-------|-----------------------------------------------|
| 0 | Timeout >60s or never completes |
| 1 | 45–60s |
| 2 | 35–45s |
| 3 | 30–35s |
| 4 | 25–30s |
| 5 | 20–25s |
| 6 | 15–20s |
| 7 | 10–15s |
| 8 | 5–10s |
| 9 | 3–5s |
| 10 | <3s |

**Master alt bands (live stress):** 10 if p95 < 3s · 8 <8s · 6 <20s · 4 <45s · 2 <90s · 0 else. Empty boards scored on time-to-correct-empty.

### D5 — Efficiency (5%)

- Penalize >3 fetches/board for static platforms
- Credit burn per board for hybrid (Tavily map/extract)
- Memory peak vs threshold
- Credit robots/cache/ETag when demonstrated

| Score sketch | Criteria |
|--------------|----------|
| 0–2 | >5 HTTP/board, no rate limit, wasteful |
| 3–4 | 3–5 requests; basic rate limiting |
| 5–6 | 2–3 requests; retry+backoff |
| 7–8 | ~1 necessary request; smart retry |
| 9–10 | 1 request + conditional caching; robots/ETag respect |

### D6 — Robustness (10%)

| Score | Criteria |
|-------|----------|
| 0 | Unhandled exceptions on >50%; process crashes |
| 1 | Unhandled on 30–50% |
| 2 | Unhandled on 20–30% |
| 3 | Unhandled on 10–20%; basic try/catch |
| 4 | Unhandled on 5–10%; error in ScrapeResult |
| 5 | Unhandled on 3–5%; HTTP errors handled |
| 6 | Unhandled on 1–3%; auth-walls flagged (`authWalled: true`) |
| 7 | Unhandled <1%; graceful empty-board (empty ≠ error) |
| 8 | Zero unhandled; all paths return structured result |
| 9 | + diagnostic logging every failure mode |
| 10 | + exponential backoff; circuit breaker; never hangs |

### D7 — Complexity / Maintainability (10%)

Lower is better → invert:

| Score sketch | Criteria |
|--------------|----------|
| 0–2 | >1000 LOC unit; duplicated families; no docs |
| 3–4 | 500–1000 LOC; some duplication |
| 5–6 | 200–500 LOC; shared utils |
| 7–8 | <200 LOC/adapter; JSDoc; single responsibility |
| 9–10 | Plugin architecture; hot-swappable; isolated tests |

`base 10 − log-scaled LOC penalties − duplicate parser families + reuse bonuses`.

### D8 — Operational Hygiene (5%)

| Score sketch | Criteria |
|--------------|----------|
| 0–2 | No logging; undirected output |
| 3–4 | console only |
| 5–6 | Timestamped logs; structured dirs |
| 7–8 | JSON logs; `errors.jsonl`; `metrics.json` |
| 9–10 | Full telemetry: per-board timing, retries, HTTP histogram |

Also: identifiable UA (legacy reference: `IBEWJobBoardBot/1.0`), ≥1s delay, retries with backoff, no secret logging.

---

## 5. Lane A field severity

### CRITICAL (must be present & valid for a “real” listing)

- `source_local` (1–99999)
- `source_url` (`http://` or `https://`)
- `scraped_at` (parseable ISO-8601, not future)
- `created_at` (parseable ISO-8601)
- At least one of: `contractor`, `classification`, `job_title`, `raw_description` (anti-empty-row)

### IMPORTANT (accuracy scored vs gold)

`job_title`, `classification`, `contractor`, `location`, `wage`, `benefits`, `post_date`, `num_positions`, `duration`, `raw_description`, `is_active`

### OPTIONAL (bonus completeness)

`requirements`, `referral_info`, `schedule`, `start_date`, `report_time`, `short_call`, `work_type`, `incentives`, `external_id`

### Canonical classifications (preferred)

`Journeyman Lineman`, `Operator`, `Groundman`, `Apprentice Lineman`, `Equipment Operator`, `Cable Splicer`, `Substation Technician`, `Traffic Signal Technician`, `Tree Trimmer`, `Foreman`, `General Foreman`, `Superintendent`, `Other`

### Dedup key

SHA-256 hex of:

```
norm(source_local)|normUrl(source_url)|norm(job_title)|norm(contractor)|norm(location)|norm(post_date)|norm(classification)
```

Implementation: `buildDedupKey()` in `shared/jobListingSchema.ts`. **Wage intentionally excluded.**

---

## 6. Anti-criteria (automatic fail / discard)

- Login/password walls mistaken as jobs
- IBEW National Construction Jobs Board attributed as a single local’s exclusive board without disclaimer
- Facebook / ActionNetwork / NepConnect credential walls treated as successful boards
- Duplicate spam from generic “every heading is a job” parsers
- Any listing with `source_url` not matching the board under test (hallucinated URL)
- `members_only` boards in competitive public scoring (tag `authWalled: true` and exclude)

---

## 7. Fabrication detection (`compare_eval.py`)

- External URL host not in board registrable domain (except known CDN)
- Contractor string not substring of raw HTML (normalized)
- `listing_count > 3 × gold_count` without justification
- Identical `raw_description` across different locals in one run
- Listing in output but not in gold AND not supported by frozen HTML → FABRICATED  
  - Any fabrication = WARNING; **≥1 with no source support fails HG-FAB**

---

## 8. Lane B rubric (parallel leaderboard — not mixed into job JSONL)

| Dimension | Weight |
|-----------|--------|
| Field correctness | 30% |
| Source quality | 20% |
| Missing-only discipline | 20% |
| Confidence calibration | 10% |
| Efficiency / credits | 10% |
| Robustness | 10% |

---

## 9. Dual evaluation modes

1. **frozen_html** — both tracks read same HTML under `eval/gold/html/`; hybrid may skip map. **Required for D2 fairness.**
2. **live** — end-to-end latency / robustness / credits. Same concurrency caps.

Canonical run paths (master wins over annex aliases):

- `eval/runs/baseline/<unit>/<run_id>/`
- `eval/runs/hybrid/<unit>/<run_id>/`

Each run dir: `listings.jsonl`, `metrics.json`, `errors.jsonl`, `grade.json`, `raw/`, `manifest.json` (with `criteria_hash`).

---

## 10. grade.json template

```json
{
  "criteria_hash": "sha256:...",
  "system": "baseline|hybrid",
  "unit_id": "adapter:unionactive",
  "run_id": "2026-07-22T12-00-00Z",
  "mode": "frozen_html|live",
  "scores": {
    "D1_schema": 0,
    "D2_accuracy": 0,
    "D3_completeness": 0,
    "D4_performance": 0,
    "D5_efficiency": 0,
    "D6_robustness": 0,
    "D7_complexity": 0,
    "D8_hygiene": 0,
    "composite": 0,
    "letter": "F"
  },
  "hard_gates": {
    "HG-ACC": "PASS|FAIL",
    "HG-SCH": "PASS|FAIL",
    "HG-ROB": "PASS|FAIL",
    "HG-FAB": "PASS|FAIL",
    "HG-PERF": "PASS|FAIL"
  },
  "per_board": [],
  "aggregate": {},
  "grader_id": "agent:...",
  "notes": ""
}
```

---

## 11. Keep-best rules (summary)

- Winner per board/unit must pass all hard gates
- Prefer higher composite; break ties on D2 then D1 then D3
- Provenance required on every winners row
- Zero fabrications on `output/winners/`

---

## 12. Public eval scope

- Competitive scoring: public / semi_public / public_readonly only
- Auth-walled: record skip, do not score as zero recall
- IBEW National (50) multipoint boards: out of per-local P0 scoring
- Facebook / members_only / credential boards: classification-accuracy only
