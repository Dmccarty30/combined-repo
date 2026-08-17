/**
 * Extract text from downloaded CBA PDFs and upload to RAG system.
 * 
 * Steps:
 * 1. Read the scrape results JSON to know which PDFs belong to which local
 * 2. Use pdftotext to extract text from each PDF
 * 3. Filter out non-CBA content (scholarship forms, newsletters, etc.)
 * 4. Categorize documents (CBA, wage_schedule, storm_agreement, bylaws)
 * 5. Upload to RAG via direct DB insert (fast, embeddings backfilled later)
 */

import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import mysql2 from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config({ path: '/home/ubuntu/tramp-workbook-pwa/.env' });

const RESULTS_FILE = '/tmp/cba_scrape_results.json';
const PDF_DIR = '/tmp/cba_pdfs';
const PROGRESS_FILE = '/tmp/cba_extract_progress.txt';

// CBA-related keywords for filtering
const CBA_INDICATORS = [
  'agreement between', 'collective bargaining', 'working agreement',
  'national electrical', 'neca', 'ibew local',
  'journeyman', 'lineman', 'wireman', 'apprentice', 'foreman',
  'wage rate', 'wage schedule', 'classification', 'pay scale',
  'health and welfare', 'pension', 'annuity', 'nebf',
  'per diem', 'subsistence', 'travel pay',
  'storm work', 'emergency', 'mutual aid', 'disaster',
  'working rules', 'working conditions', 'overtime',
  'article', 'section', 'shall be', 'employer shall',
  'effective date', 'expiration date', 'ratified',
  'bylaws', 'constitution', 'local union'
];

// Non-CBA indicators (filter these out)
const NON_CBA_INDICATORS = [
  'scholarship application', 'scholarship program', 'newsletter',
  'on the wire', 'golf tournament', 'picnic', 'christmas party',
  'meeting minutes', 'agenda', 'election results'
];

function extractPDFText(filepath) {
  try {
    const text = execSync(`pdftotext -layout "${filepath}" -`, {
      maxBuffer: 10 * 1024 * 1024,
      timeout: 30000
    }).toString();
    return text;
  } catch (e) {
    // Try without layout
    try {
      return execSync(`pdftotext "${filepath}" -`, {
        maxBuffer: 10 * 1024 * 1024,
        timeout: 30000
      }).toString();
    } catch {
      return null;
    }
  }
}

function isCBARelated(text, filename) {
  const lower = (text + ' ' + filename).toLowerCase();
  
  // Check for non-CBA indicators first
  const nonCBAScore = NON_CBA_INDICATORS.filter(kw => lower.includes(kw)).length;
  if (nonCBAScore >= 2) return false;
  
  // Check for CBA indicators
  const cbaScore = CBA_INDICATORS.filter(kw => lower.includes(kw)).length;
  return cbaScore >= 3; // Need at least 3 CBA-related terms
}

function categorizeDocument(text, filename) {
  const lower = (text + ' ' + filename).toLowerCase();
  
  if (lower.includes('storm') || lower.includes('emergency') || lower.includes('mutual aid') || lower.includes('disaster')) {
    return 'storm_agreement';
  }
  if (lower.includes('wage schedule') || lower.includes('wage rate') || lower.includes('pay scale') || lower.includes('rate sheet')) {
    return 'wage_schedule';
  }
  if (lower.includes('bylaws') || lower.includes('by-laws') || lower.includes('constitution')) {
    return 'bylaws';
  }
  if (lower.includes('working rules') || lower.includes('working conditions')) {
    return 'working_rules';
  }
  return 'cba'; // Default to CBA
}

function generateTitle(text, filename, localNumber, category) {
  // Try to extract a title from the first few lines
  const lines = text.split('\n').filter(l => l.trim().length > 5).slice(0, 10);
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.length > 15 && trimmed.length < 200 && 
        (trimmed.includes('AGREEMENT') || trimmed.includes('Agreement') ||
         trimmed.includes('IBEW') || trimmed.includes('NECA') ||
         trimmed.includes('LOCAL') || trimmed.includes('Local'))) {
      return trimmed.replace(/\s+/g, ' ').substring(0, 200);
    }
  }
  
  // Fallback: generate from filename
  const cleanName = filename
    .replace(/^local_\d+_/, '')
    .replace(/\.pdf$/, '')
    .replace(/[_-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  
  const categoryLabel = {
    cba: 'CBA/Agreement',
    storm_agreement: 'Storm Agreement',
    wage_schedule: 'Wage Schedule',
    bylaws: 'Bylaws',
    working_rules: 'Working Rules'
  }[category] || 'Agreement';
  
  return `Local ${localNumber} ${categoryLabel}: ${cleanName}`.substring(0, 200);
}

function chunkText(text, maxChunkSize = 1500) {
  const chunks = [];
  const paragraphs = text.split(/\n\s*\n/);
  let current = '';
  
  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) continue;
    
    if (current.length + trimmed.length > maxChunkSize && current.length > 100) {
      chunks.push(current.trim());
      current = trimmed;
    } else {
      current += (current ? '\n\n' : '') + trimmed;
    }
  }
  if (current.trim().length > 50) {
    chunks.push(current.trim());
  }
  
  return chunks;
}

