import "dotenv/config";
import * as cheerio from "cheerio";
import * as fs from "fs";
import { getAllLocals } from "./server/db";

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36";

interface BoardAnalysis {
  localNumber: number;
  city: string;
  state: string;
  url: string;
  fetchSuccess: boolean;
  httpStatus: number;
  requiresLogin: boolean;
  siteType: string;
  pageTitle: string;
  // Structure analysis
  hasTables: boolean;
  tableCount: number;
  tableHeaders: string[];
  hasCards: boolean;
  cardSelectors: string[];
  hasContractorHeaders: boolean;
  contractorHeaderTag: string;
  contractorNames: string[];
  // Data fields found
  hasClassification: boolean;
  classificationExamples: string[];
  hasNumWorkers: boolean;
  numWorkersExamples: string[];
  hasDuration: boolean;
  durationExamples: string[];
  hasWage: boolean;
  wageExamples: string[];
  hasLocation: boolean;
  locationExamples: string[];
  hasReportDate: boolean;
  reportDateExamples: string[];
  // Raw content
  bodyTextLength: number;
  sampleContent: string;
  keyElements: string;
  error?: string;
}

async function fetchPage(
  url: string
): Promise<{ html: string; status: number } | null> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    const response = await fetch(url, {
      headers: {
        "User-Agent": USER_AGENT,
        Accept:
          "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.5",
      },
      signal: controller.signal,
      redirect: "follow",
    });
    clearTimeout(timeout);
    const html = await response.text();
    return { html, status: response.status };
  } catch (e: any) {
    return null;
  }
}

function detectSiteType(url: string, $: cheerio.CheerioAPI): string {
  const lower = url.toLowerCase();
  if (
    lower.includes("unionactive") ||
    lower.includes("jobcalls_view") ||
    lower.includes("view_page.cfm") ||
    lower.includes("view_article.cfm")
  )
    return "unionactive";
  if (lower.includes("workingsystems.com")) return "workingsystems";
  if (lower.includes("unionworx.cloud")) return "unionworx";
  if (lower.includes("docs.google.com/spreadsheets")) return "google_sheets";
  if (lower.includes("jotform.com")) return "jotform";
  if (lower.includes("nepconnect.com")) return "nepconnect";
  if (lower.includes("ibew.org/Tools/Construction-Jobs-Board"))
    return "ibew_national";
  if ($(".job-collection-item").length > 0) return "webflow_cards";
  if ($("h3.panel-title").length >= 3) return "contractor_sections";
  if (lower.includes("opencallouts") || lower.includes("open-calls"))
    return "opencalls";
  if (lower.includes("dispatch")) return "dispatch";
  if (
    lower.includes("job-board") ||
    lower.includes("jobboard") ||
    lower.includes("job-calls") ||
    lower.includes("jobcalls")
  )
    return "jobboard";
  if (lower.includes("openjobs") || lower.includes("OpenJobs"))
    return "openjobs";
  return "generic";
}

