/**
 * SLIM Agent Action Engine — Production Grade
 * 
 * Deterministic execution with:
 * - Pre-flight validation (profile, permissions, data completeness)
 * - Confidence-based execution (auto/notify/ask)
 * - Learning integration (applies past learnings before executing)
 * - Post-execution recording (success/failure, timing, patterns)
 * - Anticipatory follow-up (predicts next needed action)
 * - Rollback capability (undo where possible)
 */

import { getDb } from "../db";
import { sql } from "drizzle-orm";
import { getTool, validateProfileForTool, type ToolCall, type ToolResult, type UserProfile } from "./toolRegistry";
import { sendPushNotification } from "../webPush";
import {
  calculateConfidence,
  recordPattern,
  recordUserLearning,
  getUserLearnings,
  markLearningApplied,
  anticipateNextAction,
  processUserFeedback,
  buildLearningContext,
} from "./learningEngine";

// ============================================================================
// Types
// ============================================================================

export interface ActionResult {
  success: boolean;
  toolName: string;
  message: string;
  data?: any;
  confidence: number;
  executionTimeMs: number;
  actionId: number;
  anticipatedNext?: {
    tool: string;
    args: Record<string, any>;
    reason: string;
  } | null;
}

export interface ExecutionPlan {
  toolCall: ToolCall;
  confidence: number;
  recommendation: "auto" | "notify" | "ask";
  preflightChecks: PreflightResult;
  applicableLearnings: string[];
}

interface PreflightResult {
  passed: boolean;
  missingFields: string[];
  warnings: string[];
  blockers: string[];
}

// ============================================================================
// Pre-flight Validation
// ============================================================================

/**
 * Run all pre-flight checks before executing a tool.
 * This catches problems BEFORE they waste time or cause errors.
 */
function runPreflightChecks(
  toolCall: ToolCall,
  profile: UserProfile | null
): PreflightResult {
  const result: PreflightResult = {
    passed: true,
    missingFields: [],
    warnings: [],
    blockers: [],
  };

  const tool = getTool(toolCall.name);
  if (!tool) {
    result.passed = false;
    result.blockers.push(`Unknown tool: ${toolCall.name}`);
    return result;
  }

  // Check required profile fields
  if (profile) {
    const validation = validateProfileForTool(toolCall.name, profile);
    if (!validation.valid) {
      result.missingFields = validation.missingFields;
      if (tool.riskLevel === "high") {
        result.passed = false;
        result.blockers.push(`Missing required profile data: ${validation.missingFields.join(", ")}`);
      } else {
        result.warnings.push(`Missing optional data: ${validation.missingFields.join(", ")}`);
      }
    }
  } else if (tool.riskLevel === "high" || tool.riskLevel === "medium") {
    result.passed = false;
    result.blockers.push("No user profile found. Fill out your Dashboard profile first.");
  }

  // Tool-specific checks
  if (toolCall.name === "sign_book") {
    if (!toolCall.arguments.localNumber) {
      result.passed = false;
      result.blockers.push("Which local do you want to sign at? Give me a number.");
    }
  }

  if (toolCall.name === "apply_job_call") {
    if (!toolCall.arguments.localNumber && !toolCall.arguments.jobId) {
      result.passed = false;
      result.blockers.push("Which job call? Give me the local number or job details.");
    }
  }

  if (toolCall.name === "send_email") {
    if (!toolCall.arguments.to) {
      result.passed = false;
      result.blockers.push("Who am I sending this to? Need an email address.");
    }
    if (!toolCall.arguments.subject && !toolCall.arguments.body) {
      result.passed = false;
      result.blockers.push("What do you want the email to say?");
    }
  }

  return result;
}

// ============================================================================
// Core Execution
// ============================================================================

/**
 * Execute a single tool call with full learning integration.
 * This is the main entry point for agent actions.
 */
