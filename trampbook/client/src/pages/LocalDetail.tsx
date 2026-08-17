/**
 * LocalDetail — Standalone page for a single IBEW local.
 * Accessed via /local/:number (shareable link).
 * Shows full local info with BookSignSelector and ShareLocalCard.
 * Industrial Brutalism style.
 */
import { useRoute } from "wouter";
import { trpc } from "@/lib/trpc";
import { Loader2, ArrowLeft, Zap } from "lucide-react";
import { Link } from "wouter";
import LocalDetailPanel from "@/components/LocalDetailPanel";

export default function LocalDetail() {
  const [, params] = useRoute("/local/:number");
  const localNumber = params?.number ? parseInt(params.number, 10) : 0;

  const { data: local, isLoading, error } = trpc.locals.getByNumber.useQuery(
    { localNumber },
    { enabled: localNumber > 0 }
  );

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="flex items-center gap-3 text-amber-400">
          <Loader2 className="w-6 h-6 animate-spin" />
          <span className="text-sm uppercase tracking-wider">Loading Local {localNumber}...</span>
        </div>
      </div>
    );
  }

  if (error || !local) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <Zap className="w-10 h-10 text-amber-400/30" />
        <p className="text-neutral-400 text-sm">
          {error ? "Error loading local data." : `Local ${localNumber} not found.`}
        </p>
        <Link
          href="/"
          className="inline-flex items-center gap-2 px-4 py-2 border border-amber-400/40 text-amber-400 text-xs uppercase tracking-wider hover:bg-amber-400/10 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Directory
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 py-6">
      {/* Back nav */}
      <Link
        href="/"
        className="inline-flex items-center gap-2 mb-4 px-3 py-1.5 text-amber-400/70 text-xs uppercase tracking-wider hover:text-amber-400 transition-colors"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        All Locals
      </Link>

      {/* Full detail panel */}
      <LocalDetailPanel
        local={local as any}
        onClose={() => { window.location.href = "/"; }}
      />
    </div>
  );
}