function extractPatterns(
  $: cheerio.CheerioAPI,
  bodyText: string
): Partial<BoardAnalysis> {
  const result: Partial<BoardAnalysis> = {};
  const lower = bodyText.toLowerCase();

  // Classification patterns
  const classPatterns = [
    /journeyman\s*lineman/gi,
    /apprentice\s*lineman/gi,
    /cable\s*splicer/gi,
    /groundman/gi,
    /operator/gi,
    /foreman/gi,
    /technician/gi,
    /\bJL\b/g,
    /\bJW\b/g,
    /\bJY\b/g,
    /\bCW\b/g,
    /\bCE\b/g,
    /lineman/gi,
    /wireman/gi,
    /electrician/gi,
  ];
  result.classificationExamples = [];
  for (const p of classPatterns) {
    const matches = bodyText.match(p);
    if (matches) result.classificationExamples.push(...matches.slice(0, 2));
  }
  result.hasClassification = (result.classificationExamples?.length ?? 0) > 0;

  // Number of workers patterns
  const numPatterns = [
    /(\d+)\s*[-–]?\s*(?:JL|JW|JY|Lineman|Journeyman|Apprentice|Groundman|Operator|Foreman)/gi,
    /(?:need|needed|requesting|open)\s*[:=]?\s*(\d+)/gi,
    /\((\d+)\)/g,
    /men\s*needed\s*[:=]?\s*(\d+)/gi,
    /qty\s*[:=]?\s*(\d+)/gi,
  ];
  result.numWorkersExamples = [];
  for (const p of numPatterns) {
    const matches = bodyText.match(p);
    if (matches) result.numWorkersExamples.push(...matches.slice(0, 3));
  }
  result.hasNumWorkers = (result.numWorkersExamples?.length ?? 0) > 0;

  // Duration patterns (5x10s, 6-10s, 50hrs, etc.)
  const durPatterns = [
    /\d+\s*x\s*\d+s?/gi,
    /\d+\s*[-–]\s*\d+s/gi,
    /\d+\s*hrs?\s*(?:per\s*)?(?:week|day)/gi,
    /\d+\s*hours?\s*(?:per\s*)?(?:week|day)/gi,
    /(?:schedule|hours?|shift)\s*[:=]?\s*[\d\w\s\/x-]+/gi,
  ];
  result.durationExamples = [];
  for (const p of durPatterns) {
    const matches = bodyText.match(p);
    if (matches) result.durationExamples.push(...matches.slice(0, 3));
  }
  result.hasDuration = (result.durationExamples?.length ?? 0) > 0;

  // Wage patterns
  const wagePatterns = [
    /\$[\d,.]+\s*(?:per\s*(?:hour|hr|diem|day))?/gi,
    /scale\s*(?:pay|rate|wage)/gi,
    /(?:wage|rate|pay)\s*[:=]?\s*\$?[\d,.]+/gi,
    /per\s*diem\s*[:=]?\s*\$?[\d,.]+/gi,
  ];
  result.wageExamples = [];
  for (const p of wagePatterns) {
    const matches = bodyText.match(p);
    if (matches) result.wageExamples.push(...matches.slice(0, 3));
  }
  result.hasWage = (result.wageExamples?.length ?? 0) > 0;

  // Location patterns
  const locPatterns = [
    /(?:location|work\s*(?:is\s*)?in|area|city|job\s*site)\s*[:=]?\s*([A-Z][A-Za-z\s,]+(?:TX|CA|NY|FL|OH|PA|IL|GA|NC|MI|NJ|VA|WA|AZ|MA|TN|IN|MO|MD|WI|CO|MN|SC|AL|LA|KY|OR|OK|CT|UT|IA|NV|AR|MS|KS|NM|NE|WV|ID|HI|NH|ME|MT|RI|DE|SD|ND|AK|VT|WY|DC))/gi,
  ];
  result.locationExamples = [];
  for (const p of locPatterns) {
    const matches = bodyText.match(p);
    if (matches) result.locationExamples.push(...matches.slice(0, 3));
  }
  result.hasLocation =
    (result.locationExamples?.length ?? 0) > 0 || lower.includes("location");

  // Report date patterns
  const datePatterns = [
    /(?:report|start|begin)\s*(?:date|time)?\s*[:=]?\s*\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}/gi,
    /(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},?\s+\d{2,4}/gi,
  ];
  result.reportDateExamples = [];
  for (const p of datePatterns) {
    const matches = bodyText.match(p);
    if (matches) result.reportDateExamples.push(...matches.slice(0, 3));
  }
  result.hasReportDate = (result.reportDateExamples?.length ?? 0) > 0;

  // Table analysis
  const tables = $("table");
  result.hasTables = tables.length > 0;
  result.tableCount = tables.length;
  result.tableHeaders = [];
  tables.each((_, table) => {
    const headers = $(table)
      .find("th, thead td")
      .map((_, el) => $(el).text().trim())
      .get();
    if (headers.length > 0) result.tableHeaders!.push(headers.join(" | "));
  });

  // Card/div analysis
  const cardSelectors = [
    ".job-collection-item",
    ".job-listing",
    ".job-card",
    ".job-item",
    ".open-job",
    ".call-out",
    ".dispatch-item",
    "[class*='job']",
    ".card",
    ".panel",
    ".list-group-item",
    "article",
  ];
  result.cardSelectors = [];
  for (const sel of cardSelectors) {
    const count = $(sel).length;
    if (count > 0) result.cardSelectors.push(`${sel} (${count})`);
  }
  result.hasCards = (result.cardSelectors?.length ?? 0) > 0;

  // Contractor header analysis
  const h3Panels = $("h3.panel-title");
  const h2s = $("h2, h3, h4").filter((_, el) => {
    const text = $(el).text().toLowerCase();
    return (
      text.includes("electric") ||
      text.includes("power") ||
      text.includes("construction") ||
      text.includes("energy") ||
      text.includes("inc") ||
      text.includes("llc") ||
      text.includes("corp") ||
      text.includes("services") ||
      text.includes("utility") ||
      text.includes("line")
    );
  });
  result.hasContractorHeaders = h3Panels.length > 0 || h2s.length > 0;
  result.contractorHeaderTag =
    h3Panels.length > 0
      ? "h3.panel-title"
      : h2s.length > 0
        ? "h2/h3/h4"
        : "none";
  result.contractorNames = [];
  if (h3Panels.length > 0) {
    result.contractorNames = h3Panels
      .map((_, el) => $(el).text().trim())
      .get()
      .slice(0, 10);
  } else if (h2s.length > 0) {
    result.contractorNames = h2s
      .map((_, el) => $(el).text().trim())
      .get()
      .slice(0, 10);
  }

  return result;
}

