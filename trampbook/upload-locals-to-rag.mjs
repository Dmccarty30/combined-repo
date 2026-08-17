/**
 * Upload all locals database records into the RAG system
 * Each local gets its own document with ALL fields indexed
 * This ensures SLIM can always find address, phone, email, etc. via semantic search
 */
import 'dotenv/config';
import mysql from 'mysql2/promise';

const OLLAMA_URL = 'http://localhost:11434';
const EMBED_MODEL = 'nomic-embed-text';

async function generateEmbedding(text) {
  const truncated = text.substring(0, 2000);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60000);
  try {
    const resp = await fetch(`${OLLAMA_URL}/api/embeddings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: EMBED_MODEL, prompt: truncated }),
      signal: controller.signal,
    });
    const data = await resp.json();
    return data.embedding;
  } finally {
    clearTimeout(timeout);
  }
}

async function main() {
  const conn = await mysql.createConnection(process.env.DATABASE_URL);
  
  // Get all locals
  const [locals] = await conn.execute('SELECT * FROM locals ORDER BY localNumber');
  console.log(`Found ${locals.length} locals in database`);

  // Delete existing "local_info" category documents to avoid duplicates
  await conn.execute("DELETE FROM rag_chunks WHERE document_id IN (SELECT id FROM rag_documents WHERE category = 'local_info')");
  await conn.execute("DELETE FROM rag_documents WHERE category = 'local_info'");
  console.log('Cleared existing local_info RAG documents');

  let success = 0;
  let failed = 0;

  for (const local of locals) {
    const localNum = local.localNumber;
    
    // Build a comprehensive text document for this local with ALL fields
    const parts = [];
    parts.push(`IBEW Local ${localNum} — Complete Information`);
    parts.push(`Local Number: ${localNum}`);
    if (local.city) parts.push(`City: ${local.city}`);
    if (local.state) parts.push(`State: ${local.state}`);
    if (local.address) parts.push(`Address / Location / Physical Address: ${local.address}`);
    if (local.phone) parts.push(`Phone Number / Telephone: ${local.phone}`);
    if (local.email) parts.push(`Email Address: ${local.email}`);
    if (local.contactDispatch) parts.push(`Dispatch Contact / How to reach dispatch: ${local.contactDispatch}`);
    if (local.website) parts.push(`Website / Homepage: ${local.website}`);
    if (local.bookSignReq) parts.push(`Book Sign Requirements / How to sign the book: ${local.bookSignReq}`);
    if (local.signBook2) parts.push(`Sign Book 2 Details / Book 2 Information: ${local.signBook2}`);
    if (local.signBook2Url) parts.push(`Sign Book 2 URL / Online Signing: ${local.signBook2Url}`);
    if (local.signResignInfo) parts.push(`Sign/Resign Information URL: ${local.signResignInfo}`);
    if (local.resignDates) parts.push(`Resign Dates / Re-sign Window: ${local.resignDates}`);
    if (local.howToResign) parts.push(`How To Resign / Re-sign Instructions: ${local.howToResign}`);
    if (local.jobBoardUrl) parts.push(`Job Board URL / Where to find open calls: ${local.jobBoardUrl}`);
    if (local.jobLine) parts.push(`Job Line / Call-in number for jobs: ${local.jobLine}`);
    if (local.policiesProc) parts.push(`Policies & Procedures: ${local.policiesProc}`);
    if (local.outsideAgreements) parts.push(`Outside Agreements / CBA / Contract URL: ${local.outsideAgreements}`);
    if (local.lat && local.lng) parts.push(`GPS Coordinates / Location: ${local.lat}, ${local.lng}`);
    
    const content = parts.join('\n');
    const title = `IBEW Local ${localNum} - ${local.city || ''}, ${local.state || ''} - Complete Hall Information`;

    try {
      // Insert document
      const [docResult] = await conn.execute(
        `INSERT INTO rag_documents (title, category, local_number, source_url, created_at, updated_at) VALUES (?, 'local_info', ?, 'database', NOW(), NOW())`,
        [title, localNum]
      );
      const docId = docResult.insertId;

      // Generate embedding
      const embedding = await generateEmbedding(content);
      if (!embedding) {
        console.log(`  [WARN] No embedding for Local ${localNum}, skipping`);
        failed++;
        continue;
      }

      // Insert chunk with embedding
      await conn.execute(
        `INSERT INTO rag_chunks (document_id, content, chunk_index, embedding, metadata, created_at) VALUES (?, ?, 0, ?, ?, NOW())`,
        [docId, content, JSON.stringify(embedding), JSON.stringify({ localNumber: localNum, type: 'local_info' })]
      );

      success++;
      console.log(`  [OK] Local ${localNum} (${local.city}, ${local.state}) — ${content.length} chars`);
    } catch (err) {
      console.log(`  [ERR] Local ${localNum}: ${err.message}`);
      failed++;
    }
  }

  console.log(`\n=== DONE ===`);
  console.log(`Success: ${success}, Failed: ${failed}, Total: ${locals.length}`);
  await conn.end();
}

main().catch(console.error);
