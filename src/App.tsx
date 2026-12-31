import { useCallback, useState } from "react";
import { EdgeTable, type LogPanelMode } from "./components/EdgeTable";
import { LogsDrawer } from "./components/LogsDrawer";
import { MinimizedLogChips } from "./components/MinimizedLogChips";
import { SummaryStrip } from "./components/SummaryStrip";
import { useEdgeLogs } from "./hooks/useEdgeLogs";
import { useEdgeState } from "./hooks/useEdgeState";

export function App() {
  const [promptEdge, setPromptEdge] = useState<string | null>(null);
  const [openTabs, setOpenTabs] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<string | null>(null);
  const [panelMode, setPanelMode] = useState<LogPanelMode>("closed");
  const [rowOffsets, setRowOffsets] = useState<Record<string, number>>({});
  const [focusRequestId, setFocusRequestId] = useState(0);

  const { state, error, lastSuccessTime, paused, togglePaused, refresh } =
    useEdgeState();
  const {
    logs,
    countsByEdge,
    loaded: logsLoaded,
    error: logsError,
    refreshLogs,
  } = useEdgeLogs({
    panelMode,
    activeTab,
    openTabs,
    paused,
  });

  const handleOpenLogs = useCallback((edgeId: string) => {
    setOpenTabs((prev) => (prev.includes(edgeId) ? prev : [...prev, edgeId]));
    setActiveTab(edgeId);
    setPanelMode("open");
    setPromptEdge(null);
    setFocusRequestId((n) => n + 1);
  }, []);

  const handleCloseTab = useCallback((edgeId: string) => {
    setOpenTabs((prev) => {
      const next = prev.filter((id) => id !== edgeId);
      setActiveTab((current) => {
        if (current !== edgeId) return current;
        return next.length > 0 ? next[next.length - 1] : null;
      });
      if (next.length === 0) {
        setPanelMode("closed");
      }
      return next;
    });
  }, []);

  const handleMinimize = useCallback(() => {
    setPanelMode("minimized");
  }, []);

  const handleCloseAll = useCallback(() => {
    setOpenTabs([]);
    setActiveTab(null);
    setPanelMode("closed");
  }, []);

  const handleMaximize = useCallback((edgeId: string) => {
    setActiveTab(edgeId);
    setPanelMode("open");
    setFocusRequestId((n) => n + 1);
  }, []);

  const handleRefresh = () => {
    refresh();
    if (openTabs.length > 0) {
      refreshLogs();
    }
  };

  const isExpanded = panelMode === "open" && activeTab !== null;
  const hasMinimized = panelMode === "minimized" && openTabs.length > 0;

  const shellClass = isExpanded
    ? "shell shell-wide"
    : hasMinimized
      ? "shell shell-with-chips"
      : "shell";

  const connClass = error
    ? "conn-pill error"
    : paused
      ? "conn-pill paused"
      : state
        ? "conn-pill live"
        : "conn-pill";
  const connLabel = error
    ? "Unreachable"
    : paused
      ? "Paused"
      : state
        ? "Live"
        : "Connecting";

  return (
    <main className={shellClass}>
      <header className="masthead">
        <div>
          <h1>Edge node status</h1>
          <p className="subtitle">
            Read-only view of the controller state. Polls <code>GET /state</code>{" "}
            every 1 second. Click a node to open its logs.
          </p>
        </div>
        <div className="controls">
          <div className={connClass} role="status" aria-live="polite">
            <span className="conn-dot" aria-hidden="true" />
            <span>{connLabel}</span>
          </div>
          <button
            className="btn"
            type="button"
            aria-pressed={paused}
            onClick={togglePaused}
          >
            {paused ? "Resume" : "Pause"}
          </button>
          <button className="btn" type="button" onClick={handleRefresh}>
            Refresh
          </button>
        </div>
      </header>

      {error && (
        <div className="alert" role="alert">
          Cannot reach /state ({error}). Retrying every second.
          {lastSuccessTime ? ` Showing data from ${lastSuccessTime}.` : ""}
        </div>
      )}

      <SummaryStrip state={state} />

      <div className={isExpanded ? "workspace with-logs" : "workspace"}>
        <div className="workspace-nodes">
          <EdgeTable
            state={state}
            stale={error !== null}
            promptEdge={promptEdge}
            openTabs={openTabs}
            activeTab={activeTab}
            panelMode={panelMode}
            onTogglePrompt={setPromptEdge}
            onOpenLogs={handleOpenLogs}
            onRowOffsetsChange={setRowOffsets}
          />
          {hasMinimized && (
            <MinimizedLogChips
              openTabs={openTabs}
              rowOffsets={rowOffsets}
              countsByEdge={countsByEdge}
              onMaximize={handleMaximize}
              onCloseTab={handleCloseTab}
            />
          )}
        </div>

        {isExpanded && activeTab && (
          <LogsDrawer
            openTabs={openTabs}
            activeTab={activeTab}
            logs={logs}
            loaded={logsLoaded}
            error={logsError}
            focusRequestId={focusRequestId}
            onSelectTab={setActiveTab}
            onCloseTab={handleCloseTab}
            onMinimize={handleMinimize}
            onCloseAll={handleCloseAll}
          />
        )}
      </div>

      <footer className="legend">
        <div className="legend-items">
          <span>
            <span className="legend-swatch swatch-normal" />
            Normal
          </span>
          <span>
            <span className="legend-swatch swatch-busy" />
            Busy (queue 61 to 80, CPU 66% to 85%)
          </span>
          <span>
            <span className="legend-swatch swatch-overloaded" />
            Overloaded (queue above 80 or CPU above 85%)
          </span>
        </div>
        <span>Last poll: {lastSuccessTime || "none"}</span>
      </footer>
    </main>
  );
}
