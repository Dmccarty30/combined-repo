/*
 * Design: Industrial Brutalism with Utility-First Aesthetics
 * PURPOSE: Journeyman lineman tool for managing out-of-work book signing
 * across IBEW local union halls, checking job boards, and tracking resign dates.
 *
 * Layout: Compact hero → sticky search/filter bar → local hall listing with
 * expandable detail panels. Priority fields: Book Sign Req, Sign Book 2,
 * Job Board/Line, Resign Dates.
 */

import { useState, useMemo, useRef, useEffect } from "react";
import {
  Search,
  Filter,
  X,
  Zap,
  ChevronDown,
  Briefcase,
  BookOpen,
  Calendar,
  Phone,
  List,
} from "lucide-react";
import { useLocalsData, type LocalData } from "@/hooks/useLocalsData";
import LocalRow from "@/components/LocalRow";
import LocalDetailPanel from "@/components/LocalDetailPanel";

const HERO_IMAGE = "/images/hero-powerlines.jpg";

type ViewMode = "all" | "jobs" | "book2";

export default function Home() {
  const { data, loading, error, states } = useLocalsData();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedState, setSelectedState] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [filterBookSign, setFilterBookSign] = useState("");
  const [filterHasJobLine, setFilterHasJobLine] = useState(false);
  const [filterHasJobBoard, setFilterHasJobBoard] = useState(false);
  const [selectedLocal, setSelectedLocal] = useState<number | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>("all");
  const detailRef = useRef<HTMLDivElement>(null);

  // Scroll to detail panel when a local is selected
  useEffect(() => {
    if (selectedLocal !== null && detailRef.current) {
      detailRef.current.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    }
  }, [selectedLocal]);

  const bookSignOptions = useMemo(() => {
    const options = new Set<string>();
    data.forEach(d => {
      if (d.bookSignReq) {
        const val = d.bookSignReq.toUpperCase();
        if (val.includes("IN PERSON")) options.add("IN PERSON");
        if (val.includes("ONLINE")) options.add("ONLINE");
        if (val.includes("PHONE")) options.add("PHONE");
        if (val.includes("LOI")) options.add("LOI");
        if (val.includes("EMAIL")) options.add("EMAIL");
        if (val.includes("MEMBER LOGIN")) options.add("MEMBER LOGIN");
        if (val.includes("UNION")) options.add("UNIONWORX");
      }
    });
    return Array.from(options).sort();
  }, [data]);

  // Stats
  const stats = useMemo(() => {
    const withJobs = data.filter(d => d.jobBoard || d.jobLine).length;
    const withResign = data.filter(d => d.resignDates).length;
    const withBook2 = data.filter(d => d.signBook2).length;
    return { total: data.length, withJobs, withResign, withBook2 };
  }, [data]);

  const filteredData = useMemo(() => {
    let result = data;

    // View mode filters
    if (viewMode === "jobs") {
      result = result.filter(d => d.jobBoard || d.jobLine);
    } else if (viewMode === "book2") {
      result = result.filter(d => d.signBook2);
    }

    // Search
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      result = result.filter(
        d =>
          d.localNumber.toString().includes(q) ||
          d.city.toLowerCase().includes(q) ||
          d.state.toLowerCase().includes(q)
      );
    }

    // State filter
    if (selectedState) {
      result = result.filter(d => d.state === selectedState);
    }

    // Book sign filter
    if (filterBookSign) {
      result = result.filter(d =>
        d.bookSignReq.toUpperCase().includes(filterBookSign)
      );
    }

    // Job line filter
    if (filterHasJobLine) {
      result = result.filter(d => d.jobLine !== "");
    }

    // Job board filter
    if (filterHasJobBoard) {
      result = result.filter(
        d =>
          d.jobBoard &&
          (d.jobBoard.startsWith("http") || d.jobBoard.startsWith("www."))
      );
    }

    return result;
  }, [
    data,
    searchQuery,
    selectedState,
    filterBookSign,
    filterHasJobLine,
    filterHasJobBoard,
    viewMode,
  ]);

  const selectedLocalData = useMemo(
    () => data.find(d => d.localNumber === selectedLocal) || null,
    [data, selectedLocal]
  );

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-neutral-950">
        <div className="text-center">
          <Zap className="w-12 h-12 text-amber-400 mx-auto mb-4" />
          <h1
            className="text-2xl text-white mb-2"
            style={{ fontFamily: "var(--font-display)" }}
          >
            Error Loading Data
          </h1>
          <p className="text-amber-400/60">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-neutral-950">
      {/* Compact Hero */}
      <div className="relative h-[160px] md:h-[200px] overflow-hidden">
        <img
          src={HERO_IMAGE}
          alt="Power lines at sunset"
          className="absolute inset-0 w-full h-full object-cover opacity-30"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-transparent to-neutral-950" />
        <div className="relative z-10 h-full flex flex-col justify-end px-4 md:px-8 pb-4">
          <div className="flex items-end justify-between">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <Zap className="w-6 h-6 text-amber-400" />
                <h1
                  className="text-2xl md:text-4xl text-white tracking-tight"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  TRAMP GUIDE
                </h1>
              </div>
              <p
                className="text-amber-400/60 text-xs md:text-sm"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                IBEW L.U. DIRECTORY — BOOK SIGNING & JOB BOARD REFERENCE
              </p>
            </div>
            {/* Quick Stats */}
            {!loading && (
              <div
                className="hidden md:flex items-center gap-4 text-xs"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                <div className="text-center">
                  <div
                    className="text-amber-400 text-lg font-bold"
                    style={{ fontFamily: "var(--font-display)" }}
                  >
                    {stats.total}
                  </div>
                  <div className="text-amber-400/50 uppercase tracking-widest text-[9px]">
                    Locals
                  </div>
                </div>
                <div className="w-px h-8 bg-amber-400/10" />
                <div className="text-center">
                  <div
                    className="text-amber-400 text-lg font-bold"
                    style={{ fontFamily: "var(--font-display)" }}
                  >
                    {stats.withJobs}
                  </div>
                  <div className="text-amber-400/50 uppercase tracking-widest text-[9px]">
                    Job Boards
                  </div>
                </div>
                <div className="w-px h-8 bg-amber-400/10" />
                <div className="text-center">
                  <div
                    className="text-amber-400 text-lg font-bold"
                    style={{ fontFamily: "var(--font-display)" }}
                  >
                    {stats.withBook2}
                  </div>
                  <div className="text-amber-400/50 uppercase tracking-widest text-[9px]">
                    Book 2 Info
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* View Mode Tabs */}
      <div className="bg-neutral-950 border-b border-amber-400/30 px-4 md:px-8">
        <div className="flex items-center gap-0">
          <button
            onClick={() => {
              setViewMode("all");
              setSelectedLocal(null);
            }}
            className={`flex items-center gap-2 px-4 py-3 text-xs uppercase tracking-widest border-b-2 transition-colors ${
              viewMode === "all"
                ? "border-amber-400 text-black bg-amber-400 font-bold"
                : "border-transparent text-amber-400/50 hover:text-amber-300"
            }`}
          >
            <List className="w-3.5 h-3.5" />
            All Locals
          </button>
          <button
            onClick={() => {
              setViewMode("jobs");
              setSelectedLocal(null);
            }}
            className={`flex items-center gap-2 px-4 py-3 text-xs uppercase tracking-widest border-b-2 transition-colors ${
              viewMode === "jobs"
                ? "border-amber-400 text-black bg-amber-400 font-bold"
                : "border-transparent text-amber-400/50 hover:text-amber-300"
            }`}
          >
            <Briefcase className="w-3.5 h-3.5" />
            Job Boards
            <span className="text-[10px] bg-amber-400/10 px-1.5 py-0.5 text-amber-400/70">
              {stats.withJobs}
            </span>
          </button>
          <button
            onClick={() => {
              setViewMode("book2");
              setSelectedLocal(null);
            }}
            className={`flex items-center gap-2 px-4 py-3 text-xs uppercase tracking-widest border-b-2 transition-colors ${
              viewMode === "book2"
                ? "border-amber-400 text-black bg-amber-400 font-bold"
                : "border-transparent text-amber-400/50 hover:text-amber-300"
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            Sign Book 2
            <span className="text-[10px] bg-amber-400/10 px-1.5 py-0.5 text-amber-400/70">
              {stats.withBook2}
            </span>
          </button>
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
                placeholder="Search Local #, city, or state..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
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
                onChange={e => setSelectedState(e.target.value)}
                className="appearance-none bg-neutral-900 border border-amber-400/30 text-white px-3 py-2 pr-8 text-sm focus:border-amber-400/60 focus:outline-none min-w-[160px]"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                <option value="">ALL STATES</option>
                {states.map(s => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-amber-400 pointer-events-none" />
            </div>

            {/* Filter Toggle */}
            <button
              onClick={() => setShowFilters(!showFilters)}
              className={`flex items-center gap-1.5 px-3 py-2 border text-xs transition-colors ${
                showFilters ||
                filterBookSign ||
                filterHasJobLine ||
                filterHasJobBoard
                  ? "bg-amber-400 text-black border-amber-400"
                  : "bg-neutral-900 text-amber-400/70 border-amber-400/30 hover:border-neutral-600"
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span className="hidden sm:inline uppercase tracking-wider">
                Filters
              </span>
            </button>
          </div>

          {/* Expanded Filters */}
          {showFilters && (
            <div className="mt-3 pt-3 border-t border-amber-400/30 space-y-3">
              {/* Mobile state */}
              <div className="sm:hidden">
                <div className="relative">
                  <select
                    value={selectedState}
                    onChange={e => setSelectedState(e.target.value)}
                    className="appearance-none w-full bg-neutral-900 border border-amber-400/30 text-white px-3 py-2 pr-8 text-sm focus:border-amber-400/60 focus:outline-none"
                    style={{ fontFamily: "var(--font-mono)" }}
                  >
                    <option value="">ALL STATES</option>
                    {states.map(s => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-amber-400 pointer-events-none" />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] text-amber-400/50 uppercase tracking-widest mr-1">
                  Book Sign:
                </span>
                {bookSignOptions.map(opt => (
                  <button
                    key={opt}
                    onClick={() =>
                      setFilterBookSign(filterBookSign === opt ? "" : opt)
                    }
                    className={`px-2.5 py-1 text-[10px] uppercase tracking-wider border transition-colors ${
                      filterBookSign === opt
                        ? "bg-amber-400 text-black border-amber-400"
                        : "bg-neutral-900 text-amber-400/60 border-amber-400/30 hover:border-neutral-600 hover:text-amber-300"
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] text-amber-400/50 uppercase tracking-widest mr-1">
                  Quick:
                </span>
                <button
                  onClick={() => setFilterHasJobBoard(!filterHasJobBoard)}
                  className={`px-2.5 py-1 text-[10px] uppercase tracking-wider border transition-colors ${
                    filterHasJobBoard
                      ? "bg-amber-400 text-black border-amber-400"
                      : "bg-neutral-900 text-amber-400/60 border-amber-400/30 hover:border-neutral-600 hover:text-amber-300"
                  }`}
                >
                  Has Job Board Link
                </button>
                <button
                  onClick={() => setFilterHasJobLine(!filterHasJobLine)}
                  className={`px-2.5 py-1 text-[10px] uppercase tracking-wider border transition-colors ${
                    filterHasJobLine
                      ? "bg-amber-400 text-black border-amber-400"
                      : "bg-neutral-900 text-amber-400/60 border-amber-400/30 hover:border-neutral-600 hover:text-amber-300"
                  }`}
                >
                  Has Job Line
                </button>

                {(selectedState ||
                  filterBookSign ||
                  filterHasJobLine ||
                  filterHasJobBoard) && (
                  <button
                    onClick={() => {
                      setSelectedState("");
                      setFilterBookSign("");
                      setFilterHasJobLine(false);
                      setFilterHasJobBoard(false);
                    }}
                    className="px-2.5 py-1 text-[10px] uppercase tracking-wider text-red-400 border border-red-400/30 hover:bg-red-400/10 transition-colors ml-2"
                  >
                    Clear All
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Results count */}
        <div className="px-4 md:px-8 py-1.5 bg-neutral-900/50 border-t border-neutral-900 flex items-center justify-between">
          <span
            className="text-[10px] text-amber-400/50 uppercase tracking-widest"
            style={{ fontFamily: "var(--font-mono)" }}
          >
            {loading
              ? "Loading..."
              : `${filteredData.length} local${filteredData.length !== 1 ? "s" : ""}`}
          </span>
          <div
            className="hidden md:flex items-center gap-4 text-[10px] text-neutral-700 uppercase tracking-widest"
            style={{ fontFamily: "var(--font-mono)" }}
          >
            <span>Click a row to view full details</span>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="px-4 md:px-8 py-3">
        {loading ? (
          <div className="space-y-1">
            {Array.from({ length: 10 }).map((_, i) => (
              <div
                key={i}
                className="h-14 bg-neutral-900 border border-amber-400/30 animate-pulse"
              />
            ))}
          </div>
        ) : filteredData.length === 0 ? (
          <div className="text-center py-20">
            <Zap className="w-10 h-10 text-neutral-800 mx-auto mb-3" />
            <h2
              className="text-lg text-amber-400/50 mb-1"
              style={{ fontFamily: "var(--font-display)" }}
            >
              No Locals Found
            </h2>
            <p
              className="text-neutral-700 text-xs"
              style={{ fontFamily: "var(--font-mono)" }}
            >
              Adjust your search or filters
            </p>
          </div>
        ) : (
          <div className="space-y-1">
            {filteredData.map(local => (
              <div key={local.localNumber}>
                <LocalRow
                  local={local}
                  isSelected={selectedLocal === local.localNumber}
                  onSelect={() =>
                    setSelectedLocal(
                      selectedLocal === local.localNumber
                        ? null
                        : local.localNumber
                    )
                  }
                />
                {selectedLocal === local.localNumber && selectedLocalData && (
                  <div ref={detailRef} className="mt-0">
                    <LocalDetailPanel
                      local={selectedLocalData}
                      onClose={() => setSelectedLocal(null)}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="border-t border-amber-400/30 mt-8 px-4 md:px-8 py-4">
        <div className="flex flex-col md:flex-row items-center justify-between gap-2">
          <p
            className="text-[10px] text-neutral-700 uppercase tracking-widest"
            style={{ fontFamily: "var(--font-mono)" }}
          >
            TRAMP GUIDE — IBEW L.U. DIRECTORY
          </p>
          <p
            className="text-[10px] text-neutral-800"
            style={{ fontFamily: "var(--font-mono)" }}
          >
            All information found through means of public access
          </p>
        </div>
      </div>
    </div>
  );
}
