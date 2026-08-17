/**
 * Wage Sheet OCR Extraction Pipeline
 * 
 * Downloads wage sheet images/PDFs from unionpayscales.com,
 * extracts ALL text via OCR (Tesseract) or pdf-parse,
 * then uses LLM to structure the data by classification.
 * 
 * Stores extracted data in RAG system per-local with:
 * - All classifications (JL, Groundman, Operator, Apprentice, etc.)
 * - Per-classification rates (hourly, package, benefits)
 * - Contract effective/expiration dates
 * - CBA vs MOU vs addendum identification
 */

import { exec } from "child_process";
import { promisify } from "util";
import * as fs from "fs";
import * as path from "path";

const execAsync = promisify(exec);

const WAGE_SHEETS_FILE = path.join(__dirname, "../wage-sheets-urls.json");
const DOWNLOAD_DIR = path.join(__dirname, "../wage-sheet-downloads");
const EXTRACTED_DIR = path.join(__dirname, "../wage-sheet-extracted");

interface WageSheetEntry {
  localNumber: string;
  city: string;
  state: string;
  url: string;
}

interface ExtractedWageData {
  localNumber: string;
  city: string;
  state: string;
  rawText: string;
  sourceUrl: string;
  extractedAt: string;
  classifications: ClassificationRate[];
  contractInfo: ContractInfo;
}

interface ClassificationRate {
  classification: string; // "Journeyman Lineman", "Groundman", "Operator", etc.
  hourlyRate?: string;
  totalPackage?: string;
  pension?: string;
  annuity?: string;
  healthWelfare?: string;
  nebf?: string;
  perDiem?: string;
  vacationPay?: string;
  dues?: string;
  otherBenefits?: Record<string, string>;
}

interface ContractInfo {
  effectiveDate?: string;
  expirationDate?: string;
  agreementType?: string; // "CBA", "MOU", "Addendum", "PLA"
  parties?: string; // e.g., "NECA/IBEW Local 47"
}

/**
 * Download a wage sheet file (image or PDF)
 */
async function downloadWageSheet(url: string, localNumber: string): Promise<string | null> {
  try {
    if (!fs.existsSync(DOWNLOAD_DIR)) {
      fs.mkdirSync(DOWNLOAD_DIR, { recursive: true });
    }

    const ext = url.split(".").pop()?.split("?")[0]?.toLowerCase() || "jpg";
    const filename = `local_${localNumber}.${ext}`;
    const filepath = path.join(DOWNLOAD_DIR, filename);

    // Skip if already downloaded recently (within 24 hours)
    if (fs.existsSync(filepath)) {
      const stats = fs.statSync(filepath);
      const hoursSinceModified = (Date.now() - stats.mtimeMs) / (1000 * 60 * 60);
      if (hoursSinceModified < 24) {
        console.log(`[WageOCR] Skipping download for Local ${localNumber} (cached)`);
        return filepath;
      }
    }

    const response = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; IBEWTrampGuide/1.0)" },
    });

    if (!response.ok) {
      console.error(`[WageOCR] Failed to download Local ${localNumber}: ${response.status}`);
      return null;
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    fs.writeFileSync(filepath, buffer);
    console.log(`[WageOCR] Downloaded Local ${localNumber} (${(buffer.length / 1024).toFixed(1)}KB)`);
    return filepath;
  } catch (error: any) {
    console.error(`[WageOCR] Download error for Local ${localNumber}:`, error.message);
    return null;
  }
}

/**
 * Extract text from an image using Tesseract OCR
 */
async function ocrImage(filepath: string): Promise<string> {
  try {
    // Use tesseract CLI directly (more reliable than tesseract.js for server)
    const { stdout } = await execAsync(
      `tesseract "${filepath}" stdout --oem 3 --psm 6 -l eng`,
      { maxBuffer: 10 * 1024 * 1024 }
    );
    return stdout.trim();
  } catch (error: any) {
    console.error(`[WageOCR] OCR error:`, error.message);
    // Fallback: try with different PSM mode
    try {
      const { stdout } = await execAsync(
        `tesseract "${filepath}" stdout --oem 3 --psm 4 -l eng`,
        { maxBuffer: 10 * 1024 * 1024 }
      );
      return stdout.trim();
    } catch {
      return "";
    }
  }
}

/**
 * Extract text from a PDF file
 */
