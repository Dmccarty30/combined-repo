/**
 * Job Calls Scraper — Rebuilt with tailored parsers per local union site type.
 *
 * Target fields per job call:
 *   contractor, classification, duration, wage, location, numCalls
 *
 * Site types with dedicated parsers:
 *   - workingsystems (#42, #77, #84, #429): Table + detail panels with bold labels
 *   - unionactive_table (#44, #449, #53): UnionActive with table + bold label details
 *   - contractor_sections (#66): h3 headings per contractor with text blocks
 *   - webflow_cards (#1249): div.job-collection-item with labeled field grids
 *   - structured_text (#611, #714, #104): Labeled text blocks (Location:, Hours:, Pay:)
 *   - openjobs (#193, #769, #141): Open Jobs/Calls CMS with bold labels
 *   - blog_posts (#760): WordPress blog with h2 date headings + article content
 *   - custom_table (#113, #424): HTML tables with Contractor/Call/Qty columns
 *   - custom_wordpress (#586): Ottawa-style with structured job listings
 *   - google_sheets (#379): Published Google Sheets
 *   - generic: Fallback for unrecognized formats
 */

import * as cheerio from "cheerio";

const SCRAPE_TIMEOUT = 20000;
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36";

// ============================================================================
// Data Model
// ============================================================================

export interface JobCall {
  contractor: string;
  classification: string;
  duration: string;
  wage: string;
  location: string;
  numCalls: number | null;
  sourceUrl: string;
  rawText: string;
  // legacy compat
  title: string;
  description: string;
  numWorkers: number | null;
  datePosted: string;
  reportDate: string;
  reportTime: string;
}

export interface ScrapeResult {
  localNumber: number;
  success: boolean;
  jobCalls: JobCall[];
  pageTitle: string;
  scrapedAt: string;
  errorMessage?: string;
  siteType: string;
}

// ============================================================================
// Helpers
// ============================================================================

async function fetchPage(
  url: string
): Promise<{ html: string; status: number; finalUrl: string } | null> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), SCRAPE_TIMEOUT);
    const response = await fetch(url, {
      headers: {
        "User-Agent": USER_AGENT,
        Accept:
          "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.5",
        "Accept-Encoding": "gzip, deflate",
      },
      signal: controller.signal,
      redirect: "follow",
    });
    clearTimeout(timeout);
    const html = await response.text();
    return { html, status: response.status, finalUrl: response.url };
  } catch (error: any) {
    console.error(`[Scraper] Fetch failed ${url}: ${error.message}`);
    return null;
  }
}

