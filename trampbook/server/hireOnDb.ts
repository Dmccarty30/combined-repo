/**
 * Database helpers for Hire-On feature:
 * - LOI (Letter of Introduction) requests
 * - Sign Book submissions
 */
import { getDb } from "./db";
import { loiRequests, signBookSubmissions, type InsertLoiRequest, type InsertSignBookSubmission } from "../drizzle/schema";
import { eq, desc } from "drizzle-orm";

// ==================== LOI REQUESTS ====================

export async function createLoiRequest(data: Omit<InsertLoiRequest, "id" | "createdAt" | "updatedAt">) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const [result] = await db.insert(loiRequests).values(data).$returningId();
  return { id: result.id, ...data };
}

export async function getUserLoiRequests(userId: number) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(loiRequests)
    .where(eq(loiRequests.userId, userId))
    .orderBy(desc(loiRequests.createdAt));
}

export async function updateLoiRequestStatus(id: number, status: string) {
  const db = await getDb();
  if (!db) return;
  await db.update(loiRequests)
    .set({ status })
    .where(eq(loiRequests.id, id));
}

// ==================== SIGN BOOK SUBMISSIONS ====================

export async function createSignBookSubmission(data: Omit<InsertSignBookSubmission, "id" | "createdAt" | "updatedAt">) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const [result] = await db.insert(signBookSubmissions).values(data).$returningId();
  return { id: result.id, ...data };
}

export async function getUserSignBookSubmissions(userId: number) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(signBookSubmissions)
    .where(eq(signBookSubmissions.userId, userId))
    .orderBy(desc(signBookSubmissions.createdAt));
}