async function analyzeBoard(local: {
  localNumber: number;
  city: string;
  state: string;
  jobBoard: string;
}): Promise<BoardAnalysis> {
  const analysis: BoardAnalysis = {
    localNumber: local.localNumber,
    city: local.city,
    state: local.state,
    url: local.jobBoard,
    fetchSuccess: false,
    httpStatus: 0,
    requiresLogin: false,
    siteType: "unknown",
    pageTitle: "",
    hasTables: false,
    tableCount: 0,
    tableHeaders: [],
    hasCards: false,
    cardSelectors: [],
    hasContractorHeaders: false,
    contractorHeaderTag: "none",
    contractorNames: [],
    hasClassification: false,
    classificationExamples: [],
    hasNumWorkers: false,
    numWorkersExamples: [],
    hasDuration: false,
    durationExamples: [],
    hasWage: false,
    wageExamples: [],
    hasLocation: false,
    locationExamples: [],
    hasReportDate: false,
    reportDateExamples: [],
    bodyTextLength: 0,
    sampleContent: "",
    keyElements: "",
  };

  const result = await fetchPage(local.jobBoard);
  if (!result) {
    analysis.error = "Failed to fetch (timeout/network)";
    return analysis;
  }

  analysis.fetchSuccess = true;
  analysis.httpStatus = result.status;

  if (result.status >= 400) {
    analysis.error = `HTTP ${result.status}`;
    return analysis;
  }

  const $ = cheerio.load(result.html);
  const bodyText = $("body").text().replace(/\s+/g, " ").trim();
  analysis.bodyTextLength = bodyText.length;
  analysis.pageTitle = $("title").text().trim();
  analysis.siteType = detectSiteType(local.jobBoard, $);

  // Login detection
  const lower = bodyText.toLowerCase();
  const hasJobContent =
    lower.includes("job call") ||
    lower.includes("dispatch") ||
    lower.includes("standing call") ||
    lower.includes("open call") ||
    lower.includes("men needed") ||
    lower.includes("job number") ||
    $(".job-collection-item").length > 0 ||
    $("h3.panel-title").length >= 3;

  analysis.requiresLogin =
    !hasJobContent &&
    ((lower.includes("username") &&
      lower.includes("password") &&
      !lower.includes("lineman")) ||
      (lower.includes("sign in") &&
        lower.includes("password") &&
        bodyText.length < 2000) ||
      analysis.pageTitle.toLowerCase().includes("login") ||
      analysis.pageTitle.toLowerCase().includes("sign in"));

  // Extract patterns
  const patterns = extractPatterns($, bodyText);
  Object.assign(analysis, patterns);

  // Sample content: first 2000 chars of meaningful body text
  analysis.sampleContent = bodyText.substring(0, 2000);

  // Key elements: headings, strong tags, table structure
  const headings = $("h1, h2, h3, h4, h5")
    .map((_, el) => `<${el.tagName}> ${$(el).text().trim()}`)
    .get()
    .slice(0, 20);
  const strongs = $("strong, b")
    .map((_, el) => $(el).text().trim())
    .get()
    .filter(t => t.length > 3 && t.length < 200)
    .slice(0, 20);
  analysis.keyElements = `HEADINGS:\n${headings.join("\n")}\n\nSTRONG/BOLD:\n${strongs.join("\n")}`;

  return analysis;
}

