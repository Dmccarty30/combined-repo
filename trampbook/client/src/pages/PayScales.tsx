/*
 * Design: Industrial Brutalism - Pay Scales Page
 * PURPOSE: Embed the IBEW Linemen Pay Scale page from unionpayscales.com
 * so linemen can quickly compare wages across locals.
 * Falls back to a direct link if the iframe is blocked.
 */

import { useState } from "react";
import { DollarSign, ExternalLink, AlertTriangle } from "lucide-react";

const PAY_SCALES_URL = "https://unionpayscales.com/trades/ibew-linemen/";

export default function PayScales() {
  const [iframeError, setIframeError] = useState(false);

  return (
    <div className="min-h-screen bg-neutral-950 flex flex-col">
      {/* Header */}
      <div className="border-b border-amber-400/30 bg-neutral-950">
        <div className="px-4 md:px-8 py-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="flex items-center gap-3 mb-1">
                <DollarSign className="w-6 h-6 text-amber-400" />
                <h1
                  className="text-2xl md:text-3xl text-white tracking-tight"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  MFJL PAY SCALES
                </h1>
              </div>
              <p
                className="text-amber-400/60 text-xs md:text-sm ml-9"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                IBEW JOURNEYMAN LINEMEN WAGE RATES BY LOCAL
              </p>
            </div>
            <a
              href={PAY_SCALES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 px-4 py-2 bg-amber-400 text-black text-xs uppercase tracking-wider font-bold hover:bg-amber-300 transition-colors shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Open in New Tab</span>
              <span className="sm:hidden">Open</span>
            </a>
          </div>
        </div>
      </div>

      {/* Iframe or Fallback */}
      {iframeError ? (
        <div className="flex-1 flex items-center justify-center px-4">
          <div className="text-center max-w-md">
            <AlertTriangle className="w-12 h-12 text-amber-400 mx-auto mb-4" />
            <h2
              className="text-xl text-white mb-2"
              style={{ fontFamily: "var(--font-display)" }}
            >
              EMBED BLOCKED
            </h2>
            <p
              className="text-amber-400/60 text-sm mb-6"
              style={{ fontFamily: "var(--font-mono)" }}
            >
              The pay scales website doesn't allow embedding. Click below to view
              it in a new tab.
            </p>
            <a
              href={PAY_SCALES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-6 py-3 bg-amber-400 text-black text-sm uppercase tracking-wider font-bold hover:bg-amber-300 transition-colors"
            >
              <DollarSign className="w-4 h-4" />
              View IBEW Linemen Pay Scales
              <ExternalLink className="w-4 h-4" />
            </a>
            <p
              className="text-neutral-700 text-xs mt-6"
              style={{ fontFamily: "var(--font-mono)" }}
            >
              Source: unionpayscales.com
            </p>
          </div>
        </div>
      ) : (
        <div className="flex-1 relative">
          <iframe
            src={PAY_SCALES_URL}
            className="w-full h-[calc(100vh-140px)] min-h-[400px] border-0"
            title="IBEW Linemen Pay Scales"
            loading="lazy"
            onError={() => setIframeError(true)}
          />
          {/* Fallback detection: if iframe loads but content is blocked, show link */}
          <div className="absolute bottom-0 left-0 right-0 bg-neutral-950/90 border-t border-amber-400/30 px-4 py-2 flex items-center justify-between">
            <span
              className="text-[10px] text-amber-400/50 uppercase tracking-widest"
              style={{ fontFamily: "var(--font-mono)" }}
            >
              Source: unionpayscales.com/trades/ibew-linemen
            </span>
            <div className="flex items-center gap-3">
              <button
                onClick={() => setIframeError(true)}
                className="text-[10px] text-amber-400/50 hover:text-amber-400/70 uppercase tracking-widest transition-colors"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                Not loading?
              </button>
              <a
                href={PAY_SCALES_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1 text-[10px] text-amber-400 hover:text-amber-300 uppercase tracking-widest transition-colors"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                Open Direct
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
