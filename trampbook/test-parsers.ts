/**
 * Quick test of rebuilt scraper parsers against live sites
 */
import { scrapeLocalJobCalls } from "./server/jobCallsScraper";

const testLocals = [
  { localNumber: 66, url: "https://ibew66.com/jobcalls/", label: "Houston (contractor_sections)" },
  { localNumber: 1249, url: "https://www.ibew1249.org/job-calls", label: "Cicero NY (webflow_cards)" },
  { localNumber: 44, url: "https://ibew44.com/workeropenjobs", label: "Butte MT (unionactive_table)" },
  { localNumber: 77, url: "https://ibew77.workingsystems.com/dispatch/public-dispatch", label: "Seattle (workingsystems)" },
  { localNumber: 53, url: "https://members.ibewlocal53.org/workeropenjobs", label: "Kansas City (unionactive_table)" },
  { localNumber: 760, url: "https://www.ibew760.com/job-calls/", label: "Knoxville (wordpress_blog)" },
];

async function main() {
  for (const local of testLocals) {
    console.log(`\n${"=".repeat(60)}`);
    console.log(`Testing #${local.localNumber} — ${local.label}`);
    console.log(`URL: ${local.url}`);
    console.log("=".repeat(60));

    try {
      const result = await scrapeLocalJobCalls(local.localNumber, local.url);
      console.log(`Status: ${result.success ? "SUCCESS" : "FAILED"}`);
      console.log(`Site Type: ${result.siteType}`);
      console.log(`Job Calls: ${result.jobCalls.length}`);
      if (result.errorMessage) console.log(`Error: ${result.errorMessage}`);

      for (const call of result.jobCalls.slice(0, 3)) {
        console.log(`  ---`);
        console.log(`  Contractor: ${call.contractor || "(none)"}`);
        console.log(`  Classification: ${call.classification || "(none)"}`);
        console.log(`  Duration: ${call.duration || "(none)"}`);
        console.log(`  Wage: ${call.wage || "(none)"}`);
        console.log(`  Location: ${call.location || "(none)"}`);
        console.log(`  Num Calls: ${call.numCalls ?? "(none)"}`);
        console.log(`  Title: ${call.title.substring(0, 100)}`);
      }
      if (result.jobCalls.length > 3) {
        console.log(`  ... and ${result.jobCalls.length - 3} more`);
      }
    } catch (err: any) {
      console.error(`ERROR: ${err.message}`);
    }
  }
}

main().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
