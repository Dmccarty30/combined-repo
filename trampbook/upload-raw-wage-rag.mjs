/**
 * Upload all raw OCR wage sheet text to RAG system
 * Uses the addDocument function via direct DB + embedding calls
 * since nomic-embed-text is running locally on Ollama
 */
import fs from 'fs';
import path from 'path';

const OLLAMA_EMBED_URL = "http://localhost:11434/api/embed";
const EMBED_MODEL = "nomic-embed-text";

// We'll use mysql2 directly since we can't easily import TS modules
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
dotenv.config();

const DB_URL = process.env.DATABASE_URL;

async function generateEmbedding(text) {
  const response = await fetch(OLLAMA_EMBED_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: EMBED_MODEL,
      input: text.slice(0, 8192),
    }),
  });
  if (!response.ok) {
    throw new Error(`Embedding failed: ${response.status}`);
  }
  const data = await response.json();
  return data.embeddings[0];
}

function chunkText(text, maxChunkSize = 1500) {
  // For wage sheets, keep each local as one chunk since they're small
  if (text.length <= maxChunkSize) return [text];
  
  const chunks = [];
  const lines = text.split('\n');
  let current = '';
  
  for (const line of lines) {
    if (current.length + line.length + 1 > maxChunkSize && current.length > 0) {
      chunks.push(current.trim());
      current = '';
    }
    current += line + '\n';
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

async function main() {
  console.log('=== RAG Upload: Raw Wage Sheet OCR Text ===');
  
  // Load all extracted data
  const allData = JSON.parse(fs.readFileSync(
    path.join(process.cwd(), 'wage-sheet-extracted', '_all.json'), 'utf8'
  ));
  
  console.log(`Found ${allData.length} wage sheets to upload`);
  
  // Connect to DB
  const connection = await mysql.createConnection(DB_URL);
  console.log('[DB] Connected');
  
  // First, delete any existing wage_schedule documents to avoid duplicates
  const [existing] = await connection.execute(
    "SELECT id FROM rag_documents WHERE category = 'wage_schedule'"
  );
  if (existing.length > 0) {
    console.log(`[DB] Removing ${existing.length} existing wage_schedule documents...`);
    for (const doc of existing) {
      await connection.execute("DELETE FROM rag_chunks WHERE document_id = ?", [doc.id]);
      await connection.execute("DELETE FROM rag_documents WHERE id = ?", [doc.id]);
    }
  }
  
  let successCount = 0;
  let totalChunks = 0;
  
  for (let i = 0; i < allData.length; i++) {
    const local = allData[i];
    const localNum = local.localNumber;
    const city = local.city;
    const state = local.state;
    const rawText = local.rawText || '';
    const sourceUrl = local.sourceUrl || '';
    
    if (rawText.length < 50) {
      console.log(`[${i+1}/${allData.length}] Local ${localNum} (${city}, ${state}): SKIP (only ${rawText.length} chars)`);
      continue;
    }
    
    // Build a clean document with header context
    const docContent = `IBEW Local ${localNum} - ${city}, ${state}\nWage Sheet / Pay Scale\nSource: ${sourceUrl}\n\n${rawText}`;
    
    const title = `IBEW Local ${localNum} Wage Sheet - ${city}, ${state}`;
    
    // Insert document record
    const [docResult] = await connection.execute(
      `INSERT INTO rag_documents (title, category, local_number, state, description, source_url, uploaded_by, total_chunks)
       VALUES (?, 'wage_schedule', ?, ?, ?, ?, 'system-ocr-pipeline', ?)`,
      [title, parseInt(localNum), state, `OCR-extracted wage rates for all classifications at IBEW Local ${localNum}`, sourceUrl, 1]
    );
    const documentId = docResult.insertId;
    
    // Chunk and embed
    const chunks = chunkText(docContent);
    
    // Update total_chunks
    await connection.execute(
      "UPDATE rag_documents SET total_chunks = ? WHERE id = ?",
      [chunks.length, documentId]
    );
    
    let chunkSuccess = 0;
    for (let c = 0; c < chunks.length; c++) {
      try {
        const embedding = await generateEmbedding(chunks[c]);
        await connection.execute(
          `INSERT INTO rag_chunks (document_id, content, chunk_index, embedding, metadata)
           VALUES (?, ?, ?, ?, ?)`,
          [documentId, chunks[c], c, JSON.stringify(embedding), JSON.stringify({ chunkIndex: c, totalChunks: chunks.length })]
        );
        chunkSuccess++;
      } catch (err) {
        // Insert without embedding as fallback
        await connection.execute(
          `INSERT INTO rag_chunks (document_id, content, chunk_index, metadata)
           VALUES (?, ?, ?, ?)`,
          [documentId, chunks[c], c, JSON.stringify({ chunkIndex: c, totalChunks: chunks.length, embeddingFailed: true })]
        );
        chunkSuccess++;
      }
    }
    
    totalChunks += chunkSuccess;
    successCount++;
    console.log(`[${i+1}/${allData.length}] Local ${localNum} (${city}, ${state}): ${chunkSuccess} chunks uploaded`);
  }
  
  console.log(`\n=== DONE: ${successCount} locals uploaded, ${totalChunks} total chunks ===`);
  await connection.end();
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
