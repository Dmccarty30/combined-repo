import "dotenv/config";
import express from "express";
import { createServer } from "http";
import net from "net";
import { createExpressMiddleware } from "@trpc/server/adapters/express";

import { registerAuthRoutes, authenticateFromCookie } from "../authService";
import { startDailyScheduler } from "../jobCallsScheduler";
import { uploadPayScalesToRAG } from "../payScaleScraper";
import { startStormMonitor } from "../stormMonitor";
import { verifyEmailConnection } from "../emailService";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { serveStatic, setupVite } from "./vite";
import { aiChatStream } from "../aiDualBackend";
import { buildAIContext, buildAugmentedPrompt } from "../aiContext";
import { IBEW_SYSTEM_PROMPT } from "../ibewKnowledge";
import { needsWebSearch, searchForContext, getCurrentTimeContext } from "../webSearch";

import { ragRouter } from "../ragRoutes";
import { getDb } from "../db";
import { sql } from "drizzle-orm";

import { initRAGTables, searchDocuments, formatRAGContext } from "../ragSystem";
import { seedRAGDocuments } from "../ragSeedData";
import { getAgentSystemPrompt, parseToolCalls, executeToolCall, getUserActions } from "../agent";
import { getUserProfile } from "../db";
import { initiateBookSign, approveBookSign, buildApprovalPageHtml } from "../bookSignApproval";
// Full RAG load runs as separate script: node --max-old-space-size=4096 ragLoader.mjs

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const server = net.createServer();
    server.listen(port, () => {
      server.close(() => resolve(true));
    });
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort: number = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

