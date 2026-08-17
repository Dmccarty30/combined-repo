import { useState, useEffect, useCallback } from "react";
import { trpc } from "@/lib/trpc";

type PushPermissionState = "default" | "granted" | "denied" | "unsupported";

export function usePushNotifications() {
  const [permission, setPermission] = useState<PushPermissionState>("default");
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [isSupported, setIsSupported] = useState(false);

  const subscribeMutation = trpc.push.subscribe.useMutation();
  const unsubscribeMutation = trpc.push.unsubscribe.useMutation();
  const testPushMutation = trpc.push.testPush.useMutation();
  const vapidQuery = trpc.push.vapidKey.useQuery(undefined, { enabled: true });

  useEffect(() => {
    const supported =
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window;
    setIsSupported(supported);
    if (!supported) {
      setPermission("unsupported");
      return;
    }
    setPermission(Notification.permission as PushPermissionState);
    checkSubscription();
  }, []);

  // Store VAPID key when it arrives from server
  useEffect(() => {
    if (vapidQuery.data?.key) {
      localStorage.setItem("vapid-public-key", vapidQuery.data.key);
    }
  }, [vapidQuery.data]);

  const checkSubscription = async () => {
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      setIsSubscribed(!!subscription);
    } catch {
      setIsSubscribed(false);
    }
  };

  const requestPermission = useCallback(async (): Promise<boolean> => {
    if (!isSupported) return false;
    try {
      const result = await Notification.requestPermission();
      setPermission(result as PushPermissionState);
      return result === "granted";
    } catch {
      return false;
    }
  }, [isSupported]);

  const subscribe = useCallback(async (): Promise<boolean> => {
    if (!isSupported) return false;
    try {
      const granted = await requestPermission();
      if (!granted) return false;

      const registration = await navigator.serviceWorker.ready;
      const vapidKey =
        vapidQuery.data?.key || localStorage.getItem("vapid-public-key") || "";

      if (!vapidKey) {
        console.error("[Push] No VAPID key available");
        return false;
      }

      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidKey) as BufferSource,
      });

      const json = subscription.toJSON();
      await subscribeMutation.mutateAsync({
        endpoint: json.endpoint!,
        p256dh: json.keys!.p256dh!,
        auth: json.keys!.auth!,
      });

      setIsSubscribed(true);
      localStorage.setItem("push-notifications-enabled", "true");
      return true;
    } catch (err) {
      console.error("[Push] Subscribe failed:", err);
      return false;
    }
  }, [isSupported, requestPermission, subscribeMutation, vapidQuery.data]);

  const unsubscribe = useCallback(async (): Promise<boolean> => {
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await subscription.unsubscribe();
        await unsubscribeMutation.mutateAsync({
          endpoint: subscription.endpoint,
        });
      }
      setIsSubscribed(false);
      localStorage.setItem("push-notifications-enabled", "false");
      return true;
    } catch (err) {
      console.error("[Push] Unsubscribe failed:", err);
      return false;
    }
  }, [unsubscribeMutation]);

  const sendTestPush = useCallback(async (): Promise<{
    success: boolean;
    message: string;
  }> => {
    try {
      const result = await testPushMutation.mutateAsync();
      return result;
    } catch (err: any) {
      return {
        success: false,
        message: err.message || "Failed to send test push",
      };
    }
  }, [testPushMutation]);

  const showLocalNotification = useCallback(
    async (title: string, options?: NotificationOptions) => {
      if (permission !== "granted") return;
      try {
        const registration = await navigator.serviceWorker.ready;
        await registration.showNotification(title, {
          icon: "/icons/icon-192x192.png",
          badge: "/icons/icon-72x72.png",
          ...options,
        });
      } catch (err) {
        console.warn("[Push] Local notification failed:", err);
      }
    },
    [permission]
  );

  return {
    permission,
    isSubscribed,
    isSupported,
    subscribe,
    unsubscribe,
    requestPermission,
    sendTestPush,
    showLocalNotification,
  };
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}
