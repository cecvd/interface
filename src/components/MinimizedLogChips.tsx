import type { LogEntry } from "../types";

interface MinimizedLogChipsProps {
  openTabs: string[];
  rowOffsets: Record<string, number>;
  countsByEdge: Record<string, number>;
  latestByEdge: Record<string, LogEntry | null>;
  onMaximize: (edgeId: string) => void;
  onCloseTab: (edgeId: string) => void;
}

function chipLevelKey(level?: string): string {
  switch ((level ?? "").toUpperCase()) {
    case "ERROR":
      return "error";
    case "WARN":
    case "WARNING":
      return "warn";
    case "DEBUG":
      return "debug";
    case "INFO":
      return "info";
    default:
      return "none";
  }
}

export function MinimizedLogChips({
  openTabs,
  rowOffsets,
  countsByEdge,
  latestByEdge,
  onMaximize,
  onCloseTab,
}: MinimizedLogChipsProps) {
  if (openTabs.length === 0) return null;

  return (
    <div className="min-chips" aria-label="Minimized node logs">
      {openTabs.map((edgeId) => {
        const count = countsByEdge[edgeId] ?? 0;
        const latest = latestByEdge[edgeId] ?? null;
        const lvlKey = latest ? chipLevelKey(latest.level) : "none";
        const lvlLabel = latest?.level ? latest.level.toUpperCase() : "";
        const preview = latest ? latest.msg : "No logs yet";
        const top = rowOffsets[edgeId];
        const hasPos = typeof top === "number";

        return (
          <div
            key={edgeId}
            className={
              hasPos
                ? `min-chip aligned level-${lvlKey}`
                : `min-chip level-${lvlKey}`
            }
            style={hasPos ? { top: `${top}px` } : undefined}
          >
            <button
              type="button"
              className="min-chip-open"
              onClick={() => onMaximize(edgeId)}
              title={
                latest
                  ? `${edgeId} (${lvlLabel}): ${latest.msg}`
                  : `Maximize ${edgeId} logs`
              }
            >
              <span className="min-chip-top">
                <span className={`min-chip-dot level-${lvlKey}`} aria-hidden="true" />
                <span className="min-chip-id">{edgeId}</span>
                {lvlLabel && (
                  <span className={`term-level ${lvlKey} min-chip-level`}>
                    {lvlLabel}
                  </span>
                )}
                <span className="min-chip-count">{count}</span>
              </span>
              <span className="min-chip-preview">{preview}</span>
            </button>
            <div className="min-chip-actions">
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
          </div>
        );
      })}
    </div>
  );
}
