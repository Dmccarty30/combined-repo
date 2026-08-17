import { config } from "dotenv";
import { exec } from "child_process";
import { promisify } from "util";
import * as fs from "fs";
import * as path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
config({ path: path.join(__dirname, ".env") });

const execAsync = promisify(exec);
const WAGE_SHEETS_FILE = path.join(__dirname, "wage-sheets-urls.json");
const DOWNLOAD_DIR = path.join(__dirname, "wage-sheet-downloads");
const EXTRACTED_DIR = path.join(__dirname, "wage-sheet-extracted");

if (!fs.existsSync(DOWNLOAD_DIR)) fs.mkdirSync(DOWNLOAD_DIR, { recursive: true });
if (!fs.existsSync(EXTRACTED_DIR)) fs.mkdirSync(EXTRACTED_DIR, { recursive: true });

const OLLAMA_API_KEY = process.env.OLLAMA_API_KEY || "";
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || "minimax-m3:cloud";

async function downloadWageSheet(url, localNumber) {
  const ext = url.split(".").pop()?.split("?")[0]?.toLowerCase() || "jpg";
  const filename = `local_${localNumber}.${ext}`;
  const filepath = path.join(DOWNLOAD_DIR, filename);
  if (fs.existsSync(filepath)) {
    const stats = fs.statSync(filepath);
    if ((Date.now() - stats.mtimeMs) / 3600000 < 24) {
      console.log(`  [cached] Local ${localNumber}`);
      return filepath;
    }
  }
  const response = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; IBEWTrampGuide/1.0)" } });
  if (!response.ok) { console.error(`  [FAIL] Download: ${response.status}`); return null; }
  const buffer = Buffer.from(await response.arrayBuffer());
  fs.writeFileSync(filepath, buffer);
  console.log(`  [OK] Downloaded (${(buffer.length / 1024).toFixed(1)}KB)`);
  return filepath;
}

async function ocrImage(filepath) {
  try {
    const { stdout } = await execAsync(`tesseract "${filepath}" stdout --oem 3 --psm 6 -l eng`, { maxBuffer: 10*1024*1024 });
    return stdout.trim();
  } catch {
    try {
      const { stdout } = await execAsync(`tesseract "${filepath}" stdout --oem 3 --psm 4 -l eng`, { maxBuffer: 10*1024*1024 });
      return stdout.trim();
    } catch { return ""; }
  }
}

async function extractPdfText(filepath) {
  try {
    const { stdout } = await execAsync(`pdftotext "${filepath}" -`, { maxBuffer: 10*1024*1024 });
    if (stdout.trim().length > 20) return stdout.trim();
  } catch {}
  try {
    const baseName = filepath.replace(".pdf", "");
    await execAsync(`pdftoppm -png -f 1 -l 2 -r 300 "${filepath}" "${baseName}"`, { maxBuffer: 10*1024*1024 });
    let text = "";
    for (let i = 1; i <= 2; i++) {
      const imgPath = `${baseName}-${i}.png`;
      if (fs.existsSync(imgPath)) { text += await ocrImage(imgPath) + "\n"; fs.unlinkSync(imgPath); }
    }
    return text.trim();
  } catch { return ""; }
}

async function structureWithLLM(rawText, localNumber, city, state) {
  const systemPrompt = "You are a data extraction assistant. Parse IBEW wage sheets and return ONLY valid JSON. No explanation, no markdown code fences, just raw JSON.";
  const userPrompt = `Parse this IBEW wage sheet for Local ${localNumber} (${city}, ${state}).

Extract ALL classifications and their pay rates. Common classifications:
- Journeyman Lineman (JL/JW)
- Apprentice Lineman (various years/percentages)
- Groundman
- Equipment Operator
- Cable Splicer
- Foreman
- General Foreman (GF)
- Sub-Foreman

For EACH classification found, extract:
- hourlyRate, totalPackage, pension, annuity, healthWelfare, nebf, perDiem, vacationPay, dues

Also extract contract info:
- effectiveDate, expirationDate, agreementType (CBA/MOU/Addendum/PLA), parties

Return ONLY valid JSON:
{"classifications":[{"classification":"Journeyman Lineman","hourlyRate":"$XX.XX"}],"contractInfo":{"effectiveDate":"...","expirationDate":"..."}}

Omit fields with no data.

RAW TEXT:
${rawText.slice(0, 6000)}`;

  try {
    const apiUrl = OLLAMA_MODEL.endsWith(":cloud") ? "https://ollama.com/api/chat" : "http://localhost:11434/api/chat";
    const headers = { "Content-Type": "application/json" };
    if (OLLAMA_MODEL.endsWith(":cloud") && OLLAMA_API_KEY) {
      headers["Authorization"] = `Bearer ${OLLAMA_API_KEY}`;
    }
    const response = await fetch(apiUrl, {
      method: "POST", headers,
      body: JSON.stringify({
        model: OLLAMA_MODEL,
        messages: [{ role: "system", content: systemPrompt }, { role: "user", content: userPrompt }],
        stream: false,
        options: { temperature: 0.3, num_predict: 4096 },
      }),
    });
    if (!response.ok) { console.error(`  [LLM] Failed: ${response.status}`); return null; }
    const data = await response.json();
    const content = data.message?.content || "";
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (jsonMatch) return JSON.parse(jsonMatch[0]);
    console.error("  [LLM] No JSON in response");
  } catch (e) { console.error(`  [LLM] Error:`, e.message); }
  return null;
}

