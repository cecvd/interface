import { useMemo, useState } from "react";
import { buildCrashIncidents, type CrashIncident } from "../crashReport";
import { MAX_QUEUE, type ControllerState, type LogEntry } from "../types";
import { normalizeCpuPct } from "../utils";

interface CrashReportProps {
  logs: LogEntry[];
  state: ControllerState | null;
  loaded: boolean;
  error: string | null;
  onOpenNodeLogs: (edgeId: string) => void;
}

function formatClock(ts: number | string): string {
  if (typeof ts === "number" && Number.isFinite(ts) && ts > 0) {
    const ms = ts > 1e12 ? ts : ts * 1000;
    return new Date(ms).toLocaleTimeString([], { hour12: false });
  }
  if (typeof ts === "string" && ts.trim() !== "") {
    const parsed = Date.parse(ts);
    if (!Number.isNaN(parsed)) {
      return new Date(parsed).toLocaleTimeString([], { hour12: false });
    }
    return ts;
  }
  return "--:--:--";
}

function formatFields(fields?: Record<string, unknown>): string {
  if (!fields) return "";
  const entries = Object.entries(fields);
  if (entries.length === 0) return "";
  return entries
    .map(
      ([k, v]) => `${k}=${typeof v === "string" ? v : JSON.stringify(v)}`
    )
    .join(" ");
}

function levelClass(level: string): string {
  switch (level.toUpperCase()) {
    case "ERROR":
      return "term-level error";
    case "WARN":
    case "WARNING":
      return "term-level warn";
    case "DEBUG":
      return "term-level debug";
    default:
      return "term-level info";
  }
}

function statusBadge(status: CrashIncident["status"]): {
  className: string;
  label: string;
} {
  switch (status) {
    case "down":
      return { className: "state-tag overloaded", label: "Down" };
    case "restarting":
      return { className: "state-tag busy", label: "Restarting" };
    case "recovered":
      return { className: "state-tag normal", label: "Recovered" };
  }
}

function formatIncidentText(incident: CrashIncident): string {
  const header = [
    `Incident: ${incident.edgeId} (${incident.status.toUpperCase()})`,
    `Reason: ${incident.reason}`,
    `Crashed at: ${formatClock(incident.crashedAt)}`,
    `Downtime: ${incident.downtimeSec !== null ? `${incident.downtimeSec}s` : "ongoing"}`,
    `Queue at crash: ${incident.queueAtCrash !== null ? `${incident.queueAtCrash}/${MAX_QUEUE}` : "n/a"}`,
    `CPU at crash: ${incident.cpuAtCrash !== null ? `${normalizeCpuPct(incident.cpuAtCrash).toFixed(1)}%` : "n/a"}`,
    `Restart attempts: ${incident.attempts}`,
  ].join("\n");

  const lines = incident.logs.map((entry) => {
    const f = formatFields(entry.fields);
    return `[${formatClock(entry.ts)}] ${entry.level.toUpperCase()} ${entry.edge_id} ${entry.msg}${f ? ` ${f}` : ""}`;
  });

  return `${header}\nLogs:\n${lines.join("\n")}`;
}

