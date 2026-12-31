import { useCallback, useEffect, useRef, useState } from "react";
import { LOG_LIMIT, type LogEntry } from "../types";

const CRASH_POLL_MS = 2000;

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

export function useRecentLogs() {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const fetchAll = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await fetch(`/logs?limit=${LOG_LIMIT}`, {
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
  }, []);

  useEffect(() => {
    void fetchAll();
    const id = window.setInterval(() => {
      void fetchAll();
    }, CRASH_POLL_MS);
    return () => {
      window.clearInterval(id);
      abortRef.current?.abort();
    };
  }, [fetchAll]);

  return { logs, loaded, error, refreshRecentLogs: fetchAll };
}
