/**
 * Preferences Page — ALL features listed with simple ON/OFF toggles.
 * 
 * DESIGN PRINCIPLE: Every feature is ON by default. The user sees what's active.
 * They can turn things OFF here if they want. But everything starts enabled.
 * No hunting. No discovery. It's all here, all on, all working.
 */
import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { usePushNotifications } from "@/hooks/usePushNotifications";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import {
  Bell, Mail, MessageSquare, Zap, CloudLightning, Briefcase,
  Download, PlayCircle, Settings, Smartphone, Shield, LogIn,
} from "lucide-react";

// ==================== TOGGLE COMPONENT ====================
function ToggleSwitch({ enabled, onToggle, loading }: { enabled: boolean; onToggle: () => void; loading?: boolean }) {
  return (
    <button
      onClick={onToggle}
      disabled={loading}
      className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-amber-400/50 ${
        enabled ? "bg-amber-400" : "bg-neutral-700"
      } ${loading ? "opacity-50 cursor-wait" : "cursor-pointer"}`}
    >
      <span
        className={`inline-block h-5 w-5 transform rounded-full bg-black transition-transform duration-200 ${
          enabled ? "translate-x-6" : "translate-x-1"
        }`}
      />
    </button>
  );
}

// ==================== ACTION BUTTON ====================
function ActionButton({ label, icon: Icon, onClick, loading }: { label: string; icon: any; onClick: () => void; loading?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={loading}
      className="flex items-center gap-2 px-4 py-2 bg-amber-400/10 hover:bg-amber-400/20 border border-amber-400/30 rounded text-amber-400 text-sm font-medium transition-colors disabled:opacity-50"
    >
      <Icon className="w-4 h-4" />
      {loading ? "..." : label}
    </button>
  );
}

// ==================== PREFERENCE ROW ====================
function PrefRow({ icon: Icon, title, description, children }: { icon: any; title: string; description: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between py-4 border-b border-neutral-800 last:border-b-0">
      <div className="flex items-center gap-3 flex-1 min-w-0">
        <div className="flex-shrink-0 w-9 h-9 rounded-lg bg-amber-400/10 flex items-center justify-center">
          <Icon className="w-5 h-5 text-amber-400" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-medium text-neutral-100 truncate">{title}</p>
          <p className="text-xs text-neutral-500 truncate">{description}</p>
        </div>
      </div>
      <div className="flex-shrink-0 ml-3">
        {children}
      </div>
    </div>
  );
}

// ==================== MAIN PREFERENCES PAGE ====================
export default function Preferences() {
  const { user, isAuthenticated } = useAuth();
  const { isSubscribed, subscribe, unsubscribe, isSupported, permission, sendTestPush } = usePushNotifications();

  // Local state for preferences (synced to server + localStorage fallback)
  const [prefs, setPrefs] = useState({
    pushNotifications: true,
    jobCallAlerts: true,
    stormAlerts: true,
    autoApply: true,
    emailNotifications: true,
    smsNotifications: true,
  });
  const [loading, setLoading] = useState<string | null>(null);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [serverSynced, setServerSynced] = useState(false);

  // Load preferences from server first, fallback to localStorage
  useEffect(() => {
    async function loadPrefs() {
      try {
        const res = await fetch('/api/preferences', { credentials: 'include' });
        if (res.ok) {
          const data = await res.json();
          setPrefs(prev => ({ ...prev, ...data }));
          localStorage.setItem("user-preferences", JSON.stringify(data));
          setServerSynced(true);
          return;
        }
      } catch {}
      // Fallback to localStorage
      const saved = localStorage.getItem("user-preferences");
      if (saved) {
        try { setPrefs(prev => ({ ...prev, ...JSON.parse(saved) })); } catch {}
      }
    }
    if (isAuthenticated) loadPrefs();
  }, [isAuthenticated]);

  // Save preferences to server + localStorage whenever they change
  useEffect(() => {
    localStorage.setItem("user-preferences", JSON.stringify(prefs));
    // Sync to server (debounced by React's batching)
    if (isAuthenticated && serverSynced) {
      fetch('/api/preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(prefs),
      }).catch(() => {}); // Silent fail — localStorage is the fallback
    }
  }, [prefs, isAuthenticated, serverSynced]);

  // Listen for PWA install prompt
  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  // Sync push notification state
  useEffect(() => {
    setPrefs(prev => ({ ...prev, pushNotifications: isSubscribed }));
  }, [isSubscribed]);

  const togglePref = useCallback(async (key: string) => {
    if (key === "pushNotifications") {
      setLoading("pushNotifications");
      try {
        if (isSubscribed) {
          await unsubscribe();
          toast.success("Push notifications disabled");
        } else {
          const success = await subscribe();
          if (success) {
            toast.success("Push notifications enabled!");
          } else {
            toast.error("Could not enable push notifications. Check browser permissions.");
          }
        }
      } catch {
        toast.error("Failed to update push notifications");
      }
      setLoading(null);
      return;
    }

    setPrefs(prev => {
      const newPrefs = { ...prev, [key]: !prev[key as keyof typeof prev] };
      // Show feedback
      const label = key.replace(/([A-Z])/g, " $1").toLowerCase();
      toast.success(`${label} ${newPrefs[key as keyof typeof newPrefs] ? "enabled" : "disabled"}`);
      return newPrefs;
    });
  }, [isSubscribed, subscribe, unsubscribe]);

  const handleInstallApp = useCallback(async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === "accepted") {
        toast.success("App installed!");
      }
      setDeferredPrompt(null);
    } else {
      // Already installed or not available
      toast.info("App is already installed, or use your browser's 'Add to Home Screen' option");
    }
  }, [deferredPrompt]);

  const handleWatchOnboarding = useCallback(() => {
    window.location.href = "/onboarding-video";
  }, []);

  const handleTestPush = useCallback(async () => {
    setLoading("testPush");
    const result = await sendTestPush();
    if (result.success) {
      toast.success("Test notification sent! Check your device.");
    } else {
      toast.error(result.message);
    }
    setLoading(null);
  }, [sendTestPush]);

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center p-4">
        <div className="text-center">
          <LogIn className="w-12 h-12 text-amber-400 mx-auto mb-4" />
          <p className="text-neutral-400 text-sm">Log in to manage your preferences</p>
          <a href="/login" className="mt-3 inline-block px-4 py-2 bg-amber-400 text-black font-bold rounded text-sm">
            Log In
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-black text-neutral-100 p-4 pb-24">
      <div className="max-w-lg mx-auto">
        {/* Header */}
        <div className="flex items-center gap-3 mb-6 pt-4">
          <div className="w-10 h-10 rounded-lg bg-amber-400/10 flex items-center justify-center">
            <Settings className="w-6 h-6 text-amber-400" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-amber-400 uppercase tracking-wider" style={{ fontFamily: "var(--font-mono)" }}>
              Preferences
            </h1>
            <p className="text-xs text-neutral-500">All features are ON by default. Disable what you don't want.</p>
          </div>
        </div>

        {/* Notifications Section */}
        <div className="bg-neutral-900/50 border border-neutral-800 rounded-lg p-4 mb-4">
          <h2 className="text-xs font-bold text-amber-400/70 uppercase tracking-widest mb-3">Notifications</h2>
          
          <PrefRow icon={Bell} title="Push Notifications" description={permission === "denied" ? "Blocked by browser — check site settings" : "Real-time alerts on your device"}>
            <ToggleSwitch 
              enabled={prefs.pushNotifications} 
              onToggle={() => togglePref("pushNotifications")} 
              loading={loading === "pushNotifications"}
            />
          </PrefRow>

          <PrefRow icon={Mail} title="Email Notifications" description="Job calls and storm alerts via email">
            <ToggleSwitch enabled={prefs.emailNotifications} onToggle={() => togglePref("emailNotifications")} />
          </PrefRow>

          <PrefRow icon={MessageSquare} title="SMS Notifications" description="Text messages for urgent alerts">
            <ToggleSwitch enabled={prefs.smsNotifications} onToggle={() => togglePref("smsNotifications")} />
          </PrefRow>

          {isSubscribed && (
            <div className="mt-3 pt-3 border-t border-neutral-800">
              <ActionButton label="Send Test Notification" icon={Bell} onClick={handleTestPush} loading={loading === "testPush"} />
            </div>
          )}
        </div>

        {/* Alerts & Automation Section */}
        <div className="bg-neutral-900/50 border border-neutral-800 rounded-lg p-4 mb-4">
          <h2 className="text-xs font-bold text-amber-400/70 uppercase tracking-widest mb-3">Alerts & Automation</h2>
          
          <PrefRow icon={Briefcase} title="Job Call Alerts" description="Notified when new calls are posted across 141 locals">
            <ToggleSwitch enabled={prefs.jobCallAlerts} onToggle={() => togglePref("jobCallAlerts")} />
          </PrefRow>

          <PrefRow icon={CloudLightning} title="Storm Alerts" description="Notified when storm rosters change">
            <ToggleSwitch enabled={prefs.stormAlerts} onToggle={() => togglePref("stormAlerts")} />
          </PrefRow>

          <PrefRow icon={Zap} title="Auto-Apply for Jobs" description="Automatically apply when jobs match your criteria">
            <ToggleSwitch enabled={prefs.autoApply} onToggle={() => togglePref("autoApply")} />
          </PrefRow>
        </div>

        {/* App & Account Section */}
        <div className="bg-neutral-900/50 border border-neutral-800 rounded-lg p-4 mb-4">
          <h2 className="text-xs font-bold text-amber-400/70 uppercase tracking-widest mb-3">App & Account</h2>
          
          <PrefRow icon={Download} title="Install App" description="Add to your home screen for quick access">
            <ActionButton label="Install" icon={Smartphone} onClick={handleInstallApp} />
          </PrefRow>

          <PrefRow icon={PlayCircle} title="Watch Onboarding" description="Replay the getting-started video">
            <ActionButton label="Watch" icon={PlayCircle} onClick={handleWatchOnboarding} />
          </PrefRow>
        </div>

        {/* Status Footer */}
        <div className="text-center text-xs text-neutral-600 mt-6">
          <p>Push: {isSupported ? (isSubscribed ? "Active" : permission === "denied" ? "Blocked" : "Inactive") : "Not supported"}</p>
          <p className="mt-1">Logged in as {user?.email}</p>
        </div>
      </div>
    </div>
  );
}
