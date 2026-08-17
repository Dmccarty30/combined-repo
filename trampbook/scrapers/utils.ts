/**
 * Shared utilities for all scraper adapters.
 * Polite defaults: rate limiting, identifiable User-Agent, retries with backoff.
 */

import * as cheerio from "cheerio";
import * as crypto from "crypto";

export const USER_AGENT =
  "IBEWJobBoardBot/1.0 (+https://github.com/nousresearch/hermes-agent; scraping public job listings for worker dispatch app)";
export const SCRAPE_TIMEOUT = 25000;
export const MIN_DELAY_MS = 1500;

// ── Rate limiter ───────────────────────────────────────────────────────────

let lastRequest = 0;

export function getMinDelay(): number {
  return MIN_DELAY_MS;
}

export function setMinDelay(ms: number): void {
  lastRequest = Math.max(lastRequest, Date.now() - (MIN_DELAY_MS - ms));
}

export async function rateLimit(): Promise<void> {
  const elapsed = Date.now() - lastRequest;
  if (elapsed < MIN_DELAY_MS) {
    await new Promise((r) => setTimeout(r, MIN_DELAY_MS - elapsed));
  }
  lastRequest = Date.now();
}

// ── Fetch helpers ───────────────────────────────────────────────────────────

export interface FetchResult {
  html: string;
  status: number;
  finalUrl: string;
}

export async function fetchPage(
  url: string,
  timeout = SCRAPE_TIMEOUT,
): Promise<FetchResult | null> {
  await rateLimit();

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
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
    clearTimeout(timer);
    const html = await response.text();
    return { html, status: response.status, finalUrl: response.url };
  } catch (error: any) {
    return null;
  }
}

export async function fetchWithRetry(
  url: string,
  maxRetries = 3,
  timeout = SCRAPE_TIMEOUT,
): Promise<FetchResult | null> {
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    const result = await fetchPage(url, timeout);
    if (result) {
      if (result.status >= 500 && attempt < maxRetries - 1) {
        // Server error — back off and retry
        await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
        continue;
      }
      return result;
    }
    // Network failure — back off and retry
    if (attempt < maxRetries - 1) {
      await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
    }
  }
  return null;
}

// ── Text helpers ────────────────────────────────────────────────────────────

export function clean(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export function normalizeText(s: string): string {
  return s.toLowerCase().replace(/\s+/g, " ").trim();
}

// ── Hash helpers ────────────────────────────────────────────────────────────

export function sha256(input: string): string {
  return crypto.createHash("sha256").update(input).digest("hex");
}

// ── Cheerio helpers ─────────────────────────────────────────────────────────

/**
 * Extract visible body text — strips script/style/nav/footer noise that
 * pollutes field extraction (referral-policy pages have React hydration
 * payloads with JSON that looks like field labels).
 *
 * This is the anti-fabrication guard. Strategy 3-5 in generic.ts must only
 * see text that would actually be visible to a member reading the page.
 */
export function bodyText($: cheerio.CheerioAPI): string {
  // Clone so we don't mutate the caller's $
  const $clean = $.clone();
  // Remove script/style (already outside body, but defensive)
  $clean("script, style, noscript, template").remove();
  // Remove common nav/footer/cookie-banner noise that leaks "login" and field-shaped text
  $clean(
    "header, nav, footer, aside, " +
      ".cookie-banner, .cookie-consent, #cookie, .login, .member-login, " +
      ".breadcrumb, .site-footer, .site-header, .alert, .modal",
  ).remove();
  return clean($clean("body").text());
}

/** Get the text following a label element within its parent */
export function textAfterLabel(
  $: cheerio.CheerioAPI,
  el: cheerio.AnyNode,
  label: string,
): string {
  const parent = $(el).parent();
  const fullText = clean(parent.text());
  // Find label position and take text after it
  const idx = fullText.toLowerCase().indexOf(label.toLowerCase());
  if (idx >= 0) {
    return clean(fullText.substring(idx + label.length));
  }
  return "";
}

/** Find all elements matching selector, get the immediate following text node */
export function nextTextSibling(
  $: cheerio.CheerioAPI,
  el: cheerio.AnyNode,
): string {
  const $el = $(el);
  let next = $el[0]?.nextSibling;
  while (next) {
    if (next.type === "text") {
      const text = clean((next as any).data || "");
      if (text) return text;
    }
    next = next.nextSibling;
  }
  return "";
}

// ── Classification helpers ──────────────────────────────────────────────────

export function classifyTrade(text: string): string {
  const t = clean(text);
  const lower = t.toLowerCase();

  const patterns: Array<{ re: RegExp; label: string }> = [
    { re: /general\s*foreman/i, label: "General Foreman" },
    { re: /sub[\s-]*foreman/i, label: "Foreman" },
    { re: /\bforeman\b/i, label: "Foreman" },
    { re: /journeyman\s*lineman/i, label: "Journeyman Lineman" },
    { re: /construction\s*lineman/i, label: "Journeyman Lineman" },
    { re: /apprentice\s*lineman/i, label: "Apprentice Lineman" },
    { re: /cable\s*splicer/i, label: "Cable Splicer" },
    { re: /substation\s*(tech|electrician)/i, label: "Substation Technician" },
    { re: /traffic\s*signal/i, label: "Traffic Signal Technician" },
    { re: /tree\s*trimmer/i, label: "Tree Trimmer" },
    { re: /equipment\s*operator/i, label: "Equipment Operator" },
    { re: /\boperator\b/i, label: "Operator" },
    { re: /\bgroundman\b/i, label: "Groundman" },
    { re: /\btechnician\b/i, label: "Technician" },
    { re: /\bsuperintendent\b/i, label: "Superintendent" },
    { re: /\blineman\b/i, label: "Journeyman Lineman" },
    { re: /\bwireman\b/i, label: "Wireman" },
    { re: /\belectrician\b/i, label: "Electrician" },
  ];

  for (const { re, label } of patterns) {
    if (re.test(lower)) return label;
  }

  // Abbreviations
  if (/\bJL\b/i.test(t)) return "Journeyman Lineman";
  if (/\bJW\b/i.test(t)) return "Wireman";
  if (/\bJY\b/i.test(t)) return "Journeyman Lineman";
  if (/\bCW\b/i.test(t)) return "Wireman";

  return "";
}

export function extractNumWorkers(text: string): number {
  const patterns = [
    /(\d+)\s*[-–]?\s*(?:JY|JL|JW|CW)\b/i,
    /(\d+)\s*[-–]?\s*(?:journeyman|apprentice|lineman|wireman|cable\s*splicer|groundman|operator|foreman)/i,
    /need(?:ed|s)?\s*[:.]?\s*(\d+)/i,
    /(\d+)\s*(?:needed|requested|required|open|available)/i,
    /positions?\s*(?:requested|available|open)\s*[:.]?\s*(\d+)/i,
    /qty[:.\s]*(\d+)/i,
  ];
  for (const p of patterns) {
    const m = text.match(p);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > 0 && n < 500) return n;
    }
  }
  return 0;
}

