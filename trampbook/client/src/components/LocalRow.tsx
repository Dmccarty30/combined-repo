/*
 * Industrial Brutalism - Compact row for local listing
 * Shows: Local #, Location, Book Sign Req, Sign Book 2 (with SIGN button), Job Board/Line quick actions
 * Clicking expands to full detail panel
 */

import {
  ChevronRight,
  ExternalLink,
  Phone,
  Briefcase,
  Globe,
  PenLine,
} from "lucide-react";
import type { LocalData } from "@/hooks/useLocalsData";
import WatchButton from "./WatchButton";

interface Props {
  local: LocalData;
  isSelected: boolean;
  onSelect: () => void;
}

function extractFirstUrl(text: string): string | null {
  if (!text) return null;
  const t = text.trim();
  if (t.startsWith("http://") || t.startsWith("https://"))
    return t.split(/[\s,)]/)[0];
  if (t.startsWith("www.")) return `https://${t.split(/[\s,)]/)[0]}`;
  const match = t.match(/(https?:\/\/[^\s,)]+|www\.[^\s,)]+)/);
  if (match)
    return match[0].startsWith("www.") ? `https://${match[0]}` : match[0];
  const domainMatch = t.match(/\(([a-z0-9-]+\.[a-z]{2,})\)/i);
  if (domainMatch) return `https://${domainMatch[1]}`;
  return null;
}

export default function LocalRow({ local, isSelected, onSelect }: Props) {
  const jobBoardUrl = local.jobBoardUrl || extractFirstUrl(local.jobBoard);
  const hasJobBoard = !!local.jobBoard;

  // Sign Book 2 URL - from DB field or extracted from text
  const signUrl =
    local.signBook2Url ||
    extractFirstUrl(local.signBook2) ||
    extractFirstUrl(local.signResignInfo);

  const jobLineUrl = local.jobLine
    ? `tel:${local.jobLine.replace(/[^0-9+]/g, "")}`
    : null;

  return (
    <div
      className={`border transition-colors cursor-pointer group ${
        isSelected
          ? "border-amber-400/60 bg-neutral-900"
          : "border-amber-400/30 bg-neutral-950 hover:border-neutral-600"
      }`}
      onClick={onSelect}
    >
      <div className="flex items-stretch">
        {/* Local Number */}
        <div
          className={`flex items-center justify-center px-3 min-w-[72px] shrink-0 ${
            isSelected
              ? "bg-amber-400 text-black"
              : "bg-neutral-900 text-amber-400"
          }`}
          style={{ fontFamily: "var(--font-display)" }}
        >
          <span className="text-lg font-bold">#{local.localNumber}</span>
        </div>

        {/* Main content */}
        <div className="flex-1 flex items-center gap-0 overflow-hidden">
          {/* Location */}
          <div className="px-4 py-2.5 min-w-[150px] max-w-[200px] border-r border-amber-400/30">
            <div className="text-[10px] text-amber-400/50 uppercase tracking-widest">
              Location
            </div>
            <div className="text-sm text-white truncate">
              {local.city || "—"}
            </div>
            <div className="text-[10px] text-amber-400/60 truncate">
              {local.state}
            </div>
          </div>

          {/* Book Sign Req */}
          <div className="px-4 py-2.5 min-w-[140px] max-w-[220px] border-r border-amber-400/30 hidden sm:block">
            <div className="text-[10px] text-amber-400/50 uppercase tracking-widest">
              Book Sign
            </div>
            <div
              className="text-xs text-amber-400 truncate mt-0.5"
              style={{ fontFamily: "var(--font-mono)" }}
              title={local.bookSignReq}
            >
              {local.bookSignReq || <span className="text-neutral-700">—</span>}
            </div>
          </div>

          {/* Sign Book 2 - with SIGN button if URL available */}
          <div className="px-4 py-2.5 flex-1 min-w-0 border-r border-amber-400/30 hidden md:block">
            <div className="text-[10px] text-amber-400/50 uppercase tracking-widest">
              Sign Book 2
            </div>
            <div
              className="text-xs text-neutral-300 truncate mt-0.5"
              style={{ fontFamily: "var(--font-mono)" }}
              title={local.signBook2}
            >
              {local.signBook2 || <span className="text-neutral-700">—</span>}
            </div>
          </div>

          {/* Quick Actions: Sign Book 2 + Job Board + Job Line */}
          <div className="px-3 py-2.5 flex items-center gap-2 shrink-0">
            {/* SIGN BOOK 2 button - most important action */}
            {signUrl && (
              <a
                href={signUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={e => e.stopPropagation()}
                className="flex items-center gap-1 px-2.5 py-1.5 text-[10px] uppercase tracking-wider bg-green-500/20 text-green-400 border border-green-500/40 hover:bg-green-500 hover:text-black transition-colors font-bold"
                title="Sign Book 2 - Open signing page"
              >
                <PenLine className="w-3 h-3" />
                <span className="hidden lg:inline">Sign</span>
                <ExternalLink className="w-2.5 h-2.5" />
              </a>
            )}

            {/* Job Board button */}
            {jobBoardUrl ? (
              <a
                href={jobBoardUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={e => e.stopPropagation()}
                className="flex items-center gap-1 px-2 py-1 text-[10px] uppercase tracking-wider bg-amber-400/10 text-amber-400 border border-amber-400/30 hover:bg-amber-400 hover:text-black transition-colors"
                title="Open Job Board"
              >
                <Briefcase className="w-3 h-3" />
                <span className="hidden lg:inline">Jobs</span>
                <ExternalLink className="w-2.5 h-2.5" />
              </a>
            ) : hasJobBoard ? (
              <span
                className="flex items-center gap-1 px-2 py-1 text-[10px] uppercase tracking-wider bg-amber-400/10/50 text-amber-400/60 border border-amber-400/30"
                title={local.jobBoard}
              >
                <Globe className="w-3 h-3" />
                <span className="hidden lg:inline">Board</span>
              </span>
            ) : null}

            {/* Job Line phone */}
            {local.jobLine && (
              <a
                href={jobLineUrl!}
                onClick={e => e.stopPropagation()}
                className="flex items-center gap-1 px-2 py-1 text-[10px] uppercase tracking-wider bg-amber-400/10 text-amber-400 border border-amber-400/30 hover:bg-amber-400 hover:text-black transition-colors"
                title={`Call ${local.jobLine}`}
              >
                <Phone className="w-3 h-3" />
                <span className="hidden lg:inline text-[10px]">
                  {local.jobLine}
                </span>
              </a>
            )}
          </div>
        </div>

        {/* Watch + Expand indicator */}
        <div className="flex items-center gap-0.5 px-2 text-neutral-700 group-hover:text-amber-400/70 transition-colors">
          <WatchButton localNumber={local.localNumber} compact />
          <ChevronRight
            className={`w-4 h-4 transition-transform ${isSelected ? "rotate-90 text-amber-400" : ""}`}
          />
        </div>
      </div>
    </div>
  );
}
