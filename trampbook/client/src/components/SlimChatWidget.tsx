/**
 * SLlM Bubble — Floating button that navigates to the AI page with voice mode active.
 * Workflow: Tap → AI page → mic auto-starts → speech-to-text → auto-send → SLlM responds → tap again to repeat.
 */
import { useLocation } from "wouter";
import { Zap } from "lucide-react";

export default function SlimChatWidget() {
  const [location, navigate] = useLocation();

  // Don't show the bubble if we're already on the AI page
  if (location === "/ai-assistant") return null;

  return (
    <button
      onClick={() => navigate("/ai-assistant?voice=1")}
      className="fixed bottom-20 right-4 z-50 w-14 h-14 rounded-full bg-gradient-to-br from-amber-500 to-amber-600 shadow-lg shadow-amber-500/30 flex items-center justify-center text-black hover:scale-110 active:scale-95 transition-transform duration-150"
      aria-label="Talk to SLlM"
      title="Tap to speak with SLlM"
    >
      <Zap className="w-6 h-6" fill="currentColor" />
    </button>
  );
}
