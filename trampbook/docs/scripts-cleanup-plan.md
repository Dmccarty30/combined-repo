# Scripts Directory Audit & Cleanup Plan

**Task**: t_5dc94d48
**Date**: 2026-07-22
**Auditor**: Tank-Top Tony

---

## 1. Current State Summary

```
scripts/
├── Top-level scripts:        22 files (.ts/.mjs)
├── enrichment/               14 files + 3 subdirs
│   ├── bulk_raw/            229 JSON blobs (6.9 MB)
│   ├── parent_raw/           20 JSON blobs (148 KB)
│   ├── extracts/              1 file (40 KB)
│   └── __pycache__/           4 .pyc files (76 KB)
└── hybrid/                    5 empty dirs (.gitkeep only)
```

Total: 30 script files + ~250 data/intermediate artifacts.

---

## 2. Inventory — What Each Script Does

### 2A. Job Board Scraping (OVERLAP GROUP #1 — 6 scripts)

| File                      | Purpose                                                           | Status                                                    |
| ------------------------- | ----------------------------------------------------------------- | --------------------------------------------------------- |
| `batchScrapeTest.mjs`     | Batch test scraper for all locals from /tmp/scrapeable_locals.txt | **DEPRECATED** — hardcoded /tmp path, one-off test runner |
| `batchVerify.mjs`         | Batch verify all locals from DB, scrape and report                | **HARDCODED SECRETS** (TiDB password in source)           |
| `checkZeroLocals.mjs`     | Re-check locals that returned 0 results                           | One-off audit helper                                      |
| `run-scrape-test.mjs`     | Trigger full scrape + notification test via scheduler             | **KEEP** — thin wrapper around production scheduler       |
| `scrapeAllIBEWLocals.mjs` | Background scraper expanding DB from 141→764 locals               | **KEEP** — major production script                        |
| `test-local17.mjs`        | Test single Local #17 parser                                      | **DEPRECATED** — one-off ad-hoc test                      |
| `testAllLocals.mjs`       | List all locals with job board URLs from DB                       | **KEEP but rename** — utility lister, not a test          |
| `testBookSign.mjs`        | Test book-signing email flow for Local 222                        | **DEPRECATED** — one-off test, hardcoded test user        |

### 2B. CBA / Wage Data Pipeline (OVERLAP GROUP #2 — 6 scripts)

| File                       | Purpose                                                          | Status                                                                         |
| -------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `scrapeCBAData.ts`         | Scrape CBA/agreement pages from local websites                   | **REDUNDANT** with scrapeCBAPDFs.mjs — does similar thing without PDF download |
| `scrapeCBAPDFs.mjs`        | Scrape PDFs from local websites, download + extract              | **KEEP** — more complete pipeline (download → extract → upload)                |
| `extractAndUploadCBAs.mjs` | Extract text from downloaded CBA PDFs, categorize, upload to RAG | **KEEP** — step 2 of the PDF pipeline                                          |
| `scrapeWageData.ts`        | Scrape unionpayscales.com for IBEW lineman wage data             | **KEEP** — unique data source                                                  |
| `buildCBADatabase.ts`      | Build synthetic CBA docs from templates + wage data for RAG      | **KEEP** — distinct approach (template-based, not scraped)                     |
| `bulkUploadRAG.ts`         | Bulk upload CBA docs directly to DB (skip embeddings)            | **KEEP** — RAG ingestion utility                                               |

### 2C. RAG Embedding (OVERLAP GROUP #3 — 3 scripts)

| File                    | Purpose                                                | Status                                                |
| ----------------------- | ------------------------------------------------------ | ----------------------------------------------------- |
| `backfillEmbeddings.ts` | Backfill embeddings sequentially, batch=5, 100ms delay | **SUPERSEDED** by embedChunksFast.mjs                 |
| `embedChunks.mjs`       | Sequential embedding, 5 at a time                      | **SUPERSEDED** by embedChunksFast.mjs                 |
| `embedChunksFast.mjs`   | Concurrent embedding, 15 parallel + batch DB updates   | **KEEP** — clearly superior, supersedes the other two |

