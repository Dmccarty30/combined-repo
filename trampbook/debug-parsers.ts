/**
 * Deep debug for #1249 and #53 to understand exact card/table structure
 */
import * as cheerio from "cheerio";

const TIMEOUT = 20000;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36";

async function fetchPage(url: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT);
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA }, signal: controller.signal });
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

async function debug1249() {
  console.log("\n=== DEEP DEBUG #1249 ===\n");
  const html = await fetchPage("https://www.ibew1249.org/job-calls");
  const $ = cheerio.load(html);

  // Look at ALL w-dyn-item elements (not just job-collection-item)
  console.log("All w-dyn-item elements:");
  $(".w-dyn-item").each((i, el) => {
    const classes = $(el).attr("class") || "";
    const text = $(el).text().trim().substring(0, 200);
    console.log(`\n  [${i}] classes="${classes}"`);
    console.log(`  text: "${text}"`);
    
    // Show children structure
    $(el).children().each((ci, child) => {
      const childClass = $(child).attr("class") || "";
      const childText = $(child).text().trim().substring(0, 150);
      console.log(`    child[${ci}] tag=${child.tagName} class="${childClass}" text="${childText}"`);
      
      // Go one more level deep for grid/cell structure
      $(child).children().each((gi, grandchild) => {
        const gcClass = $(grandchild).attr("class") || "";
        const gcText = $(grandchild).text().trim().substring(0, 100);
        if (gcText) {
          console.log(`      gc[${gi}] tag=${grandchild.tagName} class="${gcClass}" text="${gcText}"`);
        }
      });
    });
  });

  // Also check for collection-list-wrapper
  console.log("\n\nCollection list wrappers:");
  $("[class*='collection-list']").each((i, el) => {
    console.log(`  [${i}] class="${$(el).attr('class')}" children=${$(el).children().length}`);
  });
}

async function debug53() {
  console.log("\n=== DEEP DEBUG #53 ===\n");
  const html = await fetchPage("https://members.ibewlocal53.org/workeropenjobs");
  const $ = cheerio.load(html);

  // Look at the table structure more carefully
  // The first table has the job listing headers
  const table = $("table").first();
  console.log("First table rows:");
  table.find("tr").each((ri, row) => {
    const tds = $(row).find("td, th");
    console.log(`\n  Row ${ri} (${tds.length} cells):`);
    tds.each((ci, cell) => {
      const cellHtml = $(cell).html()?.substring(0, 300) || "";
      console.log(`    Cell ${ci}: "${cellHtml}"`);
    });
  });

  // Look for job detail sections (bold label + value pairs)
  console.log("\n\nLooking for job detail blocks:");
  // Find containers that have multiple bold labels
  $("div, td").each((_, el) => {
    const bolds = $(el).find("> b, > strong");
    if (bolds.length >= 3) {
      console.log(`\n  Container with ${bolds.length} bold labels:`);
      const text = $(el).text().trim().substring(0, 500);
      console.log(`  Full text: "${text}"`);
    }
  });

  // Look for employer names in the table
  console.log("\n\nEmployer column values:");
  table.find("tr").each((ri, row) => {
    const cells = $(row).find("td");
    if (cells.length >= 3) {
      const employer = $(cells[2]).text().trim();
      const city = $(cells[3]).text().trim();
      if (employer && employer !== "Employer") {
        console.log(`  Row ${ri}: employer="${employer}" city="${city}"`);
      }
    }
  });
}

async function main() {
  await debug1249();
  await debug53();
}

main().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
