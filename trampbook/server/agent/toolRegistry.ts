/**
 * SLIM Agent Tool Registry — Production Grade
 * 
 * Central registry for all agent tools. Each tool is:
 * - Self-describing (name, description, parameters, required fields)
 * - Categorized (action, lookup, notification)
 * - Risk-rated (low, medium, high)
 * - Validated before execution
 * - Deterministic (same input = same output)
 */

// ============================================================================
// Types
// ============================================================================

export type UserProfile = Record<string, any>;

export type RiskLevel = "low" | "medium" | "high";
export type ToolCategory = "action" | "lookup" | "notification" | "form";

export interface ToolParameter {
  name: string;
  type: "string" | "number" | "boolean";
  description: string;
  required: boolean;
  default?: any;
  enum?: string[];
}

export interface ToolDefinition {
  name: string;
  description: string;
  category: ToolCategory;
  riskLevel: RiskLevel;
  parameters: ToolParameter[];
  requiredProfileFields: string[];
  execute: (args: Record<string, any>, profile: UserProfile) => Promise<ToolResult>;
}

export interface ToolCall {
  name: string;
  arguments: Record<string, any>;
}

export interface ToolResult {
  success: boolean;
  message: string;
  data?: any;
}

// ============================================================================
// Registry
// ============================================================================

const toolRegistry: Map<string, ToolDefinition> = new Map();

/**
 * Register a tool in the global registry.
 */
export function registerTool(
  definition: Omit<ToolDefinition, "execute">,
  execute: (args: Record<string, any>, profile: UserProfile) => Promise<ToolResult>
): void {
  toolRegistry.set(definition.name, { ...definition, execute });
}

/**
 * Get a tool by name.
 */
export function getTool(name: string): ToolDefinition | undefined {
  return toolRegistry.get(name);
}

/**
 * Get all registered tools.
 */
export function getAllTools(): ToolDefinition[] {
  return Array.from(toolRegistry.values());
}

/**
 * Get tools filtered by category.
 */
export function getEnabledTools(category?: ToolCategory): ToolDefinition[] {
  const tools = getAllTools();
  if (!category) return tools;
  return tools.filter(t => t.category === category);
}

// ============================================================================
// Validation
// ============================================================================

/**
 * Validate that a user profile has the required fields for a tool.
 */
export function validateProfileForTool(
  toolName: string,
  profile: UserProfile
): { valid: boolean; missingFields: string[] } {
  const tool = getTool(toolName);
  if (!tool) return { valid: false, missingFields: ["TOOL_NOT_FOUND"] };

  const missing: string[] = [];
  for (const field of tool.requiredProfileFields) {
    const value = profile[field];
    if (value === undefined || value === null || value === "") {
      missing.push(field);
    }
  }

  return { valid: missing.length === 0, missingFields: missing };
}

/**
 * Validate tool arguments against parameter definitions.
 */
export function validateToolArguments(
  toolName: string,
  args: Record<string, any>
): { valid: boolean; errors: string[] } {
  const tool = getTool(toolName);
  if (!tool) return { valid: false, errors: ["Unknown tool"] };

  const errors: string[] = [];
  for (const param of tool.parameters) {
    if (param.required && (args[param.name] === undefined || args[param.name] === null)) {
      errors.push(`Missing required parameter: ${param.name}`);
    }
    if (args[param.name] !== undefined && param.enum && !param.enum.includes(String(args[param.name]))) {
      errors.push(`Invalid value for ${param.name}. Must be one of: ${param.enum.join(", ")}`);
    }
  }

  return { valid: errors.length === 0, errors };
}

// ============================================================================
// LLM Integration
// ============================================================================

/**
 * Get tool definitions formatted for the LLM system prompt.
 * This tells the LLM what tools are available and how to call them.
 */
export function getToolDefinitionsForLLM(): string {
  const tools = getAllTools();
  const lines: string[] = [];

  for (const tool of tools) {
    const params = tool.parameters
      .map(p => `    - ${p.name} (${p.type}${p.required ? ", REQUIRED" : ""})${p.enum ? ` [${p.enum.join("|")}]` : ""}: ${p.description}`)
      .join("\n");
    
    lines.push(`**${tool.name}** [${tool.category}/${tool.riskLevel}]: ${tool.description}`);
    if (params) lines.push(`  Parameters:\n${params}`);
    lines.push("");
  }

  return lines.join("\n");
}

// ============================================================================
// Tool Call Parsing
// ============================================================================

/**
 * Parse tool calls from LLM response text.
 * Looks for ```tool_call JSON blocks in the response.
 */
export function parseToolCalls(responseText: string): ToolCall[] {
  const toolCalls: ToolCall[] = [];
  
  // Match ```tool_call\n{...}\n``` blocks
  const regex = /```tool_call\s*\n?([\s\S]*?)\n?```/g;
  let match;
  
  while ((match = regex.exec(responseText)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim());
      if (parsed.name && typeof parsed.name === "string") {
        toolCalls.push({
          name: parsed.name,
          arguments: parsed.arguments || parsed.args || {},
        });
      }
    } catch {
      // Skip malformed tool calls
      console.warn("[Agent] Failed to parse tool call:", match[1]);
    }
  }

  // Also try to match inline JSON tool calls (some models don't use code blocks)
  if (toolCalls.length === 0) {
    const inlineRegex = /\{"name"\s*:\s*"(\w+)"\s*,\s*"arguments"\s*:\s*(\{[^}]+\})\}/g;
    while ((match = inlineRegex.exec(responseText)) !== null) {
      try {
        const args = JSON.parse(match[2]);
        toolCalls.push({ name: match[1], arguments: args });
      } catch {}
    }
  }

  return toolCalls;
}
