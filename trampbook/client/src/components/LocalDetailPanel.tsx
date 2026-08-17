/*
 * Industrial Brutalism - Detail Panel
 * Full detail view when a local is selected/expanded.
 * Priority: Sign Book 2 (with auto-submit + pre-fill), Book Sign Req, Job Board/Line
 */

import {
  Phone,
  Mail,
  Globe,
  MapPin,
  ClipboardList,
  BookOpen,
  Calendar,
  Briefcase,
  FileText,
  X,
  ExternalLink,
  Hash,
  Building,
  PenLine,
  Clipboard,
  Loader2,
  CheckCircle,
  AlertCircle,
  Zap,
} from "lucide-react";
import LinkRenderer from "./LinkRenderer";
import FormPreFillPanel from "./FormPreFillPanel";
import WatchButton from "./WatchButton";
import BookSignSelector from "./BookSignSelector";
import ShareLocalCard from "./ShareLocalCard";
import type { LocalData } from "@/hooks/useLocalsData";
import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";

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

/** Check if a URL is a UnionActive form (server-side submittable) */
function isUnionActiveForm(url: string | null): boolean {
  if (!url) return false;
  return url.includes("unionactive") || url.includes("form_page.cfm");
}

interface Props {
  local: LocalData;
  onClose: () => void;
}

function FieldRow({
  icon: Icon,
  label,
  children,
  highlight = false,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  children: React.ReactNode;
  highlight?: boolean;
}) {
  return (
    <div
      className={`flex items-start gap-0 border-b border-amber-400/30 last:border-b-0 ${
        highlight ? "bg-amber-950/15" : ""
      }`}
    >
      <div className="flex items-center gap-2 py-3 px-4 min-w-[160px] md:min-w-[200px] shrink-0 border-r border-amber-400/30">
        <Icon
          className={`w-3.5 h-3.5 shrink-0 ${highlight ? "text-amber-400" : "text-amber-400/50"}`}
        />
        <span
          className={`text-[10px] uppercase tracking-[0.15em] font-semibold ${
            highlight ? "text-amber-400" : "text-amber-400/60"
          }`}
        >
          {label}
        </span>
      </div>
      <div
        className="flex-1 py-3 px-4 text-sm text-neutral-200"
        style={{ fontFamily: "var(--font-mono)" }}
      >
        {children}
      </div>
    </div>
  );
}

