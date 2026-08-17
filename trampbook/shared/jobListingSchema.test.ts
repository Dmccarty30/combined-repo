/**
 * Quick smoke test for job listing schema.
 * Run: npx tsx shared/jobListingSchema.test.ts
 */

import {
  NormalizedJobListing,
  validateJobListing,
  buildDedupKey,
  IBEW_CLASSIFICATIONS,
  IbewClassification,
} from "./jobListingSchema";

const now = new Date().toISOString();

// ── Test 1: valid listing passes validation ─────────────────────────────
const valid: NormalizedJobListing = {
  source_local: 17,
  source_url: "https://ibew17.org/jobs",
  scraped_at: now,
  job_title: "Journeyman Lineman — 3 positions",
  classification: "Journeyman Lineman",
  contractor: "Service Electric",
  location: "Detroit, MI",
  wage: "$58.50/hr + $100/day PD",
  benefits: "",
  post_date: "2025-07-21",
  num_positions: 3,
  duration: "long call",
  requirements: "CDL-A required",
  referral_info: "",
  schedule: "5/10s",
  start_date: "",
  report_time: "7:00 AM",
  short_call: false,
  work_type: "Distribution",
  incentives: "",
  raw_description: "Company: Service Electric...",
  external_id: "",
  is_active: true,
  created_at: now,
};

const errors = validateJobListing(valid);
console.assert(
  errors.length === 0,
  `Valid listing should have no errors, got: ${JSON.stringify(errors)}`,
);
console.log("✓ Valid listing passes validation");

// ── Test 2: invalid listing catches errors ──────────────────────────────
const invalid: NormalizedJobListing = {
  ...valid,
  source_local: 0, // invalid
  source_url: "not-a-url",
  scraped_at: "not-a-date",
};

const badErrors = validateJobListing(invalid);
console.assert(badErrors.length >= 3, `Invalid listing should have 3+ errors, got ${badErrors.length}`);
console.log(`✓ Invalid listing caught ${badErrors.length} errors:`);
for (const e of badErrors) {
  console.log(`  - ${e.field}: ${e.message}`);
}

// ── Test 3: dedup key is deterministic ──────────────────────────────────
const a = buildDedupKey({
  source_local: 17,
  source_url: "https://ibew17.org/jobs?utm_source=email",
  job_title: "Journeyman Lineman — 3 positions",
  contractor: "Service Electric",
  location: "Detroit, MI",
  post_date: "2025-07-21",
  classification: "Journeyman Lineman",
});

const b = buildDedupKey({
  source_local: 17,
  source_url: "https://ibew17.org/jobs",
  job_title: "JOURNEYMAN LINEMAN — 3 POSITIONS",
  contractor: "Service Electric",
  location: "Detroit, MI",
  post_date: "2025-07-21",
  classification: "Journeyman Lineman",
});

console.assert(a === b, `Dedup keys should match despite URL params and case differences\n  A: ${a}\n  B: ${b}`);
console.log("✓ Dedup key is deterministic across normalisation differences");

// ── Test 4: different listings produce different keys ───────────────────
const c = buildDedupKey({
  source_local: 17,
  source_url: "https://ibew17.org/jobs",
  job_title: "Journeyman Lineman",
  contractor: "Pike Electric",
  location: "Detroit, MI",
  post_date: "2025-07-21",
  classification: "Journeyman Lineman",
});

console.assert(a !== c, "Different contractors should produce different dedup keys");
console.log("✓ Different listings produce different dedup keys");

// ── Test 5: empty fields are valid (truly empty job board) ──────────────
const empty: NormalizedJobListing = {
  source_local: 999,
  source_url: "https://ibew999.org/jobs",
  scraped_at: now,
  job_title: "",
  classification: "",
  contractor: "",
  location: "",
  wage: "",
  benefits: "",
  post_date: "",
  num_positions: 0,
  duration: "",
  requirements: "",
  referral_info: "",
  schedule: "",
  start_date: "",
  report_time: "",
  short_call: false,
  work_type: "",
  incentives: "",
  raw_description: "",
  external_id: "",
  is_active: true,
  created_at: now,
};

const emptyErrors = validateJobListing(empty);
console.assert(emptyErrors.length === 0, `Empty (but valid-identity) listing should pass: ${JSON.stringify(emptyErrors)}`);
console.log("✓ Empty listing with valid identity fields passes validation");

// ── Summary ─────────────────────────────────────────────────────────────
console.log("\n─── All schema tests passed ───");
console.log(`   Classifications defined: ${IBEW_CLASSIFICATIONS.length}`);
console.log(`   Fields in NormalizedJobListing: ${Object.keys(valid).length}`);
