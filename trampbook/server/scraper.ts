import * as cheerio from "cheerio";
import { createScrapeResult, upsertJobPosting, getLocalByNumber } from "./db";

const SCRAPE_TIMEOUT = 15000;
const USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

// Standardized job posting type
export interface JobPosting {
  title: string;
  description: string;
  datePosted: string;
  classification: string;
  location: string;
  contractor?: string;
  positions?: number;
  hours?: string;
  workType?: string;
  requirements?: string;
  incentives?: string;
  startDate?: string;
  shortCall?: boolean;
  reportTime?: string;
}

/**
 * Fetch a URL with timeout and error handling
 */
async function fetchPage(url: string): Promise<{ html: string; status: number } | null> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), SCRAPE_TIMEOUT);

    const response = await fetch(url, {
      headers: {
        "User-Agent": USER_AGENT,
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.5",
      },
      signal: controller.signal,
      redirect: "follow",
    });

    clearTimeout(timeout);
    const html = await response.text();
    return { html, status: response.status };
  } catch (error: any) {
    console.error(`[Scraper] Failed to fetch ${url}:`, error.message);
    return null;
  }
}

// ============================================================
// LOCAL-SPECIFIC PARSERS
// ============================================================

/**
 * Parser for Local 17 (Detroit, MI) - UnionActive CMS article format
 * Format: Labeled blocks with Company/Location/Need/Type of Work/etc.
 */
