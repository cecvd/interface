import type { LogEntry } from "../types";

interface MinimizedLogChipsProps {
  openTabs: string[];
  rowOffsets: Record<string, number>;
  logs: LogEntry[];
  onMaximize: (edgeId: string) => void;
  onCloseTab: (edgeId: string) => void;
}

export function MinimizedLogChips({
  openTabs,
  rowOffsets,
  logs,
  onMaximize,
  onCloseTab,
}: MinimizedLogChipsProps) {
  if (openTabs.length === 0) return null;

  return (
    <div className="min-chips" aria-label="Minimized node logs">
      {openTabs.map((edgeId) => {
        const count = logs.filter((entry) => entry.edge_id === edgeId).length;
        const top = rowOffsets[edgeId];
        const hasPos = typeof top === "number";

        return (
          <div
            key={edgeId}
            className={hasPos ? "min-chip aligned" : "min-chip"}
            style={hasPos ? { top: `${top}px` } : undefined}
          >
            <button
              type="button"
              className="min-chip-open"
              onClick={() => onMaximize(edgeId)}
              title={`Maximize ${edgeId} logs`}
            >
              <span className="min-chip-dot" aria-hidden="true" />
              <span className="min-chip-id">{edgeId}</span>
              <span className="min-chip-count">{count}</span>
            </button>
            <button
              type="button"
              className="min-chip-btn"
              aria-label={`Maximize ${edgeId} logs`}
              title="Maximize"
              onClick={() => onMaximize(edgeId)}
            >
              □
            </button>
            <button
              type="button"
              className="min-chip-btn"
              aria-label={`Close ${edgeId} logs`}
              title="Close"
              onClick={() => onCloseTab(edgeId)}
            >
              ×
            </button>
          </div>
        );
      })}
    </div>
  );
}
