import { useState, useEffect } from "react";

interface Document {
  id: number;
  title: string;
  category: string;
  local_number: number | null;
  state: string | null;
  description: string | null;
  total_chunks: number;
  created_at: string;
  updated_at: string;
}

interface RAGStatus {
  totalDocuments: number;
  totalChunks: number;
  categories: Record<string, number>;
  embeddingModel: string;
}

const CATEGORIES = [
  { value: "cba", label: "CBA (Collective Bargaining Agreement)" },
  { value: "bylaws", label: "Bylaws" },
  { value: "safety", label: "Safety / Work Practices" },
  { value: "wage_schedule", label: "Wage Schedule" },
  { value: "procedure", label: "Procedure / Guide" },
  { value: "general", label: "General Knowledge" },
];

export default function AdminDocuments() {
  const [documents, setDocuments] = useState<Document[]>([]);
  const [status, setStatus] = useState<RAGStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [searching, setSearching] = useState(false);

  // Upload form state
  const [showUpload, setShowUpload] = useState(false);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("general");
  const [localNumber, setLocalNumber] = useState("");
  const [state, setState] = useState("");
  const [description, setDescription] = useState("");
  const [content, setContent] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    setLoading(true);
    try {
      const [docsRes, statusRes] = await Promise.all([
        fetch("/api/rag/documents"),
        fetch("/api/rag/status"),
      ]);
      const docsData = await docsRes.json();
      const statusData = await statusRes.json();
      setDocuments(docsData.documents || []);
      setStatus(statusData);
    } catch (err) {
      console.error("Failed to load RAG data:", err);
    }
    setLoading(false);
  }

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!title || !content) return;

    setUploading(true);
    try {
      const res = await fetch("/api/rag/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          content,
          category,
          localNumber: localNumber || undefined,
          state: state || undefined,
          description: description || undefined,
          sourceUrl: sourceUrl || undefined,
        }),
      });
      const data = await res.json();
      if (data.success) {
        alert(`Document uploaded! ID: ${data.documentId}`);
        setShowUpload(false);
        setTitle("");
        setContent("");
        setDescription("");
        setLocalNumber("");
        setState("");
        setSourceUrl("");
        loadData();
      } else {
        alert(`Upload failed: ${data.error}`);
      }
    } catch (err: any) {
      alert(`Upload error: ${err.message}`);
    }
    setUploading(false);
  }

  async function handleDelete(id: number, docTitle: string) {
    if (!confirm(`Delete "${docTitle}"? This cannot be undone.`)) return;
    try {
      await fetch(`/api/rag/documents/${id}`, { method: "DELETE" });
      loadData();
    } catch (err) {
      console.error("Delete failed:", err);
    }
  }

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!searchQuery) return;
    setSearching(true);
    try {
      const res = await fetch("/api/rag/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: searchQuery, topK: 5 }),
      });
      const data = await res.json();
      setSearchResults(data.results || []);
    } catch (err) {
      console.error("Search failed:", err);
    }
    setSearching(false);
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    // Read text content from file
    const text = await file.text();
    setContent(text);
    if (!title) setTitle(file.name.replace(/\.[^.]+$/, ""));
  }

  if (loading) {
    return (
      <div className="p-6 text-center text-amber-400/70">
        <div className="animate-spin w-8 h-8 border-2 border-cyan-500 border-t-transparent rounded-full mx-auto mb-4"></div>
        Loading RAG Document System...
      </div>
    );
  }

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-white">
            📄 SLLM Knowledge Base
          </h1>
          <p className="text-amber-400/70 text-sm mt-1">
            Upload and manage documents that SLLM uses to answer questions
            (CBAs, bylaws, safety manuals, etc.)
          </p>
        </div>
        <button
          onClick={() => setShowUpload(!showUpload)}
          className="px-4 py-2 bg-cyan-600 text-white rounded-lg hover:bg-cyan-500 transition font-medium"
        >
          {showUpload ? "✕ Close" : "+ Upload Document"}
        </button>
      </div>

      {/* Status Cards */}
      {status && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
          <div className="bg-gray-800 rounded-lg p-4 border border-gray-700">
            <div className="text-2xl font-bold text-cyan-400">
              {status.totalDocuments}
            </div>
            <div className="text-xs text-amber-400/70">Documents</div>
          </div>
          <div className="bg-gray-800 rounded-lg p-4 border border-gray-700">
            <div className="text-2xl font-bold text-green-400">
              {status.totalChunks}
            </div>
            <div className="text-xs text-amber-400/70">Searchable Chunks</div>
          </div>
          <div className="bg-gray-800 rounded-lg p-4 border border-gray-700">
            <div className="text-2xl font-bold text-yellow-400">
              {Object.keys(status.categories).length}
            </div>
            <div className="text-xs text-amber-400/70">Categories</div>
          </div>
          <div className="bg-gray-800 rounded-lg p-4 border border-gray-700">
            <div className="text-sm font-mono text-purple-400">
              {status.embeddingModel}
            </div>
            <div className="text-xs text-amber-400/70">Embedding Model</div>
          </div>
        </div>
      )}

      {/* Upload Form */}
      {showUpload && (
        <form
          onSubmit={handleUpload}
          className="bg-gray-800 rounded-lg p-6 mb-6 border border-gray-700"
        >
          <h2 className="text-lg font-bold text-white mb-4">
            Upload New Document
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
            <div>
              <label className="block text-sm text-amber-400/70 mb-1">
                Title *
              </label>
              <input
                type="text"
                value={title}
                onChange={e => setTitle(e.target.value)}
                className="w-full bg-gray-900 border border-gray-600 rounded px-3 py-2 text-white"
                placeholder="e.g., IBEW Local 134 CBA 2024-2027"
                required
              />
            </div>
            <div>
              <label className="block text-sm text-amber-400/70 mb-1">
                Category *
              </label>
              <select
                value={category}
                onChange={e => setCategory(e.target.value)}
                className="w-full bg-gray-900 border border-gray-600 rounded px-3 py-2 text-white"
              >
                {CATEGORIES.map(c => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm text-amber-400/70 mb-1">
                Local Number (optional)
              </label>
              <input
                type="number"
                value={localNumber}
                onChange={e => setLocalNumber(e.target.value)}
                className="w-full bg-gray-900 border border-gray-600 rounded px-3 py-2 text-white"
                placeholder="e.g., 134"
              />
            </div>
            <div>
              <label className="block text-sm text-amber-400/70 mb-1">
                State (optional)
              </label>
              <input
                type="text"
                value={state}
                onChange={e => setState(e.target.value)}
                className="w-full bg-gray-900 border border-gray-600 rounded px-3 py-2 text-white"
                placeholder="e.g., CA, WA, IL"
              />
            </div>
          </div>

          <div className="mb-4">
            <label className="block text-sm text-amber-400/70 mb-1">
              Description (optional)
            </label>
            <input
              type="text"
              value={description}
              onChange={e => setDescription(e.target.value)}
              className="w-full bg-gray-900 border border-gray-600 rounded px-3 py-2 text-white"
              placeholder="Brief description of what this document covers"
            />
          </div>

          <div className="mb-4">
            <label className="block text-sm text-amber-400/70 mb-1">
              Source URL (optional)
            </label>
            <input
              type="url"
              value={sourceUrl}
              onChange={e => setSourceUrl(e.target.value)}
              className="w-full bg-gray-900 border border-gray-600 rounded px-3 py-2 text-white"
              placeholder="https://ibew1245.com/..."
            />
          </div>

          <div className="mb-4">
            <label className="block text-sm text-amber-400/70 mb-1">
              Content * (paste text or upload a .txt/.md file)
            </label>
            <div className="mb-2">
              <input
                type="file"
                accept=".txt,.md,.csv"
                onChange={handleFileUpload}
                className="text-sm text-amber-400/70"
              />
            </div>
            <textarea
              value={content}
              onChange={e => setContent(e.target.value)}
              className="w-full bg-gray-900 border border-gray-600 rounded px-3 py-2 text-white h-48 font-mono text-sm"
              placeholder="Paste the full document text here, or upload a file above..."
              required
            />
            <div className="text-xs text-amber-400/60 mt-1">
              {content.length > 0
                ? `${content.length} characters, ~${Math.ceil(content.length / 1000)} chunks`
                : "No content yet"}
            </div>
          </div>

          <div className="flex gap-3">
            <button
              type="submit"
              disabled={uploading || !title || !content}
              className="px-6 py-2 bg-green-600 text-white rounded-lg hover:bg-green-500 disabled:opacity-50 disabled:cursor-not-allowed font-medium"
            >
              {uploading
                ? "Processing & Embedding..."
                : "Upload & Index Document"}
            </button>
            <button
              type="button"
              onClick={() => setShowUpload(false)}
              className="px-4 py-2 bg-gray-700 text-gray-300 rounded-lg hover:bg-gray-600"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Search Test */}
      <div className="bg-gray-800 rounded-lg p-4 mb-6 border border-gray-700">
        <h3 className="text-sm font-bold text-gray-300 mb-2">
          🔍 Test Document Search
        </h3>
        <form onSubmit={handleSearch} className="flex gap-2">
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="flex-1 bg-gray-900 border border-gray-600 rounded px-3 py-2 text-white text-sm"
            placeholder="Test a query... e.g., 'What are the gloving rules in Local 77?'"
          />
          <button
            type="submit"
            disabled={searching}
            className="px-4 py-2 bg-purple-600 text-white rounded text-sm hover:bg-purple-500 disabled:opacity-50"
          >
            {searching ? "..." : "Search"}
          </button>
        </form>
        {searchResults.length > 0 && (
          <div className="mt-3 space-y-2 max-h-64 overflow-y-auto">
            {searchResults.map((r, i) => (
              <div
                key={i}
                className="bg-gray-900 rounded p-3 border border-gray-700"
              >
                <div className="flex justify-between items-center mb-1">
                  <span className="text-xs font-bold text-cyan-400">
                    {r.documentTitle}
                  </span>
                  <span className="text-xs text-green-400">
                    {(r.score * 100).toFixed(0)}% match
                  </span>
                </div>
                <p className="text-xs text-gray-300 line-clamp-3">
                  {r.content.slice(0, 200)}...
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Document List */}
      <div className="space-y-3">
        <h3 className="text-lg font-bold text-white">
          All Documents ({documents.length})
        </h3>
        {documents.length === 0 ? (
          <div className="text-center text-amber-400/60 py-8">
            No documents uploaded yet. Click "Upload Document" to add CBAs,
            bylaws, or other IBEW materials.
          </div>
        ) : (
          documents.map(doc => (
            <div
              key={doc.id}
              className="bg-gray-800 rounded-lg p-4 border border-gray-700 flex items-center justify-between"
            >
              <div className="flex-1">
                <div className="flex items-center gap-2">
                  <h4 className="font-medium text-white">{doc.title}</h4>
                  <span className="text-xs px-2 py-0.5 bg-gray-700 rounded text-cyan-400">
                    {doc.category}
                  </span>
                  {doc.local_number && (
                    <span className="text-xs px-2 py-0.5 bg-gray-700 rounded text-yellow-400">
                      Local {doc.local_number}
                    </span>
                  )}
                  {doc.state && (
                    <span className="text-xs px-2 py-0.5 bg-gray-700 rounded text-green-400">
                      {doc.state}
                    </span>
                  )}
                </div>
                {doc.description && (
                  <p className="text-xs text-amber-400/70 mt-1">
                    {doc.description}
                  </p>
                )}
                <div className="text-xs text-amber-400/60 mt-1">
                  {doc.total_chunks} chunks • Added{" "}
                  {new Date(doc.created_at).toLocaleDateString()}
                </div>
              </div>
              <button
                onClick={() => handleDelete(doc.id, doc.title)}
                className="px-3 py-1 bg-red-900/50 text-red-400 rounded text-xs hover:bg-red-900 ml-4"
              >
                Delete
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
