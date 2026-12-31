import { Fragment, useEffect, useRef } from "react";
import {
  CPU_BUSY,
  CPU_OVERLOAD,
  MAX_QUEUE,
  QUEUE_BUSY,
  QUEUE_OVERLOAD,
  type ControllerState,
} from "../types";
import { classifyLoad, formatReportTime, normalizeCpuPct } from "../utils";
import { Meter } from "./Meter";

export type LogPanelMode = "closed" | "open" | "minimized";

interface EdgeTableProps {
  state: ControllerState | null;
  stale: boolean;
  promptEdge: string | null;
  openTabs: string[];
  activeTab: string | null;
  panelMode: LogPanelMode;
  onTogglePrompt: (edgeId: string | null) => void;
  onOpenLogs: (edgeId: string) => void;
  onRowOffsetsChange?: (offsets: Record<string, number>) => void;
}

export function EdgeTable({
  state,
  stale,
  promptEdge,
  openTabs,
  activeTab,
  panelMode,
  onTogglePrompt,
  onOpenLogs,
  onRowOffsetsChange,
}: EdgeTableProps) {
  const ids = state ? Object.keys(state).sort() : [];
  const panelRef = useRef<HTMLElement | null>(null);
  const rowRefs = useRef<Record<string, HTMLTableRowElement | null>>({});

  useEffect(() => {
    if (!onRowOffsetsChange) return;
    const measure = () => {
      const container = panelRef.current;
      if (!container) return;
      const containerRect = container.getBoundingClientRect();
      const next: Record<string, number> = {};
      for (const id of ids) {
        const row = rowRefs.current[id];
        if (!row) continue;
        const rect = row.getBoundingClientRect();
        next[id] = rect.top - containerRect.top + rect.height / 2;
      }
      onRowOffsetsChange(next);
    };

    measure();
    window.addEventListener("resize", measure);
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && panelRef.current) {
      observer = new ResizeObserver(measure);
      observer.observe(panelRef.current);
    }
    return () => {
      window.removeEventListener("resize", measure);
      observer?.disconnect();
    };
  }, [ids.join(","), promptEdge, panelMode, onRowOffsetsChange]);

  useEffect(() => {
    if (!promptEdge) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onTogglePrompt(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [promptEdge, onTogglePrompt]);

  const handleRowClick = (
    event: React.MouseEvent<HTMLElement>,
    id: string,
    isPrompted: boolean
  ) => {
    if (event.shiftKey) {
      onOpenLogs(id);
      return;
    }
    onTogglePrompt(isPrompted ? null : id);
  };

  return (
    <section
      ref={panelRef}
      className={stale ? "panel stale" : "panel"}
      aria-label="Edge node table"
    >
      <table className={panelMode === "open" ? "edge-table compact" : "edge-table"}>
        <caption className="sr-only">
          Status, queue length, CPU utilization, load state, and last report time
          for each configured edge node. Click a node to open its log toolbar or
          Shift+click to open logs directly.
        </caption>
        <thead>
          <tr>
            <th scope="col">Edge</th>
            <th scope="col">Alive</th>
            <th scope="col">Queue length</th>
            <th scope="col">CPU utilization</th>
            <th scope="col">Load</th>
            <th scope="col">Last report</th>
          </tr>
        </thead>
        <tbody>
          {state === null && (
            <tr>
              <td colSpan={6} className="muted">
                Loading state from controller.
              </td>
            </tr>
          )}
          {state !== null && ids.length === 0 && (
            <tr>
              <td colSpan={6} className="muted">
                The controller returned zero configured edges.
              </td>
            </tr>
          )}
          {state !== null &&
            ids.map((id) => {
              const entry = state[id];
              const report = entry.report;
              const queue = report ? Number(report.queue_len) || 0 : 0;
              const cpuPct = report
                ? normalizeCpuPct(Number(report.cpu_util) || 0)
                : 0;
              const isCrashed = entry.phase === "crashed";
              const isRestarting = entry.phase === "restarting";
              const isOverloaded =
                !isCrashed &&
                !isRestarting &&
                report !== null &&
                queue > QUEUE_OVERLOAD;
              const isPrompted = promptEdge === id;
              const isLogged = openTabs.includes(id);
              const isActiveLog = panelMode === "open" && activeTab === id;

              const qLevel =
                queue > QUEUE_OVERLOAD
                  ? "danger"
                  : queue > QUEUE_BUSY
                    ? "warn"
                    : "";
              const cLevel =
                cpuPct > CPU_OVERLOAD
                  ? "danger"
                  : cpuPct > CPU_BUSY
                    ? "warn"
                    : "";
              const load = isCrashed
                ? { key: "overloaded" as const, label: "Down" }
                : isRestarting
                  ? { key: "busy" as const, label: "Recovering" }
                  : report
                    ? classifyLoad(queue, cpuPct)
                    : { key: "empty" as const, label: "No report" };
              const ts = report ? formatReportTime(report.ts) : null;

              const aliveBadgeClass = isCrashed
                ? "badge crashed"
                : isRestarting
                  ? "badge restarting"
                  : entry.alive
                    ? "badge online"
                    : "badge offline";
              const aliveBadgeLabel = isCrashed
                ? "Crashed"
                : isRestarting
                  ? "Restarting"
                  : entry.alive
                    ? "Online"
                    : "Offline";

              const rowClasses = [
                "edge-row",
                isCrashed ? "row-crashed" : "",
                isRestarting ? "row-restarting" : "",
                isOverloaded ? "row-overloaded" : "",
                isPrompted || isActiveLog ? "row-selected" : "",
              ]
                .filter(Boolean)
                .join(" ");

              const actionLabel =
                isLogged && panelMode === "minimized"
                  ? "Restore logs"
                  : isLogged && panelMode === "open"
                    ? "Show log tab"
                    : "View logs";

              return (
                <Fragment key={id}>
                  <tr
                    ref={(el) => {
                      rowRefs.current[id] = el;
                    }}
                    className={rowClasses}
                    onClick={(e) => handleRowClick(e, id, isPrompted)}
                  >
                    <td>
                      <div className="edge-cell">
                        <button
                          type="button"
                          className={
                            isPrompted || isActiveLog
                              ? "edge-select active"
                              : "edge-select"
                          }
                          aria-expanded={isPrompted}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRowClick(e, id, isPrompted);
                          }}
                        >
                          <span className="edge-name">{id}</span>
                          {entry.url && (
                            <span className="edge-url">{entry.url}</span>
                          )}
                          {typeof entry.restarts === "number" &&
                            entry.restarts > 0 && (
                              <span className="edge-meta">
                                Restarts: {entry.restarts}
                              </span>
                            )}
                        </button>
                        <button
                          type="button"
                          className="row-log-btn"
                          aria-label={`Open logs for ${id}`}
                          title={`Open logs for ${id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenLogs(id);
                          }}
                        >
                          Logs
                        </button>
                      </div>
                    </td>
                    <td>
                      <span className={aliveBadgeClass}>{aliveBadgeLabel}</span>
                    </td>
                    <td className={report ? undefined : "muted"}>
                      {report ? (
                        <Meter
                          pct={(queue / MAX_QUEUE) * 100}
                          label={`${queue} / ${MAX_QUEUE}`}
                          level={qLevel}
                          hasThreshold
                        />
                      ) : (
                        "None"
                      )}
                    </td>
                    <td className={report ? undefined : "muted"}>
                      {report ? (
                        <Meter
                          pct={cpuPct}
                          label={`${cpuPct.toFixed(1)}%`}
                          level={cLevel}
                        />
                      ) : (
                        "None"
                      )}
                    </td>
                    <td>
                      <span className={`state-tag ${load.key}`}>{load.label}</span>
                    </td>
                    <td className={report ? undefined : "muted"}>
                      {ts ? (
                        <>
                          <span className="time-abs">{ts.abs}</span>
                          {ts.rel && <span className="time-rel">{ts.rel}</span>}
                        </>
                      ) : (
                        "No report yet"
                      )}
                    </td>
                  </tr>
                  {isPrompted && (
                    <tr className="node-toolbar-row">
                      <td colSpan={6}>
                        <div
                          className="node-toolbar"
                          role="toolbar"
                          aria-label={`Actions for ${id}`}
                        >
                          <span className="node-toolbar-text">
                            Open terminal logs for <strong>{id}</strong>?
                          </span>
                          <div className="node-toolbar-actions">
                            <button
                              type="button"
                              className="btn btn-primary"
                              onClick={() => onOpenLogs(id)}
                            >
                              {actionLabel}
                            </button>
                            <button
                              type="button"
                              className="btn"
                              onClick={() => onTogglePrompt(null)}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
        </tbody>
      </table>
    </section>
  );
}