function parseLocal17(html: string): JobPosting[] {
  const $ = cheerio.load(html);
  const postings: JobPosting[] = [];

  // Get the full article text
  const articleText = $(".zone_article_text, .article_text, .content, #content, main, body").first().text();
  if (!articleText) return [];

  // Extract header info (scale, contact, etc.)
  let scale = "";
  let contact = "";
  const scaleMatch = articleText.match(/(?:Scale|JL Rate|Journeyman Lineman)[:\s]*\$?([\d.]+)/i);
  if (scaleMatch) scale = `$${scaleMatch[1]}`;
  const contactMatch = articleText.match(/(?:contact|call|reach|dispatch)[:\s]*([^\n]+)/i);
  if (contactMatch) contact = contactMatch[1].trim();

  // Split into job blocks - each starts with "Company:" or a company name pattern
  // Local 17 uses a format like:
  // Company: NAME
  // Location: CITY
  // Need: NUMBER
  // Type of Work: TYPE
  // Shift: DAY/NIGHT
  // Hours Currently Working: SCHEDULE
  // Requirements: CDL-A etc.
  // Other Incentives: PER DIEM etc.

  const blocks = articleText.split(/(?=Company\s*:)/i);

  for (const block of blocks) {
    if (!block.match(/Company\s*:/i)) continue;

    const getField = (field: string): string => {
      const regex = new RegExp(`${field}\\s*:\\s*([^\\n]+)`, "i");
      const match = block.match(regex);
      return match ? match[1].trim() : "";
    };

    const contractor = getField("Company");
    const location = getField("Location");
    const need = getField("Need");
    const workType = getField("Type of Work");
    const shift = getField("Shift");
    const hours = getField("Hours Currently Working") || getField("Hours");
    const requirements = getField("Requirements");
    const incentives = getField("Other Incentives") || getField("Incentives");
    const startDate = getField("Start Date") || getField("Start");

    if (!contractor) continue;

    const positions = parseInt(need) || 1;
    const classification = block.toLowerCase().includes("foreman") ? "Foreman" :
      block.toLowerCase().includes("operator") ? "Operator" :
      block.toLowerCase().includes("groundman") ? "Groundman" :
      block.toLowerCase().includes("apprentice") ? "Apprentice" :
      "Journeyman Lineman";

    const title = `${contractor} - ${location || "Michigan"} (${positions} ${classification})`;
    const description = [
      `Contractor: ${contractor}`,
      location ? `Location: ${location}` : "",
      `Positions: ${positions}`,
      workType ? `Work Type: ${workType}` : "",
      shift ? `Shift: ${shift}` : "",
      hours ? `Hours: ${hours}` : "",
      requirements ? `Requirements: ${requirements}` : "",
      incentives ? `Incentives: ${incentives}` : "",
      scale ? `Scale: ${scale}` : "",
      contact ? `Contact: ${contact}` : "",
    ].filter(Boolean).join("\n");

    postings.push({
      title,
      description,
      datePosted: new Date().toISOString().split("T")[0],
      classification,
      location: location || "Michigan",
      contractor,
      positions,
      hours,
      workType,
      requirements,
      incentives,
      startDate,
    });
  }

  // If Company: pattern didn't work, try alternate patterns used by UnionActive
  if (postings.length === 0) {
    // Try pattern: lines with labeled data separated by blank lines
    const lines = articleText.split("\n").map(l => l.trim()).filter(Boolean);
    let currentJob: Record<string, string> = {};
    
    for (const line of lines) {
      const labelMatch = line.match(/^(Company|Location|Need|Type of Work|Shift|Hours|Requirements|Incentives|Other Incentives|Hours Currently Working|Start Date)\s*:\s*(.+)/i);
      if (labelMatch) {
        currentJob[labelMatch[1].toLowerCase()] = labelMatch[2].trim();
      } else if (Object.keys(currentJob).length >= 2 && (line === "" || line.match(/^[-=]+$/))) {
        // End of block
        if (currentJob["company"]) {
          const contractor = currentJob["company"];
          const loc = currentJob["location"] || "";
          const positions = parseInt(currentJob["need"]) || 1;
          postings.push({
            title: `${contractor} - ${loc} (${positions} JL)`,
            description: Object.entries(currentJob).map(([k, v]) => `${k}: ${v}`).join("\n"),
            datePosted: new Date().toISOString().split("T")[0],
            classification: "Journeyman Lineman",
            location: loc,
            contractor,
            positions,
            hours: currentJob["hours currently working"] || currentJob["hours"] || "",
            workType: currentJob["type of work"] || "",
            requirements: currentJob["requirements"] || "",
            incentives: currentJob["other incentives"] || currentJob["incentives"] || "",
          });
        }
        currentJob = {};
      }
    }
    // Don't forget the last block
    if (currentJob["company"]) {
      const contractor = currentJob["company"];
      const loc = currentJob["location"] || "";
      const positions = parseInt(currentJob["need"]) || 1;
      postings.push({
        title: `${contractor} - ${loc} (${positions} JL)`,
        description: Object.entries(currentJob).map(([k, v]) => `${k}: ${v}`).join("\n"),
        datePosted: new Date().toISOString().split("T")[0],
        classification: "Journeyman Lineman",
        location: loc,
        contractor,
        positions,
        hours: currentJob["hours currently working"] || currentJob["hours"] || "",
        workType: currentJob["type of work"] || "",
        requirements: currentJob["requirements"] || "",
        incentives: currentJob["other incentives"] || currentJob["incentives"] || "",
      });
    }
  }

  return postings;
}

/**
 * Parser for Local 71 (Columbus, OH) - Table with expandable detail rows
 * Format: HTML table with Employer | City | Start Date | Short Call
 * Detail rows contain: Job Class, Positions Requested, Report On, Worksite, Request Date, Comments
 */
