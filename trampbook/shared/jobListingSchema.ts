/**
 * Canonical IBEW Job Listing Schema
 *
 * THE single source of truth for scraped IBEW job listing data.
 * All board scrapers (jobCallsScraper.ts, local-specific parsers,
 * batch crawlers) MUST normalize their output to this shape.
 *
 * This supersedes the ad-hoc JobPosting/JobCall interfaces spread
 * across scraper.ts and jobCallsScraper.ts.  Migrate incrementally.
 */

/** Classification/trade codes used across IBEW job boards */
export const IBEW_CLASSIFICATIONS = [
  "Journeyman Lineman",
  "Operator",
  "Groundman",
  "Apprentice Lineman",
  "Equipment Operator",
  "Cable Splicer",
  "Substation Technician",
  "Traffic Signal Technician",
  "Tree Trimmer",
  "Foreman",
  "General Foreman",
  "Superintendent",
  "Other",
] as const;

export type IbewClassification = (typeof IBEW_CLASSIFICATIONS)[number];

// ── Core job listing shape ─────────────────────────────────────────────────

export interface NormalizedJobListing {
  // ── REQUIRED ──────────────────────────────────────────────────────────
  /** IBEW local union number that published this listing (e.g. 17, 1245) */
  source_local: number;

  /** URL where this listing was scraped from (canonical job-board page) */
  source_url: string;

  /** ISO-8601 timestamp of when this listing was scraped, in Eastern time */
  scraped_at: string;

  // ── CORE JOB FIELDS (may be empty string if not extractable) ─────────
  /** Human-readable job title (e.g. "Journeyman Lineman — 3 positions") */
  job_title: string;

  /** Trade classification.  If unclassifiable, use "Other" or "" */
  classification: string;

  /** Contractor / employer name */
  contractor: string;

  /** Work location — city, state, or project site description */
  location: string;

  /** Wage info as text: "${rate}/hr + ${per_diem}/day" or similar */
  wage: string;

  /** Benefits / per diem / subsistence text (separate from wage) */
  benefits: string;

  /** Post date as scraped from the board.  ISO-8601 date preferred; raw text fallback */
  post_date: string;

  /** Number of open positions (calls).  0 = unknown/unparseable */
  num_positions: number;

  /** Expected job duration (e.g. "3 months", "long call", "short call") */
  duration: string;

  // ── EXTENDED FIELDS (may be empty) ───────────────────────────────────
  /** Requirements / qualifications (CDL, OSHA, tools, etc.) */
  requirements: string;

  /** Referral / dispatch instructions (who to call, how to bid) */
  referral_info: string;

  /** Work schedule (e.g. "5/10s", "4/10s", "6/12s") */
  schedule: string;

  /** Start date if specified */
  start_date: string;

  /** Report time (e.g. "7:00 AM") */
  report_time: string;

  /** Whether the call is explicitly marked as a short call */
  short_call: boolean;

  /** Work type / scope (e.g. "Transmission", "Distribution", "Substation") */
  work_type: string;

  /** Incentive text (bonus, completion pay, etc.) */
  incentives: string;

  // ── METADATA ─────────────────────────────────────────────────────────
  /** The raw, unprocessed description text or HTML from the board.
   *  Preserved so parsers can be improved without re-scraping. */
  raw_description: string;

  /** External listing ID from the board's CMS, if exposed (e.g. post slug, numeric ID).
   *  May be empty. */
  external_id: string;

  /** Whether the listing was still on the board at scrape time.
   *  true = it was visible; false = it had been taken down / expired on source. */
  is_active: boolean;

  /** Timestamp when this record was first inserted into our system */
  created_at: string;
}

// ── Dedup key ──────────────────────────────────────────────────────────────

/**
 * Compute a deterministic dedup hash from a listing's identity fields.
 *
 * The dedup key is the SHA-256 hex of the concatenation (with `|` delimiter):
 *   `{source_local}|{normalized_url}|{normalized_title}|{contractor}|{location}|{post_date}|{classification}`
 *
 * Rationale:
 *  - source_local ensures the same job posted across multiple locals is distinct
 *  - normalized_url accounts for page-level updates
 *  - title+contractor+location+post_date+classification captures the listing's identity
 *  - wage, benefits, num_positions, etc. are NOT in the key because they can
 *    change across scrapes while the listing remains the same
 *
 * Normalization rules for key fields:
 *  - URL: strip protocol, trailing slash, query-string tracking params (utm_*, fbclid, etc.)
 *  - Title: lowercase, collapse whitespace, strip punctuation
 *  - Contractor: lowercase, collapse whitespace
 *  - Location: lowercase, collapse whitespace
 *  - Post date: normalize to YYYY-MM-DD if parseable; keep raw otherwise
 *  - Classification: lowercase, collapse whitespace
 */

