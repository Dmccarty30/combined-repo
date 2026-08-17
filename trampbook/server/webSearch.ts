/**
 * Web Search Module for SLIM
 * 
 * Provides real-time internet search capability so SLIM can answer
 * questions with current information (job calls, news, IBEW updates, etc.)
 * 
 * Uses DuckDuckGo HTML search (no API key required) + basic web scraping.
 */

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

/**
 * Search the web using DuckDuckGo HTML endpoint (no API key needed)
 */
export async function webSearch(query: string, maxResults = 5): Promise<SearchResult[]> {
  try {
    const encodedQuery = encodeURIComponent(query);
    const url = `https://html.duckduckgo.com/html/?q=${encodedQuery}`;
    
    const response = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml",
        "Accept-Language": "en-US,en;q=0.9",
      },
    });

    if (!response.ok) {
      console.warn(`[WebSearch] DuckDuckGo returned ${response.status}`);
      return [];
    }

    const html = await response.text();
    return parseDuckDuckGoResults(html, maxResults);
  } catch (err) {
    console.warn("[WebSearch] Search failed:", err);
    return [];
  }
}

/**
 * Parse DuckDuckGo HTML results page
 */
function parseDuckDuckGoResults(html: string, maxResults: number): SearchResult[] {
  const results: SearchResult[] = [];
  
  // DuckDuckGo HTML results are in <a class="result__a"> tags
  const resultRegex = /<a[^>]*class="result__a"[^>]*href="([^"]*)"[^>]*>(.*?)<\/a>[\s\S]*?<a[^>]*class="result__snippet"[^>]*>(.*?)<\/a>/g;
  
  let match;
  while ((match = resultRegex.exec(html)) !== null && results.length < maxResults) {
    const rawUrl = match[1];
    const title = stripHtml(match[2]);
    const snippet = stripHtml(match[3]);
    
    // DuckDuckGo wraps URLs in a redirect - extract the actual URL
    const actualUrl = extractDDGUrl(rawUrl);
    
    if (title && actualUrl) {
      results.push({ title, url: actualUrl, snippet });
    }
  }

  // Fallback: try alternative parsing if regex didn't match
  if (results.length === 0) {
    const altRegex = /<a[^>]*rel="nofollow"[^>]*class="result__url"[^>]*href="([^"]*)"[^>]*>(.*?)<\/a>/g;
    const snippetRegex = /<a[^>]*class="result__snippet"[^>]*>(.*?)<\/a>/g;
    const titleRegex = /<a[^>]*class="result__a"[^>]*>(.*?)<\/a>/g;
    
    const urls: string[] = [];
    const titles: string[] = [];
    const snippets: string[] = [];
    
    let m;
    while ((m = altRegex.exec(html)) !== null) urls.push(extractDDGUrl(m[1]));
    while ((m = titleRegex.exec(html)) !== null) titles.push(stripHtml(m[1]));
    while ((m = snippetRegex.exec(html)) !== null) snippets.push(stripHtml(m[1]));
    
    for (let i = 0; i < Math.min(titles.length, maxResults); i++) {
      results.push({
        title: titles[i] || "",
        url: urls[i] || "",
        snippet: snippets[i] || "",
      });
    }
  }

  return results;
}

/**
 * Extract actual URL from DuckDuckGo redirect wrapper
 */
function extractDDGUrl(rawUrl: string): string {
  if (rawUrl.includes("uddg=")) {
    const match = rawUrl.match(/uddg=([^&]*)/);
    if (match) return decodeURIComponent(match[1]);
  }
  if (rawUrl.startsWith("//")) return "https:" + rawUrl;
  if (rawUrl.startsWith("http")) return rawUrl;
  return rawUrl;
}

/**
 * Strip HTML tags from a string
 */
function stripHtml(html: string): string {
  return html
    .replace(/<[^>]*>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&nbsp;/g, " ")
    .trim();
}

/**
 * Fetch and extract text content from a URL (basic web scraping)
 */
export async function fetchPageContent(url: string, maxChars = 3000): Promise<string> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml",
      },
    });
    clearTimeout(timeout);

    if (!response.ok) return "";
    
    const html = await response.text();
    
    // Extract main content - strip scripts, styles, nav, footer
    let text = html
      .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, "")
      .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "")
      .replace(/<nav[^>]*>[\s\S]*?<\/nav>/gi, "")
      .replace(/<footer[^>]*>[\s\S]*?<\/footer>/gi, "")
      .replace(/<header[^>]*>[\s\S]*?<\/header>/gi, "")
      .replace(/<[^>]*>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    
    return text.slice(0, maxChars);
  } catch {
    return "";
  }
}

/**
 * Perform a search and return formatted context for the AI
 */
export async function searchForContext(query: string): Promise<string> {
  const results = await webSearch(query, 5);
  
  if (results.length === 0) {
    return "No search results found.";
  }

  let context = `Web search results for "${query}":\n\n`;
  for (let i = 0; i < results.length; i++) {
    const r = results[i];
    context += `${i + 1}. ${r.title}\n   URL: ${r.url}\n   ${r.snippet}\n\n`;
  }
  
  return context;
}

/**
 * Determine if a user's question needs web search
 * (called by the AI orchestration layer)
 */
export function needsWebSearch(message: string): boolean {
  const searchTriggers = [
    /what('s| is) (the )?(latest|current|new|recent|today)/i,
    /right now/i,
    /this (week|month|year)/i,
    /how (much|many) (does|do|is|are)/i,
    /where (can|do|is)/i,
    /when (is|does|will|did)/i,
    /news about/i,
    /update(s)? (on|about|for)/i,
    /search (for|the)/i,
    /look up/i,
    /find (me|out|information)/i,
    /tell me about .{20,}/i, // Long specific questions
    /what (locals|unions) (have|are|with)/i,
    /open calls/i,
    /job (calls|openings|postings|listings)/i,
    /per diem/i,
    /wage (rate|scale)/i,
    /weather/i,
    /storm (alert|warning|update|roster)/i,
    /contract (update|negotiation|ratif)/i,
    /ibew (news|update|convention)/i,
    /neca/i,
  ];

  return searchTriggers.some(trigger => trigger.test(message));
}

/**
 * Get current date/time context string
 */
export function getCurrentTimeContext(): string {
  const now = new Date();
  const options: Intl.DateTimeFormatOptions = {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/New_York",
    timeZoneName: "short",
  };
  return `Current date and time: ${now.toLocaleDateString("en-US", options)}`;
}
