import { useEffect, useMemo, useRef, useState } from "react";
import type { LogEntry } from "../types";

interface LogsDrawerProps {
  openTabs: string[];
  activeTab: string;
  logs: LogEntry[];
  loaded: boolean;
  error: string | null;
  focusRequestId: number;
  onSelectTab: (edgeId: string) => void;
  onCloseTab: (edgeId: string) => void;
  onMinimize: () => void;
  onCloseAll: () => void;
}

const TOP_THRESHOLD_PX = 8;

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
    .map(
      ([key, value]) =>
        `${key}=${typeof value === "string" ? value : JSON.stringify(value)}`
    )
    .join(" ");
}

function entryKey(entry: LogEntry, fallbackIndex: number): string {
  if (entry.id) return entry.id;
  return `${entry.edge_id}|${String(entry.ts)}|${entry.level}|${entry.msg}|${fallbackIndex}`;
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
  focusRequestId,
  onSelectTab,
  onCloseTab,
  onMinimize,
  onCloseAll,
}: LogsDrawerProps) {
  const [levelFilter, setLevelFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [isAtTop, setIsAtTop] = useState(true);
  const [displayedLogs, setDisplayedLogs] = useState<LogEntry[]>(logs);
  const [pendingLogs, setPendingLogs] = useState<LogEntry[] | null>(null);
  const [clearedKeysByEdge, setClearedKeysByEdge] = useState<
    Record<string, Set<string>>
  >({});
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "failed">(
    "idle"
  );

  const termBodyRef = useRef<HTMLDivElement | null>(null);
  const tabButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const prevTabRef = useRef<string>(activeTab);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (focusRequestId === 0) return;
    const btn = tabButtonRefs.current[activeTab];
    if (btn) {
      btn.focus();
    }
  }, [focusRequestId, activeTab]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const tabChanged = prevTabRef.current !== activeTab;
    prevTabRef.current = activeTab;

    if (tabChanged) {
      setDisplayedLogs(logs);
      setPendingLogs(null);
      setIsAtTop(true);
      if (termBodyRef.current) {
        termBodyRef.current.scrollTop = 0;
      }
      return;
    }

    if (isAtTop) {
      setDisplayedLogs(logs);
      setPendingLogs(null);
      return;
    }

    const currentKeys = new Set(displayedLogs.map((e, i) => entryKey(e, i)));
    const hasNew = logs.some((e, i) => !currentKeys.has(entryKey(e, i)));
    if (hasNew) {
      setPendingLogs(logs);
    }
  }, [logs, activeTab, isAtTop]);

  const pendingNewCount = useMemo(() => {
    if (!pendingLogs) return 0;
    const currentKeys = new Set(displayedLogs.map((e, i) => entryKey(e, i)));
    let count = 0;
    for (let i = 0; i < pendingLogs.length; i++) {
      if (!currentKeys.has(entryKey(pendingLogs[i], i))) {
        count += 1;
      }
    }
    return count;
  }, [pendingLogs, displayedLogs]);

  const clearedKeys = clearedKeysByEdge[activeTab];

  const filteredLogs = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return displayedLogs.filter((entry, idx) => {
      if (entry.edge_id !== activeTab) return false;
      if (clearedKeys && clearedKeys.has(entryKey(entry, idx))) return false;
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
  }, [displayedLogs, activeTab, clearedKeys, levelFilter, query]);

  const handleScroll = () => {
    const el = termBodyRef.current;
    if (!el) return;
    const atTop = el.scrollTop <= TOP_THRESHOLD_PX;
    setIsAtTop(atTop);
    if (atTop && pendingLogs) {
      setDisplayedLogs(pendingLogs);
      setPendingLogs(null);
    }
  };

  const handleShowNew = () => {
    if (pendingLogs) {
      setDisplayedLogs(pendingLogs);
      setPendingLogs(null);
    }
    setIsAtTop(true);
    if (termBodyRef.current) {
      termBodyRef.current.scrollTop = 0;
    }
  };

  const handleClearView = () => {
    const keys = new Set<string>(
      displayedLogs.map((entry, idx) => entryKey(entry, idx))
    );
    if (pendingLogs) {
      pendingLogs.forEach((entry, idx) => keys.add(entryKey(entry, idx)));
      setDisplayedLogs(pendingLogs);
      setPendingLogs(null);
    }
    setClearedKeysByEdge((prev) => ({ ...prev, [activeTab]: keys }));
  };

  const handleCopy = async () => {
    const lines = filteredLogs.map((entry) => {
      const time = formatLogTime(entry.ts);
      const lvl = entry.level ? entry.level.toUpperCase() : "INFO";
      const fieldsText = formatFields(entry.fields);
      return `[${time}] ${lvl} ${entry.edge_id} ${entry.msg}${fieldsText ? ` ${fieldsText}` : ""}`;
    });
    const text = lines.join("\n");

    try {
      if (!navigator.clipboard || typeof navigator.clipboard.writeText !== "function") {
        throw new Error("Clipboard unavailable");
      }
      await navigator.clipboard.writeText(text);
      setCopyStatus("copied");
    } catch {
      setCopyStatus("failed");
    }

    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopyStatus("idle");
    }, 1500);
  };

  const copyLabel =
    copyStatus === "copied"
      ? "Copied"
      : copyStatus === "failed"
        ? "Copy failed"
        : "Copy";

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
                    ref={(el) => {
                      tabButtonRefs.current[edgeId] = el;
                    }}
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
          <button
            type="button"
            className="term-btn"
            onClick={() => void handleCopy()}
            disabled={filteredLogs.length === 0}
          >
            {copyLabel}
          </button>
          <button
            type="button"
            className="term-btn"
            onClick={handleClearView}
            disabled={filteredLogs.length === 0}
          >
            Clear
          </button>
          <span className="term-count" aria-label="Visible log count">
            {filteredLogs.length}
          </span>
        </div>

        {error && (
          <div className="term-error" role="status">
            Cannot load /logs ({error}).
          </div>
        )}

        <div
          ref={termBodyRef}
          className="term-body"
          role="log"
          aria-live={isAtTop ? "polite" : "off"}
          onScroll={handleScroll}
        >
          {pendingNewCount > 0 && (
            <div className="term-new-bar">
              <button
                type="button"
                className="term-new-btn"
                onClick={handleShowNew}
              >
                Show {pendingNewCount} new{" "}
                {pendingNewCount === 1 ? "log" : "logs"}
              </button>
            </div>
          )}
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
            const rowKey = entryKey(entry, idx);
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
