-- SQLite DDL for IBEW Job Listings Schema
-- Matches NormalizedJobListing type from shared/jobListingSchema.ts
-- For offline / embedded use (mobile, local testing, data interchange)

CREATE TABLE IF NOT EXISTS job_listings (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    source_local    INTEGER NOT NULL,
    source_url      TEXT    NOT NULL,
    scraped_at      TEXT    NOT NULL,  -- ISO-8601 with timezone
    job_title       TEXT    NOT NULL DEFAULT '',
    classification  TEXT    NOT NULL DEFAULT '',
    contractor      TEXT    NOT NULL DEFAULT '',
    location        TEXT    NOT NULL DEFAULT '',
    wage            TEXT    NOT NULL DEFAULT '',
    benefits        TEXT    NOT NULL DEFAULT '',
    post_date       TEXT    NOT NULL DEFAULT '',
    num_positions   INTEGER NOT NULL DEFAULT 0,
    duration        TEXT    NOT NULL DEFAULT '',
    requirements    TEXT    NOT NULL DEFAULT '',
    referral_info   TEXT    NOT NULL DEFAULT '',
    schedule        TEXT    NOT NULL DEFAULT '',
    start_date      TEXT    NOT NULL DEFAULT '',
    report_time     TEXT    NOT NULL DEFAULT '',
    short_call      INTEGER NOT NULL DEFAULT 0,  -- boolean: 0=false, 1=true
    work_type       TEXT    NOT NULL DEFAULT '',
    incentives      TEXT    NOT NULL DEFAULT '',
    raw_description TEXT    NOT NULL DEFAULT '',
    external_id     TEXT    NOT NULL DEFAULT '',
    is_active       INTEGER NOT NULL DEFAULT 1,
    created_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now')),
    dedup_hash      TEXT    NOT NULL DEFAULT '',  -- SHA-256 hex, 64 chars
    UNIQUE(dedup_hash)  -- enforces no duplicate listings
);

-- Indexes for common query patterns
CREATE INDEX IF NOT EXISTS idx_listings_local  ON job_listings(source_local);
CREATE INDEX IF NOT EXISTS idx_listings_date   ON job_listings(scraped_at);
CREATE INDEX IF NOT EXISTS idx_listings_active ON job_listings(source_local, is_active);
CREATE INDEX IF NOT EXISTS idx_listings_class  ON job_listings(classification);
CREATE INDEX IF NOT EXISTS idx_listings_posted ON job_listings(post_date);
