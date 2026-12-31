import { useMemo, useState } from "react";
import type { LogEntry } from "../types";

interface LogsDrawerProps {
  openTabs: string[];
  activeTab: string;
  logs: LogEntry[];
  loaded: boolean;
  error: string | null;
  onSelectTab: (edgeId: string) => void;
  onCloseTab: (edgeId: string) => void;
  onMinimize: () => void;
  onCloseAll: () => void;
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

function formatFields(fields?: Record<string, unknown>): string {
  if (!fields) return "";
  const entries = Object.entries(fields);
  if (entries.length === 0) return "";
  return entries
    .map(([key, value]) => `${key}=${typeof value === "string" ? value : JSON.stringify(value)}`)
    .join(" ");
}

function termLevelClass(level: string): string {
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

export function LogsDrawer({
  openTabs,
  activeTab,
  logs,
  loaded,
  error,
  onSelectTab,
  onCloseTab,
  onMinimize,
  onCloseAll,
}: LogsDrawerProps) {
  const [levelFilter, setLevelFilter] = useState("all");
  const [query, setQuery] = useState("");

  const filteredLogs = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return logs.filter((entry) => {
      if (entry.edge_id !== activeTab) return false;
      if (
        levelFilter !== "all" &&
        entry.level.toUpperCase() !== levelFilter.toUpperCase()
      ) {
        return false;
      }
      if (needle === "") return true;
      const fieldsText = formatFields(entry.fields);
      return `${entry.level} ${entry.msg} ${fieldsText}`
        .toLowerCase()
        .includes(needle);
    });
  }, [logs, activeTab, levelFilter, query]);

  return (
    <aside className="logs-drawer" aria-label={`Terminal logs for ${activeTab}`}>
      <div className="logs-drawer-inner">
        <div className="tab-bar">
          <div className="tab-list" role="tablist" aria-label="Open node logs">
            {openTabs.map((edgeId) => {
              const selected = edgeId === activeTab;
              return (
                <div
                  key={edgeId}
                  className={selected ? "log-tab active" : "log-tab"}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    className="log-tab-label"
                    onClick={() => onSelectTab(edgeId)}
                  >
                    {edgeId}
                  </button>
                  <button
                    type="button"
                    className="log-tab-close"
                    aria-label={`Close ${edgeId} logs`}
                    onClick={() => onCloseTab(edgeId)}
                  >
                    ×
                  </button>
                </div>
              );
            })}
          </div>
          <div className="tab-actions">
            <button
              type="button"
              className="icon-btn"
              title="Minimize logs"
              aria-label="Minimize logs"
              onClick={onMinimize}
            >
              _
            </button>
            <button
              type="button"
              className="icon-btn"
              title="Close logs panel"
              aria-label="Close logs panel"
              onClick={onCloseAll}
            >
              ×
            </button>
          </div>
        </div>

        <div className="term-controls">
          <select
            className="term-select"
            aria-label="Filter log level"
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value)}
          >
            <option value="all">All levels</option>
            <option value="ERROR">ERROR</option>
            <option value="WARN">WARN</option>
            <option value="INFO">INFO</option>
            <option value="DEBUG">DEBUG</option>
          </select>
          <input
            className="term-input"
            type="search"
            aria-label="Search node logs"
            placeholder="Search logs"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <span className="term-count">{filteredLogs.length}</span>
        </div>

        {error && (
          <div className="term-error" role="status">
            Cannot load /logs ({error}).
          </div>
        )}

        <div className="term-body" role="log" aria-live="polite">
          {!loaded && (
            <div className="term-empty">Connecting to /logs...</div>
          )}
          {loaded && filteredLogs.length === 0 && (
            <div className="term-empty">
              No logs for {activeTab}
              {levelFilter !== "all" || query.trim() !== ""
                ? " matching the active filters."
                : " yet."}
            </div>
          )}
          {filteredLogs.map((entry, idx) => {
            const fieldsText = formatFields(entry.fields);
            const rowKey = entry.id ?? `${entry.edge_id}-${String(entry.ts)}-${idx}`;
            const lvl = entry.level ? entry.level.toUpperCase() : "INFO";
            return (
              <div key={rowKey} className="term-line">
                <span className="term-time">{formatLogTime(entry.ts)}</span>
                <span className={termLevelClass(lvl)}>{lvl}</span>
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
      </div>
    </aside>
  );
}
