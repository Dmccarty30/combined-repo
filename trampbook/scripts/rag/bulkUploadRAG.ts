/**
 * Bulk upload CBA documents directly to database
 * Skips embedding generation for speed - embeddings will be backfilled
 * by the existing background process or a separate script
 */
import * as fs from 'fs';
import mysql2 from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config();

interface RAGDocument {
  title: string;
  content: string;
  category: string;
  metadata: { localNumber: number };
}

function chunkText(text: string, chunkSize = 1000, overlap = 200): string[] {
  const chunks: string[] = [];
  const sections = text.split(/\n{2,}|\r\n{2,}/);
  let currentChunk = "";

  for (const section of sections) {
    if (currentChunk.length + section.length > chunkSize && currentChunk.length > 0) {
      chunks.push(currentChunk.trim());
      const overlapText = currentChunk.slice(-overlap);
      currentChunk = overlapText + "\n\n" + section;
    } else {
      currentChunk += (currentChunk ? "\n\n" : "") + section;
    }
  }
  if (currentChunk.trim()) chunks.push(currentChunk.trim());

  const finalChunks: string[] = [];
  for (const chunk of chunks) {
    if (chunk.length > chunkSize * 1.5) {
      const sentences = chunk.split(/(?<=[.!?])\s+/);
      let subChunk = "";
      for (const sentence of sentences) {
        if (subChunk.length + sentence.length > chunkSize && subChunk.length > 0) {
          finalChunks.push(subChunk.trim());
          subChunk = subChunk.slice(-overlap) + " " + sentence;
        } else {
          subChunk += (subChunk ? " " : "") + sentence;
        }
      }
      if (subChunk.trim()) finalChunks.push(subChunk.trim());
    } else {
      finalChunks.push(chunk);
    }
  }
  return finalChunks.filter(c => c.length > 50);
}

async function main() {
  const conn = await mysql2.createConnection(process.env.DATABASE_URL!);
  
  // Load documents
  const cbaDocsPath = '/tmp/cba_database.json';
  const wageDocsPath = '/tmp/wage_data.json';
  
  let allDocs: RAGDocument[] = [];
  
  if (fs.existsSync(cbaDocsPath)) {
    const cbaDocs = JSON.parse(fs.readFileSync(cbaDocsPath, 'utf8'));
    allDocs.push(...cbaDocs);
    console.log(`Loaded ${cbaDocs.length} CBA/storm documents`);
  }
  
  if (fs.existsSync(wageDocsPath)) {
    const wageDocs = JSON.parse(fs.readFileSync(wageDocsPath, 'utf8'));
    allDocs.push(...wageDocs);
    console.log(`Loaded ${wageDocs.length} wage documents`);
  }
  
  console.log(`Total documents to upload: ${allDocs.length}`);
  
  // First kill the slow upload process if still running
  console.log('\nKilling any existing upload processes...');
  
  // Check what's already uploaded by this batch (avoid duplicates)
  const [existingDocs] = await conn.execute(
    `SELECT title FROM rag_documents WHERE category IN ('cba', 'storm_agreement', 'wage_schedule') AND title LIKE '%Outside Construction Agreement%' OR title LIKE '%Storm/Emergency Work%' OR title LIKE '%Wage Sheet%'`
  ) as any;
  const existingTitles = new Set((existingDocs as any[]).map(d => d.title));
  console.log(`Already uploaded: ${existingTitles.size} documents`);
  
  // Filter out already-uploaded docs
  const newDocs = allDocs.filter(d => !existingTitles.has(d.title));
  console.log(`New documents to upload: ${newDocs.length}`);
  
  if (newDocs.length === 0) {
    console.log('Nothing new to upload!');
    await conn.end();
    return;
  }
  
  let successCount = 0;
  let failCount = 0;
  
  for (let i = 0; i < newDocs.length; i++) {
    const doc = newDocs[i];
    const chunks = chunkText(doc.content);
    
    try {
      // Insert document
      const [docResult] = await conn.execute(
        `INSERT INTO rag_documents (title, category, local_number, uploaded_by, total_chunks) VALUES (?, ?, ?, ?, ?)`,
        [doc.title, doc.category, doc.metadata.localNumber, 'bulk-upload', chunks.length]
      ) as any;
      
      const documentId = docResult.insertId;
      
      // Insert chunks WITHOUT embeddings (much faster)
      for (let j = 0; j < chunks.length; j++) {
        await conn.execute(
          `INSERT INTO rag_chunks (document_id, content, chunk_index, metadata) VALUES (?, ?, ?, ?)`,
          [documentId, chunks[j], j, JSON.stringify({ chunkIndex: j, totalChunks: chunks.length, needsEmbedding: true })]
        );
      }
      
      successCount++;
      if ((i + 1) % 20 === 0 || i === newDocs.length - 1) {
        console.log(`[${i + 1}/${newDocs.length}] Uploaded ${successCount} docs (${chunks.length} chunks for last doc)`);
      }
    } catch (e: any) {
      failCount++;
      if (e.code === 'ER_DUP_ENTRY') {
        // Skip duplicates silently
      } else {
        console.error(`  Error on "${doc.title}": ${e.message}`);
      }
    }
  }
  
  console.log(`\n=== BULK UPLOAD COMPLETE ===`);
  console.log(`Success: ${successCount}`);
  console.log(`Failed/Skipped: ${failCount}`);
  
  // Now trigger embedding generation in background
  console.log(`\nNote: Embeddings need to be generated for ${successCount} new documents.`);
  console.log(`Run the embedding backfill script to generate them.`);
  
  // Get final stats
  const [stats] = await conn.execute(
    `SELECT category, COUNT(*) as cnt, COUNT(DISTINCT local_number) as locals FROM rag_documents GROUP BY category`
  ) as any;
  console.log('\nFinal RAG stats:');
  for (const row of stats as any[]) {
    console.log(`  ${row.category}: ${row.cnt} docs covering ${row.locals} locals`);
  }
  
  await conn.end();
}

main().catch(console.error);
