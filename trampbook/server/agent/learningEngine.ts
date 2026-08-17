/**
 * SLIM Agent Learning Engine
 * 
 * This is what makes SLIM get smarter with every interaction.
 * Three layers of intelligence:
 * 
 * 1. USER LEARNINGS — Per-user preferences, corrections, and patterns
 *    "This user always wants Book 2 not Book 1"
 *    "This user prefers email over phone"
 *    "Don't apply to storm calls for this user (he has family commitments)"
 * 
 * 2. GLOBAL PATTERNS — Cross-user intelligence about locals, contractors, processes
 *    "Local 47 requires in-person sign only — email always fails"
 *    "Local 17 responds to email within 24 hours"
 *    "Storm calls from Pike Electric usually last 2-3 weeks"
 * 
 * 3. CONFIDENCE SCORING — How sure SLIM is before acting
 *    High confidence (>0.8) = auto-execute
 *    Medium confidence (0.5-0.8) = execute with notification
 *    Low confidence (<0.5) = ask user first
 */

import { getDb } from "../db";
import { sql } from "drizzle-orm";

// ============================================================================
// Types
// ============================================================================

export interface UserLearning {
  id: number;
  userId: number;
  category: string;
  keyName: string;
  valueJson: string;
  source: "correction" | "feedback" | "observation" | "explicit";
  confidence: number;
  timesApplied: number;
  lastAppliedAt: Date | null;
}

export interface GlobalPattern {
  id: number;
  patternType: string;
  localNumber: number | null;
  keyName: string;
  valueJson: string;
  sampleSize: number;
  successRate: number;
}

export interface ConfidenceFactors {
  profileCompleteness: number;   // 0-1: how much profile data is available
  toolSuccessHistory: number;    // 0-1: past success rate for this tool
  localKnowledge: number;        // 0-1: how well we know this local's process
  userCorrectionRisk: number;    // 0-1: how often user corrects this type of action
  dataFreshness: number;         // 0-1: how recent our data is
}

// ============================================================================
// User Learning CRUD
// ============================================================================

/**
 * Record a learning about a specific user.
 * Uses UPSERT — if the same category+key exists, updates it.
 */
export async function recordUserLearning(
  userId: number,
  category: string,
  keyName: string,
  value: any,
  source: "correction" | "feedback" | "observation" | "explicit" = "observation"
): Promise<void> {
  const db = await getDb();
  if (!db) return;

  const valueJson = JSON.stringify(value);
  await db.execute(sql.raw(`
    INSERT INTO agent_learnings (user_id, category, key_name, value_json, source, confidence)
    VALUES (${userId}, '${category}', '${keyName.replace(/'/g, "''")}', '${valueJson.replace(/'/g, "''")}', '${source}', 1.0)
    ON DUPLICATE KEY UPDATE
      value_json = VALUES(value_json),
      source = VALUES(source),
      confidence = LEAST(confidence + 0.1, 1.0),
      updated_at = CURRENT_TIMESTAMP
  `));
}

/**
 * Get all learnings for a user, optionally filtered by category.
 */
export async function getUserLearnings(
  userId: number,
  category?: string
): Promise<UserLearning[]> {
  const db = await getDb();
  if (!db) return [];

  let query = `SELECT * FROM agent_learnings WHERE user_id = ${userId}`;
  if (category) query += ` AND category = '${category}'`;
  query += ` ORDER BY confidence DESC, times_applied DESC`;

  const [rows] = await db.execute(sql.raw(query)) as any;
  return (rows as any[]).map(r => ({
    id: r.id,
    userId: r.user_id,
    category: r.category,
    keyName: r.key_name,
    valueJson: r.value_json,
    source: r.source,
    confidence: r.confidence,
    timesApplied: r.times_applied,
    lastAppliedAt: r.last_applied_at,
  }));
}

/**
 * Mark a learning as applied (increments counter, updates timestamp).
 */
export async function markLearningApplied(learningId: number): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.execute(sql.raw(`
    UPDATE agent_learnings 
    SET times_applied = times_applied + 1, last_applied_at = CURRENT_TIMESTAMP
    WHERE id = ${learningId}
  `));
}