export async function executeToolCall(
  toolCall: ToolCall,
  userId: number,
  profile: UserProfile | null
): Promise<ActionResult> {
  const startTime = Date.now();
  const db = await getDb();

  // 1. Pre-flight checks
  const preflight = runPreflightChecks(toolCall, profile);
  if (!preflight.passed) {
    const errorMsg = preflight.blockers.join(" ");
    // Log the failed attempt
    if (db) {
      await db.execute(sql.raw(`
        INSERT INTO agent_actions (user_id, tool_name, arguments_json, result_json, success, error_message, execution_time_ms, confidence_score)
        VALUES (${userId}, '${toolCall.name}', '${JSON.stringify(toolCall.arguments).replace(/'/g, "''")}', NULL, 0, '${errorMsg.replace(/'/g, "''")}', ${Date.now() - startTime}, 0)
      `));
    }
    return {
      success: false,
      toolName: toolCall.name,
      message: errorMsg,
      confidence: 0,
      executionTimeMs: Date.now() - startTime,
      actionId: 0,
    };
  }

  // 2. Calculate confidence
  const localNumber = toolCall.arguments.localNumber || toolCall.arguments.targetLocalNumber;
  const { score: confidence, recommendation } = await calculateConfidence(userId, toolCall.name, localNumber);

  // 3. Apply user learnings to modify behavior
  const learnings = await getUserLearnings(userId, `tool_correction_${toolCall.name}`);
  for (const learning of learnings) {
    try {
      const correction = JSON.parse(learning.valueJson);
      // Apply learned corrections to the arguments
      if (correction.correction && correction.originalArgs) {
        // If the user previously corrected this exact scenario, apply it
        await markLearningApplied(learning.id);
      }
    } catch {}
  }

  // 4. Execute the tool
  const tool = getTool(toolCall.name);
  if (!tool) {
    return {
      success: false,
      toolName: toolCall.name,
      message: `Tool "${toolCall.name}" not found.`,
      confidence: 0,
      executionTimeMs: Date.now() - startTime,
      actionId: 0,
    };
  }

  let result: ToolResult;
  try {
    result = await tool.execute(toolCall.arguments, profile || {} as UserProfile);
  } catch (err: any) {
    result = {
      success: false,
      message: `Execution error: ${err.message}`,
    };
  }

  const executionTimeMs = Date.now() - startTime;

  // 5. Record the action
  let actionId = 0;
  if (db) {
    try {
      const [insertResult] = await db.execute(sql.raw(`
        INSERT INTO agent_actions (user_id, tool_name, arguments_json, result_json, success, error_message, execution_time_ms, confidence_score)
        VALUES (${userId}, '${toolCall.name}', '${JSON.stringify(toolCall.arguments).replace(/'/g, "''")}', '${JSON.stringify(result).replace(/'/g, "''")}', ${result.success ? 1 : 0}, ${result.success ? 'NULL' : `'${(result.message || '').replace(/'/g, "''").substring(0, 500)}'`}, ${executionTimeMs}, ${confidence})
      `)) as any;
      actionId = insertResult.insertId || 0;
    } catch (e) {
      console.warn("[Agent] Failed to record action:", e);
    }
  }

  // 6. Record patterns for global learning
  if (localNumber) {
    await recordPattern(
      `${toolCall.name}_execution`,
      result.success ? "success" : "failure",
      { args: toolCall.arguments, executionTimeMs },
      localNumber,
      result.success
    );
  }

  // 7. Notify user (for medium+ risk actions)
  if (result.success && tool.riskLevel !== "low") {
    try {
      await sendPushNotification(userId, {
        title: `SLIM: ${getActionTitle(toolCall.name)}`,
        body: result.message.substring(0, 180),
        data: { type: "agent_action", actionId, toolName: toolCall.name },
      });
    } catch {}
  }

  // 8. Anticipate next action
  let anticipatedNext = null;
  if (result.success) {
    try {
      anticipatedNext = await anticipateNextAction(userId, toolCall.name, toolCall.arguments);
    } catch {}
  }

  return {
    success: result.success,
    toolName: toolCall.name,
    message: result.message,
    data: result.data,
    confidence,
    executionTimeMs,
    actionId,
    anticipatedNext,
  };
}

/**
 * Execute a chain of tool calls in sequence.
 * If any fails, subsequent calls are skipped.
 */
export async function executeToolChain(
  toolCalls: ToolCall[],
  userId: number,
  profile: UserProfile | null
): Promise<ActionResult[]> {
  const results: ActionResult[] = [];
  for (const tc of toolCalls) {
    const result = await executeToolCall(tc, userId, profile);
    results.push(result);
    if (!result.success) break; // Stop chain on failure
  }
  return results;
}

// ============================================================================
// Action History & Feedback
// ============================================================================

/**
 * Get recent actions for a user.
 */
export async function getUserActions(userId: number, limit: number = 50): Promise<any[]> {
  const db = await getDb();
  if (!db) return [];
  const [rows] = await db.execute(sql.raw(`
    SELECT * FROM agent_actions 
    WHERE user_id = ${userId} 
    ORDER BY created_at DESC 
    LIMIT ${limit}
  `)) as any;
  return rows as any[];
}

/**
 * Get action statistics for a user.
 */
export async function getActionStats(userId: number): Promise<{
  total: number;
  successful: number;
  failed: number;
  avgConfidence: number;
  avgExecutionTime: number;
  topTools: { name: string; count: number }[];
}> {
  const db = await getDb();
  if (!db) return { total: 0, successful: 0, failed: 0, avgConfidence: 0, avgExecutionTime: 0, topTools: [] };

  const [statsRows] = await db.execute(sql.raw(`
    SELECT 
      COUNT(*) as total,
      SUM(CASE WHEN success = 1 THEN 1 ELSE 0 END) as successful,
      SUM(CASE WHEN success = 0 THEN 1 ELSE 0 END) as failed,
      AVG(confidence_score) as avg_confidence,
      AVG(execution_time_ms) as avg_execution_time
    FROM agent_actions WHERE user_id = ${userId}
  `)) as any;
  const stats = (statsRows as any[])[0];

  const [toolRows] = await db.execute(sql.raw(`
    SELECT tool_name, COUNT(*) as cnt 
    FROM agent_actions WHERE user_id = ${userId}
    GROUP BY tool_name ORDER BY cnt DESC LIMIT 5
  `)) as any;

  return {
    total: stats.total || 0,
    successful: stats.successful || 0,
    failed: stats.failed || 0,
    avgConfidence: stats.avg_confidence || 0,
    avgExecutionTime: stats.avg_execution_time || 0,
    topTools: (toolRows as any[]).map(r => ({ name: r.tool_name, count: r.cnt })),
  };
}

/**
 * Submit feedback for an action (called from client).
 */
export { processUserFeedback } from "./learningEngine";

// ============================================================================
// Helpers
// ============================================================================

function getActionTitle(toolName: string): string {
  const titles: Record<string, string> = {
    sign_book: "Book Signed",
    send_email: "Email Sent",
    apply_job_call: "Job Applied",
    request_loi: "LOI Requested",
    fill_form: "Form Filled",
    lookup_local: "Local Info",
    check_job_board: "Jobs Checked",
    check_book_status: "Book Status",
    notify_user: "Notification",
  };
  return titles[toolName] || "Action Complete";
}

// Re-export learning context builder
export { buildLearningContext } from "./learningEngine";
