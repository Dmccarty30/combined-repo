# Criteria Sources Index (C-*)

Frozen inventory of authoritative inputs for the bake-off.
Hash formula consumes the files marked **HASHED** via `eval/tools/compute_criteria_hash.py`.

## Workspace note

This repo is `D:\ibew-tramp-workbook-pwa`. Master plan prose sometimes says `D:\jl-trampbook` — treat that as a synonym for this workspace.

## C-A · Lane A job schema (canonical for PWA bake-off)

| ID | Path | Role | Hashed? |
|----|------|------|---------|
| C-A1 | `shared/jobListingSchema.ts` | `NormalizedJobListing`, `buildDedupKey()`, `validateJobListing()` | **YES** |
| C-A2 | `shared/jobListingSchema.md` | Human field reference | no |
| C-A3 | `shared/jobListingSchema.test.ts` | Smoke tests | no |
| C-A4 | `shared/examples/job-listings.example.jsonl` | Example lines | no |
| C-A5 | `shared/sqlite_ddl.sql` | Offline DDL + `dedup_hash` | no |
| C-A6 | `drizzle/0009_normalize_job_postings.sql` | Prod additive columns | no |

## C-B · Lane B hall enrichment

| ID | Path | Role | Hashed? |
|----|------|------|---------|
| C-B1 | `scripts/enrichment/EXTRACTION_SCHEMA.md` | Hall/local enrichment schema | **YES** |

## C-C · Unified / Tramp Guide (export only — not bake-off identity)

| ID | Path | Role | Hashed? |
|----|------|------|---------|
| C-C1 | `C:\Users\david\IBEW_Tramp_Guide\wiki\references\unified-schema.md` | Firestore `"N/A"` shape | no |

**Conflict resolution:** Lane A wins for PWA winners. Lane C `"N/A"` maps to Lane A `""`.

## C-M · Method / SOP

| ID | Path | Role | Hashed? |
|----|------|------|---------|
| C-M1 | `C:\Users\david\wiki_tanktop-tony\references\ibew-local-scrape-method.md` | Mandatory Map→Identify→Extract SOP | no |
| C-M2 | `C:\Users\david\IBEW_Tramp_Guide\wiki\references\hybrid-scrape-pipeline.md` | Project mirror | no |
| C-M3 | `C:\Users\david\IBEW_Tramp_Guide\AGENTS.md` | Hybrid-or-document-blocker | no |
| C-M4 | `C:\Users\david\IBEW_Tramp_Guide\scripts\hybrid_pipeline.py` | Proven reference (Lane C field names — port must re-normalize to Lane A) | no |

## C-CAT · Catalog

| ID | Path | Role | Hashed? |
|----|------|------|---------|
| C-CAT | `ibew-job-boards-catalog.json` | 244-board inventory | no |
| C-CAT-CL | `classified-boards.json` | Platform/access classification used for gold pick | no |

## Eval freeze artifacts

| ID | Path | Role | Hashed? |
|----|------|------|---------|
| E-RUBRIC | `eval/rubric.md` | Multi-dimensional rubric | **YES** |
| E-GOLD | `eval/gold/manifest.json` | Gold board selection | **YES** |
| E-HASH | `eval/criteria_hash.txt` | `sha256:...` freeze token | — |

## Hash inputs (stable order)

1. `eval/rubric.md`
2. `eval/gold/manifest.json`
3. `scripts/enrichment/EXTRACTION_SCHEMA.md`
4. `shared/jobListingSchema.ts`

`criteria_hash = sha256(concat of UTF-8 bytes of the four files in order, each preceded by `FILE:<relpath>\\n` and length header)`.

See `eval/tools/compute_criteria_hash.py`.

## Environment deviations (documented, not hashed)

| Item | Plan said | Actual |
|------|-----------|--------|
| Workspace | `D:\jl-trampbook` | `D:\ibew-tramp-workbook-pwa` |
| Crawl4AI Python | hermes-agent venv | `C:\Users\david\.venv\Scripts\python.exe` (crawl4ai 0.9.2) |
| Eval run paths | master `eval/runs/...` | canonical; annex `eval/baselines|hybrid` are aliases only |
| Bright Data WSS | zone `scraping222_111` | env vars not set at freeze — direct-first, proxy later |