async function main() {
  console.log('Loading scrape results...');
  const results = JSON.parse(fs.readFileSync(RESULTS_FILE, 'utf8'));
  
  // Build a map of filepath -> localNumber
  const fileToLocal = {};
  for (const result of results) {
    if (result.downloaded) {
      for (const dl of result.downloaded) {
        if (dl.filepath) {
          fileToLocal[dl.filepath] = result.localNumber;
        }
      }
    }
  }
  
  // Also scan the PDF directory for any files we can match by name
  const allPDFs = fs.readdirSync(PDF_DIR).filter(f => f.endsWith('.pdf'));
  for (const f of allPDFs) {
    const match = f.match(/^local_(\d+)_/);
    if (match && !fileToLocal[path.join(PDF_DIR, f)]) {
      fileToLocal[path.join(PDF_DIR, f)] = parseInt(match[1]);
    }
  }
  
  console.log(`Found ${Object.keys(fileToLocal).length} PDFs to process`);
  
  // Connect to database
  const conn = await mysql2.createConnection(process.env.DATABASE_URL);
  
  let processed = 0;
  let uploaded = 0;
  let skipped = 0;
  let errors = 0;
  
  const totalFiles = Object.keys(fileToLocal).length;
  
  for (const [filepath, localNumber] of Object.entries(fileToLocal)) {
    processed++;
    const filename = path.basename(filepath);
    
    // Extract text
    const text = extractPDFText(filepath);
    if (!text || text.trim().length < 200) {
      skipped++;
      continue;
    }
    
    // Filter non-CBA content
    if (!isCBARelated(text, filename)) {
      skipped++;
      continue;
    }
    
    // Categorize
    const category = categorizeDocument(text, filename);
    const title = generateTitle(text, filename, localNumber, category);
    
    // Chunk the text
    const chunks = chunkText(text);
    if (chunks.length === 0) {
      skipped++;
      continue;
    }
    
    // Insert document
    try {
      const [docResult] = await conn.execute(
        `INSERT INTO rag_documents (title, category, local_number, source_url, total_chunks, created_at)
         VALUES (?, ?, ?, ?, ?, NOW())`,
        [title, category, String(localNumber), filepath, chunks.length]
      );
      const docId = docResult.insertId;
      
      // Insert chunks with metadata containing local_number
      for (let i = 0; i < chunks.length; i++) {
        const metadata = JSON.stringify({ localNumber: String(localNumber), category, source: filepath });
        await conn.execute(
          `INSERT INTO rag_chunks (document_id, chunk_index, content, metadata)
           VALUES (?, ?, ?, ?)`,
          [docId, i, chunks[i], metadata]
        );
      }
      
      uploaded++;
      
      if (processed % 10 === 0) {
        const progress = `[${processed}/${totalFiles}] Uploaded: ${uploaded}, Skipped: ${skipped}, Errors: ${errors}`;
        console.log(progress);
        fs.writeFileSync(PROGRESS_FILE, progress);
      }
    } catch (e) {
      errors++;
      if (errors < 5) console.error(`Error uploading ${filename}:`, e.message);
    }
  }
  
  console.log('\n=== EXTRACTION & UPLOAD COMPLETE ===');
  console.log(`Total PDFs processed: ${processed}`);
  console.log(`Uploaded to RAG: ${uploaded}`);
  console.log(`Skipped (non-CBA or too short): ${skipped}`);
  console.log(`Errors: ${errors}`);
  
  // Get final RAG stats
  const [stats] = await conn.execute('SELECT COUNT(*) as docs FROM rag_documents');
  const [chunkStats] = await conn.execute('SELECT COUNT(*) as chunks FROM rag_chunks');
  console.log(`\nTotal RAG documents: ${stats[0].docs}`);
  console.log(`Total RAG chunks: ${chunkStats[0].chunks}`);
  
  fs.writeFileSync(PROGRESS_FILE, `COMPLETE: ${uploaded} CBA docs uploaded from ${processed} PDFs`);
  
  await conn.end();
}

main().catch(e => {
  console.error('Fatal error:', e);
  process.exit(1);
});
