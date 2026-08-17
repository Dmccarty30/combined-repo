import { scrapeLocalJobCalls } from "./server/jobCallsScraper";
import { getAllLocals } from "./server/db";

async function main() {
  const allLocals = await getAllLocals();

  const withBoards = allLocals.filter(
    (l: any) => l.jobBoard && l.jobBoard.startsWith("http")
  );

  console.log(`\nTesting ${withBoards.length} locals with job board URLs\n`);

  const results: Array<{
    local: number;
    city: string;
    state: string;
    url: string;
    status: string;
    siteType: string;
    callCount: number;
    calls: Array<{
      contractor: string;
      classification: string;
      duration: string;
      wage: string;
      location: string;
      numCalls: number | null;
    }>;
    error?: string;
  }> = [];

  for (const local of withBoards) {
    const url = local.jobBoard!;
    console.log(`Scraping #${local.localNumber} (${local.city}, ${local.state})...`);

    try {
      const result = await scrapeLocalJobCalls(local.localNumber, url);
      results.push({
        local: local.localNumber,
        city: local.city,
        state: local.state,
        url,
        status: result.error ? "FAILED" : "SUCCESS",
        siteType: result.siteType,
        callCount: result.jobCalls.length,
        calls: result.jobCalls.map((c) => ({
          contractor: c.contractor || "",
          classification: c.classification || "",
          duration: c.duration || "",
          wage: c.wage || "",
          location: c.location || "",
          numCalls: c.numCalls,
        })),
        error: result.error,
      });
      console.log(
        `  → ${result.error ? "FAIL" : "OK"} | ${result.siteType} | ${result.jobCalls.length} calls${result.error ? ` | ${result.error}` : ""}`
      );
    } catch (e: any) {
      results.push({
        local: local.localNumber,
        city: local.city,
        state: local.state,
        url,
        status: "ERROR",
        siteType: "unknown",
        callCount: 0,
        calls: [],
        error: e.message,
      });
      console.log(`  → ERROR: ${e.message}`);
    }
  }

  // Summary
  const successful = results.filter((r) => r.status === "SUCCESS");
  const failed = results.filter((r) => r.status !== "SUCCESS");
  const totalCalls = successful.reduce((sum, r) => sum + r.callCount, 0);

  console.log(`\n${"=".repeat(60)}`);
  console.log(`SUMMARY`);
  console.log(`${"=".repeat(60)}`);
  console.log(`Total locals tested: ${results.length}`);
  console.log(`Successful: ${successful.length}`);
  console.log(`Failed: ${failed.length}`);
  console.log(`Total job calls found: ${totalCalls}`);

  // Site type distribution
  const siteTypes: Record<string, number> = {};
  for (const r of successful) {
    siteTypes[r.siteType] = (siteTypes[r.siteType] || 0) + 1;
  }
  console.log(`\nSite Type Distribution:`);
  for (const [type, count] of Object.entries(siteTypes).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${type}: ${count} locals`);
  }

  // Successful locals with calls
  console.log(`\nLocals with job calls:`);
  for (const r of successful.filter((r) => r.callCount > 0).sort((a, b) => b.callCount - a.callCount)) {
    console.log(`  #${r.local} ${r.city}, ${r.state}: ${r.callCount} calls (${r.siteType})`);
    for (const c of r.calls.slice(0, 3)) {
      const parts = [];
      if (c.contractor) parts.push(c.contractor);
      if (c.classification) parts.push(c.classification);
      if (c.numCalls) parts.push(`(${c.numCalls})`);
      if (c.wage) parts.push(c.wage);
      if (c.location) parts.push(`@ ${c.location}`);
      console.log(`    • ${parts.join(" | ")}`);
    }
    if (r.calls.length > 3) console.log(`    ... and ${r.calls.length - 3} more`);
  }

  // Failed locals
  console.log(`\nFailed locals:`);
  for (const r of failed) {
    console.log(`  #${r.local} ${r.city}, ${r.state}: ${r.error || "unknown error"} (${r.url})`);
  }

  // Save full results to JSON
  const fs = await import("fs");
  fs.writeFileSync(
    "/home/ubuntu/full-scrape-results.json",
    JSON.stringify(results, null, 2)
  );
  console.log(`\nFull results saved to /home/ubuntu/full-scrape-results.json`);

  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
