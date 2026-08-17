/**
 * Enhanced Dual-Backend AI Module — SLIM
 *
 * Tries local Ollama first (fast, private, free), falls back to an OpenAI-compatible cloud LLM.
 *
 * Features (merged):
 * - Model switching (llama3.2:3b, llama3.1:8b, MiniMax M3, platform LLM)
 * - SSE streaming responses
 * - Conversation persistence (save/load/export)
 * - API key authentication for programmatic access
 * - Web scraping with AI summarization
 * - Premium model support via Ollama Cloud API key
 * - Job call analysis, summaries, recommendations
 *
 * Architecture:
 * - Ollama runs on localhost:11434 with configurable models
 * - Cloud fallback uses the built-in Forge API (Gemini 2.5 Flash)
 * - Premium models (MiniMax M3) use Ollama Cloud with Bearer auth
 * - Health checks cached for 30s to avoid repeated pings
 * - Response includes `backend` field so UI knows which model answered
 */
import type { Response as ExpressResponse } from "express";
import { invokeLLM, type Message, type InvokeResult } from "./_core/llm";
import { createHash, randomBytes } from "crypto";

const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || process.env.OLLAMA_HOST || "http://localhost:11434";
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || "llama3.2:3b";
const OLLAMA_API_KEY = process.env.OLLAMA_API_KEY || "";

// Cache Ollama availability for 30 seconds
let ollamaAvailable: boolean | null = null;
let ollamaLastCheck = 0;
const CACHE_TTL_MS = 30_000;
const SERVER_START_TIME = Date.now();

export function resetBackendCache() {
  ollamaAvailable = null;
  ollamaLastCheck = 0;
}

/** Returns true if a model requires the Ollama Cloud API key */
function isPremiumModel(model?: string): boolean {
  return !!model && model.endsWith(":cloud");
}

/** Returns auth headers for Ollama requests — adds Bearer token for cloud models */
function ollamaHeaders(model?: string): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (isPremiumModel(model) && OLLAMA_API_KEY) {
    headers["Authorization"] = `Bearer ${OLLAMA_API_KEY}`;
  }
  return headers;
}

async function isOllamaAvailable(): Promise<boolean> {
  const now = Date.now();
  if (ollamaAvailable !== null && now - ollamaLastCheck < CACHE_TTL_MS) {
    return ollamaAvailable;
  }
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    const res = await fetch(`${OLLAMA_BASE_URL}/api/tags`, {
      signal: controller.signal,
    });
    clearTimeout(timeout);
    ollamaAvailable = res.ok;
  } catch {
    ollamaAvailable = false;
  }
  ollamaLastCheck = now;
  return ollamaAvailable;
}

function isPlatformLLMAvailable(): boolean {
  return !!(process.env.BUILT_IN_FORGE_API_URL && process.env.BUILT_IN_FORGE_API_KEY);
}

export type ActiveBackend = "ollama" | "cloud" | "platform";

async function getActiveBackend(): Promise<ActiveBackend> {
  if (await isOllamaAvailable()) return "ollama";
  if (isPlatformLLMAvailable()) return "platform";
  return "cloud";
}

/**
 * Chat with Ollama directly
 */
