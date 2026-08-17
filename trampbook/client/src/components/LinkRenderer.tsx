import { ExternalLink } from "lucide-react";

function isUrl(text: string): boolean {
  if (!text) return false;
  const t = text.trim();
  return (
    t.startsWith("http://") || t.startsWith("https://") || t.startsWith("www.")
  );
}

function makeHref(url: string): string {
  const t = url.trim();
  return t.startsWith("www.") ? `https://${t}` : t;
}

interface Props {
  text: string;
  className?: string;
  linkClassName?: string;
  truncateUrl?: boolean;
}

export default function LinkRenderer({
  text,
  className = "",
  linkClassName = "text-amber-400 underline underline-offset-2 hover:text-white transition-colors",
  truncateUrl = false,
}: Props) {
  if (!text) return <span className="text-amber-400/50 italic">—</span>;

  // If the whole thing is a URL
  if (isUrl(text.trim())) {
    const href = makeHref(text.trim());
    const display =
      truncateUrl && text.length > 60
        ? text.substring(0, 57) + "..."
        : text.trim();
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={`${linkClassName} inline-flex items-center gap-1 break-all ${className}`}
      >
        {display}
        <ExternalLink className="w-3 h-3 shrink-0" />
      </a>
    );
  }

  // Check for embedded URLs
  const urlRegex = /(https?:\/\/[^\s,)]+|www\.[^\s,)]+)/g;
  const matches = text.match(urlRegex);

  if (matches && matches.length > 0) {
    const parts = text.split(urlRegex);
    return (
      <span className={`break-all ${className}`}>
        {parts.map((part, i) => {
          if (matches.includes(part)) {
            const href = makeHref(part);
            const display =
              truncateUrl && part.length > 50
                ? part.substring(0, 47) + "..."
                : part;
            return (
              <a
                key={i}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className={`${linkClassName} inline-flex items-center gap-1`}
              >
                {display}
                <ExternalLink className="w-3 h-3 shrink-0" />
              </a>
            );
          }
          return <span key={i}>{part}</span>;
        })}
      </span>
    );
  }

  return <span className={`whitespace-pre-wrap ${className}`}>{text}</span>;
}
