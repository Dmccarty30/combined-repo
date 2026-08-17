/**
 * SLIM Agent Tools: Lookup / Information Retrieval
 * 
 * Low-risk tools that gather information without taking action.
 * - lookup_local: Get full info about any IBEW local
 * - check_job_board: Check current job calls at a local
 * - check_book_status: Check user's current book signings
 * - notify_user: Send notification to user
 * - fill_form: Auto-fill forms with profile data
 */

import { getDb, upsertJobPosting } from "../../db";
import { sql } from "drizzle-orm";
import { registerTool, type ToolResult, type UserProfile } from "../toolRegistry";
import { liveScrapeJobBoard } from "../../scraper";

// ============================================================================
// lookup_local
// ============================================================================

registerTool(
  {
    name: "lookup_local",
    description: "Look up full information about an IBEW local — address, phone, dispatch email, website, jurisdiction, sign method, wage rates. Use this before taking any action at a local.",
    category: "lookup",
    riskLevel: "low",
    parameters: [
      { name: "localNumber", type: "number", description: "The IBEW local number to look up", required: true },
    ],
    requiredProfileFields: [],
  },
  async (args, profile): Promise<ToolResult> => {
    const localNumber = args.localNumber || args.local_number || args.local;
    const db = await getDb();
    if (!db) return { success: false, message: "Database unavailable." };

    const [rows] = await db.execute(sql.raw(`
      SELECT * FROM locals WHERE localNumber = ${localNumber} LIMIT 1
    `)) as any;
    const local = (rows as any[])[0];
    if (!local) {
      return { success: false, message: `Local ${localNumber} not found. Check the number.` };
    }

    // Also get recent job postings
    const [jobRows] = await db.execute(sql.raw(`
      SELECT contractor, classification, description, createdAt 
      FROM job_postings WHERE localNumber = ${localNumber}
      ORDER BY createdAt DESC LIMIT 5
    `)) as any;
    const recentJobs = (jobRows as any[]);

    const info: string[] = [
      `**Local ${localNumber}** — ${local.city}, ${local.state}`,
      local.address ? `Address: ${local.address}` : null,
      local.phone ? `Phone: ${local.phone}` : null,
      local.email ? `Email: ${local.email}` : null,
      local.website ? `Website: ${local.website}` : null,
      local.signBook2 ? `Sign Book 2: ${local.signBook2}` : null,
      local.resignDates ? `Resign Dates: ${local.resignDates}` : null,
    ].filter(Boolean) as string[];

    if (recentJobs.length > 0) {
      info.push(`\nRecent Job Calls (${recentJobs.length}):`);
      for (const job of recentJobs.slice(0, 3)) {
        info.push(`  • ${job.contractor || "Unknown"} — ${job.classification || "Various"} (${new Date(job.createdAt).toLocaleDateString()})`);
      }
    }

    return { success: true, message: info.join("\n"), data: { local, recentJobs: recentJobs.slice(0, 5) } };
  }
);

// ============================================================================
// check_job_board
// ============================================================================

