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

// CBA URLs to download
const cbas = JSON.parse(fs.readFileSync('/home/ubuntu/tramp-workbook-pwa/cba-download-urls.json', 'utf8'));

// Ensure directories exist
fs.mkdirSync(CBA_DIR, { recursive: true });
fs.mkdirSync(EXTRACTED_DIR, { recursive: true });

// Connect to database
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

// Generate embedding via local Ollama (context limit: 2048 tokens)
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
      console.log(`  Download too small (${size}b), skipping: ${filename}`);
      fs.unlinkSync(filepath);
      return null;
    }
    console.log(`  Downloaded: ${filename} (${(size/1024).toFixed(0)}KB)`);
    return filepath;
  } catch (e) {
    console.error(`  Download failed: ${filename} - ${e.message}`);
    return null;
  }
}

// Extract text from PDF using pdftotext
function extractTextFromPDF(filepath) {
  try {
    const text = execSync(`pdftotext "${filepath}" - 2>/dev/null`, { timeout: 30000, maxBuffer: 10*1024*1024 }).toString();
    if (text.trim().length > 100) return text.trim();
    throw new Error('pdftotext returned too little text');
  } catch (e) {
    console.error(`  pdftotext insufficient, trying OCR...`);
    try {
      const tmpDir = `/tmp/pdf-ocr-${Date.now()}`;
      fs.mkdirSync(tmpDir, { recursive: true });
      execSync(`pdftoppm -png -r 200 "${filepath}" "${tmpDir}/page" 2>/dev/null`, { timeout: 120000 });
      const pages = fs.readdirSync(tmpDir).filter(f => f.endsWith('.png')).sort();
      let allText = '';
      for (const page of pages.slice(0, 50)) { // max 50 pages for OCR
        try {
          const pageText = execSync(`tesseract "${tmpDir}/${page}" - 2>/dev/null`, { timeout: 30000 }).toString();
          allText += pageText + '\n';
        } catch (e2) { /* skip page */ }
      }
      execSync(`rm -rf "${tmpDir}"`);
      return allText.trim();
    } catch (e2) {
      console.error(`  OCR also failed: ${e2.message}`);
      return '';
    }
  }
}

// Chunk text into manageable pieces for RAG (larger chunks = fewer embeddings = faster)
function chunkText(text, maxChunkSize = 5000) {
  const chunks = [];
  const paragraphs = text.split(/\n\s*\n/);
  let currentChunk = '';
  
  for (const para of paragraphs) {
    if (currentChunk.length + para.length > maxChunkSize && currentChunk.length > 500) {
      chunks.push(currentChunk.trim());
      currentChunk = para;
    } else {
      currentChunk += '\n\n' + para;
    }
  }
  if (currentChunk.trim().length > 100) {
    chunks.push(currentChunk.trim());
  }
  return chunks;
}

// Upload document to RAG using correct schema: rag_documents + rag_chunks
async function uploadToRAG(conn, cba, chunks, sourceUrl) {
  // First insert the document record
  const localNum = parseInt(cba.local) || 0;
  const [docResult] = await conn.execute(
    `INSERT INTO rag_documents (title, category, local_number, state, description, source_url, uploaded_by, total_chunks, created_at, updated_at)
     VALUES (?, 'cba', ?, ?, ?, ?, 'system-scraper', ?, NOW(), NOW())`,
    [cba.title, localNum, cba.state || '', `${cba.chapter || ''} | Dates: ${cba.dates || 'Unknown'}`, sourceUrl, chunks.length]
  );
  const documentId = docResult.insertId;
  
  let uploaded = 0;
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const embedding = await generateEmbedding(chunk);
    if (!embedding) {
      console.log(`    Skipping chunk ${i+1} - no embedding`);
      continue;
    }
    
    const metadata = JSON.stringify({
      local: cba.local,
      chapter: cba.chapter || '',
      state: cba.state || '',
      dates: cba.dates || '',
      sourceUrl: sourceUrl,
      partNumber: i + 1,
      totalParts: chunks.length
    });
    
    try {
      await conn.execute(
        `INSERT INTO rag_chunks (document_id, content, chunk_index, embedding, metadata, created_at)
         VALUES (?, ?, ?, ?, ?, NOW())`,
        [documentId, chunk, i, JSON.stringify(embedding), metadata]
      );
      uploaded++;
    } catch (e) {
      console.error(`    DB insert error chunk ${i+1}: ${e.message}`);
    }
    
    // Small delay to not overwhelm Ollama
    await new Promise(r => setTimeout(r, 150));
  }
  
  return uploaded;
}

// Main
async function main() {
  console.log(`\n=== CBA Download & RAG Upload Pipeline ===`);
  console.log(`Found ${cbas.length} CBAs to process\n`);
  
  const conn = await getConnection();
  let totalUploaded = 0;
  let totalSkipped = 0;
  let totalFailed = 0;
  
  for (let i = 0; i < cbas.length; i++) {
    const cba = cbas[i];
    console.log(`\n[${i+1}/${cbas.length}] ${cba.title}`);
    console.log(`  Local: ${cba.local} | State: ${cba.state || 'Unknown'}`);
    
    // Skip page links that aren't direct PDFs
    if (cba.note && cba.note.includes('Page link')) {
      console.log(`  Skipping - not a direct PDF link`);
      totalSkipped++;
      continue;
    }
    
    // Download
    const filename = `local-${cba.local.replace(/\//g, '-')}-${cba.title.replace(/[^a-zA-Z0-9]/g, '-').slice(0, 50)}.pdf`;
    const filepath = await downloadPDF(cba.url, filename);
    if (!filepath) {
      totalFailed++;
      continue;
    }
    
    // Extract text
    console.log(`  Extracting text...`);
    const text = extractTextFromPDF(filepath);
    if (text.length < 100) {
      console.log(`  Text too short (${text.length} chars), skipping`);
      totalFailed++;
      continue;
    }
    console.log(`  Extracted ${text.length} chars`);
    
    // Save extracted text
    const extractedFile = path.join(EXTRACTED_DIR, `local-${cba.local.replace(/\//g, '-')}.txt`);
    fs.writeFileSync(extractedFile, text);
    
    // Chunk and upload
    const chunks = chunkText(text);
    console.log(`  Split into ${chunks.length} chunks, uploading to RAG...`);
    const uploaded = await uploadToRAG(conn, cba, chunks, cba.url);
    console.log(`  Uploaded ${uploaded}/${chunks.length} chunks`);
    totalUploaded += uploaded;
  }
  
  await conn.end();
  
  console.log(`\n=== COMPLETE ===`);
  console.log(`Total CBAs processed: ${cbas.length}`);
  console.log(`Total chunks uploaded: ${totalUploaded}`);
  console.log(`Skipped: ${totalSkipped}`);
  console.log(`Failed: ${totalFailed}`);
}

main().catch(e => { console.error('Fatal:', e); process.exit(1); });