### 2D. Database Maintenance (4 scripts)

| File                         | Purpose                                             | Status                                                     |
| ---------------------------- | --------------------------------------------------- | ---------------------------------------------------------- |
| `geocode_locals.ts`          | Geocode local addresses via Manu Forge API          | **KEEP** — unique utility                                  |
| `update_book_signing_db.mjs` | Merge enrichment results into DB (book sign fields) | **DEPRECATED** — hardcoded /home/ubuntu path, TiDB secrets |
| `update_canadian_locals.mjs` | Same as above, for Canadian locals                  | **DEPRECATED** — hardcoded paths, TiDB secrets             |
| `uploadToRAG.ts`             | Upload CBA/wage docs via local API                  | **REDUNDANT** with bulkUploadRAG.ts (API vs direct DB)     |

### 2E. Utility (1 script)

| File             | Purpose                    | Status                       |
| ---------------- | -------------------------- | ---------------------------- |
| `genSession.mjs` | Generate JWT session token | **KEEP** — developer utility |

### 2F. Enrichment Pipeline (scripts/enrichment/ — 4 .py scripts + data)

| File                        | Purpose                                                | Status                                                     |
| --------------------------- | ------------------------------------------------------ | ---------------------------------------------------------- |
| `bulk_enrich.py`            | Bulk enrich locals via Tavily + Crawl4AI               | **KEEP** — production pipeline                             |
| `clean_merge.py`            | Rebuild locals_data from backup + curated fills        | **KEEP** — careful merge tool                              |
| `merge_results.py`          | Merge agent results into locals_data.json (empty-only) | **KEEP** but REDUNDANT with clean_merge/sanitize_and_merge |
| `sanitize_and_merge.py`     | Sanitize + merge enrichment results (empty-only)       | **KEEP** — stricter sanitization                           |
| `EXTRACTION_SCHEMA.md`      | Schema for enrichment output format                    | **KEEP** — referenced by agents                            |
| `*_worklist.json` (4 files) | Worklists for agents                                   | **ARCHIVE** — stale intermediate data                      |
| `*_results.json` (3 files)  | Past enrichment results                                | **ARCHIVE** — stale results                                |
| `bulk_raw/` (229 files)     | Raw Tavily/Crawl4AI extraction blobs                   | **ARCHIVE/DELETE** — 6.9 MB of intermediates               |
| `parent_raw/` (20 files)    | Parent-page scrape blobs                               | **ARCHIVE** — 148 KB                                       |
| `extracts/` (1 file)        | Batch extraction shells                                | **ARCHIVE** — 40 KB                                        |
| `__pycache__/`              | Python bytecache                                       | **DELETE** — generated, shouldn't be committed             |
| `locals_data.backup.*.json` | Pre-merge backup                                       | **ARCHIVE**                                                |
| `clean_merge_summary.json`  | Audit log                                              | **ARCHIVE**                                                |
| `merge_audit.json`          | Audit log                                              | **ARCHIVE**                                                |

### 2G. Hybrid Pipeline Scaffold (scripts/hybrid/ — 5 empty dirs)

| Dir                | Purpose                | Status                                                        |
| ------------------ | ---------------------- | ------------------------------------------------------------- |
| `core/` `.gitkeep` | Hybrid pipeline core   | **KEEP** — intended for P1-P5 hybrid pipeline per master plan |
| `normalize/`       | Normalization adapters | **KEEP** — scaffolded for new scrapers                        |
| `profiles/`        | Per-local profiles     | **KEEP**                                                      |
| `runners/`         | Pipeline runners       | **KEEP**                                                      |
| `tests/`           | Tests                  | **KEEP**                                                      |

---

## 3. Issues Found

### 3.1 Hardcoded Secrets (CRITICAL)

- `batchVerify.mjs:6-10` — TiDB Cloud credentials in source
- `update_book_signing_db.mjs:4-10` — same credentials
- `update_canadian_locals.mjs:4-10` — same credentials

