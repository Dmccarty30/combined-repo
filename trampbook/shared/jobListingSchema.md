# IBEW Job Listing Schema

**Version:** 1.0.0  
**Last updated:** 2025-07-22  
**Canonical source:** `shared/jobListingSchema.ts`

## Purpose

Every IBEW local publishes job calls in its own format — UnionActive CMS, Webflow,
Working Systems, WordPress, raw HTML tables, Google Sheets, etc.  This schema
defines the *one* shape all scrapers normalise into, so downstream consumers
(notification engine, matching pipeline, search, analytics) get consistent data.

## Output formats

| Format | File | Use case |
|--------|------|----------|
| **TypeScript type** | `shared/jobListingSchema.ts` | Compile-time safety within the app |
| **MySQL/TiDB table** | `job_postings` (via Drizzle schema) | Production querying & API serving |
| **JSON Lines** | `*.jsonl` | Interchange, archiving, batch re-processing |
| **SQLite** | `*.db` (optional) | Offline/embedded use, local testing |

## Field reference

### Required identity fields

| Field | Type | Example | Notes |
|-------|------|---------|-------|
| `source_local` | `number` | `17` | IBEW local union number. Must be 1–99999 |
| `source_url` | `string` | `https://ibew17.org/jobs` | Canonical URL of the job board page |
| `scraped_at` | `string` (ISO-8601) | `2025-07-22T09:15:00-04:00` | When this listing was scraped. **Always Eastern time.** |

### Core job fields

| Field | Type | Required? | Example | Notes |
|-------|------|-----------|---------|-------|
| `job_title` | `string` | ✓ | `Journeyman Lineman — 3 positions` | Empty string if unextractable |
| `classification` | `string` | ✓ | `Journeyman Lineman` | See classification table below |
| `contractor` | `string` | ✓ | `Service Electric Company` | Employer name |
| `location` | `string` | ✓ | `Detroit, MI` | Work location text |
| `wage` | `string` | ✓ | `$58.50/hr + $100/day PD` | Wage + per diem as scraped |
| `benefits` | `string` | ✓ | `Health & welfare, pension` | Benefits info separate from wage |
| `post_date` | `string` | ✓ | `2025-07-21` | Date the listing was posted. ISO-8601 date preferred; raw text fallback |
| `num_positions` | `number` | ✓ | `3` | Number of open calls. 0 = unknown |
| `duration` | `string` | ✓ | `Long call`, `3 months` | Expected duration as text |

### Extended fields

| Field | Type | Required? | Example | Notes |
|-------|------|-----------|---------|-------|
| `requirements` | `string` | | `CDL-A, OSHA 10, tools` | Qualifications / requirements |
| `referral_info` | `string` | | `Call dispatch M-F 8-4` | How to bid or referral instructions |
| `schedule` | `string` | | `5/10s`, `4/10s`, `6/12s` | Work schedule |
| `start_date` | `string` | | `2025-08-01` | Start date if specified |
| `report_time` | `string` | | `7:00 AM` | Report time |
| `short_call` | `boolean` | | `false` | Whether explicitly marked short call |
| `work_type` | `string` | | `Distribution`, `Transmission` | Work scope / type |
| `incentives` | `string` | | `$500 completion bonus` | Bonus or incentive text |

### Metadata

| Field | Type | Required? | Example | Notes |
|-------|------|-----------|---------|-------|
| `raw_description` | `string` | | `<original HTML/text>` | Unprocessed text from the board. **Always stored** so parsers can be improved without re-scraping |
| `external_id` | `string` | | `post-12345` | CMS-native ID if the board exposes one |
| `is_active` | `boolean` | ✓ | `true` | Visible on board at scrape time |
| `created_at` | `string` (ISO-8601) | ✓ | `2025-07-22T09:15:01-04:00` | System insertion timestamp |

## Classifications

Canonical classification values.  Scrapers should map board-specific labels
to these where possible:

