/**
 * Generic adapter — fallback parser for unrecognized board patterns.
 *
 * Attempts to extract whatever job data is available from the page:
 *   - Tables with employer/city/classification columns
 *   - Bold-labeled text blocks
 *   - Any mention of job classifications and counts
 *   - Card/div-based layouts
 *
 * This adapter is the last resort — more specific adapters should be
 * developed for common patterns as they're discovered.
 */

import * as cheerio from "cheerio";
import { NormalizedJobListing } from "../../shared/jobListingSchema";
import { BoardAdapter, BoardEntry, ScrapeResult } from "./base";
import {
  fetchWithRetry,
  isAuthWalled,
  clean,
  bodyText as getBodyText,
  classifyTrade,
  extractNumWorkers,
  extractDuration,
  extractWage,
  extractLocation,
  nowEastern,
  nowDateEastern,
} from "../utils";

const ADAPTER_NAME = "generic";

/**
 * Try to identify job listings from generic text blocks.
 * Looks for contractor names (h3.panel-title, headings with company-like text)
 * followed by detail text.
 */
/** Exported for frozen-HTML gold drafting and baseline harness (no live fetch). */
export function parseGenericText(
  $: cheerio.CheerioAPI,
  localNumber: number,
  sourceUrl: string,
): NormalizedJobListing[] {
  const listings: NormalizedJobListing[] = [];
  const now = nowEastern();

  // ── Anti-fabrication gate ───────────────────────────────────────────────
  // Pages like referral-policy, sign-in-out procedures, and hall info have
  // body text that superficially matches Strategy4 bold labels but do NOT
  // contain actual job calls. If the body text lacks both structural signals
  // (tables/panels with job-shaped headers) AND content signals
  // (real job-classification keywords + employer names), emit 0 listings
  // instead of fabricating a "job" from a referral rule or sign-in window.
  const body = bodyText($);
  const bodyL = body.toLowerCase();
  const hasJobClassification =
    /\b(journeyman| lineman|groundman|apprentice lineman|cable splicer|foreman|general foreman|tree trimmer|traffic signal|wireman|wiremen|electrician)\b/.test(bodyL);
  const hasEmployerShape = /\b(employer|contractor|company)\b/.test(bodyL);
  const hasJobCallShape = /\b(job call|jobcall|open job|openjob|positions available|now hiring|positions requested)\b/i.test(body);
  const hasRealDateRange = /\d{1,2}\/\d{1,2}\/\d{2,4}/.test(body);
  const jobStruct = $("table, .job-call, [class*='job-card'], [class*='job-item'], [class*='job-listing']").length;

  const jobSignalScore =
    (hasJobClassification ? 2 : 0) +
    (hasEmployerShape ? 1 : 0) +
    (hasJobCallShape ? 2 : 0) +
    (hasRealDateRange ? 1 : 0) +
    Math.min(jobStruct, 3);

  if (jobSignalScore < 2) {
    // Not a job-call page — return empty. Do not fabricate listings.
    return [];
  }

  // Strategy 1: Panel titles (h3.panel-title) per contractor
  const panelTitles = $("h3.panel-title");
  if (panelTitles.length >= 3) {
    panelTitles.each((_, el) => {
      const contractor = clean($(el).text());
      if (
        !contractor ||
        contractor.length < 2 ||
        contractor.toLowerCase().includes("no job calls") ||
        contractor.toLowerCase().includes("no calls")
      )
        return;

      // Get the text in the parent panel
      const panelText = clean($(el).closest(".panel, .panel-body, div").text());
      const classification = classifyTrade(panelText);
      const numPositions = extractNumWorkers(panelText);
      const duration = extractDuration(panelText);
      const wage = extractWage(panelText);
      const location = extractLocation(panelText);

      listings.push({
        source_local: localNumber,
        source_url: sourceUrl,
        scraped_at: now,
        job_title: contractor,
        classification,
        contractor,
        location,
        wage,
        benefits: "",
        post_date: nowDateEastern(),
        num_positions: numPositions,
        duration,
        requirements: "",
        referral_info: "",
        schedule: duration,
        start_date: "",
        report_time: "",
        short_call: false,
        work_type: "",
        incentives: "",
        raw_description: panelText.substring(0, 2000),
        external_id: "",
        is_active: true,
        created_at: now,
      });
    });
    if (listings.length > 0) return listings;
  }

  // Strategy 2: Tables (look for ones with job-related headers)
  const tables = $("table");
  let bestTable: cheerio.CheerioAPI | null = null;
  let bestTableScore = 0;

  tables.each((_, table) => {
    const $t = $(table);
    const headers = $t.find("th, thead td").map((_, el) => clean($(el).text()).toLowerCase()).get();
    const headerText = headers.join(" ");
    const rows = $t.find("tr").length;
    
    let score = 0;
    const jobHeaders = ["employer", "contractor", "city", "location", "class", "classification", "positions", "qty", "start", "date"];
    for (const h of jobHeaders) {
      if (headerText.includes(h)) score += 3;
    }
    if (rows >= 2 && rows <= 100) score += 2;
    
    if (score > bestTableScore) {
      bestTableScore = score;
      bestTable = $t;
    }
  });

  if (bestTable && bestTableScore >= 3) {
    bestTable.find("tr").each((i, row) => {
      if (i === 0) return; // skip header
      const cells = $(row).find("td");
      if (cells.length < 2) return;
      const rowText = clean($(row).text());
      
      const employer = clean(cells.first().text()) || "";
      const classification = classifyTrade(rowText);
      const numPositions = extractNumWorkers(rowText);
      const location = extractLocation(rowText) || "";
      const wage = extractWage(rowText);
      const duration = extractDuration(rowText);

      if (!employer && !classification) return;

      listings.push({
        source_local: localNumber,
        source_url: sourceUrl,
        scraped_at: now,
        job_title: employer || classification || "Job Call",
        classification,
        contractor: employer,
        location,
        wage,
        benefits: "",
        post_date: nowDateEastern(),
        num_positions: numPositions,
        duration,
        requirements: "",
        referral_info: "",
        schedule: duration,
        start_date: "",
        report_time: "",
        short_call: false,
        work_type: "",
        incentives: "",
        raw_description: rowText.substring(0, 2000),
        external_id: "",
        is_active: true,
        created_at: now,
      });
    });
    if (listings.length > 0) return listings;
  }

  // Strategy 3: Job cards (div.job-collection-item, .job-listing, .job-card, etc.)
  const cardSelectors = [
    ".job-collection-item",
    ".job-listing",
    ".job-card",
    ".job-item",
    ".open-job",
    ".call-out",
    ".dispatch-item",
    "[class*='job-card']",
    "[class*='job-listing']",
  ];

  for (const sel of cardSelectors) {
    const cards = $(sel);
    if (cards.length <= 0) continue;

    cards.each((_, card) => {
      const cardText = clean($(card).text());
      if (cardText.length < 20) return;

      const classification = classifyTrade(cardText);
      const numPositions = extractNumWorkers(cardText);
      const duration = extractDuration(cardText);
      const wage = extractWage(cardText);
      const location = extractLocation(cardText);

      // Try to find contractor in headings or strong elements
      const contractor =
        clean($(card).find("h2, h3, h4").first().text()) ||
        clean($(card).find("strong, b").first().text()) ||
        "";

      if (!classification && !contractor) return;

      listings.push({
        source_local: localNumber,
        source_url: sourceUrl,
        scraped_at: now,
        job_title: contractor || classification || "Job Call",
        classification,
        contractor,
        location,
        wage,
        benefits: "",
        post_date: nowDateEastern(),
        num_positions: numPositions,
        duration,
        requirements: "",
        referral_info: "",
        schedule: duration,
        start_date: "",
        report_time: "",
        short_call: false,
        work_type: "",
        incentives: "",
        raw_description: cardText.substring(0, 2000),
        external_id: "",
        is_active: true,
        created_at: now,
      });
    });
    if (listings.length > 0) return listings;
  }

  // Strategy 4: Bold-labeled sections (common in many custom sites)
  const jobBlocks: Array<Record<string, string>> = [];
  let currentBlock: Record<string, string> = {};

  $("strong, b, h4, h5").each((_, el) => {
    const label = clean($(el).text());
    const lowerLabel = label.toLowerCase().replace(/[:\s]+$/, "");

    // Detect job-related labels
    const parentText = clean($(el).parent().text());
    const value = parentText
      .substring(parentText.indexOf(label) + label.length)
      .replace(/^[:\s]+/, "")
      .trim()
      .split(/\n/)[0] || "";

    if (
      lowerLabel === "job class" ||
      lowerLabel.includes("classification") ||
      lowerLabel.includes("trade") ||
      lowerLabel === "call" ||
      lowerLabel === "job"
    ) {
      if (currentBlock.classification || currentBlock.contractor) {
        jobBlocks.push(currentBlock);
        currentBlock = {};
      }
      // The value is often the job type itself
      if (value && value.length < 100) {
        currentBlock.classification = value;
      } else {
        currentBlock.classification = label;
      }
    } else if (
      lowerLabel.includes("employer") ||
      lowerLabel.includes("contractor") ||
      lowerLabel.includes("company") ||
      lowerLabel.includes("work for")
    ) {
      currentBlock.contractor = value;
    } else if (
      lowerLabel.includes("location") ||
      lowerLabel.includes("city") ||
      lowerLabel.includes("worksite") ||
      lowerLabel.includes("work area") ||
      lowerLabel.includes("where")
    ) {
      if (value.length > 2 && value.length < 200) currentBlock.location = value;
    } else if (
      lowerLabel.includes("positions") ||
      lowerLabel.includes("needed") ||
      lowerLabel.includes("requested") ||
      lowerLabel.includes("qty") ||
      lowerLabel.includes("men")
    ) {
      const num = value.match(/(\d+)/);
      if (num) currentBlock.numCalls = num[1];
    } else if (
      lowerLabel.includes("duration") ||
      lowerLabel.includes("hours") ||
      lowerLabel.includes("schedule") ||
      lowerLabel.includes("shift")
    ) {
      currentBlock.duration = value;
    } else if (
      lowerLabel.includes("wage") ||
      lowerLabel.includes("pay") ||
      lowerLabel.includes("rate") ||
      lowerLabel.includes("scale")
    ) {
      currentBlock.wage = value;
    } else if (
      lowerLabel.includes("requirement") ||
      lowerLabel.includes("skill") ||
      lowerLabel.includes("need") ||
      lowerLabel.includes("cdl") ||
      lowerLabel.includes("osha")
    ) {
      currentBlock.requirements = value;
    } else if (
      lowerLabel.includes("start") ||
      lowerLabel.includes("report") ||
      lowerLabel.includes("date")
    ) {
      currentBlock.startDate = value;
    }
  });

  if (currentBlock.classification || currentBlock.contractor) {
    jobBlocks.push(currentBlock);
  }

  for (const block of jobBlocks) {
    const classification = classifyTrade(block.classification || "");
    const numPositions = parseInt(block.numCalls || "0", 10) || 0;
    const rawText = Object.entries(block).map(([k, v]) => `${k}: ${v}`).join(" | ");

    listings.push({
      source_local: localNumber,
      source_url: sourceUrl,
      scraped_at: now,
      job_title: `${block.contractor || classification || "Job Call"}${numPositions > 0 ? ` — ${numPositions} position(s)` : ""}`,
      classification,
      contractor: block.contractor || "",
      location: block.location || "",
      wage: block.wage || extractWage(rawText) || "",
      benefits: "",
      post_date: block.startDate || nowDateEastern(),
      num_positions: numPositions,
      duration: block.duration || extractDuration(rawText) || "",
      requirements: block.requirements || "",
      referral_info: "",
      schedule: block.duration || "",
      start_date: block.startDate || "",
      report_time: "",
      short_call: false,
      work_type: "",
      incentives: "",
      raw_description: rawText,
      external_id: "",
      is_active: true,
      created_at: now,
    });
  }
  if (listings.length > 0) return listings;

  // Strategy 5: Full text scan — look for classification mentions with nearby numbers
  const classifications = [
    "Journeyman Lineman", "Apprentice Lineman", "Groundman",
    "Cable Splicer", "Operator", "Foreman", "General Foreman",
    "Technician", "Wireman", "Electrician",
  ];
  
  for (const cls of classifications) {
    const regex = new RegExp(
      `(${cls}[^.]*?\\d+[^.]*\\.)`,
      "gi",
    );
    const matches = bodyTxt.match(regex);
    if (!matches) continue;

    for (const match of matches) {
      const numPositions = extractNumWorkers(match);
      const location = extractLocation(match);
      const wage = extractWage(match);
      const duration = extractDuration(match);

      listings.push({
        source_local: localNumber,
        source_url: sourceUrl,
        scraped_at: now,
        job_title: `${cls}${numPositions > 0 ? ` — ${numPositions} position(s)` : ""}`,
        classification: cls,
        contractor: "",
        location,
        wage,
        benefits: "",
        post_date: nowDateEastern(),
        num_positions: numPositions,
        duration,
        requirements: "",
        referral_info: "",
        schedule: duration,
        start_date: "",
        report_time: "",
        short_call: false,
        work_type: "",
        incentives: "",
        raw_description: match.substring(0, 2000),
        external_id: "",
        is_active: true,
        created_at: now,
      });
    }
  }

  return listings;
}