function parseLocal71(html: string): JobPosting[] {
  const $ = cheerio.load(html);
  const postings: JobPosting[] = [];

  // Local 71 uses a table where odd rows are headers and even rows are details
  // The details are in hidden/expandable rows but present in the DOM
  const rows = $("table tr").toArray();

  for (let i = 0; i < rows.length; i++) {
    const row = $(rows[i]);
    const cells = row.find("td");
    if (cells.length < 3) continue;

    const employerCell = cells.eq(0).text().trim();
    const startDateCell = cells.eq(2)?.text().trim() || "";
    const shortCallCell = cells.eq(3)?.text().trim() || "";

    // Skip header rows and non-employer rows
    if (!employerCell || employerCell === "Employer" || employerCell.startsWith("Job Class")) continue;

    // Clean employer name (remove + prefix)
    const contractor = employerCell.replace(/^\+?\s*/, "").trim();
    if (!contractor || contractor.length < 3) continue;

    // Look for the detail row (next row or same row with detail info)
    let detailText = "";
    if (i + 1 < rows.length) {
      const nextRow = $(rows[i + 1]);
      const nextText = nextRow.text().trim();
      if (nextText.startsWith("Job Class") || nextText.includes("Positions Requested")) {
        detailText = nextText;
        i++; // Skip the detail row
      }
    }

    // Parse detail fields
    const getDetail = (field: string): string => {
      const regex = new RegExp(`${field}\\s*:\\s*([^\\n]+?)(?=\\s*(?:Positions|Report|Worksite|Request|Comments|Job Class|$))`, "i");
      const match = detailText.match(regex);
      return match ? match[1].trim() : "";
    };

    const jobClass = getDetail("Job Class") || "Journeyman Lineman";
    const positionsStr = getDetail("Positions Requested");
    const positions = parseInt(positionsStr) || 1;
    const reportOn = getDetail("Report On");
    const worksite = getDetail("Worksite");
    const comments = detailText.match(/Comments\s*:\s*(.+)/i)?.[1]?.trim() || "";

    // Parse comments for structured data
    const hoursMatch = comments.match(/Hours\s*(?:Working)?\s*:\s*([^,]+)/i);
    const workTypeMatch = comments.match(/Work\s*Type\s*[;:]?\s*([^,]+)/i);
    const requirementsMatch = comments.match(/Requirements?\s*:\s*([^,]+)/i);
    const incentivesMatch = comments.match(/(?:Other\s*)?Incentives?\s*:\s*(.+)/i);
    const locationMatch = comments.match(/Location\s*:\s*([^,]+(?:,\s*\w{2})?)/i);

    const location = worksite || locationMatch?.[1] || "";
    const hours = hoursMatch?.[1]?.trim() || "";
    const workType = workTypeMatch?.[1]?.trim() || "";
    const requirements = requirementsMatch?.[1]?.trim() || "";
    const incentives = incentivesMatch?.[1]?.trim() || "";

    const classification = jobClass.includes("Foreman") ? "Foreman" :
      jobClass.includes("Operator") ? "Operator" :
      jobClass.includes("Groundman") ? "Groundman" :
      jobClass.includes("Apprentice") ? "Apprentice" :
      "Journeyman Lineman";

    const title = `${contractor} - ${location || "Ohio"} (${positions} ${classification})`;
    const description = [
      `Contractor: ${contractor}`,
      location ? `Location: ${location}` : "",
      `Positions: ${positions}`,
      `Classification: ${classification}`,
      startDateCell ? `Start Date: ${startDateCell}` : "",
      reportOn ? `Report Time: ${reportOn}` : "",
      hours ? `Hours: ${hours}` : "",
      workType ? `Work Type: ${workType}` : "",
      requirements ? `Requirements: ${requirements}` : "",
      incentives ? `Incentives: ${incentives}` : "",
      shortCallCell ? `Short Call: ${shortCallCell}` : "",
      comments ? `Details: ${comments}` : "",
    ].filter(Boolean).join("\n");

    postings.push({
      title,
      description,
      datePosted: new Date().toISOString().split("T")[0],
      classification,
      location,
      contractor,
      positions,
      hours,
      workType,
      requirements,
      incentives,
      startDate: startDateCell,
      shortCall: shortCallCell.toLowerCase() === "yes",
      reportTime: reportOn,
    });
  }

  return postings;
}

/**
 * Parser for UnionActive CMS sites (used by many locals)
 * These sites use article-based layouts with structured content
 */
