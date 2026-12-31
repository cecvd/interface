import {
  CPU_BUSY,
  CPU_OVERLOAD,
  QUEUE_BUSY,
  QUEUE_OVERLOAD,
  type LoadInfo,
} from "./types";

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function normalizeCpuPct(cpu: number): number {
  if (!Number.isFinite(cpu) || cpu < 0) return 0;
  return cpu <= 1 ? cpu * 100 : cpu;
}

export function classifyLoad(queue: number, cpuPct: number): LoadInfo {
  if (queue > QUEUE_OVERLOAD || cpuPct > CPU_OVERLOAD) {
    return { key: "overloaded", label: "Overloaded" };
  }
  if (queue > QUEUE_BUSY || cpuPct > CPU_BUSY) {
    return { key: "busy", label: "Busy" };
  }
  return { key: "normal", label: "Normal" };
}

export function formatReportTime(ts: number): { abs: string; rel: string } {
  if (!Number.isFinite(ts) || ts <= 0) {
    return { abs: "None", rel: "" };
  }
  const ms = ts > 1e12 ? ts : ts * 1000;
  const abs = new Date(ms).toLocaleTimeString([], { hour12: false });
  const diffSec = Math.floor((Date.now() - ms) / 1000);
  if (diffSec < 0) return { abs, rel: "just now" };
  if (diffSec < 60) return { abs, rel: `${diffSec}s ago` };
  if (diffSec < 3600) return { abs, rel: `${Math.floor(diffSec / 60)}m ago` };
  return { abs, rel: `${Math.floor(diffSec / 3600)}h ago` };
}