/**
 * Decay confidence of learnings that haven't been applied recently.
 * Run periodically (e.g., weekly) to prevent stale learnings from dominating.
 */
export async function decayStaleLearnnings(): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.execute(sql.raw(`
    UPDATE agent_learnings 
    SET confidence = GREATEST(confidence - 0.05, 0.1)
    WHERE last_applied_at < DATE_SUB(NOW(), INTERVAL 30 DAY)
      AND confidence > 0.1
  `));
}

// ============================================================================
// Global Pattern Intelligence
// ============================================================================

/**
 * Record or update a global pattern (cross-user intelligence).
 * Example: "Local 47 sign method" → "in_person_only" with success_rate 0.95
 */
export async function recordPattern(
  patternType: string,
  keyName: string,
  value: any,
  localNumber?: number,
  success?: boolean
): Promise<void> {
  const db = await getDb();
  if (!db) return;

  const valueJson = JSON.stringify(value);
  const localVal = localNumber ?? 0;
  const successInt = success === false ? 0 : 1;

  await db.execute(sql.raw(`
    INSERT INTO agent_patterns (pattern_type, local_number, key_name, value_json, sample_size, success_rate)
    VALUES ('${patternType}', ${localVal}, '${keyName.replace(/'/g, "''")}', '${valueJson.replace(/'/g, "''")}', 1, ${successInt})
    ON DUPLICATE KEY UPDATE
      value_json = VALUES(value_json),
      sample_size = sample_size + 1,
      success_rate = (success_rate * sample_size + ${successInt}) / (sample_size + 1),
      last_updated_at = CURRENT_TIMESTAMP
  `));
}

/**
 * Get patterns for a specific type and optionally a local.
 */
export async function getPatterns(
  patternType: string,
  localNumber?: number
): Promise<GlobalPattern[]> {
  const db = await getDb();
  if (!db) return [];

  let query = `SELECT * FROM agent_patterns WHERE pattern_type = '${patternType}'`;
  if (localNumber !== undefined) {
    query += ` AND (local_number = ${localNumber} OR local_number = 0)`;
  }
  query += ` ORDER BY success_rate DESC, sample_size DESC`;

  const [rows] = await db.execute(sql.raw(query)) as any;
  return (rows as any[]).map(r => ({
    id: r.id,
    patternType: r.pattern_type,
    localNumber: r.local_number,
    keyName: r.key_name,
    valueJson: r.value_json,
    sampleSize: r.sample_size,
    successRate: r.success_rate,
  }));
}

/**
 * Get the best known method for signing at a specific local.
 */
export async function getBestSignMethod(localNumber: number): Promise<string | null> {
  const patterns = await getPatterns("sign_method", localNumber);
  if (patterns.length === 0) return null;
  // Return the method with highest success rate and sample size
  const best = patterns[0];
  try {
    return JSON.parse(best.valueJson);
  } catch {
    return null;
  }
}

// ============================================================================
// Confidence Scoring
// ============================================================================

/**
 * Calculate confidence score for a proposed action.
 * This determines whether SLIM auto-executes, notifies, or asks.
 */
