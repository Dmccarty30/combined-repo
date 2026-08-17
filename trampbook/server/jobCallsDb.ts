/**
 * Job Calls Database Module
 * 
 * Manages job postings and scrape results using Drizzle ORM with TiDB.
 * Migrated from Supabase REST API to direct TiDB/Drizzle queries.
 */
import { eq, desc, asc, sql, and, inArray, isNotNull, ne } from "drizzle-orm";
import { getDb } from "./db";
import { jobPostings, scrapeResults, locals } from "../drizzle/schema";

export interface JobCall {
  contractor: string;
  classification: string;
  numCalls: number | null;
  wage?: string;
  duration?: string;
  location?: string;
  description?: string;
  title?: string;
  datePosted?: string;
  sourceUrl?: string;
}

export interface ScrapeResult {
  localNumber: number;
  success: boolean;
  jobCalls: JobCall[];
  siteType?: string;
  pageTitle?: string;
  errorMessage?: string;
  scrapedAt: string;
}

/**
 * Get all locals that have scrapeable job board URLs
 */
export async function getLocalsWithJobBoards(): Promise<Array<{
  localNumber: number;
  city: string;
  state: string;
  jobBoardUrl: string;
}>> {
  const db = await getDb();
  if (!db) return [];

  const data = await db.select({
    localNumber: locals.localNumber,
    city: locals.city,
    state: locals.state,
    jobBoardUrl: locals.jobBoardUrl,
  })
    .from(locals)
    .where(and(
      isNotNull(locals.jobBoardUrl),
      ne(locals.jobBoardUrl, "")
    ))
    .orderBy(asc(locals.localNumber));

  return data
    .filter(d => d.jobBoardUrl && (d.jobBoardUrl.startsWith("http://") || d.jobBoardUrl.startsWith("https://")))
    .map(d => ({
      localNumber: d.localNumber,
      city: d.city || "",
      state: d.state || "",
      jobBoardUrl: d.jobBoardUrl!,
    }));
}

/**
 * Store scraped job calls in the job_postings table.
 * Marks old postings as inactive first, then inserts new ones.
 */
export async function storeJobCalls(scrapeResult: ScrapeResult): Promise<{ stored: number }> {
  if (!scrapeResult.success || scrapeResult.jobCalls.length === 0) {
    return { stored: 0 };
  }

  const db = await getDb();
  if (!db) return { stored: 0 };

  // Mark existing active postings for this local as inactive
  await db.update(jobPostings)
    .set({ isActive: false })
    .where(and(
      eq(jobPostings.localNumber, scrapeResult.localNumber),
      eq(jobPostings.isActive, true)
    ));

  // Insert new job calls
  const rows = scrapeResult.jobCalls.map((call) => {
    const titleParts: string[] = [];
    if (call.contractor) titleParts.push(call.contractor);
    if (call.numCalls && call.numCalls > 0) {
      titleParts.push(`${call.numCalls} ${call.classification || 'call(s)'}`);
    } else if (call.classification) {
      titleParts.push(call.classification);
    }
    const structuredTitle = titleParts.length > 0 ? titleParts.join(" — ") : call.title || "";

    const descParts: string[] = [];
    if (call.description) descParts.push(call.description);
    if (call.contractor) descParts.push(`Contractor: ${call.contractor}`);
    if (call.numCalls && call.numCalls > 0) descParts.push(`Calls: ${call.numCalls}`);
    if (call.duration) descParts.push(`Duration: ${call.duration}`);
    if (call.wage) descParts.push(`Wage: ${call.wage}`);
    const structuredDesc = descParts.join(" | ");

    return {
      localNumber: scrapeResult.localNumber,
      title: structuredTitle.substring(0, 500) || null,
      description: structuredDesc.substring(0, 2000) || null,
      datePosted: call.datePosted || new Date().toISOString().split("T")[0],
      classification: (call.classification || "").substring(0, 128) || null,
      contractor: (call.contractor || "").substring(0, 255) || null,
      duration: (call.duration || "").substring(0, 128) || null,
      wage: (call.wage || "").substring(0, 128) || null,
      numCalls: call.numCalls || 1,
      location: (call.location || "").substring(0, 500) || null,
      sourceUrl: (call.sourceUrl || "").substring(0, 500) || null,
      isActive: true,
      scrapedAt: new Date(scrapeResult.scrapedAt),
    };
  });

  // Insert in batches of 50 to avoid query size limits
  for (let i = 0; i < rows.length; i += 50) {
    const batch = rows.slice(i, i + 50);
    await db.insert(jobPostings).values(batch);
  }

  return { stored: rows.length };
}

/**
 * Store a scrape result record for audit/history
 */
export async function storeScrapeRecord(scrapeResult: ScrapeResult): Promise<void> {
  const db = await getDb();
  if (!db) return;

  await db.insert(scrapeResults).values({
    localNumber: scrapeResult.localNumber,
    scrapeType: "job_calls",
    status: scrapeResult.success ? "success" : "error",
    url: scrapeResult.jobCalls[0]?.sourceUrl || "",
    parsedData: {
      siteType: scrapeResult.siteType,
      jobCallsCount: scrapeResult.jobCalls.length,
      pageTitle: scrapeResult.pageTitle,
    },
    errorMessage: scrapeResult.errorMessage || null,
  });
}

