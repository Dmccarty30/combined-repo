/**
 * AI Context Builder (RAG-style)
 * 
 * Retrieves relevant context from the database based on the user's query
 * and injects it into the AI prompt for more accurate, data-aware responses.
 * 
 * This replaces a full vector DB (ChromaDB) with keyword-based retrieval
 * from our existing MySQL/Supabase data — simpler, no extra dependencies,
 * and perfectly suited for our structured IBEW data.
 */

import { getAllLocals, getLocalByNumber } from "./db";
import { getActiveJobCalls, getJobCallsSummary, getLocalsByNumbers } from "./jobCallsDb";
import { getWatchedLocalNumbers } from "./watchListDb";
import { IBEW_SYSTEM_PROMPT, JOB_ANALYSIS_PROMPT, DAILY_BRIEFING_PROMPT, STORM_ANALYSIS_PROMPT } from "./ibewKnowledge";

// Keywords that trigger specific context retrieval
const JOB_KEYWORDS = ["job", "call", "work", "opening", "hiring", "available", "calls", "posting", "employment"];
const LOCAL_KEYWORDS = ["local", "hall", "union", "ibew", "lu"];
const SIGN_KEYWORDS = ["sign", "book", "resign", "signing", "book 2", "book2"];
const PAY_KEYWORDS = ["pay", "wage", "scale", "rate", "salary", "per diem", "compensation"];
const TRAVEL_KEYWORDS = ["travel", "drive", "distance", "route", "map", "location", "where", "address", "directions", "gps", "coordinates", "how do i get", "located", "find the hall"];
const CONTACT_KEYWORDS = ["phone", "number", "call", "email", "contact", "dispatch", "reach", "talk to", "get ahold", "get a hold", "dispatcher", "fax", "how do i contact", "who do i call"];
const STORM_KEYWORDS = ["storm", "emergency", "hurricane", "outage", "restoration", "damage", "inclement", "weather", "rain", "rainout", "rain day", "rained out", "lightning", "wind", "tornado", "ice", "snow", "cold", "heat", "wet"];
const CBA_KEYWORDS = ["cba", "contract", "agreement", "article", "section", "addendum", "mou", "memorandum", "provision", "clause", "grievance", "violation", "steward", "overtime", "double time", "show up", "show-up", "reporting", "travel time", "subsistence", "per diem", "holiday", "break", "lunch", "shift", "differential"];
const RESIGN_KEYWORDS = ["resign", "re-sign", "monthly", "deadline", "window", "10th", "16th"];
const CDL_KEYWORDS = ["cdl", "license", "driver", "dot", "medical", "physical"];
const CLASSIFICATION_KEYWORDS = ["lineman", "wireman", "cable splicer", "groundman", "operator", "tree trimmer", "classification"];

interface ContextResult {
  context: string;
  sources: string[];
}

/**
 * Extract local numbers mentioned in the user's message.
 * Matches patterns like "Local 134", "LU 357", "#48", "local 48"
 */
export function extractLocalNumbers(message: string): number[] {
  const patterns = [
    /local\s*#?\s*(\d+)/gi,
    /lu\s*#?\s*(\d+)/gi,
    /#(\d+)/g,
    /(\d{1,4})\s*local/gi,
  ];

  const numbers = new Set<number>();
  for (const pattern of patterns) {
    let match;
    while ((match = pattern.exec(message)) !== null) {
      const num = parseInt(match[1]);
      if (num > 0 && num < 10000) {
        numbers.add(num);
      }
    }
  }

  // Fallback: if no local found yet, look for bare 2-4 digit numbers that could be local numbers
  // Only match if the message also has context suggesting a local (hall, address, where, phone, etc.)
  if (numbers.size === 0) {
    const contextWords = ['hall', 'address', 'where', 'location', 'phone', 'email', 'dispatch', 'contact',
      'sign', 'book', 'resign', 'scale', 'pay', 'wage', 'rate', 'cba', 'contract', 'weather',
      'rain', 'storm', 'inclement', 'policy', 'at', 'for', 'about'];
    const lower = message.toLowerCase();
    const hasContext = contextWords.some(w => lower.includes(w));
    if (hasContext) {
      const bareNumbers = message.match(/\b(\d{1,4})\b/g);
      if (bareNumbers) {
        for (const n of bareNumbers) {
          const num = parseInt(n);
          // Valid IBEW local numbers are typically 1-9999
          if (num >= 1 && num <= 9999) {
            numbers.add(num);
          }
        }
      }
    }
  }

  return Array.from(numbers);
}

