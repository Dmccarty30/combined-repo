/*
 * Design: Industrial Brutalism
 * - Sharp edges, no border-radius
 * - Safety yellow (#ffd700) accents on key info
 * - Monospace font for data fields
 * - High contrast dark card on dark background
 */

import { useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Phone,
  Mail,
  Globe,
  MapPin,
  ExternalLink,
  ClipboardList,
  BookOpen,
  FileText,
  Calendar,
  Briefcase,
} from "lucide-react";

interface LocalData {
  localNumber: number;
  state: string;
  city: string;
  address: string;
  email: string;
  phone: string;
  website: string;
  bookSignReq: string;
  signBook2: string;
  dispatchInfo: string;
  signResignInfo: string;
  resignDates: string;
  resignProcedure: string;
  referralPolicies: string;
  outsideAgreements: string;
  jobBoard: string;
  jobLine: string;
}

function isUrl(text: string): boolean {
  if (!text) return false;
  return (
    text.startsWith("http://") ||
    text.startsWith("https://") ||
    text.startsWith("www.")
  );
}

function renderLinkOrText(text: string, label?: string) {
  if (!text) return <span className="text-[#666] italic">—</span>;

  if (isUrl(text)) {
    const href = text.startsWith("www.") ? `https://${text}` : text;
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="text-[#ffd700] underline underline-offset-2 hover:text-white transition-colors inline-flex items-center gap-1 break-all"
      >
        {label || text}
        <ExternalLink className="w-3 h-3 shrink-0" />
      </a>
    );
  }

  // Check if text contains URLs mixed with other text
  const urlRegex = /(https?:\/\/[^\s,]+|www\.[^\s,]+)/g;
  const parts = text.split(urlRegex);
  const matches = text.match(urlRegex);

  if (matches && matches.length > 0) {
    return (
      <span className="break-all">
        {parts.map((part, i) => {
          if (matches.includes(part)) {
            const href = part.startsWith("www.") ? `https://${part}` : part;
            return (
              <a
                key={i}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#ffd700] underline underline-offset-2 hover:text-white transition-colors inline-flex items-center gap-1"
              >
                {part}
                <ExternalLink className="w-3 h-3 shrink-0" />
              </a>
            );
          }
          return <span key={i}>{part}</span>;
        })}
      </span>
    );
  }

  return <span className="whitespace-pre-wrap">{text}</span>;
}