async function extractPdfText(filepath: string): Promise<string> {
  try {
    const pdfParse = require("pdf-parse");
    const dataBuffer = fs.readFileSync(filepath);
    const data = await pdfParse(dataBuffer);
    return data.text || "";
  } catch (error: any) {
    console.error(`[WageOCR] PDF parse error:`, error.message);
    // Fallback: convert PDF pages to images and OCR them
    try {
      const imgPath = filepath.replace(".pdf", "_page1.png");
      await execAsync(`pdftoppm -png -f 1 -l 1 "${filepath}" "${filepath.replace('.pdf', '')}"`, { maxBuffer: 10 * 1024 * 1024 });
      // pdftoppm outputs as filename-1.png
      const generatedImg = filepath.replace(".pdf", "-1.png");
      if (fs.existsSync(generatedImg)) {
        const text = await ocrImage(generatedImg);
        fs.unlinkSync(generatedImg); // cleanup
        return text;
      }
    } catch {
      // ignore fallback errors
    }
    return "";
  }
}

/**
 * Use LLM to structure the raw OCR text into classification-specific data
 */
async function structureWageData(rawText: string, localNumber: string, city: string, state: string): Promise<{ classifications: ClassificationRate[]; contractInfo: ContractInfo }> {
  // Use the built-in LLM to parse the wage sheet text
  const prompt = `You are parsing an IBEW wage sheet for Local ${localNumber} (${city}, ${state}).

Extract ALL classifications and their pay rates from this text. Common classifications include:
- Journeyman Lineman (JL)
- Apprentice Lineman (various years/percentages)
- Groundman
- Equipment Operator
- Cable Splicer
- Foreman
- General Foreman
- Sub-Foreman
- Line Clearance Tree Trimmer
- Technician
- Fabricator

For EACH classification found, extract:
- hourlyRate (base wage on the check)
- totalPackage (if listed)
- pension
- annuity/401k
- healthWelfare (H&W)
- nebf
- perDiem
- vacationPay
- dues (percentage or dollar amount)
- Any other benefits listed

Also extract contract info:
- effectiveDate (when this rate sheet takes effect)
- expirationDate (when it expires)
- agreementType (CBA, MOU, Addendum, PLA, etc.)
- parties (who signed it, e.g., "NECA/IBEW Local 47")

Return ONLY valid JSON in this exact format:
{
  "classifications": [
    {
      "classification": "Journeyman Lineman",
      "hourlyRate": "$XX.XX",
      "totalPackage": "$XX.XX",
      "pension": "$X.XX",
      "annuity": "$X.XX",
      "healthWelfare": "$X.XX",
      "nebf": "$X.XX",
      "perDiem": "$XX.XX/day",
      "vacationPay": "$X.XX",
      "dues": "X%"
    }
  ],
  "contractInfo": {
    "effectiveDate": "MM/DD/YYYY",
    "expirationDate": "MM/DD/YYYY",
    "agreementType": "CBA",
    "parties": "NECA/IBEW Local XX"
  }
}

If a value is not found in the text, omit that field (don't include null or empty string).
If you cannot determine a classification's rates, still include it with whatever data you can find.

RAW WAGE SHEET TEXT:
${rawText}`;

  try {
    // Call the local LLM endpoint
    const response = await fetch("http://localhost:3000/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: prompt,
        model: "minimax-m3:cloud",
        skipRag: true,
        skipWebSearch: true,
      }),
    });

    if (!response.ok) {
      console.error(`[WageOCR] LLM structuring failed: ${response.status}`);
      return { classifications: [], contractInfo: {} };
    }

    const data = await response.json();
    const content = data.response || data.content || "";

    // Extract JSON from the response
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      return {
        classifications: parsed.classifications || [],
        contractInfo: parsed.contractInfo || {},
      };
    }
  } catch (error: any) {
    console.error(`[WageOCR] LLM parse error:`, error.message);
  }

  return { classifications: [], contractInfo: {} };
}

/**
 * Format extracted wage data into RAG-friendly text for a single local
 */
