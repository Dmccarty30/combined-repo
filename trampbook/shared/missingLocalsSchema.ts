/**
 * Missing Locals Enrichment Schema
 *
 * Defines the target data shape for IBEW locals with incomplete records.
 * "Missing" = any field that is empty/null in the database for a local union.
 *
 * This schema bridges Lane B (EXTRACTION_SCHEMA.md hall enrichment) with
 * additional fields needed for job board discovery and directory completion.
 *
 * Downstream consumers:
 *   - t_a4fc5f2c: Tavily search script (uses search_config.json queries)
 *   - t_dec7aaf8: Crawl4AI extraction (uses this schema for field extraction)
 *   - t_5eb00d22: Root enrichment orchestration
 */

// ── Field registry ────────────────────────────────────────────────────────

/**
 * All enrichment fields that may be missing for a given local.
 * Grouped by priority tier (which fields matter most to fill first).
 */
export const MISSING_FIELD_TIERS = {
  /** TIER 1 — Critical: without these the local is essentially invisible */
  critical: [
    "city",
    "state",
    "website",
    "jobBoard",
    "phone",
    "email",
  ] as const,

  /** TIER 2 — Important: operational info for tramp workers */
  important: [
    "address",
    "bookSignReq",
    "signBook2",
    "resignDates",
    "resignProcedure",
    "referralPolicies",
    "jobLine",
  ] as const,

  /** TIER 3 — Nice to have: secondary policies and agreements */
  optional: [
    "dispatchInfo",
    "signResignInfo",
    "outsideAgreements",
    "classifications",
    "unionHallName",
  ] as const,
} satisfies Record<string, readonly MissingFieldName[]>;

export type MissingFieldTier = keyof typeof MISSING_FIELD_TIERS;
export type MissingFieldName =
  | "city"
  | "state"
  | "website"
  | "jobBoard"
  | "phone"
  | "email"
  | "address"
  | "bookSignReq"
  | "signBook2"
  | "resignDates"
  | "resignProcedure"
  | "referralPolicies"
  | "jobLine"
  | "dispatchInfo"
  | "signResignInfo"
  | "outsideAgreements"
  | "classifications"
  | "unionHallName";

// ── Core schema: MissingLocalsEnrichmentRecord ──────────────────────────

export interface MissingLocalsEnrichmentRecord {
  // ── IDENTITY (required) ───────────────────────────────────────────────────
  /** IBEW local number */
  localNumber: number;

  /** Current known fields from database (before enrichment) */
  known: {
    city?: string;
    state?: string;
    website?: string;
    jobBoardUrl?: string;
    phone?: string;
    email?: string;
  };

  /** List of field names that are currently empty/missing for this local */
  missing: MissingFieldName[];

  // ── ENRICHMENT (filled by search + extract pipeline) ────────────────────
  updates: Partial<Record<MissingFieldName, string>>;

  // ── PROVENANCE (required for auditability) ──────────────────────────────
  /** Source URLs where data was found (Tavily results, crawled pages) */
  sources: string[];

  /**
   * Search queries that yielded useful results.
   * Format: "tavily:<query>" or "crawl4ai:<url>"
   */
  search_queries_used: string[];

  /** Confidence level: high (multiple corroborating sources),
   *  medium (single source but authoritative),
   *  low (inferred or from non-official source) */
  confidence: "high" | "medium" | "low";

  /** Free-text notes on what was found / not found / ambiguities */
  notes: string;

  /** ISO-8601 timestamp (Eastern time) */
  enriched_at: string;
}

// ── Worklist entry: what the search+extract pipeline reads as input ─────

export interface MissingLocalsWorklistEntry {
  localNumber: number;
  city: string;
  state: string;
  website: string;
  phone: string;
  email: string;
  jobBoardUrl: string;
  /** Fields that are empty and need filling */
  missing: MissingFieldName[];
  /** Priority tier for ordering: critical > important > optional */
  priority_tier: MissingFieldTier;
}

// ── Search result candidate: what Tavily returns before extraction ──────

export interface SearchResultCandidate {
  localNumber: number;
  query_used: string;
  url: string;
  title: string;
  snippet: string;
  score: number;
  /** Whether URL is from an official IBEW domain */
  is_official: boolean;
  /** Domain category: hall, jatc, ibew_national, contractor, other */
  domain_category: string;
}

// ── Extraction result: what Crawl4AI produces per page ──────────────────

export interface ExtractionResult {
  localNumber: number;
  source_url: string;
  raw_markdown: string;
  fit_markdown: string;
  /** Fields extracted from this page */
  extracted_fields: Partial<Record<MissingFieldName, string>>;
  confidence: "high" | "medium" | "low";
  crawled_at: string;
}

// ── Search query template types ───────────────────────────────────────────

export interface SearchQueryTemplate {
  /** Human-readable label for this query type */
  label: string;
  /** Target fields this query aims to discover */
  target_fields: MissingFieldName[];
  /**
   * Template string with {localNumber}, {city}, {state} placeholders.
   * Example: "IBEW Local {localNumber} {city} {state} official website"
   */
  template: string;
  /** Tavily search depth: "basic" or "advanced" */
  depth: "basic" | "advanced";
  /** Max results per query */
  max_results: number;
  /** Domain include filters for Tavily */
  include_domains: string[];
  /** Domain exclude filters */
  exclude_domains: string[];
  /** Priority: 1 = must-run, 2 = should-run, 3 = nice-to-have */
  priority: number;
}

// ── Conventions ─────────────────────────────────────────────────────────

/**
 * EMPTY FIELD MARKER: "" (empty string) — never null, never "N/A"
 * URL FIELDS: always absolute https:// URLs (upgrade http:// when found)
 * PHONE: US format "(\d{3}) \d{3}-\d{4}" or Canadian equivalent
 * EMAIL: lowercase
 * CONFIDENCE:
 *   high   = official IBEW hall site, local union page, or multiple corroborating sources
 *   medium = single authoritative source (ibew.org chapter page, JATC if no hall site exists)
 *   low    = social media post, contractor site mentioning local, inferred from context
 *
 * MISSING FIELD RULES:
 *   - ONLY populate fields listed in `missing[]` — never overwrite existing data
 *   - If a field cannot be found, do NOT include it in `updates` and note in `notes`
 *   - Prefer official local hall websites over aggregators
 *   - jobBoard should be the most specific job listing page, not just the homepage
 *   - bookSignReq describes HOW a traveler gets on books (IN PERSON, LOI, ONLINE, PHONE + reqs)
 */
