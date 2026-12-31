import type { ControllerState, LogEntry } from "./types";

export type IncidentStatus = "down" | "restarting" | "recovered";

export interface CrashIncident {
  id: string;
  edgeId: string;
  status: IncidentStatus;
  reason: string;
  crashedAt: number;
  recoveredAt: number | null;
  downtimeSec: number | null;
  queueAtCrash: number | null;
  cpuAtCrash: number | null;
  attempts: number;
  logs: LogEntry[];
}

function toUnixSeconds(ts: number | string): number {
  if (typeof ts === "number" && Number.isFinite(ts) && ts > 0) {
    return ts > 1e12 ? Math.floor(ts / 1000) : Math.floor(ts);
  }
  if (typeof ts === "string" && ts.trim() !== "") {
    const parsed = Date.parse(ts);
    if (!Number.isNaN(parsed)) {
      return Math.floor(parsed / 1000);
    }
  }
  return 0;
}

function numField(fields: Record<string, unknown> | undefined, key: string): number | null {
  if (!fields || !(key in fields)) return null;
  const v = Number(fields[key]);
  return Number.isFinite(v) ? v : null;
}

function strField(fields: Record<string, unknown> | undefined, key: string): string | null {
  if (!fields || !(key in fields)) return null;
  const v = fields[key];
  return typeof v === "string" && v.trim() !== "" ? v.trim() : null;
}

function isCrashStart(entry: LogEntry): boolean {
  const msg = entry.msg.toLowerCase();
  const lvl = (entry.level ?? "").toUpperCase();
  if (msg.includes("crashed")) return true;
  if (msg.includes("heartbeat timeout")) return true;
  if (lvl === "ERROR" && (msg.includes("fatal") || msg.includes("panic") || msg.includes("died") || msg.includes("oom"))) {
    return true;
  }
  return false;
}

function isRestartEntry(entry: LogEntry): boolean {
  return entry.msg.toLowerCase().includes("restarting");
}

function isRecoveryEntry(entry: LogEntry): boolean {
  const msg = entry.msg.toLowerCase();
  return msg.includes("back online") || msg.includes("recovered");
}

function isPrecursorWarning(entry: LogEntry): boolean {
  const msg = entry.msg.toLowerCase();
  const lvl = (entry.level ?? "").toUpperCase();
  return (
    (lvl === "WARN" || lvl === "WARNING") &&
    (msg.includes("overload") || msg.includes("lwt offline"))
  );
}

export function buildCrashIncidents(
  logs: LogEntry[],
  state: ControllerState | null
): CrashIncident[] {
  const byEdge = new Map<string, LogEntry[]>();
  for (const entry of logs) {
    if (!entry.edge_id) continue;
    const list = byEdge.get(entry.edge_id);
    if (list) {
      list.push(entry);
    } else {
      byEdge.set(entry.edge_id, [entry]);
    }
  }

  const incidents: CrashIncident[] = [];

  for (const [edgeId, rawEntries] of byEdge.entries()) {
    const entries = [...rawEntries].sort(
      (a, b) => toUnixSeconds(a.ts) - toUnixSeconds(b.ts)
    );

    let active: CrashIncident | null = null;
    let lastPrecursor: LogEntry | null = null;

    for (const entry of entries) {
      const ts = toUnixSeconds(entry.ts);

      if (!active) {
        if (isPrecursorWarning(entry)) {
          lastPrecursor = entry;
          continue;
        }
        if (isCrashStart(entry)) {
          const trail: LogEntry[] = [];
          if (lastPrecursor && ts - toUnixSeconds(lastPrecursor.ts) <= 30) {
            trail.push(lastPrecursor);
          }
          trail.push(entry);

          const queueFromEntry =
            numField(entry.fields, "queue_len") ??
            numField(lastPrecursor?.fields, "queue_len");
          const cpuFromEntry =
            numField(entry.fields, "cpu_util") ??
            numField(lastPrecursor?.fields, "cpu_util");

          active = {
            id: `${edgeId}-${entry.id ?? ts}`,
            edgeId,
            status: "down",
            reason: strField(entry.fields, "reason") ?? entry.msg,
            crashedAt: ts,
            recoveredAt: null,
            downtimeSec: null,
            queueAtCrash: queueFromEntry,
            cpuAtCrash: cpuFromEntry,
            attempts: 0,
            logs: trail,
          };
          lastPrecursor = null;
        }
        continue;
      }

      active.logs.push(entry);

      if (isRestartEntry(entry)) {
        active.status = "restarting";
        const attempt = numField(entry.fields, "attempt");
        active.attempts = attempt !== null ? attempt : active.attempts + 1;
        continue;
      }

      if (isRecoveryEntry(entry)) {
        active.status = "recovered";
        active.recoveredAt = ts;
        active.downtimeSec = Math.max(0, ts - active.crashedAt);
        const restarts = numField(entry.fields, "restarts");
        if (restarts !== null && active.attempts === 0) {
          active.attempts = restarts;
        }
        incidents.push(active);
        active = null;
      }
    }

    if (active) {
      const liveEdge = state?.[edgeId];
      if (liveEdge?.phase === "restarting") {
        active.status = "restarting";
      } else if (liveEdge?.phase === "crashed") {
        active.status = "down";
      }
      if (active.queueAtCrash === null && liveEdge?.report) {
        active.queueAtCrash = liveEdge.report.queue_len;
      }
      if (active.cpuAtCrash === null && liveEdge?.report) {
        active.cpuAtCrash = liveEdge.report.cpu_util;
      }
      incidents.push(active);
    }
  }

  return incidents.sort((a, b) => b.crashedAt - a.crashedAt);
}
