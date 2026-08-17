import { useState, useEffect, useMemo } from "react";
import { trpc } from "@/lib/trpc";

export interface LocalData {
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
  // New fields from DB
  jobBoardUrl: string;
  signBook2Url: string;
  // Map coordinates
  lat?: string | null;
  lng?: string | null;
}

export function useLocalsData() {
  const [data, setData] = useState<LocalData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Try tRPC first, fallback to static JSON
  const {
    data: dbLocals,
    isLoading: trpcLoading,
    error: trpcError,
  } = trpc.locals.list.useQuery(undefined, {
    retry: 1,
    staleTime: 5 * 60 * 1000, // 5 min cache
  });

  useEffect(() => {
    if (trpcLoading) return;

    if (dbLocals && dbLocals.length > 0) {
      // Map DB data to LocalData interface
      const mapped: LocalData[] = dbLocals
        .filter(
          (item: any) =>
            item.localNumber && item.state && !item.state.includes("ADD LOCAL")
        )
        .map((item: any) => ({
          localNumber: item.localNumber,
          state: item.state || "",
          city: item.city || "",
          address: item.address || "",
          email: item.email || "",
          phone: item.phone || "",
          website: item.website || "",
          bookSignReq: item.bookSignReq || "",
          signBook2: item.signBook2 || "",
          dispatchInfo: item.contactDispatch || "",
          signResignInfo: item.signResignInfo || "",
          resignDates: item.resignDates || "",
          resignProcedure: item.howToResign || "",
          referralPolicies: item.policiesProc || "",
          outsideAgreements: item.outsideAgreements || "",
          jobBoard: item.jobBoard || "",
          jobLine: item.jobLine || "",
          jobBoardUrl: item.jobBoardUrl || "",
          signBook2Url: item.signBook2Url || "",
          lat: item.lat || null,
          lng: item.lng || null,
        }));
      setData(mapped);
      setLoading(false);
      return;
    }

    // Fallback to static JSON
    fetch("/locals_data.json")
      .then(res => {
        if (!res.ok) throw new Error("Failed to load data");
        return res.json();
      })
      .then((json: any[]) => {
        const valid = json
          .filter(
            item =>
              item.localNumber &&
              item.state &&
              !item.state.includes("ADD LOCAL")
          )
          .map(item => ({
            ...item,
            jobBoardUrl: extractUrls(item.jobBoard || "")[0] || "",
            signBook2Url:
              extractUrls(item.signBook2 || "")[0] ||
              extractUrls(item.signResignInfo || "")[0] ||
              "",
          }));
        setData(valid);
        setLoading(false);
      })
      .catch(err => {
        setError(err.message);
        setLoading(false);
      });
  }, [dbLocals, trpcLoading]);

  const states = useMemo(() => {
    const s = new Set(data.map(d => d.state).filter(Boolean));
    return Array.from(s).sort();
  }, [data]);

  const localsWithJobBoard = useMemo(
    () => data.filter(d => d.jobBoard || d.jobLine),
    [data]
  );

  const localsWithSignBook2 = useMemo(
    () => data.filter(d => d.signBook2 || d.signBook2Url || d.signResignInfo),
    [data]
  );

  return {
    data,
    loading,
    error,
    states,
    localsWithJobBoard,
    localsWithSignBook2,
  };
}

// Helper: detect if a string contains a URL
export function extractUrls(text: string): string[] {
  if (!text) return [];
  const urlRegex = /(https?:\/\/[^\s,)]+|www\.[^\s,)]+)/g;
  return text.match(urlRegex) || [];
}

export function isUrl(text: string): boolean {
  if (!text) return false;
  const trimmed = text.trim();
  return (
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("www.")
  );
}

export function makeHref(url: string): string {
  return url.startsWith("www.") ? `https://${url}` : url;
}