export async function calculateConfidence(
  userId: number,
  toolName: string,
  localNumber?: number
): Promise<{ score: number; factors: ConfidenceFactors; recommendation: "auto" | "notify" | "ask" }> {
  const db = await getDb();
  if (!db) return { score: 0.5, factors: { profileCompleteness: 0, toolSuccessHistory: 0, localKnowledge: 0, userCorrectionRisk: 0, dataFreshness: 0 }, recommendation: "ask" };

  // Factor 1: Profile completeness
  const [profileRows] = await db.execute(sql.raw(`
    SELECT * FROM user_profiles WHERE userId = ${userId} LIMIT 1
  `)) as any;
  const profile = (profileRows as any[])[0];
  let profileScore = 0;
  if (profile) {
    const requiredFields = ['firstName', 'lastName', 'phone', 'email', 'homeLocal', 'cardNumber', 'classification'];
    const filled = requiredFields.filter(f => profile[f] && profile[f] !== '').length;
    profileScore = filled / requiredFields.length;
  }

  // Factor 2: Tool success history for this user
  const [historyRows] = await db.execute(sql.raw(`
    SELECT 
      COUNT(*) as total,
      SUM(CASE WHEN success = 1 THEN 1 ELSE 0 END) as successes
    FROM agent_actions 
    WHERE user_id = ${userId} AND tool_name = '${toolName}'
  `)) as any;
  const history = (historyRows as any[])[0];
  const toolSuccessHistory = history.total > 0 ? history.successes / history.total : 0.7; // Default 0.7 for first use

  // Factor 3: Local knowledge (do we have patterns for this local?)
  let localKnowledge = 0.5; // Default
  if (localNumber) {
    const patterns = await getPatterns("sign_method", localNumber);
    const wagePatterns = await getPatterns("wage_data", localNumber);
    localKnowledge = Math.min((patterns.length + wagePatterns.length) * 0.2, 1.0);
  }

  // Factor 4: User correction risk (how often does this user correct this tool?)
  const [correctionRows] = await db.execute(sql.raw(`
    SELECT COUNT(*) as corrections FROM agent_actions 
    WHERE user_id = ${userId} AND tool_name = '${toolName}' 
    AND (user_feedback = 'bad' OR user_correction IS NOT NULL)
  `)) as any;
  const corrections = (correctionRows as any[])[0].corrections;
  const totalActions = history.total || 1;
  const userCorrectionRisk = 1.0 - Math.min(corrections / totalActions, 1.0);

  // Factor 5: Data freshness (when was our last successful action for this local?)
  let dataFreshness = 0.5;
  if (localNumber) {
    const [freshnessRows] = await db.execute(sql.raw(`
      SELECT MAX(created_at) as last_action FROM agent_actions
      WHERE tool_name = '${toolName}' AND success = 1
      AND arguments_json LIKE '%${localNumber}%'
    `)) as any;
    const lastAction = (freshnessRows as any[])[0]?.last_action;
    if (lastAction) {
      const daysSince = (Date.now() - new Date(lastAction).getTime()) / (1000 * 60 * 60 * 24);
      dataFreshness = daysSince < 7 ? 1.0 : daysSince < 30 ? 0.7 : daysSince < 90 ? 0.4 : 0.2;
    }
  }

  const factors: ConfidenceFactors = {
    profileCompleteness: profileScore,
    toolSuccessHistory,
    localKnowledge,
    userCorrectionRisk,
    dataFreshness,
  };

  // Weighted score
  const score = (
    profileScore * 0.25 +
    toolSuccessHistory * 0.25 +
    localKnowledge * 0.15 +
    userCorrectionRisk * 0.20 +
    dataFreshness * 0.15
  );

  // Recommendation
  let recommendation: "auto" | "notify" | "ask";
  if (score >= 0.8) recommendation = "auto";
  else if (score >= 0.5) recommendation = "notify";
  else recommendation = "ask";

  return { score, factors, recommendation };
}

// ============================================================================
// Feedback Processing
// ============================================================================

/**
 * Process user feedback on an action.
 * This is how SLIM learns from corrections.
 */
