/**
 * Automation Page — Job Call Auto-Apply & Preferences
 *
 * Allows users to configure auto-apply preferences, view the pending
 * application queue, and manage their job call automation settings.
 * All locals are watched by default for every user.
 */
import { useState, useEffect } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import {
  Zap,
  Settings,
  CheckCircle2,
  XCircle,
  Clock,
  Play,
  Pause,
  Filter,
  DollarSign,
  MapPin,
  Briefcase,
  AlertCircle,
  RefreshCw,
  ThumbsUp,
  ThumbsDown,
  Eye,
  LogIn,
} from "lucide-react";

type AutoApplyStatus =
  | "pending"
  | "applied"
  | "accepted"
  | "declined"
  | "expired";

interface AutoApplication {
  id: number;
  jobPostingId: number;
  localNumber: string;
  localCity: string;
  localState: string;
  contractor: string;
  classification: string;
  wage: string | null;
  schedule: string | null;
  status: AutoApplyStatus;
  matchScore: number;
  matchReason: string;
  createdAt: string;
}

interface Preferences {
  enabled: boolean;
  minWage: number | null;
  maxDistance: number | null;
  classifications: string[];
  excludeContractors: string[];
  preferredSchedules: string[];
  autoApplyThreshold: number;
  requireApproval: boolean;
}

const CLASSIFICATIONS = [
  "Journeyman Lineman",
  "Apprentice Lineman",
  "Operator",
  "Groundman",
  "Cable Splicer",
  "Technician",
  "Journeyman Wireman",
  "Foreman",
];

const SCHEDULES = [
  "5x8s",
  "5x10s",
  "5x12s",
  "6x10s",
  "6x12s",
  "7x10s",
  "7x12s",
];

