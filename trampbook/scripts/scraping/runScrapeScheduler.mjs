/**
 * Trigger a full scrape + notification test
 * This calls the same function the scheduler uses
 */
import { runDailyScrape } from "../server/jobCallsScheduler.ts";

console.log("=== TRIGGERING FULL SCRAPE + NOTIFICATION TEST ===");
console.log("Started at:", new Date().toISOString());
console.log("");

try {
  const result = await runDailyScrape();
  console.log("");
  console.log("=== SCRAPE RESULTS ===");
  console.log("Success:", result.success);
  console.log("Total Scraped:", result.totalScraped);
  console.log("Total Success:", result.totalSuccess);
  console.log("Total Job Calls:", result.totalJobCalls);
  if (result.error) {
    console.log("Error:", result.error);
  }
  console.log("Completed at:", new Date().toISOString());
} catch (err) {
  console.error("FATAL ERROR:", err);
  process.exit(1);
}
