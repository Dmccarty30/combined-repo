/**
 * Scraper Status — Per-local scrape health dashboard.
 * Shows last-scraped timestamps, site types, job call counts,
 * error messages, and manual refresh buttons for each local.
 * Design: Industrial Brutalism consistent with the rest of the app.
 */

import { useState, useMemo } from "react";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import {
  Activity, Search, X, ChevronDown, ExternalLink, RefreshCw,
  CheckCircle2, XCircle, Clock, Loader2, AlertTriangle,
  Zap, Filter, ArrowUpDown,
} from "lucide-react";
import { toast } from "sonner";

type SortField = "localNumber" | "status" | "jobCallsCount" | "scrapedAt" | "siteType";
type SortDir = "asc" | "desc";
type StatusFilter = "all" | "success" | "error" | "never";

export default function ScraperStatus() {
  const { isAuthenticated } = useAuth();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedState, setSelectedState] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [sortField, setSortField] = useState<SortField>("localNumber");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [scrapingLocal, setScrapingLocal] = useState<number | null>(null);

  // Fetch scrape status
  const { data: scrapeStatus, isLoading, refetch } = trpc.jobCalls.scrapeStatus.useQuery();
  const { data: lastRun } = trpc.jobCalls.lastRun.useQuery();

  // Scrape mutations
  const scrapeAll = trpc.jobCalls.scrapeAll.useMutation({
    onSuccess: (data) => {
      toast.success(`Scrape complete: ${data.totalSuccess}/${data.totalScraped} locals, ${data.totalJobCalls} job calls found`);
      refetch();
    },
    onError: (error) => toast.error(`Scrape failed: ${error.message}`),
  });

  const scrapeOne = trpc.jobCalls.scrapeOne.useMutation({
    onSuccess: (data) => {
      if (data.success) {
        toast.success(`Local #${scrapingLocal}: Found ${data.jobCallsFound} job calls (${data.siteType})`);
      } else {
        toast.error(`Local #${scrapingLocal}: ${data.error}`);
      }
      setScrapingLocal(null);
      refetch();
    },
    onError: (error) => {
      toast.error(`Scrape failed: ${error.message}`);
      setScrapingLocal(null);
    },
  });

  // Compute stats
  const stats = useMemo(() => {
    if (!scrapeStatus) return { total: 0, success: 0, error: 0, never: 0, totalJobs: 0 };
    return {
      total: scrapeStatus.length,
      success: scrapeStatus.filter(s => s.status === "success").length,
      error: scrapeStatus.filter(s => s.status === "error").length,
      never: scrapeStatus.filter(s => s.status === "never").length,
      totalJobs: scrapeStatus.reduce((sum, s) => sum + s.jobCallsCount, 0),
    };
  }, [scrapeStatus]);

  // Get unique states
  const states = useMemo(() => {
    if (!scrapeStatus) return [];
    const stateSet = new Set<string>();
    scrapeStatus.forEach(s => { if (s.state) stateSet.add(s.state); });
    return Array.from(stateSet).sort();
  }, [scrapeStatus]);

  // Filter and sort
  const filteredData = useMemo(() => {
    if (!scrapeStatus) return [];
    let result = [...scrapeStatus];

    // Search
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      result = result.filter(s =>
        s.localNumber.toString().includes(q) ||
        s.city.toLowerCase().includes(q) ||
        s.state.toLowerCase().includes(q) ||
        (s.siteType || "").toLowerCase().includes(q)
      );
    }

    // State filter
    if (selectedState) {
      result = result.filter(s => s.state === selectedState);
    }

    // Status filter
    if (statusFilter !== "all") {
      result = result.filter(s => s.status === statusFilter);
    }

    // Sort
    result.sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case "localNumber":
          cmp = a.localNumber - b.localNumber;
          break;
        case "status":
          cmp = a.status.localeCompare(b.status);
          break;
        case "jobCallsCount":
          cmp = a.jobCallsCount - b.jobCallsCount;
          break;
        case "scrapedAt":
          cmp = (a.scrapedAt || "").localeCompare(b.scrapedAt || "");
          break;
        case "siteType":
          cmp = (a.siteType || "").localeCompare(b.siteType || "");
          break;
      }
      return sortDir === "asc" ? cmp : -cmp;
    });

    return result;
  }, [scrapeStatus, searchQuery, selectedState, statusFilter, sortField, sortDir]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir(sortDir === "asc" ? "desc" : "asc");
    } else {
      setSortField(field);
      setSortDir(field === "jobCallsCount" || field === "scrapedAt" ? "desc" : "asc");
    }
  };

  const formatTimeAgo = (dateStr: string | null) => {
    if (!dateStr) return "Never";
    const diff = Date.now() - new Date(dateStr).getTime();
    const hours = Math.floor(diff / (1000 * 60 * 60));
    const minutes = Math.floor(diff / (1000 * 60));
    if (minutes < 1) return "Just now";
    if (minutes < 60) return `${minutes}m ago`;
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    return `${days}d ago`;
  };

  const formatDateTime = (dateStr: string | null) => {
    if (!dateStr) return "—";
    return new Date(dateStr).toLocaleString(undefined, {
      month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
    });
  };

  const statusBadge = (status: string) => {
    switch (status) {
      case "success":
        return (
          <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider bg-green-500/10 border border-green-500/30 text-green-400 px-1.5 py-0.5">
            <CheckCircle2 className="w-3 h-3" /> OK
          </span>
        );
      case "error":
        return (
          <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider bg-red-500/10 border border-red-500/30 text-red-400 px-1.5 py-0.5">
            <XCircle className="w-3 h-3" /> FAIL
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider bg-neutral-500/10 border border-neutral-500/30 text-amber-400/60 px-1.5 py-0.5">
            <Clock className="w-3 h-3" /> NEVER
          </span>
        );
    }
  };

  const siteTypeBadge = (siteType: string) => {
    const colors: Record<string, string> = {
      unionactive: "text-blue-400 bg-blue-500/10 border-blue-500/20",
      wordpress: "text-purple-400 bg-purple-500/10 border-purple-500/20",
      contractor_sections: "text-orange-400 bg-orange-500/10 border-orange-500/20",
      webflow_cards: "text-cyan-400 bg-cyan-500/10 border-cyan-500/20",
      table: "text-emerald-400 bg-emerald-500/10 border-emerald-500/20",
      generic: "text-amber-400/70 bg-neutral-500/10 border-neutral-500/20",
      unknown: "text-amber-400/50 bg-neutral-500/5 border-neutral-500/10",
    };
    const cls = colors[siteType] || colors.generic;
    return (
      <span className={`inline-flex text-[9px] uppercase tracking-wider border px-1.5 py-0.5 ${cls}`}
        style={{ fontFamily: "var(--font-mono)" }}
      >
        {siteType.replace(/_/g, " ")}
      </span>
    );
  };

  const SortHeader = ({ field, label, className = "" }: { field: SortField; label: string; className?: string }) => (
    <button
      onClick={() => toggleSort(field)}
      className={`flex items-center gap-1 text-[10px] uppercase tracking-widest hover:text-amber-400 transition-colors ${
        sortField === field ? "text-amber-400" : "text-amber-400/50"
      } ${className}`}
      style={{ fontFamily: "var(--font-mono)" }}
    >
      {label}
      <ArrowUpDown className="w-3 h-3" />
    </button>
  );

  return (
    <div className="min-h-screen bg-neutral-950">
      {/* Header */}
      <div className="bg-neutral-950 border-b border-amber-400/30 px-4 md:px-8 py-4">
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Activity className="w-5 h-5 text-amber-400" />
              <h1
                className="text-xl md:text-2xl text-white tracking-tight"
                style={{ fontFamily: "var(--font-display)" }}
              >
                SCRAPER STATUS
              </h1>
            </div>
            <p
              className="text-amber-400/60 text-xs"
              style={{ fontFamily: "var(--font-mono)" }}
            >
              PER-LOCAL SCRAPE HEALTH & DIAGNOSTICS
            </p>
          </div>

          {/* Quick Stats */}
          <div className="hidden md:flex items-center gap-4 text-xs" style={{ fontFamily: "var(--font-mono)" }}>
            <div className="text-center">
              <div className="text-amber-400 text-lg font-bold" style={{ fontFamily: "var(--font-display)" }}>
                {stats.total}
              </div>
              <div className="text-amber-400/50 uppercase tracking-widest text-[9px]">Total</div>
            </div>
            <div className="w-px h-8 bg-amber-400/10" />
            <div className="text-center">
              <div className="text-green-400 text-lg font-bold" style={{ fontFamily: "var(--font-display)" }}>
                {stats.success}
              </div>
              <div className="text-amber-400/50 uppercase tracking-widest text-[9px]">Success</div>
            </div>
            <div className="w-px h-8 bg-amber-400/10" />
            <div className="text-center">
              <div className="text-red-400 text-lg font-bold" style={{ fontFamily: "var(--font-display)" }}>
                {stats.error}
              </div>
              <div className="text-amber-400/50 uppercase tracking-widest text-[9px]">Failed</div>
            </div>
            <div className="w-px h-8 bg-amber-400/10" />
            <div className="text-center">
              <div className="text-amber-400/60 text-lg font-bold" style={{ fontFamily: "var(--font-display)" }}>
                {stats.never}
              </div>
              <div className="text-amber-400/50 uppercase tracking-widest text-[9px]">Never</div>
            </div>
            <div className="w-px h-8 bg-amber-400/10" />
            <div className="text-center">
              <div className="text-amber-400 text-lg font-bold" style={{ fontFamily: "var(--font-display)" }}>
                {stats.totalJobs}
              </div>
              <div className="text-amber-400/50 uppercase tracking-widest text-[9px]">Jobs</div>
            </div>
          </div>
        </div>
      </div>

      {/* Search & Controls Bar */}
      <div className="sticky top-11 z-40 bg-neutral-950/95 backdrop-blur-sm border-b border-amber-400/30">
        <div className="px-4 md:px-8 py-3">
          <div className="flex items-center gap-3 flex-wrap">
            {/* Search */}
            <div className="relative flex-1 min-w-[200px] max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-amber-400/50" />
              <input
                type="text"
                placeholder="Search Local #, city, state, or site type..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-neutral-900 border border-amber-400/30 text-white pl-10 pr-10 py-2 text-sm focus:border-amber-400/60 focus:outline-none transition-colors placeholder:text-neutral-700"
                style={{ fontFamily: "var(--font-mono)" }}
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-amber-400/50 hover:text-amber-400"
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
                className="appearance-none bg-neutral-900 border border-amber-400/30 text-white px-3 py-2 pr-8 text-sm focus:border-amber-400/60 focus:outline-none min-w-[140px]"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                <option value="">ALL STATES</option>
                {states.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
              <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-amber-400 pointer-events-none" />
            </div>

            {/* Status Filter */}
            <div className="flex items-center gap-0">
              {(["all", "success", "error", "never"] as StatusFilter[]).map((f) => (
                <button
                  key={f}
                  onClick={() => setStatusFilter(f)}
                  className={`px-2.5 py-2 text-[10px] uppercase tracking-wider border transition-colors ${
                    statusFilter === f
                      ? "bg-amber-400 text-black border-amber-400"
                      : "bg-neutral-900 text-amber-400/60 border-amber-400/30 hover:border-neutral-600 hover:text-amber-300"
                  }`}
                  style={{ fontFamily: "var(--font-mono)" }}
                >
                  {f === "all" ? `ALL (${stats.total})` :
                   f === "success" ? `OK (${stats.success})` :
                   f === "error" ? `FAIL (${stats.error})` :
                   `NEVER (${stats.never})`}
                </button>
              ))}
            </div>

            {/* Scrape All Button */}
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
              >
                <RefreshCw className={`w-3.5 h-3.5 ${scrapeAll.isPending ? "animate-spin" : ""}`} />
                <span className="hidden sm:inline uppercase tracking-wider" style={{ fontFamily: "var(--font-mono)" }}>
                  {scrapeAll.isPending ? "SCRAPING..." : "SCRAPE ALL"}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Scrape Progress Banner */}
      {scrapeAll.isPending && (
        <div className="mx-4 md:mx-8 mt-4 bg-amber-400/10 border border-amber-400/30 px-4 py-3 flex items-center gap-3">
          <Loader2 className="w-4 h-4 text-amber-400 animate-spin shrink-0" />
          <div>
            <p className="text-amber-400 text-xs uppercase tracking-wider" style={{ fontFamily: "var(--font-mono)" }}>
              Scraping {stats.total} job boards — this may take a few minutes...
            </p>
            <p className="text-amber-400/60 text-[10px] mt-0.5" style={{ fontFamily: "var(--font-mono)" }}>
              Each site is scraped with a 2-second delay to avoid rate limiting.
            </p>
          </div>
        </div>
      )}

      {/* Last Run Info */}
      {lastRun && (
        <div className="px-4 md:px-8 mt-4">
          <div className="flex items-center gap-4 text-[10px] text-amber-400/50" style={{ fontFamily: "var(--font-mono)" }}>
            <span>LAST BATCH: {formatDateTime(lastRun.lastRun)}</span>
            <span>•</span>
            <span>{lastRun.totalSuccess}/{lastRun.totalLocals} SUCCESSFUL</span>
            <span>•</span>
            <span>{lastRun.totalJobCalls} JOB CALLS FOUND</span>
          </div>
        </div>
      )}

      {/* Content */}
      <div className="px-4 md:px-8 py-4">
        {/* Loading State */}
        {isLoading && (
          <div className="flex items-center justify-center py-20">
            <div className="text-center">
              <Loader2 className="w-8 h-8 text-amber-400 animate-spin mx-auto mb-3" />
              <p className="text-amber-400/60 text-sm" style={{ fontFamily: "var(--font-mono)" }}>
                LOADING SCRAPER STATUS...
              </p>
            </div>
          </div>
        )}

        {/* Table */}
        {!isLoading && filteredData.length > 0 && (
          <>
            {/* Results count */}
            <div className="flex items-center justify-between mb-3">
              <span className="text-amber-400/50 text-[10px] uppercase tracking-widest" style={{ fontFamily: "var(--font-mono)" }}>
                {filteredData.length} locals
              </span>
            </div>

            {/* Table Header */}
            <div className="hidden md:grid grid-cols-[80px_1fr_100px_120px_80px_140px_1fr_60px] gap-2 items-center px-4 py-2 border-b border-amber-400/30 mb-1">
              <SortHeader field="localNumber" label="Local" />
              <span className="text-[10px] text-amber-400/50 uppercase tracking-widest" style={{ fontFamily: "var(--font-mono)" }}>Location</span>
              <SortHeader field="status" label="Status" />
              <SortHeader field="siteType" label="Site Type" />
              <SortHeader field="jobCallsCount" label="Jobs" />
              <SortHeader field="scrapedAt" label="Last Scraped" />
              <span className="text-[10px] text-amber-400/50 uppercase tracking-widest" style={{ fontFamily: "var(--font-mono)" }}>Error</span>
              <span className="text-[10px] text-amber-400/50 uppercase tracking-widest text-right" style={{ fontFamily: "var(--font-mono)" }}>Actions</span>
            </div>

            {/* Table Rows */}
            <div className="space-y-1">
              {filteredData.map((local) => (
                <div
                  key={local.localNumber}
                  className="border border-amber-400/30 bg-neutral-900/50 hover:bg-amber-400/10/50 transition-colors"
                >
                  {/* Desktop Row */}
                  <div className="hidden md:grid grid-cols-[80px_1fr_100px_120px_80px_140px_1fr_60px] gap-2 items-center px-4 py-2.5">
                    {/* Local Number */}
                    <span className="text-amber-400 font-bold" style={{ fontFamily: "var(--font-display)" }}>
                      #{local.localNumber}
                    </span>

                    {/* Location */}
                    <span className="text-white text-sm truncate" style={{ fontFamily: "var(--font-mono)" }}>
                      {local.city}, {local.state}
                    </span>

                    {/* Status */}
                    {statusBadge(local.status)}

                    {/* Site Type */}
                    {siteTypeBadge(local.siteType)}

                    {/* Job Count */}
                    <span className={`text-sm font-bold ${local.jobCallsCount > 0 ? "text-green-400" : "text-amber-400/50"}`}
                      style={{ fontFamily: "var(--font-mono)" }}
                    >
                      {local.jobCallsCount}
                    </span>

                    {/* Last Scraped */}
                    <span className="text-amber-400/60 text-xs" style={{ fontFamily: "var(--font-mono)" }}>
                      {formatTimeAgo(local.scrapedAt)}
                    </span>

                    {/* Error Message */}
                    <span className="text-red-400/70 text-[10px] truncate" style={{ fontFamily: "var(--font-mono)" }}
                      title={local.errorMessage || ""}
                    >
                      {local.errorMessage || "—"}
                    </span>

                    {/* Actions */}
                    <div className="flex items-center gap-1 justify-end">
                      <a
                        href={local.jobBoardUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1 text-amber-400/50 hover:text-amber-400 transition-colors"
                        title="Open job board"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                      {isAuthenticated && (
                        <button
                          onClick={() => {
                            setScrapingLocal(local.localNumber);
                            scrapeOne.mutate({ localNumber: local.localNumber, url: local.jobBoardUrl });
                          }}
                          disabled={scrapeOne.isPending && scrapingLocal === local.localNumber}
                          className="p-1 text-amber-400/50 hover:text-amber-400 transition-colors disabled:opacity-50"
                          title="Re-scrape this local"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${
                            scrapeOne.isPending && scrapingLocal === local.localNumber ? "animate-spin text-amber-400" : ""
                          }`} />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Mobile Row */}
                  <div className="md:hidden px-4 py-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="text-amber-400 font-bold" style={{ fontFamily: "var(--font-display)" }}>
                          #{local.localNumber}
                        </span>
                        <span className="text-white text-sm" style={{ fontFamily: "var(--font-mono)" }}>
                          {local.city}, {local.state}
                        </span>
                      </div>
                      {statusBadge(local.status)}
                    </div>
                    <div className="flex items-center gap-3 flex-wrap">
                      {siteTypeBadge(local.siteType)}
                      <span className={`text-xs ${local.jobCallsCount > 0 ? "text-green-400" : "text-amber-400/50"}`}
                        style={{ fontFamily: "var(--font-mono)" }}
                      >
                        {local.jobCallsCount} jobs
                      </span>
                      <span className="text-amber-400/50 text-xs" style={{ fontFamily: "var(--font-mono)" }}>
                        {formatTimeAgo(local.scrapedAt)}
                      </span>
                    </div>
                    {local.errorMessage && (
                      <p className="text-red-400/70 text-[10px]" style={{ fontFamily: "var(--font-mono)" }}>
                        {local.errorMessage}
                      </p>
                    )}
                    <div className="flex items-center gap-2">
                      <a
                        href={local.jobBoardUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1 text-[10px] text-amber-400/60 hover:text-amber-400 transition-colors"
                        style={{ fontFamily: "var(--font-mono)" }}
                      >
                        <ExternalLink className="w-3 h-3" /> BOARD
                      </a>
                      {isAuthenticated && (
                        <button
                          onClick={() => {
                            setScrapingLocal(local.localNumber);
                            scrapeOne.mutate({ localNumber: local.localNumber, url: local.jobBoardUrl });
                          }}
                          disabled={scrapeOne.isPending && scrapingLocal === local.localNumber}
                          className="flex items-center gap-1 text-[10px] text-amber-400/60 hover:text-amber-400 transition-colors"
                          style={{ fontFamily: "var(--font-mono)" }}
                        >
                          <RefreshCw className={`w-3 h-3 ${
                            scrapeOne.isPending && scrapingLocal === local.localNumber ? "animate-spin" : ""
                          }`} />
                          RE-SCRAPE
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {/* Empty State */}
        {!isLoading && filteredData.length === 0 && scrapeStatus && scrapeStatus.length > 0 && (
          <div className="flex items-center justify-center py-16">
            <div className="text-center">
              <Search className="w-8 h-8 text-neutral-700 mx-auto mb-3" />
              <p className="text-amber-400/60 text-sm" style={{ fontFamily: "var(--font-mono)" }}>
                No locals match your filters.
              </p>
            </div>
          </div>
        )}

        {!isLoading && (!scrapeStatus || scrapeStatus.length === 0) && (
          <div className="flex items-center justify-center py-20">
            <div className="text-center max-w-md">
              <Activity className="w-12 h-12 text-neutral-700 mx-auto mb-4" />
              <h2
                className="text-lg text-white mb-2"
                style={{ fontFamily: "var(--font-display)" }}
              >
                NO SCRAPE DATA
              </h2>
              <p className="text-amber-400/60 text-sm mb-6" style={{ fontFamily: "var(--font-mono)" }}>
                No locals with scrapeable job board URLs found. Add job board URLs to locals to enable scraping.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