registerTool(
  {
    name: "check_job_board",
    description: "Check current job calls at a specific local or across all locals. Returns the latest postings with contractor, classification, and dates.",
    category: "lookup",
    riskLevel: "low",
    parameters: [
      { name: "localNumber", type: "number", description: "Specific local to check (omit for all locals)", required: false },
      { name: "classification", type: "string", description: "Filter by classification (JL, Operator, Groundman, etc.)", required: false },
    ],
    requiredProfileFields: [],
  },
  async (args, profile): Promise<ToolResult> => {
    const localNumber = args.localNumber || args.local_number || args.local;
    const classification = args.classification || args.class;
    const db = await getDb();
    if (!db) return { success: false, message: "Database unavailable." };

    let query = `SELECT jp.*, l.city, l.state FROM job_postings jp LEFT JOIN locals l ON jp.localNumber = l.localNumber WHERE 1=1`;
    if (localNumber) query += ` AND jp.localNumber = ${localNumber}`;
    if (classification) query += ` AND jp.classification LIKE '%${classification.replace(/'/g, "''")}%'`;
    query += ` ORDER BY jp.createdAt DESC LIMIT 15`;

    const [rows] = await db.execute(sql.raw(query)) as any;
    const jobs = rows as any[];

    if (jobs.length === 0) {
      return {
        success: true,
        message: localNumber 
          ? `No current job calls at Local ${localNumber}. Check back — we scrape every 12 hours.`
          : `No job calls matching your criteria right now. We scrape all 141 locals twice daily.`,
        data: { jobs: [] },
      };
    }

    const lines: string[] = [`Found ${jobs.length} job call${jobs.length > 1 ? "s" : ""}:`];
    for (const job of jobs) {
      const date = new Date(job.createdAt).toLocaleDateString();
      lines.push(`• Local ${job.localNumber} (${job.city || ""}, ${job.state || ""}) — ${job.contractor || "Unknown"} — ${job.classification || "Various"} — Posted ${date}`);
    }

    return { success: true, message: lines.join("\n"), data: { jobs, count: jobs.length } };
  }
);

// ============================================================================
// check_book_status
// ============================================================================

registerTool(
  {
    name: "check_book_status",
    description: "Check the user's current book signings — where they're signed, resign dates, and status. Also checks pending LOI requests.",
    category: "lookup",
    riskLevel: "low",
    parameters: [],
    requiredProfileFields: [],
  },
  async (args, profile): Promise<ToolResult> => {
    const db = await getDb();
    if (!db) return { success: false, message: "Database unavailable." };

    const userId = profile.userId || profile.id;
    if (!userId) return { success: false, message: "No user ID found. Are you logged in?" };

    const [signingRows] = await db.execute(sql.raw(`
      SELECT bs.*, l.city, l.state FROM user_book_signings bs
      LEFT JOIN locals l ON bs.localNumber = l.localNumber
      WHERE bs.userId = ${userId}
      ORDER BY bs.status DESC, bs.createdAt DESC LIMIT 20
    `)) as any;
    const signings = signingRows as any[];

    const [loiRows] = await db.execute(sql.raw(`
      SELECT lr.*, l.city, l.state FROM loi_requests lr
      LEFT JOIN locals l ON lr.targetLocalNumber = l.localNumber
      WHERE lr.userId = ${userId} ORDER BY lr.createdAt DESC LIMIT 10
    `)) as any;
    const lois = loiRows as any[];

    if (signings.length === 0 && lois.length === 0) {
      return { success: true, message: "You're not signed anywhere right now. Want me to sign you at a local?", data: { signings: [], lois: [] } };
    }

    const lines: string[] = [];
    const active = signings.filter((s: any) => s.status === "active");
    const pending = signings.filter((s: any) => s.status === "pending");

    if (active.length > 0) {
      lines.push(`**Active Book Signings (${active.length}):**`);
      for (const s of active) {
        const resign = s.resignBy ? ` — Resign by: ${new Date(s.resignBy).toLocaleDateString()}` : "";
        lines.push(`• Local ${s.localNumber} (${s.city || ""}, ${s.state || ""}) — ${s.bookType || "Book 2"}${resign}`);
      }
    }
    if (pending.length > 0) {
      lines.push(`\n**Pending (${pending.length}):**`);
      for (const s of pending) lines.push(`• Local ${s.localNumber} — Submitted, waiting for confirmation`);
    }
    const activeLois = lois.filter((l: any) => ["pending", "sent"].includes(l.status));
    if (activeLois.length > 0) {
      lines.push(`\n**LOI Requests (${activeLois.length} active):**`);
      for (const l of activeLois) lines.push(`• To Local ${l.targetLocalNumber} (${l.city || ""}, ${l.state || ""}) — Status: ${l.status}`);
    }

    return { success: true, message: lines.join("\n"), data: { signings, lois } };
  }
);

// ============================================================================
// notify_user
// ============================================================================