These files must not be committed; if they are in git, they need removal from history.

### 3.2 Hardcoded /tmp Paths

- `batchScrapeTest.mjs:9` — `/tmp/scrapeable_locals.txt`
- `embedChunks.mjs:31` — `/tmp/embed_progress.txt`
- `scrapeCBAPDFs.mjs:21-23` — `/tmp/cba_pdfs/`, `/tmp/cba_scrape_results.json`
- `extractAndUploadCBAs.mjs:20-21` — `/tmp/cba_scrape_results.json`, `/tmp/cba_pdfs`

### 3.3 Hardcoded Linux Paths

- `extractAndUploadCBAs.mjs:18` — `/home/ubuntu/tramp-workbook-pwa/.env`
- `update_book_signing_db.mjs:14` — `/home/ubuntu/research_book2_signing.json`
- `update_canadian_locals.mjs:14` — `/home/ubuntu/research_canadian_locals_book2.json`

### 3.4 **pycache** Committed

- `scripts/enrichment/__pycache__/` with 4 .pyc files — should be in .gitignore

---

## 4. Functional Overlap Groups

### Group A: Batch Scraping/Testing (5 scripts → 1-2 kept)

```
batchScrapeTest.mjs     → DELETE (ad-hoc, /tmp hardcoded)
batchVerify.mjs         → DELETE (hardcoded secrets, ad-hoc)
checkZeroLocals.mjs     → MERGE into run-scrape-test.mjs or DELETE
test-local17.mjs        → DELETE (ad-hoc single-local test)
testAllLocals.mjs       → RENAME to listLocals.mjs
testBookSign.mjs        → DELETE (ad-hoc, hardcoded test data)
```

### Group B: CBA Scraping (2 overlapping scripts → 1 kept)

```
scrapeCBAData.ts        → DELETE (superseded by scrapeCBAPDFs.mjs which does pages + PDFs)
scrapeCBAPDFs.mjs       → KEEP
```

### Group C: Embeddings (3 scripts → 1 kept)

```
backfillEmbeddings.ts   → DELETE (superseded)
embedChunks.mjs         → DELETE (superseded)
embedChunksFast.mjs     → KEEP + RENAME to backfillEmbeddings.ts
```

### Group D: DB Update from Enrichment (2 overlapping scripts → 1 kept)

```
update_book_signing_db.mjs    → DELETE (ad-hoc, hardcoded paths/secrets, one-time use)
update_canadian_locals.mjs    → DELETE (same pattern, superset logic in enrichment/*.py)
```

### Group E: RAG Upload (2 overlapping scripts → 1 kept)

```
uploadToRAG.ts          → DELETE (API-based, slower than direct DB)
bulkUploadRAG.ts        → KEEP (direct DB, production approach)
```

### Group F: Enrichment Merge Scripts (3 → 2 kept)

```
merge_results.py        → DELETE (superseded by sanitize_and_merge.py which has stricter validation)
clean_merge.py          → KEEP (curated-fill rebuild approach is distinct)
sanitize_and_merge.py   → KEEP (primary merge path)
```

---

## 5. Target Directory Structure

