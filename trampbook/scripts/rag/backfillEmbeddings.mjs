/**
 * Fast embedding backfill - 15 concurrent Ollama calls + batch DB updates.
 * Run with: node scripts/embedChunksFast.mjs
 */
import mysql2 from 'mysql2/promise';
import { config } from 'dotenv';
import { writeFileSync } from 'fs';

config();

const OLLAMA_URL = "http://localhost:11434/api/embed";
const MODEL = "nomic-embed-text";
const CONCURRENCY = 15;
const BATCH_SIZE = 50;

async function embed(text) {
  try {
    const resp = await fetch(OLLAMA_URL, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({ model: MODEL, input: text.slice(0, 8192) })
    });
    if (!resp.ok) return null;
    const data = await resp.json();
    return data.embeddings?.[0] || null;
  } catch {
    return null;
  }
}

// Semaphore for concurrency control
class Semaphore {
  constructor(max) { this.max = max; this.count = 0; this.queue = []; }
  async acquire() {
    if (this.count < this.max) { this.count++; return; }
    await new Promise(resolve => this.queue.push(resolve));
  }
  release() {
    this.count--;
    if (this.queue.length > 0) { this.count++; this.queue.shift()(); }
  }
}

async function main() {
  const conn = await mysql2.createConnection(process.env.DATABASE_URL);
  
  const [countResult] = await conn.execute('SELECT COUNT(*) as cnt FROM rag_chunks WHERE embedding IS NULL');
  const total = countResult[0].cnt;
  console.log(`Chunks needing embeddings: ${total}`);
  
  if (total === 0) { console.log('All done!'); await conn.end(); return; }
  
  let processed = 0;
  let succeeded = 0;
  const startTime = Date.now();
  const sem = new Semaphore(CONCURRENCY);
  
  while (true) {
    const [rows] = await conn.execute(`SELECT id, content FROM rag_chunks WHERE embedding IS NULL LIMIT ${BATCH_SIZE}`);
    if (rows.length === 0) break;
    
    // Process batch with concurrency control
    const promises = rows.map(async (row) => {
      await sem.acquire();
      try {
        const emb = await embed(row.content);
        return { id: row.id, embedding: emb };
      } finally {
        sem.release();
      }
    });
    
    const results = await Promise.all(promises);
    
    // Batch update DB
    for (const r of results) {
      if (r.embedding) {
        await conn.execute('UPDATE rag_chunks SET embedding = ? WHERE id = ?', [JSON.stringify(r.embedding), r.id]);
        succeeded++;
      }
      processed++;
    }
    
    const elapsed = (Date.now() - startTime) / 1000;
    const rate = processed / elapsed;
    const eta = (total - processed) / rate / 60;
    const msg = `[${processed}/${total}] ${rate.toFixed(1)} chunks/s | ETA: ${eta.toFixed(1)} min | OK: ${succeeded}`;
    
    if (processed % 100 === 0 || processed >= total) {
      console.log(msg);
    }
    writeFileSync('/tmp/embed_progress.txt', `${msg}\nElapsed: ${(elapsed/60).toFixed(1)} min\n`);
  }
  
  const finalMsg = `DONE! ${processed} chunks (${succeeded} OK) in ${((Date.now()-startTime)/1000/60).toFixed(1)} min`;
  console.log(finalMsg);
  writeFileSync('/tmp/embed_progress.txt', finalMsg + '\n');
  await conn.end();
}

main().catch(e => {
  console.error(e);
  writeFileSync('/tmp/embed_progress.txt', `ERROR: ${e.message}\n`);
  process.exit(1);
});