function formatForRAG(data) {
  let text = `## Local ${data.localNumber} — ${data.city}, ${data.state} — FULL WAGE SHEET\n\n`;
  if (data.contractInfo?.agreementType) text += `Agreement Type: ${data.contractInfo.agreementType}\n`;
  if (data.contractInfo?.parties) text += `Parties: ${data.contractInfo.parties}\n`;
  if (data.contractInfo?.effectiveDate) text += `Effective Date: ${data.contractInfo.effectiveDate}\n`;
  if (data.contractInfo?.expirationDate) text += `Expiration Date: ${data.contractInfo.expirationDate}\n`;
  text += `Source: ${data.sourceUrl}\nExtracted: ${data.extractedAt}\n\n`;
  if (!data.classifications || data.classifications.length === 0) {
    text += `(Raw OCR)\n${data.rawText?.slice(0, 2000) || ""}\n\n`;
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
      text += "\n";
    }
  }
  return text;
}

async function uploadToRAG(allData) {
  let fullText = "# IBEW Wage Sheets — ALL Classifications (OCR Extracted)\n\n";
  fullText += "Detailed wage data for ALL classifications at each local, extracted from official wage sheet documents.\n";
  fullText += "Classifications: Journeyman Lineman, Groundman, Operator, Apprentice, Cable Splicer, Foreman, GF, etc.\n\n---\n\n";
  for (const data of allData) { fullText += formatForRAG(data) + "---\n\n"; }

  const CHUNK_SIZE = 10000;
  const chunks = [];
  const sections = fullText.split("\n---\n\n");
  let currentChunk = sections[0] || "";
  for (let i = 1; i < sections.length; i++) {
    const section = "\n---\n\n" + sections[i];
    if ((currentChunk + section).length > CHUNK_SIZE) {
      chunks.push(currentChunk);
      currentChunk = "# IBEW Wage Sheets — All Classifications (continued)\n\n" + section;
    } else { currentChunk += section; }
  }
  if (currentChunk.length > 50) chunks.push(currentChunk);

  console.log(`\n[RAG] Uploading ${chunks.length} chunks...`);
  let success = 0;
  for (let i = 0; i < chunks.length; i++) {
    const title = i === 0 ? "IBEW Wage Sheets — All Classifications (OCR)" : `IBEW Wage Sheets Part ${i + 1}`;
    try {
      const resp = await fetch("http://localhost:3000/api/rag/documents", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, content: chunks[i], category: "wage_schedule_detailed",
          metadata: { source: "unionpayscales.com (OCR)", extractedAt: new Date().toISOString(), part: i+1, totalParts: chunks.length } }),
      });
      if (resp.ok) { success++; console.log(`  [OK] Chunk ${i+1}/${chunks.length}`); }
      else { console.error(`  [FAIL] Chunk ${i+1}: ${resp.status}`); }
    } catch (err) { console.error(`  [ERROR] Chunk ${i+1}:`, err.message); }
    await new Promise(r => setTimeout(r, 500));
  }
  console.log(`[RAG] Done: ${success}/${chunks.length} uploaded`);
}

async function main() {
  console.log("=== IBEW Wage Sheet OCR Pipeline ===\n");
  const wageSheets = JSON.parse(fs.readFileSync(WAGE_SHEETS_FILE, "utf-8"));
  console.log(`Found ${wageSheets.length} wage sheets to process\n`);

  const allExtracted = [];
  let processed = 0, failed = 0;

  for (const sheet of wageSheets) {
    console.log(`\n[${processed+failed+1}/${wageSheets.length}] Local ${sheet.localNumber} (${sheet.city}, ${sheet.state})`);
    const filepath = await downloadWageSheet(sheet.url, sheet.localNumber);
    if (!filepath) { failed++; continue; }

    const ext = filepath.split(".").pop()?.toLowerCase();
    let rawText = ext === "pdf" ? await extractPdfText(filepath) : await ocrImage(filepath);
    if (!rawText || rawText.length < 20) { console.log(`  [WARN] No text (${rawText?.length || 0} chars)`); failed++; continue; }
    console.log(`  [OCR] ${rawText.length} chars`);

    console.log(`  [LLM] Structuring...`);
    const structured = await structureWithLLM(rawText, sheet.localNumber, sheet.city, sheet.state);

    const data = {
      localNumber: sheet.localNumber, city: sheet.city, state: sheet.state,
      rawText: rawText.slice(0, 5000), sourceUrl: sheet.url, extractedAt: new Date().toISOString(),
      classifications: structured?.classifications || [], contractInfo: structured?.contractInfo || {},
    };
    allExtracted.push(data);
    fs.writeFileSync(path.join(EXTRACTED_DIR, `local_${sheet.localNumber}.json`), JSON.stringify(data, null, 2));
    processed++;
    console.log(`  [DONE] ${data.classifications.length} classifications`);
    await new Promise(r => setTimeout(r, 2000));
  }

  console.log(`\n=== RESULTS: ${processed} OK, ${failed} failed, ${wageSheets.length} total ===`);
  if (allExtracted.length > 0) {
    fs.writeFileSync(path.join(EXTRACTED_DIR, "_all.json"), JSON.stringify(allExtracted, null, 2));
    await uploadToRAG(allExtracted);
  }
}

main().catch(console.error);
