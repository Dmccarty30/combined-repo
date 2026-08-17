/**
 * useStreamingChat — React hook for SSE streaming AI chat
 *
 * Connects to POST /api/chat/stream and streams tokens in real-time.
 * Falls back gracefully if the connection fails.
 */
import { useState, useCallback, useRef } from "react";

export interface StreamingMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

interface UseStreamingChatOptions {
  onComplete?: (fullContent: string, sources: string[]) => void;
  onError?: (error: string) => void;
}

export interface AgentAction {
  tool: string;
  result: {
    success: boolean;
    toolName: string;
    message: string;
    data?: any;
    confidence: number;
    executionTimeMs: number;
    actionId: number;
    anticipatedNext: string | null;
  };
}

export function useStreamingChat(options?: UseStreamingChatOptions) {
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingContent, setStreamingContent] = useState("");
  const [sources, setSources] = useState<string[]>([]);
  const [backend, setBackend] = useState<string>("");
  const [agentActions, setAgentActions] = useState<AgentAction[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  const sendMessage = useCallback(
    async (message: string, model?: string) => {
      // Abort any existing stream
      if (abortRef.current) {
        abortRef.current.abort();
      }

      const controller = new AbortController();
      abortRef.current = controller;

      setIsStreaming(true);
      setStreamingContent("");
      setSources([]);
      setBackend("");

      let fullContent = "";
      let streamSources: string[] = [];
      let actions: AgentAction[] = [];
      setAgentActions([]);

      try {
        const response = await fetch("/api/chat/stream", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          signal: controller.signal,
          body: JSON.stringify({ message, model }),
        });

        if (!response.ok) {
          const errorData = await response
            .json()
            .catch(() => ({ error: "Stream failed" }));
          throw new Error(errorData.error || `HTTP ${response.status}`);
        }

        const reader = response.body?.getReader();
        if (!reader) throw new Error("No response body");

        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";

          for (const line of lines) {
            if (!line.startsWith("data: ")) continue;
            const data = line.slice(6).trim();

            if (data === "[DONE]") continue;

            let parsed: any = null;
            try {
              parsed = JSON.parse(data);
            } catch {
              continue; // Skip malformed JSON lines
            }

            // Error from server — throw to outer catch
            if (parsed.error) {
              throw new Error(parsed.error);
            }

            // Sources event
            if (parsed.sources) {
              streamSources = parsed.sources;
              setSources(parsed.sources);
            }

            // Backend info
            if (parsed.backend) {
              setBackend(parsed.backend);
            }

            // Backend switch notification
            if (parsed.backendSwitch) {
              setBackend(parsed.backendSwitch);
            }

            // Content token
            if (parsed.content) {
              fullContent += parsed.content;
              setStreamingContent(fullContent);
            }

            // Agent action result
            if (parsed.agentAction) {
              actions.push(parsed.agentAction);
              setAgentActions([...actions]);
            }

            // Done with stats
            if (parsed.done) {
              // Stream complete
            }
          }
        }

        options?.onComplete?.(fullContent, streamSources);
      } catch (err: any) {
        if (err.name === "AbortError") return; // User cancelled
        const errorMsg = err.message || "Streaming failed";
        options?.onError?.(errorMsg);
        setStreamingContent(`Error: ${errorMsg}`);
      } finally {
        setIsStreaming(false);
        abortRef.current = null;
      }
    },
    [options]
  );

  const cancelStream = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      setIsStreaming(false);
    }
  }, []);

  return {
    sendMessage,
    cancelStream,
    isStreaming,
    streamingContent,
    sources,
    backend,
    agentActions,
  };
}
