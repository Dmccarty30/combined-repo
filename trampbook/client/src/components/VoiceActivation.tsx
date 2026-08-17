/**
 * Voice Activation Component - "Hey SLLM" wake word detection
 * Uses Web Speech API for continuous listening.
 * When the wake word is detected, navigates to AI Assistant.
 */

import { useState, useEffect, useRef, useCallback } from "react";
import { Mic, MicOff, Volume2 } from "lucide-react";
import { useLocation } from "wouter";
import { toast } from "sonner";

// Wake word variants to match
const WAKE_WORDS = [
  "hey slim",
  "hey sllm",
  "hey slm",
  "a slim",
  "hey slim",
  "hey slimm",
  "hey slim the lineman",
];

interface SpeechRecognitionEvent {
  results: SpeechRecognitionResultList;
  resultIndex: number;
}

interface SpeechRecognitionErrorEvent {
  error: string;
  message?: string;
}

export default function VoiceActivation() {
  const [isListening, setIsListening] = useState(false);
  const [isSupported, setIsSupported] = useState(false);
  const [permissionGranted, setPermissionGranted] = useState(false);
  const [showPulse, setShowPulse] = useState(false);
  const recognitionRef = useRef<any>(null);
  const restartTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const [, setLocation] = useLocation();

  // Check if Web Speech API is supported
  useEffect(() => {
    const SpeechRecognition =
      (window as any).SpeechRecognition ||
      (window as any).webkitSpeechRecognition;
    setIsSupported(!!SpeechRecognition);

    // Check saved preference
    const savedPref = localStorage.getItem("voice-activation-enabled");
    if (savedPref === "true" && SpeechRecognition) {
      startListening();
    }
  }, []);

  const startListening = useCallback(() => {
    const SpeechRecognition =
      (window as any).SpeechRecognition ||
      (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    try {
      const recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = "en-US";
      recognition.maxAlternatives = 3;

      recognition.onstart = () => {
        setIsListening(true);
        setPermissionGranted(true);
        localStorage.setItem("voice-activation-enabled", "true");
      };

      recognition.onresult = (event: SpeechRecognitionEvent) => {
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          for (let j = 0; j < result.length; j++) {
            const transcript = result[j].transcript.toLowerCase().trim();

            // Check if any wake word variant is detected
            const wakeWordDetected = WAKE_WORDS.some(word =>
              transcript.includes(word)
            );

            if (wakeWordDetected) {
              handleWakeWord();
              return;
            }
          }
        }
      };

      recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
        if (event.error === "not-allowed") {
          setPermissionGranted(false);
          setIsListening(false);
          localStorage.setItem("voice-activation-enabled", "false");
          toast.error(
            "Microphone permission denied. Enable it in your browser settings."
          );
          return;
        }

        if (event.error === "no-speech" || event.error === "aborted") {
          // These are normal — restart listening
          return;
        }

        console.warn("[Voice] Recognition error:", event.error);
      };

      recognition.onend = () => {
        // Auto-restart if still enabled
        const enabled = localStorage.getItem("voice-activation-enabled");
        if (enabled === "true") {
          restartTimeoutRef.current = setTimeout(() => {
            if (recognitionRef.current) {
              try {
                recognitionRef.current.start();
              } catch (e) {
                // Already started or other error
              }
            }
          }, 300);
        } else {
          setIsListening(false);
        }
      };

      recognition.start();
      recognitionRef.current = recognition;
    } catch (e) {
      console.error("[Voice] Failed to start recognition:", e);
      toast.error("Voice recognition failed to start.");
    }
  }, []);

  const stopListening = useCallback(() => {
    localStorage.setItem("voice-activation-enabled", "false");
    if (restartTimeoutRef.current) {
      clearTimeout(restartTimeoutRef.current);
    }
    if (recognitionRef.current) {
      recognitionRef.current.onend = null; // Prevent auto-restart
      recognitionRef.current.stop();
      recognitionRef.current = null;
    }
    setIsListening(false);
  }, []);

  const handleWakeWord = useCallback(() => {
    // Visual feedback
    setShowPulse(true);
    setTimeout(() => setShowPulse(false), 2000);

    // Vibrate if supported (mobile)
    if (navigator.vibrate) {
      navigator.vibrate([100, 50, 100]);
    }

    // Toast notification
    toast.success("Hey SLLM! Opening AI Assistant...", {
      duration: 2000,
      icon: "⚡",
    });

    // Navigate to AI Assistant
    setLocation("/ai-assistant");
  }, [setLocation]);

  const toggleListening = () => {
    if (isListening) {
      stopListening();
    } else {
      startListening();
    }
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (restartTimeoutRef.current) {
        clearTimeout(restartTimeoutRef.current);
      }
      if (recognitionRef.current) {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      }
    };
  }, []);

  if (!isSupported) return null;

  return (
    <button
      onClick={toggleListening}
      className={`relative p-1.5 transition-all duration-200 ${
        isListening
          ? "text-amber-400 hover:text-amber-300"
          : "text-amber-400/60 hover:text-amber-300"
      }`}
      title={
        isListening
          ? 'Voice active — say "Hey SLLM"'
          : "Enable voice activation"
      }
      aria-label={
        isListening ? "Disable voice activation" : "Enable voice activation"
      }
    >
      {/* Pulse animation when wake word detected */}
      {showPulse && (
        <span className="absolute inset-0 animate-ping bg-amber-400/30 rounded-full" />
      )}

      {/* Listening indicator ring */}
      {isListening && (
        <span className="absolute inset-0 border border-amber-400/40 rounded-full animate-pulse" />
      )}

      {isListening ? (
        <Mic className="w-4 h-4 relative z-10" />
      ) : (
        <MicOff className="w-4 h-4 relative z-10" />
      )}
    </button>
  );
}