function parseUnionActive(html: string, localNumber: number): JobPosting[] {
  const $ = cheerio.load(html);
  const postings: JobPosting[] = [];

  // UnionActive sites often have job data in article text or tables
  const articleText = $(".zone_article_text, .article_text, #zone_content, .content_area").first().text();
  
  if (articleText) {
    // Try Company: pattern first (same as Local 17)
    const blocks = articleText.split(/(?=Company\s*:)/i);
    for (const block of blocks) {
      if (!block.match(/Company\s*:/i)) continue;
      const getField = (field: string): string => {
        const regex = new RegExp(`${field}\\s*:\\s*([^\\n]+)`, "i");
        const match = block.match(regex);
        return match ? match[1].trim() : "";
      };
      const contractor = getField("Company");
      if (!contractor) continue;
      const location = getField("Location");
      const positions = parseInt(getField("Need")) || 1;
      postings.push({
        title: `${contractor} - ${location} (${positions} JL)`,
        description: block.trim().substring(0, 1000),
        datePosted: new Date().toISOString().split("T")[0],
        classification: "Journeyman Lineman",
        location,
        contractor,
        positions,
        hours: getField("Hours Currently Working") || getField("Hours"),
        workType: getField("Type of Work"),
        requirements: getField("Requirements"),
        incentives: getField("Other Incentives") || getField("Incentives"),
      });
    }
  }

  // Also try table-based extraction
  if (postings.length === 0) {
    $("table").each((_, table) => {
      const tableText = $(table).text().toLowerCase();
      if (tableText.includes("contractor") || tableText.includes("employer") || tableText.includes("company") || tableText.includes("lineman")) {
        $(table).find("tr").each((rowIdx, row) => {
          if (rowIdx === 0) return; // Skip header
          const cells = $(row).find("td");
          if (cells.length >= 2) {
            const text = $(row).text().trim();
            if (text.length > 20 && (text.toLowerCase().includes("lineman") || text.toLowerCase().includes("journeyman") || text.toLowerCase().includes("operator"))) {
              postings.push({
                title: text.substring(0, 200),
                description: text.substring(0, 1000),
                datePosted: new Date().toISOString().split("T")[0],
                classification: "Outside Line",
                location: "",
              });
            }
          }
        });
      }
    });
  }

  return postings;
}

/**
 * Parser for Working Systems / UnionWorx sites (used by many locals)
 * These have structured tables with expandable rows
 */
function parseWorkingSystems(html: string): JobPosting[] {
  const $ = cheerio.load(html);
  const postings: JobPosting[] = [];

  // Working Systems uses tables similar to Local 71
  $("table tr").each((_, row) => {
    const cells = $(row).find("td");
    if (cells.length < 3) return;

    const text = $(row).text().trim();
    const lower = text.toLowerCase();
    if (lower.includes("employer") && lower.includes("date")) return; // Header row

    // Check if this looks like a job row
    if (lower.includes("lineman") || lower.includes("journeyman") || lower.includes("operator") || lower.includes("foreman") || lower.includes("groundman")) {
      const contractor = cells.eq(0).text().trim().replace(/^\+?\s*/, "");
      const startDate = cells.length > 2 ? cells.eq(2).text().trim() : "";

      if (contractor && contractor.length > 2) {
        postings.push({
          title: `${contractor} - ${startDate}`,
          description: text.substring(0, 1000),
          datePosted: new Date().toISOString().split("T")[0],
          classification: "Journeyman Lineman",
          location: "",
          contractor,
          startDate,
        });
      }
    }
  });

  return postings;
}

// ============================================================
// PARSER ROUTER - Maps locals to their specific parser
// ============================================================

const LOCAL_PARSERS: Record<number, (html: string) => JobPosting[]> = {
  17: parseLocal17,
  71: parseLocal71,
};

/**
 * Detect parser type from URL patterns
 */
function detectParserFromUrl(url: string): ((html: string) => JobPosting[]) | null {
  if (url.includes("unionactive") || url.includes("zone=")) return (html) => parseUnionActive(html, 0);
  if (url.includes("ibew71.org")) return parseLocal71;
  if (url.includes("workingsystems") || url.includes("unionworx")) return parseWorkingSystems;
  return null;
}

/**
 * Extract job postings from HTML using the best available parser
 */
function extractJobPostings(html: string, localNumber: number, sourceUrl: string): JobPosting[] {
  // Try local-specific parser first
  if (LOCAL_PARSERS[localNumber]) {
    const results = LOCAL_PARSERS[localNumber](html);
    if (results.length > 0) return results;
  }

  // Try URL-based parser detection
  const urlParser = detectParserFromUrl(sourceUrl);
  if (urlParser) {
    const results = urlParser(html);
    if (results.length > 0) return results;
  }

  // Fallback: Generic extraction
  return extractGeneric(html, localNumber);
}