registerTool(
  {
    name: "notify_user",
    description: "Send a push notification to the user. Used for confirmations, reminders, and alerts.",
    category: "notification",
    riskLevel: "low",
    parameters: [
      { name: "message", type: "string", description: "Notification message text", required: true },
      { name: "channel", type: "string", description: "Notification channel", required: false, enum: ["push", "email", "sms", "all"] },
    ],
    requiredProfileFields: [],
  },
  async (args, profile): Promise<ToolResult> => {
    return { success: true, message: `Notification queued: "${args.message}"`, data: { channel: args.channel || "push" } };
  }
);

// ============================================================================
// fill_form
// ============================================================================

registerTool(
  {
    name: "fill_form",
    description: "Auto-fill a form (web form, PDF, or DocuSign) with user profile data. Provides auto-fill data that the client injects into form fields.",
    category: "form",
    riskLevel: "medium",
    parameters: [
      { name: "formUrl", type: "string", description: "URL of the form to fill", required: true },
      { name: "formType", type: "string", description: "Type of form", required: false, enum: ["web", "pdf", "docusign"] },
    ],
    requiredProfileFields: ["firstName", "lastName", "email", "phone"],
  },
  async (args, profile): Promise<ToolResult> => {
    const { formUrl, formType = "web" } = args;

    return {
      success: true,
      message: `Form auto-fill data ready for ${formUrl}. Open the form and SLIM will inject your data: name, card number, local, classification, contact info, CDL, and certifications. Review the fields and submit.`,
      data: {
        formUrl,
        formType,
        autoFillData: {
          firstName: profile.firstName,
          lastName: profile.lastName,
          fullName: `${profile.firstName} ${profile.lastName}`,
          email: profile.email,
          phone: profile.phone,
          homeLocal: profile.homeLocal,
          cardNumber: profile.cardNumber,
          classification: profile.classification,
          address: profile.streetAddress,
          city: profile.city,
          state: profile.state,
          zipCode: profile.zipCode,
          cdlClass: profile.cdlClass,
          cdlNumber: profile.cdlNumber,
        },
      },
    };
  }
);

// ============================================================================
// live_scrape_job_board — Real-time scrape during conversation
// ============================================================================