export default function Automation() {
  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const [preferences, setPreferences] = useState<Preferences>({
    enabled: true,
    minWage: null,
    maxDistance: null,
    classifications: ["Journeyman Lineman"],
    excludeContractors: [],
    preferredSchedules: [],
    autoApplyThreshold: 70,
    requireApproval: true,
  });
  const [queue, setQueue] = useState<AutoApplication[]>([]);
  const [stats, setStats] = useState({
    total: 0,
    applied: 0,
    accepted: 0,
    declined: 0,
    pending: 0,
  });
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [activeSection, setActiveSection] = useState<
    "queue" | "preferences" | "stats"
  >("queue");

  // Load preferences and queue
  useEffect(() => {
    if (!isAuthenticated) return;
    loadData();
  }, [isAuthenticated]);

  async function loadData() {
    setLoading(true);
    try {
      // Try to load preferences from the API
      const prefsResult = await fetch("/api/trpc/automation.getPreferences", {
        credentials: "include",
      })
        .then(r => r.json())
        .catch(() => null);

      if (prefsResult?.result?.data?.json) {
        setPreferences(prefsResult.result.data.json);
      }

      // Load queue
      const queueResult = await fetch("/api/trpc/automation.getQueue", {
        credentials: "include",
      })
        .then(r => r.json())
        .catch(() => null);

      if (queueResult?.result?.data?.json) {
        setQueue(queueResult.result.data.json.applications || []);
        setStats(queueResult.result.data.json.stats || stats);
      }
    } catch (err) {
      console.warn("[Automation] Failed to load data:", err);
    } finally {
      setLoading(false);
    }
  }

  async function savePreferences() {
    setSaving(true);
    try {
      await fetch("/api/trpc/automation.updatePreferences", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ json: preferences }),
      });
    } catch (err) {
      console.warn("[Automation] Failed to save preferences:", err);
    } finally {
      setSaving(false);
    }
  }

  async function handleAction(
    applicationId: number,
    action: "accept" | "decline"
  ) {
    try {
      await fetch("/api/trpc/automation.respondToApplication", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ json: { applicationId, action } }),
      });
      // Refresh queue
      loadData();
    } catch (err) {
      console.warn("[Automation] Failed to respond:", err);
    }
  }

  // Auth gate
  if (authLoading) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center">
        <RefreshCw className="w-6 h-6 text-amber-400 animate-spin" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center p-4">
        <div className="text-center border border-amber-400/30 bg-neutral-950 p-8 max-w-md">
          <LogIn className="w-10 h-10 text-amber-400 mx-auto mb-4" />
          <h2
            className="text-amber-400 text-lg uppercase tracking-widest mb-2"
            style={{ fontFamily: "var(--font-mono)" }}
          >
            Login Required
          </h2>
          <p className="text-neutral-400 text-sm">
            Sign in to access job call automation.
          </p>
          <a
            href="/login"
            className="mt-4 inline-block px-6 py-2 bg-amber-400 text-black text-xs uppercase tracking-widest font-bold hover:bg-amber-300 transition-colors"
          >
            Sign In
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-black text-neutral-200 pb-24">
      {/* Header */}
      <div className="border-b border-amber-400/30 bg-neutral-950 p-4">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Zap className="w-6 h-6 text-amber-400" />
            <div>
              <h1
                className="text-amber-400 text-sm uppercase tracking-widest font-bold"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                Job Call Automation
              </h1>
              <p className="text-neutral-500 text-xs mt-0.5">
                Auto-apply • Smart Matching • All 141 Locals Watched
              </p>
            </div>
          </div>
          <div
            className={`flex items-center gap-2 px-3 py-1 border ${preferences.enabled ? "border-green-400/40 bg-green-400/10" : "border-red-400/40 bg-red-400/10"}`}
          >
            {preferences.enabled ? (
              <>
                <Play className="w-3 h-3 text-green-400" />
                <span className="text-green-400 text-xs uppercase">Active</span>
              </>
            ) : (
              <>
                <Pause className="w-3 h-3 text-red-400" />
                <span className="text-red-400 text-xs uppercase">Paused</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Tab Switcher */}
      <div className="max-w-4xl mx-auto px-4 pt-4">
        <div className="flex gap-1 border border-amber-400/20 bg-neutral-950 p-1">
          {[
            {
              id: "queue" as const,
              label: "Queue",
              icon: Clock,
              count: stats.pending,
            },
            {
              id: "preferences" as const,
              label: "Preferences",
              icon: Settings,
            },
            { id: "stats" as const, label: "Stats", icon: Briefcase },
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveSection(tab.id)}
              className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 text-xs uppercase tracking-widest transition-colors ${
                activeSection === tab.id
                  ? "bg-amber-400 text-black font-bold"
                  : "text-neutral-400 hover:text-amber-400 hover:bg-amber-400/5"
              }`}
            >
              <tab.icon className="w-3.5 h-3.5" />
              {tab.label}
              {tab.count !== undefined && tab.count > 0 && (
                <span
                  className={`ml-1 px-1.5 py-0.5 text-[10px] ${
                    activeSection === tab.id
                      ? "bg-black/20 text-black"
                      : "bg-amber-400/20 text-amber-400"
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Content */}
      <div className="max-w-4xl mx-auto px-4 pt-4">
        {/* Queue Section */}
        {activeSection === "queue" && (
          <div className="space-y-3">
            {loading ? (
              <div className="text-center py-8">
                <RefreshCw className="w-5 h-5 text-amber-400 animate-spin mx-auto mb-2" />
                <p className="text-neutral-500 text-xs">Loading queue...</p>
              </div>
            ) : queue.length === 0 ? (
              <div className="text-center py-12 border border-amber-400/10 bg-neutral-950">
                <Zap className="w-8 h-8 text-amber-400/30 mx-auto mb-3" />
                <p className="text-neutral-400 text-sm">
                  No pending applications
                </p>
                <p className="text-neutral-600 text-xs mt-1">
                  When new job calls match your preferences, they'll appear here
                  for review.
                </p>
              </div>
            ) : (
              queue.map(app => (
                <div
                  key={app.id}
                  className="border border-amber-400/20 bg-neutral-950 p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span
                          className="text-amber-400 text-xs font-bold uppercase"
                          style={{ fontFamily: "var(--font-mono)" }}
                        >
                          Local {app.localNumber}
                        </span>
                        <span className="text-neutral-500 text-xs">
                          {app.localCity}, {app.localState}
                        </span>
                      </div>
                      <p className="text-neutral-200 text-sm font-medium">
                        {app.contractor}
                      </p>
                      <div className="flex flex-wrap gap-2 mt-2">
                        <span className="px-2 py-0.5 bg-amber-400/10 border border-amber-400/30 text-amber-400 text-[10px] uppercase">
                          {app.classification}
                        </span>
                        {app.wage && (
                          <span className="px-2 py-0.5 bg-green-400/10 border border-green-400/30 text-green-400 text-[10px]">
                            ${app.wage}/hr
                          </span>
                        )}
                        {app.schedule && (
                          <span className="px-2 py-0.5 bg-blue-400/10 border border-blue-400/30 text-blue-400 text-[10px]">
                            {app.schedule}
                          </span>
                        )}
                      </div>
                      <div className="mt-2 flex items-center gap-2">
                        <div className="h-1.5 flex-1 bg-neutral-800 overflow-hidden">
                          <div
                            className={`h-full ${app.matchScore >= 80 ? "bg-green-400" : app.matchScore >= 60 ? "bg-amber-400" : "bg-red-400"}`}
                            style={{ width: `${app.matchScore}%` }}
                          />
                        </div>
                        <span className="text-[10px] text-neutral-500">
                          {app.matchScore}% match
                        </span>
                      </div>
                      <p className="text-neutral-500 text-[10px] mt-1">
                        {app.matchReason}
                      </p>
                    </div>
                    {/* Actions */}
                    {app.status === "pending" &&
                      preferences.requireApproval && (
                        <div className="flex flex-col gap-1">
                          <button
                            onClick={() => handleAction(app.id, "accept")}
                            className="p-2 bg-green-400/10 border border-green-400/30 text-green-400 hover:bg-green-400/20 transition-colors"
                            title="Accept — apply for this call"
                          >
                            <ThumbsUp className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleAction(app.id, "decline")}
                            className="p-2 bg-red-400/10 border border-red-400/30 text-red-400 hover:bg-red-400/20 transition-colors"
                            title="Decline — skip this call"
                          >
                            <ThumbsDown className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    {app.status !== "pending" && (
                      <span
                        className={`px-2 py-1 text-[10px] uppercase ${
                          app.status === "applied"
                            ? "bg-blue-400/10 text-blue-400 border border-blue-400/30"
                            : app.status === "accepted"
                              ? "bg-green-400/10 text-green-400 border border-green-400/30"
                              : app.status === "declined"
                                ? "bg-red-400/10 text-red-400 border border-red-400/30"
                                : "bg-neutral-800 text-neutral-400 border border-neutral-700"
                        }`}
                      >
                        {app.status}
                      </span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* Preferences Section */}
        {activeSection === "preferences" && (
          <div className="space-y-4">
            {/* Master Toggle */}
            <div className="border border-amber-400/20 bg-neutral-950 p-4 flex items-center justify-between">
              <div>
                <p className="text-neutral-200 text-sm font-medium">
                  Auto-Apply Engine
                </p>
                <p className="text-neutral-500 text-xs mt-0.5">
                  When enabled, SLlM matches new job calls to your preferences
                  and queues applications
                </p>
              </div>
              <button
                onClick={() =>
                  setPreferences(p => ({ ...p, enabled: !p.enabled }))
                }
                className={`w-12 h-6 rounded-full transition-colors relative ${preferences.enabled ? "bg-green-400" : "bg-neutral-700"}`}
              >
                <div
                  className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-transform ${preferences.enabled ? "left-6" : "left-0.5"}`}
                />
              </button>
            </div>

            {/* Require Approval */}
            <div className="border border-amber-400/20 bg-neutral-950 p-4 flex items-center justify-between">
              <div>
                <p className="text-neutral-200 text-sm font-medium">
                  Require Approval
                </p>
                <p className="text-neutral-500 text-xs mt-0.5">
                  If ON, you review each match before applying. If OFF,
                  auto-applies immediately.
                </p>
              </div>
              <button
                onClick={() =>
                  setPreferences(p => ({
                    ...p,
                    requireApproval: !p.requireApproval,
                  }))
                }
                className={`w-12 h-6 rounded-full transition-colors relative ${preferences.requireApproval ? "bg-amber-400" : "bg-neutral-700"}`}
              >
                <div
                  className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-transform ${preferences.requireApproval ? "left-6" : "left-0.5"}`}
                />
              </button>
            </div>

            {/* Match Threshold */}
            <div className="border border-amber-400/20 bg-neutral-950 p-4">
              <div className="flex items-center justify-between mb-2">
                <p className="text-neutral-200 text-sm font-medium">
                  Match Threshold
                </p>
                <span className="text-amber-400 text-sm font-bold">
                  {preferences.autoApplyThreshold}%
                </span>
              </div>
              <p className="text-neutral-500 text-xs mb-3">
                Only apply to calls scoring above this match percentage
              </p>
              <input
                type="range"
                min="30"
                max="100"
                step="5"
                value={preferences.autoApplyThreshold}
                onChange={e =>
                  setPreferences(p => ({
                    ...p,
                    autoApplyThreshold: parseInt(e.target.value),
                  }))
                }
                className="w-full accent-amber-400"
              />
              <div className="flex justify-between text-[10px] text-neutral-600 mt-1">
                <span>30% (broad)</span>
                <span>100% (exact)</span>
              </div>
            </div>

            {/* Min Wage */}
            <div className="border border-amber-400/20 bg-neutral-950 p-4">
              <div className="flex items-center gap-2 mb-2">
                <DollarSign className="w-4 h-4 text-green-400" />
                <p className="text-neutral-200 text-sm font-medium">
                  Minimum Wage
                </p>
              </div>
              <p className="text-neutral-500 text-xs mb-2">
                Skip calls below this hourly rate (leave empty for no minimum)
              </p>
              <input
                type="number"
                placeholder="e.g. 45"
                value={preferences.minWage || ""}
                onChange={e =>
                  setPreferences(p => ({
                    ...p,
                    minWage: e.target.value ? parseFloat(e.target.value) : null,
                  }))
                }
                className="w-full bg-neutral-900 border border-neutral-700 text-neutral-200 px-3 py-2 text-sm focus:border-amber-400 focus:outline-none"
              />
            </div>

            {/* Classifications */}
            <div className="border border-amber-400/20 bg-neutral-950 p-4">
              <div className="flex items-center gap-2 mb-2">
                <Briefcase className="w-4 h-4 text-amber-400" />
                <p className="text-neutral-200 text-sm font-medium">
                  Classifications
                </p>
              </div>
              <p className="text-neutral-500 text-xs mb-3">
                Only match calls for these classifications
              </p>
              <div className="flex flex-wrap gap-2">
                {CLASSIFICATIONS.map(cls => (
                  <button
                    key={cls}
                    onClick={() => {
                      setPreferences(p => ({
                        ...p,
                        classifications: p.classifications.includes(cls)
                          ? p.classifications.filter(c => c !== cls)
                          : [...p.classifications, cls],
                      }));
                    }}
                    className={`px-3 py-1.5 text-[11px] uppercase tracking-wider border transition-colors ${
                      preferences.classifications.includes(cls)
                        ? "bg-amber-400/20 border-amber-400/60 text-amber-400"
                        : "bg-neutral-900 border-neutral-700 text-neutral-500 hover:border-amber-400/30"
                    }`}
                  >
                    {cls}
                  </button>
                ))}
              </div>
            </div>

            {/* Preferred Schedules */}
            <div className="border border-amber-400/20 bg-neutral-950 p-4">
              <div className="flex items-center gap-2 mb-2">
                <Clock className="w-4 h-4 text-blue-400" />
                <p className="text-neutral-200 text-sm font-medium">
                  Preferred Schedules
                </p>
              </div>
              <p className="text-neutral-500 text-xs mb-3">
                Boost match score for these schedules (leave empty for any)
              </p>
              <div className="flex flex-wrap gap-2">
                {SCHEDULES.map(sched => (
                  <button
                    key={sched}
                    onClick={() => {
                      setPreferences(p => ({
                        ...p,
                        preferredSchedules: p.preferredSchedules.includes(sched)
                          ? p.preferredSchedules.filter(s => s !== sched)
                          : [...p.preferredSchedules, sched],
                      }));
                    }}
                    className={`px-3 py-1.5 text-[11px] uppercase tracking-wider border transition-colors ${
                      preferences.preferredSchedules.includes(sched)
                        ? "bg-blue-400/20 border-blue-400/60 text-blue-400"
                        : "bg-neutral-900 border-neutral-700 text-neutral-500 hover:border-blue-400/30"
                    }`}
                  >
                    {sched}
                  </button>
                ))}
              </div>
            </div>

            {/* Save Button */}
            <button
              onClick={savePreferences}
              disabled={saving}
              className="w-full py-3 bg-amber-400 text-black text-xs uppercase tracking-widest font-bold hover:bg-amber-300 transition-colors disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save Preferences"}
            </button>
          </div>
        )}

        {/* Stats Section */}
        {activeSection === "stats" && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              {[
                {
                  label: "Total Matched",
                  value: stats.total,
                  icon: Eye,
                  color: "amber",
                },
                {
                  label: "Applied",
                  value: stats.applied,
                  icon: CheckCircle2,
                  color: "blue",
                },
                {
                  label: "Accepted",
                  value: stats.accepted,
                  icon: ThumbsUp,
                  color: "green",
                },
                {
                  label: "Declined",
                  value: stats.declined,
                  icon: ThumbsDown,
                  color: "red",
                },
              ].map(stat => (
                <div
                  key={stat.label}
                  className={`border border-${stat.color}-400/20 bg-neutral-950 p-4 text-center`}
                >
                  <stat.icon
                    className={`w-5 h-5 text-${stat.color}-400 mx-auto mb-2`}
                  />
                  <p
                    className={`text-2xl font-bold text-${stat.color}-400`}
                    style={{ fontFamily: "var(--font-mono)" }}
                  >
                    {stat.value}
                  </p>
                  <p className="text-neutral-500 text-[10px] uppercase tracking-widest mt-1">
                    {stat.label}
                  </p>
                </div>
              ))}
            </div>

            <div className="border border-amber-400/20 bg-neutral-950 p-4">
              <h3
                className="text-amber-400 text-xs uppercase tracking-widest mb-3"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                How It Works
              </h3>
              <ol className="space-y-2 text-neutral-400 text-xs">
                <li className="flex gap-2">
                  <span className="text-amber-400 font-bold">1.</span>
                  Scraper runs at 5 AM & 5 PM EST — pulls new calls from all 141
                  locals
                </li>
                <li className="flex gap-2">
                  <span className="text-amber-400 font-bold">2.</span>
                  SLlM scores each call against your preferences
                  (classification, wage, schedule)
                </li>
                <li className="flex gap-2">
                  <span className="text-amber-400 font-bold">3.</span>
                  Calls above your threshold get queued — you get notified (SMS
                  + email + in-app)
                </li>
                <li className="flex gap-2">
                  <span className="text-amber-400 font-bold">4.</span>
                  If "Require Approval" is ON: you accept/decline from the queue
                </li>
                <li className="flex gap-2">
                  <span className="text-amber-400 font-bold">5.</span>
                  If "Require Approval" is OFF: SLlM auto-applies immediately
                </li>
                <li className="flex gap-2">
                  <span className="text-amber-400 font-bold">6.</span>
                  After applying, onboarding forms get auto-filled with your
                  profile data
                </li>
              </ol>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
