/**
 * Model Registry for SLIM (the PWA's AI assistant)
 *
 * Each model has a human-readable name,
 * a description of what it's trained to do, and the Ollama model identifier.
 */

export type ModelCapability =
  | "general"
  | "coding"
  | "creative"
  | "reasoning"
  | "vision"
  | "math"
  | "agentic"
  | "multimodal"
  | "long-context";

export type ModelDefinition = {
  /** Internal Ollama model tag, e.g. "llama3.2:3b" */
  id: string;
  /** Human-readable display name */
  name: string;
  /** One-line tagline */
  tagline: string;
  /** Detailed description of what this model is specifically trained to do */
  description: string;
  /** Primary capabilities */
  capabilities: ModelCapability[];
  /** Parameter count label */
  parameterSize: string;
  /** Whether this model is an Ollama-based LLM, a custom pipeline, platform cloud LLM, or premium cloud model */
  type: "ollama" | "pipeline" | "platform" | "premium";
  /** If true, requires an API key to activate — shown as locked in the UI */
  requiresApiKey?: boolean;
  /** Optional badge shown in the model switcher */
  badge?: string;
  /** Whether the model is currently available (set at runtime) */
  available?: boolean;
};

/**
 * The canonical model registry. The UI reads from this to populate
 * the model switcher dropdown with proper names and descriptions.
 */
export const MODEL_REGISTRY: ModelDefinition[] = [
  {
    id: "minimax-m3:cloud",
    name: "MiniMax M3 — Frontier Agent",
    tagline: "1M token context · Multimodal · Frontier coding & agentic tasks",
    description:
      "MiniMax M3 is a frontier-class open model built for top-tier performance on " +
      "coding, agentic workflows, and multimodal understanding. Powered by the " +
      "proprietary MiniMax Sparse Attention (MSA) architecture, it supports up to " +
      "1 million tokens of context — enabling long-range agent tasks, deep code " +
      "analysis across entire repositories, and long-video understanding. " +
      "Hosted on Ollama Cloud (US-based, zero data retention). Requires an " +
      "Ollama Cloud API key to activate.",
    capabilities: ["agentic", "coding", "multimodal", "long-context", "reasoning"],
    parameterSize: "456B MoE",
    type: "premium",
    requiresApiKey: true,
    badge: "FRONTIER",
  },
  {
    id: "platform-llm",
    name: "SLIM Cloud — Platform LLM",
    tagline: "Always-on cloud AI · No local resources needed",
    description:
      "The platform's built-in cloud LLM (Gemini 2.5 Flash). Always available " +
      "24/7 regardless of Ollama status. Used as the automatic fallback when " +
      "local models are unavailable. Zero configuration required.",
    capabilities: ["general", "coding", "creative", "reasoning"],
    parameterSize: "Cloud",
    type: "platform",
    badge: "CLOUD",
  },
  {
    id: "llama3.2:3b",
    name: "Llama 3.2 Compact — SLIM Default",
    tagline: "Fast, efficient, always-on local inference",
    description:
      "Meta's Llama 3.2 3B is the default SLIM model. Optimized for speed on " +
      "CPU hardware. Excels at conversational AI, question answering, " +
      "summarization, and light coding tasks. Best choice when you need " +
      "quick responses with solid accuracy.",
    capabilities: ["general", "coding", "creative"],
    parameterSize: "3B",
    type: "ollama",
  },
  {
    id: "llama3.1:8b",
    name: "Llama 3.1 Powerhouse",
    tagline: "Full-strength reasoning and code generation",
    description:
      "Meta's Llama 3.1 8B delivers significantly deeper reasoning, " +
      "more nuanced writing, and stronger code generation than its smaller " +
      "sibling. Ideal for complex analysis, multi-step problem solving, " +
      "and professional-grade content creation. Requires more RAM.",
    capabilities: ["general", "coding", "reasoning", "creative"],
    parameterSize: "8B",
    type: "ollama",
  },
  {
    id: "codellama:7b",
    name: "CodeLlama Engineer",
    tagline: "Specialized code generation and debugging",
    description:
      "Meta's CodeLlama 7B is purpose-built for software engineering. " +
      "Trained on massive code corpora, it excels at code completion, " +
      "bug fixing, code explanation, and generating functions from " +
      "natural language descriptions.",
    capabilities: ["coding", "reasoning"],
    parameterSize: "7B",
    type: "ollama",
  },
  {
    id: "mistral:7b",
    name: "Mistral Strategist",
    tagline: "European precision for reasoning and analysis",
    description:
      "Mistral 7B from Mistral AI is known for punching above its weight " +
      "in reasoning benchmarks. Particularly strong at structured analysis, " +
      "logical deduction, and following complex multi-step instructions.",
    capabilities: ["general", "reasoning", "math"],
    parameterSize: "7B",
    type: "ollama",
  },
];

/**
 * Get a model definition by its ID.
 */
export function getModelById(id: string): ModelDefinition | undefined {
  return MODEL_REGISTRY.find((m) => m.id === id);
}

/**
 * Get the default model ID.
 */
export const DEFAULT_MODEL_ID = "llama3.2:3b";

/**
 * Premium models that require an API key to activate.
 */
export const PREMIUM_MODEL_IDS = MODEL_REGISTRY
  .filter((m) => m.requiresApiKey)
  .map((m) => m.id);

/**
 * Capability display labels and colors.
 */
export const CAPABILITY_META: Record<
  ModelCapability,
  { label: string; color: string }
> = {
  general: { label: "General", color: "bg-blue-500/20 text-blue-400" },
  coding: { label: "Coding", color: "bg-green-500/20 text-green-400" },
  creative: { label: "Creative", color: "bg-purple-500/20 text-purple-400" },
  reasoning: { label: "Reasoning", color: "bg-amber-500/20 text-amber-400" },
  vision: { label: "Vision", color: "bg-cyan-500/20 text-cyan-400" },
  math: { label: "Math", color: "bg-pink-500/20 text-pink-400" },
  agentic: { label: "Agentic", color: "bg-orange-500/20 text-orange-400" },
  multimodal: { label: "Multimodal", color: "bg-teal-500/20 text-teal-400" },
  "long-context": { label: "1M Context", color: "bg-indigo-500/20 text-indigo-400" },
};