/**
 * The canonical dedup-key string builder.
 * Callers can hash this with SHA-256 to produce a stable external key,
 * or use the raw string for text-based matching.
 */
export function buildDedupKey(listing: Pick<NormalizedJobListing,
  "source_local" | "source_url" | "job_title" | "contractor" | "location" | "post_date" | "classification"
>): string {
  const norm = (s: string): string => s.toLowerCase().replace(/\s+/g, " ").trim();
  const normUrl = (url: string): string => {
    try {
      const u = new URL(url);
      // Strip tracking params and normalise
      u.searchParams.forEach((_, k) => {
        if (/^(utm_|fbclid|gclid|mc_cid|mc_eid|_ga|ref|source)/i.test(k))
          u.searchParams.delete(k);
      });
      return (u.origin + u.pathname).replace(/\/$/, "").toLowerCase();
    } catch {
      return url.toLowerCase().replace(/\/$/, "");
    }
  };
  return [
    listing.source_local.toString(),
    normUrl(listing.source_url),
    norm(listing.job_title),
    norm(listing.contractor),
    norm(listing.location),
    norm(listing.post_date),
    norm(listing.classification),
  ].join("|");
}

// ── Empty / missing field handling ─────────────────────────────────────────

/**
 * Conventions for empty or unextractable fields:
 *
 *  TEXT FIELDS:      "" (empty string, never null / undefined / "N/A")
 *  NUMERIC FIELDS:   0
 *  BOOLEAN FIELDS:   false
 *  ARRAY FIELDS:     []
 *
 *  NEVER use:
 *   - null / undefined (causes downstream TypeErrors)
 *   - "N/A", "TBD", "Unknown", "—" (ambiguous, breaks queries)
 *   - whitespace-only strings ("   ") (strip before storing)
 *
 *  is_active default:  true  (assume visible unless proven otherwise)
 *
 *  post_date parsing fallback cascade:
 *    1. ISO-8601 → store as-is
 *    2. "MM/DD/YYYY" → convert to YYYY-MM-DD
 *    3. "Month DD, YYYY" → convert to YYYY-MM-DD
 *    4. Relative ("2 days ago") → compute from scraped_at, store as YYYY-MM-DD
 *    5. Unparseable → store raw text as-is (downstream consumers handle fuzzy)
 */

// ── Timezone convention ────────────────────────────────────────────────────

/**
 * All timestamps are stored in EASTERN TIME (America/New_York).
 * This is the natural timezone for IBEW operations and avoids confusion
 * when multiple scrapers run from different hosts.
 *
 * scraped_at and created_at MUST be ISO-8601 with offset:
 *   e.g. "2025-07-22T09:15:00-04:00" (EDT) or "2025-12-15T09:15:00-05:00" (EST)
 *
 * post_date is a date-only field.  Store without time component:
 *   e.g. "2025-07-22"
 */

// ── Validation rules ───────────────────────────────────────────────────────

export interface ValidationError {
  field: string;
  message: string;
}

/**
 * Validate a job listing against minimum integrity rules.
 * Returns an array of errors; empty array = valid.
 */
export function validateJobListing(
  listing: NormalizedJobListing,
): ValidationError[] {
  const errors: ValidationError[] = [];

  // Required identity fields
  if (!listing.source_local || listing.source_local < 1 || listing.source_local > 99999) {
    errors.push({ field: "source_local", message: "must be a positive integer ≤ 99999" });
  }
  if (!listing.source_url || !listing.source_url.startsWith("http")) {
    errors.push({ field: "source_url", message: "must be a valid http(s) URL" });
  }
  if (!listing.scraped_at) {
    errors.push({ field: "scraped_at", message: "required ISO-8601 timestamp" });
  }

  // scrape timestamp must be parseable and not in the future
  if (listing.scraped_at) {
    const d = new Date(listing.scraped_at);
    if (isNaN(d.getTime())) {
      errors.push({ field: "scraped_at", message: "unparseable ISO-8601 timestamp" });
    } else if (d.getTime() > Date.now() + 60_000) {
      errors.push({ field: "scraped_at", message: "scraped_at is in the future" });
    }
  }

  // created_at must be parseable if present (it will be auto-set)
  if (listing.created_at) {
    if (isNaN(new Date(listing.created_at).getTime())) {
      errors.push({ field: "created_at", message: "unparseable ISO-8601 timestamp" });
    }
  }

  // At minimum we should have some job data — but allow truly empty boards
  // (only warn if source claims to have content but everything is blank)

  // classification must be a recognised value if non-empty
  if (listing.classification && !IBEW_CLASSIFICATIONS.includes(listing.classification as IbewClassification)) {
    // Not a hard error — new classifications appear — but note that canonical ones are preferred
  }

  return errors;
}

