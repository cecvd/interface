import { EdgeTable } from "./components/EdgeTable";
import { SummaryStrip } from "./components/SummaryStrip";
import { useEdgeState } from "./hooks/useEdgeState";

export function App() {
  const { state, error, lastSuccessTime, paused, togglePaused, refresh } =
    useEdgeState();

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
            every 1 second.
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
          <button className="btn" type="button" onClick={refresh}>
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
      <EdgeTable state={state} stale={error !== null} />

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