export const genericAdapter: BoardAdapter = {
  name: ADAPTER_NAME,

  canHandle(_board: BoardEntry): boolean {
    // Generic adapter handles everything as a fallback
    return true;
  },

  async scrape(board: BoardEntry): Promise<ScrapeResult> {
    const fetchResult = await fetchWithRetry(board.jobBoardUrl);
    if (!fetchResult) {
      return {
        board,
        success: false,
        listings: [],
        error: "Failed to fetch (timeout or network error)",
        authWalled: false,
        empty: false,
      };
    }

    const { html, status, finalUrl } = fetchResult;
    const $ = cheerio.load(html);
    const bodyTxt = getBodyText($);

    if (isAuthWalled($, bodyTxt, status)) {
      return {
        board,
        success: false,
        listings: [],
        error: "Authentication required or login wall detected",
        authWalled: true,
        empty: false,
      };
    }

    if (status >= 400) {
      return {
        board,
        success: false,
        listings: [],
        error: `HTTP ${status}`,
        authWalled: false,
        empty: false,
      };
    }

    try {
      const listings = parseGenericText(
        $,
        board.localNumber,
        finalUrl || board.jobBoardUrl,
      );
      return {
        board,
        success: true,
        listings,
        authWalled: false,
        empty: listings.length === 0,
      };
    } catch (err: any) {
      return {
        board,
        success: false,
        listings: [],
        error: `Parse error: ${err.message}`,
        authWalled: false,
        empty: false,
      };
    }
  },
};