export function extractDuration(text: string): string {
  const t = clean(text);
  const patterns = [
    /(\d+\s*\/\s*\d+(?:\s*(?:nights?|days?))?(?:\s+\d+\/\d+)?)/i,
    /(\d+\s*[-x×]\s*\d+(?:'?s)?)/i,
    /(\d+\s*[-x×]\s*\d+\s*hours?)/i,
    /(\d+\s*(?:hrs?|hours?)\s*(?:per\s*(?:day|week))?)/i,
    /((?:mon|tue|wed|thu|fri|sat|sun)[\s-]+(?:mon|tue|wed|thu|fri|sat|sun)[\s,]*\d+\s*(?:hrs?|hours?))/i,
    /(?:duration|hours?|schedule|shift)[\s:]+([\d\w\s\/x,-]+?)(?:\.|$|\n)/i,
  ];
  for (const p of patterns) {
    const m = t.match(p);
    if (m) return clean(m[1]);
  }
  return "";
}

export function extractWage(text: string): string {
  const t = clean(text);
  // Match wage + optional per diem
  const wageRate = t.match(
    /\$\s*(\d+(?:\.\d{1,2})?)\s*(?:\/?\s*(?:hr|hour|per\s*hour))?/i,
  );
  const perDiem = t.match(
    /\$\s*(\d+)\s*(?:per\s*diem|pd|sub)/i,
  );

  if (wageRate && perDiem) {
    const wr = parseFloat(wageRate[1]);
    if (wr >= 10 && wr <= 500) {
      return `$${wageRate[1]}/hr + $${perDiem[1]}/day`;
    }
  }
  if (wageRate) {
    const val = parseFloat(wageRate[1]);
    if (val >= 10 && val <= 500) return `$${wageRate[1]}/hr`;
  }
  if (/scale\s*pay/i.test(t)) return "Scale Pay";
  return "";
}

export function extractLocation(text: string): string {
  const patterns = [
    /(?:location|worksite|work\s+(?:is\s+)?in|report\s+to|work\s+area)[\s:]+(?:the\s+)?([A-Z][A-Za-z\s,.']+?(?:,\s*[A-Z]{2})?)(?:\s*(?:area|region|$|\.|,\s*(?:must|need|call|contact|report)))/i,
    /(?:location|worksite)[\s:]+([A-Z][A-Za-z\s,.']+?)(?:\s*$|\s*(?:Job|Notes|Shift|Men))/i,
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

export function extractDate(text: string): string {
  // ISO format: YYYY-MM-DD
  const isoMatch = text.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return isoMatch[0];

  // MM/DD/YYYY
  const slashMatch = text.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (slashMatch) {
    const [_, m, d, y] = slashMatch;
    return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }

  // Month DD, YYYY
  const months: Record<string, string> = {
    jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06",
    jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12",
  };
  const namedMatch = text.match(
    /(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/i,
  );
  if (namedMatch) {
    const m = months[namedMatch[1].toLowerCase().substring(0, 3)];
    const d = namedMatch[2].padStart(2, "0");
    return `${namedMatch[3]}-${m}-${d}`;
  }

  return "";
}

// ── Timestamp helpers ───────────────────────────────────────────────────────

export function nowEastern(): string {
  return new Date().toISOString();
}

export function nowDateEastern(): string {
  return new Date().toISOString().split("T")[0];
}

// ── Auth / wall detection ───────────────────────────────────────────────────

export function isAuthWalled(
  $: cheerio.CheerioAPI,
  bodyText: string,
  status: number,
): boolean {
  if (status === 401 || status === 403) return true;

  const lower = bodyText.toLowerCase();
  // Login forms
  if (
    (lower.includes("username") || lower.includes("password")) &&
    (lower.includes("sign in") || lower.includes("log in") || lower.includes("login"))
  ) {
    return true;
  }
  // Empty or redirect pages
  if (bodyText.length < 500 && lower.includes("redirect")) return true;

  // Check page title
  const title = $("title").text().toLowerCase();
  if (title.includes("login") || title.includes("sign in") || title.includes("member login")) {
    return true;
  }

  return false;
}
