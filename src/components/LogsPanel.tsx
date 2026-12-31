import { useMemo } from "react";
import type { LogEntry } from "../types";

interface LogsPanelProps {
  logs: LogEntry[];
  loaded: boolean;
  error: string | null;
  edgeIds: string[];
  selectedEdge: string;
  selectedLevel: string;
  query: string;
  onSelectEdge: (edgeId: string) => void;
  onSelectLevel: (level: string) => void;
  onQueryChange: (query: string) => void;
  onClearFilters: () => void;
}

function formatLogTime(ts: number | string): string {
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

function levelClass(level: string): string {
  switch (level.toUpperCase()) {
    case "ERROR":
      return "log-level error";
    case "WARN":
    case "WARNING":
      return "log-level warn";
    case "DEBUG":
      return "log-level debug";
    default:
      return "log-level info";
  }
}

function formatFields(fields?: Record<string, unknown>): string {
  if (!fields) return "";
  const entries = Object.entries(fields);
  if (entries.length === 0) return "";
  return entries
    .map(([key, value]) => `${key}=${typeof value === "string" ? value : JSON.stringify(value)}`)
    .join(" ");
}

export function LogsPanel({
  logs,
  loaded,
  error,
  edgeIds,
  selectedEdge,
  selectedLevel,
  query,
  onSelectEdge,
  onSelectLevel,
  onQueryChange,
  onClearFilters,
}: LogsPanelProps) {
  const filteredLogs = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return logs.filter((entry) => {
      if (selectedEdge !== "all" && entry.edge_id !== selectedEdge) {
        return false;
      }
      if (
        selectedLevel !== "all" &&
        entry.level.toUpperCase() !== selectedLevel.toUpperCase()
      ) {
        return false;
      }
      if (needle === "") {
        return true;
      }
      const fieldText = formatFields(entry.fields);
      const haystack = `${entry.edge_id} ${entry.level} ${entry.msg} ${fieldText}`.toLowerCase();
      return haystack.includes(needle);
    });
  }, [logs, selectedEdge, selectedLevel, query]);

  const hasFilters =
    selectedEdge !== "all" || selectedLevel !== "all" || query.trim() !== "";

  return (
    <section className="logs-section" aria-labelledby="logs-heading">
      <div className="logs-header">
        <div>
          <h2 id="logs-heading">Node logs</h2>
          <p className="subtitle">
            Filtered by edge node ID from <code>GET /logs</code>. Select a node
            above or click an edge row to inspect its events.
          </p>
        </div>
        <span className="logs-count">
          {filteredLogs.length} {filteredLogs.length === 1 ? "entry" : "entries"}
        </span>
      </div>

      <div className="logs-toolbar" role="search" aria-label="Filter node logs">
        <label className="filter-field">
          <span className="filter-label">Node ID</span>
          <select
            className="select"
            value={selectedEdge}
            onChange={(e) => onSelectEdge(e.target.value)}
          >
            <option value="all">All nodes</option>
            {edgeIds.map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>
        </label>

        <label className="filter-field">
          <span className="filter-label">Level</span>
          <select
            className="select"
            value={selectedLevel}
            onChange={(e) => onSelectLevel(e.target.value)}
          >
            <option value="all">All levels</option>
            <option value="ERROR">ERROR</option>
            <option value="WARN">WARN</option>
            <option value="INFO">INFO</option>
            <option value="DEBUG">DEBUG</option>
          </select>
        </label>

        <label className="filter-field filter-grow">
          <span className="filter-label">Search</span>
          <input
            className="input"
            type="search"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Filter message or fields"
          />
        </label>

        {hasFilters && (
          <button className="btn" type="button" onClick={onClearFilters}>
            Clear filters
          </button>
        )}
      </div>

      {error && (
        <div className="alert alert-inline" role="status">
          Cannot load <code>/logs</code> ({error}). Connect the logger service or
          controller <code>/logs</code> endpoint to stream entries.
        </div>
      )}

      <div className={error ? "panel stale" : "panel"}>
        <table className="logs-table">
          <caption className="sr-only">
            Log entries per edge node ID with timestamp, severity level, message,
            and structured fields.
          </caption>
          <thead>
            <tr>
              <th scope="col">Time</th>
              <th scope="col">Node ID</th>
              <th scope="col">Level</th>
              <th scope="col">Message</th>
            </tr>
          </thead>
          <tbody>
            {!loaded && (
              <tr>
                <td colSpan={4} className="muted">
                  Loading logs.
                </td>
              </tr>
            )}
            {loaded && filteredLogs.length === 0 && (
              <tr>
                <td colSpan={4} className="muted">
                  {hasFilters
                    ? "No log entries match the current filters."
                    : "No log entries received yet."}
                </td>
              </tr>
            )}
            {filteredLogs.map((entry, idx) => {
              const fieldsText = formatFields(entry.fields);
              const rowKey = entry.id ?? `${entry.edge_id}-${String(entry.ts)}-${idx}`;
              const levelLabel = entry.level ? entry.level.toUpperCase() : "INFO";

              return (
                <tr key={rowKey}>
                  <td className="log-time">{formatLogTime(entry.ts)}</td>
                  <td>
                    <button
                      type="button"
                      className="edge-link"
                      onClick={() => onSelectEdge(entry.edge_id)}
                      title={`Filter logs to ${entry.edge_id}`}
                    >
                      {entry.edge_id}
                    </button>
                  </td>
                  <td>
                    <span className={levelClass(levelLabel)}>{levelLabel}</span>
                  </td>
                  <td className="log-msg-cell">
                    <span className="log-msg">{entry.msg}</span>
                    {fieldsText && <span className="log-fields">{fieldsText}</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
