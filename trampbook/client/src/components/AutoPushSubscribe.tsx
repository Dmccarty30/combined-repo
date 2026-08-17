/**
 * AutoPushSubscribe — Invisible component that auto-subscribes the user
 * to push notifications immediately upon authentication.
 *
 * DESIGN PRINCIPLE: Every feature is ON by default. The user does NOTHING.
 * They get notified. Period. If they want to turn it off, they can find
 * the setting in their dashboard. But by default, they are protected,
 * informed, and served.
 */
import { useEffect, useRef } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { usePushNotifications } from "@/hooks/usePushNotifications";

export default function AutoPushSubscribe() {
  const { isAuthenticated } = useAuth();
  const { isSupported, isSubscribed, subscribe, permission } =
    usePushNotifications();
  const attemptedRef = useRef(false);

  useEffect(() => {
    // Only run once per session, only when authenticated
    if (!isAuthenticated) return;
    if (!isSupported) return;
    if (isSubscribed) return;
    if (attemptedRef.current) return;
    if (permission === "denied") return; // User explicitly blocked — respect that

    attemptedRef.current = true;

    // Auto-subscribe immediately — no prompt, no modal, no question
    // The browser will show its native permission dialog if needed
    // On Android PWA, this is usually auto-granted
    const autoSubscribe = async () => {
      try {
        await subscribe();
        console.log("[AutoPush] Successfully subscribed to push notifications");
      } catch (err) {
        console.warn(
          "[AutoPush] Auto-subscribe failed (user may have dismissed):",
          err
        );
      }
    };

    // Small delay to let the app settle after login
    const timer = setTimeout(autoSubscribe, 1500);
    return () => clearTimeout(timer);
  }, [isAuthenticated, isSupported, isSubscribed, subscribe, permission]);

  // This component renders nothing — it's purely behavioral
  return null;
}
