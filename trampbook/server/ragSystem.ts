/**
 * RAG (Retrieval Augmented Generation) System for SLLM
 * 
 * Provides document storage, embedding, and semantic search capabilities
 * so SLLM can answer questions from uploaded CBAs, bylaws, wage schedules,
 * safe work practices, and other IBEW documents.
 * 
 * Architecture:
 * - Documents stored in TiDB MySQL (documents + document_chunks tables)
 * - Embeddings generated locally via nomic-embed-text (Ollama)
 * - Cosine similarity search for relevant chunks
 * - Results injected into SLLM context before generating response
 */

import { getDb } from "./db";
import { sql } from "drizzle-orm";

// ============================================================
// TYPES
// ============================================================

export interface DocumentMetadata {
  id?: number;
  title: string;
  category: string; // 'cba' | 'bylaws' | 'safety' | 'wage_schedule' | 'procedure' | 'general'
  localNumber?: number; // Which IBEW local this applies to (null = all)
  state?: string;
  description?: string;
  sourceUrl?: string;
  uploadedBy?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface DocumentChunk {
  id?: number;
  documentId: number;
  content: string;
  chunkIndex: number;
  embedding?: number[];
  metadata?: Record<string, any>; // section headers, page numbers, etc.
}

export interface SearchResult {
  content: string;
  score: number;
  documentTitle: string;
  category: string;
  localNumber?: number;
  chunkMetadata?: Record<string, any>;
}

// ============================================================
// DATABASE OPERATIONS
// ============================================================

/**
 * Initialize RAG tables in TiDB if they don't exist
 */
export async function initRAGTables(): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error('Database not available');
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS rag_documents (
      id INT AUTO_INCREMENT PRIMARY KEY,
      title VARCHAR(500) NOT NULL,
      category VARCHAR(100) NOT NULL DEFAULT 'general',
      local_number INT DEFAULT NULL,
      state VARCHAR(50) DEFAULT NULL,
      description TEXT,
      source_url VARCHAR(1000) DEFAULT NULL,
      uploaded_by VARCHAR(255) DEFAULT NULL,
      total_chunks INT DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_category (category),
      INDEX idx_local (local_number),
      INDEX idx_state (state)
    )
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS rag_chunks (
      id INT AUTO_INCREMENT PRIMARY KEY,
      document_id INT NOT NULL,
      content TEXT NOT NULL,
      chunk_index INT NOT NULL,
      embedding JSON DEFAULT NULL,
      metadata JSON DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_document (document_id),
      FOREIGN KEY (document_id) REFERENCES rag_documents(id) ON DELETE CASCADE
    )
  `);

  console.log("[RAG] Tables initialized");
}

// ============================================================
// EMBEDDING SERVICE (Local Ollama nomic-embed-text)
// ============================================================

const OLLAMA_EMBED_URL = "http://localhost:11434/api/embed";
const EMBED_MODEL = "nomic-embed-text";

/**
 * Generate embedding vector for a text string using local Ollama
 */
export async function generateEmbedding(text: string): Promise<number[]> {
  try {
    const response = await fetch(OLLAMA_EMBED_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: EMBED_MODEL,
        input: text.slice(0, 8192), // nomic-embed-text max context
      }),
    });

    if (!response.ok) {
      throw new Error(`Embedding failed: ${response.status} ${await response.text()}`);
    }

    const data = await response.json() as { embeddings: number[][] };
    return data.embeddings[0];
  } catch (error) {
    console.error("[RAG] Embedding error:", error);
    throw error;
  }
}

/**
 * Generate embeddings for multiple texts (batch)
 */
export async function generateEmbeddings(texts: string[]): Promise<number[][]> {
  const results: number[][] = [];
  // Process in batches of 5 to avoid overwhelming local Ollama
  for (let i = 0; i < texts.length; i += 5) {
    const batch = texts.slice(i, i + 5);
    const batchResults = await Promise.all(batch.map(t => generateEmbedding(t)));
    results.push(...batchResults);
  }
  return results;
}

// ============================================================
// DOCUMENT PROCESSING
// ============================================================

/**
 * Split text into chunks with overlap for better retrieval
 */
export function chunkText(
  text: string,
  chunkSize: number = 1000,
  overlap: number = 200
): string[] {
  const chunks: string[] = [];
  
  // First, try to split on section headers or double newlines
  const sections = text.split(/\n{2,}|\r\n{2,}/);
  
  let currentChunk = "";
  
  for (const section of sections) {
    if (currentChunk.length + section.length > chunkSize && currentChunk.length > 0) {
      chunks.push(currentChunk.trim());
      // Keep overlap from the end of the previous chunk
      const overlapText = currentChunk.slice(-overlap);
      currentChunk = overlapText + "\n\n" + section;
    } else {
      currentChunk += (currentChunk ? "\n\n" : "") + section;
    }
  }
  
  if (currentChunk.trim()) {
    chunks.push(currentChunk.trim());
  }
  
  // If any chunk is still too large, split it further
  const finalChunks: string[] = [];
  for (const chunk of chunks) {
    if (chunk.length > chunkSize * 1.5) {
      // Split on sentences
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
  
  return finalChunks.filter(c => c.length > 50); // Filter out tiny chunks
}

/**
 * Add a document to the RAG system
 */
export async function addDocument(
  metadata: DocumentMetadata,
  content: string
): Promise<number> {
  // Chunk the content
  const chunks = chunkText(content);
  
  const db = await getDb();
  if (!db) throw new Error('Database not available');
  
  // Insert document record
  const [docResult] = await db.execute(sql`
    INSERT INTO rag_documents (title, category, local_number, state, description, source_url, uploaded_by, total_chunks)
    VALUES (${metadata.title}, ${metadata.category}, ${metadata.localNumber || null}, ${metadata.state || null}, ${metadata.description || null}, ${metadata.sourceUrl || null}, ${metadata.uploadedBy || null}, ${chunks.length})
  `) as any;
  
  const documentId = docResult.insertId;
  
  // Generate embeddings and insert chunks
  console.log(`[RAG] Processing ${chunks.length} chunks for "${metadata.title}"...`);
  
  for (let i = 0; i < chunks.length; i++) {
    try {
      const embedding = await generateEmbedding(chunks[i]);
      await db.execute(sql`
        INSERT INTO rag_chunks (document_id, content, chunk_index, embedding, metadata)
        VALUES (${documentId}, ${chunks[i]}, ${i}, ${JSON.stringify(embedding)}, ${JSON.stringify({ chunkIndex: i, totalChunks: chunks.length })})
      `);
    } catch (error) {
      console.error(`[RAG] Failed to embed chunk ${i}:`, error);
      // Still insert the chunk without embedding
      await db.execute(sql`
        INSERT INTO rag_chunks (document_id, content, chunk_index, metadata)
        VALUES (${documentId}, ${chunks[i]}, ${i}, ${JSON.stringify({ chunkIndex: i, totalChunks: chunks.length, embeddingFailed: true })})
      `);
    }
  }
  
  console.log(`[RAG] Document "${metadata.title}" added with ${chunks.length} chunks`);
  return documentId;
}

/**
 * Delete a document and all its chunks
 */
export async function deleteDocument(documentId: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error('Database not available');
  await db.execute(sql`DELETE FROM rag_documents WHERE id = ${documentId}`);
  console.log(`[RAG] Document ${documentId} deleted`);
}

/**
 * List all documents in the RAG system
 */
export async function listDocuments(category?: string, localNumber?: number): Promise<any[]> {
  const db = await getDb();
  if (!db) return [];
  let query = sql`SELECT id, title, category, local_number, state, description, total_chunks, created_at, updated_at FROM rag_documents WHERE 1=1`;
  
  if (category) {
    query = sql`SELECT id, title, category, local_number, state, description, total_chunks, created_at, updated_at FROM rag_documents WHERE category = ${category}`;
  }
  if (localNumber) {
    query = sql`SELECT id, title, category, local_number, state, description, total_chunks, created_at, updated_at FROM rag_documents WHERE local_number = ${localNumber}`;
  }
  if (category && localNumber) {
    query = sql`SELECT id, title, category, local_number, state, description, total_chunks, created_at, updated_at FROM rag_documents WHERE category = ${category} AND local_number = ${localNumber}`;
  }
  
  const [rows] = await db.execute(query) as any;
  return rows || [];
}

// ============================================================
// SEMANTIC SEARCH
// ============================================================

/**
 * Cosine similarity between two vectors
 */
function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0;
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * Search for relevant document chunks based on a query
 * Returns top-k most relevant chunks with their scores
 */
export async function searchDocuments(
  query: string,
  options: {
    topK?: number;
    category?: string;
    localNumber?: number;
    minScore?: number;
  } = {}
): Promise<SearchResult[]> {
  const { topK = 5, category, localNumber, minScore = 0.3 } = options;
  
  const db = await getDb();
  if (!db) return [];
  
  // Generate embedding for the query
  const queryEmbedding = await generateEmbedding(query);
  
  // Fetch all chunks with embeddings (filtered by category/local if specified)
  let chunksQuery: string;
  const params: any[] = [];
  
  if (category && localNumber) {
    chunksQuery = `
      SELECT c.id, c.content, c.embedding, c.metadata, d.title, d.category, d.local_number
      FROM rag_chunks c
      JOIN rag_documents d ON c.document_id = d.id
      WHERE c.embedding IS NOT NULL AND d.category = ? AND (d.local_number = ? OR d.local_number IS NULL)
    `;
    params.push(category, localNumber);
  } else if (category) {
    chunksQuery = `
      SELECT c.id, c.content, c.embedding, c.metadata, d.title, d.category, d.local_number
      FROM rag_chunks c
      JOIN rag_documents d ON c.document_id = d.id
      WHERE c.embedding IS NOT NULL AND d.category = ?
    `;
    params.push(category);
  } else if (localNumber) {
    chunksQuery = `
      SELECT c.id, c.content, c.embedding, c.metadata, d.title, d.category, d.local_number
      FROM rag_chunks c
      JOIN rag_documents d ON c.document_id = d.id
      WHERE c.embedding IS NOT NULL AND (d.local_number = ? OR d.local_number IS NULL)
    `;
    params.push(localNumber);
  } else {
    chunksQuery = `
      SELECT c.id, c.content, c.embedding, c.metadata, d.title, d.category, d.local_number
      FROM rag_chunks c
      JOIN rag_documents d ON c.document_id = d.id
      WHERE c.embedding IS NOT NULL
    `;
  }
  
  // Use raw SQL with mysql2 connection directly since drizzle sql.raw doesn't support params well
  const connection = (db as any)._.session?.client;
  let rows: any[];
  if (connection && connection.execute) {
    const [result] = await connection.execute(chunksQuery, params);
    rows = result;
  } else {
    // Fallback: inline params into query (for drizzle compatibility)
    let finalQuery = chunksQuery;
    for (const p of params) {
      finalQuery = finalQuery.replace('?', typeof p === 'string' ? `'${p}'` : String(p));
    }
    const [result] = await db.execute(sql.raw(finalQuery)) as any;
    rows = result;
  }
  
  // Calculate similarity scores
  const scored: SearchResult[] = [];
  
  for (const row of rows) {
    let embedding: number[];
    try {
      embedding = typeof row.embedding === "string" ? JSON.parse(row.embedding) : row.embedding;
    } catch {
      continue;
    }
    
    if (!embedding || !Array.isArray(embedding)) continue;
    
    const score = cosineSimilarity(queryEmbedding, embedding);
    
    if (score >= minScore) {
      scored.push({
        content: row.content,
        score,
        documentTitle: row.title,
        category: row.category,
        localNumber: row.local_number,
        chunkMetadata: typeof row.metadata === "string" ? JSON.parse(row.metadata) : row.metadata,
      });
    }
  }
  
  // Sort by score descending
  scored.sort((a, b) => b.score - a.score);
  
  // Keyword fallback: search chunks WITHOUT embeddings using keyword matching
  // This ensures newly uploaded docs are immediately searchable before embedding generation
  if (scored.length < topK) {
    const keywords = query.toLowerCase().split(/\s+/).filter(w => w.length > 3).slice(0, 5);
    if (keywords.length > 0) {
      const keywordConditions = keywords.map(k => `c.content LIKE '%${k.replace(/'/g, "''")}%'`).join(' OR ');
      let kwQuery = `
        SELECT c.content, c.metadata, d.title, d.category, d.local_number
        FROM rag_chunks c
        JOIN rag_documents d ON c.document_id = d.id
        WHERE c.embedding IS NULL AND (${keywordConditions})`;
      const kwParams: any[] = [];
      if (localNumber) {
        kwQuery += ` AND (d.local_number = ? OR d.local_number IS NULL)`;
        kwParams.push(localNumber);
      }
      if (category) {
        kwQuery += ` AND d.category = ?`;
        kwParams.push(category);
      }
      kwQuery += ` LIMIT ${topK * 2}`;
      
      try {
        let kwRows: any[];
        if (connection && connection.execute) {
          const [result] = await connection.execute(kwQuery, kwParams);
          kwRows = result;
        } else {
          let finalQuery = kwQuery;
          for (const p of kwParams) {
            finalQuery = finalQuery.replace('?', typeof p === 'string' ? `'${p}'` : String(p));
          }
          const [result] = await db.execute(sql.raw(finalQuery)) as any;
          kwRows = result;
        }
        
        for (const row of kwRows) {
          const keywordHits = keywords.filter(k => row.content.toLowerCase().includes(k)).length;
          const kwScore = 0.3 + (keywordHits / keywords.length) * 0.4; // Score 0.3-0.7 based on keyword hits
          scored.push({
            content: row.content,
            score: kwScore,
            documentTitle: row.title,
            category: row.category,
            localNumber: row.local_number,
            chunkMetadata: typeof row.metadata === "string" ? JSON.parse(row.metadata || '{}') : (row.metadata || {}),
          });
        }
        scored.sort((a, b) => b.score - a.score);
      } catch (e) {
        // Keyword search failed, continue with vector results only
      }
    }
  }
  
  // When a specific local is requested, prioritize local-specific documents over generic ones
  // This prevents cross-contamination from state-level or national docs
  if (localNumber) {
    const localSpecific = scored.filter(r => r.localNumber === localNumber);
    const generic = scored.filter(r => !r.localNumber || r.localNumber !== localNumber);
    // Only include generic docs if we don't have enough local-specific ones
    const combined = [...localSpecific, ...generic.slice(0, Math.max(0, topK - localSpecific.length))];
    return combined.slice(0, topK);
  }
  
  return scored.slice(0, topK);
}