/**
 * Generic fallback parser - uses heuristics
 */
function extractGeneric(html: string, localNumber: number): JobPosting[] {
  const $ = cheerio.load(html);
  const postings: JobPosting[] = [];

  // Strategy 1: Look for table rows with job data
  $("table tr, .job-listing, .job-post, .call-out, .dispatch-item, [class*='job'], [class*='call'], [class*='dispatch']").each((_, el) => {
    const text = $(el).text().trim();
    if (text.length > 20 && text.length < 2000) {
      const lower = text.toLowerCase();
      if (
        lower.includes("lineman") ||
        lower.includes("journeyman") ||
        lower.includes("apprentice") ||
        lower.includes("dispatch") ||
        lower.includes("contractor") ||
        lower.includes("foreman") ||
        lower.includes("operator") ||
        lower.includes("groundman")
      ) {
        // Try to extract contractor name from the text
        const contractorMatch = text.match(/(?:Contractor|Company|Employer)\s*[:\-]\s*([^\n,]+)/i);
        const contractor = contractorMatch ? contractorMatch[1].trim() : "";

        postings.push({
          title: text.substring(0, 200),
          description: text.substring(0, 1000),
          datePosted: new Date().toISOString().split("T")[0],
          classification: "Outside Line",
          location: "",
          contractor,
        });
      }
    }
  });

  // Strategy 2: Look for structured content in common patterns
  if (postings.length === 0) {
    $("article, .content, .post, main, #content, .entry-content").each((_, el) => {
      const text = $(el).text().trim();
      const lower = text.toLowerCase();
      if (
        (lower.includes("call") || lower.includes("job") || lower.includes("dispatch")) &&
        text.length > 50
      ) {
        const lines = text.split(/\n+/).filter((l) => l.trim().length > 10);
        for (const line of lines.slice(0, 30)) {
          const trimmed = line.trim();
          if (trimmed.length > 20 && trimmed.length < 500) {
            const lower2 = trimmed.toLowerCase();
            if (lower2.includes("lineman") || lower2.includes("journeyman") || lower2.includes("operator") || lower2.includes("foreman") || lower2.includes("groundman") || lower2.includes("contractor")) {
              postings.push({
                title: trimmed.substring(0, 200),
                description: trimmed,
                datePosted: new Date().toISOString().split("T")[0],
                classification: "Outside Line",
                location: "",
              });
            }
          }
        }
      }
    });
  }

  // Strategy 3: Extract page title and body text as a single "status" posting
  if (postings.length === 0) {
    const pageTitle = $("title").text().trim();
    const bodyText = $("body").text().trim().substring(0, 2000);
    if (bodyText.length > 50) {
      postings.push({
        title: pageTitle || `Local ${localNumber} Job Board`,
        description: bodyText.substring(0, 1000),
        datePosted: new Date().toISOString().split("T")[0],
        classification: "Page Content",
        location: "",
      });
    }
  }

  return postings;
}

/**
 * Scrape a single local's job board
 */
export async function scrapeJobBoard(localNumber: number, url: string): Promise<{
  success: boolean;
  postingsFound: number;
  error?: string;
}> {
  console.log(`[Scraper] Scraping job board for Local #${localNumber}: ${url}`);

  const result = await fetchPage(url);

  if (!result) {
    await createScrapeResult({
      localNumber,
      scrapeType: "job_board",
      status: "error",
      url,
      errorMessage: "Failed to fetch page",
    });
    return { success: false, postingsFound: 0, error: "Failed to fetch page" };
  }

  try {
    const postings = extractJobPostings(result.html, localNumber, url);

    // Store scrape result
    await createScrapeResult({
      localNumber,
      scrapeType: "job_board",
      status: "success",
      url,
      rawHtml: result.html.substring(0, 50000),
      parsedData: { postingsCount: postings.length, postings: postings.slice(0, 50) },
    });

    // Store individual job postings (up to 50 per local)
    for (const posting of postings.slice(0, 50)) {
      await upsertJobPosting({
        localNumber,
        title: posting.title,
        description: posting.description,
        datePosted: posting.datePosted,
        classification: posting.classification,
        location: posting.location,
        sourceUrl: url,
        isActive: true,
      });
    }

    console.log(`[Scraper] Local #${localNumber}: Found ${postings.length} postings`);
    return { success: true, postingsFound: postings.length };
  } catch (error: any) {
    await createScrapeResult({
      localNumber,
      scrapeType: "job_board",
      status: "error",
      url,
      errorMessage: error.message,
    });
    return { success: false, postingsFound: 0, error: error.message };
  }
}

