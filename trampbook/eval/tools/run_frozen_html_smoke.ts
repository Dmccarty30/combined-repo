/**
 * Frozen-HTML adapter smoke — load eval/gold/html/{n}.html and run matchable parsers.
 * Does NOT fetch live pages. Writes draft extractions under eval/gold/draft_extractions/.
 *
 * Usage: ./node_modules/.bin/tsx eval/tools/run_frozen_html_smoke.ts
 */
import * as fs from "fs";
import * as path from "path";
import { fileURLToPath } from "node:url";
import * as cheerio from "cheerio";
import { parseUnionActive } from "../../scrapers/adapters/unionactive";
import { parseWorkingSystems } from "../../scrapers/adapters/workingsystems";
import { parseWSIJobRef } from "../../scrapers/adapters/wsijobref";
import { parseGenericText } from "../../scrapers/adapters/generic";
import { validateJobListing, buildDedupKey } from "../../shared/jobListingSchema";
import type { NormalizedJobListing } from "../../shared/jobListingSchema";

// ESM-safe dirname (tsx + Node 24 module scope has no CJS __dirname)
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO = path.resolve(__dirname, "../..");
const MANIFEST = path.join(REPO, "eval/gold/manifest.json");
const HTML_DIR = path.join(REPO, "eval/gold/html");
const OUT_DIR = path.join(REPO, "eval/gold/draft_extractions");
const REPORT = path.join(REPO, "eval/reports/frozen_html_smoke.json");

type Board = {
  localNumber: number;
  jobBoardUrl: string;
  platform: string;
  bucket: string;
  html_path?: string;
};

function pickParser(board: Board): {
  name: string;
  parse: ($: cheerio.CheerioAPI, local: number, url: string) => NormalizedJobListing[];
} {
  const url = (board.jobBoardUrl || "").toLowerCase();
  const plat = (board.platform || "").toLowerCase();
  const bucket = (board.bucket || "").toLowerCase();

  if (
    plat.includes("workingsystems") ||
    bucket.includes("workingsystems") ||
    url.includes("workingsystems") ||
    url.includes("workeropenjobs")
  ) {
    return { name: "workingsystems", parse: parseWorkingSystems };
  }
  if (
    plat.includes("wsi") ||
    bucket.includes("wsi") ||
    url.includes("jobref") ||
    url.includes("jobrefisapi")
  ) {
    return { name: "wsijobref", parse: parseWSIJobRef };
  }
  if (
    plat.includes("unionactive") ||
    bucket.includes("unionactive") ||
    url.includes("unionactive") ||
    url.includes("jobcalls_view") ||
    url.includes("view_page.cfm")
  ) {
    return { name: "unionactive", parse: parseUnionActive };
  }
  return { name: "generic", parse: parseGenericText };
}

function main() {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST, "utf8"));
  const boards: Board[] = manifest.boards || [];
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.mkdirSync(path.dirname(REPORT), { recursive: true });

  const rows: any[] = [];
  let totalListings = 0;
  let boardsWithListings = 0;

  for (const b of boards) {
    const n = b.localNumber;
    const htmlPath = path.join(HTML_DIR, `${n}.html`);
    const rec: any = {
      localNumber: n,
      bucket: b.bucket,
      platform: b.platform,
      url: b.jobBoardUrl,
      html_exists: fs.existsSync(htmlPath),
      html_bytes: 0,
      parser: null,
      listing_count: 0,
      valid_count: 0,
      invalid_count: 0,
      sample: null,
      error: null,
      openjob_signal: 0,
      jsonld_jobposting: 0,
    };

    if (!rec.html_exists) {
      rec.error = "missing_html";
      rows.push(rec);
      continue;
    }

    const html = fs.readFileSync(htmlPath, "utf8");
    rec.html_bytes = Buffer.byteLength(html, "utf8");
    rec.openjob_signal = (html.match(/new\s+OpenJob\s*\(/gi) || []).length;
    rec.jsonld_jobposting = (html.match(/"@type"\s*:\s*"JobPosting"/gi) || []).length;

    try {
      const $ = cheerio.load(html);
      const parser = pickParser(b);
      rec.parser = parser.name;
      const listings = parser.parse($, n, b.jobBoardUrl);
      rec.listing_count = listings.length;
      totalListings += listings.length;
      if (listings.length > 0) boardsWithListings++;

      let valid = 0;
      let invalid = 0;
      const labeled: any[] = [];
      for (const L of listings) {
        const v = validateJobListing(L);
        if (v.valid) valid++;
        else invalid++;
        labeled.push({
          ...L,
          _gold_meta: {
            status: "draft_from_adapter",
            parser: parser.name,
            validation_errors: v.errors || [],
            dedup_key: v.valid ? buildDedupKey(L) : "",
          },
        });
      }
      rec.valid_count = valid;
      rec.invalid_count = invalid;
      if (listings[0]) {
        rec.sample = {
          job_title: listings[0].job_title,
          classification: listings[0].classification,
          contractor: listings[0].contractor,
          location: listings[0].location,
          num_positions: listings[0].num_positions,
          wage: listings[0].wage,
        };
      }

      const outPath = path.join(OUT_DIR, `${n}.jsonl`);
      fs.writeFileSync(
        outPath,
        labeled.map((x) => JSON.stringify(x)).join("\n") + (labeled.length ? "\n" : ""),
        "utf8",
      );
      rec.draft_path = `eval/gold/draft_extractions/${n}.jsonl`;
    } catch (e: any) {
      rec.error = String(e?.message || e);
    }
    rows.push(rec);
    const flag =
      rec.listing_count > 0 ? "HAS" : rec.openjob_signal > 0 ? "OJ_ONLY" : "EMPTY";
    console.log(
      `L${String(n).padStart(3)} ${flag.padEnd(7)} parser=${String(rec.parser).padEnd(14)} n=${String(rec.listing_count).padStart(3)} oj=${String(rec.openjob_signal).padStart(2)} B=${String(rec.html_bytes).padStart(7)} ${b.bucket}`,
    );
  }

  const summary = {
    at: new Date().toISOString(),
    boards_total: boards.length,
    boards_with_listings: boardsWithListings,
    total_listings: totalListings,
    by_bucket: {} as Record<string, { boards: number; with_listings: number; listings: number }>,
    rows,
  };
  for (const r of rows) {
    const k = r.bucket || "unknown";
    if (!summary.by_bucket[k]) summary.by_bucket[k] = { boards: 0, with_listings: 0, listings: 0 };
    summary.by_bucket[k].boards++;
    if (r.listing_count > 0) summary.by_bucket[k].with_listings++;
    summary.by_bucket[k].listings += r.listing_count || 0;
  }

  fs.writeFileSync(REPORT, JSON.stringify(summary, null, 2) + "\n", "utf8");
  console.log("\n=== SUMMARY ===");
  console.log(
    `boards_with_listings=${boardsWithListings}/${boards.length} total_listings=${totalListings}`,
  );
  console.log(`report: ${REPORT}`);
  console.log(`drafts: ${OUT_DIR}`);
}

main();
