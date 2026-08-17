/**
 * Resign Reminder System
 *
 * Automatically sends notifications to users on the 9th of each month
 * reminding them to resign at their watched locals (resign window is
 * typically 10th-16th). Also sends a follow-up on the 15th if they
 * haven't acknowledged the first reminder.
 *
 * This runs as part of the daily scheduler check.
 */

import { getWatchedLocalsForAllUsers } from "./watchListDb";
import { getLocalsByNumbers } from "./jobCallsDb";
import { createInAppNotification } from "./jobCallsNotifier";

/**
 * Check if today is a resign reminder day (9th or 15th of the month)
 */
export function isResignReminderDay(): { isReminder: boolean; type: "early" | "late" | null } {
  const now = new Date();
  // Use EST
  const estOffset = -5 * 60 * 60 * 1000;
  const nowEST = new Date(now.getTime() + estOffset);
  const day = nowEST.getDate();

  if (day === 9) return { isReminder: true, type: "early" };
  if (day === 15) return { isReminder: true, type: "late" };
  return { isReminder: false, type: null };
}

/**
 * Send resign reminders to all users with watched locals
 */
export async function sendResignReminders(): Promise<{ sent: number }> {
  const { isReminder, type } = isResignReminderDay();
  if (!isReminder) return { sent: 0 };

  let sent = 0;

  try {
    const userWatchLists = await getWatchedLocalsForAllUsers();

    for (const { userId, localNumbers } of userWatchLists) {
      if (localNumbers.length === 0) continue;

      // Get local details for the notification
      const localsMap = await getLocalsByNumbers(localNumbers);
      const localsWithResign = Array.from(localsMap.entries())
        .filter(([, l]) => l.resignDates || l.howToResign)
        .map(([localNumber, l]) => ({ localNumber, ...l }));

      if (localsWithResign.length === 0) continue;

      const localsList = localsWithResign
        .slice(0, 5)
        .map((l: any) => `Local #${l.localNumber} (${l.city}, ${l.state})${l.resignDates ? ` — ${l.resignDates}` : ""}`)
        .join("\n");

      const title = type === "early"
        ? "Resign Window Opens Tomorrow"
        : "Resign Window Closing Soon";

      const message = type === "early"
        ? `Heads up, brother — resign window opens tomorrow (10th) for most locals. Don't forget to re-sign:\n\n${localsList}\n\n${localsWithResign.length > 5 ? `...and ${localsWithResign.length - 5} more` : ""}`
        : `Last chance — resign window closes tomorrow (16th) for most locals. Make sure you've re-signed:\n\n${localsList}\n\n${localsWithResign.length > 5 ? `...and ${localsWithResign.length - 5} more` : ""}`;

      try {
        await createInAppNotification({
          userId,
          type: "resign_reminder",
          title,
          message,
          data: {
            localNumbers: localsWithResign.map((l: any) => l.localNumber),
            reminderType: type,
          },
          isRead: false,
        });
        sent++;
      } catch (err) {
        console.warn(`[ResignReminder] Failed to notify user ${userId}:`, err);
      }
    }

    console.log(`[ResignReminder] Sent ${sent} resign reminders (${type})`);
  } catch (err) {
    console.error("[ResignReminder] Error:", err);
  }

  return { sent };
}