async function startServer() {
  const app = express();
  const server = createServer(app);
  // Configure body parser with larger size limit for file uploads
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));
  // Auth routes (email/password with JWT sessions)
  registerAuthRoutes(app);

  // ─── SSE Streaming AI Chat Endpoint ───────────────────────────────────────
  app.post('/api/chat/stream', async (req, res) => {
    // Authenticate using standalone auth (email/password JWT sessions)
    let user: any = null;
    try {
      user = await authenticateFromCookie(req);
    } catch {
      // Auth failed
    }
    if (!user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const { message, model, context: chatContext } = req.body || {};
    if (!message || typeof message !== 'string') {
      res.status(400).json({ error: 'message is required' });
      return;
    }

    // Build existing RAG context (job data, local info)
    const ragResult = await buildAIContext(message, user?.id);

    // Search uploaded documents (CBAs, bylaws, safety manuals, etc.)
    // Filter by mentioned local number so results are specific to the hall being asked about
    let documentContext = '';
    try {
      const { extractLocalNumbers } = await import('../aiContext');
      const mentionedLocals = extractLocalNumbers(message);
      const searchOpts: any = { topK: 5, minScore: 0.35 };
      if (mentionedLocals.length > 0) {
        searchOpts.localNumber = mentionedLocals[0]; // Filter RAG to the specific local
      }
      const docResults = await searchDocuments(message, searchOpts);
      if (docResults.length > 0) {
        documentContext = formatRAGContext(docResults);
      }
    } catch (err) {
      console.warn('[SLIM] Document RAG search failed:', err);
    }

    // Web search: if the question needs current info, search the web
    let webSearchContext = '';
    if (needsWebSearch(message)) {
      try {
        webSearchContext = await searchForContext(message);
      } catch (err) {
        console.warn('[SLIM] Web search failed:', err);
      }
    }

    // Build the full system prompt with all context sources
    const timeContext = getCurrentTimeContext();
    const fullContext = [
      ragResult.context,
      documentContext,
      webSearchContext ? `\n\n--- LIVE WEB SEARCH RESULTS ---\n${webSearchContext}` : '',
      `\n\n--- CURRENT TIME ---\n${timeContext}`,
    ].join('');

    const agentPrompt = getAgentSystemPrompt();
    // Inject user profile into context so SLIM knows their data for tool calls
    let userProfileContext = '';
    if (user?.id) {
      const profile = await getUserProfile(user.id);
      if (profile) {
        userProfileContext = `\n\n--- USER PROFILE (use these values in tool calls, do NOT use placeholders) ---\nName: ${profile.firstName} ${profile.lastName}\nHome Local: ${profile.homeLocal}\nCard #: ${profile.cardNumber}\nClassification: ${profile.classification || 'Journeyman Lineman'}\nPhone: ${profile.phone}\nEmail: ${profile.email}\n${profile.cdlClass ? `CDL: Class ${profile.cdlClass} (${profile.cdlState})` : ''}\n${profile.osha10 ? 'OSHA 10: Yes' : ''}\n${profile.osha30 ? 'OSHA 30: Yes' : ''}\n${profile.duesCurrentThrough ? `Dues Current Through: ${profile.duesCurrentThrough}` : ''}\n---`;
      }
    }
    const augmentedPrompt = buildAugmentedPrompt(IBEW_SYSTEM_PROMPT + '\n\n' + agentPrompt + userProfileContext, fullContext
    );

    const messages = [
      { role: 'system', content: augmentedPrompt },
      { role: 'user', content: message },
    ];

    // Set SSE headers
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    // Send sources as first event
    res.write(`data: ${JSON.stringify({ sources: ragResult.sources })}\n\n`);

    // Stream the response — with agent tool call detection
    // We need to collect the full response to check for tool calls
    let fullResponse = '';
    const originalWrite = res.write.bind(res);
    const originalEnd = res.end.bind(res);

    // Intercept writes to collect the full response AND prevent premature end()
    const interceptedRes = Object.create(res);
    let endCalled = false;
    interceptedRes.write = (data: any) => {
      const str = typeof data === 'string' ? data : data.toString();
      // Parse SSE data to collect content
      const lines = str.split('\n');
      for (const line of lines) {
        if (line.startsWith('data: ')) {
          try {
            const parsed = JSON.parse(line.slice(6));
            if (parsed.content) fullResponse += parsed.content;
          } catch { }
        }
      }
      return originalWrite(data);
    };
    // Intercept end() — DON'T close the connection yet, we may need to write tool results
    interceptedRes.end = (...args: any[]) => { endCalled = true; };
    interceptedRes.setHeader = res.setHeader.bind(res);
    interceptedRes.flushHeaders = res.flushHeaders.bind(res);

    await aiChatStream(messages, interceptedRes, model);

    // After streaming completes, check for tool calls in the response
    const toolCalls = parseToolCalls(fullResponse);
    if (toolCalls.length > 0 && user?.id) {
      // Execute tool calls
      const profile = await getUserProfile(user.id);
      for (const tc of toolCalls) {
        try {
          const result = await executeToolCall(tc, user.id, profile || null);
          // Stream the tool result back to the client
          originalWrite(`data: ${JSON.stringify({ agentAction: { tool: tc.name, result } })}\n\n`);
        } catch (err: any) {
          originalWrite(`data: ${JSON.stringify({ agentAction: { tool: tc.name, error: err.message } })}\n\n`);
        }
      }
    }

    // Now actually close the connection
    originalEnd();
  });

  // Bookmarklet installation page — served as raw HTML outside React to avoid javascript: URL blocking
  app.get('/api/bookmarklet', (req, res) => {
    const origin = `${req.protocol}://${req.get('host')}`;
    const code = `(function(){var apiUrl='${origin}/api/trpc/profile.getPreFillData?batch=1&input='+encodeURIComponent(JSON.stringify({0:{json:{localNumber:0}}}));fetch(apiUrl,{credentials:'include'}).then(function(r){return r.json()}).then(function(data){var d=data[0].result.data.json;if(!d){alert('TRAMP GUIDE: No profile data found. Please save your info in the Dashboard first.');return;}var map={firstname:d.firstName,first_name:d.firstName,fname:d.firstName,first:d.firstName,lastname:d.lastName,last_name:d.lastName,lname:d.lastName,last:d.lastName,name:d.fullName,fullname:d.fullName,full_name:d.fullName,email:d.email,email_address:d.email,emailaddress:d.email,phone:d.phone,phonenumber:d.phone,phone_number:d.phone,telephone:d.phone,tel:d.phone,cell:d.phone,mobile:d.phone,local:d.homeLocal,homelocal:d.homeLocal,home_local:d.homeLocal,local_number:d.homeLocal,localnumber:d.homeLocal,localunion:d.homeLocal,'card number':d.cardNumber,cardnumber:d.cardNumber,card_number:d.cardNumber,card:d.cardNumber,ticket:d.cardNumber,classification:d.classification,class:d.classification,trade:d.classification,craft:d.classification};var filled=0;document.querySelectorAll('input,select,textarea').forEach(function(el){var n=(el.name||'').toLowerCase().replace(/[\\s_-]+/g,'');if(el.type==='hidden'||el.type==='submit')return;if(el.type==='checkbox'){var cn=el.name.toLowerCase();if(cn.includes('cdl')&&d.cdlNumber){el.checked=true;filled++;}if(cn.includes('osha')&&cn.includes('10')&&d.osha10==='Yes'){el.checked=true;filled++;}if(cn.includes('osha')&&cn.includes('30')&&d.osha30==='Yes'){el.checked=true;filled++;}return;}for(var k in map){var nk=k.replace(/[\\s_-]+/g,'');if(n===nk||n.includes(nk)){if(el.tagName==='SELECT'){var opts=el.options;for(var i=0;i<opts.length;i++){if(opts[i].value.toLowerCase().includes(map[k].toLowerCase())||opts[i].text.toLowerCase().includes(map[k].toLowerCase())){el.selectedIndex=i;filled++;break;}}}else{el.value=map[k];el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));filled++;}break;}}});alert('TRAMP GUIDE: Filled '+filled+' fields! Review and submit the form.');}).catch(function(e){alert('TRAMP GUIDE: Error - '+e.message+'\\nMake sure you are logged in at your Tramp Guide app.');});})();`;
    const bookmarkletUrl = `javascript:${encodeURIComponent(code)}`;
    res.setHeader('Content-Type', 'text/html');
    res.send(`<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>IBEW Auto-Fill Bookmarklet</title>
<style>*{margin:0;padding:0;box-sizing:border-box}body{background:#0a0a0a;color:#fff;font-family:monospace;padding:24px;max-width:600px;margin:0 auto}
h1{color:#fbbf24;font-size:18px;margin-bottom:16px}p{color:#999;font-size:13px;line-height:1.6;margin-bottom:12px}
.btn{display:inline-block;padding:12px 24px;background:#06b6d4;color:#000;font-weight:bold;text-decoration:none;font-size:14px;text-transform:uppercase;letter-spacing:1px;margin:16px 0}
.btn:hover{background:#22d3ee}.step{border-left:2px solid #333;padding:8px 0 8px 16px;margin:8px 0;color:#ccc;font-size:12px}
.code{background:#1a1a1a;border:1px solid #333;padding:12px;font-size:11px;word-break:break-all;margin:12px 0;color:#06b6d4;max-height:200px;overflow-y:auto}
.copy-btn{padding:8px 16px;background:#fbbf24;color:#000;border:none;font-weight:bold;font-size:12px;text-transform:uppercase;cursor:pointer;letter-spacing:1px}
.copy-btn:hover{background:#f59e0b}.success{color:#22c55e;display:none;font-size:12px;margin-left:8px}
</style></head><body>
<h1>⚡ IBEW AUTO-FILL BOOKMARKLET</h1>
<p>This bookmarklet auto-fills union hall signing forms with your saved profile data from the Tramp Guide app.</p>
<h2 style="color:#fbbf24;font-size:14px;margin:20px 0 12px">DESKTOP — Drag to Bookmarks Bar:</h2>
<a class="btn" href="${bookmarkletUrl}">⚡ IBEW Auto-Fill</a>
<h2 style="color:#fbbf24;font-size:14px;margin:20px 0 12px">MOBILE (Android/iOS) — Manual Install:</h2>
<div class="step">1. Copy the code below</div>
<div class="step">2. Create a new bookmark in your browser (bookmark any page)</div>
<div class="step">3. Edit the bookmark and replace the URL with the copied code</div>
<div class="step">4. Save the bookmark — now tap it on any union signing page</div>
<div class="code" id="codeBlock">${bookmarkletUrl}</div>
<button class="copy-btn" onclick="navigator.clipboard.writeText(document.getElementById('codeBlock').textContent).then(function(){document.getElementById('copied').style.display='inline';setTimeout(function(){document.getElementById('copied').style.display='none'},2000)})">Copy Code</button>
<span id="copied" class="success">✓ Copied!</span>
<h2 style="color:#fbbf24;font-size:14px;margin:20px 0 12px">HOW TO USE:</h2>
<div class="step">1. Go to any union hall's Book 2 signing form page</div>
<div class="step">2. Click/tap the "IBEW Auto-Fill" bookmark</div>
<div class="step">3. Your saved profile data fills matching fields automatically</div>
<div class="step">4. Review the filled data and submit the form</div>
<p style="margin-top:24px;color:#666;font-size:11px">Note: You must be logged in to the Tramp Guide app for this to work.</p>
</body></html>`);
  });
  // ─── User Preferences API (Server-side sync) ───────────────────────────────
  app.get('/api/preferences', async (req, res) => {
    let user: any = null;
    try { user = await authenticateFromCookie(req); } catch { }
    if (!user) { res.status(401).json({ error: 'Unauthorized' }); return; }
    try {
      const db = await getDb();
      if (!db) { res.status(500).json({ error: 'Database unavailable' }); return; }
      const [rows] = await db.execute(sql`SELECT * FROM user_preferences WHERE user_id = ${user.id}`) as any;
      if ((rows as any[]).length === 0) {
        res.json({ pushNotifications: true, emailNotifications: true, smsNotifications: true, jobCallAlerts: true, stormAlerts: true, autoApply: true });
      } else {
        const row = (rows as any[])[0];
        res.json({
          pushNotifications: !!row.push_notifications,
          emailNotifications: !!row.email_notifications,
          smsNotifications: !!row.sms_notifications,
          jobCallAlerts: !!row.job_call_alerts,
          stormAlerts: !!row.storm_alerts,
          autoApply: !!row.auto_apply,
        });
      }
    } catch (e: any) { res.status(500).json({ error: e.message }); }
  });

  app.put('/api/preferences', async (req, res) => {
    let user: any = null;
    try { user = await authenticateFromCookie(req); } catch { }
    if (!user) { res.status(401).json({ error: 'Unauthorized' }); return; }
    try {
      const db = await getDb();
      if (!db) { res.status(500).json({ error: 'Database unavailable' }); return; }
      const { pushNotifications, emailNotifications, smsNotifications, jobCallAlerts, stormAlerts, autoApply } = req.body;
      const pn = pushNotifications ?? true;
      const en = emailNotifications ?? true;
      const sn = smsNotifications ?? true;
      const jc = jobCallAlerts ?? true;
      const sa = stormAlerts ?? true;
      const aa = autoApply ?? true;
      await db.execute(sql`INSERT INTO user_preferences (user_id, push_notifications, email_notifications, sms_notifications, job_call_alerts, storm_alerts, auto_apply)
         VALUES (${user.id}, ${pn}, ${en}, ${sn}, ${jc}, ${sa}, ${aa})
         ON DUPLICATE KEY UPDATE
           push_notifications = VALUES(push_notifications),
           email_notifications = VALUES(email_notifications),
           sms_notifications = VALUES(sms_notifications),
           job_call_alerts = VALUES(job_call_alerts),
           storm_alerts = VALUES(storm_alerts),
           auto_apply = VALUES(auto_apply)`);
      res.json({ success: true });
    } catch (e: any) { res.status(500).json({ error: e.message }); }
  });

  // ─── Agent Action History API ─────────────────────────────────────────────
  app.get('/api/agent/actions', async (req, res) => {
    let user: any = null;
    try { user = await authenticateFromCookie(req); } catch { }
    if (!user) { res.status(401).json({ error: 'Unauthorized' }); return; }
    try {
      const actions = await getUserActions(user.id, 50);
      res.json({ actions });
    } catch (e: any) { res.status(500).json({ error: e.message }); }
  });

  app.get('/api/agent/tools', async (req, res) => {
    let user: any = null;
    try { user = await authenticateFromCookie(req); } catch { }
    if (!user) { res.status(401).json({ error: 'Unauthorized' }); return; }
    const { getToolDefinitionsForLLM, getAllTools } = await import('../agent');
    const tools = getAllTools().map(t => ({
      name: t.name,
      description: t.description,
      riskLevel: t.riskLevel,
      category: t.category,
    }));
    res.json({ tools });
  });

  // ─── Book Sign Approval Pipeline ─────────────────────────────────────────
  app.get('/api/book-sign/approve', async (req, res) => {
    const token = req.query.token as string;
    if (!token) {
      res.status(400).send(buildApprovalPageHtml(false, 'Missing approval token.'));
      return;
    }
    const result = await approveBookSign(token);
    res.send(buildApprovalPageHtml(result.success, result.message));
  });

  app.post('/api/book-sign/initiate', async (req, res) => {
    let user: any = null;
    try { user = await authenticateFromCookie(req); } catch { }
    if (!user) { res.status(401).json({ error: 'Unauthorized' }); return; }
    try {
      const { localNumber, bookType, terminationDate, terminationReason, lastEmployer } = req.body;
      // Get user profile
      const profile = await getUserProfile(user.id);
      if (!profile) { res.status(400).json({ error: 'No profile found. Please complete your profile first.' }); return; }
      const result = await initiateBookSign({
        userId: user.id,
        localNumber: localNumber || profile.homeLocal,
        bookType: bookType || 'book1',
        profile: profile as any,
        terminationDate,
        terminationReason,
        lastEmployer,
      });
      res.json(result);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // RAG Document System API
  app.use("/api/rag", ragRouter);

  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );
  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const preferredPort = parseInt(process.env.PORT || "3000");
  const port = await findAvailablePort(preferredPort);

  if (port !== preferredPort) {
    console.log(`Port ${preferredPort} is busy, using port ${port} instead`);
  }

  server.listen(port, async () => {
    console.log(`Server running on http://localhost:${port}/`);
    // Initialize RAG document system tables and seed initial data
    try {
      await initRAGTables();
      await seedRAGDocuments();
      console.log(`[Server] RAG document system: ACTIVE`);
      // Full RAG load runs as separate script to avoid OOM in server process
      // Run: node --max-old-space-size=4096 /home/ubuntu/tramp-workbook-pwa/ragLoader.mjs
      console.log('[Server] To load full RAG knowledge base, run ragLoader.mjs separately');
    } catch (e) {
      console.warn(`[Server] RAG document system: INIT FAILED`, e);
    }
    // Start the daily job calls scraper scheduler
    startDailyScheduler();
    // Run pay scale scraper on startup (and it runs daily with the scheduler)
    uploadPayScalesToRAG().then(ok => {
      if (ok) console.log('[Server] Pay scale data: LOADED into RAG');
      else console.warn('[Server] Pay scale data: FAILED to load into RAG');
    }).catch(e => console.warn('[Server] Pay scale scraper error:', e));
    // Start 24/7 storm roster monitoring
    // startStormMonitor(); // DISABLED: Storm pages are one-time signups, no need for 30-min monitoring
    // Verify email connection
    const emailOk = await verifyEmailConnection();
    if (emailOk) {
      console.log(`[Server] Email notifications: ACTIVE`);
    } else {
      console.warn(`[Server] Email notifications: NOT CONFIGURED or connection failed`);
    }
  });
}

startServer().catch(console.error);
