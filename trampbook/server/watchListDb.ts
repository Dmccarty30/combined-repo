/**
 * Watch List Database Module
 * 
 * Manages user watch lists using Drizzle ORM with TiDB.
 * Migrated from Supabase REST API to direct TiDB/Drizzle queries.
 */
import { eq, and, desc } from "drizzle-orm";
import { getDb } from "./db";
import { userWatchList } from "../drizzle/schema";

export interface WatchListItem {
  id: number;
  userId: number;
  localNumber: number;
  notifyJobCalls: boolean;
  notifyResignDates: boolean;
  createdAt: string;
}

/**
 * Get all watched locals for a user
 */
export async function getUserWatchList(userId: number): Promise<WatchListItem[]> {
  const db = await getDb();
  if (!db) return [];

  const data = await db.select().from(userWatchList)
    .where(eq(userWatchList.userId, userId))
    .orderBy(desc(userWatchList.createdAt));

  return data.map(row => ({
    id: row.id,
    userId: row.userId,
    localNumber: row.localNumber,
    notifyJobCalls: row.notifyJobCalls,
    notifyResignDates: row.notifyResignDates,
    createdAt: row.createdAt.toISOString(),
  }));
}

/**
 * Check if a user is watching a specific local
 */
export async function isWatching(userId: number, localNumber: number): Promise<boolean> {
  const db = await getDb();
  if (!db) return false;

  const data = await db.select({ id: userWatchList.id }).from(userWatchList)
    .where(and(
      eq(userWatchList.userId, userId),
      eq(userWatchList.localNumber, localNumber)
    ))
    .limit(1);

  return data.length > 0;
}

/**
 * Add a local to a user's watch list
 */
export async function addToWatchList(
  userId: number,
  localNumber: number,
  notifyJobCalls = true,
  notifyResignDates = true
): Promise<WatchListItem> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db.insert(userWatchList).values({
    userId,
    localNumber,
    notifyJobCalls,
    notifyResignDates,
  });

  const data = await db.select().from(userWatchList)
    .where(and(
      eq(userWatchList.userId, userId),
      eq(userWatchList.localNumber, localNumber)
    ))
    .limit(1);

  return {
    id: data[0].id,
    userId: data[0].userId,
    localNumber: data[0].localNumber,
    notifyJobCalls: data[0].notifyJobCalls,
    notifyResignDates: data[0].notifyResignDates,
    createdAt: data[0].createdAt.toISOString(),
  };
}

/**
 * Remove a local from a user's watch list
 */
export async function removeFromWatchList(userId: number, localNumber: number): Promise<void> {
  const db = await getDb();
  if (!db) return;

  await db.delete(userWatchList)
    .where(and(
      eq(userWatchList.userId, userId),
      eq(userWatchList.localNumber, localNumber)
    ));
}

/**
 * Update notification preferences for a watched local
 */
export async function updateWatchPreferences(
  userId: number,
  localNumber: number,
  notifyJobCalls?: boolean,
  notifyResignDates?: boolean
): Promise<void> {
  const db = await getDb();
  if (!db) return;

  const updates: Record<string, boolean> = {};
  if (notifyJobCalls !== undefined) updates.notifyJobCalls = notifyJobCalls;
  if (notifyResignDates !== undefined) updates.notifyResignDates = notifyResignDates;

  if (Object.keys(updates).length === 0) return;

  await db.update(userWatchList)
    .set(updates)
    .where(and(
      eq(userWatchList.userId, userId),
      eq(userWatchList.localNumber, localNumber)
    ));
}

/**
 * Get all users watching a specific local who want job call notifications
 */
export async function getUsersWatchingLocal(localNumber: number): Promise<Array<{ userId: number }>> {
  const db = await getDb();
  if (!db) return [];

  return db.select({ userId: userWatchList.userId }).from(userWatchList)
    .where(and(
      eq(userWatchList.localNumber, localNumber),
      eq(userWatchList.notifyJobCalls, true)
    ));
}

/**
 * Get all users who have job call notifications enabled for any local
 */
export async function getAllJobCallWatchers(): Promise<Array<{ userId: number; localNumber: number }>> {
  const db = await getDb();
  if (!db) return [];

  return db.select({
    userId: userWatchList.userId,
    localNumber: userWatchList.localNumber,
  }).from(userWatchList)
    .where(eq(userWatchList.notifyJobCalls, true));
}

/**
 * Get watched local numbers for a user (simple list)
 */
export async function getWatchedLocalNumbers(userId: number): Promise<number[]> {
  const db = await getDb();
  if (!db) return [];

  const data = await db.select({ localNumber: userWatchList.localNumber }).from(userWatchList)
    .where(eq(userWatchList.userId, userId));

  return data.map(d => d.localNumber);
}

/**
 * Get all users and their watched local numbers (for resign reminders)
 */
export async function getWatchedLocalsForAllUsers(): Promise<Array<{ userId: number; localNumbers: number[] }>> {
  const db = await getDb();
  if (!db) return [];

  const data = await db.select({
    userId: userWatchList.userId,
    localNumber: userWatchList.localNumber,
  }).from(userWatchList);

  const userMap = new Map<number, number[]>();
  for (const row of data) {
    const existing = userMap.get(row.userId) || [];
    existing.push(row.localNumber);
    userMap.set(row.userId, existing);
  }

  return Array.from(userMap.entries()).map(([userId, localNumbers]) => ({ userId, localNumbers }));
}
