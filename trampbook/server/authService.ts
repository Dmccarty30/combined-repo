/**
 * Standalone Auth Service for IBEW Tramp Guide PWA
 * 
 * Fully self-owned authentication system — no external OAuth dependency.
 * Supports email/password login, registration with invite codes,
 * password reset via email, email verification, and role-based access.
 * 
 * All user data lives in YOUR TiDB database. You own everything.
 */

import bcrypt from "bcryptjs";
import { eq, and, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import { mysqlTable, int, varchar, text, timestamp, boolean, mysqlEnum } from "drizzle-orm/mysql-core";
import { SignJWT, jwtVerify } from "jose";
import crypto from "crypto";
import type { Request, Response, Express } from "express";
import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import * as db from "./db";
import { ENV } from "./_core/env";
import { locals, userWatchList } from "../drizzle/schema";
import { getDb } from "./db";

// ==================== SCHEMA ====================

export const authCredentials = mysqlTable("auth_credentials", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  email: varchar("email", { length: 320 }).notNull().unique(),
  passwordHash: varchar("passwordHash", { length: 128 }).notNull(),
  emailVerified: boolean("emailVerified").default(false).notNull(),
  verificationToken: varchar("verificationToken", { length: 128 }),
  resetToken: varchar("resetToken", { length: 128 }),
  resetTokenExpiry: timestamp("resetTokenExpiry"),
  failedAttempts: int("failedAttempts").default(0).notNull(),
  lockedUntil: timestamp("lockedUntil"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const inviteCodes = mysqlTable("invite_codes", {
  id: int("id").autoincrement().primaryKey(),
  code: varchar("code", { length: 64 }).notNull().unique(),
  createdBy: int("createdBy").notNull(),
  usedBy: int("usedBy"),
  maxUses: int("maxUses").default(1).notNull(),
  useCount: int("useCount").default(0).notNull(),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  expiresAt: timestamp("expiresAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const refreshTokens = mysqlTable("refresh_tokens", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  tokenHash: varchar("tokenHash", { length: 128 }).notNull().unique(),
  deviceInfo: varchar("deviceInfo", { length: 255 }),
  expiresAt: timestamp("expiresAt").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

// ==================== CONSTANTS ====================

const SALT_ROUNDS = 12;
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes
const RESET_TOKEN_EXPIRY_MS = 60 * 60 * 1000; // 1 hour
const REFRESH_TOKEN_EXPIRY_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const SESSION_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

// ==================== HELPERS ====================

async function getDatabase() {
  if (!process.env.DATABASE_URL) return null;
  return drizzle(process.env.DATABASE_URL);
}

function getJwtSecret() {
  return new TextEncoder().encode(ENV.cookieSecret);
}

async function createSessionToken(userId: number, openId: string, name: string, role: string): Promise<string> {
  const secret = getJwtSecret();
  return new SignJWT({
    openId,
    appId: ENV.appId,
    name,
    userId,
    role,
  })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setExpirationTime(Math.floor((Date.now() + SESSION_EXPIRY_MS) / 1000))
    .sign(secret);
}

function generateToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

function generateInviteCode(): string {
  // Generate a readable 8-char code like "IBEW-XXXX"
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "IBEW-";
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

// ==================== AUTH ROUTES ====================

export function registerAuthRoutes(app: Express) {
  
  // ---- REGISTER ----
  app.post("/api/auth/register", async (req: Request, res: Response) => {
    try {
      const { email, password, name, inviteCode } = req.body;

      if (!email || !password || !name) {
        res.status(400).json({ error: "Email, password, and name are required" });
        return;
      }

      if (password.length < 8) {
        res.status(400).json({ error: "Password must be at least 8 characters" });
        return;
      }

      const emailLower = email.toLowerCase().trim();
      const db2 = await getDatabase();
      if (!db2) {
        res.status(500).json({ error: "Database unavailable" });
        return;
      }

      // Check if email already exists
      const existing = await db2.select().from(authCredentials).where(eq(authCredentials.email, emailLower)).limit(1);
      if (existing.length > 0) {
        res.status(409).json({ error: "An account with this email already exists" });
        return;
      }

      // Validate invite code if provided (required for now)
      let assignedRole: "user" | "admin" = "user";
      if (inviteCode) {
        const codeResult = await db2.select().from(inviteCodes).where(eq(inviteCodes.code, inviteCode.toUpperCase())).limit(1);
        if (codeResult.length === 0) {
          res.status(400).json({ error: "Invalid invite code" });
          return;
        }
        const code = codeResult[0];
        if (code.expiresAt && new Date(code.expiresAt) < new Date()) {
          res.status(400).json({ error: "Invite code has expired" });
          return;
        }
        if (code.useCount >= code.maxUses) {
          res.status(400).json({ error: "Invite code has been fully used" });
          return;
        }
        assignedRole = code.role as "user" | "admin";
        // Increment use count
        await db2.update(inviteCodes).set({ useCount: sql`${inviteCodes.useCount} + 1` }).where(eq(inviteCodes.id, code.id));
      }

      // Hash password
      const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

      // Generate openId for compatibility with existing system
      const openId = `local_${crypto.randomBytes(16).toString("hex")}`;

      // Create user in main users table
      await db.upsertUser({
        openId,
        name: name.trim(),
        email: emailLower,
        loginMethod: "email",
        lastSignedIn: new Date(),
        role: assignedRole,
      });

      const user = await db.getUserByOpenId(openId);
      if (!user) {
        res.status(500).json({ error: "Failed to create user" });
        return;
      }

      // Create auth credentials
      const verificationToken = generateToken();
      await db2.insert(authCredentials).values({
        userId: user.id,
        email: emailLower,
        passwordHash,
        emailVerified: false,
        verificationToken,
      });

      // Auto-create profile
      const nameParts = name.trim().split(/\s+/);
      const firstName = nameParts[0] || "";
      const lastName = nameParts.length > 1 ? nameParts.slice(1).join(" ") : "";
      await db.upsertUserProfile({
        userId: user.id,
        firstName: firstName || null,
        lastName: lastName || null,
        email: emailLower,
      });

      // Auto-add ALL locals to watch list for new user (so they get all notifications)
      try {
        const watchDb = await getDb();
        if (watchDb) {
          const allLocals = await watchDb.select({ localNumber: locals.localNumber }).from(locals);
          if (allLocals.length > 0) {
            const watchEntries = allLocals.map(l => ({
              userId: user.id,
              localNumber: l.localNumber,
              notifyJobCalls: true,
              notifyResignDates: true,
            }));
            await watchDb.insert(userWatchList).values(watchEntries);
            console.log(`[Auth] Auto-added ${allLocals.length} locals to watch list for new user ${user.id}`);
          }
        }
      } catch (watchErr) {
        console.error("[Auth] Failed to auto-add locals to watch list:", watchErr);
      }

      // Send verification email (async, don't block)
      sendVerificationEmail(emailLower, verificationToken, name).catch(err => {
        console.error("[Auth] Failed to send verification email:", err);
      });

      // Create session immediately (email verification is soft requirement)
      const sessionToken = await createSessionToken(user.id, openId, name, assignedRole);
      const cookieOptions = getSessionCookieOptions(req);
      res.cookie(COOKIE_NAME, sessionToken, { ...cookieOptions, maxAge: SESSION_EXPIRY_MS });

      res.json({ success: true, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
    } catch (error) {
      console.error("[Auth] Registration failed:", error);
      res.status(500).json({ error: "Registration failed" });
    }
  });

  // ---- LOGIN ----
  app.post("/api/auth/login", async (req: Request, res: Response) => {
    try {
      const { email, password } = req.body;

      if (!email || !password) {
        res.status(400).json({ error: "Email and password are required" });
        return;
      }

      const emailLower = email.toLowerCase().trim();
      const db2 = await getDatabase();
      if (!db2) {
        res.status(500).json({ error: "Database unavailable" });
        return;
      }

      // Find credentials
      const creds = await db2.select().from(authCredentials).where(eq(authCredentials.email, emailLower)).limit(1);
      if (creds.length === 0) {
        res.status(401).json({ error: "Invalid email or password" });
        return;
      }

      const cred = creds[0];

      // Check lockout
      if (cred.lockedUntil && new Date(cred.lockedUntil) > new Date()) {
        const remainingMs = new Date(cred.lockedUntil).getTime() - Date.now();
        const remainingMin = Math.ceil(remainingMs / 60000);
        res.status(429).json({ error: `Account locked. Try again in ${remainingMin} minutes.` });
        return;
      }

      // Verify password
      const valid = await bcrypt.compare(password, cred.passwordHash);
      if (!valid) {
        // Increment failed attempts
        const newAttempts = cred.failedAttempts + 1;
        const updates: any = { failedAttempts: newAttempts };
        if (newAttempts >= MAX_FAILED_ATTEMPTS) {
          updates.lockedUntil = new Date(Date.now() + LOCKOUT_DURATION_MS);
        }
        await db2.update(authCredentials).set(updates).where(eq(authCredentials.id, cred.id));
        res.status(401).json({ error: "Invalid email or password" });
        return;
      }

      // Reset failed attempts on successful login
      await db2.update(authCredentials).set({ failedAttempts: 0, lockedUntil: null }).where(eq(authCredentials.id, cred.id));

      // Get user from main table
      const user = await db.getUserById(cred.userId);
      if (!user) {
        res.status(401).json({ error: "User account not found" });
        return;
      }

      // Update last signed in
      await db.upsertUser({ openId: user.openId, lastSignedIn: new Date() });

      // Create session
      const sessionToken = await createSessionToken(user.id, user.openId, user.name || "", user.role);
      const cookieOptions = getSessionCookieOptions(req);
      res.cookie(COOKIE_NAME, sessionToken, { ...cookieOptions, maxAge: SESSION_EXPIRY_MS });

      res.json({ success: true, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
    } catch (error) {
      console.error("[Auth] Login failed:", error);
      res.status(500).json({ error: "Login failed" });
    }
  });

  // ---- LOGOUT ----
  app.post("/api/auth/logout", (req: Request, res: Response) => {
    const cookieOptions = getSessionCookieOptions(req);
    res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
    res.json({ success: true });
  });

  // ---- FORGOT PASSWORD ----
  app.post("/api/auth/forgot-password", async (req: Request, res: Response) => {
    try {
      const { email } = req.body;
      if (!email) {
        res.status(400).json({ error: "Email is required" });
        return;
      }

      const emailLower = email.toLowerCase().trim();
      const db2 = await getDatabase();
      if (!db2) {
        res.status(500).json({ error: "Database unavailable" });
        return;
      }

      const creds = await db2.select().from(authCredentials).where(eq(authCredentials.email, emailLower)).limit(1);
      
      // Always return success to prevent email enumeration
      if (creds.length === 0) {
        res.json({ success: true, message: "If an account exists with this email, a reset link has been sent." });
        return;
      }

      const resetToken = generateToken();
      const resetTokenExpiry = new Date(Date.now() + RESET_TOKEN_EXPIRY_MS);

      await db2.update(authCredentials).set({
        resetToken,
        resetTokenExpiry,
      }).where(eq(authCredentials.id, creds[0].id));

      // Send reset email
      sendPasswordResetEmail(emailLower, resetToken).catch(err => {
        console.error("[Auth] Failed to send reset email:", err);
      });

      res.json({ success: true, message: "If an account exists with this email, a reset link has been sent." });
    } catch (error) {
      console.error("[Auth] Forgot password failed:", error);
      res.status(500).json({ error: "Failed to process request" });
    }
  });

  // ---- RESET PASSWORD ----
  app.post("/api/auth/reset-password", async (req: Request, res: Response) => {
    try {
      const { token, password } = req.body;
      if (!token || !password) {
        res.status(400).json({ error: "Token and new password are required" });
        return;
      }

      if (password.length < 8) {
        res.status(400).json({ error: "Password must be at least 8 characters" });
        return;
      }

      const db2 = await getDatabase();
      if (!db2) {
        res.status(500).json({ error: "Database unavailable" });
        return;
      }

      const creds = await db2.select().from(authCredentials).where(eq(authCredentials.resetToken, token)).limit(1);
      if (creds.length === 0) {
        res.status(400).json({ error: "Invalid or expired reset token" });
        return;
      }

      const cred = creds[0];
      if (cred.resetTokenExpiry && new Date(cred.resetTokenExpiry) < new Date()) {
        res.status(400).json({ error: "Reset token has expired" });
        return;
      }

      const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
      await db2.update(authCredentials).set({
        passwordHash,
        resetToken: null,
        resetTokenExpiry: null,
        failedAttempts: 0,
        lockedUntil: null,
      }).where(eq(authCredentials.id, cred.id));

      res.json({ success: true, message: "Password has been reset successfully" });
    } catch (error) {
      console.error("[Auth] Reset password failed:", error);
      res.status(500).json({ error: "Failed to reset password" });
    }
  });

  // ---- VERIFY EMAIL ----
  app.get("/api/auth/verify-email", async (req: Request, res: Response) => {
    try {
      const token = req.query.token as string;
      if (!token) {
        res.status(400).json({ error: "Verification token is required" });
        return;
      }

      const db2 = await getDatabase();
      if (!db2) {
        res.status(500).json({ error: "Database unavailable" });
        return;
      }

      const creds = await db2.select().from(authCredentials).where(eq(authCredentials.verificationToken, token)).limit(1);
      if (creds.length === 0) {
        res.status(400).json({ error: "Invalid verification token" });
        return;
      }

      await db2.update(authCredentials).set({
        emailVerified: true,
        verificationToken: null,
      }).where(eq(authCredentials.id, creds[0].id));

      // Redirect to app with success message
      res.redirect("/?verified=true");
    } catch (error) {
      console.error("[Auth] Email verification failed:", error);
      res.status(500).json({ error: "Verification failed" });
    }
  });

  // ---- ADMIN: GENERATE INVITE CODE ----
  app.post("/api/auth/invite-codes", async (req: Request, res: Response) => {
    try {
      // Verify admin
      const user = await authenticateFromCookie(req);
      if (!user || user.role !== "admin") {
        res.status(403).json({ error: "Admin access required" });
        return;
      }

      const { maxUses = 1, role = "user", expiresInDays } = req.body;
      const db2 = await getDatabase();
      if (!db2) {
        res.status(500).json({ error: "Database unavailable" });
        return;
      }

      const code = generateInviteCode();
      const expiresAt = expiresInDays ? new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000) : null;

      await db2.insert(inviteCodes).values({
        code,
        createdBy: user.id,
        maxUses,
        role: role as "user" | "admin",
        expiresAt,
      });

      res.json({ success: true, code, maxUses, role, expiresAt });
    } catch (error) {
      console.error("[Auth] Generate invite code failed:", error);
      res.status(500).json({ error: "Failed to generate invite code" });
    }
  });

  // ---- ADMIN: LIST INVITE CODES ----
  app.get("/api/auth/invite-codes", async (req: Request, res: Response) => {
    try {
      const user = await authenticateFromCookie(req);
      if (!user || user.role !== "admin") {
        res.status(403).json({ error: "Admin access required" });
        return;
      }

      const db2 = await getDatabase();
      if (!db2) {
        res.status(500).json({ error: "Database unavailable" });
        return;
      }

      const codes = await db2.select().from(inviteCodes);
      res.json({ codes });
    } catch (error) {
      console.error("[Auth] List invite codes failed:", error);
      res.status(500).json({ error: "Failed to list invite codes" });
    }
  });

  // ---- ADMIN: LIST ALL USERS ----
  app.get("/api/auth/admin/users", async (req: Request, res: Response) => {
    try {
      const user = await authenticateFromCookie(req);
      if (!user || user.role !== "admin") {
        res.status(403).json({ error: "Admin access required" });
        return;
      }

      const allUsers = await db.getAllUsers();
      res.json({ users: allUsers });
    } catch (error) {
      console.error("[Auth] List users failed:", error);
      res.status(500).json({ error: "Failed to list users" });
    }
  });

  // ---- ADMIN: UPDATE USER ROLE ----
  app.patch("/api/auth/admin/users/:userId/role", async (req: Request, res: Response) => {
    try {
      const user = await authenticateFromCookie(req);
      if (!user || user.role !== "admin") {
        res.status(403).json({ error: "Admin access required" });
        return;
      }

      const { role } = req.body;
      const userId = parseInt(req.params.userId);
      if (!role || !["user", "admin"].includes(role)) {
        res.status(400).json({ error: "Valid role required (user or admin)" });
        return;
      }

      await db.updateUserRole(userId, role);
      res.json({ success: true });
    } catch (error) {
      console.error("[Auth] Update user role failed:", error);
      res.status(500).json({ error: "Failed to update role" });
    }
  });

  // ---- CHANGE PASSWORD (authenticated) ----
  app.post("/api/auth/change-password", async (req: Request, res: Response) => {
    try {
      const user = await authenticateFromCookie(req);
      if (!user) {
        res.status(401).json({ error: "Authentication required" });
        return;
      }

      const { currentPassword, newPassword } = req.body;
      if (!currentPassword || !newPassword) {
        res.status(400).json({ error: "Current and new password required" });
        return;
      }

      if (newPassword.length < 8) {
        res.status(400).json({ error: "New password must be at least 8 characters" });
        return;
      }

      const db2 = await getDatabase();
      if (!db2) {
        res.status(500).json({ error: "Database unavailable" });
        return;
      }

      const creds = await db2.select().from(authCredentials).where(eq(authCredentials.userId, user.id)).limit(1);
      if (creds.length === 0) {
        res.status(400).json({ error: "No credentials found" });
        return;
      }

      const valid = await bcrypt.compare(currentPassword, creds[0].passwordHash);
      if (!valid) {
        res.status(401).json({ error: "Current password is incorrect" });
        return;
      }

      const passwordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
      await db2.update(authCredentials).set({ passwordHash }).where(eq(authCredentials.id, creds[0].id));

      res.json({ success: true, message: "Password changed successfully" });
    } catch (error) {
      console.error("[Auth] Change password failed:", error);
      res.status(500).json({ error: "Failed to change password" });
    }
  });
}

// ==================== HELPER: Authenticate from cookie ====================

export async function authenticateFromCookie(req: Request) {
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return null;

  const { parse } = await import("cookie");
  const cookies = parse(cookieHeader);
  const sessionCookie = cookies[COOKIE_NAME];
  if (!sessionCookie) return null;

  try {
    const secret = getJwtSecret();
    const { payload } = await jwtVerify(sessionCookie, secret, { algorithms: ["HS256"] });
    const { openId, userId } = payload as any;

    if (userId) {
      return await db.getUserById(userId as number);
    }
    if (openId) {
      return await db.getUserByOpenId(openId as string);
    }
    return null;
  } catch {
    return null;
  }
}

// ==================== EMAIL HELPERS ====================

async function sendVerificationEmail(email: string, token: string, name: string) {
  try {
    const { sendEmail } = await import("./emailService");
    const baseUrl = process.env.APP_URL || "https://ibewtrampguide.com";
    const verifyUrl = `${baseUrl}/api/auth/verify-email?token=${token}`;

    await sendEmail({
      to: email,
      subject: "Verify your email — IBEW Tramp Guide",
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
          <h2 style="color: #1a1a2e;">Welcome to IBEW Tramp Guide, ${name}!</h2>
          <p>Please verify your email address by clicking the link below:</p>
          <a href="${verifyUrl}" style="display: inline-block; background: #d4a017; color: #1a1a2e; padding: 12px 24px; border-radius: 6px; text-decoration: none; font-weight: bold; margin: 16px 0;">Verify Email</a>
          <p style="color: #666; font-size: 14px;">If you didn't create an account, you can safely ignore this email.</p>
          <hr style="border: none; border-top: 1px solid #eee; margin: 24px 0;">
          <p style="color: #999; font-size: 12px;">IBEW Tramp Guide — Your digital companion on the road.</p>
        </div>
      `,
    });
    console.log(`[Auth] Verification email sent to ${email}`);
  } catch (error) {
    console.error("[Auth] Failed to send verification email:", error);
  }
}

async function sendPasswordResetEmail(email: string, token: string) {
  try {
    const { sendEmail } = await import("./emailService");
    const baseUrl = process.env.APP_URL || "https://ibewtrampguide.com";
    const resetUrl = `${baseUrl}/reset-password?token=${token}`;

    await sendEmail({
      to: email,
      subject: "Reset your password — IBEW Tramp Guide",
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
          <h2 style="color: #1a1a2e;">Password Reset Request</h2>
          <p>We received a request to reset your password. Click the link below to set a new one:</p>
          <a href="${resetUrl}" style="display: inline-block; background: #d4a017; color: #1a1a2e; padding: 12px 24px; border-radius: 6px; text-decoration: none; font-weight: bold; margin: 16px 0;">Reset Password</a>
          <p style="color: #666; font-size: 14px;">This link expires in 1 hour. If you didn't request this, you can safely ignore this email.</p>
          <hr style="border: none; border-top: 1px solid #eee; margin: 24px 0;">
          <p style="color: #999; font-size: 12px;">IBEW Tramp Guide — Your digital companion on the road.</p>
        </div>
      `,
    });
    console.log(`[Auth] Password reset email sent to ${email}`);
  } catch (error) {
    console.error("[Auth] Failed to send reset email:", error);
  }
}