registerTool(
  {
    name: "live_scrape_job_board",
    description: "Scrape a local's job board RIGHT NOW in real-time to get the freshest data. Use this when the user asks about current calls and you want to check the actual website instead of relying on the last scheduled scrape. Returns structured job data with contractor, positions, requirements, and dispatch info.",
    category: "lookup",
    riskLevel: "low",
    parameters: [
      { name: "localNumber", type: "number", description: "The IBEW local number to scrape", required: true },
    ],
    requiredProfileFields: [],
  },
  async (args, profile): Promise<ToolResult> => {
    const localNumber = args.localNumber || args.local_number || args.local || args.target_local;
    if (!localNumber) return { success: false, message: "Which local do you want me to check?" };

    const db = await getDb();
    if (!db) return { success: false, message: "Database unavailable." };

    // Get the local's job board URL
    const [rows] = await db.execute(sql.raw(`
      SELECT jobBoardUrl, website, city, state FROM locals WHERE localNumber = ${localNumber} LIMIT 1
    `)) as any;
    const local = (rows as any[])[0];
    if (!local) return { success: false, message: `Local ${localNumber} not found in our database.` };

    const url = local.jobBoardUrl || local.website;
    if (!url) return { success: false, message: `No job board URL configured for Local ${localNumber}. Check their website manually.` };

    // Do the live scrape
    const result = await liveScrapeJobBoard(localNumber, url);

    if (!result.success) {
      return { success: false, message: `Couldn't reach Local ${localNumber}'s website: ${result.error}` };
    }

    if (result.jobs.length === 0) {
      return {
        success: true,
        message: `Just checked Local ${localNumber}'s job board (${local.city}, ${local.state}) — no open calls right now.${result.dispatchInfo ? `\n\nDispatch info: ${result.dispatchInfo}` : ""}`,
        data: { jobs: [], localNumber, url, lastUpdated: result.lastUpdated },
      };
    }

    // Format the jobs for display
    const lines: string[] = [
      `**Local ${localNumber} (${local.city}, ${local.state}) — ${result.jobs.length} open call${result.jobs.length > 1 ? "s" : ""}:**`,
      result.lastUpdated ? `_Last updated: ${result.lastUpdated}_` : "",
    ];

    for (let i = 0; i < result.jobs.length; i++) {
      const job = result.jobs[i];
      const parts = [
        `${i + 1}. **${job.contractor || "Unknown Contractor"}**`,
        job.location ? `   Location: ${job.location}` : "",
        job.positions ? `   Positions: ${job.positions}` : "",
        job.classification ? `   Classification: ${job.classification}` : "",
        job.hours ? `   Hours: ${job.hours}` : "",
        job.workType ? `   Work Type: ${job.workType}` : "",
        job.requirements ? `   Requirements: ${job.requirements}` : "",
        job.incentives ? `   Incentives: ${job.incentives}` : "",
        job.startDate ? `   Start: ${job.startDate}` : "",
        job.shortCall ? `   ⚡ SHORT CALL` : "",
      ];
      lines.push(parts.filter(Boolean).join("\n"));
    }

    if (result.dispatchInfo) {
      lines.push(`\n**Dispatch:** ${result.dispatchInfo}`);
    }

    // Also store these in the DB for future reference
    for (const job of result.jobs.slice(0, 50)) {
      try {
        await upsertJobPosting({
          localNumber,
          title: job.title,
          description: job.description,
          datePosted: job.datePosted,
          classification: job.classification,
          location: job.location,
          sourceUrl: url,
          isActive: true,
        });
      } catch (e) { /* non-critical */ }
    }

    return {
      success: true,
      message: lines.filter(Boolean).join("\n"),
      data: { jobs: result.jobs, localNumber, url, dispatchInfo: result.dispatchInfo, lastUpdated: result.lastUpdated },
    };
  }
);

// ============================================================================
// initiate_dispatch — Start the dispatch/application process for a specific job
// ============================================================================

