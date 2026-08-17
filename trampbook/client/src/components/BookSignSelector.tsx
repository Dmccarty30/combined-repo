/**
 * BookSignSelector — Scroll/select Book 1, 2, 3, or 4 for any local.
 * User selects book → SLIM composes → preview email to user → user approves → sends.
 * Industrial Brutalism style. Each local shows only the books it carries.
 */
import { useState } from "react";
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Loader2,
  CheckCircle,
  AlertCircle,
  Send,
  Shield,
  Info,
} from "lucide-react";
import { useAuth } from "@/_core/hooks/useAuth";

type BookType = "book1" | "book2" | "book3" | "book4";

interface BookOption {
  type: BookType;
  label: string;
  shortLabel: string;
  description: string;
  color: string;
  bgColor: string;
  borderColor: string;
}

const ALL_BOOKS: BookOption[] = [
  {
    type: "book1",
    label: "Book 1",
    shortLabel: "1",
    description: "Home local members — highest priority dispatch",
    color: "text-green-400",
    bgColor: "bg-green-500",
    borderColor: "border-green-500/40",
  },
  {
    type: "book2",
    label: "Book 2",
    shortLabel: "2",
    description: "Traveling members — standard out-of-work list",
    color: "text-amber-400",
    bgColor: "bg-amber-400",
    borderColor: "border-amber-400/40",
  },
  {
    type: "book3",
    label: "Book 3",
    shortLabel: "3",
    description: "Apprentices and lower classifications",
    color: "text-blue-400",
    bgColor: "bg-blue-500",
    borderColor: "border-blue-500/40",
  },
  {
    type: "book4",
    label: "Book 4",
    shortLabel: "4",
    description: "Non-members / CW / CE — lowest priority",
    color: "text-purple-400",
    bgColor: "bg-purple-500",
    borderColor: "border-purple-500/40",
  },
];

interface Props {
  localNumber: number;
  localName?: string;
  /** Which books this local carries. Defaults to all 4 if not specified. */
  availableBooks?: BookType[];
  onClose?: () => void;
}

export default function BookSignSelector({
  localNumber,
  localName,
  availableBooks,
  onClose,
}: Props) {
  const { isAuthenticated } = useAuth();
  const [expanded, setExpanded] = useState(false);
  const [selectedBook, setSelectedBook] = useState<BookType | null>(null);
  const [status, setStatus] = useState<
    "idle" | "loading" | "success" | "error"
  >("idle");
  const [message, setMessage] = useState("");

  // Filter to only books this local carries (default: all 4)
  const books = availableBooks
    ? ALL_BOOKS.filter(b => availableBooks.includes(b.type))
    : ALL_BOOKS;

  const handleSignBook = async (bookType: BookType) => {
    if (!isAuthenticated) {
      window.location.href = "/login";
      return;
    }

    setSelectedBook(bookType);
    setStatus("loading");
    setMessage("");

    try {
      const res = await fetch("/api/book-sign/initiate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ localNumber, bookType }),
      });

      const data = await res.json();

      if (data.success) {
        setStatus("success");
        setMessage(data.message || "Check your email to review and approve.");
      } else {
        setStatus("error");
        setMessage(data.message || data.error || "Something went wrong.");
      }
    } catch (err: any) {
      setStatus("error");
      setMessage(err.message || "Network error. Try again.");
    }
  };

  const resetStatus = () => {
    setStatus("idle");
    setMessage("");
    setSelectedBook(null);
  };

  return (
    <div className="border border-amber-400/30 bg-neutral-950">
      {/* Header - tap to expand/collapse */}
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center justify-between px-5 py-3 bg-neutral-900 hover:bg-neutral-800 transition-colors border-b border-amber-400/30"
      >
        <div className="flex items-center gap-3">
          <BookOpen className="w-5 h-5 text-amber-400" />
          <span
            className="text-sm font-bold text-white uppercase tracking-wider"
            style={{ fontFamily: "var(--font-display)" }}
          >
            Sign the Books
          </span>
          <span className="text-xs text-amber-400/60">Local {localNumber}</span>
        </div>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-amber-400/60" />
        ) : (
          <ChevronDown className="w-4 h-4 text-amber-400/60" />
        )}
      </button>

      {/* Expanded book list */}
      {expanded && (
        <div className="divide-y divide-amber-400/20">
          {/* Info banner */}
          <div className="px-5 py-3 bg-neutral-900/50 flex items-start gap-3">
            <Shield className="w-4 h-4 text-amber-400/60 mt-0.5 shrink-0" />
            <p className="text-[11px] text-amber-400/60 leading-relaxed">
              Select a book below. SLIM will compose your sign email and send
              you a preview.
              <strong className="text-amber-400/80">
                {" "}
                Nothing sends until you approve it in your email.
              </strong>
            </p>
          </div>

          {/* Book options */}
          {books.map(book => {
            const isSelected = selectedBook === book.type;
            const isLoading = isSelected && status === "loading";
            const isSuccess = isSelected && status === "success";
            const isError = isSelected && status === "error";

            return (
              <div
                key={book.type}
                className={`px-5 py-4 transition-colors ${
                  isSelected ? "bg-neutral-900" : "hover:bg-neutral-900/50"
                }`}
              >
                <div className="flex items-center justify-between gap-4">
                  {/* Book info */}
                  <div className="flex items-center gap-4 flex-1 min-w-0">
                    <div
                      className={`w-10 h-10 ${book.bgColor} text-black flex items-center justify-center font-bold text-lg shrink-0`}
                      style={{ fontFamily: "var(--font-display)" }}
                    >
                      {book.shortLabel}
                    </div>
                    <div className="min-w-0">
                      <div className={`text-sm font-semibold ${book.color}`}>
                        {book.label}
                      </div>
                      <div className="text-[11px] text-neutral-400 truncate">
                        {book.description}
                      </div>
                    </div>
                  </div>

                  {/* Action button */}
                  <button
                    onClick={() => {
                      if (isSuccess || isError) {
                        resetStatus();
                      } else {
                        handleSignBook(book.type);
                      }
                    }}
                    disabled={isLoading}
                    className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-bold uppercase tracking-wider transition-colors shrink-0 ${
                      isLoading
                        ? "bg-neutral-700 text-neutral-400 cursor-not-allowed"
                        : isSuccess
                          ? "bg-green-500/20 text-green-400 border border-green-500/40"
                          : isError
                            ? "bg-red-500/20 text-red-400 border border-red-500/40"
                            : `${book.bgColor} text-black hover:opacity-90`
                    }`}
                  >
                    {isLoading ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Composing...
                      </>
                    ) : isSuccess ? (
                      <>
                        <CheckCircle className="w-3.5 h-3.5" />
                        Check Email
                      </>
                    ) : isError ? (
                      <>
                        <AlertCircle className="w-3.5 h-3.5" />
                        Retry
                      </>
                    ) : (
                      <>
                        <Send className="w-3.5 h-3.5" />
                        Sign
                      </>
                    )}
                  </button>
                </div>

                {/* Status message */}
                {isSelected && message && (
                  <div
                    className={`mt-3 px-4 py-2 text-xs rounded ${
                      isSuccess
                        ? "bg-green-950/30 text-green-300 border border-green-500/20"
                        : "bg-red-950/30 text-red-300 border border-red-500/20"
                    }`}
                    style={{ fontFamily: "var(--font-mono)" }}
                  >
                    {message}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
