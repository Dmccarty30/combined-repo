import { useState, useEffect } from "react";
import AutoPushSubscribe from "./components/AutoPushSubscribe";
import PushNotificationPopup from "@/components/PushNotificationPopup";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import NavBar from "./components/NavBar";
import MobileBottomNav from "./components/MobileBottomNav";
import PWAInstallPrompt from "./components/PWAInstallPrompt";
import SlimChatWidget from "./components/SlimChatWidget";
import Home from "./pages/Home";
import StormRoster from "./pages/StormRoster";
import Dashboard from "./pages/Dashboard";
import RoadMap from "./pages/RoadMap";
import PayScales from "./pages/PayScales";
import JobsAvailable from "./pages/JobsAvailable";
import ScraperStatus from "./pages/ScraperStatus";
import AIAssistant from "./pages/AIAssistant";
import Login from "./pages/Login";
import Register from "./pages/Register";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import AdminDocuments from "./pages/AdminDocuments";
import Onboarding from "./pages/Onboarding";
import Automation from "./pages/Automation";
import Preferences from "@/pages/Preferences";
import OnboardingVideo from "@/pages/OnboardingVideo";
import LocalDetail from "@/pages/LocalDetail";
import { X } from "lucide-react";

// ==================== ONBOARDING MODAL (GLOBAL - ALL VISITORS) ====================
// This modal is NON-NEGOTIABLE. It shows IMMEDIATELY for any visitor who hasn't seen it.
// No browser dependency, no PWA timing, no login requirement. Pure localStorage check.
function OnboardingModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  if (!isOpen) return null;
  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black p-4"
      style={{ zIndex: 9999 }}
    >
      <div className="relative w-full max-w-2xl max-h-[95vh] bg-black border-2 border-amber-400 shadow-2xl shadow-amber-400/20 flex flex-col overflow-hidden rounded-lg">
        {/* Header */}
        <div className="p-4 bg-black border-b border-amber-400 flex items-center justify-between">
          <h2
            className="text-amber-400 text-sm uppercase tracking-widest font-bold"
            style={{ fontFamily: "var(--font-mono)" }}
          >
            ⚡ Welcome to IBEW Tramp Guide
          </h2>
          <button
            onClick={onClose}
            className="p-2 bg-amber-400/10 hover:bg-amber-400/20 text-amber-400 rounded-full transition-colors border border-amber-400/30"
            title="Skip video"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        {/* Video */}
        <div className="flex-1 flex flex-col items-center justify-center relative bg-black min-h-0 p-2">
          <video
            src="/videos/onboarding.mp4"
            controls
            autoPlay
            playsInline
            muted={false}
            className="w-full h-full object-contain max-h-[55vh] rounded"
          />
        </div>
        {/* Footer */}
        <div className="p-4 bg-black border-t border-amber-400 shrink-0">
          <p
            className="text-amber-400/70 text-[11px] mb-3 text-center"
            style={{ fontFamily: "var(--font-mono)" }}
          >
            So you wanna be a lineman? Sit down, shut up, and pay attention.
          </p>
          <button
            onClick={onClose}
            className="w-full py-3 bg-amber-400 text-black text-xs uppercase tracking-widest font-bold hover:bg-amber-300 transition-colors rounded"
          >
            GOT IT — LET ME IN
          </button>
        </div>
      </div>
    </div>
  );
}

function Router() {
  return (
    <Switch>
      {/* Auth routes — rendered without NavBar/BottomNav */}
      <Route path={"/login"} component={Login} />
      <Route path={"/register"} component={Register} />
      <Route path={"/forgot-password"} component={ForgotPassword} />
      <Route path={"/reset-password"} component={ResetPassword} />
      {/* App routes */}
      <Route path={"/"} component={Home} />
      <Route path={"/road-map"} component={RoadMap} />
      <Route path={"/storm-roster"} component={StormRoster} />
      <Route path={"/pay-scales"} component={PayScales} />
      <Route path={"/jobs-available"} component={JobsAvailable} />
      <Route path={"/job-calls"} component={JobsAvailable} />
      <Route path={"/scraper-status"} component={ScraperStatus} />
      <Route path={"/ai-assistant"} component={AIAssistant} />
      <Route path={"/onboarding"} component={Onboarding} />
      <Route path={"/automation"} component={Automation} />
      <Route path={"/preferences"} component={Preferences} />
      <Route path={"/onboarding-video"} component={OnboardingVideo} />
      <Route path={"/local/:number"} component={LocalDetail} />
      <Route path={"/dashboard"} component={Dashboard} />
      <Route path={"/admin/documents"} component={AdminDocuments} />
      {/* Legacy redirect */}
      <Route path={"/my-info"} component={Dashboard} />
      <Route path={"/404"} component={NotFound} />
      <Route component={NotFound} />
    </Switch>
  );
}

function AppLayout({ children }: { children: React.ReactNode }) {
  const path = window.location.pathname;
  const isAuthPage = [
    "/login",
    "/register",
    "/forgot-password",
    "/reset-password",
  ].includes(path);

  // Onboarding state — triggers IMMEDIATELY for ALL visitors on ANY browser.
  // Uses sessionStorage: shows ONCE PER SESSION (new tab/window = shows again).
  // No PWA dependency. No login dependency. No timing tricks.
  const [showOnboarding, setShowOnboarding] = useState(() => {
    // DISABLED: Onboarding popup turned off — video still accessible via nav link
    return false;
    if (typeof window === "undefined") return false;
    // Don't show on auth pages
    const path = window.location.pathname;
    if (
      ["/login", "/register", "/forgot-password", "/reset-password"].includes(
        path
      )
    )
      return false;
    // Check sessionStorage — resets every time user opens a new tab/window
    const hasSeen = sessionStorage.getItem("hasSeenOnboarding_session");
    return !hasSeen;
  });

  const closeOnboarding = () => {
    setShowOnboarding(false);
    sessionStorage.setItem("hasSeenOnboarding_session", "true");
  };

  if (isAuthPage) {
    return <>{children}</>;
  }

  return (
    <>
      {/* Onboarding blocks access until dismissed */}
      <OnboardingModal isOpen={showOnboarding} onClose={closeOnboarding} />
      <NavBar />
      <div className="pb-16 md:pb-0">{children}</div>
      <MobileBottomNav />
      <PWAInstallPrompt />
      <AutoPushSubscribe />
      <PushNotificationPopup />
      <SlimChatWidget />
    </>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="dark">
        <TooltipProvider>
          <Toaster />
          <AppLayout>
            <Router />
          </AppLayout>
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
