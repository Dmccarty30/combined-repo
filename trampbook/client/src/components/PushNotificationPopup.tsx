/**
 * SplashScreen (PushNotificationPopup) — Premium animated splash screen
 * that appears on EVERY page load until push notifications are enabled.
 *
 * This is the FIRST thing anyone sees. It needs to make people go "What is that?"
 *
 * Buttons:
 * 1. Enable Notifications (amber, primary action)
 * 2. Onboard Video (watch the walkthrough)
 * 3. Sign In (route to login)
 * 4. Install App (trigger PWA install prompt)
 * 5. Browse as Guest (dismiss, explore freely)
 */
import { useState, useCallback, useEffect, useRef } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { usePushNotifications } from "@/hooks/usePushNotifications";
import { Bell, PlayCircle, LogIn, Download, Eye, Zap } from "lucide-react";
import { useLocation } from "wouter";

export default function PushNotificationPopup() {
  const { isAuthenticated } = useAuth();
  const { isSupported, isSubscribed, subscribe, permission } =
    usePushNotifications();
  const [dismissed, setDismissed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [animateIn, setAnimateIn] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [, navigate] = useLocation();

  // Capture the PWA install prompt
  useEffect(() => {
    const handler = (e: any) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  // Animate in on mount
  useEffect(() => {
    const t = setTimeout(() => setAnimateIn(true), 100);
    return () => clearTimeout(t);
  }, []);

  const handleEnable = useCallback(async () => {
    setLoading(true);
    try {
      const success = await subscribe();
      if (success) setDismissed(true);
    } catch {}
    setLoading(false);
  }, [subscribe]);

  const handleOnboardVideo = useCallback(() => {
    setDismissed(true);
    navigate("/onboarding-video");
  }, [navigate]);

  const handleSignIn = useCallback(() => {
    setDismissed(true);
    navigate("/login");
  }, [navigate]);

  const handleInstallApp = useCallback(async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const result = await deferredPrompt.userChoice;
      if (result.outcome === "accepted") {
        setDeferredPrompt(null);
      }
    } else {
      // Fallback: show instructions
      alert(
        "To install: tap the browser menu (⋮) and select 'Add to Home Screen' or 'Install App'"
      );
    }
  }, [deferredPrompt]);

  const handleBrowseAsGuest = useCallback(() => {
    setDismissed(true);
  }, []);

  // Splash shows EVERY TIME for non-authenticated users
  // For authenticated users, only dismiss for this session after interaction
  // Only skip splash if user is authenticated AND dismissed this session
  if (isAuthenticated && dismissed) return null;
  // For non-authenticated users, only dismiss if they tapped Browse as Guest this session
  if (!isAuthenticated && dismissed) return null;

  // If permission denied (authenticated user blocked it)
  if (isAuthenticated && permission === "denied") {
    return (
      <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/95 p-4">
        <div
          className={`bg-neutral-900 border-2 border-amber-400 rounded-2xl p-6 max-w-sm w-full shadow-2xl transition-all duration-700 ${animateIn ? "opacity-100 scale-100" : "opacity-0 scale-90"}`}
          style={{
            boxShadow:
              "0 0 60px rgba(245, 158, 11, 0.3), 0 0 120px rgba(245, 158, 11, 0.1)",
          }}
        >
          <div className="text-center mb-5">
            <h1 className="text-2xl font-black text-amber-400 tracking-tight">
              IBEW Tramp Guide
            </h1>
            <p className="text-xs text-neutral-500 mt-1 font-medium tracking-widest uppercase">
              powered by SLIM AI
            </p>
          </div>
          <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4 mb-4">
            <h2 className="text-sm font-bold text-red-400 mb-2">
              Notifications Blocked
            </h2>
            <ol className="text-xs text-neutral-400 space-y-1 list-decimal list-inside">
              <li>Tap the lock icon in your address bar</li>
              <li>Find "Notifications" → change to "Allow"</li>
              <li>Reload the page</li>
            </ol>
          </div>
          <button
            onClick={() => setDismissed(true)}
            className="w-full py-3 bg-neutral-800 border border-neutral-700 rounded-lg text-neutral-300 text-sm font-medium"
          >
            Continue
          </button>
        </div>
      </div>
    );
  }

  // Main splash screen — make it POP
  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 overflow-hidden">
      {/* Animated background */}
      <div className="absolute inset-0 bg-black">
        <div
          className="absolute inset-0 opacity-30"
          style={{
            background:
              "radial-gradient(ellipse at 50% 0%, rgba(245,158,11,0.4) 0%, transparent 60%), radial-gradient(ellipse at 50% 100%, rgba(245,158,11,0.2) 0%, transparent 50%)",
          }}
        />
        {/* Animated glow pulse */}
        <div
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 rounded-full opacity-20 animate-ping"
          style={{
            background:
              "radial-gradient(circle, rgba(245,158,11,0.6) 0%, transparent 70%)",
            animationDuration: "3s",
          }}
        />
      </div>

      {/* Card */}
      <div
        className={`relative bg-neutral-900/95 border-2 border-amber-400 rounded-2xl p-7 max-w-sm w-full backdrop-blur-xl transition-all duration-700 ease-out ${animateIn ? "opacity-100 scale-100 translate-y-0" : "opacity-0 scale-75 translate-y-8"}`}
        style={{
          boxShadow:
            "0 0 80px rgba(245, 158, 11, 0.35), 0 0 160px rgba(245, 158, 11, 0.15), inset 0 1px 0 rgba(245, 158, 11, 0.2)",
        }}
      >
        {/* Glowing top accent line */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-3/4 h-0.5 bg-gradient-to-r from-transparent via-amber-400 to-transparent rounded-full" />

        {/* Header with icon */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-amber-400/10 border border-amber-400/30 mb-4 relative">
            <Zap className="w-8 h-8 text-amber-400" />
            <div
              className="absolute inset-0 rounded-full animate-ping opacity-20 bg-amber-400"
              style={{ animationDuration: "2s" }}
            />
          </div>
          <h1 className="text-2xl font-black text-amber-400 tracking-tight">
            IBEW Tramp Guide
          </h1>
          <p className="text-[11px] text-neutral-500 mt-1.5 font-semibold tracking-[0.2em] uppercase">
            powered by SLIM AI
          </p>
        </div>

        {/* Tagline */}
        <p className="text-sm text-neutral-300 mb-6 text-center leading-relaxed">
          Job calls. Storm rosters. Automation.
          <br />
          <span className="text-amber-400/80 font-medium">
            Built for traveling linemen.
          </span>
        </p>

        {/* Buttons */}
        <div className="space-y-3">
          {/* Enable Notifications — PRIMARY */}
          {isSupported && !isSubscribed && (
            <button
              onClick={handleEnable}
              disabled={loading}
              className="w-full py-3.5 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-black font-bold rounded-xl text-sm uppercase tracking-wider transition-all duration-200 disabled:opacity-50 flex items-center justify-center gap-2 shadow-lg shadow-amber-400/25"
            >
              <Bell className="w-4 h-4" />
              {loading ? "Enabling..." : "Enable Notifications"}
            </button>
          )}

          {/* Onboard Video */}
          <button
            onClick={handleOnboardVideo}
            className="w-full py-3 bg-neutral-800/80 hover:bg-neutral-700 border border-amber-400/40 text-amber-400 font-semibold rounded-xl text-sm transition-all duration-200 flex items-center justify-center gap-2 hover:border-amber-400/70 hover:shadow-md hover:shadow-amber-400/10"
          >
            <PlayCircle className="w-4 h-4" />
            Onboard Video
          </button>

          {/* Sign In (unauthenticated) / View Site (authenticated) */}
          {!isAuthenticated ? (
            <button
              onClick={handleSignIn}
              className="w-full py-3 bg-neutral-800/80 hover:bg-neutral-700 border border-neutral-600 text-white font-semibold rounded-xl text-sm transition-all duration-200 flex items-center justify-center gap-2 hover:border-neutral-500"
            >
              <LogIn className="w-4 h-4" />
              Sign In
            </button>
          ) : (
            <button
              onClick={() => {
                setDismissed(true);
                navigate("/");
              }}
              className="w-full py-3.5 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-black font-bold rounded-xl text-sm uppercase tracking-wider transition-all duration-200 flex items-center justify-center gap-2 shadow-lg shadow-amber-400/25"
            >
              <Eye className="w-4 h-4" />
              View Site
            </button>
          )}

          {/* Chat with SLIM AI */}
          <button
            onClick={() => {
              setDismissed(true);
              navigate("/ai-assistant");
            }}
            className="w-full py-3 bg-gradient-to-r from-neutral-800 to-neutral-900 hover:from-neutral-700 hover:to-neutral-800 border border-amber-400/30 text-amber-300 font-semibold rounded-xl text-sm transition-all duration-200 flex items-center justify-center gap-2 hover:border-amber-400/60 hover:shadow-md hover:shadow-amber-400/10"
          >
            <Zap className="w-4 h-4" />
            Chat with SLIM AI
          </button>
          {/* Install App */}
          <button
            onClick={handleInstallApp}
            className="w-full py-3 bg-neutral-800/80 hover:bg-neutral-700 border border-neutral-600 text-white font-semibold rounded-xl text-sm transition-all duration-200 flex items-center justify-center gap-2 hover:border-neutral-500"
          >
            <Download className="w-4 h-4" />
            Install App
          </button>

          {/* Browse as Guest */}
          <button
            onClick={handleBrowseAsGuest}
            className="w-full py-2.5 text-neutral-500 text-xs hover:text-neutral-300 transition-colors flex items-center justify-center gap-1.5 mt-1"
          >
            <Eye className="w-3.5 h-3.5" />
            Browse as Guest
          </button>
        </div>

        {/* Bottom accent */}
        <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-1/2 h-0.5 bg-gradient-to-r from-transparent via-amber-400/50 to-transparent rounded-full" />
      </div>
    </div>
  );
}