/**
 * Check if message contains any keywords from a list
 */
function hasKeywords(message: string, keywords: string[]): boolean {
  const lower = message.toLowerCase();
  return keywords.some((kw) => lower.includes(kw));
}

/**
 * Build context string for specific locals
 */
async function getLocalsContext(localNumbers: number[]): Promise<string> {
  const locals = [];
  for (const num of localNumbers.slice(0, 5)) {
    const local = await getLocalByNumber(num);
    if (local) {
      locals.push(local);
    }
  }

  if (locals.length === 0) return "";

  return locals
    .map((l) => {
      const parts = [`Local #${l.localNumber} — ${l.city}, ${l.state}`];
      if (l.address) parts.push(`Address/Location: ${l.address}`);
      if (l.phone) parts.push(`Phone: ${l.phone}`);
      if (l.email) parts.push(`Email: ${l.email}`);
      if (l.contactDispatch) parts.push(`Dispatch Contact: ${l.contactDispatch}`);
      if (l.website) parts.push(`Website: ${l.website}`);
      if (l.bookSignReq) parts.push(`Book Sign Requirements: ${l.bookSignReq}`);
      if (l.signBook2) parts.push(`Sign Book 2 Details: ${l.signBook2}`);
      if (l.signBook2Url) parts.push(`Sign Book 2 URL: ${l.signBook2Url}`);
      if (l.signResignInfo) parts.push(`Resign Info/URL: ${l.signResignInfo}`);
      if (l.resignDates) parts.push(`Resign Dates: ${l.resignDates}`);
      if (l.howToResign) parts.push(`How To Resign: ${l.howToResign}`);
      if (l.jobBoardUrl) parts.push(`Job Board: ${l.jobBoardUrl}`);
      if (l.jobLine) parts.push(`Job Line: ${l.jobLine}`);
      if (l.policiesProc) parts.push(`Policies & Procedures: ${l.policiesProc}`);
      if (l.outsideAgreements) parts.push(`Outside Agreements/CBA: ${l.outsideAgreements}`);
      if (l.lat && l.lng) parts.push(`GPS Coordinates: ${l.lat}, ${l.lng}`);
      return parts.join("\n");
    })
    .join("\n---\n");
}

/**
 * Build context string for active job calls
 */
async function getJobCallsContext(localNumbers?: number[]): Promise<string> {
  try {
    const calls = await getActiveJobCalls();
    if (!calls || calls.length === 0) return "No active job calls at this time.";

    const filtered = localNumbers && localNumbers.length > 0
      ? calls.filter((c: any) => localNumbers.includes(c.localNumber))
      : calls;

    if (filtered.length === 0) {
      return localNumbers
        ? `No active job calls for Local(s) ${localNumbers.join(", ")} at this time.`
        : "No active job calls at this time.";
    }

    // Group by local
    const byLocal = new Map<number, any[]>();
    for (const call of filtered.slice(0, 50)) {
      const existing = byLocal.get(call.localNumber) || [];
      existing.push(call);
      byLocal.set(call.localNumber, existing);
    }

    const lines: string[] = [];
    for (const [localNum, localCalls] of Array.from(byLocal.entries())) {
      const first = localCalls[0];
      lines.push(`\nLocal #${localNum} (${first.city || ""}, ${first.state || ""}) — ${localCalls.length} active call(s):`);
      for (const call of localCalls.slice(0, 5)) {
        const desc = [call.title || "Job Call"];
        if (call.classification) desc.push(`Classification: ${call.classification}`);
        if (call.contractor) desc.push(`Contractor: ${call.contractor}`);
        if (call.duration) desc.push(`Duration: ${call.duration}`);
        if (call.wage) desc.push(`Wage: ${call.wage}`);
        if (call.location) desc.push(`Location: ${call.location}`);
        if (call.numCalls) desc.push(`# of Calls: ${call.numCalls}`);
        lines.push(`  • ${desc.join(" | ")}`);
      }
      if (localCalls.length > 5) {
        lines.push(`  ... and ${localCalls.length - 5} more calls`);
      }
    }

    return lines.join("\n");
  } catch (e) {
    console.warn("[AIContext] Failed to get job calls:", e);
    return "";
  }
}

