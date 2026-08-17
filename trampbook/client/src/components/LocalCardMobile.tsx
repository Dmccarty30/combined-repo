/*
 * Design: Industrial Brutalism - Mobile variant
 * - Stacked layout for narrow screens
 * - Priority fields (Job Line, Book Sign Req, Sign Book 2) shown first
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

function renderLinkOrText(text: string) {
  if (!text) return <span className="text-[#666] italic">—</span>;

  if (isUrl(text)) {
    const href = text.startsWith("www.") ? `https://${text}` : text;
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="text-[#ffd700] underline underline-offset-2 hover:text-white transition-colors inline-flex items-center gap-1 break-all text-xs"
      >
        {text.length > 50 ? text.substring(0, 50) + "..." : text}
        <ExternalLink className="w-3 h-3 shrink-0" />
      </a>
    );
  }

  const urlRegex = /(https?:\/\/[^\s,]+|www\.[^\s,]+)/g;
  const matches = text.match(urlRegex);
  if (matches && matches.length > 0) {
    const parts = text.split(urlRegex);
    return (
      <span className="break-all text-xs">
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
                {part.length > 40 ? part.substring(0, 40) + "..." : part}
                <ExternalLink className="w-3 h-3 shrink-0" />
              </a>
            );
          }
          return <span key={i}>{part}</span>;
        })}
      </span>
    );
  }

  return <span className="whitespace-pre-wrap text-xs">{text}</span>;
}

export default function LocalCardMobile({ local }: { local: LocalData }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="border border-[#333] bg-[#1a1a1a]">
      {/* Header */}
      <div
        className="flex items-center cursor-pointer"
        onClick={() => setExpanded(!expanded)}
      >
        <div
          className="bg-[#ffd700] text-black font-bold flex items-center justify-center px-3 py-3 min-w-[70px]"
          style={{ fontFamily: "var(--font-display)" }}
        >
          <span className="text-lg">#{local.localNumber}</span>
        </div>
        <div className="flex-1 px-3 py-2">
          <div className="text-white font-medium text-sm">
            {local.city || "—"}
            {local.state ? `, ${local.state}` : ""}
          </div>
          <div className="flex gap-3 mt-1 text-xs">
            <span className="text-[#888]">
              Book:{" "}
              <span className="text-[#ffd700]">{local.bookSignReq || "—"}</span>
            </span>
            {local.jobLine && (
              <span className="text-[#888]">
                Job Line:{" "}
                <span className="text-[#ffd700]">{local.jobLine}</span>
              </span>
            )}
          </div>
        </div>
        <div className="px-3 text-[#888]">
          {expanded ? (
            <ChevronUp className="w-4 h-4" />
          ) : (
            <ChevronDown className="w-4 h-4" />
          )}
        </div>
      </div>

      {/* Expanded */}
      {expanded && (
        <div className="border-t border-[#333] bg-[#141414] px-4 py-4 space-y-4">
          {/* Priority Fields */}
          <div className="space-y-3">
            <div className="bg-[#1c1c0a]/60 border border-[#ffd700]/20 p-3">
              <div className="flex items-center gap-2 mb-1">
                <ClipboardList className="w-4 h-4 text-[#ffd700]" />
                <span className="text-xs text-[#ffd700] uppercase tracking-widest font-semibold">
                  Book Sign Req.
                </span>
              </div>
              <p
                className="text-white text-sm"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                {local.bookSignReq || (
                  <span className="text-[#666] italic">—</span>
                )}
              </p>
            </div>

            <div className="bg-[#1c1c0a]/60 border border-[#ffd700]/20 p-3">
              <div className="flex items-center gap-2 mb-1">
                <BookOpen className="w-4 h-4 text-[#ffd700]" />
                <span className="text-xs text-[#ffd700] uppercase tracking-widest font-semibold">
                  Sign Book 2
                </span>
              </div>
              <div
                className="text-white text-sm"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                {renderLinkOrText(local.signBook2)}
              </div>
            </div>

            <div className="bg-[#1c1c0a]/60 border border-[#ffd700]/20 p-3">
              <div className="flex items-center gap-2 mb-1">
                <Phone className="w-4 h-4 text-[#ffd700]" />
                <span className="text-xs text-[#ffd700] uppercase tracking-widest font-semibold">
                  Job Line
                </span>
              </div>
              {local.jobLine ? (
                <a
                  href={`tel:${local.jobLine.replace(/[^0-9+]/g, "")}`}
                  className="text-white text-sm hover:text-[#ffd700] transition-colors"
                  style={{ fontFamily: "var(--font-mono)" }}
                >
                  {local.jobLine}
                </a>
              ) : (
                <span className="text-[#666] italic text-sm">—</span>
              )}
            </div>
          </div>

          {/* Contact */}
          <div>
            <h4 className="text-xs text-[#888] uppercase tracking-widest mb-2 font-semibold">
              Contact
            </h4>
            <div
              className="space-y-2 text-xs"
              style={{ fontFamily: "var(--font-mono)" }}
            >
              {local.address && (
                <div className="flex items-start gap-2">
                  <MapPin className="w-3 h-3 text-[#ffd700] mt-0.5 shrink-0" />
                  <span className="text-[#ccc] whitespace-pre-wrap">
                    {local.address}
                  </span>
                </div>
              )}
              {local.phone && (
                <div className="flex items-center gap-2">
                  <Phone className="w-3 h-3 text-[#ffd700] shrink-0" />
                  <a
                    href={`tel:${local.phone.replace(/[^0-9+]/g, "")}`}
                    className="text-[#ccc] hover:text-[#ffd700]"
                  >
                    {local.phone}
                  </a>
                </div>
              )}
              {local.email && (
                <div className="flex items-center gap-2">
                  <Mail className="w-3 h-3 text-[#ffd700] shrink-0" />
                  <a
                    href={`mailto:${local.email.trim()}`}
                    className="text-[#ccc] hover:text-[#ffd700] break-all"
                  >
                    {local.email}
                  </a>
                </div>
              )}
              {local.website && (
                <div className="flex items-center gap-2">
                  <Globe className="w-3 h-3 text-[#ffd700] shrink-0" />
                  {renderLinkOrText(local.website)}
                </div>
              )}
            </div>
          </div>

          {/* Resign */}
          <div>
            <h4 className="text-xs text-[#888] uppercase tracking-widest mb-2 font-semibold">
              Resign Info
            </h4>
            <div
              className="space-y-2 text-xs"
              style={{ fontFamily: "var(--font-mono)" }}
            >
              <div>
                <span className="text-[#888] block mb-0.5">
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
                <span className="text-[#888] block mb-0.5">
                  <FileText className="w-3 h-3 inline mr-1" />
                  Procedure
                </span>
                <div className="text-[#ccc]">
                  {renderLinkOrText(local.resignProcedure)}
                </div>
              </div>
              <div>
                <span className="text-[#888] block mb-0.5">
                  Sign/Resign Info
                </span>
                <div className="text-[#ccc]">
                  {renderLinkOrText(local.signResignInfo)}
                </div>
              </div>
            </div>
          </div>

          {/* Jobs */}
          <div>
            <h4 className="text-xs text-[#888] uppercase tracking-widest mb-2 font-semibold">
              Jobs & Agreements
            </h4>
            <div
              className="space-y-2 text-xs"
              style={{ fontFamily: "var(--font-mono)" }}
            >
              <div>
                <span className="text-[#888] block mb-0.5">
                  <Briefcase className="w-3 h-3 inline mr-1" />
                  Job Board
                </span>
                <div className="text-[#ccc]">
                  {renderLinkOrText(local.jobBoard)}
                </div>
              </div>
              <div>
                <span className="text-[#888] block mb-0.5">Dispatch Info</span>
                <div className="text-[#ccc]">
                  {renderLinkOrText(local.dispatchInfo)}
                </div>
              </div>
              <div>
                <span className="text-[#888] block mb-0.5">
                  Referral Policies
                </span>
                <div className="text-[#ccc]">
                  {renderLinkOrText(local.referralPolicies)}
                </div>
              </div>
              <div>
                <span className="text-[#888] block mb-0.5">
                  Outside Agreements
                </span>
                <div className="text-[#ccc]">
                  {renderLinkOrText(local.outsideAgreements)}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
