/**
 * UnionActive adapter — handles ColdFusion (CFM) pages hosted on the UnionActive platform.
 *
 * UnionActive sites embed job data as JavaScript `new OpenJob(...)` calls.
 * Arguments are positional:
 *   0: EMPLOYER_NAME, 1: CONTACT, 2: ADDRESS1, 3: ADDRESS2, 4: CITY,
 *   5: ZIP, 6: WORKSITE_DESC, 7: WORKSITE_CODE, 8: START_DATE,
 *   9: JOB_CLASS, 10: BOOK_NAME, 11: AVAILABLE, 12: JOB_REQUEST_TABLE_ID,
 *   13: JOB_REQUEST_ID, 14: MEMBER_TABLE_ID, 15: WEB_BID_ENABLED,
 *   16: OVERRIDE_FLAGS, 17: SHORT_CALL, 18: POSITIONS_REQUESTED,
 *   19: POSITIONS_FILLED, 20: BOOK_DESC, 21: BOOK_PRIORITY,
 *   22: COMMENT, 23: EMPLOYER_CODE, 24: HOURLY_WAGE,
 *   25: JOB_CLASS_CODE, 26: JOB_DURATION, 27: REGION_CODE,
 *   28: REJECTION_PENALTY, 29: REPORT_IN_TIME, 30: REPORT_TO_CONTACT_ID,
 *   31: REPORT_TO_LOC_CODE, 32: REQUEST_DATE, 33: SUB_REGION_CODE,
 *   34: CALL_BY_NAME, 35: PRIORITY, 36: REQUEST_NOTE,
 *   37: SKILLS, 38: CONDITIONS
 *
 * This is the most common platform (61 boards) and the most reliable parser.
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
  extractLocation,
  extractDate,
  nowEastern,
  nowDateEastern,
} from "../utils";

const ADAPTER_NAME = "unionactive";

/**
 * Parse the arguments from a `new OpenJob(...)` call.
 * The argument string may contain:
 *  - Double-quoted strings ("foo")
 *  - Single-quoted strings ('foo')
 *  - Numbers (123, 45.67)
 *  - null
 *  - Nested commas inside strings
 */
function parseOpenJobArgs(argsStr: string): (string | number | null)[] {
  const args: (string | number | null)[] = [];
  let i = 0;

  while (i < argsStr.length) {
    // Skip whitespace
    while (i < argsStr.length && /\s/.test(argsStr[i])) i++;
    if (i >= argsStr.length) break;

    if (argsStr[i] === '"') {
      // Double-quoted string
      let str = "";
      i++;
      while (i < argsStr.length && argsStr[i] !== '"') {
        if (argsStr[i] === "\\" && i + 1 < argsStr.length) {
          str += argsStr[i + 1];
          i += 2;
        } else {
          str += argsStr[i];
          i++;
        }
      }
      i++; // skip closing quote
      args.push(str);
    } else if (argsStr[i] === "'") {
      // Single-quoted string
      let str = "";
      i++;
      while (i < argsStr.length && argsStr[i] !== "'") {
        if (argsStr[i] === "\\" && i + 1 < argsStr.length) {
          str += argsStr[i + 1];
          i += 2;
        } else {
          str += argsStr[i];
          i++;
        }
      }
      i++;
      args.push(str);
    } else if (argsStr.substring(i, i + 4) === "null") {
      args.push(null);
      i += 4;
    } else if (/[0-9.\-]/.test(argsStr[i])) {
      let numStr = "";
      while (i < argsStr.length && /[0-9.\-]/.test(argsStr[i])) {
        numStr += argsStr[i];
        i++;
      }
      args.push(parseFloat(numStr));
    } else {
      i++; // skip unknown character
    }

    // Skip comma + whitespace
    while (i < argsStr.length && (argsStr[i] === "," || /\s/.test(argsStr[i]))) i++;
  }

  return args;
}

/**
 * Map parsed positional args to a structured job record.
 */
interface OpenJobRecord {
  employer: string;
  contact: string;
  address1: string;
  address2: string;
  city: string;
  zip: string;
  worksiteDesc: string;
  worksiteCode: string;
  startDate: string;
  jobClass: string;
  bookName: string;
  available: number | null;
  shortCall: boolean;
  positionsRequested: number | null;
  positionsFilled: number;
  comment: string;
  employerCode: string;
  hourlyWage: number | null;
  jobClassCode: string;
  jobDuration: string;
  requestNote: string;
  skills: string;
  conditions: string;
  priority: number;
  reportInTime: string;
  requestDate: string;
}

