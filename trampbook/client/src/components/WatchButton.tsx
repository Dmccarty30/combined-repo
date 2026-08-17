/**
 * WatchButton — Star toggle for watching/unwatching a local union.
 * Uses optimistic updates for instant feedback.
 */

import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";

import { Star } from "lucide-react";
import { toast } from "sonner";

interface WatchButtonProps {
  localNumber: number;
  /** Compact mode for inline use in rows */
  compact?: boolean;
  /** Optional class overrides */
  className?: string;
}

export default function WatchButton({
  localNumber,
  compact = false,
  className = "",
}: WatchButtonProps) {
  const { isAuthenticated } = useAuth();
  const utils = trpc.useUtils();

  const { data: watchedNumbers = [], isLoading } =
    trpc.watchList.watchedNumbers.useQuery(undefined, {
      enabled: isAuthenticated,
    });

  const isWatched = watchedNumbers.includes(localNumber);

  const addMutation = trpc.watchList.add.useMutation({
    onMutate: async () => {
      await utils.watchList.watchedNumbers.cancel();
      const prev = utils.watchList.watchedNumbers.getData();
      utils.watchList.watchedNumbers.setData(undefined, old =>
        old ? [...old, localNumber] : [localNumber]
      );
      return { prev };
    },
    onError: (_err, _vars, context) => {
      if (context?.prev) {
        utils.watchList.watchedNumbers.setData(undefined, context.prev);
      }
      toast.error("Failed to add to watch list");
    },
    onSettled: () => {
      utils.watchList.watchedNumbers.invalidate();
      utils.watchList.list.invalidate();
    },
  });

  const removeMutation = trpc.watchList.remove.useMutation({
    onMutate: async () => {
      await utils.watchList.watchedNumbers.cancel();
      const prev = utils.watchList.watchedNumbers.getData();
      utils.watchList.watchedNumbers.setData(undefined, old =>
        old ? old.filter(n => n !== localNumber) : []
      );
      return { prev };
    },
    onError: (_err, _vars, context) => {
      if (context?.prev) {
        utils.watchList.watchedNumbers.setData(undefined, context.prev);
      }
      toast.error("Failed to remove from watch list");
    },
    onSettled: () => {
      utils.watchList.watchedNumbers.invalidate();
      utils.watchList.list.invalidate();
    },
  });

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();

    if (!isAuthenticated) {
      toast("Sign in to watch locals", {
        action: {
          label: "Sign In",
          onClick: () => {
            window.location.href = "/login";
          },
        },
      });
      return;
    }

    if (isWatched) {
      removeMutation.mutate({ localNumber });
      toast.success(`Removed Local #${localNumber} from watch list`);
    } else {
      addMutation.mutate({ localNumber });
      toast.success(`Added Local #${localNumber} to watch list`);
    }
  };

  const isPending = addMutation.isPending || removeMutation.isPending;

  if (compact) {
    return (
      <button
        onClick={handleClick}
        disabled={isPending || isLoading}
        className={`p-1 transition-colors ${
          isWatched
            ? "text-amber-400 hover:text-amber-300"
            : "text-amber-400/50 hover:text-amber-400"
        } ${isPending ? "opacity-50" : ""} ${className}`}
        title={isWatched ? "Remove from watch list" : "Add to watch list"}
      >
        <Star className="w-4 h-4" fill={isWatched ? "currentColor" : "none"} />
      </button>
    );
  }

  return (
    <button
      onClick={handleClick}
      disabled={isPending || isLoading}
      className={`flex items-center gap-1.5 px-3 py-1.5 text-[10px] uppercase tracking-widest border transition-colors ${
        isWatched
          ? "bg-amber-400/10 text-amber-400 border-amber-400/40 hover:bg-amber-400/20"
          : "bg-neutral-900 text-amber-400/60 border-amber-400/30 hover:border-amber-400/40 hover:text-amber-400"
      } ${isPending ? "opacity-50" : ""} ${className}`}
      style={{ fontFamily: "var(--font-mono)" }}
    >
      <Star
        className="w-3.5 h-3.5"
        fill={isWatched ? "currentColor" : "none"}
      />
      {isWatched ? "WATCHING" : "WATCH"}
    </button>
  );
}