- `Journeyman Lineman`
- `Operator`
- `Groundman`
- `Apprentice Lineman`
- `Equipment Operator`
- `Cable Splicer`
- `Substation Technician`
- `Traffic Signal Technician`
- `Tree Trimmer`
- `Foreman`
- `General Foreman`
- `Superintendent`
- `Other` — catch-all for unclassifiable listings

## Empty / missing field conventions

**Never** use `null`, `undefined`, `"N/A"`, `"TBD"`, `"Unknown"`, `"—"`, or whitespace-only strings.

| Type | Empty value |
|------|-------------|
| Text fields | `""` (empty string) |
| Numbers | `0` |
| Booleans | `false` |

Stripping whitespace: always `.trim()` text values before storing.

## Dedup key

Every listing gets a deterministic dedup hash so repeated scrapes of the same
board page don't create duplicate records.

**Hash input** (pipe-delimited, normalised):

```
{source_local}|{normalised_url}|{normalised_job_title}|{normalised_contractor}|{normalised_location}|{normalised_post_date}|{normalised_classification}
```

**Normalisation rules:**
- Lowercase everything
- Collapse whitespace to single spaces
- Strip protocol, trailing slash, and tracking params (`utm_*`, `fbclid`, etc.) from URLs
- Normalise dates to `YYYY-MM-DD` if parseable

**Hash algorithm:** SHA-256, stored as 64-char lowercase hex.

**Implementation:** `buildDedupKey()` in `shared/jobListingSchema.ts`.

## Example (JSON Lines)

```jsonl
{"benefits":"","classification":"Journeyman Lineman","contractor":"Service Electric","created_at":"2025-07-22T09:15:01-04:00","duration":"long call","external_id":"","incentives":"","is_active":true,"job_title":"Journeyman Lineman — 3 positions","location":"Detroit, MI","num_positions":3,"post_date":"2025-07-21","raw_description":"Company: Service Electric\nLocation: Detroit, MI\nNeed: 3 JL\nType of Work: Distribution\nShift: Day\nHours: 5/10s\nRequirements: CDL-A","referral_info":"","report_time":"7:00 AM","requirements":"CDL-A required","schedule":"5/10s","scraped_at":"2025-07-22T09:15:00-04:00","short_call":false,"source_local":17,"source_url":"https://ibew17.org/jobs","start_date":"","wage":"$58.50/hr + $100/day PD","work_type":"Distribution"}
```

## Timezone convention

**All timestamps are in Eastern time (America/New_York).**

- `scraped_at`: ISO-8601 with offset — `2025-07-22T09:15:00-04:00` (EDT) or `2025-07-22T09:15:00-05:00` (EST)
- `created_at`: Same format
- `post_date`: Date only — `2025-07-22` (no time component)

## Validation rules

A listing MUST pass these minimum checks before being stored:

1. `source_local` must be a positive integer ≤ 99999
2. `source_url` must start with `http://` or `https://`
3. `scraped_at` must be a parseable ISO-8601 timestamp, not in the future
4. `created_at` must be a parseable ISO-8601 timestamp

Full validation: `validateJobListing()` in `shared/jobListingSchema.ts`.

## Files

| File | Purpose |
|------|---------|
| `shared/jobListingSchema.ts` | Canonical TypeScript types, `buildDedupKey()`, `validateJobListing()` |
| `drizzle/0009_normalize_job_postings.sql` | Migration to add columns to `job_postings` |
| `shared/jobListingSchema.md` | This document |

## Adoption path

1. New scrapers: output `NormalizedJobListing` directly.
2. Existing scrapers (`server/scraper.ts`, `server/jobCallsScraper.ts`):
   add a normalisation shim that maps their internal `JobPosting`/`JobCall`
   to `NormalizedJobListing` before calling `storeJobCalls`.
3. `storeJobCalls()` in `server/jobCallsDb.ts`: accept `NormalizedJobListing`
   and compute `dedup_hash` before INSERT, checking for existing hash to skip dupes.