function mapArgsToRecord(args: (string | number | null)[]): OpenJobRecord | null {
  const s = (idx: number): string =>
    typeof args[idx] === "string" ? (args[idx] as string) : "";
  const n = (idx: number): number | null =>
    typeof args[idx] === "number" ? (args[idx] as number) : null;
  const b = (idx: number): boolean =>
    args[idx] === true || args[idx] === 1 || (typeof args[idx] === "string" && (args[idx] as string).toLowerCase() === "true");

  const employer = s(0);
  if (!employer) return null; // skip entries without employer

  return {
    employer,
    contact: s(1),
    address1: s(2),
    address2: s(3),
    city: s(4),
    zip: s(5),
    worksiteDesc: s(6),
    worksiteCode: s(7),
    startDate: s(8),
    jobClass: s(9),
    bookName: s(10),
    available: n(11),
    shortCall: b(17),
    positionsRequested: n(18),
    positionsFilled: n(19) || 0,
    comment: s(22),
    employerCode: s(23),
    hourlyWage: n(24),
    jobClassCode: s(25),
    jobDuration: s(26),
    requestNote: s(36),
    skills: s(37),
    conditions: s(38),
    priority: n(35) || 0,
    reportInTime: s(29),
    requestDate: s(32),
  };
}

/**
 * Convert an OpenJobRecord to a NormalizedJobListing.
 */
function toNormalizedListing(
  record: OpenJobRecord,
  sourceLocal: number,
  sourceUrl: string,
  rawHtml: string,
): NormalizedJobListing {
  const now = nowEastern();

  // Build location from city + worksite, preferring city
  const isValidLoc = (s: string) =>
    s.length > 1 && s.length < 100 &&
    !/\d+\s*hrs?/i.test(s) &&
    !/per\s*diem/i.test(s) &&
    !/\d+\s*[-x\/]\s*\d+/i.test(s);

  const location = record.city || 
    (record.worksiteDesc && isValidLoc(record.worksiteDesc) ? record.worksiteDesc : "") ||
    "";

  // Classification from jobClass field or parsed from conditions/comment
  const classification = classifyTrade(
    record.jobClass || record.conditions || ""
  );

  // Duration from comment/requestNote/jobDuration
  const allText = [record.comment, record.requestNote, record.jobDuration, record.conditions]
    .filter(Boolean).join(" ");
  const duration = extractDuration(allText) || record.jobDuration || "";

  // Positions
  const requested = record.positionsRequested || 0;
  const filled = record.positionsFilled;
  const numPositions = requested > 0 ? requested - filled : 0;

  // Wage
  let wage = "";
  if (record.hourlyWage != null && record.hourlyWage > 5 && record.hourlyWage < 500) {
    wage = `$${record.hourlyWage.toFixed(2)}/hr`;
  } else {
    wage = extractWage(allText);
  }

  // Post date
  const postDate = extractDate(record.requestDate) || nowDateEastern();

  // Build raw description from all fields
  const rawParts: string[] = [];
  if (record.employer) rawParts.push(`Employer: ${record.employer}`);
  if (record.jobClass) rawParts.push(`Class: ${record.jobClass}`);
  if (record.city) rawParts.push(`City: ${record.city}`);
  if (record.worksiteDesc) rawParts.push(`Worksite: ${record.worksiteDesc}`);
  if (record.startDate) rawParts.push(`Start: ${record.startDate}`);
  if (requested > 0) rawParts.push(`Positions: ${requested}`);
  if (record.hourlyWage) rawParts.push(`Wage: $${record.hourlyWage}/hr`);
  if (record.comment) rawParts.push(`Comment: ${record.comment}`);
  if (record.skills) rawParts.push(`Skills: ${record.skills}`);
  if (record.conditions) rawParts.push(`Type: ${record.conditions}`);

  return {
    source_local: sourceLocal,
    source_url: sourceUrl,
    scraped_at: now,
    job_title: `${classification || record.jobClass || "Job Call"}${numPositions > 0 ? ` — ${numPositions} position${numPositions !== 1 ? "s" : ""}` : ""}`,
    classification,
    contractor: record.employer,
    location,
    wage,
    benefits: "",
    post_date: postDate,
    num_positions: numPositions,
    duration,
    requirements: record.skills || "",
    referral_info: "",
    schedule: duration || "",
    start_date: extractDate(record.startDate) || "",
    report_time: record.reportInTime || "",
    short_call: record.shortCall,
    work_type: record.conditions || "",
    incentives: "",
    raw_description: rawParts.join(" | "),
    external_id: record.jobClassCode || record.employerCode || "",
    is_active: true,
    created_at: now,
  };
}

/**
 * Parse a UnionActive job board page.
 * Exported for frozen-HTML gold drafting and baseline harness (no live fetch).
 */
