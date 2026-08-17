# 🦾 MASTER SWARM INSTRUCTION: IBEW SCRAPER EVALUATION, HYBRID REPLACEMENT, & MULTI-TARGET EXTRACTION PROGRAM

**ATTENTION ALL SWARM WORKERS:** You are being dispatched to carry out the full-scale evaluation, hybrid replacement, and data extraction program for IBEW local union websites across all 244+ cataloged boards.

---

## 🎯 PROGRAM OBJECTIVE & SCOPE

You will systematically:

1. **Evaluate** legacy scrapers (`scrapers/adapters/`, `server/jobCallsScraper.ts`, `scripts/enrichment/`, `scripts/*.mjs|ts`).
2. **Build** unified replacement scripts utilizing the **Tavily + Crawl4AI Hybrid Pipeline** (Map → Identify → Extract).
3. **Extract 5 CRITICAL DATA LANES** across all IBEW locals:
   - 📌 **Job Listings** (Calls, wages, hours, locations, contractors, per diem)
   - 📑 **CBA Documents & URLs** (Collective Bargaining Agreements, wage sheets, PDF links)
   - ✍️ **Sign / Re-sign URLs & Procedures** (Book 1 & Book 2 signing rules, re-sign calendar windows, online forms)
   - 📜 **Policies & Procedures URLs** (Referral policies, dispatch rules, outside agreements, daybook info)
   - 🏢 **Local Hall Info** (Physical address, dispatch phone, email, official website, recorded job lines)
4. **Grade & Bake-Off** baseline scrapers vs. hybrid replacements using the standardized 0–100 composite rubric.
5. **Keep the Best Results** (highest accuracy, zero hallucinated data) and output normalized JSONL/JSON artifacts with complete provenance.

---

## 📚 MANDATORY READING ORDER BEFORE ANY TASK

Every worker MUST read files in this exact sequence before touching code:

1. **Master Execution Plan:**
   `D:\jl-trampbook\.hermes\plans\2026-07-22_114026-scrape-eval-hybrid-replace-swarm.md`
   *(Read Section 0 Non-Negotiables, Section 1 Criteria Charter, Section 8 Gates, and Section 16 Briefing)*
2. **Job Listing Schema Spec (Lane A):**
   `D:\jl-trampbook\shared\jobListingSchema.ts`
   *(Focus on `NormalizedJobListing`, empty-string `""` convention, Eastern TZ ISO-8601, and `buildDedupKey()`)*
3. **Hall Enrichment & Policy Schema (Lane B):**
   `D:\jl-trampbook\scripts\enrichment\EXTRACTION_SCHEMA.md`
   *(Focus on `bookSignReq`, `signBook2`, `resignDates`, `resignProcedure`, `referralPolicies`, `outsideAgreements`, `jobBoard`, `jobLine`)*
4. **Mandatory Scraping SOP:**
   `C:\Users\david\wiki_tanktop-tony\references\ibew-local-scrape-method.md`
5. **Role-Specific Annex:**
   - Evaluators/Graders/Baseline Runners → `.hermes/plans/annexes/01-criteria-evaluation-architecture.md`
   - Hybrid Builders/Scraper Engineers → `.hermes/plans/annexes/02-hybrid-replacement-swarm-orchestration.md`

---

## 🛑 NON-NEGOTIABLE OPERATIONAL RULES

1. **ZERO FABRICATED LISTINGS OR URLS:** If extraction fails, log a structured error. Never hallucinate data, fake URLs, or mock job calls.
2. **NO `null` OR `"N/A"` IN PWA JOB SCHEMAS:** Missing text = `""` (empty string), missing numbers = `0`, missing booleans = `false`.
3. **HYBRID PIPELINE MANDATORY:** All replacement scrapers MUST implement the 3-phase Tavily + Crawl4AI pipeline:
   - **Phase 1 (Map):** `tvly map` + Crawl4AI `DomainMapper(source="sitemap+cc+crt+probe")`
   - **Phase 2 (Identify):** `AsyncUrlSeeder` BM25 scoring + `tvly extract --query` for target classes (`jobs`, `cba`, `sign`, `policies`, `contact`)
   - **Phase 3 (Extract):** `JsonCssExtractionStrategy` per layout family (CSS first, LLM last fallback)
4. **PUBLIC BOARDS ONLY FOR EVAL:** `members_only` or login-walled pages must be tagged as `authWalled: true` and excluded from public competitive scoring.
5. **STRICT SEPARATION OF DUTIES:** Builders do NOT grade their own scrapers. Gatekeeper agent alone passes gates.
6. **WINDOWS ENVIRONMENT DISCIPLINE:**
   - Tavily CLI (`tvly`): Must run from `C:\Users\david\AppData\Roaming\uv\tools\tavily-cli\Scripts` with `unset PYTHONPATH`.
   - Crawl4AI Python: Use `C:\Users\david\AppData\Local\hermes\hermes-agent\venv\Scripts\python.exe` with `PYTHONIOENCODING=utf-8`.

---

## 🚀 IMMEDIATE PHASE WORK BREAKDOWN

### Phase P0: Infrastructure Setup & Gold Set Freeze

- Scaffold `eval/`, `swarm/`, `scripts/hybrid/`, and `output/winners/` directory trees.
- Run `eval/tools/compute_criteria_hash.py` to freeze criteria hash (`criteria_hash.txt`).
- Assemble the 28-board stratified **Gold Set** (`eval/gold/manifest.json`) covering UnionActive, WorkingSystems, WSI JobRef, WordPress, Static, UnionWorx, and Google Sheets.
- Freeze raw HTML snapshots and gold ground-truth labels for all 28 gold boards.

### Phase P1: Baseline Harness & Legacy Runs

- Build `eval/tools/run_baseline_adapters.ts` CLI harness to execute existing TypeScript adapters.
- Build normalization shim for `server/jobCallsScraper.ts` monolith.
- Run all legacy adapters against frozen gold set and produce baseline `listings.jsonl`, `metrics.json`, and `grade.json`.

### Phase P2: Hybrid Core Replacement Build

- Build `scripts/hybrid/core/` (`hybrid_pipeline.py`, `domain_mapper.py`, `url_seeder.py`, `normalize.py`).
- Implement layout profiles under `scripts/hybrid/profiles/` (`unionactive_table.json`, `workingsystems.json`, `wsijobref.json`, `unionworx.json`, `bold_calls.json`, `webflow_cards.json`, `generic.json`).
- Implement dedicated runners for URL targets:
  - `runners/run_jobs.py` (Job calls)
  - `runners/run_cba.py` (CBA contracts & wage PDFs)
  - `runners/run_enrichment.py` (Sign/re-sign rules, referral policies, hall contact info)

### Phase P3–P5: Bake-Off, Keep-Best Merge, & Production Cutover

- Execute hybrid runners against the frozen Gold Set.
- Run `eval/tools/compare_eval.py` to compare Baseline vs. Hybrid outputs.
- Execute `eval/tools/merge_winners.py` to produce merged best-of-breed datasets under `output/winners/`.
- Verify zero fabrications via `fabrication_scan.py`.
- Wire production feature flags (`HYBRID_JOBS=1`, `HYBRID_ENRICH=1`) and update documentation.

---

## 📌 REPORTING CONTRACT

When claiming completion on any task:

1. State the exact task ID (e.g., `P0.1`, `P1.2`, `H2.4`).
2. Provide the output file paths generated.
3. Include verification command results showing 100% pass status.
4. Update task status in `swarm/queue/`.

**SWARM WORKERS: EXECUTE PHASE P0 IMMEDIATELY.**