```
scripts/
├── scraping/
│   ├── scrapeAllIBEWLocals.mjs    (background DB expansion)
│   ├── runScrapeScheduler.mjs     (trigger scheduler + notifications)
│   ├── listLocals.mjs             (list locals with job board URLs)
│   └── checkZeroLocals.mjs        (audit zero-result locals) [optional]
│
├── cba/
│   ├── scrapeCBAPDFs.mjs          (discover + download CBA PDFs)
│   ├── extractAndUploadCBAs.mjs   (extract text + categorize + upload)
│   ├── scrapeWageData.ts          (unionpayscales.com scraper)
│   └── buildCBADatabase.ts        (template-based CBA doc builder)
│
├── rag/
│   ├── backfillEmbeddings.ts      (fast concurrent embedding — renamed from embedChunksFast)
│   └── bulkUploadRAG.ts           (direct DB upload, skip embedding)
│
├── maintenance/
│   ├── geocodeLocals.ts           (geocode addresses for map)
│   └── genSession.mjs             (JWT developer token generator)
│
├── enrichment/
│   ├── bulk_enrich.py             (production Tavily+Crawl4AI enricher)
│   ├── clean_merge.py             (curated-fill rebuild)
│   ├── sanitize_and_merge.py      (primary merge with strict sanitization)
│   ├── EXTRACTION_SCHEMA.md       (kept, referenced by agents)
│   └── data/                      (archived intermediate results, gitignored)
│       ├── bulk_raw/              → gitignore or move to project archive
│       ├── parent_raw/            → gitignore or archive
│       ├── extracts/              → gitignore or archive
│       ├── *_worklist.json        → move in
│       ├── *_results.json         → move in
│       └── backups/               → merge_audit, clean_merge_summary
│
├── hybrid/                        (keep scaffold, will be populated in P1-P5)
│   ├── core/
│   ├── normalize/
│   ├── profiles/
│   ├── runners/
│   └── tests/
│
└── (DELETED)
    ├── batchScrapeTest.mjs        → duplicate of test runner pattern
    ├── batchVerify.mjs            → hardcoded secrets, ad-hoc
    ├── backfillEmbeddings.ts      → superseded by embedChunksFast
    ├── embedChunks.mjs            → superseded by embedChunksFast
    ├── scrapeCBAData.ts           → superseded by scrapeCBAPDFs
    ├── test-local17.mjs           → ad-hoc one-off
    ├── testAllLocals.mjs          → renamed to scraping/listLocals.mjs
    ├── testBookSign.mjs           → ad-hoc one-off
    ├── update_book_signing_db.mjs → hardcoded secrets/paths, one-off
    ├── update_canadian_locals.mjs → hardcoded secrets/paths, one-off
    ├── uploadToRAG.ts             → redundant with bulkUploadRAG
    ├── merge_results.py           → superseded by sanitize_and_merge
    └── __pycache__/               → add to .gitignore
```

---

## 6. .gitignore Additions

Add to `.gitignore`:

```gitignore
# Script intermediates
scripts/**/__pycache__/
scripts/enrichment/bulk_raw/
scripts/enrichment/parent_raw/
scripts/enrichment/extracts/
scripts/enrichment/data/
scripts/enrichment/*.backup.*.json
scripts/enrichment/*_audit.json
scripts/enrichment/*_summary.json
```

---

## 7. File Naming Conventions

| Current Pattern           | Target Convention                  | Example                           |
| ------------------------- | ---------------------------------- | --------------------------------- |
| `scrapeAllIBEWLocals.mjs` | camelCase, no redundant prefix     | `scrapeAllIBEWLocals.mjs` ✓       |
| `backfillEmbeddings.ts`   | lowercase kebab-case for new files | `backfill-embeddings.ts`          |
| `embedChunksFast.mjs`     | descriptive, not versioned         | `backfillEmbeddings.ts` (renamed) |
| `run-scrape-test.mjs`     | kebab → camelCase within subdir    | `runScrapeScheduler.mjs`          |
| `geocode_locals.ts`       | snake_case → camelCase             | `geocodeLocals.ts`                |

**Rule**: New files use `camelCase.ts|.mjs`. Existing files get renamed only if moved to a new subdirectory.

---

## 8. Summary Counts

| Action                         | Count                                                                                                                                              |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| DELETE                         | 12 scripts                                                                                                                                         |
| KEEP (reorganize)              | 14 scripts                                                                                                                                         |
| RENAME                         | 4 scripts (testAllLocals → listLocals, embedChunksFast → backfillEmbeddings, geocode_locals → geocodeLocals, run-scrape-test → runScrapeScheduler) |
| Gitignore                      | 6 patterns                                                                                                                                         |
| Data dirs to archive/gitignore | 3 (bulk_raw, parent_raw, extracts)                                                                                                                 |
| Net file reduction             | ~240 files (229 bulk_raw + 20 parent_raw + scripts)                                                                                                |
