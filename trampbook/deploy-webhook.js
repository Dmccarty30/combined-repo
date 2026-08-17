/**
 * GitHub Webhook Auto-Deploy Server
 * 
 * Listens for push events from GitHub and auto-deploys the PWA.
 * Runs as a systemd service on port 9000 (internal only).
 * 
 * Flow: GitHub push → webhook → git pull → npm install → build → restart service
 */
import http from "http";
import crypto from "crypto";
import { execSync } from "child_process";
import fs from "fs";

const PORT = 9000;
const SECRET = process.env.WEBHOOK_SECRET || "ibew-tramp-auto-deploy-2026";
const REPO_DIR = "/home/ubuntu/tramp-workbook-pwa";
const LOG_FILE = "/home/ubuntu/deploy-webhook.log";

function log(msg) {
  const timestamp = new Date().toISOString();
  const line = `[${timestamp}] ${msg}`;
  console.log(line);
  fs.appendFileSync(LOG_FILE, line + "\n");
}

function verifySignature(payload, signature) {
  if (!signature) return false;
  const hmac = crypto.createHmac("sha256", SECRET);
  hmac.update(payload);
  const expected = "sha256=" + hmac.digest("hex");
  return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}

function deploy() {
  log("Starting deployment...");
  try {
    // Pull latest code
    log("git pull...");
    execSync("git pull origin main", { cwd: REPO_DIR, timeout: 30000 });
    
    // Install dependencies (if package.json changed)
    log("npm install...");
    execSync("npm install --legacy-peer-deps", { cwd: REPO_DIR, timeout: 120000 });
    
    // Build client
    log("vite build...");
    execSync("npx vite build", { cwd: REPO_DIR, timeout: 120000 });
    
    // Build server
    log("esbuild server...");
    execSync("npx esbuild server/_core/index.ts --platform=node --packages=external --bundle --format=esm --outdir=dist", { cwd: REPO_DIR, timeout: 30000 });
    
    // Restart service
    log("Restarting service...");
    execSync("sudo systemctl restart tramp-workbook-pwa", { timeout: 15000 });
    
    log("Deployment complete!");
    return { success: true, message: "Deployed successfully" };
  } catch (err) {
    log(`Deployment FAILED: ${err.message}`);
    return { success: false, message: err.message };
  }
}

const server = http.createServer((req, res) => {
  if (req.method === "POST" && req.url === "/webhook") {
    let body = "";
    req.on("data", (chunk) => { body += chunk; });
    req.on("end", () => {
      const signature = req.headers["x-hub-signature-256"];
      
      // Verify signature if secret is set
      if (SECRET && !verifySignature(body, signature)) {
        log("Invalid signature - rejecting webhook");
        res.writeHead(401);
        res.end("Unauthorized");
        return;
      }

      try {
        const payload = JSON.parse(body);
        const event = req.headers["x-github-event"];
        
        if (event === "push" && payload.ref === "refs/heads/main") {
          log(`Push to main by ${payload.pusher?.name || "unknown"}: ${payload.head_commit?.message || "no message"}`);
          res.writeHead(200);
          res.end(JSON.stringify({ status: "deploying" }));
          
          // Deploy asynchronously (don't block the webhook response)
          setTimeout(() => deploy(), 1000);
        } else {
          log(`Ignoring event: ${event} ref: ${payload.ref || "none"}`);
          res.writeHead(200);
          res.end(JSON.stringify({ status: "ignored" }));
        }
      } catch (err) {
        log(`Error parsing webhook: ${err.message}`);
        res.writeHead(400);
        res.end("Bad request");
      }
    });
  } else if (req.method === "GET" && req.url === "/health") {
    res.writeHead(200);
    res.end(JSON.stringify({ status: "ok", service: "deploy-webhook" }));
  } else if (req.method === "POST" && req.url === "/deploy") {
    // Manual deploy trigger (no auth needed since it's internal)
    log("Manual deploy triggered");
    res.writeHead(200);
    res.end(JSON.stringify({ status: "deploying" }));
    setTimeout(() => deploy(), 1000);
  } else {
    res.writeHead(404);
    res.end("Not found");
  }
});

server.listen(PORT, "127.0.0.1", () => {
  log(`Deploy webhook server listening on 127.0.0.1:${PORT}`);
});