function formatForRAG(data: ExtractedWageData): string {
  let text = `## Local ${data.localNumber} — ${data.city}, ${data.state} — FULL WAGE SHEET (All Classifications)\n\n`;

  if (data.contractInfo.agreementType) {
    text += `Agreement Type: ${data.contractInfo.agreementType}\n`;
  }
  if (data.contractInfo.parties) {
    text += `Parties: ${data.contractInfo.parties}\n`;
  }
  if (data.contractInfo.effectiveDate) {
    text += `Effective Date: ${data.contractInfo.effectiveDate}\n`;
  }
  if (data.contractInfo.expirationDate) {
    text += `Expiration Date: ${data.contractInfo.expirationDate}\n`;
  }
  text += `Source: ${data.sourceUrl}\n`;
  text += `Extracted: ${data.extractedAt}\n\n`;

  if (data.classifications.length === 0) {
    text += `(Raw OCR text — classifications not parsed)\n${data.rawText.slice(0, 3000)}\n\n`;
  } else {
    for (const cls of data.classifications) {
      text += `### ${cls.classification}\n`;
      if (cls.hourlyRate) text += `- Hourly Rate: ${cls.hourlyRate}\n`;
      if (cls.totalPackage) text += `- Total Package: ${cls.totalPackage}\n`;
      if (cls.pension) text += `- Pension: ${cls.pension}\n`;
      if (cls.annuity) text += `- Annuity/401K: ${cls.annuity}\n`;
      if (cls.healthWelfare) text += `- Health & Welfare: ${cls.healthWelfare}\n`;
      if (cls.nebf) text += `- NEBF: ${cls.nebf}\n`;
      if (cls.perDiem) text += `- Per Diem: ${cls.perDiem}\n`;
      if (cls.vacationPay) text += `- Vacation Pay: ${cls.vacationPay}\n`;
      if (cls.dues) text += `- Dues: ${cls.dues}\n`;
      if (cls.otherBenefits) {
        for (const [key, val] of Object.entries(cls.otherBenefits)) {
          text += `- ${key}: ${val}\n`;
        }
      }
      text += "\n";
    }
  }

  return text;
}

/**
 * Main pipeline: download, OCR, structure, and upload ALL wage sheets to RAG
 */
export async function processAllWageSheets(): Promise<{ processed: number; failed: number; total: number }> {
  console.log("[WageOCR] Starting full wage sheet OCR pipeline...");

  // Load wage sheet URLs
  let wageSheets: WageSheetEntry[] = [];
  try {
    const raw = fs.readFileSync(WAGE_SHEETS_FILE, "utf-8");
    wageSheets = JSON.parse(raw);
  } catch {
    console.error("[WageOCR] Could not read wage-sheets-urls.json");
    return { processed: 0, failed: 0, total: 0 };
  }

  if (!fs.existsSync(EXTRACTED_DIR)) {
    fs.mkdirSync(EXTRACTED_DIR, { recursive: true });
  }

  let processed = 0;
  let failed = 0;
  const allExtracted: ExtractedWageData[] = [];

  for (const sheet of wageSheets) {
    console.log(`[WageOCR] Processing Local ${sheet.localNumber} (${sheet.city}, ${sheet.state})...`);

    // 1. Download
    const filepath = await downloadWageSheet(sheet.url, sheet.localNumber);
    if (!filepath) {
      failed++;
      continue;
    }

    // 2. Extract text (OCR for images, pdf-parse for PDFs)
    let rawText = "";
    const ext = filepath.split(".").pop()?.toLowerCase();
    if (ext === "pdf") {
      rawText = await extractPdfText(filepath);
    } else {
      rawText = await ocrImage(filepath);
    }

    if (!rawText || rawText.length < 20) {
      console.warn(`[WageOCR] No text extracted for Local ${sheet.localNumber}`);
      failed++;
      continue;
    }

    console.log(`[WageOCR] Extracted ${rawText.length} chars from Local ${sheet.localNumber}`);

    // 3. Structure with LLM
    const { classifications, contractInfo } = await structureWageData(
      rawText, sheet.localNumber, sheet.city, sheet.state
    );

    const extracted: ExtractedWageData = {
      localNumber: sheet.localNumber,
      city: sheet.city,
      state: sheet.state,
      rawText: rawText.slice(0, 5000), // Keep raw text as backup
      sourceUrl: sheet.url,
      extractedAt: new Date().toISOString(),
      classifications,
      contractInfo,
    };

    allExtracted.push(extracted);

    // Save individual extraction
    const outFile = path.join(EXTRACTED_DIR, `local_${sheet.localNumber}.json`);
    fs.writeFileSync(outFile, JSON.stringify(extracted, null, 2));

    processed++;
    console.log(`[WageOCR] Local ${sheet.localNumber}: ${classifications.length} classifications found`);

    // Rate limit: wait 2s between LLM calls
    await new Promise(r => setTimeout(r, 2000));
  }

  // 4. Upload all to RAG
  console.log(`[WageOCR] Uploading ${allExtracted.length} wage sheets to RAG...`);
  await uploadWageSheetsToRAG(allExtracted);

  console.log(`[WageOCR] Pipeline complete: ${processed} processed, ${failed} failed, ${wageSheets.length} total`);
  return { processed, failed, total: wageSheets.length };
}

/**
 * Upload structured wage sheet data to RAG system
 */
