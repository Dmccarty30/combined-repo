/**
 * Speech Input Component
 * Provides a microphone button that uses Web Speech API to transcribe
 * spoken words into text. Used in the AI Assistant for hands-free input.
 *
 * Exposes startRecording() via ref for programmatic auto-start (voice=1 flow).
 */
import {
  useState,
  useRef,
  useCallback,
  forwardRef,
  useImperativeHandle,
} from "react";
import { Mic } from "lucide-react";

export interface SpeechInputHandle {
  startRecording: () => void;
  stopRecording: () => void;
  isRecording: boolean;
}

interface SpeechInputProps {
  onTranscript: (text: string) => void;
  onInterimTranscript?: (text: string) => void;
  autoSend?: boolean;
  className?: string;
  disabled?: boolean;
}

const SpeechInput = forwardRef<SpeechInputHandle, SpeechInputProps>(
  (
    {
      onTranscript,
      onInterimTranscript,
      autoSend = false,
      className = "",
      disabled = false,
    },
    ref
  ) => {
    const [isRecording, setIsRecording] = useState(false);
    const [isSupported] = useState(() => {
      return !!(
        (window as any).SpeechRecognition ||
        (window as any).webkitSpeechRecognition
      );
    });
    const recognitionRef = useRef<any>(null);

    const startRecording = useCallback(() => {
      const SpeechRecognition =
        (window as any).SpeechRecognition ||
        (window as any).webkitSpeechRecognition;
      if (!SpeechRecognition) return;

      const recognition = new SpeechRecognition();
      recognition.continuous = false; // Single utterance mode
      recognition.interimResults = true;
      recognition.lang = "en-US";
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        setIsRecording(true);
      };

      recognition.onresult = (event: any) => {
        let interimTranscript = "";
        let finalTranscript = "";

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const transcript = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            finalTranscript += transcript;
          } else {
            interimTranscript += transcript;
          }
        }

        if (interimTranscript && onInterimTranscript) {
          onInterimTranscript(interimTranscript);
        }

        if (finalTranscript) {
          onTranscript(finalTranscript.trim());
        }
      };

      recognition.onerror = (event: any) => {
        console.warn("[SpeechInput] Error:", event.error);
        setIsRecording(false);
      };

      recognition.onend = () => {
        setIsRecording(false);
        recognitionRef.current = null;
      };

      recognition.start();
      recognitionRef.current = recognition;
    }, [onTranscript, onInterimTranscript]);

    const stopRecording = useCallback(() => {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
        recognitionRef.current = null;
      }
      setIsRecording(false);
    }, []);

    // Expose startRecording/stopRecording to parent via ref
    useImperativeHandle(
      ref,
      () => ({
        startRecording,
        stopRecording,
        isRecording,
      }),
      [startRecording, stopRecording, isRecording]
    );

    const toggleRecording = () => {
      if (isRecording) {
        stopRecording();
      } else {
        startRecording();
      }
    };

    if (!isSupported) return null;

    return (
      <button
        type="button"
        onClick={toggleRecording}
        disabled={disabled}
        className={`relative p-2 transition-all duration-200 ${
          isRecording
            ? "text-red-400 bg-red-400/10 border border-red-400/40"
            : "text-amber-400/70 hover:text-amber-400 hover:bg-amber-400/10 border border-amber-400/30"
        } ${disabled ? "opacity-50 cursor-not-allowed" : ""} ${className}`}
        title={isRecording ? "Stop recording" : "Speak your question"}
        aria-label={isRecording ? "Stop recording" : "Start voice input"}
      >
        {/* Recording pulse */}
        {isRecording && (
          <span className="absolute inset-0 border border-red-400/60 animate-ping" />
        )}
        {isRecording ? (
          <Mic className="w-4 h-4 relative z-10 animate-pulse" />
        ) : (
          <Mic className="w-4 h-4 relative z-10" />
        )}
      </button>
    );
  }
);

SpeechInput.displayName = "SpeechInput";
export default SpeechInput;
