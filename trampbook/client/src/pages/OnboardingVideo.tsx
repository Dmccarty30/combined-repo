/**
 * OnboardingVideo — "Coming Soon" placeholder page
 * Replaces the old 404 when users click "Onboard Video"
 */
import { Construction, ArrowLeft } from "lucide-react";
import { useLocation } from "wouter";

export default function OnboardingVideo() {
  const [, navigate] = useLocation();

  return (
    <div className="min-h-screen bg-black flex items-center justify-center p-4">
      {/* Background glow */}
      <div className="absolute inset-0 opacity-20"
        style={{
          background: "radial-gradient(ellipse at 50% 40%, rgba(245,158,11,0.4) 0%, transparent 60%)"
        }} />

      <div className="relative bg-neutral-900/95 border-2 border-amber-400/60 rounded-2xl p-8 max-w-md w-full text-center backdrop-blur-xl"
        style={{ boxShadow: "0 0 60px rgba(245, 158, 11, 0.2), 0 0 120px rgba(245, 158, 11, 0.08)" }}>
        
        {/* Icon */}
        <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-amber-400/10 border border-amber-400/30 mb-6">
          <Construction className="w-10 h-10 text-amber-400" />
        </div>

        {/* Heading */}
        <h1 className="text-2xl font-black text-amber-400 tracking-tight mb-3">
          Coming Soon
        </h1>

        {/* Message */}
        <p className="text-neutral-300 text-base leading-relaxed mb-2">
          We're still paving the way.
        </p>
        <p className="text-neutral-500 text-sm leading-relaxed mb-8">
          The onboarding walkthrough is being built to show you everything this app can do — job calls, storm rosters, SLIM AI, automation, and more. Check back soon.
        </p>

        {/* Animated progress bar */}
        <div className="w-full h-1.5 bg-neutral-800 rounded-full mb-8 overflow-hidden">
          <div className="h-full bg-gradient-to-r from-amber-400 to-amber-500 rounded-full animate-pulse" style={{ width: "65%" }} />
        </div>

        {/* Back button */}
        <button
          onClick={() => navigate("/")}
          className="w-full py-3 bg-neutral-800/80 hover:bg-neutral-700 border border-amber-400/40 text-amber-400 font-semibold rounded-xl text-sm transition-all duration-200 flex items-center justify-center gap-2 hover:border-amber-400/70"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Home
        </button>
      </div>
    </div>
  );
}
