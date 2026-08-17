/**
 * useTextToSpeech Hook
 * Provides text-to-speech functionality using the Web Speech Synthesis API.
 * Reads AI assistant responses aloud for hands-free use.
 */

import { useState, useCallback, useRef, useEffect } from "react";

interface TTSOptions {
  rate?: number; // 0.1 to 10, default 1
  pitch?: number; // 0 to 2, default 1
  volume?: number; // 0 to 1, default 1
  voice?: SpeechSynthesisVoice | null;
}

export function useTextToSpeech() {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isSupported, setIsSupported] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(() => {
    return localStorage.getItem("tts-enabled") === "true";
  });
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  useEffect(() => {
    const supported = "speechSynthesis" in window;
    setIsSupported(supported);

    if (supported) {
      // Load voices
      const loadVoices = () => {
        const availableVoices = window.speechSynthesis.getVoices();
        setVoices(availableVoices);
      };

      loadVoices();
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }

    return () => {
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const speak = useCallback(
    (text: string, options?: TTSOptions) => {
      if (!isSupported || !ttsEnabled) return;

      // Cancel any ongoing speech
      window.speechSynthesis.cancel();

      // Clean up markdown formatting for speech
      const cleanText = text
        .replace(/#{1,6}\s/g, "") // Remove headers
        .replace(/\*\*(.*?)\*\*/g, "$1") // Remove bold
        .replace(/\*(.*?)\*/g, "$1") // Remove italic
        .replace(/`(.*?)`/g, "$1") // Remove inline code
        .replace(/```[\s\S]*?```/g, "") // Remove code blocks
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1") // Links to text
        .replace(/[-*+]\s/g, "") // Remove list markers
        .replace(/\n{2,}/g, ". ") // Double newlines to pauses
        .replace(/\n/g, " ") // Single newlines to spaces
        .trim();

      if (!cleanText) return;

      const utterance = new SpeechSynthesisUtterance(cleanText);
      utterance.rate = options?.rate ?? 1.0;
      utterance.pitch = options?.pitch ?? 1.0;
      utterance.volume = options?.volume ?? 1.0;

      // Try to find a good English voice
      if (options?.voice) {
        utterance.voice = options.voice;
      } else {
        const englishVoices = voices.filter(
          v => v.lang.startsWith("en") && !v.name.includes("Google")
        );
        const preferred =
          englishVoices.find(v => v.name.includes("Samantha")) ||
          englishVoices.find(v => v.name.includes("Daniel")) ||
          englishVoices.find(v => v.default) ||
          englishVoices[0];
        if (preferred) {
          utterance.voice = preferred;
        }
      }

      utterance.onstart = () => setIsSpeaking(true);
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);

      utteranceRef.current = utterance;
      window.speechSynthesis.speak(utterance);
    },
    [isSupported, ttsEnabled, voices]
  );

  const stop = useCallback(() => {
    if (isSupported) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
    }
  }, [isSupported]);

  const toggleTTS = useCallback(() => {
    const newValue = !ttsEnabled;
    setTtsEnabled(newValue);
    localStorage.setItem("tts-enabled", newValue.toString());
    if (!newValue) {
      stop();
    }
  }, [ttsEnabled, stop]);

  return {
    speak,
    stop,
    isSpeaking,
    isSupported,
    ttsEnabled,
    toggleTTS,
    voices,
  };
}