async function main() {
  const allLocals = await getAllLocals();
  const withBoards = allLocals
    .filter(r => r.jobBoard && r.jobBoard.trim() !== "")
    .map(r => ({
      localNumber: r.localNumber,
      city: r.city,
      state: r.state,
      jobBoard: r.jobBoard!,
    }));

  console.log(`Analyzing ${withBoards.length} job boards...\n`);

  const analyses: BoardAnalysis[] = [];

  for (let i = 0; i < withBoards.length; i++) {
    const local = withBoards[i];
    console.log(
      `[${i + 1}/${withBoards.length}] #${local.localNumber} (${local.city}, ${local.state})`
    );
    const analysis = await analyzeBoard(local);
    analyses.push(analysis);
    console.log(
      `  → ${analysis.siteType} | fetch=${analysis.fetchSuccess} | login=${analysis.requiresLogin} | tables=${analysis.tableCount} | classification=${analysis.hasClassification} | workers=${analysis.hasNumWorkers} | duration=${analysis.hasDuration} | wage=${analysis.hasWage} | location=${analysis.hasLocation}`
    );

    // Small delay between requests
    if (i < withBoards.length - 1) {
      await new Promise(r => setTimeout(r, 1500));
    }
  }

  // Save full analysis
  fs.writeFileSync(
    "/home/ubuntu/board-analysis-full.json",
    JSON.stringify(analyses, null, 2)
  );

  // Save summary
  const summary = analyses.map(a => ({
    local: `#${a.localNumber}`,
    city: a.city,
    state: a.state,
    siteType: a.siteType,
    fetchOk: a.fetchSuccess,
    login: a.requiresLogin,
    tables: a.tableCount,
    contractors: a.contractorNames.length,
    classification: a.hasClassification,
    numWorkers: a.hasNumWorkers,
    duration: a.hasDuration,
    wage: a.hasWage,
    location: a.hasLocation,
    reportDate: a.hasReportDate,
    bodyLen: a.bodyTextLength,
    error: a.error || "",
  }));

  // Group by site type
  const byType: Record<string, typeof summary> = {};
  for (const s of summary) {
    if (!byType[s.siteType]) byType[s.siteType] = [];
    byType[s.siteType].push(s);
  }

  let report = "# Job Board Analysis Report\n\n";
  report += `Total locals: ${analyses.length}\n`;
  report += `Fetch success: ${analyses.filter(a => a.fetchSuccess).length}\n`;
  report += `Login required: ${analyses.filter(a => a.requiresLogin).length}\n\n`;

  report += "## By Site Type\n\n";
  for (const [type, locals] of Object.entries(byType).sort(
    (a, b) => b[1].length - a[1].length
  )) {
    report += `### ${type} (${locals.length} locals)\n`;
    for (const l of locals) {
      report += `- ${l.local} ${l.city}, ${l.state} | classification=${l.classification} workers=${l.numWorkers} duration=${l.duration} wage=${l.wage} location=${l.location} | tables=${l.tables} contractors=${l.contractors}${l.error ? ` | ERROR: ${l.error}` : ""}\n`;
    }
    report += "\n";
  }

  // Detailed per-local analysis
  report += "\n## Detailed Per-Local Analysis\n\n";
  for (const a of analyses) {
    report += `### Local #${a.localNumber} — ${a.city}, ${a.state}\n`;
    report += `- URL: ${a.url}\n`;
    report += `- Site Type: ${a.siteType}\n`;
    report += `- Fetch: ${a.fetchSuccess ? "OK" : "FAILED"} (HTTP ${a.httpStatus})\n`;
    report += `- Login Required: ${a.requiresLogin}\n`;
    report += `- Page Title: ${a.pageTitle}\n`;
    report += `- Body Text Length: ${a.bodyTextLength}\n`;
    report += `- Tables: ${a.tableCount}\n`;
    if (a.tableHeaders.length > 0)
      report += `- Table Headers: ${a.tableHeaders.join(" // ")}\n`;
    if (a.cardSelectors.length > 0)
      report += `- Card Selectors: ${a.cardSelectors.join(", ")}\n`;
    if (a.contractorNames.length > 0)
      report += `- Contractor Names: ${a.contractorNames.join(", ")}\n`;
    report += `- Classification: ${a.hasClassification} ${a.classificationExamples.slice(0, 5).join(", ")}\n`;
    report += `- Num Workers: ${a.hasNumWorkers} ${a.numWorkersExamples.slice(0, 5).join(", ")}\n`;
    report += `- Duration: ${a.hasDuration} ${a.durationExamples.slice(0, 5).join(", ")}\n`;
    report += `- Wage: ${a.hasWage} ${a.wageExamples.slice(0, 5).join(", ")}\n`;
    report += `- Location: ${a.hasLocation} ${a.locationExamples.slice(0, 5).join(", ")}\n`;
    report += `- Report Date: ${a.hasReportDate} ${a.reportDateExamples.slice(0, 5).join(", ")}\n`;
    if (a.error) report += `- Error: ${a.error}\n`;
    report += `\nKey Elements:\n${a.keyElements}\n`;
    report += `\nSample Content (first 500 chars):\n${a.sampleContent.substring(0, 500)}\n`;
    report += "\n---\n\n";
  }

  fs.writeFileSync("/home/ubuntu/board-analysis-report.md", report);
  console.log("\n=== Analysis Complete ===");
  console.log(`Report saved to /home/ubuntu/board-analysis-report.md`);
  console.log(`Full data saved to /home/ubuntu/board-analysis-full.json`);
  process.exit(0);
}

main();