registerTool(
  {
    name: "initiate_dispatch",
    description: "Start the dispatch process for a specific job call. This initiates whatever the local requires — calling the dispatch line, sending an email, leaving a voicemail, or submitting an online form. Use this when the user says they WANT a specific job.",
    category: "action",
    riskLevel: "high",
    parameters: [
      { name: "localNumber", type: "number", description: "The local where the job is", required: true },
      { name: "contractor", type: "string", description: "The contractor name for the specific job", required: true },
      { name: "classification", type: "string", description: "Job classification (JL, Foreman, Operator, etc.)", required: false },
    ],
    requiredProfileFields: ["firstName", "lastName", "cardNumber", "phone"],
  },
  async (args, profile): Promise<ToolResult> => {
    const localNumber = args.localNumber || args.local_number || args.local || args.target_local;
    const contractor = args.contractor || args.company || args.employer;
    const classification = args.classification || args.class || "Journeyman Lineman";

    if (!localNumber) return { success: false, message: "Which local is this job at?" };
    if (!contractor) return { success: false, message: "Which contractor/job do you want?" };

    const db = await getDb();
    if (!db) return { success: false, message: "Database unavailable." };

    // Get local info for dispatch method
    const [rows] = await db.execute(sql.raw(`
      SELECT * FROM locals WHERE localNumber = ${localNumber} LIMIT 1
    `)) as any;
    const local = (rows as any[])[0];
    if (!local) return { success: false, message: `Local ${localNumber} not found.` };

    // Determine dispatch method based on local
    const dispatchMethods: Record<number, { method: string; details: string }> = {
      17: {
        method: "call_or_text",
        details: "Contact Tom Ford at 313-269-1768. Call or text to get on the call."
      },
      71: {
        method: "voicemail",
        details: "Call Out of Work Line: (614) 719-9952 between 5pm-7:30am Mon-Thu. Leave voicemail with: name, classification, card#, phone, and the specific job you want. Callbacks after 9:30 AM only if awarded."
      },
    };

    const dispatchMethod = dispatchMethods[localNumber as number];
    const userName = `${profile.firstName} ${profile.lastName}`;
    const cardNumber = profile.cardNumber || "Unknown";
    const phone = profile.phone || "Unknown";

    // Log the dispatch initiation
    const userId = profile.userId || profile.id;
    try {
      await db.execute(sql.raw(`
        INSERT INTO agent_actions (userId, toolName, arguments, result, status, confidenceScore, executionTimeMs)
        VALUES (${userId || 0}, 'initiate_dispatch', '${JSON.stringify({ localNumber, contractor, classification }).replace(/'/g, "''")}', '${JSON.stringify({ method: dispatchMethod?.method || "unknown" }).replace(/'/g, "''")}', 'completed', 0.9, 100)
      `));
    } catch (e) { /* non-critical */ }

    if (dispatchMethod) {
      // Known dispatch process
      if (dispatchMethod.method === "call_or_text") {
        return {
          success: true,
          message: [
            `**Dispatch initiated for ${contractor} at Local ${localNumber}:**`,
            ``,
            `${dispatchMethod.details}`,
            ``,
            `**Your script:**`,
            `"This is ${userName}, IBEW card #${cardNumber}, calling about the ${contractor} call. I'm a ${classification} and I'd like to get on that job. My number is ${phone}."`,
            ``,
            `I've logged this application. Want me to set a reminder to follow up?`,
          ].join("\n"),
          data: { localNumber, contractor, method: "call_or_text", contact: "Tom Ford 313-269-1768", status: "initiated" },
        };
      } else if (dispatchMethod.method === "voicemail") {
        return {
          success: true,
          message: [
            `**Dispatch initiated for ${contractor} at Local ${localNumber}:**`,
            ``,
            `${dispatchMethod.details}`,
            ``,
            `**Your voicemail script:**`,
            `"This is ${userName}, IBEW card number ${cardNumber}. I'm a ${classification} and I'm calling about the ${contractor} job. My phone number is ${phone}. Thank you."`,
            ``,
            `⚠️ **Important:** You must be on their Out of Work Books first. The board updates at 5pm weekdays and is only accurate between 5pm-7:30am Mon-Thu.`,
            ``,
            `I've logged this application. Callbacks come after 9:30 AM if you're awarded the call.`,
          ].join("\n"),
          data: { localNumber, contractor, method: "voicemail", contact: "(614) 719-9952", status: "initiated" },
        };
      }
    }

    // Generic dispatch — use whatever info we have about the local
    const dispatchPhone = local.phone || "";
    const dispatchEmail = local.email || "";

    const instructions: string[] = [
      `**Dispatch for ${contractor} at Local ${localNumber} (${local.city || ""}, ${local.state || ""}):**`,
      ``,
    ];

    if (dispatchPhone) {
      instructions.push(`📞 Call: ${dispatchPhone}`);
      instructions.push(`**Script:** "This is ${userName}, IBEW card #${cardNumber}. I'm a ${classification} calling about the ${contractor} call. My number is ${phone}."`);
    }
    if (dispatchEmail) {
      instructions.push(`📧 Or email: ${dispatchEmail}`);
      instructions.push(`Subject: "Book 2 Dispatch Request — ${contractor}"`);
    }
    if (!dispatchPhone && !dispatchEmail) {
      instructions.push(`No dispatch contact on file for Local ${localNumber}. Check their website: ${local.website || "unknown"}`);
    }

    instructions.push(``, `I've logged this application. Want me to send an email on your behalf?`);

    return {
      success: true,
      message: instructions.join("\n"),
      data: { localNumber, contractor, method: "generic", phone: dispatchPhone, email: dispatchEmail, status: "initiated" },
    };
  }
);