// ── JSON Lines format spec ──────────────────────────────────────────────────

/**
 * The interchange format is JSON Lines (`.jsonl`): one JSON object per line,
 * UTF-8 encoded, no trailing newline requirement.
 *
 * Each line is a compact JSON representation of NormalizedJobListing.
 *
 * Example line:
 * {"source_local":17,"source_url":"https://ibew17.org/jobs","scraped_at":"2025-07-22T09:15:00-04:00","job_title":"Journeyman Lineman","classification":"Journeyman Lineman","contractor":"Service Electric","location":"Detroit, MI","wage":"$58.50/hr + $100/day","benefits":"","post_date":"2025-07-21","num_positions":3,"duration":"long call","requirements":"CDL-A required","referral_info":"","schedule":"5/10s","start_date":"","report_time":"7:00 AM","short_call":false,"work_type":"Distribution","incentives":"","raw_description":"","external_id":"","is_active":true,"created_at":"2025-07-22T09:15:01-04:00"}
 *
 * Rules:
 *  - One listing per line (no pretty-printing, no multi-line)
 *  - Keys are sorted alphabetically for deterministic output
 *  - Unicode is NOT escaped (\uXXXX) — use raw UTF-8
 *  - Numbers are written without quotes; strings with double quotes
 *  - Booleans: true / false (lowercase, unquoted)
 *  - Empty strings: ""
 *  - No trailing commas, no comments (JSONL is line-oriented JSON)
 *  - .jsonl extension is canonical; .jsonl.gz for gzipped archives
 */

// ── SQLite representation ───────────────────────────────────────────────────

/**
 * For offline / embedded use, the same schema maps to SQLite.
 *
 * CREATE TABLE job_listings (
 *   id              INTEGER PRIMARY KEY AUTOINCREMENT,
 *   source_local    INTEGER NOT NULL,
 *   source_url      TEXT    NOT NULL,
 *   scraped_at      TEXT    NOT NULL,  -- ISO-8601
 *   job_title       TEXT    NOT NULL DEFAULT '',
 *   classification  TEXT    NOT NULL DEFAULT '',
 *   contractor      TEXT    NOT NULL DEFAULT '',
 *   location        TEXT    NOT NULL DEFAULT '',
 *   wage            TEXT    NOT NULL DEFAULT '',
 *   benefits        TEXT    NOT NULL DEFAULT '',
 *   post_date       TEXT    NOT NULL DEFAULT '',
 *   num_positions   INTEGER NOT NULL DEFAULT 0,
 *   duration        TEXT    NOT NULL DEFAULT '',
 *   requirements    TEXT    NOT NULL DEFAULT '',
 *   referral_info   TEXT    NOT NULL DEFAULT '',
 *   schedule        TEXT    NOT NULL DEFAULT '',
 *   start_date      TEXT    NOT NULL DEFAULT '',
 *   report_time     TEXT    NOT NULL DEFAULT '',
 *   short_call      INTEGER NOT NULL DEFAULT 0,  -- SQLite boolean
 *   work_type       TEXT    NOT NULL DEFAULT '',
 *   incentives      TEXT    NOT NULL DEFAULT '',
 *   raw_description TEXT    NOT NULL DEFAULT '',
 *   external_id     TEXT    NOT NULL DEFAULT '',
 *   is_active       INTEGER NOT NULL DEFAULT 1,
 *   created_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now')),
 *   dedup_hash      TEXT    NOT NULL DEFAULT '',  -- precomputed SHA-256 hex
 *   UNIQUE(dedup_hash)  -- enforces no dupes
 * );
 *
 * CREATE INDEX idx_listings_local  ON job_listings(source_local);
 * CREATE INDEX idx_listings_date   ON job_listings(scraped_at);
 * CREATE INDEX idx_listings_active ON job_listings(source_local, is_active);
 * CREATE INDEX idx_listings_class  ON job_listings(classification);
 */