export function CrashReport({
  logs,
  state,
  loaded,
  error,
  onOpenNodeLogs,
}: CrashReportProps) {
  const [edgeFilter, setEdgeFilter] = useState("all");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const incidents = useMemo(
    () => buildCrashIncidents(logs, state),
    [logs, state]
  );

  const edgeIds = useMemo(() => {
    const set = new Set<string>();
    for (const inc of incidents) set.add(inc.edgeId);
    return Array.from(set).sort();
  }, [incidents]);

  const visibleIncidents = useMemo(() => {
    if (edgeFilter === "all") return incidents;
    return incidents.filter((inc) => inc.edgeId === edgeFilter);
  }, [incidents, edgeFilter]);

  const summary = useMemo(() => {
    const total = visibleIncidents.length;
    const activeDown = visibleIncidents.filter(
      (inc) => inc.status === "down" || inc.status === "restarting"
    ).length;

    const recoveredTimes = visibleIncidents
      .map((inc) => inc.downtimeSec)
      .filter((t): t is number => t !== null);
    const avgRecovery =
      recoveredTimes.length > 0
        ? `${Math.round(
            recoveredTimes.reduce((a, b) => a + b, 0) / recoveredTimes.length
          )}s`
        : "--";

    const queues = visibleIncidents
      .map((inc) => inc.queueAtCrash)
      .filter((q): q is number => q !== null);
    const peakQueue = queues.length > 0 ? `${Math.max(...queues)}` : "--";

    return { total, activeDown, avgRecovery, peakQueue };
  }, [visibleIncidents]);

  const handleCopy = async (incident: CrashIncident) => {
    try {
      if (!navigator.clipboard || typeof navigator.clipboard.writeText !== "function") {
        throw new Error("unavailable");
      }
      await navigator.clipboard.writeText(formatIncidentText(incident));
      setCopiedId(incident.id);
      window.setTimeout(() => {
        setCopiedId((cur) => (cur === incident.id ? null : cur));
      }, 1500);
    } catch {
      setCopiedId(null);
    }
  };

  return (
    <section className="crash-section" aria-labelledby="crash-heading">
      <div className="crash-header">
        <div>
          <h2 id="crash-heading">Crash report</h2>
          <p className="subtitle">
            Incidents, pre-crash metrics, and log trails collected from{" "}
            <code>GET /logs</code>.
          </p>
        </div>
        {edgeIds.length > 0 && (
          <label className="crash-filter">
            <span className="filter-label">Node</span>
            <select
              className="term-select"
              value={edgeFilter}
              onChange={(e) => setEdgeFilter(e.target.value)}
            >
              <option value="all">All nodes</option>
              {edgeIds.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className="metrics crash-metrics" aria-label="Crash summary">
        <div className="metric">
          <div className="metric-label">Total crashes</div>
          <div className="metric-value">{summary.total}</div>
          <div className="metric-note">Recorded in current log window</div>
        </div>
        <div className="metric">
          <div className="metric-label">Active down</div>
          <div
            className={
              summary.activeDown > 0 ? "metric-value danger" : "metric-value"
            }
          >
            {summary.activeDown}
          </div>
          <div className="metric-note">Crashed or restarting now</div>
        </div>
        <div className="metric">
          <div className="metric-label">Avg recovery</div>
          <div className="metric-value">{summary.avgRecovery}</div>
          <div className="metric-note">Crash to back online</div>
        </div>
        <div className="metric">
          <div className="metric-label">Peak queue</div>
          <div className="metric-value">{summary.peakQueue}</div>
          <div className="metric-note">Out of {MAX_QUEUE} at crash</div>
        </div>
      </div>

      {error && (
        <div className="alert" role="status">
          Cannot load crash logs from <code>/logs</code> ({error}).
        </div>
      )}

      {!loaded && !error && (
        <div className="crash-empty muted">Loading crash report.</div>
      )}

      {loaded && !error && visibleIncidents.length === 0 && (
        <div className="crash-empty muted">No crashes recorded.</div>
      )}

      <div className="crash-list">
        {visibleIncidents.map((incident) => {
          const badge = statusBadge(incident.status);
          const cpuLabel =
            incident.cpuAtCrash !== null
              ? `${normalizeCpuPct(incident.cpuAtCrash).toFixed(1)}%`
              : "None";
          const queueLabel =
            incident.queueAtCrash !== null
              ? `${incident.queueAtCrash} / ${MAX_QUEUE}`
              : "None";
          const downtimeLabel =
            incident.downtimeSec !== null
              ? `${incident.downtimeSec}s`
              : "Ongoing";

          return (
            <article
              key={incident.id}
              className={`crash-card status-${incident.status}`}
            >
              <div className="crash-card-head">
                <div className="crash-card-title">
                  <button
                    type="button"
                    className="crash-edge-btn"
                    onClick={() => onOpenNodeLogs(incident.edgeId)}
                  >
                    {incident.edgeId}
                  </button>
                  <span className={badge.className}>{badge.label}</span>
                  <span className="crash-reason">{incident.reason}</span>
                </div>
                <div className="crash-card-actions">
                  <span className="crash-time">
                    {formatClock(incident.crashedAt)}
                  </span>
                  <button
                    type="button"
                    className="term-btn"
                    onClick={() => onOpenNodeLogs(incident.edgeId)}
                  >
                    Open logs
                  </button>
                  <button
                    type="button"
                    className="term-btn"
                    onClick={() => void handleCopy(incident)}
                  >
                    {copiedId === incident.id ? "Copied" : "Copy report"}
                  </button>
                </div>
              </div>

              <div className="crash-card-metrics">
                <div className="crash-stat">
                  <span className="crash-stat-label">Queue at crash</span>
                  <span className="crash-stat-value">{queueLabel}</span>
                </div>
                <div className="crash-stat">
                  <span className="crash-stat-label">CPU at crash</span>
                  <span className="crash-stat-value">{cpuLabel}</span>
                </div>
                <div className="crash-stat">
                  <span className="crash-stat-label">Downtime</span>
                  <span className="crash-stat-value">{downtimeLabel}</span>
                </div>
                <div className="crash-stat">
                  <span className="crash-stat-label">Restart attempts</span>
                  <span className="crash-stat-value">{incident.attempts}</span>
                </div>
              </div>

              <div className="crash-logs" aria-label={`Crash logs for ${incident.edgeId}`}>
                {incident.logs.map((entry, idx) => {
                  const fieldsText = formatFields(entry.fields);
                  const lvl = entry.level ? entry.level.toUpperCase() : "INFO";
                  return (
                    <div
                      key={entry.id ?? `${incident.id}-${idx}`}
                      className="term-line"
                    >
                      <span className="term-time">{formatClock(entry.ts)}</span>
                      <span className={levelClass(lvl)}>{lvl}</span>
                      <span className="term-msg">
                        {entry.msg}
                        {fieldsText && (
                          <span className="term-fields"> {fieldsText}</span>
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