export default function LocalDetailPanel({ local, onClose }: Props) {
  const [showPreFill, setShowPreFill] = useState(false);
  const [submitStatus, setSubmitStatus] = useState<
    "idle" | "loading" | "success" | "error"
  >("idle");
  const [submitMessage, setSubmitMessage] = useState("");
  const { isAuthenticated } = useAuth();

  const submitFormMutation = trpc.formFill.submitSigningForm.useMutation({
    onSuccess: result => {
      if (result.success) {
        setSubmitStatus("success");
        setSubmitMessage(result.message);
      } else {
        setSubmitStatus("error");
        setSubmitMessage(result.message);
      }
    },
    onError: error => {
      setSubmitStatus("error");
      setSubmitMessage(error.message);
    },
  });

  const jobBoardUrl = local.jobBoardUrl || extractFirstUrl(local.jobBoard);
  const signResignUrl =
    local.signBook2Url || extractFirstUrl(local.signResignInfo);
  const signBook2Url =
    local.signBook2Url || extractFirstUrl(local.signBook2) || signResignUrl;
  const websiteUrl = local.website
    ? local.website.startsWith("http")
      ? local.website
      : `https://${local.website}`
    : null;

  const canAutoSubmit = isUnionActiveForm(signBook2Url);

  const handleAutoSubmit = () => {
    if (!signBook2Url) return;
    if (!isAuthenticated) {
      window.location.href = "/login";
      return;
    }
    setSubmitStatus("loading");
    setSubmitMessage("");
    submitFormMutation.mutate({
      localNumber: local.localNumber,
      url: signBook2Url,
    });
  };

  return (
    <div className="border border-amber-400/30 bg-neutral-950">
      {/* Header - State/City banner */}
      <div className="flex items-stretch border-b border-amber-400/30">
        <div
          className="bg-amber-400 text-black flex items-center justify-center px-6 py-5"
          style={{ fontFamily: "var(--font-display)" }}
        >
          <span className="text-3xl font-bold">#{local.localNumber}</span>
        </div>
        <div className="flex-1 px-5 py-4">
          <div className="flex items-center gap-3">
            <h2
              className="text-xl text-white font-semibold"
              style={{ fontFamily: "var(--font-display)" }}
            >
              IBEW LOCAL {local.localNumber}
            </h2>
            <WatchButton localNumber={local.localNumber} />
            <ShareLocalCard local={local} />
          </div>
          <p className="text-amber-400/70 text-sm mt-0.5">
            {local.city}
            {local.state ? `, ${local.state}` : ""}
          </p>
        </div>
        <button
          onClick={onClose}
          className="px-4 text-amber-400/60 hover:text-amber-400 hover:bg-amber-400/10 transition-colors border-l border-amber-400/30"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Quick Action Bar - Sign Book 2 + Job Board prominent */}
      <div className="flex items-center gap-3 px-5 py-3 bg-neutral-900 border-b border-amber-400/30 flex-wrap">
        {/* Auto-Submit Button (for UnionActive forms) */}
        {canAutoSubmit && (
          <button
            onClick={handleAutoSubmit}
            disabled={submitStatus === "loading"}
            className="inline-flex items-center gap-2 px-4 py-2 bg-green-500 text-black text-xs font-bold uppercase tracking-wider hover:bg-green-400 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitStatus === "loading" ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : submitStatus === "success" ? (
              <CheckCircle className="w-4 h-4" />
            ) : (
              <Zap className="w-4 h-4" />
            )}
            {submitStatus === "loading"
              ? "Submitting..."
              : submitStatus === "success"
                ? "Signed!"
                : "Auto-Sign Book 2"}
          </button>
        )}

        {/* Manual Sign Button (for non-UnionActive forms) */}
        {signBook2Url && !canAutoSubmit && (
          <a
            href={signBook2Url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-4 py-2 bg-green-500 text-black text-xs font-bold uppercase tracking-wider hover:bg-green-400 transition-colors"
          >
            <PenLine className="w-4 h-4" />
            Sign Book 2
            <ExternalLink className="w-3 h-3" />
          </a>
        )}

        {/* Open Form Manually (always available if URL exists) */}
        {signBook2Url && (
          <a
            href={signBook2Url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-3 py-2 border border-green-500/40 text-green-400 text-xs hover:bg-green-500/10 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Open Form
          </a>
        )}

        <button
          onClick={() => setShowPreFill(!showPreFill)}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-bold uppercase tracking-wider transition-colors ${
            showPreFill
              ? "bg-cyan-500 text-black hover:bg-cyan-400"
              : "border border-cyan-500/40 text-cyan-400 hover:bg-cyan-500/10"
          }`}
        >
          <Clipboard className="w-4 h-4" />
          Pre-Fill Info
        </button>
        {jobBoardUrl && (
          <a
            href={jobBoardUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-4 py-2 bg-amber-400 text-black text-xs font-bold uppercase tracking-wider hover:bg-amber-300 transition-colors"
          >
            <Briefcase className="w-4 h-4" />
            Job Board
            <ExternalLink className="w-3 h-3" />
          </a>
        )}
        {local.jobLine && (
          <a
            href={`tel:${local.jobLine.replace(/[^0-9+]/g, "")}`}
            className="inline-flex items-center gap-2 px-4 py-2 border border-amber-400/40 text-amber-400 text-xs hover:bg-amber-400/10 transition-colors"
          >
            <Phone className="w-4 h-4" />
            Job Line: {local.jobLine}
          </a>
        )}
        {websiteUrl && (
          <a
            href={websiteUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-3 py-2 border border-neutral-600 text-neutral-300 text-xs hover:border-neutral-400 transition-colors"
          >
            <Globe className="w-3.5 h-3.5" />
            Website
            <ExternalLink className="w-3 h-3" />
          </a>
        )}
      </div>

      {/* Auto-Submit Status Banner */}
      {submitStatus !== "idle" && (
        <div
          className={`px-5 py-3 border-b border-amber-400/30 flex items-center gap-3 text-sm ${
            submitStatus === "loading"
              ? "bg-blue-950/30 text-blue-300"
              : submitStatus === "success"
                ? "bg-green-950/30 text-green-300"
                : "bg-red-950/30 text-red-300"
          }`}
          style={{ fontFamily: "var(--font-mono)" }}
        >
          {submitStatus === "loading" && (
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
          )}
          {submitStatus === "success" && (
            <CheckCircle className="w-4 h-4 shrink-0" />
          )}
          {submitStatus === "error" && (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span className="text-xs">
            {submitMessage || "Submitting your book signing..."}
          </span>
          {submitStatus !== "loading" && (
            <button
              onClick={() => {
                setSubmitStatus("idle");
                setSubmitMessage("");
              }}
              className="ml-auto text-amber-400/60 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* All Fields */}
      <div className="divide-y divide-neutral-800">
        {/* Basic Info */}
        <FieldRow icon={Hash} label="Local #">
          {local.localNumber}
        </FieldRow>

        <FieldRow icon={Building} label="City">
          {local.city || <span className="text-amber-400/50 italic">—</span>}
        </FieldRow>

        <FieldRow icon={MapPin} label="State">
          {local.state || <span className="text-amber-400/50 italic">—</span>}
        </FieldRow>

        <FieldRow icon={MapPin} label="Address">
          {local.address ? (
            <span className="whitespace-pre-line">{local.address}</span>
          ) : (
            <span className="text-amber-400/50 italic">—</span>
          )}
        </FieldRow>

        <FieldRow icon={Mail} label="Email">
          {local.email ? (
            <a
              href={`mailto:${local.email.trim()}`}
              className="text-amber-400 hover:text-white transition-colors underline underline-offset-2"
            >
              {local.email.trim()}
            </a>
          ) : (
            <span className="text-amber-400/50 italic">—</span>
          )}
        </FieldRow>

        <FieldRow icon={Phone} label="Phone Number">
          {local.phone ? (
            <a
              href={`tel:${local.phone.replace(/[^0-9+]/g, "")}`}
              className="text-amber-400 hover:text-white transition-colors underline underline-offset-2"
            >
              {local.phone}
            </a>
          ) : (
            <span className="text-amber-400/50 italic">—</span>
          )}
        </FieldRow>

        <FieldRow icon={Globe} label="Website/URL">
          {websiteUrl ? (
            <a
              href={websiteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-amber-400 hover:text-white transition-colors underline underline-offset-2 inline-flex items-center gap-1 break-all"
            >
              {local.website}
              <ExternalLink className="w-3 h-3 shrink-0" />
            </a>
          ) : (
            <span className="text-amber-400/50 italic">—</span>
          )}
        </FieldRow>

        {/* Priority Fields */}
        <FieldRow icon={ClipboardList} label="Book Sign Req." highlight>
          {local.bookSignReq || (
            <span className="text-amber-400/50 italic">—</span>
          )}
        </FieldRow>

        <FieldRow icon={BookOpen} label="Sign Book 2" highlight>
          <div className="space-y-2">
            {signBook2Url && canAutoSubmit && (
              <div className="flex items-center gap-2 mb-2">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-green-500/20 text-green-400 text-[10px] uppercase tracking-wider border border-green-500/30">
                  <Zap className="w-3 h-3" />
                  Auto-Submit Available
                </span>
              </div>
            )}
            {signBook2Url && (
              <a
                href={signBook2Url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-3 py-1.5 bg-green-500 text-black text-xs font-bold uppercase tracking-wider hover:bg-green-400 transition-colors"
              >
                <PenLine className="w-3.5 h-3.5" />
                Sign Book 2
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
            {local.signBook2 ? (
              <div className="text-xs">
                <LinkRenderer text={local.signBook2} />
              </div>
            ) : (
              !signBook2Url && (
                <span className="text-amber-400/50 italic">—</span>
              )
            )}
          </div>
        </FieldRow>

        <FieldRow icon={FileText} label="Sign/Resign Info" highlight>
          {signResignUrl ? (
            <div className="space-y-2">
              <a
                href={signResignUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-3 py-1.5 bg-amber-400 text-black text-xs font-bold uppercase tracking-wider hover:bg-amber-300 transition-colors"
              >
                <FileText className="w-3.5 h-3.5" />
                Sign / Resign
                <ExternalLink className="w-3 h-3" />
              </a>
              <div className="text-xs text-amber-400/60 break-all">
                <LinkRenderer text={local.signResignInfo} />
              </div>
            </div>
          ) : (
            <LinkRenderer text={local.signResignInfo} />
          )}
        </FieldRow>

        <FieldRow icon={Calendar} label="Resign Dates">
          {local.resignDates || (
            <span className="text-amber-400/50 italic">—</span>
          )}
        </FieldRow>

        {/* Job Board Section */}
        <FieldRow icon={Briefcase} label="Job Board" highlight>
          <div className="space-y-2">
            {jobBoardUrl ? (
              <a
                href={jobBoardUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-3 py-1.5 bg-amber-400 text-black text-xs font-bold uppercase tracking-wider hover:bg-amber-300 transition-colors"
              >
                <Briefcase className="w-3.5 h-3.5" />
                Open Job Board
                <ExternalLink className="w-3 h-3" />
              </a>
            ) : null}
            {local.jobBoard && (
              <div className="text-xs text-amber-400/70 break-all">
                <LinkRenderer text={local.jobBoard} />
              </div>
            )}
            {!local.jobBoard && (
              <span className="text-amber-400/50 italic">—</span>
            )}
          </div>
        </FieldRow>

        {/* Job Line */}
        {local.jobLine && (
          <FieldRow icon={Phone} label="Job Line" highlight>
            <a
              href={`tel:${local.jobLine.replace(/[^0-9+]/g, "")}`}
              className="inline-flex items-center gap-2 px-3 py-1.5 border border-amber-400/40 text-amber-400 text-xs hover:bg-amber-400/10 transition-colors"
            >
              <Phone className="w-3.5 h-3.5" />
              {local.jobLine}
            </a>
          </FieldRow>
        )}

        {/* Secondary Info */}
        {local.resignProcedure && (
          <FieldRow icon={FileText} label="Resign Procedure">
            <LinkRenderer text={local.resignProcedure} />
          </FieldRow>
        )}

        {local.dispatchInfo && (
          <FieldRow icon={Phone} label="Dispatch Info">
            <LinkRenderer text={local.dispatchInfo} />
          </FieldRow>
        )}

        {local.referralPolicies && (
          <FieldRow icon={FileText} label="Referral Policies">
            <LinkRenderer text={local.referralPolicies} />
          </FieldRow>
        )}

        {local.outsideAgreements && (
          <FieldRow icon={FileText} label="Outside Agreements">
            <LinkRenderer text={local.outsideAgreements} />
          </FieldRow>
        )}
      </div>

      {/* Book Sign Selector - All Books */}
      <BookSignSelector
        localNumber={local.localNumber}
        localName={`${local.city}${local.state ? `, ${local.state}` : ""}`}
      />

      {/* Pre-Fill Panel */}
      {showPreFill && (
        <FormPreFillPanel
          localNumber={local.localNumber}
          signingUrl={signBook2Url || undefined}
          onClose={() => setShowPreFill(false)}
        />
      )}
    </div>
  );
}
