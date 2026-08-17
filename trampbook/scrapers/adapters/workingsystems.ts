/**
 * WorkingSystems adapter — handles WorkingSystems.com job board pages.
 *
 * Pattern: Server-rendered tables with Employer/City/StartDate columns,
 * plus expandable detail panels with bold labels:
 *   "Job Class:", "Positions Requested:", "Duration:", "Worksite:", "Report To:"
 *
 * Some locals use `?contentonly=T` for clean HTML payloads.
 * ~14 boards use this platform (but only ~12 are confirmed WorkingSystems).
 */

import * as cheerio from "cheerio";
import { NormalizedJobListing } from "../../shared/jobListingSchema";
import { BoardAdapter, BoardEntry, ScrapeResult } from "./base";
import {
  fetchWithRetry,
  isAuthWalled,
  clean,
  classifyTrade,
  extractNumWorkers,
  extractDuration,
  extractWage,
  nowEastern,
  nowDateEastern,
} from "../utils";

const ADAPTER_NAME = "workingsystems";

/** Exported for frozen-HTML gold drafting and baseline harness (no live fetch). */
export function parseWorkingSystems(
  $: cheerio.CheerioAPI,
  localNumber: number,
  sourceUrl: string,
): NormalizedJobListing[] {
  const listings: NormalizedJobListing[] = [];
  const now = nowEastern();

  // Strategy 1: Parse bold-labeled detail sections
  // Each job has strong/b tags with labels: Job Class, Positions, Duration, Worksite, etc.
  const jobBlocks: Array<Record<string, string>> = [];
  let currentBlock: Record<string, string> = {};

  $("strong, b").each((_, el) => {
    const label = clean($(el).text());
    const lowerLabel = label.toLowerCase().replace(/[:\s]+$/, "");

    if (
      lowerLabel === "job class" ||
      lowerLabel === "job classification"
    ) {
      if (currentBlock.classification || currentBlock.contractor) {
        jobBlocks.push(currentBlock);
      }
      currentBlock = {};
      const nextText = clean(
        $(el).parent().text().replace(label, "").trim() ||
          $(el).nextAll().first().text().trim(),
      );
      currentBlock.classification =
        nextText.split(/[,.\\n]/)[0]?.trim() || "";
    } else if (
      lowerLabel === "positions requested" ||
      lowerLabel === "positons requested"
    ) {
      const nextText = clean(
        $(el).parent().text().replace(label, "").trim() ||
          $(el).nextAll().first().text().trim(),
      );
      const num = nextText.match(/(\d+)/);
      if (num) currentBlock.numCalls = num[1];
    } else if (lowerLabel === "duration") {
      const nextText = clean(
        $(el).parent().text().replace(label, "").trim() ||
          $(el).nextAll().first().text().trim(),
      );
      currentBlock.duration = nextText.split(/[.\\n]/)[0]?.trim() || "";
    } else if (
      lowerLabel === "worksite" ||
      lowerLabel === "report to" ||
      lowerLabel === "location"
    ) {
      const nextText = clean(
        $(el).parent().text().replace(label, "").trim() ||
          $(el).nextAll().first().text().trim(),
      );
      if (!currentBlock.location && nextText.length > 2 && nextText.length < 200) {
        currentBlock.location = nextText.split(/[.\\n]/)[0]?.trim() || "";
      }
    } else if (lowerLabel === "report in") {
      const nextText = clean(
        $(el).parent().text().replace(label, "").trim() ||
          $(el).nextAll().first().text().trim(),
      );
      currentBlock.reportIn = nextText.split(/[.\\n]/)[0]?.trim() || "";
    } else if (
      lowerLabel === "employer" ||
      lowerLabel === "contractor" ||
      lowerLabel === "company"
    ) {
      const nextText = clean(
        $(el).parent().text().replace(label, "").trim() ||
          $(el).nextAll().first().text().trim(),
      );
      currentBlock.contractor = nextText.split(/[.\\n]/)[0]?.trim() || "";
    } else if (lowerLabel === "comment" || lowerLabel === "comments") {
      const nextText = clean(
        $(el).parent().text().replace(label, "").trim() ||
          $(el).nextAll().first().text().trim(),
      );
      currentBlock.comments = nextText.substring(0, 500);
    } else if (lowerLabel === "start date" || lowerLabel === "request date") {
      const nextText = clean(
        $(el).parent().text().replace(label, "").trim() ||
          $(el).nextAll().first().text().trim(),
      );
      currentBlock.startDate = nextText.split(/[.\\n]/)[0]?.trim() || "";
    }
  });

  // Push last block
  if (currentBlock.classification || currentBlock.contractor) {
    jobBlocks.push(currentBlock);
  }

  // Strategy 2: Also extract employers from table rows
  const tableRows = $("table tr");
  const employers: string[] = [];
  tableRows.each((i, row) => {
    if (i === 0) return; // skip header
    const cells = $(row).find("td");
    if (cells.length >= 3) {
      const employer = clean($(cells[0]).text());
      if (employer && employer.length > 2 && employer.length < 100) {
        employers.push(employer);
      }
    }
  });

  // Match employers to job blocks
  for (let i = 0; i < jobBlocks.length; i++) {
    const block = jobBlocks[i];
    const contractor = employers[i] || block.contractor || "";
    const classification = classifyTrade(block.classification || "");
    const numPositions = parseInt(block.numCalls || "0", 10) || 0;
    const duration = block.duration || extractDuration(block.comments || "") || "";
    const wage = block.wage || extractWage(block.comments || block.duration || "") || "";
    const location = block.location || "";

    const rawParts: string[] = [];
    if (contractor) rawParts.push(`Contractor: ${contractor}`);
    if (block.classification) rawParts.push(`Classification: ${block.classification}`);
    if (duration) rawParts.push(`Duration: ${duration}`);
    if (location) rawParts.push(`Location: ${location}`);
    if (numPositions > 0) rawParts.push(`Positions: ${numPositions}`);
    if (block.comments) rawParts.push(`Comments: ${block.comments}`);

    listings.push({
      source_local: localNumber,
      source_url: sourceUrl,
      scraped_at: now,
      job_title: `${classification || block.classification || "Job Call"}${numPositions > 0 ? ` — ${numPositions} position(s)` : ""}`,
      classification,
      contractor,
      location,
      wage,
      benefits: "",
      post_date: block.startDate || nowDateEastern(),
      num_positions: numPositions,
      duration,
      requirements: block.comments || "",
      referral_info: "",
      schedule: duration,
      start_date: block.startDate || "",
      report_time: block.reportIn || "",
      short_call: false,
      work_type: "",
      incentives: "",
      raw_description: rawParts.join(" | "),
      external_id: "",
      is_active: true,
      created_at: now,
    });
  }

  // Strategy 3: Table-only extraction (if no structured blocks found)
  if (listings.length === 0 && employers.length > 0) {
    tableRows.each((i, row) => {
      if (i === 0) return;
      const cells = $(row).find("td");
      if (cells.length < 3) return;
      const employer = clean($(cells[0]).text());
      const city = clean($(cells[1]).text());
      if (employer && employer.length > 2) {
        listings.push({
          source_local: localNumber,
          source_url: sourceUrl,
          scraped_at: now,
          job_title: employer,
          classification: "",
          contractor: employer,
          location: city,
          wage: "",
          benefits: "",
          post_date: nowDateEastern(),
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
          raw_description: clean($(row).text()),
          external_id: "",
          is_active: true,
          created_at: now,
        });
      }
    });
  }

  return listings;
}

export const workingSystemsAdapter: BoardAdapter = {
  name: ADAPTER_NAME,

  canHandle(board: BoardEntry): boolean {
    const lower = board.jobBoardUrl.toLowerCase();
    return (
      board.platform.includes("WorkingSystems") ||
      lower.includes("workingsystems.com") ||
      lower.includes("workeropenjobs") ||
      lower.includes("openjobs") ||
      (lower.includes("members.") && lower.includes("requestedaction=workeropenjobs"))
    );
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
    const bodyTxt = $("body").text();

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
      const listings = parseWorkingSystems($, board.localNumber, finalUrl || board.jobBoardUrl);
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
