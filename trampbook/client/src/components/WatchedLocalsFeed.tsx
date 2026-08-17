/**
 * WatchedLocalsFeed — Dashboard section showing muted locals and notification preferences
 * Users get ALL local notifications by default. This shows locals they've chosen to MUTE.
 */

import { useState, useMemo } from "react";
import { trpc } from "@/lib/trpc";
import { Link } from "wouter";
import {
  Star,
  Briefcase,
  Calendar,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Loader2,
  Bell,
  BellOff,
  Eye,
  AlertTriangle,
  Clock,
  Zap,
  MapPin,
} from "lucide-react";
import { toast } from "sonner";

interface WatchedLocal {
  localNumber: number;
  notifyJobCalls: boolean;
  notifyResignDates: boolean;
  city: string;
  state: string;
  createdAt?: string;
}

interface JobCall {
  id: number;
  localNumber: number;
  title: string;
  description: string;
  contractor: string;
  classification: string;
  location: string;
  numWorkers: number | null;
  datePosted: string;
  reportDate: string;
  reportTime: string;
  sourceUrl: string;
  city?: string;
  state?: string;
}

function timeAgo(dateStr: string): string {
  const now = Date.now();
  const then = new Date(dateStr).getTime();
  const diffMs = now - then;
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export default function WatchedLocalsFeed() {
  const [expanded, setExpanded] = useState(false);
  const [showAllCalls, setShowAllCalls] = useState(false);

  const utils = trpc.useUtils();

  // Fetch watched locals list
  const watchListQuery = trpc.watchList.list.useQuery();
  // Fetch job calls for watched locals
  const watchedJobCallsQuery = trpc.watchList.jobCalls.useQuery();

  // Remove from watch list
  const removeMutation = trpc.watchList.remove.useMutation({
    onSuccess: () => {
      utils.watchList.list.invalidate();
      utils.watchList.watchedNumbers.invalidate();
      utils.watchList.jobCalls.invalidate();
      toast.success("Local unmuted — notifications restored");
    },
  });

  // Update notification preferences
  const updatePrefsMutation = trpc.watchList.updatePreferences.useMutation({
    onSuccess: () => {
      utils.watchList.list.invalidate();
      toast.success("Notification preference updated");
    },
  });

  const watchedLocals: WatchedLocal[] = watchListQuery.data || [];
  const jobCalls: JobCall[] = watchedJobCallsQuery.data || [];

  // Group job calls by local
  const callsByLocal = useMemo(() => {
    const map = new Map<number, JobCall[]>();
    for (const call of jobCalls) {
      const existing = map.get(call.localNumber) || [];
      existing.push(call);
      map.set(call.localNumber, existing);
    }
    return map;
  }, [jobCalls]);

  // Determine how many to show
  const displayedCalls = showAllCalls ? jobCalls : jobCalls.slice(0, 10);

  const isLoading = watchListQuery.isLoading || watchedJobCallsQuery.isLoading;

  if (isLoading) {
    return (
      <div className="border border-amber-400/30 bg-neutral-950 mb-4">
        <div className="flex items-center gap-2 px-4 py-4 text-amber-400/60">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span className="text-xs" style={{ fontFamily: "var(--font-mono)" }}>
            Loading notification preferences...
          </span>
        </div>
      </div>
    );
  }

  if (watchedLocals.length === 0) {
    return (
      <div className="border border-amber-400/30 bg-neutral-950 mb-4">
        <div className="px-4 py-4">
          <div className="flex items-center gap-2 mb-3">
            <Star className="w-4 h-4 text-amber-400" />
            <span
              className="text-xs text-amber-400 uppercase tracking-widest"
              style={{ fontFamily: "var(--font-mono)" }}
            >
              Muted Locals
            </span>
          </div>
          <div className="text-center py-6">
            <Star className="w-8 h-8 text-neutral-700 mx-auto mb-3" />
            <p
              className="text-sm text-amber-400/60 mb-2"
              style={{ fontFamily: "var(--font-mono)" }}
            >
              No locals muted
            </p>
            <p
              className="text-[10px] text-amber-400/50"
              style={{ fontFamily: "var(--font-mono)" }}
            >
              You're getting notifications for ALL locals. To mute specific
              ones, click the bell icon on any local from the{" "}
              <Link href="/" className="text-amber-400 hover:underline">
                directory
              </Link>{" "}
              or{" "}
              <Link
                href="/jobs-available"
                className="text-amber-400 hover:underline"
              >
                jobs available
              </Link>{" "}
              page
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="border border-amber-400/30 bg-neutral-950 mb-4">
      {/* Header */}
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center justify-between px-4 py-3 hover:bg-amber-400/10/50 transition-colors"
      >
        <div className="flex items-center gap-2">
          <Star className="w-4 h-4 text-amber-400 fill-amber-400" />
          <span
            className="text-xs text-amber-400 uppercase tracking-widest"
            style={{ fontFamily: "var(--font-mono)" }}
          >
            Muted Locals
          </span>
          <span
            className="text-[10px] bg-amber-400/10 text-amber-400 px-2 py-0.5 ml-1"
            style={{ fontFamily: "var(--font-mono)" }}
          >
            {watchedLocals.length} muted · {jobCalls.length} active calls
          </span>
        </div>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-amber-400/50" />
        ) : (
          <ChevronDown className="w-4 h-4 text-amber-400/50" />
        )}
      </button>

      {expanded && (
        <div className="border-t border-amber-400/30">
          {/* Watched Locals Grid */}
          <div className="px-4 pt-3 pb-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {watchedLocals.map(local => {
                const localCalls = callsByLocal.get(local.localNumber) || [];
                return (
                  <div
                    key={local.localNumber}
                    className="border border-amber-400/30 bg-neutral-900/30 p-3 group hover:border-amber-400/30 transition-colors"
                  >
                    <div className="flex items-start justify-between mb-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span
                            className="text-amber-400 font-bold text-sm"
                            style={{ fontFamily: "var(--font-display)" }}
                          >
                            #{local.localNumber}
                          </span>
                          {localCalls.length > 0 && (
                            <span
                              className="text-[9px] bg-green-500/20 text-green-400 px-1.5 py-0.5"
                              style={{ fontFamily: "var(--font-mono)" }}
                            >
                              {localCalls.length} CALLS
                            </span>
                          )}
                        </div>
                        <div
                          className="flex items-center gap-1 text-[10px] text-amber-400/60 mt-0.5"
                          style={{ fontFamily: "var(--font-mono)" }}
                        >
                          <MapPin className="w-2.5 h-2.5" />
                          {local.city}, {local.state}
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={e => {
                            e.stopPropagation();
                            updatePrefsMutation.mutate({
                              localNumber: local.localNumber,
                              notifyJobCalls: !local.notifyJobCalls,
                            });
                          }}
                          className={`p-1 transition-colors ${
                            local.notifyJobCalls
                              ? "text-amber-400"
                              : "text-neutral-700 hover:text-amber-400/70"
                          }`}
                          title={
                            local.notifyJobCalls
                              ? "Notifications on (click to mute)"
                              : "Muted (click to unmute)"
                          }
                        >
                          {local.notifyJobCalls ? (
                            <Bell className="w-3 h-3" />
                          ) : (
                            <BellOff className="w-3 h-3" />
                          )}
                        </button>
                        <button
                          onClick={e => {
                            e.stopPropagation();
                            removeMutation.mutate({
                              localNumber: local.localNumber,
                            });
                          }}
                          className="p-1 text-neutral-700 hover:text-red-400 transition-colors"
                          title="Unmute"
                        >
                          <Star className="w-3 h-3 fill-current" />
                        </button>
                      </div>
                    </div>

                    {/* Quick job call preview */}
                    {localCalls.length > 0 ? (
                      <div className="space-y-1 mt-2">
                        {localCalls.slice(0, 2).map((call, i) => (
                          <div
                            key={i}
                            className="text-[10px] text-amber-400/70 truncate"
                            style={{ fontFamily: "var(--font-mono)" }}
                          >
                            <span className="text-amber-400/50">•</span>{" "}
                            {call.title.substring(0, 60)}
                          </div>
                        ))}
                        {localCalls.length > 2 && (
                          <div
                            className="text-[9px] text-amber-400/50"
                            style={{ fontFamily: "var(--font-mono)" }}
                          >
                            +{localCalls.length - 2} more
                          </div>
                        )}
                      </div>
                    ) : (
                      <div
                        className="text-[10px] text-neutral-700 mt-2"
                        style={{ fontFamily: "var(--font-mono)" }}
                      >
                        No active job calls
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Job Calls Feed */}
          {jobCalls.length > 0 && (
            <div className="px-4 pb-4">
              <div className="flex items-center justify-between mb-2 mt-2">
                <div className="flex items-center gap-2">
                  <Zap className="w-3.5 h-3.5 text-amber-400" />
                  <span
                    className="text-[10px] text-amber-400/60 uppercase tracking-widest"
                    style={{ fontFamily: "var(--font-mono)" }}
                  >
                    Recent Job Calls (All Locals)
                  </span>
                </div>
                <Link
                  href="/jobs-available"
                  className="text-[10px] text-amber-400 hover:underline"
                  style={{ fontFamily: "var(--font-mono)" }}
                >
                  View All →
                </Link>
              </div>

              <div className="space-y-1">
                {displayedCalls.map(call => (
                  <div
                    key={call.id}
                    className="flex items-center gap-3 py-2 px-3 bg-neutral-900/30 border border-amber-400/30/50 hover:border-amber-400/30 transition-colors"
                  >
                    <div className="flex-shrink-0 w-12 text-center">
                      <span
                        className="text-amber-400 text-xs font-bold"
                        style={{ fontFamily: "var(--font-display)" }}
                      >
                        #{call.localNumber}
                      </span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <div
                        className="text-xs text-white truncate"
                        style={{ fontFamily: "var(--font-mono)" }}
                      >
                        {call.title}
                      </div>
                      <div
                        className="flex items-center gap-2 text-[9px] text-amber-400/50"
                        style={{ fontFamily: "var(--font-mono)" }}
                      >
                        {call.city && (
                          <span>
                            {call.city}, {call.state}
                          </span>
                        )}
                        {call.classification &&
                          call.classification !== "Outside Line" && (
                            <span className="text-amber-400/60">
                              · {call.classification}
                            </span>
                          )}
                        {call.datePosted && <span>· {call.datePosted}</span>}
                      </div>
                    </div>
                    {call.sourceUrl && (
                      <a
                        href={call.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-shrink-0 p-1 text-amber-400/50 hover:text-amber-400 transition-colors"
                        title="View source"
                      >
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                ))}
              </div>

              {jobCalls.length > 10 && !showAllCalls && (
                <button
                  onClick={() => setShowAllCalls(true)}
                  className="w-full mt-2 py-2 text-[10px] text-amber-400 uppercase tracking-widest border border-amber-400/30 hover:bg-amber-400/10 transition-colors"
                  style={{ fontFamily: "var(--font-mono)" }}
                >
                  Show All {jobCalls.length} Job Calls
                </button>
              )}
            </div>
          )}

          {/* Resign Date Reminders */}
          {watchedLocals.length > 0 && (
            <div className="px-4 pb-4">
              <div className="flex items-center gap-2 mb-2">
                <Calendar className="w-3.5 h-3.5 text-amber-400" />
                <span
                  className="text-[10px] text-amber-400/60 uppercase tracking-widest"
                  style={{ fontFamily: "var(--font-mono)" }}
                >
                  Resign Date Reminders
                </span>
              </div>
              <div className="p-3 border border-amber-400/30 bg-neutral-900/20">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400 mt-0.5 flex-shrink-0" />
                  <div>
                    <p
                      className="text-[10px] text-amber-400/70"
                      style={{ fontFamily: "var(--font-mono)" }}
                    >
                      Check resign dates for your locals on the main directory.
                      Most locals require re-signing every 30-90 days. View each
                      local's detail panel for specific resign date
                      requirements.
                    </p>
                    <Link
                      href="/"
                      className="inline-flex items-center gap-1 mt-2 text-[10px] text-amber-400 hover:underline"
                      style={{ fontFamily: "var(--font-mono)" }}
                    >
                      <Eye className="w-3 h-3" />
                      View Directory →
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