/**
 * LIVE SCRAPE - Used by SLIM agent to get real-time job data during conversation.
 * Returns structured data without storing to DB (that happens on scheduled scrapes).
 */
export async function liveScrapeJobBoard(localNumber: number, url: string): Promise<{
  success: boolean;
  jobs: JobPosting[];
  dispatchInfo?: string;
  lastUpdated?: string;
  error?: string;
}> {
  const result = await fetchPage(url);
  if (!result) {
    return { success: false, jobs: [], error: "Failed to fetch page" };
  }

  try {
    const $ = cheerio.load(result.html);
    const jobs = extractJobPostings(result.html, localNumber, url);

    // Extract dispatch/contact info from the page
    const bodyText = $("body").text();
    let dispatchInfo = "";

    // Look for dispatch phone numbers and instructions
    const phoneMatch = bodyText.match(/(?:Out of Work|Dispatch|Call|Job Line|Referral)[^.]*?(\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4})/i);
    if (phoneMatch) {
      dispatchInfo = phoneMatch[0].trim();
    }

    // Look for contact person
    const contactMatch = bodyText.match(/(?:Contact|Dispatch|Call)\s*:?\s*([A-Z][a-z]+ [A-Z][a-z]+)\s*(?:at|@)?\s*(\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4})?/);
    if (contactMatch) {
      dispatchInfo = contactMatch[0].trim();
    }

    // Look for update time
    const updateMatch = bodyText.match(/(?:Updated|Last Updated|Posted|Modified)\s*:?\s*([A-Za-z]+ \d{1,2},?\s*\d{4}|\d{1,2}\/\d{1,2}\/\d{2,4})/i);
    const lastUpdated = updateMatch ? updateMatch[1] : undefined;

    return { success: true, jobs, dispatchInfo, lastUpdated };
  } catch (error: any) {
    return { success: false, jobs: [], error: error.message };
  }
}

/**
 * Scrape a union hall website for general info updates
 */
export async function scrapeWebsiteInfo(localNumber: number, url: string): Promise<{
  success: boolean;
  data?: Record<string, string>;
  error?: string;
}> {
  console.log(`[Scraper] Scraping website info for Local #${localNumber}: ${url}`);

  const result = await fetchPage(url);
  if (!result) {
    return { success: false, error: "Failed to fetch page" };
  }

  try {
    const $ = cheerio.load(result.html);
    const data: Record<string, string> = {};

    // Extract phone numbers
    const phoneRegex = /\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g;
    const bodyText = $("body").text();
    const phones = bodyText.match(phoneRegex);
    if (phones && phones.length > 0) {
      data.phone = phones[0];
    }

    // Extract email addresses
    const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
    const emails = bodyText.match(emailRegex);
    if (emails && emails.length > 0) {
      data.email = emails[0];
    }

    // Extract address
    $("address, [itemprop='address'], .address, .location").each((_, el) => {
      const addr = $(el).text().trim();
      if (addr.length > 10) {
        data.address = addr;
      }
    });

    await createScrapeResult({
      localNumber,
      scrapeType: "website_info",
      status: "success",
      url,
      parsedData: data,
    });

    return { success: true, data };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

/**
 * Extract URL from text that may contain URLs mixed with other text
 */
export function extractUrlFromText(text: string): string | null {
  if (!text) return null;
  const urlRegex = /https?:\/\/[^\s,)}\]"'<>]+/gi;
  const matches = text.match(urlRegex);
  return matches && matches.length > 0 ? matches[0] : null;
}
