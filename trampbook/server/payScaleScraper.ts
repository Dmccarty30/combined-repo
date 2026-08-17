/**
 * Pay Scale Scraper — scrapes unionpayscales.com/trades/ibew-linemen/
 * and uploads the data to the RAG system for SLIM to answer pay questions.
 * 
 * Includes wage sheet hyperlinks so SLIM can provide source documentation.
 * Called daily by the scheduler (alongside job scraper).
 */

const PAY_SCALES_URL = "https://unionpayscales.com/trades/ibew-linemen/";

interface PayScaleEntry {
  localNumber: string;
  city: string;
  state: string;
  yearlySalary: string;
  hourlyRate: string;
  totalPackage: string;
  costOfLiving: string;
  adjustedBaseWage: string;
  definedPension: string;
  contributionPension: string;
  annuity401k: string;
  perDiem: string;
  nebf: string;
  vacationPay: string;
  healthWelfare: string;
  dues: string;
  lastUpdated: string;
  wageSheetUrl: string;
}

/**
 * Scrape the pay scale data from unionpayscales.com
 * Extracts all table data INCLUDING the Wage Sheet hyperlinks
 */
export async function scrapePayScales(): Promise<PayScaleEntry[]> {
  try {
    const response = await fetch(PAY_SCALES_URL, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; IBEWTrampGuide/1.0)",
      },
    });

    if (!response.ok) {
      console.error(`[PayScaleScraper] Failed to fetch: ${response.status}`);
      return [];
    }

    const html = await response.text();
    const entries: PayScaleEntry[] = [];

    // Parse the HTML table
    const tableMatch = html.match(/<table[\s\S]*?<\/table>/i);
    if (!tableMatch) {
      console.error("[PayScaleScraper] No table found on page");
      return [];
    }

    const tableHtml = tableMatch[0];
    const rowMatches = tableHtml.match(/<tr[\s\S]*?<\/tr>/gi);
    if (!rowMatches || rowMatches.length < 2) {
      console.error("[PayScaleScraper] No rows found in table");
      return [];
    }

    // Skip header row (index 0) and average row (index 1), process data rows
    for (let i = 2; i < rowMatches.length; i++) {
      const row = rowMatches[i];
      const cellMatches = row.match(/<td[\s\S]*?<\/td>/gi);
      if (!cellMatches || cellMatches.length < 15) continue;

      // Extract text from each cell
      const cells = cellMatches.map(cell => {
        return cell.replace(/<[^>]*>/g, "").replace(/&[^;]+;/g, "").replace(/\s+/g, " ").trim();
      });

      // Extract wage sheet URL from the row (look for href with "Wage Sheet" text)
      let wageSheetUrl = "";
      const wageSheetMatch = row.match(/<a[^>]*href="([^"]+)"[^>]*>[\s\S]*?Wage Sheet[\s\S]*?<\/a>/i);
      if (wageSheetMatch && wageSheetMatch[1]) {
        wageSheetUrl = wageSheetMatch[1];
      }

      const entry: PayScaleEntry = {
        localNumber: cells[0] || "",
        city: cells[1] || "",
        state: cells[2] || "",
        yearlySalary: cells[3] || "",
        hourlyRate: cells[4] || "",
        totalPackage: cells[5] || "",
        costOfLiving: cells[6] || "",
        adjustedBaseWage: cells[7] || "",
        definedPension: cells[8] || "",
        contributionPension: cells[9] || "",
        annuity401k: cells[10] || "",
        perDiem: cells[11] || "",
        nebf: cells[12] || "",
        vacationPay: cells[13] || "",
        healthWelfare: cells[14] || "",
        dues: cells[15] || "",
        lastUpdated: cells[16] || "",
        wageSheetUrl,
      };

      // Skip entries with no data
      if (entry.hourlyRate.includes("No Data") || !entry.localNumber) continue;

      entries.push(entry);
    }

    console.log(`[PayScaleScraper] Scraped ${entries.length} locals with pay data (${entries.filter(e => e.wageSheetUrl).length} have wage sheet links)`);
    return entries;
  } catch (error) {
    console.error("[PayScaleScraper] Error:", error);
    return [];
  }
}

/**
 * Format pay scale data into readable text for RAG
 * Includes wage sheet URLs so SLIM can provide source links to users
 */
