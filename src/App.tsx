import { useMemo, useState } from "react";
import { EdgeTable } from "./components/EdgeTable";
import { LogsPanel } from "./components/LogsPanel";
import { SummaryStrip } from "./components/SummaryStrip";
import { useEdgeLogs } from "./hooks/useEdgeLogs";
import { useEdgeState } from "./hooks/useEdgeState";

export function App() {
  const [selectedEdge, setSelectedEdge] = useState("all");
  const [selectedLevel, setSelectedLevel] = useState("all");
  const [query, setQuery] = useState("");

  const { state, error, lastSuccessTime, paused, togglePaused, refresh } =
    useEdgeState();
  const {
    logs,
    loaded: logsLoaded,
    error: logsError,
    refreshLogs,
  } = useEdgeLogs({
    selectedEdge,
    selectedLevel,
    paused,
  });

  const edgeIds = useMemo(() => {
    const set = new Set<string>();
    if (state) {
      for (const id of Object.keys(state)) set.add(id);
    }
    for (const entry of logs) {
      if (entry.edge_id) set.add(entry.edge_id);
    }
    return Array.from(set).sort();
  }, [state, logs]);

  const handleRefresh = () => {
    refresh();
    refreshLogs();
  };

  const handleClearFilters = () => {
    setSelectedEdge("all");
    setSelectedLevel("all");
    setQuery("");
  };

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
    <main className="shell">
      <header className="masthead">
        <div>
          <h1>Edge node status</h1>
          <p className="subtitle">
            Read-only view of the controller state. Polls <code>GET /state</code>{" "}
            and <code>GET /logs</code> every 1 second.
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
      <EdgeTable
        state={state}
        stale={error !== null}
        selectedEdge={selectedEdge}
        onSelectEdge={setSelectedEdge}
      />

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

      <LogsPanel
        logs={logs}
        loaded={logsLoaded}
        error={logsError}
        edgeIds={edgeIds}
        selectedEdge={selectedEdge}
        selectedLevel={selectedLevel}
        query={query}
        onSelectEdge={setSelectedEdge}
        onSelectLevel={setSelectedLevel}
        onQueryChange={setQuery}
        onClearFilters={handleClearFilters}
      />
    </main>
  );
}
