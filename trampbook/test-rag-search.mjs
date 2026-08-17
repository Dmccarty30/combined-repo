/**
 * Test RAG search directly against the database + Ollama embeddings
 * Standalone script - no TypeScript compilation needed
 */
import mysql from 'mysql2/promise';
import fs from 'fs';

const envContent = fs.readFileSync('/home/ubuntu/tramp-workbook-pwa/.env', 'utf8');
const env = {};
envContent.split('\n').forEach(line => {
  const match = line.match(/^([^#=]+)=(.*)$/);
  if (match) env[match[1].trim()] = match[2].trim().replace(/^["']|["']$/g, '');
});

async function getConn() {
  const url = new URL(env.DATABASE_URL);
  return mysql.createConnection({
    host: url.hostname,
    port: parseInt(url.port) || 4000,
    user: url.username,
    password: url.password,
    database: url.pathname.slice(1),
    ssl: { rejectUnauthorized: true }
  });
}

async function generateEmbedding(text) {
  const resp = await fetch('http://localhost:11434/api/embed', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'nomic-embed-text', input: text.slice(0, 8192) })
  });
  const data = await resp.json();
  return data.embeddings[0];
}

function cosineSimilarity(a, b) {
  if (a.length !== b.length) return 0;
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

async function searchRAG(conn, query, opts = {}) {
  const { topK = 5, category, localNumber, minScore = 0.3 } = opts;
  
  const queryEmbedding = await generateEmbedding(query);
  
  let sql = `
    SELECT c.content, c.embedding, d.title, d.category, d.local_number
    FROM rag_chunks c
    JOIN rag_documents d ON c.document_id = d.id
    WHERE c.embedding IS NOT NULL
  `;
  const params = [];
  if (category) {
    sql += ` AND d.category = ?`;
    params.push(category);
  }
  if (localNumber) {
    sql += ` AND (d.local_number = ? OR d.local_number IS NULL)`;
    params.push(localNumber);
  }
  
  const [rows] = await conn.execute(sql, params);
  
  const scored = [];
  for (const row of rows) {
    let embedding;
    try {
      embedding = typeof row.embedding === 'string' ? JSON.parse(row.embedding) : row.embedding;
    } catch { continue; }
    if (!embedding || !Array.isArray(embedding)) continue;
    
    const score = cosineSimilarity(queryEmbedding, embedding);
    if (score >= minScore) {
      scored.push({
        content: row.content.slice(0, 200) + '...',
        score,
        title: row.title,
        category: row.category,
        localNumber: row.local_number
      });
    }
  }
  
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, topK);
}

async function main() {
  const conn = await getConn();
  console.log('[DB] Connected\n');
  
  const tests = [
    { query: 'How do I apply for the SWLCAT apprenticeship program?', opts: {} },
    { query: 'What is the journeyman lineman wage rate at Local 160?', opts: { localNumber: 160 } },
    { query: 'What CDL do I need for lineman apprenticeship?', opts: {} },
    { query: 'When does Mo Valley JATC accept applications?', opts: {} },
    { query: 'Which apprenticeship has the strictest CDL requirements?', opts: {} },
    { query: 'What are the apprentice wage percentages?', opts: { category: 'apprenticeship' } },
  ];
  
  for (const test of tests) {
    console.log(`=== Query: "${test.query}" ===`);
    if (test.opts.localNumber) console.log(`  (filtered to Local ${test.opts.localNumber})`);
    if (test.opts.category) console.log(`  (filtered to category: ${test.opts.category})`);
    
    const results = await searchRAG(conn, test.query, test.opts);
    if (results.length === 0) {
      console.log('  ❌ No results found!');
    } else {
      for (const r of results) {
        const local = r.localNumber ? ` (Local ${r.localNumber})` : '';
        console.log(`  ✓ [${(r.score*100).toFixed(0)}%] ${r.title}${local} [${r.category}]`);
      }
    }
    console.log();
  }
  
  await conn.end();
}

main().catch(e => { console.error(e); process.exit(1); });
