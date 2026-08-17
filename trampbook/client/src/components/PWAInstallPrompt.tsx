/**
 * PWA Install Prompt - Shows a banner when the app can be installed
 * Handles both Android (beforeinstallprompt) and iOS (manual instructions)
 */

import { useState, useEffect } from "react";
import { Download, X, Smartphone } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export default function PWAInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [showBanner, setShowBanner] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);

  useEffect(() => {
    // Check if already installed as PWA
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as any).standalone === true;
    setIsStandalone(standalone);

    if (standalone) return; // Already installed, don't show prompt

    // Check if iOS
    const ios =
      /iPad|iPhone|iPod/.test(navigator.userAgent) && !(window as any).MSStream;
    setIsIOS(ios);

    // Check if user dismissed the banner before
    const dismissed = localStorage.getItem("pwa-install-dismissed");
    if (dismissed) {
      const dismissedAt = parseInt(dismissed);
      // Show again after 7 days
      if (Date.now() - dismissedAt < 7 * 24 * 60 * 60 * 1000) return;
    }

    // Listen for the beforeinstallprompt event (Android/Chrome)
    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      setShowBanner(true);
    };

    window.addEventListener("beforeinstallprompt", handler);

    // For iOS, show banner after a delay if not installed
    if (ios) {
      const timer = setTimeout(() => setShowBanner(true), 3000);
      return () => {
        clearTimeout(timer);
        window.removeEventListener("beforeinstallprompt", handler);
      };
    }

    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  const handleInstall = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === "accepted") {
        setShowBanner(false);
      }
      setDeferredPrompt(null);
    }
  };

  const handleDismiss = () => {
    setShowBanner(false);
    localStorage.setItem("pwa-install-dismissed", Date.now().toString());
  };

  if (!showBanner || isStandalone) return null;

  return (
    <div className="fixed bottom-0 left-0 right-0 z-[100] p-3 safe-area-bottom">
      <div className="bg-neutral-900 border border-amber-400/30 shadow-2xl shadow-amber-400/10 mx-auto max-w-md">
        <div className="flex items-start gap-3 p-4">
          <div className="shrink-0 w-10 h-10 bg-amber-400/20 border border-amber-400/40 flex items-center justify-center">
            <Smartphone className="w-5 h-5 text-amber-400" />
          </div>

          <div className="flex-1 min-w-0">
            <h3
              className="text-sm font-bold text-white mb-1"
              style={{ fontFamily: "var(--font-display)" }}
            >
              Install Tramp Guide
            </h3>

            {isIOS ? (
              <p
                className="text-xs text-amber-400/70"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                Tap <span className="text-amber-400">Share</span> →{" "}
                <span className="text-amber-400">Add to Home Screen</span> for
                the full app experience with offline access.
              </p>
            ) : (
              <p
                className="text-xs text-amber-400/70"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                Install for offline access, push notifications, and a native app
                experience.
              </p>
            )}

            {!isIOS && deferredPrompt && (
              <button
                onClick={handleInstall}
                className="mt-2 flex items-center gap-1.5 px-3 py-1.5 bg-amber-400 text-black text-xs uppercase tracking-wider font-bold hover:bg-amber-300 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Install App
              </button>
            )}
          </div>

          <button
            onClick={handleDismiss}
            className="shrink-0 p-1 text-amber-400/60 hover:text-amber-300 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