async function uploadWageSheetsToRAG(allData: ExtractedWageData[]): Promise<void> {
  // Build one big document with all wage sheets (classification-specific)
  let fullText = "# IBEW Wage Sheets — ALL Classifications (OCR Extracted)\n\n";
  fullText += "This document contains DETAILED wage data for ALL classifications at each local,\n";
  fullText += "extracted directly from official wage sheet documents (PDFs/images).\n";
  fullText += "Classifications include: Journeyman Lineman, Groundman, Operator, Apprentice, Cable Splicer, Foreman, GF, etc.\n\n";
  fullText += "When a user asks about ANY classification's rate at a local, reference this data.\n";
  fullText += "Always provide the wage sheet source URL so the user can verify.\n\n";
  fullText += "---\n\n";

  for (const data of allData) {
    fullText += formatForRAG(data);
    fullText += "---\n\n";
  }

  // Split into chunks for RAG upload
  const CHUNK_SIZE = 10000;
  const chunks: string[] = [];
  const sections = fullText.split("\n---\n\n");
  let currentChunk = sections[0] || "";

  for (let i = 1; i < sections.length; i++) {
    const section = "\n---\n\n" + sections[i];
    if ((currentChunk + section).length > CHUNK_SIZE) {
      chunks.push(currentChunk);
      currentChunk = "# IBEW Wage Sheets — ALL Classifications (continued)\n\n";
      currentChunk += "IMPORTANT: This contains per-classification wage data. When asked about groundman/operator/apprentice rates, use this data.\n\n";
      currentChunk += section;
    } else {
      currentChunk += section;
    }
  }
  if (currentChunk.length > 50) chunks.push(currentChunk);

  // Upload each chunk to RAG
  let successCount = 0;
  for (let i = 0; i < chunks.length; i++) {
    const title = i === 0
      ? "IBEW Wage Sheets — All Classifications (OCR Extracted from Official Documents)"
      : `IBEW Wage Sheets — All Classifications Part ${i + 1}`;

    try {
      const resp = await fetch("http://localhost:3000/api/rag/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          content: chunks[i],
          category: "wage_schedule_detailed",
          metadata: {
            source: "unionpayscales.com (OCR extracted)",
            extractedAt: new Date().toISOString(),
            totalLocals: allData.length,
            totalClassifications: allData.reduce((sum, d) => sum + d.classifications.length, 0),
            part: i + 1,
            totalParts: chunks.length,
          },
        }),
      });

      if (resp.ok) {
        successCount++;
      } else {
        console.error(`[WageOCR] RAG upload failed for chunk ${i + 1}: ${resp.status}`);
      }
    } catch (err: any) {
      console.error(`[WageOCR] RAG upload error:`, err.message);
    }

    await new Promise(r => setTimeout(r, 500));
  }

  console.log(`[WageOCR] Uploaded ${successCount}/${chunks.length} chunks to RAG`);
}

/**
 * Quick function to re-scrape wage sheet URLs from unionpayscales.com
 * (called by the scheduler to keep URLs current)
 */
export async function refreshWageSheetUrls(): Promise<number> {
  try {
    const response = await fetch("https://unionpayscales.com/trades/ibew-linemen/", {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; IBEWTrampGuide/1.0)" },
    });

    if (!response.ok) return 0;

    const html = await response.text();
    const entries: WageSheetEntry[] = [];

    // Parse table rows
    const rowMatches = html.match(/<tr[\s\S]*?<\/tr>/gi);
    if (!rowMatches) return 0;

    for (const row of rowMatches) {
      const cellMatches = row.match(/<td[\s\S]*?<\/td>/gi);
      if (!cellMatches || cellMatches.length < 3) continue;

      const cells = cellMatches.map(cell => cell.replace(/<[^>]*>/g, "").replace(/&[^;]+;/g, "").replace(/\s+/g, " ").trim());
      const localNumber = cells[0];
      const city = cells[1];
      const state = cells[2];

      // Find wage sheet link
      const wageSheetMatch = row.match(/<a[^>]*href="([^"]+)"[^>]*>[\s\S]*?Wage Sheet[\s\S]*?<\/a>/i);
      if (wageSheetMatch && wageSheetMatch[1] && localNumber && !localNumber.includes("Average")) {
        entries.push({ localNumber, city, state, url: wageSheetMatch[1] });
      }
    }

    if (entries.length > 0) {
      fs.writeFileSync(WAGE_SHEETS_FILE, JSON.stringify(entries, null, 2));
      console.log(`[WageOCR] Refreshed ${entries.length} wage sheet URLs`);
    }

    return entries.length;
  } catch (error: any) {
    console.error(`[WageOCR] URL refresh error:`, error.message);
    return 0;
  }
}