export async function processUserFeedback(
  actionId: number,
  userId: number,
  feedback: "good" | "bad" | "undo",
  correction?: string
): Promise<void> {
  const db = await getDb();
  if (!db) return;

  // Update the action record
  await db.execute(sql.raw(`
    UPDATE agent_actions 
    SET user_feedback = '${feedback}', user_correction = ${correction ? `'${correction.replace(/'/g, "''")}'` : 'NULL'}
    WHERE id = ${actionId} AND user_id = ${userId}
  `));

  // If bad feedback, learn from it
  if (feedback === "bad" || correction) {
    // Get the action details
    const [actionRows] = await db.execute(sql.raw(`
      SELECT * FROM agent_actions WHERE id = ${actionId}
    `)) as any;
    const action = (actionRows as any[])[0];
    if (!action) return;

    // Record the correction as a learning
    if (correction) {
      await recordUserLearning(
        userId,
        `tool_correction_${action.tool_name}`,
        correction.substring(0, 128),
        { correction, originalArgs: action.arguments_json },
        "correction"
      );
    }

    // Update global pattern success rate
    try {
      const args = JSON.parse(action.arguments_json || "{}");
      if (args.localNumber) {
        await recordPattern(
          `${action.tool_name}_outcome`,
          "user_rejected",
          { reason: correction || "bad feedback" },
          args.localNumber,
          false
        );
      }
    } catch {}
  }

  // If good feedback, reinforce the pattern
  if (feedback === "good") {
    const [actionRows] = await db.execute(sql.raw(`
      SELECT * FROM agent_actions WHERE id = ${actionId}
    `)) as any;
    const action = (actionRows as any[])[0];
    if (!action) return;

    try {
      const args = JSON.parse(action.arguments_json || "{}");
      if (args.localNumber) {
        await recordPattern(
          `${action.tool_name}_outcome`,
          "user_approved",
          { tool: action.tool_name },
          args.localNumber,
          true
        );
      }
    } catch {}
  }
}

// ============================================================================
// Anticipatory Intelligence
// ============================================================================

/**
 * Based on what the user just did, predict what they'll need next.
 * This is proactive — SLIM suggests or pre-executes the next step.
 */
export async function anticipateNextAction(
  userId: number,
  lastToolName: string,
  lastArgs: Record<string, any>
): Promise<{ tool: string; args: Record<string, any>; reason: string } | null> {
  // Pattern: After signing Book 2, user usually needs an LOI
  if (lastToolName === "sign_book" && lastArgs.localNumber) {
    const [loiRows] = await getDb().then(db => 
      db!.execute(sql.raw(`
        SELECT COUNT(*) as cnt FROM loi_requests 
        WHERE userId = ${userId} AND targetLocalNumber = ${lastArgs.localNumber}
        AND status IN ('pending', 'sent', 'received')
      `))
    ) as any;
    const hasLoi = (loiRows as any[])[0]?.cnt > 0;
    if (!hasLoi) {
      return {
        tool: "request_loi",
        args: { targetLocalNumber: lastArgs.localNumber },
        reason: `You just signed Book 2 at Local ${lastArgs.localNumber}. Want me to request your LOI from your home local? Most halls want it within 48 hours.`,
      };
    }
  }

  // Pattern: After applying to a job call, check if they're signed at that local
  if (lastToolName === "apply_job_call" && lastArgs.localNumber) {
    const db = await getDb();
    if (!db) return null;
    const [signingRows] = await db.execute(sql.raw(`
      SELECT COUNT(*) as cnt FROM user_book_signings
      WHERE userId = ${userId} AND localNumber = ${lastArgs.localNumber}
      AND status = 'active'
    `)) as any;
    const isSigned = (signingRows as any[])[0]?.cnt > 0;
    if (!isSigned) {
      return {
        tool: "sign_book",
        args: { localNumber: lastArgs.localNumber, bookType: "book2" },
        reason: `You applied to a call at Local ${lastArgs.localNumber} but you're not signed there yet. Want me to sign Book 2 for you?`,
      };
    }
  }

  // Pattern: After looking up a local, user often wants to sign
  if (lastToolName === "lookup_local" && lastArgs.localNumber) {
    // Check user's recent conversation context — if they asked about work availability
    // they probably want to sign
    return null; // Don't over-anticipate on lookups
  }

  return null;
}

// ============================================================================
// Context Builder for LLM
// ============================================================================

/**
 * Build a context string of user learnings to inject into the system prompt.
 * This makes SLIM aware of what it's learned about this specific user.
 */
export async function buildLearningContext(userId: number): Promise<string> {
  const learnings = await getUserLearnings(userId);
  if (learnings.length === 0) return "";

  const lines: string[] = ["--- USER-SPECIFIC KNOWLEDGE (learned from past interactions) ---"];
  
  for (const l of learnings.slice(0, 20)) { // Cap at 20 most relevant
    try {
      const value = JSON.parse(l.valueJson);
      const valueStr = typeof value === "string" ? value : JSON.stringify(value);
      lines.push(`• [${l.category}] ${l.keyName}: ${valueStr} (confidence: ${l.confidence.toFixed(1)})`);
    } catch {
      lines.push(`• [${l.category}] ${l.keyName}: ${l.valueJson}`);
    }
  }

  lines.push("Use this knowledge to personalize your responses and actions for this user.");
  return lines.join("\n");
}