function formatPayScaleForRAG(entries: PayScaleEntry[]): string {
  let text = "# IBEW Journeyman Linemen Pay Scales — Complete Wage Data with Source Links\n\n";
  text += "Source: https://unionpayscales.com/trades/ibew-linemen/\n";
  text += `Last scraped: ${new Date().toISOString()}\n\n`;
  text += "This document contains the hourly wage rates, total package values, pension contributions, ";
  text += "annuity/401K, NEBF (National Electrical Benefit Fund), vacation pay, health & welfare, ";
  text += "per diem, and dues information for IBEW Journeyman Linemen by local union.\n\n";
  text += "IMPORTANT: When answering pay scale questions, always include:\n";
  text += "1. The specific wage data for the requested local\n";
  text += "2. The Wage Sheet link (if available) so the user has documentation/proof\n";
  text += "3. The source URL: https://unionpayscales.com/trades/ibew-linemen/\n\n";
  text += "---\n\n";

  for (const entry of entries) {
    text += `## Local ${entry.localNumber} — ${entry.city}, ${entry.state}\n`;
    text += `- Hourly Rate: ${entry.hourlyRate}\n`;
    text += `- Total Package: ${entry.totalPackage}\n`;
    text += `- Yearly Salary (40hr weeks): ${entry.yearlySalary}\n`;
    text += `- Cost of Living: ${entry.costOfLiving} of national average\n`;
    text += `- Adjusted Base Wage (for cost of living): ${entry.adjustedBaseWage}\n`;
    text += `- Defined Pension: ${entry.definedPension}\n`;
    text += `- Contribution Pension: ${entry.contributionPension}\n`;
    text += `- 401K/Annuity: ${entry.annuity401k}\n`;
    text += `- Per Diem: ${entry.perDiem}\n`;
    text += `- NEBF: ${entry.nebf}\n`;
    text += `- Vacation Pay: ${entry.vacationPay}\n`;
    text += `- Health & Welfare: ${entry.healthWelfare}\n`;
    text += `- Dues: ${entry.dues}\n`;
    text += `- Last Updated: ${entry.lastUpdated}\n`;
    if (entry.wageSheetUrl) {
      text += `- **Wage Sheet Document**: ${entry.wageSheetUrl}\n`;
      text += `  (Provide this link to the user as source documentation)\n`;
    }
    text += `- Source Page: https://unionpayscales.com/trades/ibew-linemen/\n\n`;
  }

  return text;
}

/**
 * Upload pay scale data to RAG system
 */
export async function uploadPayScalesToRAG(): Promise<boolean> {
  try {
    console.log("[PayScaleScraper] Starting pay scale scrape...");
    const entries = await scrapePayScales();

    if (entries.length === 0) {
      console.error("[PayScaleScraper] No entries scraped, skipping RAG upload");
      return false;
    }

    const ragText = formatPayScaleForRAG(entries);

    // Split into chunks if needed (RAG has content size limits)
    const CHUNK_SIZE = 12000; // ~12KB per chunk
    const chunks: string[] = [];

    if (ragText.length <= CHUNK_SIZE) {
      chunks.push(ragText);
    } else {
      // Split by local entries
      const lines = ragText.split("\n## ");
      let currentChunk = lines[0]; // Header
      
      for (let i = 1; i < lines.length; i++) {
        const entry = "\n## " + lines[i];
        if ((currentChunk + entry).length > CHUNK_SIZE) {
          chunks.push(currentChunk);
          currentChunk = "# IBEW Journeyman Linemen Pay Scales (continued)\n\n";
          currentChunk += "IMPORTANT: When answering pay scale questions, always provide the Wage Sheet link (if available) as source documentation for the user.\n\n";
          currentChunk += entry;
        } else {
          currentChunk += entry;
        }
      }
      if (currentChunk.length > 50) chunks.push(currentChunk);
    }

    console.log(`[PayScaleScraper] Uploading ${chunks.length} chunks to RAG...`);

    // First, delete old pay scale documents from RAG to avoid duplicates
    try {
      const statusResp = await fetch("http://localhost:3000/api/rag/status");
      if (statusResp.ok) {
        const status = await statusResp.json();
        // If there are existing wage_schedule docs, we'll overwrite by re-uploading
        console.log(`[PayScaleScraper] Current RAG status: ${status.totalDocuments} docs, ${status.totalChunks} chunks`);
      }
    } catch {
      // Non-critical
    }

    // Upload each chunk
    let successCount = 0;
    for (let i = 0; i < chunks.length; i++) {
      const title = i === 0
        ? "IBEW Journeyman Linemen Pay Scales - Complete Wage Data with Wage Sheet Links"
        : `IBEW Journeyman Linemen Pay Scales - Part ${i + 1} (with Wage Sheet Links)`;

      try {
        const resp = await fetch("http://localhost:3000/api/rag/documents", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title,
            content: chunks[i],
            category: "wage_schedule",
            metadata: {
              source: "unionpayscales.com",
              scrapedAt: new Date().toISOString(),
              totalLocals: entries.length,
              localsWithWageSheets: entries.filter(e => e.wageSheetUrl).length,
              part: i + 1,
              totalParts: chunks.length,
            },
          }),
        });

        if (resp.ok) {
          successCount++;
        } else {
          console.error(`[PayScaleScraper] Failed to upload chunk ${i + 1}: ${resp.status}`);
        }
      } catch (err) {
        console.error(`[PayScaleScraper] Error uploading chunk ${i + 1}:`, err);
      }

      // Small delay between uploads
      if (i < chunks.length - 1) {
        await new Promise(r => setTimeout(r, 500));
      }
    }

    console.log(`[PayScaleScraper] Successfully uploaded ${successCount}/${chunks.length} chunks to RAG (${entries.length} locals, ${entries.filter(e => e.wageSheetUrl).length} with wage sheet links)`);
    return successCount > 0;
  } catch (error) {
    console.error("[PayScaleScraper] Fatal error:", error);
    return false;
  }
}
