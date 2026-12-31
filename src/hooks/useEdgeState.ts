import { useCallback, useEffect, useRef, useState } from "react";
import { POLL_MS, type ControllerState } from "../types";

export interface EdgeStateResult {
  state: ControllerState | null;
  error: string | null;
  lastSuccessTime: string;
  paused: boolean;
  togglePaused: () => void;
  refresh: () => void;
}

export function useEdgeState(): EdgeStateResult {
  const [state, setState] = useState<ControllerState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastSuccessTime, setLastSuccessTime] = useState<string>("");
  const [paused, setPaused] = useState<boolean>(false);
  const abortRef = useRef<AbortController | null>(null);

  const fetchState = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await fetch("/state", {
        cache: "no-store",
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as ControllerState;
      setState(data);
      setError(null);
      setLastSuccessTime(new Date().toLocaleTimeString([], { hour12: false }));
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setError(err instanceof Error ? err.message : "Request failed");
    }
  }, []);

  useEffect(() => {
    void fetchState();
    if (paused) {
      return () => abortRef.current?.abort();
    }
    const id = window.setInterval(() => {
      void fetchState();
    }, POLL_MS);
    return () => {
      window.clearInterval(id);
      abortRef.current?.abort();
    };
  }, [paused, fetchState]);

  const togglePaused = useCallback(() => {
    setPaused((prev) => !prev);
  }, []);

  const refresh = useCallback(() => {
    void fetchState();
  }, [fetchState]);

  return { state, error, lastSuccessTime, paused, togglePaused, refresh };
}