/**
 * Build context for job call summary (counts per local)
 */
async function getJobSummaryContext(): Promise<string> {
  try {
    const summary = await getJobCallsSummary();
    if (!summary || summary.length === 0) return "No job call data available.";

    const lines = summary
      .sort((a, b) => b.count - a.count)
      .slice(0, 20)
      .map((s) => `Local #${s.localNumber}: ${s.count} active call(s) (last scraped: ${s.lastScraped})`);

    return `Job Call Summary (top ${lines.length} locals by activity):\n${lines.join("\n")}`;
  } catch (e) {
    console.warn("[AIContext] Failed to get job summary:", e);
    return "";
  }
}

/**
 * Main context builder — analyzes the user's message and retrieves relevant data.
 */
export async function buildAIContext(
  userMessage: string,
  userId?: number
): Promise<ContextResult> {
  const context: string[] = [];
  const sources: string[] = [];

  const mentionedLocals = extractLocalNumbers(userMessage);

  // 1. If specific locals are mentioned, get their details
  if (mentionedLocals.length > 0) {
    const localsCtx = await getLocalsContext(mentionedLocals);
    if (localsCtx) {
      context.push(`=== LOCAL UNION DETAILS ===\n${localsCtx}`);
      sources.push("locals_database");
    }
  }

  // 2. If asking about jobs/calls, get active job calls
  if (hasKeywords(userMessage, JOB_KEYWORDS) || hasKeywords(userMessage, PAY_KEYWORDS)) {
    const jobCtx = await getJobCallsContext(mentionedLocals.length > 0 ? mentionedLocals : undefined);
    if (jobCtx) {
      context.push(`=== ACTIVE JOB CALLS ===\n${jobCtx}`);
      sources.push("job_postings");
    }
  }

  // 3. If asking about signing books, get local sign info
  if (hasKeywords(userMessage, SIGN_KEYWORDS)) {
    if (mentionedLocals.length > 0) {
      const localsCtx = await getLocalsContext(mentionedLocals);
      if (localsCtx && !context.some((c) => c.includes("LOCAL UNION DETAILS"))) {
        context.push(`=== BOOK SIGNING INFO ===\n${localsCtx}`);
        sources.push("locals_signing_info");
      }
    } else {
      // General signing question — provide a few popular locals
      context.push(`=== BOOK SIGNING GENERAL ===\nTo sign Book 2 at a local, you typically need: valid journeyman card, current dues receipt, and CDL (for lineman). Each local has different resign dates and procedures. Ask about a specific local number for detailed signing info.`);
      sources.push("general_knowledge");
    }
  }

  // 4. If asking about travel/location/address, get local details
  if (hasKeywords(userMessage, TRAVEL_KEYWORDS) && mentionedLocals.length > 0) {
    const localsCtx = await getLocalsContext(mentionedLocals);
    if (localsCtx && !context.some((c) => c.includes("LOCAL UNION DETAILS"))) {
      context.push(`=== LOCATION INFO ===\n${localsCtx}`);
      sources.push("locals_location");
    }
  }

  // 4b. If asking about contact/phone/email/dispatch, get local details
  if (hasKeywords(userMessage, CONTACT_KEYWORDS) && mentionedLocals.length > 0) {
    const localsCtx = await getLocalsContext(mentionedLocals);
    if (localsCtx && !context.some((c) => c.includes("LOCAL UNION DETAILS"))) {
      context.push(`=== CONTACT INFO ===\n${localsCtx}`);
      sources.push("locals_contact");
    }
  }

  // 4c. If asking about CBA/contract/weather terms for a specific local, ensure local data is loaded
  if ((hasKeywords(userMessage, CBA_KEYWORDS) || hasKeywords(userMessage, STORM_KEYWORDS)) && mentionedLocals.length > 0) {
    const localsCtx = await getLocalsContext(mentionedLocals);
    if (localsCtx && !context.some((c) => c.includes("LOCAL UNION DETAILS"))) {
      context.push(`=== LOCAL UNION DETAILS ===\n${localsCtx}`);
      sources.push("locals_database");
    }
  }

  // 5. If user has watched locals and asking generally about jobs, include their watch context
  if (userId && hasKeywords(userMessage, JOB_KEYWORDS) && mentionedLocals.length === 0) {
    try {
      const watchedLocals = await getWatchedLocalNumbers(userId);
      if (watchedLocals.length > 0) {
        const watchedJobCtx = await getJobCallsContext(watchedLocals);
        if (watchedJobCtx && !context.some((c) => c.includes("ACTIVE JOB CALLS"))) {
          context.push(`=== YOUR WATCHED LOCALS - JOB CALLS ===\n${watchedJobCtx}`);
          sources.push("watched_locals_jobs");
        }
      }
    } catch (e) {
      // Non-critical, skip
    }
  }

  // 6. If asking about storms, add storm context
  if (hasKeywords(userMessage, STORM_KEYWORDS)) {
    context.push(`=== STORM WORK GUIDANCE ===\nStorm calls typically pay premium rates (often all double-time). Work is usually 7/10s or 7/12s. Register with major storm contractors in advance: Pike Electric, MYR Group, Quanta Services, Asplundh, Mastec. Keep your storm bag ready with 2-4 weeks of gear. Hotels fill fast — some contractors provide lodging.`);
    sources.push("storm_knowledge");
  }

  // 7. If asking about resign procedures
  if (hasKeywords(userMessage, RESIGN_KEYWORDS) && mentionedLocals.length === 0) {
    context.push(`=== RESIGN PROCEDURES (GENERAL) ===\nMost IBEW locals require monthly resign to stay on Book 2. Common resign window: 10th-16th of each month. Methods vary by local: email, phone, fax, online portal, or in-person. Missing a resign date means you fall off the book and must re-sign from the bottom. Always confirm procedures directly with the local.`);
    sources.push("resign_knowledge");
  }

  // 8. If no specific context was found but it's a general question, add a summary
  if (context.length === 0 && (hasKeywords(userMessage, JOB_KEYWORDS) || hasKeywords(userMessage, LOCAL_KEYWORDS))) {
    const summaryCtx = await getJobSummaryContext();
    if (summaryCtx) {
      context.push(`=== JOB MARKET OVERVIEW ===\n${summaryCtx}`);
      sources.push("job_summary");
    }
  }

  return {
    context: context.join("\n\n"),
    sources,
  };
}

/**
 * Build the augmented system prompt with RAG context injected.
 */
export function buildAugmentedPrompt(baseSystemPrompt: string, ragContext: string): string {
  if (!ragContext) return baseSystemPrompt;

  return `${baseSystemPrompt}

Use the following real-time data from the IBEW database to answer the user's question accurately. If the data doesn't contain the answer, say so and provide general guidance instead.

--- DATABASE CONTEXT ---
${ragContext}
--- END CONTEXT ---

Important: Base your answers on the provided context data when relevant. Cite specific local numbers, job details, and dates from the context.`;
}
