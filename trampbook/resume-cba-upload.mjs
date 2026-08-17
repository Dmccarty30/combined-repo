import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import mysql from 'mysql2/promise';

// Load env
const envPath = path.resolve('/home/ubuntu/tramp-workbook-pwa/.env');
const envContent = fs.readFileSync(envPath, 'utf8');
const env = {};
envContent.split('\n').forEach(line => {
  const match = line.match(/^([^#=]+)=(.*)$/);
  if (match) env[match[1].trim()] = match[2].trim().replace(/^["']|["']$/g, '');
});

const DATABASE_URL = env.DATABASE_URL;
const CBA_DIR = '/home/ubuntu/tramp-workbook-pwa/cba-downloads';
const EXTRACTED_DIR = '/home/ubuntu/tramp-workbook-pwa/cba-extracted';

// Remaining CBAs that haven't been uploaded yet
const remainingCBAs = [
  {"local": "51", "title": "IBEW LU 51 Outside Agreement 2024-2027", "state": "IL", "dates": "2024-2027", "chapter": "American Line Builders"},
  {"local": "104", "title": "IBEW LU 104 Utility Agreement 2018-2021 (South MA/RI)", "url": "https://ibew104.org/wp-content/uploads/2020/06/2018-2021-SIGNED-SOUTH-UTILITY-MA-RI-AGREEMENT-EDIT.pdf", "state": "MA/RI", "dates": "2018-2021", "chapter": "Northeastern Line Constructors"},
  {"local": "1393", "title": "IBEW LU 1393 Outside Agreement 2024-2027", "url": "https://www.ibewlocal1393.com/Uploads/UploadedFiles/Outside%20Construction/1393-A%20Agreement%202024-2027%20Online%20Download_Current.pdf", "state": "IN", "dates": "2024-2027", "chapter": "American Line Builders"},
  {"local": "369", "title": "IBEW LU 369 Outside Agreement", "url": "https://www.ibewlocal369.com/Uploads/UploadedFiles/Outside_Agreement.pdf", "state": "KY", "chapter": "American Line Builders"},
  {"local": "51/145/309/649/702", "title": "Illinois Teledata Agreement 2022-2024", "url": "https://ibew702.org/wp-content/uploads/2023/01/Illinois-Teledata-Agreement-9-5-2022-9-1-2024-CONDITIONALL-APPROVED.pdf", "state": "IL", "dates": "2022-2024", "chapter": "American Line Builders"},
  {"local": "702", "title": "IBEW LU 702 Tree Trimming Agreement (Indiana)", "url": "https://www.ibew702.org/wp-content/uploads/2020/07/6-702-E.pdf", "state": "IN", "chapter": "American Line Builders"},
  {"local": "70", "title": "IBEW LU 70 Outside Commercial Agreement 2018-2020", "url": "https://wdcneca.org/wp-content/uploads/2020/01/2018-_2020_Outside_Commercial_Agreement__2_.pdf", "state": "MD/DC/VA", "dates": "2018-2020", "chapter": "Washington DC Chapter NECA"},
  {"local": "NW Line", "title": "IBEW/NECA Northwest Line Bargaining Agreement 2018-2021", "url": "https://nwlinejatc.com/wp-content/uploads/IBEWNECALineBargainingAgreement.pdf", "state": "WA/OR/ID/MT", "dates": "2018-2021", "chapter": "Northwest Line Constructors"},
  {"local": "9", "title": "IBEW LU 9 CBA with City of Chicago 2022-2027", "url": "https://www.chicago.gov/content/dam/city/depts/dol/Collective%20Bargaining%20Agreements/BU-29-IBEW-Local-9-CBA-2022-2027-Final.pdf", "state": "IL", "dates": "2022-2027", "chapter": "City of Chicago (Municipal)"}
];

fs.mkdirSync(CBA_DIR, { recursive: true });
fs.mkdirSync(EXTRACTED_DIR, { recursive: true });

// Create a fresh connection each time to avoid timeout
async function getConnection() {
  const url = new URL(DATABASE_URL);
  return mysql.createConnection({
    host: url.hostname,
    port: parseInt(url.port) || 4000,
    user: url.username,
    password: url.password,
    database: url.pathname.slice(1),
    ssl: { rejectUnauthorized: true }
  });
}

// Generate embedding
async function generateEmbedding(text) {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 60000);
    const resp = await fetch('http://localhost:11434/api/embeddings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'nomic-embed-text', prompt: text.slice(0, 2000) }),
      signal: controller.signal
    });
    clearTimeout(timeout);
    const data = await resp.json();
    return data.embedding || null;
  } catch (e) {
    console.error('Embedding error:', e.message);
    return null;
  }
}

// Download PDF
async function downloadPDF(url, filename) {
  const filepath = path.join(CBA_DIR, filename);
  if (fs.existsSync(filepath) && fs.statSync(filepath).size > 1000) {
    console.log(`  Already downloaded: ${filename}`);
    return filepath;
  }
  try {
    execSync(`curl -sL -o "${filepath}" "${url}"`, { timeout: 60000 });
    const size = fs.statSync(filepath).size;
    if (size < 500) {
      fs.unlinkSync(filepath);
      return null;
    }
    console.log(`  Downloaded: ${filename} (${(size/1024).toFixed(0)}KB)`);
    return filepath;
  } catch (e) {
    console.error(`  Download failed: ${e.message}`);
    return null;
  }
}

// Extract text
function extractText(filepath) {
  try {
    const text = execSync(`pdftotext "${filepath}" - 2>/dev/null`, { timeout: 30000, maxBuffer: 10*1024*1024 }).toString();
    if (text.trim().length > 100) return text.trim();
    throw new Error('too short');
  } catch (e) {
    // Try OCR with max 30 pages
    try {
      const tmpDir = `/tmp/pdf-ocr-${Date.now()}`;
      fs.mkdirSync(tmpDir, { recursive: true });
      execSync(`pdftoppm -png -r 150 -l 30 "${filepath}" "${tmpDir}/page" 2>/dev/null`, { timeout: 120000 });
      const pages = fs.readdirSync(tmpDir).filter(f => f.endsWith('.png')).sort();
      let allText = '';
      for (const page of pages) {
        try {
          const t = execSync(`tesseract "${tmpDir}/${page}" - 2>/dev/null`, { timeout: 60000 }).toString();
          allText += t + '\n';
        } catch (e2) { /* skip */ }
      }
      execSync(`rm -rf "${tmpDir}"`);
      return allText.trim();
    } catch (e2) {
      return '';
    }
  }
}

// Chunk text
function chunkText(text) {
  const chunks = [];
  const paragraphs = text.split(/\n\s*\n/);
  let current = '';
  for (const para of paragraphs) {
    if (current.length + para.length > 5000 && current.length > 500) {
      chunks.push(current.trim());
      current = para;
    } else {
      current += '\n\n' + para;
    }
  }
  if (current.trim().length > 100) chunks.push(current.trim());
  return chunks;
}

// Upload with fresh connection per CBA
async function uploadCBA(cba, chunks, sourceUrl) {
  const conn = await getConnection();
  try {
    const localNum = parseInt(cba.local) || 0;
    const [docResult] = await conn.execute(
      `INSERT INTO rag_documents (title, category, local_number, state, description, source_url, uploaded_by, total_chunks, created_at, updated_at)
       VALUES (?, 'cba', ?, ?, ?, ?, 'system-scraper', ?, NOW(), NOW())`,
      [cba.title, localNum, cba.state || '', `${cba.chapter || ''} | Dates: ${cba.dates || 'Unknown'}`, sourceUrl || '', chunks.length]
    );
    const documentId = docResult.insertId;
    let uploaded = 0;
    
    for (let i = 0; i < chunks.length; i++) {
      const embedding = await generateEmbedding(chunks[i]);
      if (!embedding) { console.log(`    Skip chunk ${i+1}`); continue; }
      
      const metadata = JSON.stringify({
        local: cba.local, chapter: cba.chapter || '', state: cba.state || '',
        dates: cba.dates || '', sourceUrl: sourceUrl || '', partNumber: i+1, totalParts: chunks.length
      });
      
      await conn.execute(
        `INSERT INTO rag_chunks (document_id, content, chunk_index, embedding, metadata, created_at) VALUES (?, ?, ?, ?, ?, NOW())`,
        [documentId, chunks[i], i, JSON.stringify(embedding), metadata]
      );
      uploaded++;
      await new Promise(r => setTimeout(r, 100));
    }
    
    await conn.end();
    return uploaded;
  } catch (e) {
    try { await conn.end(); } catch(e2) {}
    throw e;
  }
}

// Also upload Local 51 from already-extracted text
async function uploadLocal51() {
  const extractedFile = path.join(EXTRACTED_DIR, 'local-51.txt');
  if (!fs.existsSync(extractedFile)) {
    console.log('Local 51 text not found, skipping');
    return;
  }
  const text = fs.readFileSync(extractedFile, 'utf8');
  if (text.length < 100) return;
  
  const chunks = chunkText(text);
  console.log(`  Local 51: ${text.length} chars, ${chunks.length} chunks`);
  const uploaded = await uploadCBA(
    {local: "51", title: "IBEW LU 51 Outside Agreement 2024-2027", state: "IL", dates: "2024-2027", chapter: "American Line Builders"},
    chunks,
    "https://trisha-sutton-6rwv.squarespace.com/s/6-51-A-Approved-Agreement-3-4-2024-to-2-28-2027.pdf"
  );
  console.log(`  Uploaded ${uploaded}/${chunks.length} chunks`);
}

// Main
async function main() {
  console.log('=== Resuming CBA Upload Pipeline ===');
  
  // First upload Local 51 from already-extracted text
  console.log('\n[Resume] IBEW LU 51 (already extracted)');
  await uploadLocal51();
  
  // Process remaining CBAs
  for (let i = 1; i < remainingCBAs.length; i++) {
    const cba = remainingCBAs[i];
    if (!cba.url) { console.log(`\n[${i+1}] Skipping ${cba.title} - no URL`); continue; }
    
    console.log(`\n[${i+1}/${remainingCBAs.length}] ${cba.title}`);
    
    const filename = `local-${cba.local.replace(/\//g, '-')}-resume.pdf`;
    const filepath = await downloadPDF(cba.url, filename);
    if (!filepath) { console.log('  Failed to download'); continue; }
    
    console.log('  Extracting text...');
    const text = extractText(filepath);
    if (text.length < 100) { console.log('  Text too short, skipping'); continue; }
    console.log(`  Extracted ${text.length} chars`);
    
    const chunks = chunkText(text);
    console.log(`  ${chunks.length} chunks, uploading...`);
    
    try {
      const uploaded = await uploadCBA(cba, chunks, cba.url);
      console.log(`  Uploaded ${uploaded}/${chunks.length}`);
    } catch (e) {
      console.error(`  Upload failed: ${e.message}`);
    }
  }
  
  console.log('\n=== RESUME COMPLETE ===');
}

main().catch(e => { console.error('Fatal:', e); process.exit(1); });
