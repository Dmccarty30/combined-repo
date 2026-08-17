/**
 * Jobs Available — Detailed view of ALL scraped job postings from IBEW local union job boards.
 * Shows individual job calls in a filterable, sortable table/card layout.
 * Design: Industrial Brutalism consistent with the rest of the app.
 */

import { useState, useMemo } from "react";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import {
  Zap, Search, X, ChevronDown, ExternalLink, RefreshCw,
  Briefcase, Clock, MapPin, Users, Filter, Loader2,
  ArrowUpDown, Calendar, Tag, Building,
} from "lucide-react";
import { toast } from "sonner";
import WatchButton from "@/components/WatchButton";

function formatDate(dateStr: string | null): string {
  if (!dateStr) return "—";
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  } catch {
    return dateStr;
  }
}

function formatTimeAgo(dateStr: string | null): string {
  if (!dateStr) return "never";
  try {
    const d = new Date(dateStr);
    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    const diffMin = Math.floor(diffMs / 60000);
    if (diffMin < 1) return "just now";
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    const diffDay = Math.floor(diffHr / 24);
    return `${diffDay}d ago`;
  } catch {
    return "unknown";
  }
}

type SortField = "local" | "date" | "title" | "state";
type SortDir = "asc" | "desc";

export default function JobsAvailable() {
  const { isAuthenticated } = useAuth();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedState, setSelectedState] = useState("");
  const [selectedLocal, setSelectedLocal] = useState("");
  const [selectedClassification, setSelectedClassification] = useState("");
  const [sortField, setSortField] = useState<SortField>("local");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [showFilters, setShowFilters] = useState(false);

  // Fetch all active job calls with local info
  const { data: jobCalls, isLoading, refetch: refetchCalls } = trpc.jobCalls.list.useQuery();
  const { data: summary } = trpc.jobCalls.summary.useQuery();
  const { data: lastRun } = trpc.jobCalls.lastRun.useQuery();

  // Scrape mutation
  const scrapeAll = trpc.jobCalls.scrapeAll.useMutation({
    onSuccess: (data) => {
      toast.success(`Scrape complete: ${data.totalSuccess}/${data.totalScraped} locals, ${data.totalJobCalls} job calls found`);
      refetchCalls();
    },
    onError: (error) => {
      toast.error(`Scrape failed: ${error.message}`);
    },
  });

  // Enrich job calls with local info from summary
  const enrichedCalls = useMemo(() => {
    if (!jobCalls || !summary) return [];
    const summaryMap = new Map(summary.map((s: any) => [s.localNumber, s]));
    return jobCalls.map((call: any) => {
      const localInfo = summaryMap.get(call.localNumber);
      return {
        ...call,
        city: localInfo?.city || "",
        state: localInfo?.state || "",
      };
    });
  }, [jobCalls, summary]);

  // Extract unique filter values
  const states = useMemo(() => {
    const s = new Set<string>();
    enrichedCalls.forEach((c: any) => { if (c.state) s.add(c.state); });
    return Array.from(s).sort();
  }, [enrichedCalls]);

  const locals = useMemo(() => {
    const m = new Map<number, string>();
    enrichedCalls.forEach((c: any) => {
      if (!m.has(c.localNumber)) m.set(c.localNumber, c.city || "");
    });
    return Array.from(m.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([num, city]) => ({ num, city }));
  }, [enrichedCalls]);

  const classifications = useMemo(() => {
    const s = new Set<string>();
    enrichedCalls.forEach((c: any) => { if (c.classification) s.add(c.classification); });
    return Array.from(s).sort();
  }, [enrichedCalls]);

  // Filter
  const filtered = useMemo(() => {
    let result = enrichedCalls;

    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      result = result.filter((c: any) =>
        c.title?.toLowerCase().includes(q) ||
        c.description?.toLowerCase().includes(q) ||
        c.localNumber?.toString().includes(q) ||
        c.city?.toLowerCase().includes(q) ||
        c.state?.toLowerCase().includes(q) ||
        c.classification?.toLowerCase().includes(q)
      );
    }

    if (selectedState) {
      result = result.filter((c: any) => c.state === selectedState);
    }

    if (selectedLocal) {
      result = result.filter((c: any) => c.localNumber === parseInt(selectedLocal));
    }

    if (selectedClassification) {
      result = result.filter((c: any) => c.classification === selectedClassification);
    }

    return result;
  }, [enrichedCalls, searchQuery, selectedState, selectedLocal, selectedClassification]);

  // Sort
  const sorted = useMemo(() => {
    const arr = [...filtered];
    arr.sort((a: any, b: any) => {
      let cmp = 0;
      switch (sortField) {
        case "local":
          cmp = a.localNumber - b.localNumber;
          break;
        case "date":
          cmp = (a.datePosted || "").localeCompare(b.datePosted || "");
          break;
        case "title":
          cmp = (a.title || "").localeCompare(b.title || "");
          break;
        case "state":
          cmp = (a.state || "").localeCompare(b.state || "");
          break;
      }
      return sortDir === "desc" ? -cmp : cmp;
    });
    return arr;
  }, [filtered, sortField, sortDir]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir(sortDir === "asc" ? "desc" : "asc");
    } else {
      setSortField(field);
      setSortDir("asc");
    }
  };

  const totalCalls = enrichedCalls.length;
  const totalLocals = new Set(enrichedCalls.map((c: any) => c.localNumber)).size;
  const activeFilters = [selectedState, selectedLocal, selectedClassification].filter(Boolean).length;

  return (
    <div className="min-h-screen bg-neutral-950">
      {/* Header */}
      <div className="relative h-[120px] md:h-[140px] overflow-hidden bg-gradient-to-b from-green-950/30 to-neutral-950">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-green-900/20 via-transparent to-transparent" />
        <div className="relative z-10 h-full flex flex-col justify-end px-4 md:px-8 pb-4">
          <div className="flex items-end justify-between">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <Briefcase className="w-6 h-6 text-green-400" />
                <h1
                  className="text-2xl md:text-3xl text-white tracking-tight"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  JOBS AVAILABLE
                </h1>
              </div>
              <p
                className="text-amber-400/60 text-xs"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                ALL SCRAPED JOB POSTINGS FROM IBEW LOCAL UNION JOB BOARDS
              </p>
            </div>

            {/* Quick Stats */}
            <div className="hidden md:flex items-center gap-4 text-xs" style={{ fontFamily: "var(--font-mono)" }}>
              <div className="text-center">
                <div className="text-green-400 text-lg font-bold" style={{ fontFamily: "var(--font-display)" }}>
                  {totalCalls}
                </div>
                <div className="text-amber-400/50 uppercase tracking-widest text-[9px]">Jobs</div>
              </div>
              <div className="w-px h-8 bg-amber-400/10" />
              <div className="text-center">
                <div className="text-green-400 text-lg font-bold" style={{ fontFamily: "var(--font-display)" }}>
                  {totalLocals}
                </div>
                <div className="text-amber-400/50 uppercase tracking-widest text-[9px]">Locals</div>
              </div>
              <div className="w-px h-8 bg-amber-400/10" />
              <div className="text-center">
                <div className="text-amber-400/70 text-xs" style={{ fontFamily: "var(--font-mono)" }}>
                  {formatTimeAgo(lastRun?.lastRun || null)}
                </div>
                <div className="text-amber-400/50 uppercase tracking-widest text-[9px]">Updated</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="sticky top-11 z-40 bg-neutral-950/95 backdrop-blur-sm border-b border-amber-400/30">
        <div className="px-4 md:px-8 py-3">
          <div className="flex items-center gap-3">
            {/* Search */}
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-amber-400/50" />
              <input
                type="text"
                placeholder="Search jobs, locals, cities..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-neutral-900 border border-amber-400/30 text-white pl-10 pr-10 py-2 text-sm focus:border-green-400/60 focus:outline-none transition-colors placeholder:text-neutral-700"
                style={{ fontFamily: "var(--font-mono)" }}
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-amber-400/50 hover:text-green-400"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* State Dropdown */}
            <div className="relative hidden sm:block">
              <select
                value={selectedState}
                onChange={(e) => setSelectedState(e.target.value)}
                className="appearance-none bg-neutral-900 border border-amber-400/30 text-white px-3 py-2 pr-8 text-sm focus:border-green-400/60 focus:outline-none min-w-[140px]"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                <option value="">ALL STATES</option>
                {states.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
              <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-amber-400 pointer-events-none" />
            </div>

            {/* Filter Toggle */}
            <button
              onClick={() => setShowFilters(!showFilters)}
              className={`flex items-center gap-1.5 px-3 py-2 border text-xs transition-colors ${
                showFilters || activeFilters > 0
                  ? "bg-green-400 text-black border-green-400"
                  : "bg-neutral-900 text-amber-400/70 border-amber-400/30 hover:border-neutral-600"
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span className="hidden sm:inline uppercase tracking-wider">Filters</span>
              {activeFilters > 0 && (
                <span className="text-[10px] bg-black/20 px-1 rounded">{activeFilters}</span>
              )}
            </button>

            {/* Scrape Button */}
            {isAuthenticated && (
              <button
                onClick={() => {
                  if (scrapeAll.isPending) return;
                  scrapeAll.mutate();
                }}
                disabled={scrapeAll.isPending}
                className={`flex items-center gap-1.5 px-3 py-2 border text-xs transition-colors ${
                  scrapeAll.isPending
                    ? "bg-amber-400/20 text-amber-400 border-amber-400/40 cursor-wait"
                    : "bg-neutral-900 text-amber-400 border-amber-400/30 hover:bg-amber-400/10"
                }`}
                title="Scrape all job boards now"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${scrapeAll.isPending ? "animate-spin" : ""}`} />
                <span className="hidden sm:inline uppercase tracking-wider" style={{ fontFamily: "var(--font-mono)" }}>
                  {scrapeAll.isPending ? "SCRAPING..." : "SCRAPE ALL"}
                </span>
              </button>
            )}
          </div>

          {/* Expanded Filters */}
          {showFilters && (
            <div className="mt-3 pt-3 border-t border-amber-400/30 flex flex-wrap items-center gap-3">
              {/* Local Dropdown */}
              <div className="relative">
                <select
                  value={selectedLocal}
                  onChange={(e) => setSelectedLocal(e.target.value)}
                  className="appearance-none bg-neutral-900 border border-amber-400/30 text-white px-3 py-1.5 pr-8 text-xs focus:border-green-400/60 focus:outline-none min-w-[160px]"
                  style={{ fontFamily: "var(--font-mono)" }}
                >
                  <option value="">ALL LOCALS</option>
                  {locals.map((l) => (
                    <option key={l.num} value={l.num}>#{l.num} — {l.city}</option>
                  ))}
                </select>
                <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3 h-3 text-amber-400 pointer-events-none" />
              </div>

              {/* Classification Dropdown */}
              <div className="relative">
                <select
                  value={selectedClassification}
                  onChange={(e) => setSelectedClassification(e.target.value)}
                  className="appearance-none bg-neutral-900 border border-amber-400/30 text-white px-3 py-1.5 pr-8 text-xs focus:border-green-400/60 focus:outline-none min-w-[160px]"
                  style={{ fontFamily: "var(--font-mono)" }}
                >
                  <option value="">ALL CLASSIFICATIONS</option>
                  {classifications.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3 h-3 text-amber-400 pointer-events-none" />
              </div>

              {/* Mobile State Dropdown */}
              <div className="relative sm:hidden">
                <select
                  value={selectedState}
                  onChange={(e) => setSelectedState(e.target.value)}
                  className="appearance-none bg-neutral-900 border border-amber-400/30 text-white px-3 py-1.5 pr-8 text-xs focus:border-green-400/60 focus:outline-none min-w-[140px]"
                  style={{ fontFamily: "var(--font-mono)" }}
                >
                  <option value="">ALL STATES</option>
                  {states.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3 h-3 text-amber-400 pointer-events-none" />
              </div>

              {/* Clear Filters */}
              {activeFilters > 0 && (
                <button
                  onClick={() => {
                    setSelectedState("");
                    setSelectedLocal("");
                    setSelectedClassification("");
                  }}
                  className="text-[10px] text-amber-400/60 hover:text-green-400 uppercase tracking-widest transition-colors"
                >
                  Clear All
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Content */}
      <div className="px-4 md:px-8 py-4">
        {/* Loading */}
        {isLoading && (
          <div className="flex items-center justify-center py-20">
            <div className="text-center">
              <div className="w-8 h-8 border-2 border-green-400/30 border-t-green-400 rounded-full animate-spin mx-auto mb-4" />
              <p className="text-amber-400/60 text-xs uppercase tracking-widest" style={{ fontFamily: "var(--font-mono)" }}>
                Loading job postings...
              </p>
            </div>
          </div>
        )}

        {/* Empty State */}
        {!isLoading && sorted.length === 0 && (
          <div className="flex items-center justify-center py-20">
            <div className="text-center">
              <Briefcase className="w-12 h-12 text-neutral-800 mx-auto mb-4" />
              <h2 className="text-xl text-white mb-2" style={{ fontFamily: "var(--font-display)" }}>
                {enrichedCalls.length === 0 ? "NO JOBS SCRAPED YET" : "NO MATCHING JOBS"}
              </h2>
              <p className="text-amber-400/60 text-sm" style={{ fontFamily: "var(--font-mono)" }}>
                {enrichedCalls.length === 0
                  ? "Go to the Job Calls page and run a scrape to populate job listings."
                  : "Try adjusting your search or filters."}
              </p>
            </div>
          </div>
        )}

        {/* Results Count & Sort */}
        {!isLoading && sorted.length > 0 && (
          <>
            <div className="flex items-center justify-between mb-3">
              <span className="text-amber-400/50 text-[10px] uppercase tracking-widest" style={{ fontFamily: "var(--font-mono)" }}>
                {sorted.length} of {totalCalls} jobs
                {activeFilters > 0 && ` (${activeFilters} filter${activeFilters > 1 ? "s" : ""} active)`}
              </span>
              <div className="flex items-center gap-1">
                <span className="text-neutral-700 text-[10px] uppercase tracking-widest mr-2" style={{ fontFamily: "var(--font-mono)" }}>
                  Sort:
                </span>
                {(["local", "state", "date", "title"] as SortField[]).map((field) => (
                  <button
                    key={field}
                    onClick={() => toggleSort(field)}
                    className={`px-2 py-1 text-[10px] uppercase tracking-wider border transition-colors ${
                      sortField === field
                        ? "bg-green-400/10 text-green-400 border-green-400/40"
                        : "bg-neutral-900 text-amber-400/50 border-amber-400/30 hover:border-neutral-600 hover:text-amber-400/70"
                    }`}
                    style={{ fontFamily: "var(--font-mono)" }}
                  >
                    {field}
                    {sortField === field && (
                      <span className="ml-1">{sortDir === "asc" ? "↑" : "↓"}</span>
                    )}
                  </button>
                ))}
              </div>
            </div>

            {/* Job Cards */}
            <div className="space-y-1">
              {sorted.map((job: any, idx: number) => (
                <div
                  key={job.id || idx}
                  className="border border-amber-400/30 bg-neutral-900/50 hover:border-amber-400/30 transition-colors"
                >
                  <div className="flex items-stretch">
                    {/* Local Number */}
                    <div
                      className="flex flex-col items-center justify-center px-3 min-w-[72px] shrink-0 bg-neutral-900 border-r border-amber-400/30"
                    >
                      <span
                        className="text-green-400 text-lg font-bold"
                        style={{ fontFamily: "var(--font-display)" }}
                      >
                        #{job.localNumber}
                      </span>
                      <span className="text-amber-400/50 text-[9px] uppercase tracking-widest">
                        {job.state || ""}
                      </span>
                    </div>

                    {/* Job Details */}
                    <div className="flex-1 px-4 py-3 min-w-0">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          {/* Title */}
                          <h3
                            className="text-sm text-white font-medium leading-tight"
                            style={{ fontFamily: "var(--font-mono)" }}
                          >
                            {job.title || "Job Posting"}
                          </h3>

                          {/* Meta Row */}
                          <div className="flex items-center gap-3 mt-1.5 flex-wrap">
                            {job.city && (
                              <span className="flex items-center gap-1 text-[10px] text-amber-400/60">
                                <MapPin className="w-3 h-3" />
                                {job.city}{job.state ? `, ${job.state}` : ""}
                              </span>
                            )}
                            {job.classification && job.classification !== "Outside Line" && (
                              <span className="flex items-center gap-1 text-[10px] text-amber-400/60">
                                <Tag className="w-3 h-3" />
                                {job.classification}
                              </span>
                            )}
                            {job.datePosted && (
                              <span className="flex items-center gap-1 text-[10px] text-amber-400/60">
                                <Calendar className="w-3 h-3" />
                                {formatDate(job.datePosted)}
                              </span>
                            )}
                            <span className="flex items-center gap-1 text-[10px] text-amber-400/50">
                              <Clock className="w-3 h-3" />
                              {formatTimeAgo(job.scrapedAt)}
                            </span>
                          </div>

                          {/* Description */}
                          {job.description && job.description !== job.title && (
                            <p
                              className="text-xs text-amber-400/70 mt-2 line-clamp-2 leading-relaxed"
                              style={{ fontFamily: "var(--font-mono)" }}
                            >
                              {job.description}
                            </p>
                          )}
                        </div>

                        {/* Actions */}
                        <div className="flex items-center gap-1.5 shrink-0">
                          <WatchButton localNumber={job.localNumber} compact />
                          {job.sourceUrl && (
                            <a
                              href={job.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center gap-1 px-2 py-1 text-[10px] uppercase tracking-wider bg-green-500/10 text-green-400 border border-green-500/30 hover:bg-green-500 hover:text-black transition-colors"
                              title="View on job board"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span className="hidden sm:inline">Source</span>
                            </a>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