export function parseUnionActive(
  $: cheerio.CheerioAPI,
  localNumber: number,
  sourceUrl: string,
): NormalizedJobListing[] {
  const listings: NormalizedJobListing[] = [];
  const html = $.html();

  // Strategy 1: Parse `new OpenJob(...)` calls (most common pattern)
  const openJobRegex = /new\s+OpenJob\s*\(/g;
  // Build full call: match from `new OpenJob(` to matching `)`
  const fullHtml = html;
  let idx = 0;

  while (idx < fullHtml.length) {
    const match = fullHtml.substring(idx).match(/new\s+OpenJob\s*\(/);
    if (!match || match.index === undefined) break;

    const startPos = idx + match.index + match[0].length;
    // Find matching close paren
    let depth = 1;
    let endPos = startPos;
    let inString = false;
    let stringChar = "";

    while (endPos < fullHtml.length && depth > 0) {
      const ch = fullHtml[endPos];
      if (inString) {
        if (ch === "\\" && endPos + 1 < fullHtml.length) {
          endPos += 2;
          continue;
        }
        if (ch === stringChar) inString = false;
      } else {
        if (ch === '"' || ch === "'") {
          inString = true;
          stringChar = ch;
        } else if (ch === "(") {
          depth++;
        } else if (ch === ")") {
          depth--;
          if (depth === 0) break;
        }
      }
      endPos++;
    }

    const argsStr = fullHtml.substring(startPos, endPos);
    try {
      const args = parseOpenJobArgs(argsStr);
      const record = mapArgsToRecord(args);
      if (record) {
        listings.push(toNormalizedListing(record, localNumber, sourceUrl, fullHtml));
      }
    } catch {
      // Skip malformed entries
    }

    idx = endPos + 1;
  }

  // Strategy 2: Fallback — parse bold labels in HTML (for non-JS UnionActive pages)
  if (listings.length === 0) {
    const jobBlocks: Array<Record<string, string>> = [];
    let currentBlock: Record<string, string> = {};

    $("strong, b").each((_, el) => {
      const rawLabel = clean($(el).text());
      const lowerLabel = rawLabel.toLowerCase().replace(/[:\s]+$/, "").trim();

      // Skip admin/status messages
      const skipLabels = [
        "you have signed", "not marked", "sign-up not allowed",
        "is closed", "bidding is", "viewing is", "administrative",
        "must login", "no open jobs", "no jobs available",
      ];
      if (skipLabels.some((s) => lowerLabel.includes(s))) return;

      const parentText = clean($(el).parent().text());
      const afterLabel = parentText
        .substring(parentText.indexOf(rawLabel) + rawLabel.length)
        .trim()
        .replace(/^[:\s]+/, "");
      const value = afterLabel.split(/\n/)[0]?.trim() || "";

      if (lowerLabel.startsWith("job class") || lowerLabel.includes("classification")) {
        if (currentBlock.classification) {
          jobBlocks.push(currentBlock);
          currentBlock = {};
        }
        currentBlock.classification = value;
      } else if (lowerLabel.includes("employer") || lowerLabel.includes("contractor") || lowerLabel.includes("company")) {
        currentBlock.contractor = value;
      } else if (lowerLabel.includes("positions") && (lowerLabel.includes("requested") || lowerLabel.includes("positons"))) {
        const num = value.match(/(\d+)/);
        if (num) currentBlock.numCalls = num[1];
      } else if (lowerLabel.startsWith("duration")) {
        currentBlock.duration = value;
      } else if (lowerLabel.startsWith("hourly wage") || lowerLabel.startsWith("wage")) {
        currentBlock.wage = value;
      } else if (lowerLabel.startsWith("worksite") || lowerLabel.startsWith("report to") || lowerLabel.includes("location")) {
        if (value.length > 2 && value.length < 200) currentBlock.location = value;
      } else if (lowerLabel.startsWith("comment") || lowerLabel.startsWith("requirement") || lowerLabel.startsWith("skills")) {
        currentBlock.comments = value.substring(0, 500);
      }
    });

    if (currentBlock.classification || currentBlock.contractor) {
      jobBlocks.push(currentBlock);
    }

    for (const block of jobBlocks) {
      const classification = classifyTrade(block.classification || "");
      const numPositions = parseInt(block.numCalls || "0", 10) || 0;
      const wage = block.wage || extractWage(block.comments || "") || "";
      const duration = block.duration || extractDuration(block.comments || "") || "";
      const rawText = Object.entries(block)
        .map(([k, v]) => `${k}: ${v}`)
        .join(" | ");
      const now = nowEastern();

      listings.push({
        source_local: localNumber,
        source_url: sourceUrl,
        scraped_at: now,
        job_title: `${classification || "Job Call"}${numPositions > 0 ? ` — ${numPositions} position(s)` : ""}`,
        classification,
        contractor: block.contractor || "",
        location: block.location || "",
        wage,
        benefits: "",
        post_date: nowDateEastern(),
        num_positions: numPositions,
        duration,
        requirements: block.comments || "",
        referral_info: "",
        schedule: duration,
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

export const unionActiveAdapter: BoardAdapter = {
  name: ADAPTER_NAME,

  canHandle(board: BoardEntry): boolean {
    const lower = board.jobBoardUrl.toLowerCase();
    return (
      board.platform === "UnionActive" ||
      lower.includes("unionactive") ||
      lower.includes("jobcalls_view") ||
      lower.includes("view_page.cfm") ||
      lower.includes("view_article.cfm")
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
      const listings = parseUnionActive($, board.localNumber, finalUrl || board.jobBoardUrl);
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