function clean(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** Map of localNumber → specific site type override */
const LOCAL_SITE_OVERRIDES: Record<number, string> = {
  66: "contractor_sections",
  1249: "webflow_cards",
  77: "workingsystems",
  84: "workingsystems",
  429: "workingsystems",
  400: "workingsystems",
  443: "workingsystems",
  702: "workingsystems",
  876: "workingsystems",
  995: "workingsystems",
  44: "unionactive_table",
  449: "unionactive_table",
  53: "unionactive_table",
  245: "unionactive_table",
  532: "unionactive_table",
  768: "unionactive_table",
  1250: "unionactive_table",
  1426: "unionactive_table",
  17: "unionactive_structured",
  111: "ibew111_webflow_cms",
  611: "structured_text",
  714: "structured_text",
  104: "structured_text",
  193: "openjobs",
  769: "openjobs",
  141: "openjobs",
  917: "openjobs",
  71: "openjobs",
  760: "blog_posts",
  113: "custom_table",
  424: "custom_table",
  586: "custom_wordpress",
  379: "google_sheets",
  474: "bold_calls",
  12: "bold_calls",
  146: "bold_calls",
  307: "structured_text",
  342: "unionactive_table",
  369: "structured_text",
  558: "structured_text",
  601: "structured_text",
  676: "structured_text",
  776: "openjobs",
  1316: "structured_text",
  1579: "structured_text",
  1701: "structured_text",
  222: "ibew222_html_table",
  // Local 111 uses Webflow CMS with dispatch_cms-item cards + separate Pathways page
  42: "webflow_dispatch",
  70: "unionactive_html_table",
};

function detectSiteType(
  url: string,
  localNumber: number,
  $?: cheerio.CheerioAPI
): string {
  // Explicit overrides first
  if (LOCAL_SITE_OVERRIDES[localNumber]) return LOCAL_SITE_OVERRIDES[localNumber];

  const lower = url.toLowerCase();
  if (lower.includes("workingsystems.com")) return "workingsystems";
  if (lower.includes("unionworx.cloud")) return "unionworx";
  if (lower.includes("docs.google.com/spreadsheets")) return "google_sheets";
  if (lower.includes("nepconnect.com")) return "login_required";
  if (
    lower.includes("unionactive") ||
    lower.includes("jobcalls_view") ||
    lower.includes("view_page.cfm") ||
    lower.includes("view_article.cfm")
  )
    return "unionactive_table";

  if ($) {
    if ($(".job-collection-item").length > 0) return "webflow_cards";
    if ($("h3.panel-title").length >= 3) return "contractor_sections";
  }

  if (lower.includes("openjobs") || lower.includes("opencallouts") || lower.includes("open-calls"))
    return "openjobs";
  return "generic";
}

function makeCall(
  partial: {
    contractor?: string;
    classification?: string;
    duration?: string;
    wage?: string;
    location?: string;
    numCalls?: number | null;
    rawText?: string;
  },
  sourceUrl: string
): JobCall {
  const contractor = partial.contractor || "";
  const classification = partial.classification || "";
  const numCalls = partial.numCalls ?? null;
  const titleParts: string[] = [];
  if (contractor) titleParts.push(contractor);
  if (classification) titleParts.push(classification);
  if (numCalls) titleParts.push(`(${numCalls})`);
  const title = titleParts.join(" — ") || "Job Call";

  return {
    contractor,
    classification,
    duration: partial.duration || "",
    wage: partial.wage || "",
    location: partial.location || "",
    numCalls,
    sourceUrl,
    rawText: partial.rawText || "",
    // legacy compat
    title,
    description: partial.rawText?.substring(0, 1000) || "",
    numWorkers: numCalls,
    datePosted: new Date().toISOString().split("T")[0],
    reportDate: "",
    reportTime: "",
  };
}

// ============================================================================
// Extraction helpers — pull specific fields from text
// ============================================================================

function extractClassification(text: string): string {
  const patterns: Array<{ re: RegExp; label: string }> = [
    { re: /journeyman\s*lineman/i, label: "Journeyman Lineman" },
    { re: /apprentice\s*lineman/i, label: "Apprentice Lineman" },
    { re: /construction\s*lineman/i, label: "Construction Lineman" },
    { re: /cable\s*splicer/i, label: "Cable Splicer" },
    { re: /trans(?:mission)?\s*tech/i, label: "Transmission Technician" },
    { re: /general\s*foreman/i, label: "General Foreman" },
    { re: /sub[\s-]*foreman/i, label: "Sub-Foreman" },
    { re: /\bforeman\b/i, label: "Foreman" },
    { re: /\bgroundman\b/i, label: "Groundman" },
    { re: /\boperator\b/i, label: "Operator" },
    { re: /\btechnician\b/i, label: "Technician" },
    { re: /tree\s*trimmer/i, label: "Tree Trimmer" },
    { re: /\blineman\b/i, label: "Lineman" },
    { re: /\bwireman\b/i, label: "Wireman" },
    { re: /\belectrician\b/i, label: "Electrician" },
  ];
  for (const { re, label } of patterns) {
    if (re.test(text)) return label;
  }
  // Abbreviations
  if (/\bJL\b/.test(text)) return "Journeyman Lineman";
  if (/\bJW\b/.test(text)) return "Journeyman Wireman";
  if (/\bJY\b/.test(text)) return "Journeyman Lineman";
  if (/\bCW\b/.test(text)) return "Construction Wireman";
  return "";
}

function extractDuration(text: string): string {
  const patterns = [
    /(\d+\s*\/\s*\d+(?:\s*(?:nights?|days?))?(?:\s+\d+\/\d+)?)/i, // 6/10 nights, 5/10 1/8
    /(\d+\s*[-x×]\s*\d+(?:'?s)?)/i, // 5x10s, 4-10s, 5-8s, 6-10's, 4-10's
    /(\d+\s*[-x×]\s*\d+(?:\s*hour)?s?)/i, // 5x10 hours
    /(\d+\s*(?:hrs?|hours?)\s*(?:per\s*(?:day|week))?)/i, // 40+ hrs, 50hrs
    /((?:mon(?:day)?|tue|wed|thu|fri|sat|sun)[\s-]+(?:mon|tue|wed|thu|fri|sat|sun)[\s,]*\d+\s*(?:hrs?|hours?))/i,
  ];
  for (const p of patterns) {
    const m = text.match(p);
    if (m) return clean(m[1]);
  }
  return "";
}

function extractWage(text: string): string {
  const patterns = [
    /\$\s*(\d+(?:\.\d{1,2})?)\s*(?:\/?\s*(?:hr|hour|per\s*hour))?/i,
    /(?:wage|pay|rate|scale)[:\s]*\$?\s*(\d+(?:\.\d{1,2})?)/i,
    /\$\s*(\d+(?:\.\d{1,2})?)\s*(?:per\s*diem)?/i,
  ];
  for (const p of patterns) {
    const m = text.match(p);
    if (m) {
      const val = parseFloat(m[1]);
      // Filter out phone numbers, zip codes, etc.
      if (val >= 10 && val <= 500) return `$${m[1]}`;
    }
  }
  // Check for "Scale Pay" or "Per Diem" mentions
  if (/scale\s*pay/i.test(text)) return "Scale Pay";
  const pdMatch = text.match(/\$\s*(\d+)\s*(?:per\s*diem|pd)/i);
  if (pdMatch) return `$${pdMatch[1]} Per Diem`;
  return "";
}

function extractLocation(text: string): string {
  const patterns = [
    /(?:location|worksite|work\s+(?:is\s+)?in|report\s+to|work\s+area)[:\s]+(?:the\s+)?([A-Z][A-Za-z\s,.']+?(?:,\s*[A-Z]{2})?)(?:\s*(?:area|region|$|\.|,\s*(?:must|need|call|contact|report)))/i,
    /(?:location|worksite)[:\s]+([A-Z][A-Za-z\s,.']+?)(?:\s*$|\s*(?:Job|Notes|Shift|Men))/i,
  ];
  for (const p of patterns) {
    const m = text.match(p);
    if (m) {
      const loc = clean(m[1]);
      if (loc.length > 3 && loc.length < 100) return loc;
    }
  }
  return "";
}

function extractNumCalls(text: string): number | null {
  const patterns = [
    /(\d+)\s*[-–]?\s*(?:JY|JL|JW|CW)\b/i,
    /(\d+)\s*[-–]?\s*(?:journeyman|apprentice|construction)\s*(?:lineman|wireman)/i,
    /(\d+)\s*[-–]?\s*(?:lineman|cable\s*splicer|groundman|operator|foreman|technician|wireman|electrician)s?/i,
    /need(?:ed|s)?\s*[:.]?\s*(\d+)/i,
    /(\d+)\s*(?:needed|requested|required|open|available)/i,
    /(?:positions?\s*(?:requested|available|open))\s*[:.]?\s*(\d+)/i,
    /qty[:\s]*(\d+)/i,
    /men\s*needed\s*[:.]?\s*(\d+)/i,
  ];
  for (const p of patterns) {
    const m = text.match(p);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > 0 && n < 500) return n;
    }
  }
  return null;
}

function extractContractor(text: string): string {
  const patterns = [
    /(?:contractor|company|employer)[:\s]+([A-Z][A-Za-z\s&.,'-]+?)(?:\s*[-–|]|\s*$)/i,
    /(?:for|with)\s+([A-Z][A-Za-z\s&.,'-]+?(?:Inc|LLC|Corp|Co|Electric|Power|Energy|Construction|Services|Utility|Line)\.?)/i,
  ];
  for (const p of patterns) {
    const m = text.match(p);
    if (m) return clean(m[1]);
  }
  return "";
}

// ============================================================================
// PARSER: WorkingSystems (#42, #77, #84, #429)
// Table with Employer/City/StartDate + expandable detail panels with bold labels:
// "Job Class:", "Positions Requested:", "Duration:", "Report In:", "Worksite:"
// ============================================================================

function parseWorkingSystems(
  $: cheerio.CheerioAPI,
  localNumber: number,
  sourceUrl: string
): JobCall[] {
  const calls: JobCall[] = [];

  // Strategy 1: Find detail panels with bold labels
  // Each job has a section with bold labels like "Job Class:", "Positions Requested:", etc.
  const panels = $(".panel-body, .detail-panel, [id^='detail'], [id^='job']");

  // Strategy 2: Parse the page text for structured job blocks
  // WorkingSystems pages have a pattern: contractor name (bold) followed by labeled fields
  const bodyHtml = $("body").html() || "";

  // Find all <strong>/<b> elements that contain job field labels
  const jobBlocks: Array<Record<string, string>> = [];
  let currentBlock: Record<string, string> = {};

  $("strong, b").each((_, el) => {
    const label = clean($(el).text());
    const lowerLabel = label.toLowerCase().replace(/[:\s]+$/, "");

    if (
      lowerLabel === "job class" ||
      lowerLabel === "job classification"
    ) {
      // Start a new block if we already have data
      if (currentBlock.classification || currentBlock.contractor) {
        jobBlocks.push(currentBlock);
      }
      currentBlock = {};
      // Get the text after this bold element
      const nextText = clean(
        $(el).parent().text().replace(label, "").trim() ||
          $(el)
            .nextAll()
            .first()
            .text()
            .trim()
      );
      currentBlock.classification = nextText.split(/[,.\n]/)[0]?.trim() || "";
    } else if (lowerLabel === "positions requested" || lowerLabel === "positons requested") {
      const nextText = clean(
        $(el).parent().text().replace(label, "").trim() ||
          $(el).nextAll().first().text().trim()
      );
      const num = nextText.match(/(\d+)/);
      if (num) currentBlock.numCalls = num[1];
    } else if (lowerLabel === "duration") {
      const nextText = clean(
        $(el).parent().text().replace(label, "").trim() ||
          $(el).nextAll().first().text().trim()
      );
      currentBlock.duration = nextText.split(/[.\n]/)[0]?.trim() || "";
    } else if (lowerLabel === "worksite" || lowerLabel === "report to") {
      const nextText = clean(
        $(el).parent().text().replace(label, "").trim() ||
          $(el).nextAll().first().text().trim()
      );
      if (!currentBlock.location && nextText.length > 2 && nextText.length < 200) {
        currentBlock.location = nextText.split(/[.\n]/)[0]?.trim() || "";
      }
    } else if (lowerLabel === "report in") {
      const nextText = clean(
        $(el).parent().text().replace(label, "").trim() ||
          $(el).nextAll().first().text().trim()
      );
      currentBlock.reportIn = nextText.split(/[.\n]/)[0]?.trim() || "";
    } else if (lowerLabel === "comment" || lowerLabel === "comments") {
      const nextText = clean(
        $(el).parent().text().replace(label, "").trim() ||
          $(el).nextAll().first().text().trim()
      );
      currentBlock.comments = nextText.substring(0, 500);
    }
  });
  // Push last block
  if (currentBlock.classification || currentBlock.contractor) {
    jobBlocks.push(currentBlock);
  }

  // Also try to extract contractor from the table rows
  // WorkingSystems tables have: Employer | City | Start Date columns
  const tableRows = $("table tr");
  const employers: string[] = [];
  tableRows.each((i, row) => {
    if (i === 0) return; // skip header
    const cells = $(row).find("td");
    if (cells.length >= 3) {
      const employer = clean($(cells[0]).text());
      const city = clean($(cells[1]).text());
      if (employer && employer.length > 2 && employer.length < 100) {
        employers.push(employer);
      }
    }
  });

  // Match employers to job blocks
  for (let i = 0; i < jobBlocks.length; i++) {
    const block = jobBlocks[i];
    const contractor = employers[i] || block.contractor || "";
    const rawParts: string[] = [];
    if (contractor) rawParts.push(`Contractor: ${contractor}`);
    if (block.classification) rawParts.push(`Classification: ${block.classification}`);
    if (block.duration) rawParts.push(`Duration: ${block.duration}`);
    if (block.location) rawParts.push(`Location: ${block.location}`);
    if (block.numCalls) rawParts.push(`Positions: ${block.numCalls}`);
    if (block.comments) rawParts.push(`Comments: ${block.comments}`);

    calls.push(
      makeCall(
        {
          contractor,
          classification: block.classification || extractClassification(block.comments || ""),
          duration: block.duration || "",
          wage: extractWage(block.comments || block.duration || ""),
          location: block.location || "",
          numCalls: block.numCalls ? parseInt(block.numCalls, 10) : null,
          rawText: rawParts.join(" | "),
        },
        sourceUrl
      )
    );
  }

  // If no structured blocks found, try table-only extraction
  if (calls.length === 0 && employers.length > 0) {
    tableRows.each((i, row) => {
      if (i === 0) return;
      const cells = $(row).find("td");
      if (cells.length < 3) return;
      const employer = clean($(cells[0]).text());
      const city = clean($(cells[1]).text());
      if (employer && employer.length > 2) {
        calls.push(
          makeCall(
            {
              contractor: employer,
              location: city,
              rawText: clean($(row).text()),
            },
            sourceUrl
          )
        );
      }
    });
  }

  return calls;
}

// ============================================================================
// PARSER: UnionActive Table (#44, #449, #53)
// Table with Employer/City/StartDate + bold label detail sections
// ============================================================================

function parseUnionActiveTable(
  $: cheerio.CheerioAPI,
  localNumber: number,
  sourceUrl: string
): JobCall[] {
  const calls: JobCall[] = [];

  // UnionActive sites use Knockout.js and embed job data as JavaScript
  // new OpenJob(EMPLOYER_NAME, CONTACT_PERSON, ADDRESS_1, ADDRESS_2, CITY,
  //   ZIP, WORKSITE_DESCRIPTION, WORKSITE_CODE, START_DATE,
  //   JOB_CLASS_DESCRIPTION[9], BOOK_NAME[10], AVAILABLE[11],
  //   JOB_REQUEST_TABLE_ID[12], JOB_REQUEST_ID[13], MEMBER_TABLE_ID[14],
  //   WEB_BID_ENABLED[15], OVERRIDE_FLAGS[16], SHORT_CALL[17],
  //   POSITIONS_REQUESTED[18], POSITIONS_FILLED[19], BOOK_DESCRIPTION[20],
  //   BOOK_PRIORITY_DESCRIPTION[21], COMMENT[22], EMPLOYER_CODE[23],
  //   HOURLY_WAGE[24], JOB_CLASS_CODE[25], JOB_DURATION[26],
  //   REGION_CODE[27], REJECTION_PENALTY[28], REPORT_IN_TIME[29],
  //   REPORT_TO_CONTACT_TABLE_ID[30], REPORT_TO_LOCATION_CODE[31],
  //   REQUEST_DATE[32], SUB_REGION_CODE[33], CALL_BY_NAME[34],
  //   PRIORITY[35], REQUEST_NOTE[36], SKILLS[37], CONDITIONS[38])

  const html = $.html();

  // Extract all new OpenJob(...) calls from the embedded JavaScript
  const openJobRegex = /new\s+OpenJob\s*\(([^)]+)\)/g;
  let match: RegExpExecArray | null;

  while ((match = openJobRegex.exec(html)) !== null) {
    try {
      // Parse the constructor arguments
      // Arguments are comma-separated, with strings in quotes and nulls
      const argsStr = match[1];
      const args: (string | number | null)[] = [];

      // Use a simple state machine to parse comma-separated values
      // handling quoted strings with escaped quotes
      let i = 0;
      while (i < argsStr.length) {
        // Skip whitespace
        while (i < argsStr.length && /\s/.test(argsStr[i])) i++;
        if (i >= argsStr.length) break;

        if (argsStr[i] === '"') {
          // Quoted string
          let str = "";
          i++; // skip opening quote
          while (i < argsStr.length && argsStr[i] !== '"') {
            if (argsStr[i] === '\\' && i + 1 < argsStr.length) {
              str += argsStr[i + 1];
              i += 2;
            } else {
              str += argsStr[i];
              i++;
            }
          }
          i++; // skip closing quote
          args.push(str);
        } else if (argsStr.substring(i, i + 4) === "null") {
          args.push(null);
          i += 4;
        } else if (/[0-9.-]/.test(argsStr[i])) {
          // Number
          let numStr = "";
          while (i < argsStr.length && /[0-9.-]/.test(argsStr[i])) {
            numStr += argsStr[i];
            i++;
          }
          args.push(parseFloat(numStr));
        } else if (argsStr[i] === "'") {
          // Single-quoted string
          let str = "";
          i++;
          while (i < argsStr.length && argsStr[i] !== "'") {
            if (argsStr[i] === '\\' && i + 1 < argsStr.length) {
              str += argsStr[i + 1];
              i += 2;
            } else {
              str += argsStr[i];
              i++;
            }
          }
          i++;
          args.push(str);
        }

        // Skip comma and whitespace
        while (i < argsStr.length && (argsStr[i] === ',' || /\s/.test(argsStr[i]))) i++;
      }

      // Map positional args to named fields
      const employer = typeof args[0] === "string" ? args[0] : "";
      const address = typeof args[2] === "string" ? args[2] : "";
      const city = typeof args[4] === "string" ? args[4] : "";
      const worksiteDesc = typeof args[6] === "string" ? args[6] : "";
      const worksiteCode = typeof args[7] === "string" ? args[7] : "";
      const startDate = typeof args[8] === "string" ? args[8] : "";
      const jobClass = typeof args[9] === "string" ? args[9] : "";
      const positionsRequested = typeof args[18] === "number" ? args[18] : null;
      const positionsFilled = typeof args[19] === "number" ? args[19] : 0;
      const comment = typeof args[22] === "string" ? args[22] : "";
      const hourlyWage = typeof args[24] === "number" ? args[24] : null;
      const jobDuration = typeof args[26] === "string" ? args[26] : "";
      const requestNote = typeof args[36] === "string" ? args[36] : "";
      const skills = typeof args[37] === "string" ? args[37] : "";
      const conditions = typeof args[38] === "string" ? args[38] : "";

      if (!employer) continue;

      // Build location from city first (most readable), then worksite
      // Filter out worksite descriptions that are actually schedule/comment text
      const isValidLocation = (s: string) =>
        s.length > 1 &&
        s.length < 100 &&
        !/\d+\s*hrs?/i.test(s) &&
        !/per\s*diem/i.test(s) &&
        !/no\s+per/i.test(s) &&
        !/\d+\s*[-x\/]\s*\d+/i.test(s);
      const location = city ||
        (worksiteDesc && isValidLocation(worksiteDesc) ? worksiteDesc : "") ||
        worksiteCode || "";

      // Extract duration from comments (e.g., "6/10 nights", "5-8s", "4-10s")
      // Comments typically contain the actual schedule info
      const allText = [comment, requestNote, jobDuration].filter(Boolean).join(" ");
      const durationStr = extractDuration(allText) || jobDuration || "";

      // Calculate available positions
      const available = positionsRequested !== null
        ? positionsRequested - (positionsFilled || 0)
        : null;
      const numCalls = available !== null && available > 0 ? available : positionsRequested;

      // Build wage string
      const wageStr = hourlyWage ? `$${hourlyWage.toFixed(2)}/hr` : "";

      const rawParts: string[] = [];
      if (employer) rawParts.push(`Contractor: ${employer}`);
      if (jobClass) rawParts.push(`Classification: ${jobClass}`);
      if (durationStr) rawParts.push(`Duration: ${durationStr}`);
      if (wageStr) rawParts.push(`Wage: ${wageStr}`);
      if (location) rawParts.push(`Location: ${location}`);
      if (numCalls) rawParts.push(`Positions: ${numCalls}`);
      if (startDate) rawParts.push(`Start: ${startDate}`);
      if (skills) rawParts.push(`Skills: ${skills}`);
      if (conditions) rawParts.push(`Type: ${conditions}`);
      if (requestNote) rawParts.push(`Notes: ${requestNote}`);
      if (comment) rawParts.push(`Comment: ${comment}`);

      calls.push(
        makeCall(
          {
            contractor: employer,
            classification: jobClass || extractClassification(conditions || comment || ""),
            duration: durationStr,
            wage: wageStr || extractWage(comment || ""),
            location,
            numCalls,
            rawText: rawParts.join(" | "),
          },
          sourceUrl
        )
      );
    } catch {
      // Skip malformed entries
      continue;
    }
  }

  // Fallback: if no OpenJob data found, try parsing bold labels from HTML
  if (calls.length === 0) {
    const jobBlocks: Array<Record<string, string>> = [];
    let currentBlock: Record<string, string> = {};

    $("strong, b").each((_, el) => {
      const rawLabel = clean($(el).text());
      const lowerLabel = rawLabel.toLowerCase().replace(/[:\s]+$/, "").trim();

      // Skip status messages
      if (
        lowerLabel.includes("you have signed") ||
        lowerLabel.includes("not marked") ||
        lowerLabel.includes("sign-up not allowed") ||
        lowerLabel.includes("is closed") ||
        lowerLabel.includes("bidding is") ||
        lowerLabel.includes("viewing is") ||
        lowerLabel.includes("administrative") ||
        lowerLabel.includes("must login") ||
        lowerLabel.includes("no open jobs")
      ) {
        return;
      }

      const parentText = clean($(el).parent().text());
      const afterLabel = parentText
        .substring(parentText.indexOf(rawLabel) + rawLabel.length)
        .trim()
        .replace(/^[:\s]+/, "");
      const value = afterLabel.split(/\n/)[0]?.trim() || "";

      if (lowerLabel.startsWith("job class")) {
        if (currentBlock.classification) {
          jobBlocks.push(currentBlock);
          currentBlock = {};
        }
        currentBlock.classification = value;
      } else if (lowerLabel.includes("positions requested") || lowerLabel.includes("positons requested")) {
        const num = value.match(/(\d+)/);
        if (num) currentBlock.numCalls = num[1];
      } else if (lowerLabel.startsWith("duration")) {
        currentBlock.duration = value;
      } else if (lowerLabel.startsWith("hourly wage")) {
        currentBlock.wage = value;
      } else if (lowerLabel.startsWith("worksite") || lowerLabel.startsWith("report to")) {
        if (value.length > 2 && value.length < 200) currentBlock.location = value;
      } else if (lowerLabel.startsWith("comment") || lowerLabel.startsWith("requirement")) {
        currentBlock.comments = value.substring(0, 500);
      }
    });

    if (currentBlock.classification) jobBlocks.push(currentBlock);

    for (const block of jobBlocks) {
      if (!block.classification) continue;
      calls.push(
        makeCall(
          {
            contractor: block.contractor || "",
            classification: block.classification,
            duration: block.duration || "",
            wage: block.wage || extractWage(block.comments || ""),
            location: block.location || "",
            numCalls: block.numCalls ? parseInt(block.numCalls, 10) : null,
            rawText: Object.entries(block)
              .map(([k, v]) => `${k}: ${v}`)
              .join(" | "),
          },
          sourceUrl
        )
      );
    }
  }

  return calls;
}

// ============================================================================
// PARSER: UnionActive Text (#111)
// h2 headings for classifications with (count) in separate h2, text blocks
// ============================================================================

function parseUnionActiveText(
  $: cheerio.CheerioAPI,
  localNumber: number,
  sourceUrl: string
): JobCall[] {
  const calls: JobCall[] = [];
  const bodyText = clean($("body").text());

  // #111 pattern: h2 headings like "Journeyman Lineman" followed by h2 "(0)"
  // Also has h3 "Manpower Requests" section with actual job details
  const h2s = $("h2");
  const classifications: Array<{ name: string; count: number }> = [];
  
  h2s.each((i, el) => {
    const text = clean($(el).text());
    const countMatch = text.match(/^\((\d+)\)$/);
    if (countMatch && classifications.length > 0) {
      classifications[classifications.length - 1].count = parseInt(countMatch[1], 10);
      return;
    }
    const cls = extractClassification(text);
    if (cls) {
      classifications.push({ name: cls, count: 0 });
    }
  });

  // Only report classifications with count > 0
  for (const cls of classifications) {
    if (cls.count > 0) {
      calls.push(
        makeCall(
          {
            classification: cls.name,
            numCalls: cls.count,
            rawText: `${cls.name}: ${cls.count} open`,
          },
          sourceUrl
        )
      );
    }
  }

  return calls;
}

// ============================================================================
// PARSER: Contractor Sections (#66)
// h3.panel-title per contractor, "No Job Calls" filtering, text blocks
// ============================================================================

function parseContractorSections(
  $: cheerio.CheerioAPI,
  localNumber: number,
  sourceUrl: string
): JobCall[] {
  const calls: JobCall[] = [];
  const panels = $("h3.panel-title");

  panels.each((_, heading) => {
    const contractorName = clean($(heading).text());
    if (!contractorName || contractorName.length < 2) return;

    // Get the content after this heading until the next heading
    const panel = $(heading).closest(".panel, .panel-default, .accordion-group");
    const bodyEl = panel.length
      ? panel.find(".panel-body, .panel-collapse, .collapse")
      : $(heading).nextUntil("h3");
    const sectionText = clean(bodyEl.text());

    // Skip "No Job Calls" sections
    if (/no\s+job\s+calls?\s+at\s+this\s+time/i.test(sectionText)) return;
    if (sectionText.length < 15) return;

    // Parse individual job blocks within the section
    // Pattern: "2- JY Lineman\n40-60 Hours...\nScale Pay / $100 Per Diem\nWork is in..."
    const jobPattern =
      /(\d+)\s*[-–]\s*((?:JY|JL|JW|Construction)?\s*(?:Lineman|Cable\s*Splicer|Groundman|Operator|Foreman|Technician|Trans\s*Tech)[s']?)/gi;
    const matches: Array<{ index: number; num: number; cls: string }> = [];
    let m;
    while ((m = jobPattern.exec(sectionText)) !== null) {
      matches.push({ index: m.index, num: parseInt(m[1], 10), cls: clean(m[2]) });
    }

    if (matches.length > 0) {
      for (let i = 0; i < matches.length; i++) {
        const start = matches[i].index;
        const end = i + 1 < matches.length ? matches[i + 1].index : sectionText.length;
        const blockText = sectionText.substring(start, end);

        calls.push(
          makeCall(
            {
              contractor: contractorName,
              classification: extractClassification(matches[i].cls) || extractClassification(blockText),
              duration: extractDuration(blockText),
              wage: extractWage(blockText),
              location: extractLocation(blockText),
              numCalls: matches[i].num,
              rawText: `${contractorName}: ${clean(blockText)}`,
            },
            sourceUrl
          )
        );
      }
    } else {
      // Whole section as one call
      const cls = extractClassification(sectionText);
      if (cls || sectionText.toLowerCase().includes("call")) {
        calls.push(
          makeCall(
            {
              contractor: contractorName,
              classification: cls,
              duration: extractDuration(sectionText),
              wage: extractWage(sectionText),
              location: extractLocation(sectionText),
              numCalls: extractNumCalls(sectionText),
              rawText: `${contractorName}: ${sectionText.substring(0, 500)}`,
            },
            sourceUrl
          )
        );
      }
    }
  });

  return calls;
}

// ============================================================================
// PARSER: Webflow Cards (#1249)
// div.job-collection-item with labeled field grids
// ============================================================================

function parseWebflowCards(
  $: cheerio.CheerioAPI,
  localNumber: number,
  sourceUrl: string
): JobCall[] {
  const calls: JobCall[] = [];

  // Known field labels used in Webflow grid_conditional divs
  const KNOWN_LABELS = [
    "job number", "company", "job status", "men needed",
    "shift", "duration", "benefits", "type of work",
    "location", "notes",
  ];

  $(".job-collection-item.w-dyn-item").each((_, card) => {
    const fields: Record<string, string> = {};

    // Each card has a .row div containing multiple div.w-layout-grid.grid_conditional
    // Each grid div contains the label AND value concatenated as text (e.g., "CompanyO'Connell")
    // Skip grids with class "w-condition-invisible" (empty/hidden fields)
    $(card)
      .find(".w-layout-grid.grid_conditional")
      .each((_, gridDiv) => {
        // Skip invisible/empty fields
        if ($(gridDiv).hasClass("w-condition-invisible")) return;

        const fullText = $(gridDiv).text().trim();
        if (!fullText) return;

        // Try to split label from value by matching known labels
        for (const label of KNOWN_LABELS) {
          const regex = new RegExp(`^(${label})(.+)$`, "is");
          const match = fullText.match(regex);
          if (match) {
            fields[label] = clean(match[2]);
            return;
          }
        }
      });

    // Fallback: parse the full card text with regex if grid parsing found nothing
    if (Object.keys(fields).length === 0) {
      const cardText = clean($(card).text());
      // Skip date header cards ("Call(s) for dispatch on...")
      if (cardText.match(/call\(s\)\s*for\s*dispatch/i)) return;

      for (const label of KNOWN_LABELS) {
        const nextLabels = KNOWN_LABELS.filter(l => l !== label).map(l => l.replace(/\s+/g, "\\s+")).join("|");
        const regex = new RegExp(`${label.replace(/\s+/g, "\\s+")}\\s*(.+?)(?=(?:${nextLabels})|$)`, "is");
        const match = cardText.match(regex);
        if (match) {
          fields[label] = clean(match[1]);
        }
      }
    }

    const contractor = fields["company"] || "";
    const menNeeded = fields["men needed"] || "";
    const shift = fields["shift"] || "";
    const location = fields["location"] || "";
    const notes = fields["notes"] || "";
    const benefits = fields["benefits"] || "";
    const typeOfWork = fields["type of work"] || "";
    const duration = fields["duration"] || "";

    // Skip empty cards or date headers
    if (!contractor && !menNeeded && !location) return;

    const numMatch = menNeeded.match(/(\d+)/);
    const numCalls = numMatch ? parseInt(numMatch[1], 10) : null;

    const rawParts: string[] = [];
    if (contractor) rawParts.push(`Contractor: ${contractor}`);
    if (menNeeded) rawParts.push(`Men Needed: ${menNeeded}`);
    if (shift) rawParts.push(`Shift: ${shift}`);
    if (location) rawParts.push(`Location: ${location}`);
    if (benefits) rawParts.push(`Benefits: ${benefits}`);
    if (typeOfWork) rawParts.push(`Type: ${typeOfWork}`);
    if (notes) rawParts.push(`Notes: ${notes}`);

    calls.push(
      makeCall(
        {
          contractor,
          classification: extractClassification(menNeeded || typeOfWork || notes),
          duration: shift || duration || extractDuration(notes),
          wage: extractWage(benefits || notes),
          location,
          numCalls,
          rawText: rawParts.join(" | "),
        },
        sourceUrl
      )
    );
  });

  return calls;
}

// ============================================================================
// PARSER: Structured Text (#611, #714, #104)
// Labeled text blocks with Location:, Hours Worked:, Pay scale:, etc.
// ============================================================================

function parseStructuredText(
  $: cheerio.CheerioAPI,
  localNumber: number,
  sourceUrl: string
): JobCall[] {
  const calls: JobCall[] = [];

  if (localNumber === 611) {
    // #611: Webflow-style with numbered job sections (h2 "1", "2", "3"...)
    // Job blocks have: Location, Hours Worked, Pay scale, Job Requirements
    const bodyText = $("body").text();
    // Split by job block markers
    const blocks = bodyText.split(/(?=(?:Location|Contractor|Company)[A-Za-z\s]*[:\n])/i);
    
    // Better approach: find all bold/strong labels
    const jobEntries: Array<Record<string, string>> = [];
    let current: Record<string, string> = {};

    // Look for structured content in the main content area
    $("div, section, article").each((_, el) => {
      const text = $(el).text();
      if (text.length < 50 || text.length > 5000) return;

      // Check for labeled fields
      const locationMatch = text.match(/Location\s*([A-Z][A-Za-z\s,.']+?)(?=\s*(?:Job Require|Hours Worked|Pay|Normal Start|$))/i);
      const hoursMatch = text.match(/Hours\s*Worked\s*([\d\/x\s-]+s?)/i);
      const payMatch = text.match(/Pay\s*(?:scale)?\s*\$?([\d.]+)/i);
      const contractorMatch = text.match(/(?:^|\n)([A-Z][A-Za-z\s&.,'-]+?)\s*(?:\d{1,2}[\/.-]\d{1,2})/);

      if (locationMatch || hoursMatch || payMatch) {
        const entry: Record<string, string> = {};
        if (locationMatch) entry.location = clean(locationMatch[1]);
        if (hoursMatch) entry.duration = clean(hoursMatch[1]);
        if (payMatch) entry.wage = `$${payMatch[1]}`;
        if (contractorMatch) entry.contractor = clean(contractorMatch[1]);

        // Extract classification and numCalls from surrounding text
        entry.classification = extractClassification(text);
        const numCalls = extractNumCalls(text);
        if (numCalls) entry.numCalls = String(numCalls);
        entry.rawText = clean(text).substring(0, 500);

        // Only add if it has meaningful data
        if (entry.location || entry.contractor || entry.classification) {
          jobEntries.push(entry);
        }
      }
    });

    // Deduplicate by location+contractor
    const seen = new Set<string>();
    for (const entry of jobEntries) {
      const key = `${entry.contractor || ""}|${entry.location || ""}|${entry.classification || ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      calls.push(
        makeCall(
          {
            contractor: entry.contractor || "",
            classification: entry.classification || "",
            duration: entry.duration || "",
            wage: entry.wage || "",
            location: entry.location || "",
            numCalls: entry.numCalls ? parseInt(entry.numCalls, 10) : null,
            rawText: entry.rawText || "",
          },
          sourceUrl
        )
      );
    }
  } else if (localNumber === 714) {
    // #714: Bold contractor names with "Required:", "Start Date:", "Length of Call:" labels
    const jobBlocks: Array<Record<string, string>> = [];
    let current: Record<string, string> = {};

    $("strong, b").each((_, el) => {
      const text = clean($(el).text());
      const lower = text.toLowerCase();

      if (lower.startsWith("required:")) {
        const value = text.replace(/^required:\s*/i, "");
        current.classification = value || extractClassification(
          clean($(el).parent().text())
        );
      } else if (lower.startsWith("start date:") || lower.startsWith("start:")) {
        current.startDate = text.replace(/^start\s*(?:date)?:\s*/i, "");
      } else if (lower.startsWith("approximate") || lower.startsWith("length of call")) {
        const parentText = clean($(el).parent().text());
        const durMatch = parentText.match(/(?:length of call|approximate)[:\s]*(.+?)(?=$|\n)/i);
        if (durMatch) current.duration = clean(durMatch[1]);
      } else if (
        text.length > 3 &&
        text.length < 150 &&
        !lower.includes("last name") &&
        !lower.includes("card number") &&
        !lower.includes("login") &&
        /[A-Z]/.test(text[0])
      ) {
        // Contractor name — save previous block and start new one
        if (current.contractor || current.classification) {
          jobBlocks.push(current);
        }
        current = { contractor: text };
      }
    });
    if (current.contractor || current.classification) {
      jobBlocks.push(current);
    }

    for (const block of jobBlocks) {
      if (!block.contractor) continue;
      const rawParts: string[] = [];
      if (block.contractor) rawParts.push(block.contractor);
      if (block.classification) rawParts.push(`Classification: ${block.classification}`);
      if (block.duration) rawParts.push(`Duration: ${block.duration}`);
      if (block.startDate) rawParts.push(`Start: ${block.startDate}`);

      // Try to extract numCalls from the classification text
      const numCalls = extractNumCalls(block.classification || block.contractor);

      calls.push(
        makeCall(
          {
            contractor: block.contractor.replace(/\s*\d{1,2}\.\d{1,2}\.\d{2,4}.*$/, "").trim(),
            classification: block.classification ? extractClassification(block.classification) : "",
            duration: block.duration || "",
            wage: extractWage(block.contractor + " " + (block.classification || "")),
            location: extractLocation(block.classification || ""),
            numCalls,
            rawText: rawParts.join(" | "),
          },
          sourceUrl
        )
      );
    }
  } else if (localNumber === 104) {
    // #104: h3 location headings with Address/Contact/Email bold labels
    $("h3").each((_, h3) => {
      const heading = clean($(h3).text());
      if (heading.length < 3 || heading.length > 100) return;
      // Skip non-location headings
      if (
        heading.toLowerCase().includes("current open") ||
        heading.toLowerCase().includes("referral") ||
        heading.toLowerCase().includes("upcoming") ||
        heading.toLowerCase().includes("connect")
      )
        return;

      // This heading is a location — get the content after it
      const nextContent = $(h3).nextUntil("h3").text();
      const fullText = clean(nextContent);
      if (fullText.length < 10) return;

      calls.push(
        makeCall(
          {
            location: heading,
            classification: extractClassification(fullText),
            numCalls: extractNumCalls(fullText),
            rawText: `${heading}: ${fullText.substring(0, 500)}`,
          },
          sourceUrl
        )
      );
    });
  }

  return calls;
}

// ============================================================================
// PARSER: UnionActive Structured (#17)
// Single-column tables with bold field labels: COMPANY, LOCATION, NEED, TYPE OF WORK, SHIFT, HOURS CURRENTLY WORKING, REQUIREMENTS, OTHER INCENTIVES
// NEED field contains slash-separated numbers that must be summed
// ============================================================================

function parseUnionActiveStructured(
  $: cheerio.CheerioAPI,
  localNumber: number,
  sourceUrl: string
): JobCall[] {
  const calls: JobCall[] = [];

  // Find all single-column tables containing job call data
  // Each table represents one job call with fields as rows
  $("table").each((_, table) => {
    const rows = $(table).find("tr");
    if (rows.length < 3) return; // Need at least COMPANY, LOCATION, NEED

    const jobData: Record<string, string> = {};

    // Extract field-value pairs from table rows
    rows.each((_, row) => {
      const cells = $(row).find("td");
      if (cells.length === 0) return;

      const rowText = clean($(row).text());
      // Look for bold field labels like "COMPANY:", "NEED:", etc.
      const match = rowText.match(/^([A-Z\s]+?):\s*(.+)$/);
      if (match) {
        const field = match[1].trim();
        const value = clean(match[2]);
        jobData[field] = value;
      }
    });

    // Skip if no COMPANY field found
    if (!jobData["COMPANY"]) return;

    // Parse NEED field: can be "3" or "2 / 3 / 3" (sum to get total)
    let numCalls: number | null = null;
    if (jobData["NEED"]) {
      const needParts = jobData["NEED"].split("/").map((s) => {
        const num = parseInt(clean(s), 10);
        return isNaN(num) ? 0 : num;
      });
      numCalls = needParts.reduce((a, b) => a + b, 0) || null;
    }

    // Extract wage from OTHER INCENTIVES field
    let wage = "";
    if (jobData["OTHER INCENTIVES"]) {
      const wageMatch = jobData["OTHER INCENTIVES"].match(/(\$[\d,]+(?:\.\d{2})?)/);
      if (wageMatch) wage = wageMatch[1];
    }

    // Build raw text for reference
    const rawParts = [
      jobData["COMPANY"],
      jobData["LOCATION"],
      jobData["TYPE OF WORK"],
      jobData["SHIFT"],
      jobData["HOURS CURRENTLY WORKING"],
      jobData["REQUIREMENTS"],
      jobData["OTHER INCENTIVES"],
    ].filter(Boolean);

    calls.push(
      makeCall(
        {
          contractor: jobData["COMPANY"] || "",
          location: jobData["LOCATION"] || "",
          classification: `${jobData["TYPE OF WORK"] || ""} ${jobData["SHIFT"] || ""}`.trim(),
          duration: jobData["HOURS CURRENTLY WORKING"] || "",
          wage,
          numCalls,
          rawText: rawParts.join(" | "),
        },
        sourceUrl
      )
    );
  });

  return calls;
}

// ============================================================================
// PARSER: Open Jobs/Calls (#193, #769, #141)
// Custom CMS with bold contractor names and job details
// ============================================================================

function parseOpenJobs(
  $: cheerio.CheerioAPI,
  localNumber: number,
  sourceUrl: string
): JobCall[] {
  const calls: JobCall[] = [];

  // These sites typically have an "Open Jobs" or "Jobs Available" section
  // with bold contractor names followed by classification/schedule/location details

  // Strategy: Find bold elements that look like contractor names or job headers
  const jobBlocks: Array<Record<string, string>> = [];
  let current: Record<string, string> = {};

  // For #769 and #141, look for the main content area
  const contentArea = $(".contentArea, .content, main, article, #content").first();
  const container = contentArea.length ? contentArea : $("body");

  // Get all text content and split by bold elements
  $("strong, b", container).each((_, el) => {
    const text = clean($(el).text());
    const lower = text.toLowerCase();

    // Skip navigation/boilerplate
    if (
      lower.includes("last name") ||
      lower.includes("card number") ||
      lower.includes("member login") ||
      lower.includes("ibew local") ||
      lower.length < 3
    )
      return;

    // Check if this is a contractor/job header
    if (
      text.length > 3 &&
      text.length < 200 &&
      /[A-Z]/.test(text[0])
    ) {
      // Get the surrounding text for context
      const parentText = clean($(el).parent().text());
      const surroundingText = parentText.substring(0, 1000);

      // If it contains classification info, it's a job entry
      const cls = extractClassification(surroundingText);
      const numCalls = extractNumCalls(surroundingText);
      const duration = extractDuration(surroundingText);
      const location = extractLocation(surroundingText);
      const wage = extractWage(surroundingText);

      if (cls || numCalls || text.toLowerCase().includes("call")) {
        calls.push(
          makeCall(
            {
              contractor: text.replace(/\s*\d{4}.*$/, "").trim(),
              classification: cls,
              duration,
              wage,
              location,
              numCalls,
              rawText: surroundingText.substring(0, 500),
            },
            sourceUrl
          )
        );
      }
    }
  });

  return calls;
}

// ============================================================================
// PARSER: Blog Posts (#760)
// WordPress blog with h2 "Job Post : DATE" headings + article content
// ============================================================================

function parseBlogPosts(
  $: cheerio.CheerioAPI,
  localNumber: number,
  sourceUrl: string
): JobCall[] {
  const calls: JobCall[] = [];

  // #760: Each job post has an h2 "Job Post : DATE" heading followed by article content
  $("article, .post, .entry-content").each((_, article) => {
    const heading = $(article).find("h2").first().text();
    if (!heading.toLowerCase().includes("job post")) return;

    const content = clean($(article).text());
    if (content.length < 30) return;

    // Extract job details from the post content
    const contractor = extractContractor(content);
    const cls = extractClassification(content);
    const numCalls = extractNumCalls(content);
    const duration = extractDuration(content);
    const wage = extractWage(content);
    const location = extractLocation(content);

    calls.push(
      makeCall(
        {
          contractor,
          classification: cls,
          duration,
          wage,
          location,
          numCalls,
          rawText: content.substring(0, 500),
        },
        sourceUrl
      )
    );
  });

  // If no articles found, try h2 headings directly
  if (calls.length === 0) {
    $("h2").each((_, h2) => {
      const heading = clean($(h2).text());
      if (!heading.toLowerCase().includes("job post")) return;

      const nextContent = $(h2).nextUntil("h2").text();
      const content = clean(nextContent);
      if (content.length < 20) return;

      calls.push(
        makeCall(
          {
            contractor: extractContractor(content),
            classification: extractClassification(content),
            duration: extractDuration(content),
            wage: extractWage(content),
            location: extractLocation(content),
            numCalls: extractNumCalls(content),
            rawText: content.substring(0, 500),
          },
          sourceUrl
        )
      );
    });
  }

  return calls;
}

// ============================================================================
// PARSER: IBEW 222 HTML Table
// Standard HTML <table> with columns: #, Classification, Work Type, Location,
// Contractor, Per Diem, Hours, Notes/Requirements, Bid
// Two tables: Florida CBA + Puerto Rico PLA
// ============================================================================

function parseIbew222HtmlTable(
  $: cheerio.CheerioAPI,
  localNumber: number,
  sourceUrl: string
): JobCall[] {
  const calls: JobCall[] = [];

  // Find tables that have the specific header pattern: #, Classification, Work Type, ...
  // Only process innermost tables (skip parent tables that contain nested job tables)
  $("table").each((_, table) => {
    // Skip tables that contain nested tables with Classification headers
    const nestedTables = $(table).find("table");
    let hasNestedJobTable = false;
    nestedTables.each((_, nested) => {
      if ($(nested).text().includes("Classification") && $(nested).text().includes("Work Type")) {
        hasNestedJobTable = true;
      }
    });
    if (hasNestedJobTable) return;

    const rows = $(table).find("> tbody > tr, > tr");
    let isJobTable = false;

    rows.each((rowIdx, row) => {
      const cells = $(row).find("td");
      if (cells.length < 7) return;

      const cellTexts = cells.map((_, cell) => clean($(cell).text())).get();
      const rowText = cellTexts.join(" | ");

      // Detect header row by checking for "Classification" and "Work Type"
      if (
        cellTexts.some((t) => t.toLowerCase().includes("classification")) &&
        cellTexts.some((t) => t.toLowerCase().includes("work type"))
      ) {
        isJobTable = true;
        return; // skip header row
      }

      // Skip disclaimer/note rows
      if (
        rowText.toLowerCase().includes("please note") ||
        rowText.toLowerCase().includes("subject to change") ||
        cellTexts[0].toLowerCase().includes("please")
      ) {
        return;
      }

      // Only parse data rows in a confirmed job table
      if (!isJobTable) return;

      // Columns: [0]=#, [1]=Classification, [2]=Work Type, [3]=Location,
      //          [4]=Contractor, [5]=Per Diem, [6]=Hours, [7]=Notes, [8]=Bid
      const numCallsStr = cellTexts[0] || "";
      const classification = cellTexts[1] || "";
      const workType = cellTexts[2] || "";
      const location = cellTexts[3] || "";
      const contractor = cellTexts[4] || "";
      const perDiem = cellTexts[5] || "";
      const hours = cellTexts[6] || "";
      const notes = cellTexts[7] || "";

      // Skip empty/invalid rows
      if (!classification || !contractor) return;

      // Parse number of calls from first column
      const numMatch = numCallsStr.match(/(\d+)/);
      const numCalls = numMatch ? parseInt(numMatch[1], 10) : 1;

      // Build wage string from per diem
      const wage = perDiem || "";

      // Build duration from hours
      const duration = hours || "";

      // Build full description
      const fullDesc = [
        classification,
        workType,
        location,
        contractor,
        perDiem ? `Per Diem: ${perDiem}` : "",
        hours ? `Hours: ${hours}` : "",
        notes ? `Notes: ${notes}` : "",
      ]
        .filter(Boolean)
        .join(" | ");

      calls.push(
        makeCall(
          {
            contractor,
            classification: `${classification}${workType ? " - " + workType : ""}`,
            duration,
            wage,
            location,
            numCalls,
            rawText: fullDesc,
          },
          sourceUrl
        )
      );
    });
  });

  return calls;
}

// ============================================================================
// PARSER: IBEW Local 111 Webflow CMS (#111)
// Uses .dispatch_cms-item.w-dyn-item cards with .dispatch_row label/input pairs
// Scrapes BOTH the main dispatch page AND the Pathways page
// ============================================================================

async function parseIbew111WebflowCms(
  $: cheerio.CheerioAPI,
  localNumber: number,
  sourceUrl: string
): Promise<JobCall[]> {
  // Parse cards from the already-loaded page
  const calls = parseIbew111Cards($, sourceUrl);

  // Also fetch the Pathways page if we're on the main dispatch page
  if (sourceUrl.includes("/dispatch") && !sourceUrl.includes("pathways")) {
    try {
      const pathwaysUrl = sourceUrl.replace("/dispatch", "/pathways-job-calls");
      const pathResult = await fetchPage(pathwaysUrl);
      if (pathResult && pathResult.status < 400) {
        const $p = cheerio.load(pathResult.html);
        const pathwayCalls = parseIbew111Cards($p, pathwaysUrl);
        // Mark pathway calls with "[Pathways]" prefix in classification
        pathwayCalls.forEach((c) => {
          c.classification = `[Pathways] ${c.classification}`;
          c.title = `[Pathways] ${c.title}`;
        });
        calls.push(...pathwayCalls);
      }
    } catch (e) {
      // Pathways page fetch failed - continue with main calls only
    }
  }

  return calls;
}

function parseIbew111Cards(
  $: cheerio.CheerioAPI,
  sourceUrl: string
): JobCall[] {
  const calls: JobCall[] = [];

  $(".dispatch_cms-item.w-dyn-item").each((_, item) => {
    const fields: Record<string, string> = {};

    // Extract label/value pairs from .dispatch_row elements
    $(item)
      .find(".dispatch_row")
      .each((_, row) => {
        const labelEl = $(row).find(".dispatch_label");
        const inputEl = $(row).find(".dispatch_input");
        if (labelEl.length && inputEl.length) {
          const label = clean(labelEl.text()).toLowerCase();
          const value = clean(inputEl.text());
          if (value && value !== "N/A" && value !== "Download File") {
            fields[label] = value;
          }
        }
      });

    // Also check for qualifications in dropdown
    const qualEl = $(item).find(".qual .dispatch-paragraph");
    if (qualEl.length) {
      const qualText = clean(qualEl.text());
      if (qualText) fields["qualifications"] = qualText;
    }

    const contractor = fields["company"] || "";
    const classification = fields["class"] || "";
    const numJobs = fields["number of jobs"] || "";
    const location = fields["job location"] || "";
    const hours = fields["hours"] || "";
    const wage = fields["wage"] || "";
    const sub = fields["sub"] || "";
    const startDate = fields["starting date"] || "";
    const agreement = fields["agreement"] || "";
    const qualifications = fields["qualifications"] || fields["special qualifications"] || "";

    // Skip empty cards or header cards
    if (!contractor && !classification) return;

    const numMatch = numJobs.match(/(\d+)/);
    const numCalls = numMatch ? parseInt(numMatch[1], 10) : null;

    // Per diem is in the "sub" field; wage is the hourly rate
    const perDiem = sub && sub !== "$0" && sub !== "0" ? sub : "";
    const wageDisplay = [wage, perDiem ? `PD: ${perDiem}` : ""].filter(Boolean).join(" | ");

    const rawParts: string[] = [];
    if (contractor) rawParts.push(`Company: ${contractor}`);
    if (classification) rawParts.push(`Class: ${classification}`);
    if (numJobs) rawParts.push(`# Jobs: ${numJobs}`);
    if (location) rawParts.push(`Location: ${location}`);
    if (hours) rawParts.push(`Hours: ${hours}`);
    if (wage) rawParts.push(`Wage: ${wage}`);
    if (perDiem) rawParts.push(`Per Diem: ${perDiem}`);
    if (startDate) rawParts.push(`Start: ${startDate}`);
    if (agreement) rawParts.push(`Agreement: ${agreement}`);
    if (qualifications) rawParts.push(`Quals: ${qualifications}`);

    calls.push(
      makeCall(
        {
          contractor,
          classification,
          duration: hours,
          wage: wageDisplay,
          location,
          numCalls,
          rawText: rawParts.join(" | "),
        },
        sourceUrl
      )
    );
  });

  return calls;
}

// ============================================================================
// PARSER: Webflow Dispatch Cards (#42)
// Uses .cc-dispatch-item cards with .dispatch_label / .dispatch_input pairs
// ============================================================================

function parseWebflowDispatch(
  $: cheerio.CheerioAPI,
  localNumber: number,
  sourceUrl: string
): JobCall[] {
  const calls: JobCall[] = [];

  $(".cc-dispatch-item").each((_, item) => {
    const fields: Record<string, string> = {};

    $(item)
      .find(".dispatch_label")
      .each((_, label) => {
        const labelText = $(label)
          .text()
          .trim()
          .toLowerCase()
          .replace(/:$/, "");
        const valueEl = $(label)
          .closest(".dispatch_row")
          .find(".dispatch_input .dispatch-paragraph")
          .first();
        const value = clean(valueEl.text());
        if (value && value !== "N/A") fields[labelText] = value;
      });

    const contractor = fields["contractor"] || "";
    const classification = fields["class"] || "";
    const perDiem = fields["per diem"] || "";
    const workType = fields["type"] || "";
    const hours = fields["hours"] || "";
    const city = fields["city"] || "";
    const notes = fields["notes/requirements"] || fields["notes"] || "";
    const onboarding = fields["onboarding date"] || "";
    const numNeeded = fields["# needed"] || fields["number needed"] || "";

    // Skip empty cards
    if (!contractor && !classification) return;

    const numMatch = numNeeded.match(/(\d+)/);
    const numCalls = numMatch ? parseInt(numMatch[1], 10) : null;

    const wage = perDiem && perDiem.toLowerCase() !== "no" ? perDiem : "";
    const duration = hours || "";

    const rawParts: string[] = [];
    if (contractor) rawParts.push(`Contractor: ${contractor}`);
    if (classification) rawParts.push(`Class: ${classification}`);
    if (workType) rawParts.push(`Type: ${workType}`);
    if (city) rawParts.push(`Location: ${city}`);
    if (hours) rawParts.push(`Hours: ${hours}`);
    if (perDiem) rawParts.push(`Per Diem: ${perDiem}`);
    if (notes) rawParts.push(`Notes: ${notes}`);
    if (onboarding) rawParts.push(`Onboarding: ${onboarding}`);

    calls.push(
      makeCall(
        {
          contractor,
          classification: classification || extractClassification(workType || notes),
          duration,
          wage,
          location: city,
          numCalls,
          rawText: rawParts.join(" | "),
        },
        sourceUrl
      )
    );
  });

  return calls;
}

// ============================================================================
// PARSER: UnionActive HTML Table (#70)
// Tables with Contractor/Classification/Work Type headers (generic column order)
// ============================================================================

function parseUnionActiveHtmlTable(
  $: cheerio.CheerioAPI,
  localNumber: number,
  sourceUrl: string
): JobCall[] {
  const calls: JobCall[] = [];

  $("table").each((_, table) => {
    // Get header from thead OR first row
    let headers: string[] = [];
    const theadRow = $(table).find("> thead > tr").first();
    const bodyRows = $(table).find("> tbody > tr");
    const allRows = $(table).find("> tbody > tr, > tr");

    if (theadRow.length > 0) {
      // Headers are in thead
      theadRow.find("th, td").each((_, cell) => { headers.push(clean($(cell).text()).toLowerCase()); });
    } else if (allRows.length >= 2) {
      // Headers are in first row
      allRows.first().find("td, th").each((_, cell) => { headers.push(clean($(cell).text()).toLowerCase()); });
    }

    if (headers.length < 2) return;

    // Must have "contractor" in headers
    const contractorIdx = headers.findIndex((h) => h.includes("contractor"));
    if (contractorIdx === -1) return;

    // Map header positions
    const classIdx = headers.findIndex((h) => h.includes("classification") || h.includes("class"));
    const workTypeIdx = headers.findIndex((h) => h.includes("work type") || h.includes("type"));
    const scaleIdx = headers.findIndex((h) => h.includes("scale") || h.includes("wage") || h.includes("pay"));
    const hoursIdx = headers.findIndex((h) => h.includes("hours") || h.includes("schedule") || h.includes("days"));
    const pdIdx = headers.findIndex((h) => h.includes("pd") || h.includes("per diem") || h.includes("perdiem"));
    const notesIdx = headers.findIndex((h) => h.includes("notes") || h.includes("requirements") || h.includes("comments"));
    const locationIdx = headers.findIndex((h) => h.includes("location") || h.includes("city") || h.includes("area"));

    // Data rows: use tbody rows if thead exists, otherwise skip first row
    const dataRows = theadRow.length > 0 ? bodyRows : allRows.slice(1);
    dataRows.each((_, row) => {
      const cells = $(row).find("td");
      if (cells.length < 2) return;

      const cellTexts: string[] = [];
      cells.each((_, cell) => { cellTexts.push(clean($(cell).text())); });

      const contractor = contractorIdx >= 0 ? cellTexts[contractorIdx] || "" : "";
      const classification = classIdx >= 0 ? cellTexts[classIdx] || "" : "";
      const workType = workTypeIdx >= 0 ? cellTexts[workTypeIdx] || "" : "";
      const scale = scaleIdx >= 0 ? cellTexts[scaleIdx] || "" : "";
      const hours = hoursIdx >= 0 ? cellTexts[hoursIdx] || "" : "";
      const perDiem = pdIdx >= 0 ? cellTexts[pdIdx] || "" : "";
      const notes = notesIdx >= 0 ? cellTexts[notesIdx] || "" : "";
      const location = locationIdx >= 0 ? cellTexts[locationIdx] || "" : "";

      // Skip empty rows
      if (!contractor && !classification) return;

      // Extract number of calls from classification text (e.g., "2 OP" or "2 JL")
      const numMatch = classification.match(/^(\d+)\s+/);
      const numCalls = numMatch ? parseInt(numMatch[1], 10) : extractNumCalls(cellTexts.join(" "));
      const cleanClass = numMatch ? classification.replace(/^\d+\s+/, "") : classification;

      // Build wage from scale + per diem
      const wage = perDiem || extractWage(scale) || "";
      const duration = hours || "";

      const fullDesc = cellTexts.filter(Boolean).join(" | ");

      calls.push(
        makeCall(
          {
            contractor,
            classification: `${cleanClass}${workType ? " - " + workType : ""}`,
            duration,
            wage,
            location: location || notes || "",
            numCalls,
            rawText: fullDesc,
          },
          sourceUrl
        )
      );
    });
  });

  return calls;
}

// ============================================================================
// PARSER: Custom Table (#113, #424)
// HTML tables with Contractor/Call/Qty columns
// ============================================================================

function parseCustomTable(
  $: cheerio.CheerioAPI,
  localNumber: number,
  sourceUrl: string
): JobCall[] {
  const calls: JobCall[] = [];

  $("table").each((_, table) => {
    const headers = $(table)
      .find("th, thead td")
      .map((_, th) => clean($(th).text()).toLowerCase())
      .get();

    // Identify column indices
    const contractorIdx = headers.findIndex(
      (h) => h.includes("contractor") || h.includes("employer") || h.includes("company")
    );
    const callIdx = headers.findIndex(
      (h) => h.includes("call") || h.includes("description") || h.includes("occupation")
    );
    const qtyIdx = headers.findIndex(
      (h) => h.includes("qty") || h.includes("quantity") || h.includes("need")
    );
    const infoIdx = headers.findIndex((h) => h.includes("info") || h.includes("detail"));

    $(table)
      .find("tbody tr, tr")
      .each((i, row) => {
        if (i === 0 && $(row).find("th").length > 0) return; // skip header row
        const cells = $(row).find("td");
        if (cells.length < 2) return;

        const cellTexts = cells.map((_, cell) => clean($(cell).text())).get();
        const rowText = cellTexts.join(" | ");
        if (rowText.length < 10) return;

        const contractor =
          contractorIdx >= 0 ? cellTexts[contractorIdx] || "" : cellTexts[0] || "";
        const callInfo = callIdx >= 0 ? cellTexts[callIdx] || "" : "";
        const qty = qtyIdx >= 0 ? cellTexts[qtyIdx] || "" : "";
        const info = infoIdx >= 0 ? cellTexts[infoIdx] || "" : "";
        const fullText = `${contractor} ${callInfo} ${qty} ${info}`;

        const qtyNum = qty.match(/(\d+)/);

        calls.push(
          makeCall(
            {
              contractor,
              classification: extractClassification(callInfo || fullText),
              duration: extractDuration(info || fullText),
              wage: extractWage(info || fullText),
              location: extractLocation(info || fullText),
              numCalls: qtyNum ? parseInt(qtyNum[1], 10) : extractNumCalls(fullText),
              rawText: rowText,
            },
            sourceUrl
          )
        );
      });
  });

  return calls;
}

// ============================================================================
// PARSER: Custom WordPress (#586 Ottawa)
// Structured job listings with contractor, classification, shift, location
// ============================================================================

function parseCustomWordpress(
  $: cheerio.CheerioAPI,
  localNumber: number,
  sourceUrl: string
): JobCall[] {
  const calls: JobCall[] = [];

  // #586: "AVAILABLE JOBS" section with structured listings
  // Pattern: Contractor Name + classification + "In Town"/"Out of Town" + location + date
  const bodyText = $("body").text();

  // Look for job entries that follow the pattern:
  // "Contractor Name - # Classification In/Out Town ContractorLocation"
  const sections = bodyText.split(/(?=\d+\s+(?:Apprentice|Journeyperson|Journeyman|Foreman|Operator))/i);

  for (const section of sections) {
    if (section.length < 20 || section.length > 2000) continue;

    const numMatch = section.match(/^(\d+)\s+(Apprentice|Journeyperson|Journeyman|Foreman|Operator)/i);
    if (!numMatch) continue;

    const numCalls = parseInt(numMatch[1], 10);
    const classification = numMatch[2];

    // Extract contractor — usually follows "In Town" or "Out of Town"
    const contractorMatch = section.match(
      /(?:In Town|Out of Town)\s+([A-Z][A-Za-z\s&.,'-]+?)(?=\s*(?:View|$|\n))/i
    );
    const contractor = contractorMatch ? clean(contractorMatch[1]) : "";

    // Extract location
    const locationMatch = section.match(
      /(?:View on Google Maps|area|location)[^A-Z]*([A-Z][A-Za-z\s,.']+?)(?=\s*(?:View|$|\n|Feb|Jan|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec))/i
    );
    const location = locationMatch ? clean(locationMatch[1]) : "";

    // Extract duration/shift info
    const shiftMatch = section.match(/(?:shift|hours?)[:\s]*([^\n.]+)/i);
    const duration = shiftMatch ? clean(shiftMatch[1]) : "";

    calls.push(
      makeCall(
        {
          contractor,
          classification,
          duration,
          location,
          numCalls,
          rawText: clean(section).substring(0, 500),
        },
        sourceUrl
      )
    );
  }

  return calls;
}

// ============================================================================
// PARSER: Google Sheets (#379)
// ============================================================================

function parseGoogleSheets(
  $: cheerio.CheerioAPI,
  localNumber: number,
  sourceUrl: string
): JobCall[] {
  const calls: JobCall[] = [];

  $("table tbody tr").each((i, row) => {
    if (i === 0) return;
    const cells = $(row).find("td");
    if (cells.length < 2) return;

    const cellTexts = cells.map((_, cell) => clean($(cell).text())).get();
    const rowText = cellTexts.join(" | ");
    if (rowText.replace(/\|/g, "").trim().length < 10) return;

    calls.push(
      makeCall(
        {
          contractor: cellTexts[0] || "",
          classification: extractClassification(rowText),
          duration: extractDuration(rowText),
          wage: extractWage(rowText),
          location: cellTexts.length > 2 ? cellTexts[2] || "" : "",
          numCalls: extractNumCalls(rowText),
          rawText: rowText,
        },
        sourceUrl
      )
    );
  });

  return calls;
}

// ============================================================================
// PARSER: Bold Calls (#474, #12, #426, #583, #700)
// Sites with bold text describing job calls in natural language.
// Pattern: "N Regular call to CONTRACTOR" or "We Have N Calls"
// ============================================================================

function parseBoldCalls(
  $: cheerio.CheerioAPI,
  localNumber: number,
  sourceUrl: string
): JobCall[] {
  const calls: JobCall[] = [];

  // Get all bold text elements
  const boldTexts: string[] = [];
  $("strong, b").each((_, el) => {
    const text = clean($(el).text());
    if (text.length > 10) boldTexts.push(text);
  });

  // Also get full body text for context
  const bodyText = clean($("body").text());

  // Strategy 1: Look for "N Regular/Short call to/for CONTRACTOR" pattern
  // This is used by #474 Memphis style and #12 Pueblo style
  // Use two separate patterns: one for "call to" and one for "call for"
  const callPatterns = [
    /(\d+)\s*(?:Regular|Short|Emergency|Special|courtesy)?\s*call(?:s)?\s+to\s+([A-Z][A-Za-z\s&.,'-]+?)(?::|\.|This)/gi,
    /(\d+)\s*(?:Regular|Short|Emergency|Special|courtesy)?\s*call(?:s)?\s+for\s+(?:local\s*\d+\s+)?(?:\d+\s*(?:JW|JL|JY|CW)\s*)?([A-Z][A-Za-z\s&.,'-]+?)(?:Project|Classification|Number|This|:|\.|$)/gi,  ];
  let match;
  for (const callPattern of callPatterns) {
    while ((match = callPattern.exec(bodyText)) !== null) {
      const numCalls = parseInt(match[1], 10);
      let contractor = clean(match[2]);
      // Clean up contractor name
      contractor = contractor.replace(/\s+$/, "").trim();
      if (numCalls < 1 || numCalls > 100 || contractor.length < 2) continue;
      // Skip summary lines like "We Have 3 Calls for Monday"
      if (/^(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.test(contractor)) continue;

    // Get context after this match for details
      const afterMatch = bodyText.substring(match.index, match.index + 1000);
      const cls = extractClassification(afterMatch);
      const duration = extractDuration(afterMatch);
      const wage = extractWage(afterMatch);
      const location = extractLocation(afterMatch);

      calls.push(
        makeCall(
          {
            contractor,
            classification: cls || (localNumber === 474 ? "Journeyman Wireman" : ""),
            duration,
            wage,
            location,
            numCalls,
            rawText: afterMatch.substring(0, 500),
          },
          sourceUrl
        )
      );
    }
  }

  // Strategy 2: Look for contractor names followed by job details in bold text
  // Used by #12 Pueblo, #583 El Paso, #700 Ft Smith, #426 Sioux Falls
  if (calls.length === 0) {
    for (const text of boldTexts) {
      const lower = text.toLowerCase();

      // Skip boilerplate/navigation text
      if (
        lower.includes("last name") ||
        lower.includes("card number") ||
        lower.includes("login") ||
        lower.includes("resign") ||
        lower.includes("dispatch code") ||
        lower.includes("all calls") ||
        lower.includes("wages and benefits") ||
        lower.includes("job line") ||
        lower.includes("unemployed") ||
        lower.includes("letter of introduction") ||
        lower.includes("office hours") ||
        lower.includes("view old") ||
        lower.includes("calendar") ||
        lower.includes("classification") ||
        lower.includes("ibew member") ||
        lower.includes("copyright") ||
        lower.includes("privacy")
      )
        continue;

      // Must contain job-related keywords
      const hasJobKeyword =
        lower.includes("call") ||
        lower.includes("lineman") ||
        lower.includes("wireman") ||
        lower.includes("journeyman") ||
        lower.includes("apprentice") ||
        lower.includes("groundman") ||
        lower.includes("foreman") ||
        lower.includes("operator") ||
        lower.includes("electrician") ||
        lower.includes("contractor") ||
        lower.includes("hire") ||
        lower.includes("report") ||
        /\d+\s*[-x\/]\s*\d+/.test(text); // schedule pattern

      if (!hasJobKeyword) continue;

      const contractor = extractContractor(text);
      const cls = extractClassification(text);
      const numCalls = extractNumCalls(text);
      const duration = extractDuration(text);
      const wage = extractWage(text);
      const location = extractLocation(text);

      if (contractor || cls || numCalls) {
        calls.push(
          makeCall(
            {
              contractor,
              classification: cls,
              duration,
              wage,
              location,
              numCalls,
              rawText: text.substring(0, 500),
            },
            sourceUrl
          )
        );
      }
    }
  }

  return calls;
}

// ============================================================================
// PARSER: Generic (fallback)
// ============================================================================

function parseGeneric(
  $: cheerio.CheerioAPI,
  localNumber: number,
  sourceUrl: string
): JobCall[] {
  const calls: JobCall[] = [];

  // Strategy 1: Bold labels (common pattern across many sites)
  const jobBlocks: Array<Record<string, string>> = [];
  let current: Record<string, string> = {};

  $("strong, b").each((_, el) => {
    const text = clean($(el).text());
    const lower = text.toLowerCase();

    // Skip boilerplate
    if (
      lower.includes("last name") ||
      lower.includes("card number") ||
      lower.includes("member login") ||
      lower.includes("copyright") ||
      lower.includes("privacy") ||
      text.length < 3
    )
      return;

    const parentText = clean($(el).parent().text());

    // Known labels
    if (lower.startsWith("job class")) {
      const value = parentText.replace(text, "").trim().split(/[.\n]/)[0] || "";
      current.classification = value;
    } else if (lower.includes("position") && lower.includes("request")) {
      const value = parentText.replace(text, "").trim();
      const num = value.match(/(\d+)/);
      if (num) current.numCalls = num[1];
    } else if (lower.startsWith("worksite") || lower.startsWith("report to") || lower.startsWith("location")) {
      const value = parentText.replace(text, "").trim().split(/[.\n]/)[0] || "";
      if (value.length > 2 && value.length < 200) current.location = value;
    } else if (lower.startsWith("duration") || lower.startsWith("schedule")) {
      const value = parentText.replace(text, "").trim().split(/[.\n]/)[0] || "";
      current.duration = value;
    } else if (
      text.length > 3 &&
      text.length < 150 &&
      /[A-Z]/.test(text[0]) &&
      !lower.includes("open") &&
      !lower.includes("available") &&
      !lower.includes("book") &&
      !lower.includes("on the")
    ) {
      // Possible contractor name
      if (current.contractor || current.classification) {
        jobBlocks.push(current);
      }
      current = { contractor: text };
    }
  });
  if (current.contractor || current.classification) {
    jobBlocks.push(current);
  }

  for (const block of jobBlocks) {
    if (!block.contractor && !block.classification) continue;
    // Require at least one structured field beyond just a contractor name
    // to avoid picking up random bold text as job calls
    const hasStructuredData =
      block.classification ||
      block.numCalls ||
      block.location ||
      block.duration ||
      block.wage;
    if (!hasStructuredData && block.contractor) {
      // Check if the contractor text itself contains job keywords
      const lower = block.contractor.toLowerCase();
      const hasJobKeyword =
        lower.includes("call") ||
        lower.includes("lineman") ||
        lower.includes("wireman") ||
        lower.includes("journeyman") ||
        lower.includes("electrician") ||
        lower.includes("foreman") ||
        lower.includes("groundman");
      if (!hasJobKeyword) continue;
    }
    calls.push(
      makeCall(
        {
          contractor: block.contractor || "",
          classification: block.classification
            ? extractClassification(block.classification)
            : "",
          duration: block.duration || "",
          wage: extractWage(block.comments || ""),
          location: block.location || "",
          numCalls: block.numCalls ? parseInt(block.numCalls, 10) : null,
          rawText: Object.values(block).join(" | "),
        },
        sourceUrl
      )
    );
  }

  // Strategy 2: Tables
  if (calls.length === 0) {
    $("table").each((_, table) => {
      const rows = $(table).find("tr");
      if (rows.length < 2) return;

      rows.each((i, row) => {
        if (i === 0) return;
        const cells = $(row).find("td");
        if (cells.length < 2) return;
        const rowText = clean($(row).text());
        if (rowText.length < 15) return;

        const lower = rowText.toLowerCase();
        if (
          lower.includes("lineman") ||
          lower.includes("call") ||
          lower.includes("contractor") ||
          lower.includes("journeyman") ||
          lower.includes("apprentice") ||
          lower.includes("groundman") ||
          lower.includes("foreman") ||
          lower.includes("operator") ||
          lower.includes("wireman")
        ) {
          const cellTexts = cells.map((_, cell) => clean($(cell).text())).get();
          calls.push(
            makeCall(
              {
                contractor: cellTexts[0] || "",
                classification: extractClassification(rowText),
                duration: extractDuration(rowText),
                wage: extractWage(rowText),
                location: cellTexts.length > 2 ? cellTexts[1] || "" : "",
                numCalls: extractNumCalls(rowText),
                rawText: rowText,
              },
              sourceUrl
            )
          );
        }
      });
    });
  }

  return calls;
}

// ============================================================================
// Noise filter and deduplication
// ============================================================================

function isNoise(text: string): boolean {
  const lower = text.toLowerCase();
  if (
    lower.includes("display: flex") ||
    lower.includes("background-color:") ||
    lower.includes("function ") ||
    lower.includes("font-size:") ||
    lower.includes("padding:") ||
    lower.includes("@media") ||
    lower.includes("!important")
  )
    return true;
  if (
    lower.includes("forgot password") ||
    lower.includes("privacy policy") ||
    lower.includes("terms of use") ||
    lower.includes("all rights reserved") ||
    lower.includes("copyright ©") ||
    lower.includes("powered by") ||
    lower.includes("skip to content")
  )
    return true;
  if (
    lower.includes("to sign the out of work") ||
    lower.includes("instructions for") ||
    lower.includes("please read the following") ||
    lower.includes("how to sign")
  )
    return true;
  if (lower.replace(/[^a-z]/g, "").length < 10) return true;
  const alphaRatio =
    lower.replace(/[^a-z]/g, "").length / Math.max(lower.length, 1);
  if (alphaRatio < 0.2 && lower.length > 10) return true;
  return false;
}

function deduplicateJobCalls(calls: JobCall[]): JobCall[] {
  const seen = new Set<string>();
  return calls.filter((call) => {
    const fp = `${call.contractor}|${call.classification}|${call.location}|${call.numCalls}`.toLowerCase();
    if (seen.has(fp)) return false;
    seen.add(fp);
    return true;
  });
}

// ============================================================================
// Main scrape functions
// ============================================================================

export async function scrapeLocalJobCalls(
  localNumber: number,
  url: string
): Promise<ScrapeResult> {
  const scrapedAt = new Date().toISOString();

  // WorkingSystems locals: transform URL to use /workeropenjobs endpoint
  // which contains the embedded OpenJob JS data
  if (
    url.includes("workingsystems.com") &&
    !url.includes("/workeropenjobs")
  ) {
    try {
      const wsUrl = new URL(url);
      url = `${wsUrl.protocol}//${wsUrl.host}/workeropenjobs`;
    } catch {
      // keep original URL
    }
  }

  // Skip the IBEW national construction jobs board - it requires JS-based search
  // and doesn't show local-specific results without interaction
  if (url.includes("ibew.org/Tools/Construction-Jobs-Board") || url.includes("ibew.com/Tools/Construction-Jobs-Board")) {
    console.log(`[Scraper] Local #${localNumber}: Skipping national board (requires JS search)`);
    return {
      localNumber,
      success: true,
      jobCalls: [],
      pageTitle: "IBEW National Construction Jobs Board",
      scrapedAt,
      errorMessage: "National board requires interactive search - check ibew.org/jobs-board directly",
      siteType: "national_board",
    };
  }

  console.log(`[Scraper] Local #${localNumber}: ${url}`);

  const result = await fetchPage(url);
  if (!result) {
    return {
      localNumber,
      success: false,
      jobCalls: [],
      pageTitle: "",
      scrapedAt,
      errorMessage: "Failed to fetch (timeout/network)",
      siteType: "unknown",
    };
  }

  if (result.status >= 400) {
    return {
      localNumber,
      success: false,
      jobCalls: [],
      pageTitle: "",
      scrapedAt,
      errorMessage: `HTTP ${result.status}`,
      siteType: "unknown",
    };
  }

  try {
    const $ = cheerio.load(result.html);
    const pageTitle = clean($("title").text());
    const siteType = detectSiteType(url, localNumber, $);
    const bodyText = clean($("body").text()).toLowerCase();

    // Login detection
    const hasJobContent =
      bodyText.includes("job call") ||
      bodyText.includes("dispatch") ||
      bodyText.includes("standing call") ||
      bodyText.includes("open call") ||
      bodyText.includes("men needed") ||
      bodyText.includes("job number") ||
      $(".job-collection-item").length > 0 ||
      $("h3.panel-title").length >= 3;

    const isLoginPage =
      siteType === "login_required" ||
      (!hasJobContent &&
        ((bodyText.includes("username") &&
          bodyText.includes("password") &&
          !bodyText.includes("lineman")) ||
          (bodyText.includes("sign in") &&
            bodyText.includes("password") &&
            bodyText.length < 2000) ||
          pageTitle.toLowerCase().includes("login") ||
          pageTitle.toLowerCase().includes("sign in") ||
          (siteType === "unionworx" && !bodyText.includes("job call") && !bodyText.includes("open call"))));

    if (isLoginPage) {
      console.log(`[Scraper] Local #${localNumber}: Login required`);
      return {
        localNumber,
        success: true,
        jobCalls: [],
        pageTitle,
        scrapedAt,
        errorMessage: "Login required",
        siteType: siteType + "_login",
      };
    }

    let jobCalls: JobCall[];

    switch (siteType) {
      case "workingsystems":
        // WorkingSystems uses the same OpenJob JS pattern as UnionActive
        jobCalls = parseUnionActiveTable($, localNumber, url);
        break;
      case "unionactive_table":
        jobCalls = parseUnionActiveTable($, localNumber, url);
        break;
      case "unionactive_text":
        jobCalls = parseUnionActiveText($, localNumber, url);
        break;
      case "contractor_sections":
        jobCalls = parseContractorSections($, localNumber, url);
        break;
      case "webflow_cards":
        jobCalls = parseWebflowCards($, localNumber, url);
        break;
      case "structured_text":
        jobCalls = parseStructuredText($, localNumber, url);
        break;
      case "openjobs":
        jobCalls = parseOpenJobs($, localNumber, url);
        break;
      case "blog_posts":
        jobCalls = parseBlogPosts($, localNumber, url);
        break;
      case "custom_table":
        jobCalls = parseCustomTable($, localNumber, url);
        break;
      case "custom_wordpress":
        jobCalls = parseCustomWordpress($, localNumber, url);
        break;
      case "google_sheets":
        jobCalls = parseGoogleSheets($, localNumber, url);
        break;
      case "bold_calls":
        jobCalls = parseBoldCalls($, localNumber, url);
        break;
      case "unionactive_structured":
        jobCalls = parseUnionActiveStructured($, localNumber, url);
        break;
      case "unionworx":
        // UnionWorx job-calls pages have structured text with job details
        jobCalls = parseStructuredText($, localNumber, url);
        break;
      case "ibew222_html_table":
        jobCalls = parseIbew222HtmlTable($, localNumber, url);
        break;
      case "ibew111_webflow_cms":
        jobCalls = await parseIbew111WebflowCms($, localNumber, url);
        break;
      case "webflow_dispatch":
        jobCalls = parseWebflowDispatch($, localNumber, url);
        break;
      case "unionactive_html_table":
        jobCalls = parseUnionActiveHtmlTable($, localNumber, url);
        break;
      default:
        jobCalls = parseGeneric($, localNumber, url);
        break;
    }

    // Filter noise and deduplicate
    jobCalls = jobCalls.filter((c) => !isNoise(c.rawText));
    jobCalls = deduplicateJobCalls(jobCalls);
    jobCalls = jobCalls.slice(0, 50);

    console.log(
      `[Scraper] Local #${localNumber}: ${jobCalls.length} calls (${siteType})`
    );

    return {
      localNumber,
      success: true,
      jobCalls,
      pageTitle,
      scrapedAt,
      siteType,
    };
  } catch (error: any) {
    console.error(`[Scraper] Error Local #${localNumber}: ${error.message}`);
    return {
      localNumber,
      success: false,
      jobCalls: [],
      pageTitle: "",
      scrapedAt,
      errorMessage: error.message,
      siteType: detectSiteType(url, localNumber),
    };
  }
}

/**
 * Batch scrape all locals with job board URLs.
 */
export async function batchScrapeAllJobCalls(
  localsWithUrls: Array<{
    localNumber: number;
    url: string;
    city: string;
    state: string;
  }>,
  delayMs: number = 2000
): Promise<{
  results: ScrapeResult[];
  totalScraped: number;
  totalSuccess: number;
  totalJobCalls: number;
  startedAt: string;
  completedAt: string;
}> {
  const startedAt = new Date().toISOString();
  const results: ScrapeResult[] = [];

  for (let i = 0; i < localsWithUrls.length; i++) {
    const local = localsWithUrls[i];
    console.log(
      `[Scraper] ${i + 1}/${localsWithUrls.length} - #${local.localNumber} (${local.city}, ${local.state})`
    );

    const scrapeResult = await scrapeLocalJobCalls(local.localNumber, local.url);
    results.push(scrapeResult);

    if (i < localsWithUrls.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  const completedAt = new Date().toISOString();
  const totalSuccess = results.filter((r) => r.success).length;
  const totalJobCalls = results.reduce((sum, r) => sum + r.jobCalls.length, 0);

  console.log(
    `[Scraper] Complete: ${totalSuccess}/${results.length} ok, ${totalJobCalls} calls`
  );

  return {
    results,
    totalScraped: results.length,
    totalSuccess,
    totalJobCalls,
    startedAt,
    completedAt,
  };
}
