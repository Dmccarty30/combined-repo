/**
 * AI Assistant Page — SLIM
 *
 * Dual-backend AI chat interface for IBEW journeyman linemen.
 * Uses SSE streaming for real-time token-by-token output.
 * Features: General chat, Job Call Analysis, Daily Briefing.
 * Voice: Speech-to-text input + Text-to-speech responses.
 */

import { useState, useMemo, useEffect, useRef, useCallback } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";

import { trpc } from "@/lib/trpc";
import { AIChatBox, type Message } from "@/components/AIChatBox";
import SpeechInput, { type SpeechInputHandle } from "@/components/SpeechInput";
import { useTextToSpeech } from "@/hooks/useTextToSpeech";
import { useStreamingChat } from "@/hooks/useStreamingChat";
import {
  Cpu,
  Cloud,
  Zap,
  Activity,
  Briefcase,
  Sun,
  LogIn,
  AlertCircle,
  CheckCircle2,
  XCircle,
  Volume2,
  VolumeX,
  Mic,
  StopCircle,
  Radio,
} from "lucide-react";

type TabMode = "chat" | "analyze" | "briefing";

export default function AIAssistant() {
  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const [activeTab, setActiveTab] = useState<TabMode>("chat");
  const [messages, setMessages] = useState<Message[]>([]);
  const [analysisResult, setAnalysisResult] = useState<string | null>(null);
  const [briefingResult, setBriefingResult] = useState<string | null>(null);
  const [voiceInputText, setVoiceInputText] = useState("");
  const lastMessageCountRef = useRef(messages.length);
  const speechInputRef = useRef<SpeechInputHandle>(null);
  const [autoVoiceTriggered, setAutoVoiceTriggered] = useState(false);

  // Text-to-Speech
  const {
    speak,
    stop,
    isSpeaking,
    isSupported: ttsSupported,
    ttsEnabled,
    toggleTTS,
  } = useTextToSpeech();

  // AI Status query
  const statusQuery = trpc.ai.status.useQuery(undefined, {
    refetchInterval: 60_000,
  });

  // Streaming chat hook
  const {
    sendMessage: streamSend,
    cancelStream,
    isStreaming,
    streamingContent,
    sources,
    backend: streamBackend,
    agentActions,
  } = useStreamingChat({
    onComplete: (fullContent, sources) => {
      // Strip tool_call code blocks from displayed content
      const cleanContent = fullContent
        .replace(/```tool_call[\s\S]*?```/g, "")
        .trim();
      setMessages(prev => [
        ...prev,
        { role: "assistant", content: cleanContent },
      ]);
      if (ttsEnabled && cleanContent) {
        speak(cleanContent);
      }
    },
    onError: error => {
      setMessages(prev => [
        ...prev,
        { role: "assistant", content: `Error: ${error}. Please try again.` },
      ]);
    },
  });

  // Analyze mutation
  const analyzeMutation = trpc.ai.analyzeJobCalls.useMutation({
    onSuccess: response => {
      setAnalysisResult(response.content);
      if (ttsEnabled) {
        speak(response.content);
      }
    },
    onError: error => {
      setAnalysisResult(`Error: ${error.message}`);
    },
  });

  // Briefing mutation
  const briefingMutation = trpc.ai.dailyBriefing.useMutation({
    onSuccess: response => {
      setBriefingResult(response.content);
      if (ttsEnabled) {
        speak(response.content);
      }
    },
    onError: error => {
      setBriefingResult(`Error: ${error.message}`);
    },
  });

  const handleSendMessage = useCallback(
    (content: string) => {
      setMessages(prev => [...prev, { role: "user", content }]);
      streamSend(content);
      setVoiceInputText("");
    },
    [streamSend]
  );

  // Handle voice transcript — auto-send when speech finishes
  const handleVoiceTranscript = useCallback(
    (text: string) => {
      setVoiceInputText(text);
      if (text.trim()) {
        handleSendMessage(text.trim());
      }
    },
    [handleSendMessage]
  );

  // Auto-start mic when navigated with ?voice=1 (from SLlM bubble tap)
  useEffect(() => {
    if (autoVoiceTriggered) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("voice") === "1" && isAuthenticated && !authLoading) {
      setAutoVoiceTriggered(true);
      // Small delay to let the page render, then auto-start mic
      const timer = setTimeout(() => {
        if (speechInputRef.current) {
          speechInputRef.current.startRecording();
        }
      }, 600);
      // Clean up the URL param without reload
      window.history.replaceState({}, "", "/ai-assistant");
      return () => clearTimeout(timer);
    }
  }, [isAuthenticated, authLoading, autoVoiceTriggered]);

  const suggestedPrompts = useMemo(
    () => [
      "What locals have the most job calls right now?",
      "Best strategy for Book 2 signing in the Southeast?",
      "Compare 5/10s vs 6/10s schedule for travel linemen",
      "What should I look for in a storm call?",
      "What's the per diem situation in the Northeast?",
      "Tell me about CDL requirements for lineman work",
    ],
    []
  );

  // Build display messages (includes streaming content as a live message)
  const displayMessages = useMemo(() => {
    if (isStreaming && streamingContent) {
      // Strip tool_call blocks from live streaming display
      const cleanStreaming = streamingContent
        .replace(/```tool_call[\s\S]*?```/g, "")
        .trim();
      return [
        ...messages,
        { role: "assistant" as const, content: cleanStreaming },
      ];
    }
    return messages;
  }, [messages, isStreaming, streamingContent]);

  // Not authenticated
  if (!authLoading && !isAuthenticated) {
    return (
      <div className="min-h-screen bg-neutral-950 flex items-center justify-center px-4">
        <div className="text-center max-w-md">
          <Zap className="w-12 h-12 text-amber-400 mx-auto mb-4" />
          <h1
            className="text-2xl text-white mb-2"
            style={{ fontFamily: "var(--font-display)" }}
          >
            SLlM AI Assistant
          </h1>
          <p
            className="text-amber-400/60 text-sm mb-6"
            style={{ fontFamily: "var(--font-mono)" }}
          >
            Sign in to access the AI-powered job call analysis and assistant.
          </p>
          <a
            href="/login"
            className="inline-flex items-center gap-2 px-6 py-3 bg-amber-400 text-black text-sm uppercase tracking-wider font-bold hover:bg-amber-300 transition-colors"
          >
            <LogIn className="w-4 h-4" />
            Sign In
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-neutral-950">
      {/* Header */}
      <div className="border-b border-amber-400/30 px-4 md:px-8 py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-amber-400/10 border border-amber-400/30 flex items-center justify-center">
              <Zap className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <h1
                className="text-lg text-white"
                style={{ fontFamily: "var(--font-display)" }}
              >
                SLIM
              </h1>
              <p
                className="text-[10px] text-amber-400/50 uppercase tracking-widest"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                {isStreaming ? (
                  <span className="text-green-400 flex items-center gap-1">
                    <Radio className="w-2.5 h-2.5 animate-pulse" />
                    Streaming via {streamBackend || "ollama"}
                  </span>
                ) : (
                  `Dual-Backend: Ollama + Cloud LLM`
                )}
              </p>
            </div>
          </div>

          {/* Status & Controls */}
          <div className="flex items-center gap-3">
            {/* Cancel Stream Button */}
            {isStreaming && (
              <button
                onClick={cancelStream}
                className="flex items-center gap-1.5 px-2 py-1 text-red-400 bg-red-400/10 border border-red-400/30 hover:bg-red-400/20 transition-colors"
                title="Stop generating"
              >
                <StopCircle className="w-3.5 h-3.5" />
                <span
                  className="text-[10px] uppercase tracking-widest hidden sm:inline"
                  style={{ fontFamily: "var(--font-mono)" }}
                >
                  Stop
                </span>
              </button>
            )}

            {/* TTS Toggle */}
            {ttsSupported && (
              <button
                onClick={() => {
                  if (isSpeaking) stop();
                  else toggleTTS();
                }}
                className={`flex items-center gap-1.5 px-2 py-1 transition-colors ${
                  isSpeaking
                    ? "text-amber-400 bg-amber-400/10 border border-amber-400/30"
                    : ttsEnabled
                      ? "text-green-400 hover:text-green-300"
                      : "text-amber-400/50 hover:text-amber-400/70"
                }`}
                title={
                  isSpeaking
                    ? "Stop speaking"
                    : ttsEnabled
                      ? "TTS enabled (click to disable)"
                      : "Enable text-to-speech"
                }
              >
                {isSpeaking ? (
                  <Volume2 className="w-3.5 h-3.5 animate-pulse" />
                ) : ttsEnabled ? (
                  <Volume2 className="w-3.5 h-3.5" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5" />
                )}
                <span
                  className="text-[10px] uppercase tracking-widest hidden sm:inline"
                  style={{ fontFamily: "var(--font-mono)" }}
                >
                  {isSpeaking ? "Speaking" : ttsEnabled ? "TTS On" : "TTS Off"}
                </span>
              </button>
            )}

            {/* Backend Status */}
            {statusQuery.data && (
              <>
                <div className="hidden sm:flex items-center gap-1.5">
                  {statusQuery.data.ollamaAvailable ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-green-400" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 text-red-400" />
                  )}
                  <span
                    className="text-[10px] text-amber-400/60 uppercase tracking-widest"
                    style={{ fontFamily: "var(--font-mono)" }}
                  >
                    <Cpu className="w-3 h-3 inline mr-1" />
                    Ollama
                  </span>
                </div>
                <div className="hidden sm:block w-px h-4 bg-amber-400/10" />
                <div className="hidden sm:flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-green-400" />
                  <span
                    className="text-[10px] text-amber-400/60 uppercase tracking-widest"
                    style={{ fontFamily: "var(--font-mono)" }}
                  >
                    <Cloud className="w-3 h-3 inline mr-1" />
                    Cloud
                  </span>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="border-b border-amber-400/30 px-4 md:px-8">
        <div className="flex items-center gap-0">
          <button
            onClick={() => setActiveTab("chat")}
            className={`flex items-center gap-2 px-4 py-3 text-xs uppercase tracking-widest border-b-2 transition-colors ${
              activeTab === "chat"
                ? "border-amber-400 text-black bg-amber-400 font-bold"
                : "border-transparent text-amber-400/50 hover:text-amber-300"
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            Chat
          </button>
          <button
            onClick={() => setActiveTab("analyze")}
            className={`flex items-center gap-2 px-4 py-3 text-xs uppercase tracking-widest border-b-2 transition-colors ${
              activeTab === "analyze"
                ? "border-amber-400 text-black bg-amber-400 font-bold"
                : "border-transparent text-amber-400/50 hover:text-amber-300"
            }`}
          >
            <Briefcase className="w-3.5 h-3.5" />
            Analyze
          </button>
          <button
            onClick={() => setActiveTab("briefing")}
            className={`flex items-center gap-2 px-4 py-3 text-xs uppercase tracking-widest border-b-2 transition-colors ${
              activeTab === "briefing"
                ? "border-amber-400 text-black bg-amber-400 font-bold"
                : "border-transparent text-amber-400/50 hover:text-amber-300"
            }`}
          >
            <Sun className="w-3.5 h-3.5" />
            Briefing
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="px-4 md:px-8 py-6 max-w-4xl mx-auto">
        {activeTab === "chat" && (
          <div className="space-y-3">
            {/* Chat Box — uses displayMessages which includes streaming content */}
            <AIChatBox
              messages={displayMessages}
              onSendMessage={handleSendMessage}
              isLoading={isStreaming && !streamingContent}
              placeholder="Ask about job calls, book signing, travel strategy..."
              height="calc(100vh - 280px)"
              emptyStateMessage="Ask me anything about IBEW job calls, book signing strategy, or travel planning"
              suggestedPrompts={suggestedPrompts}
              className="bg-neutral-900 border-amber-400/30"
              leftActions={
                <div
                  className="shrink-0 flex items-center justify-center w-[38px] h-[38px] border border-amber-400/30 bg-neutral-800 cursor-pointer hover:bg-amber-400/20 transition-colors rounded"
                  onClick={() => speechInputRef.current?.startRecording()}
                >
                  <SpeechInput
                    ref={speechInputRef}
                    onTranscript={handleVoiceTranscript}
                    onInterimTranscript={text => setVoiceInputText(text)}
                    disabled={isStreaming}
                  />
                </div>
              }
            />

            {/* Sources indicator */}
            {sources.length > 0 && (
              <div
                className="flex items-center gap-2 text-[10px] text-amber-400/50"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                <span className="uppercase tracking-widest">Sources:</span>
                {sources.map((s, i) => (
                  <span
                    key={i}
                    className="px-1.5 py-0.5 bg-neutral-900 border border-amber-400/30 text-amber-400/60"
                  >
                    {s.replace(/_/g, " ")}
                  </span>
                ))}
              </div>
            )}

            {/* Agent Action Cards */}
            {agentActions.length > 0 && (
              <div className="space-y-2 mt-2">
                {agentActions.map((action, i) => (
                  <div
                    key={i}
                    className={`border p-3 text-xs ${
                      action.result.success
                        ? "border-green-500/40 bg-green-950/30"
                        : "border-red-500/40 bg-red-950/30"
                    }`}
                    style={{ fontFamily: "var(--font-mono)" }}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="uppercase tracking-widest text-[10px] font-bold text-amber-400">
                        {action.result.success ? "\u2713" : "\u2717"}{" "}
                        {action.tool.replace(/_/g, " ")}
                      </span>
                      <span className="text-[9px] text-neutral-500">
                        {action.result.executionTimeMs}ms | conf:{" "}
                        {Math.round(action.result.confidence * 100)}%
                      </span>
                    </div>
                    <p
                      className={`text-[11px] leading-relaxed ${
                        action.result.success
                          ? "text-green-300/80"
                          : "text-red-300/80"
                      }`}
                    >
                      {action.result.message.slice(0, 200)}
                      {action.result.message.length > 200 ? "..." : ""}
                    </p>
                    {action.result.anticipatedNext && (
                      <p className="text-[9px] text-amber-400/50 mt-1 italic">
                        Next: {action.result.anticipatedNext}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === "analyze" && (
          <div className="space-y-6">
            <div className="bg-neutral-900 border border-amber-400/30 p-6">
              <h2
                className="text-lg text-white mb-2"
                style={{ fontFamily: "var(--font-display)" }}
              >
                JOB CALL ANALYSIS
              </h2>
              <p
                className="text-sm text-amber-400/60 mb-4"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                AI-powered analysis of all active job calls. Identifies best
                opportunities, pay patterns, and travel considerations.
              </p>
              <button
                onClick={() => {
                  setAnalysisResult(null);
                  analyzeMutation.mutate({});
                }}
                disabled={analyzeMutation.isPending}
                className="flex items-center gap-2 px-4 py-2.5 bg-amber-400 text-black text-xs uppercase tracking-wider font-bold hover:bg-amber-300 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {analyzeMutation.isPending ? (
                  <>
                    <Activity className="w-4 h-4 animate-spin" />
                    Analyzing...
                  </>
                ) : (
                  <>
                    <Briefcase className="w-4 h-4" />
                    Analyze All Active Calls
                  </>
                )}
              </button>
            </div>

            {analysisResult && (
              <div className="bg-neutral-900 border border-amber-400/30 p-6">
                <div className="flex items-center gap-2 mb-3">
                  <Zap className="w-4 h-4 text-amber-400" />
                  <span
                    className="text-xs text-amber-400 uppercase tracking-widest"
                    style={{ fontFamily: "var(--font-mono)" }}
                  >
                    Analysis Result
                  </span>
                  {analyzeMutation.data && (
                    <span
                      className="text-[10px] text-amber-400/50 ml-auto"
                      style={{ fontFamily: "var(--font-mono)" }}
                    >
                      via{" "}
                      {analyzeMutation.data.backend === "ollama"
                        ? "Ollama (Local)"
                        : "Cloud LLM"}
                    </span>
                  )}
                </div>
                <div className="prose prose-sm prose-invert max-w-none text-neutral-300">
                  <pre
                    className="whitespace-pre-wrap text-sm leading-relaxed bg-transparent p-0 border-0"
                    style={{ fontFamily: "var(--font-body)" }}
                  >
                    {analysisResult}
                  </pre>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === "briefing" && (
          <div className="space-y-6">
            <div className="bg-neutral-900 border border-amber-400/30 p-6">
              <h2
                className="text-lg text-white mb-2"
                style={{ fontFamily: "var(--font-display)" }}
              >
                DAILY BRIEFING
              </h2>
              <p
                className="text-sm text-amber-400/60 mb-4"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                Personalized morning briefing based on your watched locals and
                current job availability. Prioritizes your starred locals.
              </p>
              <button
                onClick={() => {
                  setBriefingResult(null);
                  briefingMutation.mutate();
                }}
                disabled={briefingMutation.isPending}
                className="flex items-center gap-2 px-4 py-2.5 bg-amber-400 text-black text-xs uppercase tracking-wider font-bold hover:bg-amber-300 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {briefingMutation.isPending ? (
                  <>
                    <Activity className="w-4 h-4 animate-spin" />
                    Generating...
                  </>
                ) : (
                  <>
                    <Sun className="w-4 h-4" />
                    Generate Today's Briefing
                  </>
                )}
              </button>
            </div>

            {briefingResult && (
              <div className="bg-neutral-900 border border-amber-400/30 p-6">
                <div className="flex items-center gap-2 mb-3">
                  <Sun className="w-4 h-4 text-amber-400" />
                  <span
                    className="text-xs text-amber-400 uppercase tracking-widest"
                    style={{ fontFamily: "var(--font-mono)" }}
                  >
                    {new Date().toLocaleDateString("en-US", {
                      weekday: "long",
                      month: "long",
                      day: "numeric",
                    })}
                  </span>
                  {briefingMutation.data && (
                    <span
                      className="text-[10px] text-amber-400/50 ml-auto"
                      style={{ fontFamily: "var(--font-mono)" }}
                    >
                      via{" "}
                      {briefingMutation.data.backend === "ollama"
                        ? "Ollama (Local)"
                        : "Cloud LLM"}
                    </span>
                  )}
                </div>
                <div className="prose prose-sm prose-invert max-w-none text-neutral-300">
                  <pre
                    className="whitespace-pre-wrap text-sm leading-relaxed bg-transparent p-0 border-0"
                    style={{ fontFamily: "var(--font-body)" }}
                  >
                    {briefingResult}
                  </pre>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
