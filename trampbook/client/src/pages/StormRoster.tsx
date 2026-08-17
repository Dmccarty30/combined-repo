/*
 * Design: Industrial Brutalism - Storm Roster Page
 * PURPOSE: Display storm roster signup links with integrated contact info
 * so linemen can quickly sign up for storm work across multiple contractors.
 *
 * Two sections:
 * 1. Storm Roster - unified list with signup links + contact info per company
 * 2. Submit Storm Link - quick form to add new storm roster URLs to 24/7 monitor
 */

import { useState, useEffect, useMemo } from "react";
import {
  Zap,
  CloudLightning,
  ExternalLink,
  Phone,
  Mail,
  Search,
  X,
  Building2,
  ClipboardList,
  PlusCircle,
  CheckCircle,
  AlertCircle,
  Link2,
  Send,
  Activity,
  MessageSquare,
} from "lucide-react";

interface StormEntry {
  company: string;
  linkText: string;
  signupUrl: string;
  contactInfo: string;
}

interface StormData {
  stormRoster: StormEntry[];
}

// Submit Storm Link Form Component
function SubmitStormLink() {
  const [company, setCompany] = useState("");
  const [url, setUrl] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ success: boolean; message: string } | null>(null);
  const [recentSubmissions, setRecentSubmissions] = useState<Array<{ company: string; url: string; time: string }>>([]);

  useEffect(() => {
    try {
      const stored = localStorage.getItem("storm_submissions");
      if (stored) setRecentSubmissions(JSON.parse(stored));
    } catch {}
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!company.trim() || !url.trim()) return;

    setSubmitting(true);
    setResult(null);

    try {
      const response = await fetch("/api/trpc/storm.addUrl", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          json: { company: company.trim(), url: url.trim() },
        }),
      });

      if (response.ok) {
        const newSubmission = {
          company: company.trim(),
          url: url.trim(),
          time: new Date().toLocaleString("en-US", { timeZone: "America/New_York" }),
        };

        const updated = [newSubmission, ...recentSubmissions].slice(0, 10);
        setRecentSubmissions(updated);
        localStorage.setItem("storm_submissions", JSON.stringify(updated));

        setResult({ success: true, message: `"${company}" added to 24/7 storm monitor! Checking every 30 minutes.` });
        setCompany("");
        setUrl("");
        setNotes("");
      } else {
        setResult({ success: false, message: "Failed to submit. Make sure you're logged in." });
      }
    } catch (err: any) {
      setResult({ success: false, message: err.message || "Network error. Try again." });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Info Banner */}
      <div className="border border-amber-400/30 bg-amber-400/5 p-4">
        <div className="flex items-start gap-3">
          <Activity className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm text-amber-400 font-semibold" style={{ fontFamily: "var(--font-display)" }}>
              24/7 STORM MONITORING ACTIVE
            </p>
            <p className="text-xs text-amber-400/70 mt-1" style={{ fontFamily: "var(--font-mono)" }}>
              Submit any storm roster link here — from Facebook, text messages, company websites, Microsoft Forms, or anywhere else.
              Once submitted, the system monitors it every 30 minutes and sends you SMS + Email alerts when changes are detected.
            </p>
          </div>
        </div>
      </div>

      {/* Submit Form */}
      <form onSubmit={handleSubmit} className="border border-amber-400/30 bg-neutral-900/50">
        <div className="border-b border-amber-400/30 px-4 py-3 flex items-center gap-2">
          <PlusCircle className="w-4 h-4 text-amber-400" />
          <span className="text-xs text-neutral-300 uppercase tracking-widest" style={{ fontFamily: "var(--font-mono)" }}>
            Submit New Storm Roster Link
          </span>
        </div>

        <div className="p-4 space-y-4">
          {/* Company Name */}
          <div>
            <label className="block text-[10px] text-amber-400/60 uppercase tracking-widest mb-1.5" style={{ fontFamily: "var(--font-mono)" }}>
              Company Name *
            </label>
            <input
              type="text"
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              placeholder="e.g., Pike Electric, MYR Group, Quanta Services..."
              required
              className="w-full bg-neutral-950 border border-amber-400/30 text-white px-3 py-2.5 text-sm focus:border-amber-400/60 focus:outline-none transition-colors placeholder:text-neutral-700"
              style={{ fontFamily: "var(--font-mono)" }}
            />
          </div>

          {/* URL */}
          <div>
            <label className="block text-[10px] text-amber-400/60 uppercase tracking-widest mb-1.5" style={{ fontFamily: "var(--font-mono)" }}>
              Storm Roster URL / Link *
            </label>
            <div className="relative">
              <Link2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-amber-400/50" />
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://... (paste link from Facebook, text, or website)"
                required
                className="w-full bg-neutral-950 border border-amber-400/30 text-white pl-10 pr-3 py-2.5 text-sm focus:border-amber-400/60 focus:outline-none transition-colors placeholder:text-neutral-700"
                style={{ fontFamily: "var(--font-mono)" }}
              />
            </div>
            <p className="text-[10px] text-amber-400/50 mt-1" style={{ fontFamily: "var(--font-mono)" }}>
              Works with: Company websites, Facebook posts, Microsoft Forms, Google Forms, any URL
            </p>
          </div>

          {/* Notes (optional) */}
          <div>
            <label className="block text-[10px] text-amber-400/60 uppercase tracking-widest mb-1.5" style={{ fontFamily: "var(--font-mono)" }}>
              Notes (optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., From Local 222 Facebook group, text from foreman..."
              className="w-full bg-neutral-950 border border-amber-400/30 text-white px-3 py-2.5 text-sm focus:border-amber-400/60 focus:outline-none transition-colors placeholder:text-neutral-700"
              style={{ fontFamily: "var(--font-mono)" }}
            />
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={submitting || !company.trim() || !url.trim()}
            className="w-full flex items-center justify-center gap-2 bg-amber-400 text-black font-bold py-3 px-4 text-sm uppercase tracking-wider hover:bg-amber-300 disabled:bg-neutral-700 disabled:text-amber-400/60 disabled:cursor-not-allowed transition-colors"
            style={{ fontFamily: "var(--font-mono)" }}
          >
            {submitting ? (
              <>
                <Activity className="w-4 h-4 animate-spin" />
                SUBMITTING...
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
                ADD TO 24/7 STORM MONITOR
              </>
            )}
          </button>

          {/* Result Message */}
          {result && (
            <div className={`flex items-start gap-2 p-3 border ${result.success ? "border-green-500/30 bg-green-500/5" : "border-red-500/30 bg-red-500/5"}`}>
              {result.success ? (
                <CheckCircle className="w-4 h-4 text-green-400 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              )}
              <p className={`text-xs ${result.success ? "text-green-400" : "text-red-400"}`} style={{ fontFamily: "var(--font-mono)" }}>
                {result.message}
              </p>
            </div>
          )}
        </div>
      </form>

      {/* Recent Submissions */}
      {recentSubmissions.length > 0 && (
        <div className="border border-amber-400/30">
          <div className="border-b border-amber-400/30 px-4 py-2 bg-neutral-900/50">
            <span className="text-[10px] text-amber-400/60 uppercase tracking-widest" style={{ fontFamily: "var(--font-mono)" }}>
              Your Recent Submissions (monitored 24/7)
            </span>
          </div>
          <div className="divide-y divide-neutral-800/50">
            {recentSubmissions.map((sub, i) => (
              <div key={i} className="px-4 py-2.5 flex items-center gap-3">
                <CheckCircle className="w-3.5 h-3.5 text-green-500 shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="text-xs text-white truncate" style={{ fontFamily: "var(--font-display)" }}>
                    {sub.company}
                  </div>
                  <div className="text-[10px] text-amber-400/50 truncate" style={{ fontFamily: "var(--font-mono)" }}>
                    {sub.url}
                  </div>
                </div>
                <span className="text-[9px] text-neutral-700 shrink-0" style={{ fontFamily: "var(--font-mono)" }}>
                  {sub.time}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function StormRoster() {
  const [data, setData] = useState<StormData | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState<"roster" | "submit">("roster");

  useEffect(() => {
    fetch("/storm_data.json")
      .then((res) => res.json())
      .then((json: StormData) => {
        setData(json);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  const filteredRoster = useMemo(() => {
    if (!data) return [];
    const q = searchQuery.toLowerCase();
    return data.stormRoster.filter(
      (e) =>
        e.company.toLowerCase().includes(q) ||
        e.linkText.toLowerCase().includes(q) ||
        (e.contactInfo && e.contactInfo.toLowerCase().includes(q))
    );
  }, [data, searchQuery]);

  if (loading) {
    return (
      <div className="min-h-screen bg-neutral-950 flex items-center justify-center">
        <CloudLightning className="w-10 h-10 text-amber-400 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-neutral-950">
      {/* Header */}
      <div className="border-b border-amber-400/30 bg-neutral-950">
        <div className="px-4 md:px-8 py-6">
          <div className="flex items-center gap-3 mb-1">
            <CloudLightning className="w-7 h-7 text-amber-400" />
            <h1
              className="text-2xl md:text-3xl text-white tracking-tight"
              style={{ fontFamily: "var(--font-display)" }}
            >
              STORM ROSTER 2024
            </h1>
          </div>
          <p
            className="text-amber-400/60 text-xs md:text-sm ml-10"
            style={{ fontFamily: "var(--font-mono)" }}
          >
            SIGN UP FOR STORM WORK — {data?.stormRoster.length || 0} CONTRACTORS
          </p>
        </div>

        {/* Tabs */}
        <div className="px-4 md:px-8 flex items-center gap-0">
          <button
            onClick={() => setActiveTab("roster")}
            className={`flex items-center gap-2 px-4 py-3 text-xs uppercase tracking-widest border-b-2 transition-colors whitespace-nowrap ${
              activeTab === "roster"
                ? "border-amber-400 text-black bg-amber-400 font-bold"
                : "border-transparent text-amber-400/50 hover:text-amber-300"
            }`}
          >
            <ClipboardList className="w-3.5 h-3.5" />
            Storm Roster
            <span className="text-[10px] bg-amber-400/10 px-1.5 py-0.5 text-amber-400/70">
              {data?.stormRoster.length || 0}
            </span>
          </button>
          <button
            onClick={() => setActiveTab("submit")}
            className={`flex items-center gap-2 px-4 py-3 text-xs uppercase tracking-widest border-b-2 transition-colors whitespace-nowrap ${
              activeTab === "submit"
                ? "border-red-500 text-red-400"
                : "border-transparent text-amber-400/50 hover:text-amber-300"
            }`}
          >
            <PlusCircle className="w-3.5 h-3.5" />
            Submit Link
          </button>
        </div>
      </div>

      {/* Search (only for roster tab) */}
      {activeTab === "roster" && (
        <div className="sticky top-11 z-40 bg-neutral-950/95 backdrop-blur-sm border-b border-amber-400/30">
          <div className="px-4 md:px-8 py-3">
            <div className="relative max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-amber-400/50" />
              <input
                type="text"
                placeholder="Search companies..."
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
          </div>
        </div>
      )}

      {/* Content */}
      <div className="px-4 md:px-8 py-4">
        {activeTab === "submit" ? (
          <SubmitStormLink />
        ) : (
          <>
            <p
              className="text-[10px] text-amber-400/50 uppercase tracking-widest mb-4"
              style={{ fontFamily: "var(--font-mono)" }}
            >
              Tap any company to open their storm roster signup — contact info shown where available
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {filteredRoster.map((entry, i) => {
                const hasLink = !!entry.signupUrl;
                const hasContact = !!entry.contactInfo;

                return (
                  <div
                    key={i}
                    className={`group border transition-all ${
                      hasLink
                        ? "border-amber-400/30 hover:border-amber-400/60 bg-neutral-950 hover:bg-amber-400/10"
                        : "border-amber-400/30 bg-neutral-950 hover:border-neutral-600"
                    }`}
                  >
                    {/* Main clickable area */}
                    {hasLink ? (
                      <a
                        href={entry.signupUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-stretch"
                      >
                        <div className="bg-amber-400/10 flex items-center justify-center px-3 shrink-0 group-hover:bg-amber-400/20 transition-colors">
                          <CloudLightning className="w-4 h-4 text-amber-400" />
                        </div>
                        <div className="flex-1 px-4 py-3 overflow-hidden">
                          <div
                            className="text-sm text-white font-semibold truncate"
                            style={{ fontFamily: "var(--font-display)" }}
                          >
                            {entry.company}
                          </div>
                          <div
                            className="text-[10px] text-amber-400/60 truncate mt-0.5"
                            style={{ fontFamily: "var(--font-mono)" }}
                            title={entry.linkText}
                          >
                            {entry.linkText || "Signup link"}
                          </div>
                        </div>
                        <div className="flex items-center px-3 text-neutral-700 group-hover:text-amber-400 transition-colors">
                          <ExternalLink className="w-4 h-4" />
                        </div>
                      </a>
                    ) : (
                      <div className="flex items-stretch">
                        <div className="bg-neutral-900 flex items-center justify-center px-3 shrink-0">
                          <MessageSquare className="w-4 h-4 text-amber-400" />
                        </div>
                        <div className="flex-1 px-4 py-3 overflow-hidden">
                          <div
                            className="text-sm text-white font-semibold truncate"
                            style={{ fontFamily: "var(--font-display)" }}
                          >
                            {entry.company}
                          </div>
                          <div
                            className="text-[10px] text-amber-400/60 truncate mt-0.5"
                            style={{ fontFamily: "var(--font-mono)" }}
                          >
                            Contact to sign up
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Contact info bar - shown if company has contact details */}
                    {hasContact && (
                      <div className="border-t border-amber-400/30/50 px-4 py-2 bg-neutral-900/30">
                        <div className="flex items-center gap-2">
                          <Phone className="w-3 h-3 text-amber-400/70 shrink-0" />
                          <span
                            className="text-[11px] text-amber-400/70"
                            style={{ fontFamily: "var(--font-mono)" }}
                          >
                            {entry.contactInfo}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Footer */}
      <div className="border-t border-amber-400/30 mt-8 px-4 md:px-8 py-4">
        <p
          className="text-[10px] text-neutral-700 uppercase tracking-widest text-center"
          style={{ fontFamily: "var(--font-mono)" }}
        >
          STORM ROSTER 2024 — MONITORED 24/7 — SMS + EMAIL ALERTS ON CHANGES
        </p>
      </div>
    </div>
  );
}
