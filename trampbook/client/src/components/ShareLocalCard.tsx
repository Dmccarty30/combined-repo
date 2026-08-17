/**
 * ShareLocalCard — One-click share button for any IBEW local.
 * Generates a formatted digital card with all local info.
 * Share via: SMS, Email, Copy Link (uses Web Share API on mobile).
 * Industrial Brutalism style.
 */
import { useState } from "react";
import {
  Share2,
  MessageSquare,
  Mail,
  Link2,
  Check,
  X,
  Phone,
  MapPin,
  Globe,
  Briefcase,
  BookOpen,
} from "lucide-react";
import type { LocalData } from "@/hooks/useLocalsData";

interface Props {
  local: LocalData;
}

export default function ShareLocalCard({ local }: Props) {
  const [showOptions, setShowOptions] = useState(false);
  const [copied, setCopied] = useState(false);

  // Build the shareable URL (updatable without changing the link)
  const shareUrl = `https://ibewtrampguide.com/local/${local.localNumber}`;

  // Build the share text — formatted like a digital business card
  const shareText = buildShareText(local);

  // Build email subject
  const emailSubject = `IBEW Local ${local.localNumber} — ${local.city}${local.state ? `, ${local.state}` : ""}`;

  const handleShare = async () => {
    // Try native Web Share API first (mobile)
    if (navigator.share) {
      try {
        await navigator.share({
          title: `IBEW Local ${local.localNumber}`,
          text: shareText,
          url: shareUrl,
        });
        return;
      } catch {
        // User cancelled or not supported — fall through to manual options
      }
    }
    // Fallback: show share options
    setShowOptions(true);
  };

  const handleSMS = () => {
    const body = encodeURIComponent(`${shareText}\n\n${shareUrl}`);
    window.open(`sms:?body=${body}`, "_blank");
    setShowOptions(false);
  };

  const handleEmail = () => {
    const subject = encodeURIComponent(emailSubject);
    const body = encodeURIComponent(
      `${shareText}\n\n${shareUrl}\n\n— Sent from IBEW Tramp Guide`
    );
    window.open(`mailto:?subject=${subject}&body=${body}`, "_blank");
    setShowOptions(false);
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${shareText}\n\n${shareUrl}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback for older browsers
      const textarea = document.createElement("textarea");
      textarea.value = `${shareText}\n\n${shareUrl}`;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
    setShowOptions(false);
  };

  return (
    <div className="relative inline-flex">
      {/* Share Button */}
      <button
        onClick={handleShare}
        className="inline-flex items-center gap-2 px-4 py-2 border border-amber-400/40 text-amber-400 text-xs font-bold uppercase tracking-wider hover:bg-amber-400/10 transition-colors"
        title="Share this local"
      >
        {copied ? (
          <>
            <Check className="w-4 h-4 text-green-400" />
            <span className="text-green-400">Copied!</span>
          </>
        ) : (
          <>
            <Share2 className="w-4 h-4" />
            Share
          </>
        )}
      </button>

      {/* Share Options Dropdown */}
      {showOptions && (
        <>
          {/* Backdrop */}
          <div
            className="fixed inset-0 z-40"
            onClick={() => setShowOptions(false)}
          />
          {/* Dropdown */}
          <div className="absolute right-0 top-full mt-2 z-50 w-56 bg-neutral-900 border border-amber-400/30 shadow-xl shadow-black/50">
            <div className="px-4 py-3 border-b border-amber-400/20">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-amber-400 uppercase tracking-wider">
                  Share Local {local.localNumber}
                </span>
                <button
                  onClick={() => setShowOptions(false)}
                  className="text-neutral-500 hover:text-amber-400"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <div className="py-1">
              <button
                onClick={handleSMS}
                className="w-full flex items-center gap-3 px-4 py-3 text-sm text-neutral-200 hover:bg-amber-400/10 hover:text-amber-400 transition-colors"
              >
                <MessageSquare className="w-4 h-4 text-green-400" />
                <span>Text / SMS</span>
              </button>
              <button
                onClick={handleEmail}
                className="w-full flex items-center gap-3 px-4 py-3 text-sm text-neutral-200 hover:bg-amber-400/10 hover:text-amber-400 transition-colors"
              >
                <Mail className="w-4 h-4 text-blue-400" />
                <span>Email</span>
              </button>
              <button
                onClick={handleCopyLink}
                className="w-full flex items-center gap-3 px-4 py-3 text-sm text-neutral-200 hover:bg-amber-400/10 hover:text-amber-400 transition-colors"
              >
                <Link2 className="w-4 h-4 text-purple-400" />
                <span>Copy Link</span>
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Build a formatted share text that looks like a digital business card.
 * Unique per local — pulls all available data.
 */
function buildShareText(local: LocalData): string {
  const lines: string[] = [];

  // Header
  lines.push(`⚡ IBEW LOCAL ${local.localNumber}`);
  lines.push(`${local.city}${local.state ? `, ${local.state}` : ""}`);
  lines.push("─────────────────");

  // Contact
  if (local.phone) lines.push(`📞 ${local.phone}`);
  if (local.email) lines.push(`✉️ ${local.email}`);
  if (local.website) lines.push(`🌐 ${local.website}`);
  if (local.address) lines.push(`📍 ${local.address}`);

  // Job info
  if (local.jobBoard || local.jobBoardUrl) {
    lines.push("");
    lines.push("💼 JOB BOARD AVAILABLE");
  }
  if (local.jobLine) lines.push(`📱 Job Line: ${local.jobLine}`);

  // Book signing
  if (local.signBook2 || local.signBook2Url) {
    lines.push("");
    lines.push("📋 BOOK SIGNING AVAILABLE");
  }

  // Footer
  lines.push("");
  lines.push("─────────────────");
  lines.push("IBEW Tramp Guide");
  lines.push("ibewtrampguide.com");

  return lines.join("\n");
}