async function ollamaChat(
  messages: Array<{ role: string; content: string }>,
  model?: string
): Promise<{ content: string; model: string; backend: "ollama"; stats?: any }> {
  const useModel = model || OLLAMA_MODEL;
  const response = await fetch(`${OLLAMA_BASE_URL}/api/chat`, {
    method: "POST",
    headers: ollamaHeaders(useModel),
    body: JSON.stringify({
      model: useModel,
      messages: messages.map((m) => ({ role: m.role, content: m.content })),
      stream: false,
      options: {
        temperature: 0.6,
        num_predict: 1024,
        num_ctx: 2048,
        repeat_penalty: 1.1,
        top_k: 40,
        top_p: 0.9,
        num_thread: 2,
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`Ollama error: ${response.status} ${response.statusText}`);
  }

  const data = (await response.json()) as {
    message: { content: string };
    total_duration?: number;
    eval_count?: number;
    eval_duration?: number;
  };

  return {
    content: data.message?.content || "No response",
    model: useModel,
    backend: "ollama",
    stats: {
      totalDuration: data.total_duration,
      evalCount: data.eval_count,
      evalDuration: data.eval_duration,
    },
  };
}

/**
 * Chat with cloud LLM (Forge API / Platform LLM)
 */
async function cloudChat(
  messages: Array<{ role: string; content: string }>
): Promise<{ content: string; model: string; backend: "cloud" }> {
  const llmMessages: Message[] = messages.map((m) => ({
    role: m.role as "system" | "user" | "assistant",
    content: m.content,
  }));
  const result: InvokeResult = await invokeLLM({ messages: llmMessages });
  const content =
    typeof result.choices[0].message.content === "string"
      ? result.choices[0].message.content
      : "";
  return {
    content,
    model: result.model,
    backend: "cloud",
  };
}

export type AIResponse = {
  content: string;
  model: string;
  backend: ActiveBackend;
  stats?: any;
};

/**
 * Main dual-backend chat function.
 * Tries Ollama first, falls back to cloud LLM.
 * Supports model switching for premium/specific models.
 */
export async function aiChat(
  messages: Array<{ role: string; content: string }>,
  options?: { preferCloud?: boolean; model?: string }
): Promise<AIResponse> {
  if (options?.preferCloud) {
    return cloudChat(messages);
  }
  if (options?.model && isPremiumModel(options.model)) {
    if (!OLLAMA_API_KEY) {
      return cloudChat(messages);
    }
  }
  if (options?.model === "platform-llm") {
    return cloudChat(messages);
  }
  if (await isOllamaAvailable()) {
    try {
      return await ollamaChat(messages, options?.model);
    } catch (err) {
      console.warn("[SLIM] Ollama failed, falling back to cloud:", err);
      ollamaAvailable = null;
    }
  }
  return cloudChat(messages);
}

/**
 * SSE streaming chat — routes to Ollama Cloud for premium models, local Ollama for others.
 * Falls back to platform LLM if both fail.
 */
export async function aiChatStream(
  messages: Array<{ role: string; content: string }>,
  res: ExpressResponse,
  model?: string
): Promise<void> {
  const useModel = model || OLLAMA_MODEL;

  // Route premium/cloud models directly to Ollama Cloud API (fast, no local CPU)
  if (isPremiumModel(useModel) && OLLAMA_API_KEY) {
    res.write(`data: ${JSON.stringify({ backend: "ollama-cloud" })}\n\n`);
    try {
      const response = await fetch("https://ollama.com/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${OLLAMA_API_KEY}`,
        },
        body: JSON.stringify({
          model: useModel,
          messages: messages.map((m) => ({ role: m.role, content: m.content })),
          stream: true,
        }),
      });

      if (!response.ok || !response.body) {
        throw new Error(`Ollama Cloud error: ${response.status}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const chunk = JSON.parse(line);
            // Handle thinking content (MiniMax M3 sends thinking before response)
            if (chunk.message?.content) {
              res.write(`data: ${JSON.stringify({ content: chunk.message.content })}\n\n`);
            }
            if (chunk.done) {
              res.write(`data: ${JSON.stringify({ done: true, stats: { totalDuration: chunk.total_duration, evalCount: chunk.eval_count } })}\n\n`);
            }
          } catch { /* skip malformed lines */ }
        }
      }
      res.write("data: [DONE]\n\n");
      res.end();
      return;
    } catch (err) {
      console.warn("[SLIM] Ollama Cloud stream failed, falling back to platform:", err);
      res.write(`data: ${JSON.stringify({ backendSwitch: "platform" })}\n\n`);
    }
  } else {
    // Local Ollama for non-cloud models
    const backend = await getActiveBackend();
    res.write(`data: ${JSON.stringify({ backend })}\n\n`);

    if (backend === "ollama") {
      try {
        const response = await fetch(`${OLLAMA_BASE_URL}/api/chat`, {
          method: "POST",
          headers: ollamaHeaders(useModel),
          body: JSON.stringify({
            model: useModel,
            messages: messages.map((m) => ({ role: m.role, content: m.content })),
            stream: true,
            options: {
              temperature: 0.6,
              num_predict: 1024,
              num_ctx: 2048,
              repeat_penalty: 1.1,
              top_k: 40,
              top_p: 0.9,
              num_thread: 2,
            },
          }),
        });

        if (!response.ok || !response.body) {
          throw new Error(`Ollama stream error: ${response.status}`);
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";
          for (const line of lines) {
            if (!line.trim()) continue;
            try {
              const chunk = JSON.parse(line);
              if (chunk.message?.content) {
                res.write(`data: ${JSON.stringify({ content: chunk.message.content })}\n\n`);
              }
              if (chunk.done) {
                res.write(`data: ${JSON.stringify({ done: true, stats: { totalDuration: chunk.total_duration, evalCount: chunk.eval_count } })}\n\n`);
              }
            } catch { /* skip malformed lines */ }
          }
        }
        res.write("data: [DONE]\n\n");
        res.end();
        return;
      } catch (err) {
        console.warn("[SLIM] Ollama stream failed, falling back to cloud");
        res.write(`data: ${JSON.stringify({ backendSwitch: "cloud" })}\n\n`);
      }
    }
  }

  // Cloud fallback (non-streaming, send as single chunk)
  try {
    const result = await cloudChat(messages);
    res.write(`data: ${JSON.stringify({ content: result.content })}\n\n`);
    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
  } catch (err: any) {
    res.write(`data: ${JSON.stringify({ error: err.message || "Cloud LLM failed" })}\n\n`);
  }
  res.write("data: [DONE]\n\n");
  res.end();
}

/**
 * Get the current backend status (enhanced with model info)
 */
export async function getAIStatus(): Promise<{
  ollamaAvailable: boolean;
  ollamaModel: string;
  ollamaUrl: string;
  cloudAvailable: boolean;
  activeBackend: ActiveBackend;
  models: Array<{ name: string; size: number; modified: string }>;
  uptime: number;
}> {
  const available = await isOllamaAvailable();
  const backend = await getActiveBackend();
  let models: Array<{ name: string; size: number; modified: string }> = [];

  if (available) {
    try {
      const res = await fetch(`${OLLAMA_BASE_URL}/api/tags`);
      if (res.ok) {
        const data = (await res.json()) as {
          models: Array<{ name: string; size: number; modified_at: string }>;
        };
        models = (data.models || []).map((m) => ({
          name: m.name,
          size: m.size,
          modified: m.modified_at,
        }));
      }
    } catch { /* ignore */ }
  }

  return {
    ollamaAvailable: available,
    ollamaModel: OLLAMA_MODEL,
    ollamaUrl: OLLAMA_BASE_URL,
    cloudAvailable: true,
    activeBackend: backend,
    models,
    uptime: Math.floor((Date.now() - SERVER_START_TIME) / 1000),
  };
}

/**
 * Generate text with Ollama (non-chat, single prompt)
 */
export async function aiGenerate(prompt: string, model?: string): Promise<string> {
  const backend = await getActiveBackend();
  if (backend === "ollama") {
    const useModel = model || OLLAMA_MODEL;
    const response = await fetch(`${OLLAMA_BASE_URL}/api/generate`, {
      method: "POST",
      headers: ollamaHeaders(useModel),
      body: JSON.stringify({
        model: useModel,
        prompt,
        stream: false,
        options: {
          temperature: 0.6,
          num_predict: 1024,
          num_ctx: 2048,
          repeat_penalty: 1.1,
          top_k: 40,
          top_p: 0.9,
          num_thread: 2,
        },
      }),
    });
    if (!response.ok) throw new Error(`Ollama generate error: ${response.status}`);
    const data = (await response.json()) as { response: string };
    return data.response || "No response";
  }
  const result = await cloudChat([{ role: "user", content: prompt }]);
  return result.content;
}

/**
 * Pull a model from Ollama registry
 */
export async function pullModel(modelId: string): Promise<boolean> {
  if (!(await isOllamaAvailable())) return false;
  try {
    const response = await fetch(`${OLLAMA_BASE_URL}/api/pull`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: modelId, stream: false }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * Web scraping with optional AI summarization
 */
export async function scrapeUrl(
  url: string,
  options?: { summarize?: boolean; maxLength?: number }
): Promise<{
  url: string;
  title: string;
  metaDescription: string;
  textContent: string;
  links: Array<{ url: string; text: string }>;
  summary: string | null;
  fetchTimeMs: number;
  contentLength: number;
}> {
  const maxLength = options?.maxLength || 10000;
  const startTime = Date.now();

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  const resp = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; SLIM/1.0; IBEW Tramp PWA)",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    },
    signal: controller.signal,
  });
  clearTimeout(timeout);

  if (!resp.ok) throw new Error(`HTTP ${resp.status} ${resp.statusText}`);
  const html = await resp.text();

  const textContent = html
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);

  const titleMatch = html.match(/<title[^>]*>(.*?)<\/title>/i);
  const title = titleMatch ? titleMatch[1].trim() : "Untitled";

  const metaMatch = html.match(/<meta[^>]*name=["']description["'][^>]*content=["'](.*?)["']/i);
  const metaDescription = metaMatch ? metaMatch[1].trim() : "";

  const linkRegex = /<a[^>]*href=["'](https?:\/\/[^"']+)["'][^>]*>(.*?)<\/a>/gi;
  const links: Array<{ url: string; text: string }> = [];
  let match;
  while ((match = linkRegex.exec(html)) !== null && links.length < 20) {
    links.push({
      url: match[1],
      text: match[2].replace(/<[^>]+>/g, "").trim().slice(0, 100),
    });
  }

  let summary: string | null = null;
  if (options?.summarize && textContent.length > 100) {
    try {
      const result = await aiChat([
        { role: "system", content: "You are a concise summarizer. Summarize the following web page content in 3-5 sentences." },
        { role: "user", content: `Summarize this web page titled "${title}":\n\n${textContent.slice(0, 5000)}` },
      ]);
      summary = result.content;
    } catch { summary = null; }
  }

  return { url, title, metaDescription, textContent, links, summary, fetchTimeMs: Date.now() - startTime, contentLength: textContent.length };
}

/**
 * Analyze job calls and provide intelligent summary
 */
export async function analyzeJobCalls(
  jobCalls: Array<{
    localNumber: number;
    city: string;
    state: string;
    title: string;
    description: string;
    classification?: string;
    location?: string;
  }>
): Promise<AIResponse> {
  if (jobCalls.length === 0) {
    return { content: "No job calls available to analyze.", model: "none", backend: "ollama" };
  }

  const callsSummary = jobCalls
    .map((c) => `Local #${c.localNumber} (${c.city}, ${c.state}): ${c.title} - ${c.description}`)
    .join("\n");

  const messages = [
    {
      role: "system",
      content: `You are SLIM analyzing IBEW job calls. Provide actionable intelligence for a traveling lineman. Structure your analysis:

1. Best Value Calls: Highest total package (scale + per diem + OT potential)
2. Quick Dispatch: Locals with short books or urgent needs
3. Schedule Analysis: Compare 5/10s vs 6/10s opportunities
4. Geographic Clusters: Nearby locals with multiple openings
5. Red Flags: Unusually low pay, no per diem, or concerning patterns
6. Top 3 Recommendations: Which calls to pursue and why

Be specific with numbers. A lineman's time is money — help them make the best decision.`,
    },
    {
      role: "user",
      content: `Analyze these current job calls and give me a quick summary with recommendations:\n\n${callsSummary}`,
    },
  ];

  return aiChat(messages);
}

/**
 * Generate a daily briefing based on watched locals and available calls
 */
export async function generateDailyBriefing(
  watchedLocals: number[],
  jobCalls: Array<{
    localNumber: number;
    city: string;
    state: string;
    title: string;
    description: string;
  }>
): Promise<AIResponse> {
  const watchedCalls = jobCalls.filter((c) => watchedLocals.includes(c.localNumber));
  const otherCalls = jobCalls.filter((c) => !watchedLocals.includes(c.localNumber));

  const messages = [
    {
      role: "system",
      content: `You are SLIM delivering a morning briefing to a traveling IBEW lineman. Structure it like a quick radio check:

1. Priority Alerts: New calls at watched locals, expiring resign dates
2. Hot Markets: Areas with the most activity/openings
3. Action Items: What they should do today (resign, call halls, etc.)

Keep it under 200 words. Start with the most important info. End with "Stay safe out there, brother."`,
    },
    {
      role: "user",
      content: `Morning briefing for ${new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}:

WATCHED LOCALS (${watchedCalls.length} calls):
${watchedCalls.map((c) => `- Local #${c.localNumber} (${c.city}, ${c.state}): ${c.title}`).join("\n") || "No calls at watched locals today."}

OTHER NOTABLE CALLS (${otherCalls.length} total):
${otherCalls.slice(0, 10).map((c) => `- Local #${c.localNumber} (${c.city}, ${c.state}): ${c.title}`).join("\n") || "None."}`,
    },
  ];

  return aiChat(messages);
}

/**
 * List available Ollama models
 */
export async function listOllamaModels(): Promise<
  Array<{ name: string; size: number; modified: string }>
> {
  try {
    const res = await fetch(`${OLLAMA_BASE_URL}/api/tags`);
    if (!res.ok) return [];
    const data = (await res.json()) as {
      models: Array<{ name: string; size: number; modified_at: string }>;
    };
    return data.models.map((m) => ({
      name: m.name,
      size: m.size,
      modified: m.modified_at,
    }));
  } catch {
    return [];
  }
}

// ---- API Key Utilities (for programmatic SLIM access) ----

export function hashApiKey(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

export function generateApiKey(): { raw: string; hash: string; prefix: string } {
  const raw = `slim_${randomBytes(24).toString("hex")}`;
  return {
    raw,
    hash: hashApiKey(raw),
    prefix: raw.slice(0, 12),
  };
}
