-- Migration: Expand job_postings to normalized schema
-- Adds dedup hash, raw description, extended fields, and indexes.
-- Run with: drizzle-kit generate && drizzle-kit migrate
--
-- NOTE: This migration is ADDITIVE.  It does NOT alter existing
-- columns that scrapers already populate.  It only adds new columns
-- to bring the table into alignment with NormalizedJobListing.

-- ── New columns (defaults ensure existing rows remain valid) ────────────

ALTER TABLE job_postings
  ADD COLUMN benefits        TEXT NOT NULL DEFAULT ''    AFTER wage,
  ADD COLUMN requirements    TEXT NOT NULL DEFAULT ''    AFTER duration,
  ADD COLUMN referral_info   TEXT NOT NULL DEFAULT ''    AFTER requirements,
  ADD COLUMN schedule        TEXT NOT NULL DEFAULT ''    AFTER referral_info,
  ADD COLUMN start_date      TEXT NOT NULL DEFAULT ''    AFTER schedule,
  ADD COLUMN report_time     TEXT NOT NULL DEFAULT ''    AFTER start_date,
  ADD COLUMN short_call      TINYINT(1) NOT NULL DEFAULT 0 AFTER report_time,
  ADD COLUMN work_type       TEXT NOT NULL DEFAULT ''    AFTER short_call,
  ADD COLUMN incentives      TEXT NOT NULL DEFAULT ''    AFTER work_type,
  ADD COLUMN raw_description MEDIUMTEXT NOT NULL         AFTER incentives,
  ADD COLUMN external_id     VARCHAR(255) NOT NULL DEFAULT '' AFTER raw_description,
  ADD COLUMN dedup_hash      CHAR(64) NOT NULL DEFAULT '' AFTER external_id;

-- ── Rename existing columns for consistency (safe on MySQL 8 with
--     ALGORITHM=INSTANT for these VARCHAR types) ─────────────────────────
-- Only un-comment when all scrapers have been migrated to use new names:

-- ALTER TABLE job_postings
--   RENAME COLUMN title TO job_title,
--   RENAME COLUMN sourceUrl TO source_url,
--   ENGINE=InnoDB;

-- ── New indexes ────────────────────────────────────────────────────────

CREATE INDEX idx_jp_dedup     ON job_postings(dedup_hash);
CREATE INDEX idx_jp_active     ON job_postings(is_active, localNumber);
CREATE INDEX idx_jp_class      ON job_postings(classification);
CREATE INDEX idx_jp_scraped    ON job_postings(scrapedAt DESC);
CREATE INDEX idx_jp_external   ON job_postings(external_id);