/**
 * Get all active job postings, optionally filtered by local number.
 */
export async function getActiveJobCalls(localNumber?: number): Promise<any[]> {
  const db = await getDb();
  if (!db) return [];

  if (localNumber) {
    return db.select().from(jobPostings)
      .where(and(
        eq(jobPostings.isActive, true),
        eq(jobPostings.localNumber, localNumber)
      ))
      .orderBy(desc(jobPostings.scrapedAt), asc(jobPostings.localNumber));
  }

  return db.select().from(jobPostings)
    .where(eq(jobPostings.isActive, true))
    .orderBy(desc(jobPostings.scrapedAt), asc(jobPostings.localNumber));
}

/**
 * Get job call summary per local (count of active postings per local)
 */
export async function getJobCallsSummary(): Promise<Array<{
  localNumber: number;
  count: number;
  lastScraped: string;
}>> {
  const db = await getDb();
  if (!db) return [];

  const data = await db.select({
    localNumber: jobPostings.localNumber,
    count: sql<number>`COUNT(*)`.as("count"),
    lastScraped: sql<string>`MAX(${jobPostings.scrapedAt})`.as("lastScraped"),
  })
    .from(jobPostings)
    .where(eq(jobPostings.isActive, true))
    .groupBy(jobPostings.localNumber)
    .orderBy(asc(jobPostings.localNumber));

  return data.map(row => ({
    localNumber: row.localNumber,
    count: Number(row.count),
    lastScraped: String(row.lastScraped),
  }));
}

/**
 * Get the last scrape run metadata
 */
export async function getLastScrapeRun(): Promise<{
  lastRun: string | null;
  totalLocals: number;
  totalSuccess: number;
  totalJobCalls: number;
} | null> {
  const db = await getDb();
  if (!db) return null;

  const data = await db.select().from(scrapeResults)
    .where(eq(scrapeResults.scrapeType, "job_calls"))
    .orderBy(desc(scrapeResults.scrapedAt))
    .limit(50);

  if (data.length === 0) return null;

  const latestTime = new Date(data[0].scrapedAt).getTime();
  const batchResults = data.filter(d => {
    const t = new Date(d.scrapedAt).getTime();
    return Math.abs(t - latestTime) < 5 * 60 * 1000;
  });

  return {
    lastRun: data[0].scrapedAt.toISOString(),
    totalLocals: batchResults.length,
    totalSuccess: batchResults.filter(d => d.status === "success").length,
    totalJobCalls: batchResults.reduce((sum, d) => sum + ((d.parsedData as any)?.jobCallsCount || 0), 0),
  };
}

/**
 * Get per-local scrape status (latest scrape result for each local)
 */
export async function getPerLocalScrapeStatus(): Promise<Array<{
  localNumber: number;
  status: string;
  siteType: string;
  jobCallsCount: number;
  scrapedAt: string;
  errorMessage: string | null;
  url: string;
}>> {
  const db = await getDb();
  if (!db) return [];

  const data = await db.select().from(scrapeResults)
    .where(eq(scrapeResults.scrapeType, "job_calls"))
    .orderBy(desc(scrapeResults.scrapedAt))
    .limit(200);

  const latestPerLocal = new Map<number, any>();
  for (const row of data) {
    if (!latestPerLocal.has(row.localNumber)) {
      latestPerLocal.set(row.localNumber, {
        localNumber: row.localNumber,
        status: row.status,
        siteType: (row.parsedData as any)?.siteType || "unknown",
        jobCallsCount: (row.parsedData as any)?.jobCallsCount || 0,
        scrapedAt: row.scrapedAt.toISOString(),
        errorMessage: row.errorMessage,
        url: row.url || "",
      });
    }
  }

  return Array.from(latestPerLocal.values()).sort((a, b) => a.localNumber - b.localNumber);
}

/**
 * Get local info for a set of local numbers (for display purposes)
 */
export async function getLocalsByNumbers(localNumbers: number[]): Promise<Map<number, { city: string; state: string; resignDates: string | null; howToResign: string | null }>> {
  if (localNumbers.length === 0) return new Map();

  const db = await getDb();
  if (!db) return new Map();

  const data = await db.select({
    localNumber: locals.localNumber,
    city: locals.city,
    state: locals.state,
    resignDates: locals.resignDates,
    howToResign: locals.howToResign,
  })
    .from(locals)
    .where(inArray(locals.localNumber, localNumbers));

  const map = new Map<number, { city: string; state: string; resignDates: string | null; howToResign: string | null }>();
  for (const d of data) {
    map.set(d.localNumber, { city: d.city, state: d.state, resignDates: d.resignDates, howToResign: d.howToResign });
  }
  return map;
}