/**
 * Format search results into context for SLLM
 */
export function formatRAGContext(results: SearchResult[]): string {
  if (results.length === 0) return "";
  
  let context = "\n\n## 📄 RELEVANT DOCUMENTS (from uploaded CBAs, contracts, and reference materials):\n\n";
  
  for (const result of results) {
    const localInfo = result.localNumber ? ` (Local ${result.localNumber})` : " (All Locals)";
    context += `### ${result.documentTitle}${localInfo} [${result.category}] (relevance: ${(result.score * 100).toFixed(0)}%)\n`;
    context += `${result.content}\n\n---\n\n`;
  }
  
  context += "**Note:** The above information comes from uploaded official documents. Always recommend members verify with their local hall for the most current version.\n";
  
  return context;
}

// ============================================================
// RAG STATUS
// ============================================================

export async function getRAGStatus(): Promise<{
  totalDocuments: number;
  totalChunks: number;
  categories: Record<string, number>;
  embeddingModel: string;
}> {
  const db = await getDb();
  if (!db) return { totalDocuments: 0, totalChunks: 0, categories: {}, embeddingModel: EMBED_MODEL };
  const [docCount] = await db.execute(sql`SELECT COUNT(*) as count FROM rag_documents`) as any;
  const [chunkCount] = await db.execute(sql`SELECT COUNT(*) as count FROM rag_chunks`) as any;
  const [categories] = await db.execute(sql`SELECT category, COUNT(*) as count FROM rag_documents GROUP BY category`) as any;
  
  const catMap: Record<string, number> = {};
  for (const row of categories) {
    catMap[row.category] = row.count;
  }
  
  return {
    totalDocuments: docCount[0]?.count || 0,
    totalChunks: chunkCount[0]?.count || 0,
    categories: catMap,
    embeddingModel: EMBED_MODEL,
  };
}
