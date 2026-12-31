import { useCallback, useEffect, useRef, useState } from "react";
import { LOG_LIMIT, POLL_MS, type LogEntry } from "../types";

export interface EdgeLogsResult {
  logs: LogEntry[];
  loaded: boolean;
  error: string | null;
  refreshLogs: () => void;
}

interface UseEdgeLogsOptions {
  selectedEdge: string;
  selectedLevel: string;
  paused: boolean;
}

function normalizeLogs(payload: unknown): LogEntry[] {
  if (Array.isArray(payload)) {
    return payload as LogEntry[];
  }
  if (
    payload !== null &&
    typeof payload === "object" &&
    "logs" in payload &&
    Array.isArray((payload as { logs: unknown }).logs)
  ) {
    return (payload as { logs: LogEntry[] }).logs;
  }
  return [];
}

export function useEdgeLogs({
  selectedEdge,
  selectedLevel,
  paused,
}: UseEdgeLogsOptions): EdgeLogsResult {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const fetchLogs = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const params = new URLSearchParams();
    params.set("limit", String(LOG_LIMIT));
    if (selectedEdge !== "all") {
      params.set("edge_id", selectedEdge);
    }
    if (selectedLevel !== "all") {
      params.set("level", selectedLevel.toLowerCase());
    }

    try {
      const res = await fetch(`/logs?${params.toString()}`, {
        cache: "no-store",
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data: unknown = await res.json();
      setLogs(normalizeLogs(data));
      setLoaded(true);
      setError(null);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setLoaded(true);
      setError(err instanceof Error ? err.message : "Request failed");
    }
  }, [selectedEdge, selectedLevel]);

  useEffect(() => {
    void fetchLogs();
    if (paused) {
      return () => abortRef.current?.abort();
    }
    const id = window.setInterval(() => {
      void fetchLogs();
    }, POLL_MS);
    return () => {
      window.clearInterval(id);
      abortRef.current?.abort();
    };
  }, [paused, fetchLogs]);

  const refreshLogs = useCallback(() => {
    void fetchLogs();
  }, [fetchLogs]);

  return { logs, loaded, error, refreshLogs };
}
