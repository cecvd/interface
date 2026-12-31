import { useCallback, useEffect, useRef, useState } from "react";
import { LOG_LIMIT, POLL_MS, type LogEntry } from "../types";

export type LogFetchMode = "closed" | "open" | "minimized";

export interface EdgeLogsResult {
  logs: LogEntry[];
  countsByEdge: Record<string, number>;
  latestByEdge: Record<string, LogEntry | null>;
  loaded: boolean;
  error: string | null;
  refreshLogs: () => void;
}

interface UseEdgeLogsOptions {
  panelMode: LogFetchMode;
  activeTab: string | null;
  openTabs: string[];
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

async function fetchEdgeLogs(
  edgeId: string,
  signal: AbortSignal
): Promise<LogEntry[]> {
  const params = new URLSearchParams({
    edge_id: edgeId,
    limit: String(LOG_LIMIT),
  });
  const res = await fetch(`/logs?${params.toString()}`, {
    cache: "no-store",
    signal,
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const data: unknown = await res.json();
  return normalizeLogs(data);
}

export function useEdgeLogs({
  panelMode,
  activeTab,
  openTabs,
  paused,
}: UseEdgeLogsOptions): EdgeLogsResult {
  const [logsByEdge, setLogsByEdge] = useState<Record<string, LogEntry[]>>({});
  const [countsByEdge, setCountsByEdge] = useState<Record<string, number>>({});
  const [loadedByEdge, setLoadedByEdge] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const openTabsKey = openTabs.join("\0");

  const poll = useCallback(async () => {
    if (panelMode === "closed" || openTabs.length === 0) {
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    if (panelMode === "open" && activeTab) {
      try {
        const entries = await fetchEdgeLogs(activeTab, controller.signal);
        setLogsByEdge((prev) => ({ ...prev, [activeTab]: entries }));
        setCountsByEdge((prev) => ({ ...prev, [activeTab]: entries.length }));
        setLoadedByEdge((prev) => ({ ...prev, [activeTab]: true }));
        setError(null);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setLoadedByEdge((prev) => ({ ...prev, [activeTab]: true }));
        setError(err instanceof Error ? err.message : "Request failed");
      }
      return;
    }

    if (panelMode === "minimized") {
      try {
        const results = await Promise.all(
          openTabs.map(async (edgeId) => {
            const entries = await fetchEdgeLogs(edgeId, controller.signal);
            return [edgeId, entries] as const;
          })
        );
        setLogsByEdge((prev) => {
          const next = { ...prev };
          for (const [edgeId, entries] of results) {
            next[edgeId] = entries;
          }
          return next;
        });
        setCountsByEdge((prev) => {
          const next = { ...prev };
          for (const [edgeId, entries] of results) {
            next[edgeId] = entries.length;
          }
          return next;
        });
        setLoadedByEdge((prev) => {
          const next = { ...prev };
          for (const [edgeId] of results) {
            next[edgeId] = true;
          }
          return next;
        });
        setError(null);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setError(err instanceof Error ? err.message : "Request failed");
      }
    }
  }, [panelMode, activeTab, openTabsKey]);

  useEffect(() => {
    if (panelMode === "closed" || openTabs.length === 0) {
      abortRef.current?.abort();
      return;
    }
    void poll();
    if (paused) {
      return () => abortRef.current?.abort();
    }
    const id = window.setInterval(() => {
      void poll();
    }, POLL_MS);
    return () => {
      window.clearInterval(id);
      abortRef.current?.abort();
    };
  }, [panelMode, activeTab, openTabsKey, paused, poll]);

  const refreshLogs = useCallback(() => {
    void poll();
  }, [poll]);

  const activeLogs = activeTab ? (logsByEdge[activeTab] ?? []) : [];
  const activeLoaded = activeTab ? Boolean(loadedByEdge[activeTab]) : false;

  const latestByEdge: Record<string, LogEntry | null> = {};
  for (const edgeId of openTabs) {
    const entries = logsByEdge[edgeId];
    latestByEdge[edgeId] = entries && entries.length > 0 ? entries[0] : null;
  }

  return {
    logs: activeLogs,
    countsByEdge,
    latestByEdge,
    loaded: activeLoaded,
    error,
    refreshLogs,
  };
}
