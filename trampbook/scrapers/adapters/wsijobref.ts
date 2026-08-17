/**
 * WSI JobRef adapter — handles legacy WSI job referral system pages.
 *
 * Pattern: jobref.dll / jobrefisapi.dll with server-rendered tables.
 * Similar to WorkingSystems but using the older WSI platform.
 * ~10 boards use this platform.
 *
 * Some are semi-public (accessible without login) while others require auth.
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

const ADAPTER_NAME = "wsijobref";

/** Exported for frozen-HTML gold drafting and baseline harness (no live fetch). */
export function parseWSIJobRef(
  $: cheerio.CheerioAPI,
  localNumber: number,
  sourceUrl: string,
): NormalizedJobListing[] {
  const listings: NormalizedJobListing[] = [];
  const now = nowEastern();

  // WSI JobRef typically uses HTML tables with job data
  // First, try to find table-based job listings
  const tables = $("table");
  let bestTable: cheerio.CheerioAPI | null = null;
  let bestTableScore = 0;

  tables.each((_, table) => {
    const $t = $(table);
    const headers = $t.find("th, thead td").map((_, el) => clean($(el).text())).get();
    const headerText = headers.join(" ").toLowerCase();
    
    // Score tables by how many job-related headers they have
    let score = 0;
    const jobHeaders = ["employer", "contractor", "city", "location", "start", "class", "classification", "positions", "qty", "quantity", "duration", "hours"];
    for (const h of jobHeaders) {
      if (headerText.includes(h)) score += 2;
    }
    // Also score by data density
    const rows = $t.find("tr").length;
    if (rows >= 2 && rows <= 100) score += 3;
    
    if (score > bestTableScore) {
      bestTableScore = score;
      bestTable = $t;
    }
  });

  if (bestTable) {
    const headers = bestTable.find("th, thead td").map((_, el) => clean($(el).text()).toLowerCase()).get();
    const colMap: Record<string, number> = {};
    headers.forEach((h, i) => {
      colMap[h] = i;
    });
    // Fuzzy match for common column names
    const findCol = (...names: string[]): number => {
      for (const name of names) {
        for (const [h, i] of Object.entries(colMap)) {
          if (h.includes(name)) return i;
        }
      }
      return -1;
    };
    const employerCol = findCol("employer", "contractor", "company", "name");
    const cityCol = findCol("city", "location", "worksite", "area");
    const classCol = findCol("class", "classification", "job class", "trade");
    const qtyCol = findCol("qty", "quantity", "positions", "needed", "requested", "available");
    const startCol = findCol("start", "date", "report");
    const durationCol = findCol("duration", "hours", "schedule");
    const wageCol = findCol("wage", "pay", "rate", "scale");

    bestTable.find("tr").each((i, row) => {
      if (i === 0) return; // skip header
      const cells = $(row).find("td");
      if (cells.length < 2) return;

      const getCell = (col: number): string => {
        if (col < 0 || col >= cells.length) return "";
        return clean($(cells[col]).text());
      };

      const employer = getCell(employerCol);
      const city = getCell(cityCol);
      const classification = getCell(classCol);
      const qtyStr = getCell(qtyCol);
      const startDate = getCell(startCol);
      const durationStr = getCell(durationCol);
      const wageStr = getCell(wageCol);
      const rowText = clean($(row).text());

      if (!employer && !classification) return;

      const numPositions = parseInt(qtyStr.match(/(\d+)/)?.[0] || "0", 10) || 0;
      const classificationClean = classifyTrade(classification || rowText);
      const duration = durationStr || extractDuration(rowText) || "";
      const wage = wageStr || extractWage(rowText) || "";
      const location = city || "";

      const rawParts: string[] = [];
      if (employer) rawParts.push(`Employer: ${employer}`);
      if (classification) rawParts.push(`Class: ${classification}`);
      if (location) rawParts.push(`Location: ${location}`);
      if (numPositions > 0) rawParts.push(`Positions: ${numPositions}`);
      if (duration) rawParts.push(`Duration: ${duration}`);
      if (wage) rawParts.push(`Wage: ${wage}`);

      const title = employer || classificationClean || "Job Call";
      listings.push({
        source_local: localNumber,
        source_url: sourceUrl,
        scraped_at: now,
        job_title: `${title}${numPositions > 0 ? ` — ${numPositions} position(s)` : ""}`,
        classification: classificationClean,
        contractor: employer,
        location,
        wage,
        benefits: "",
        post_date: startDate || nowDateEastern(),
        num_positions: numPositions,
        duration,
        requirements: "",
        referral_info: "",
        schedule: duration,
        start_date: startDate,
        report_time: "",
        short_call: false,
        work_type: "",
        incentives: "",
        raw_description: rawParts.join(" | "),
        external_id: "",
        is_active: true,
        created_at: now,
      });
    });
  }

  // Fallback: bold label parsing (similar to WorkingSystems)
  if (listings.length === 0) {
    const jobBlocks: Array<Record<string, string>> = [];
    let currentBlock: Record<string, string> = {};

    $("strong, b, font").each((_, el) => {
      const label = clean($(el).text());
      const lowerLabel = label.toLowerCase().replace(/[:\s]+$/, "");

      if (lowerLabel.includes("job class") || lowerLabel.includes("classification")) {
        if (currentBlock.classification || currentBlock.contractor) {
          jobBlocks.push(currentBlock);
          currentBlock = {};
        }
        currentBlock.classification = clean(
          $(el).parent().text().replace(label, "").trim()
        ).split(/[,.\\n]/)[0]?.trim() || "";
      } else if (lowerLabel.includes("employer") || lowerLabel.includes("contractor")) {
        currentBlock.contractor = clean(
          $(el).parent().text().replace(label, "").trim()
        ).split(/[,.\\n]/)[0]?.trim() || "";
      } else if (lowerLabel.includes("positions") && lowerLabel.includes("requested")) {
        const v = clean($(el).parent().text().replace(label, "").trim());
        const n = v.match(/(\d+)/);
        if (n) currentBlock.numCalls = n[1];
      } else if (lowerLabel.includes("duration")) {
        currentBlock.duration = clean(
          $(el).parent().text().replace(label, "").trim()
        ).split(/[.\\n]/)[0]?.trim() || "";
      } else if (lowerLabel.includes("worksite") || lowerLabel.includes("location")) {
        const v = clean($(el).parent().text().replace(label, "").trim()).split(/[.\\n]/)[0]?.trim() || "";
        if (v.length > 2 && v.length < 200) currentBlock.location = v;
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
        job_title: `${classification || block.classification || "Job Call"}${numPositions > 0 ? ` — ${numPositions} position(s)` : ""}`,
        classification,
        contractor: block.contractor || "",
        location: block.location || "",
        wage: block.wage || extractWage(block.comments || "") || "",
        benefits: "",
        post_date: nowDateEastern(),
        num_positions: numPositions,
        duration: block.duration || "",
        requirements: block.comments || "",
        referral_info: "",
        schedule: block.duration || "",
        start_date: "",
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
  }

  return listings;
}

export const wsiJobRefAdapter: BoardAdapter = {
  name: ADAPTER_NAME,

  canHandle(board: BoardEntry): boolean {
    const lower = board.jobBoardUrl.toLowerCase();
    return (
      board.platform === "WSI JobRef" ||
      lower.includes("jobref") ||
      lower.includes("wsiscript/jobref")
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
      const listings = parseWSIJobRef($, board.localNumber, finalUrl || board.jobBoardUrl);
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