export default function LocalCard({ local }: { local: LocalData }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="border border-[#333] bg-[#1a1a1a] hover:border-[#ffd700]/40 transition-colors">
      {/* Header row - always visible */}
      <div
        className="flex items-stretch cursor-pointer"
        onClick={() => setExpanded(!expanded)}
      >
        {/* Local Number Badge */}
        <div
          className="bg-[#ffd700] text-black font-bold flex items-center justify-center px-4 min-w-[90px] shrink-0"
          style={{ fontFamily: "var(--font-display)" }}
        >
          <span className="text-2xl">#{local.localNumber}</span>
        </div>

        {/* Location */}
        <div className="flex flex-col justify-center px-4 py-3 border-r border-[#333] min-w-[180px]">
          <span className="text-xs text-[#888] uppercase tracking-widest">
            Location
          </span>
          <span className="text-white font-medium">
            {local.city || "—"}
            {local.state ? `, ${local.state}` : ""}
          </span>
        </div>

        {/* Book Sign Req - PRIORITY */}
        <div className="flex flex-col justify-center px-4 py-3 border-r border-[#333] min-w-[160px]">
          <span className="text-xs text-[#888] uppercase tracking-widest flex items-center gap-1">
            <ClipboardList className="w-3 h-3" />
            Book Sign Req.
          </span>
          <span
            className="font-medium text-sm mt-0.5"
            style={{
              fontFamily: "var(--font-mono)",
              color: local.bookSignReq ? "#ffd700" : "#666",
            }}
          >
            {local.bookSignReq || "—"}
          </span>
        </div>

        {/* Sign Book 2 - PRIORITY */}
        <div className="flex flex-col justify-center px-4 py-3 border-r border-[#333] flex-1 min-w-0">
          <span className="text-xs text-[#888] uppercase tracking-widest flex items-center gap-1">
            <BookOpen className="w-3 h-3" />
            Sign Book 2
          </span>
          <div
            className="font-medium text-sm mt-0.5 truncate"
            style={{ fontFamily: "var(--font-mono)" }}
            onClick={e => e.stopPropagation()}
          >
            {renderLinkOrText(local.signBook2)}
          </div>
        </div>

        {/* Job Line - PRIORITY */}
        <div className="flex flex-col justify-center px-4 py-3 border-r border-[#333] min-w-[160px]">
          <span className="text-xs text-[#888] uppercase tracking-widest flex items-center gap-1">
            <Phone className="w-3 h-3" />
            Job Line
          </span>
          <span
            className="font-medium text-sm mt-0.5"
            style={{ fontFamily: "var(--font-mono)" }}
          >
            {local.jobLine ? (
              <a
                href={`tel:${local.jobLine.replace(/[^0-9+]/g, "")}`}
                className="text-[#ffd700] hover:text-white transition-colors"
                onClick={e => e.stopPropagation()}
              >
                {local.jobLine}
              </a>
            ) : (
              <span className="text-[#666] italic">—</span>
            )}
          </span>
        </div>

        {/* Expand toggle */}
        <div className="flex items-center px-3 text-[#888] hover:text-[#ffd700] transition-colors">
          {expanded ? (
            <ChevronUp className="w-5 h-5" />
          ) : (
            <ChevronDown className="w-5 h-5" />
          )}
        </div>
      </div>

      {/* Expanded details */}
      {expanded && (
        <div className="border-t border-[#333] bg-[#141414]">
          {/* Top priority section - Sign Book 2 full display */}
          {local.signBook2 && (
            <div className="border-b border-[#333] px-6 py-4 bg-[#1c1c0a]/50">
              <div className="flex items-start gap-3">
                <BookOpen className="w-5 h-5 text-[#ffd700] mt-0.5 shrink-0" />
                <div>
                  <h4 className="text-xs text-[#ffd700] uppercase tracking-widest mb-2 font-semibold">
                    Sign Book 2 — Full Details
                  </h4>
                  <div
                    className="text-white text-sm"
                    style={{ fontFamily: "var(--font-mono)" }}
                  >
                    {renderLinkOrText(local.signBook2)}
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-0">
            {/* Contact Info */}
            <div className="border-b border-r border-[#333] px-6 py-4">
              <h4 className="text-xs text-[#888] uppercase tracking-widest mb-3 font-semibold">
                Contact Information
              </h4>
              <div
                className="space-y-2 text-sm"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                {local.address && (
                  <div className="flex items-start gap-2">
                    <MapPin className="w-4 h-4 text-[#ffd700] mt-0.5 shrink-0" />
                    <span className="whitespace-pre-wrap text-[#ccc]">
                      {local.address}
                    </span>
                  </div>
                )}
                {local.phone && (
                  <div className="flex items-center gap-2">
                    <Phone className="w-4 h-4 text-[#ffd700] shrink-0" />
                    <a
                      href={`tel:${local.phone.replace(/[^0-9+]/g, "")}`}
                      className="text-[#ccc] hover:text-[#ffd700] transition-colors"
                    >
                      {local.phone}
                    </a>
                  </div>
                )}
                {local.email && (
                  <div className="flex items-center gap-2">
                    <Mail className="w-4 h-4 text-[#ffd700] shrink-0" />
                    <a
                      href={`mailto:${local.email.trim()}`}
                      className="text-[#ccc] hover:text-[#ffd700] transition-colors break-all"
                    >
                      {local.email}
                    </a>
                  </div>
                )}
                {local.website && (
                  <div className="flex items-center gap-2">
                    <Globe className="w-4 h-4 text-[#ffd700] shrink-0" />
                    {renderLinkOrText(local.website)}
                  </div>
                )}
              </div>
            </div>

            {/* Resign Info */}
            <div className="border-b border-[#333] px-6 py-4">
              <h4 className="text-xs text-[#888] uppercase tracking-widest mb-3 font-semibold">
                Resign Information
              </h4>
              <div
                className="space-y-3 text-sm"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                <div>
                  <span className="text-[#888] text-xs uppercase block mb-1">
                    <Calendar className="w-3 h-3 inline mr-1" />
                    Resign Dates
                  </span>
                  <span className="text-[#ccc]">
                    {local.resignDates || (
                      <span className="text-[#666] italic">—</span>
                    )}
                  </span>
                </div>
                <div>
                  <span className="text-[#888] text-xs uppercase block mb-1">
                    <FileText className="w-3 h-3 inline mr-1" />
                    Resign Procedure
                  </span>
                  <div className="text-[#ccc]">
                    {renderLinkOrText(local.resignProcedure)}
                  </div>
                </div>
                <div>
                  <span className="text-[#888] text-xs uppercase block mb-1">
                    Sign/Resign Info
                  </span>
                  <div className="text-[#ccc]">
                    {renderLinkOrText(local.signResignInfo)}
                  </div>
                </div>
              </div>
            </div>

            {/* Dispatch & Referral */}
            <div className="border-b border-r border-[#333] px-6 py-4">
              <h4 className="text-xs text-[#888] uppercase tracking-widest mb-3 font-semibold">
                Dispatch & Referral
              </h4>
              <div
                className="space-y-3 text-sm"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                <div>
                  <span className="text-[#888] text-xs uppercase block mb-1">
                    Dispatch Info
                  </span>
                  <div className="text-[#ccc]">
                    {renderLinkOrText(local.dispatchInfo)}
                  </div>
                </div>
                <div>
                  <span className="text-[#888] text-xs uppercase block mb-1">
                    Referral Policies
                  </span>
                  <div className="text-[#ccc]">
                    {renderLinkOrText(local.referralPolicies)}
                  </div>
                </div>
              </div>
            </div>

            {/* Jobs & Agreements */}
            <div className="border-b border-[#333] px-6 py-4">
              <h4 className="text-xs text-[#888] uppercase tracking-widest mb-3 font-semibold">
                Jobs & Agreements
              </h4>
              <div
                className="space-y-3 text-sm"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                <div>
                  <span className="text-[#888] text-xs uppercase block mb-1">
                    <Briefcase className="w-3 h-3 inline mr-1" />
                    Job Board
                  </span>
                  <div className="text-[#ccc]">
                    {renderLinkOrText(local.jobBoard)}
                  </div>
                </div>
                <div>
                  <span className="text-[#888] text-xs uppercase block mb-1">
                    <Phone className="w-3 h-3 inline mr-1" />
                    Job Line
                  </span>
                  <span className="text-[#ffd700] font-medium">
                    {local.jobLine ? (
                      <a
                        href={`tel:${local.jobLine.replace(/[^0-9+]/g, "")}`}
                        className="hover:text-white transition-colors"
                      >
                        {local.jobLine}
                      </a>
                    ) : (
                      <span className="text-[#666] italic font-normal">—</span>
                    )}
                  </span>
                </div>
                <div>
                  <span className="text-[#888] text-xs uppercase block mb-1">
                    Outside Agreements
                  </span>
                  <div className="text-[#ccc]">
                    {renderLinkOrText(local.outsideAgreements)}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
