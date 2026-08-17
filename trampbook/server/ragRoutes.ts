/**
 * RAG System API Routes
 * 
 * Provides endpoints for:
 * - Document upload (text, PDF text extraction handled client-side)
 * - Document management (list, delete, update)
 * - Manual search (for testing)
 * - RAG status
 */

import { Router, Request, Response } from "express";
import { addDocument, deleteDocument, listDocuments, searchDocuments, getRAGStatus, initRAGTables, formatRAGContext } from "./ragSystem";

const ragRouter = Router();

/**
 * POST /api/rag/documents
 * Upload a new document to the RAG system
 * Body: { title, content, category, localNumber?, state?, description?, sourceUrl? }
 */
ragRouter.post("/documents", async (req: Request, res: Response) => {
  try {
    const { title, content, category, localNumber, state, description, sourceUrl } = req.body;

    if (!title || !content) {
      return res.status(400).json({ error: "title and content are required" });
    }

    if (!category) {
      return res.status(400).json({ error: "category is required (cba, bylaws, safety, wage_schedule, procedure, general)" });
    }

    const documentId = await addDocument(
      {
        title,
        category,
        localNumber: localNumber ? parseInt(localNumber) : undefined,
        state,
        description,
        sourceUrl,
        uploadedBy: (req as any).user?.email || "admin",
      },
      content
    );

    res.json({ success: true, documentId, message: `Document "${title}" added successfully` });
  } catch (error: any) {
    console.error("[RAG API] Upload error:", error);
    res.status(500).json({ error: error.message || "Failed to upload document" });
  }
});

/**
 * GET /api/rag/documents
 * List all documents, optionally filtered by category or local
 */
ragRouter.get("/documents", async (req: Request, res: Response) => {
  try {
    const { category, localNumber } = req.query;
    const docs = await listDocuments(
      category as string | undefined,
      localNumber ? parseInt(localNumber as string) : undefined
    );
    res.json({ documents: docs });
  } catch (error: any) {
    console.error("[RAG API] List error:", error);
    res.status(500).json({ error: error.message || "Failed to list documents" });
  }
});

/**
 * DELETE /api/rag/documents/:id
 * Delete a document and all its chunks
 */
ragRouter.delete("/documents/:id", async (req: Request, res: Response) => {
  try {
    const id = parseInt(req.params.id);
    if (isNaN(id)) {
      return res.status(400).json({ error: "Invalid document ID" });
    }
    await deleteDocument(id);
    res.json({ success: true, message: `Document ${id} deleted` });
  } catch (error: any) {
    console.error("[RAG API] Delete error:", error);
    res.status(500).json({ error: error.message || "Failed to delete document" });
  }
});

/**
 * POST /api/rag/search
 * Search documents for relevant chunks
 * Body: { query, topK?, category?, localNumber?, minScore? }
 */
ragRouter.post("/search", async (req: Request, res: Response) => {
  try {
    const { query, topK, category, localNumber, minScore } = req.body;

    if (!query) {
      return res.status(400).json({ error: "query is required" });
    }

    const results = await searchDocuments(query, {
      topK: topK || 5,
      category,
      localNumber: localNumber ? parseInt(localNumber) : undefined,
      minScore: minScore || 0.3,
    });

    res.json({
      results,
      formattedContext: formatRAGContext(results),
      totalResults: results.length,
    });
  } catch (error: any) {
    console.error("[RAG API] Search error:", error);
    res.status(500).json({ error: error.message || "Search failed" });
  }
});

/**
 * GET /api/rag/status
 * Get RAG system status (total docs, chunks, categories)
 */
ragRouter.get("/status", async (req: Request, res: Response) => {
  try {
    const status = await getRAGStatus();
    res.json(status);
  } catch (error: any) {
    console.error("[RAG API] Status error:", error);
    res.status(500).json({ error: error.message || "Failed to get status" });
  }
});

/**
 * POST /api/rag/init
 * Initialize RAG tables (run once on first setup)
 */
ragRouter.post("/init", async (req: Request, res: Response) => {
  try {
    await initRAGTables();
    res.json({ success: true, message: "RAG tables initialized" });
  } catch (error: any) {
    console.error("[RAG API] Init error:", error);
    res.status(500).json({ error: error.message || "Failed to initialize RAG tables" });
  }
});

export { ragRouter };
