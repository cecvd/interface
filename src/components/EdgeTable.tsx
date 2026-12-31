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

interface EdgeTableProps {
  state: ControllerState | null;
  stale: boolean;
  selectedEdge: string;
  onSelectEdge: (edgeId: string) => void;
}

export function EdgeTable({
  state,
  stale,
  selectedEdge,
  onSelectEdge,
}: EdgeTableProps) {
  const ids = state ? Object.keys(state).sort() : [];

  return (
    <section
      className={stale ? "panel stale" : "panel"}
      aria-label="Edge node table"
    >
      <table>
        <caption className="sr-only">
          Status, queue length, CPU utilization, load state, and last report time
          for each configured edge node. Select an edge ID to filter node logs.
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
              const isOverloaded = report !== null && queue > QUEUE_OVERLOAD;
              const isSelected = selectedEdge === id;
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
              const load = report
                ? classifyLoad(queue, cpuPct)
                : { key: "empty" as const, label: "No report" };
              const ts = report ? formatReportTime(report.ts) : null;

              const rowClasses = [
                isOverloaded ? "row-overloaded" : "",
                isSelected ? "row-selected" : "",
              ]
                .filter(Boolean)
                .join(" ");

              return (
                <tr key={id} className={rowClasses || undefined}>
                  <td>
                    <button
                      type="button"
                      className={isSelected ? "edge-select active" : "edge-select"}
                      aria-pressed={isSelected}
                      onClick={() => onSelectEdge(isSelected ? "all" : id)}
                    >
                      <span className="edge-name">{id}</span>
                      {entry.url && <span className="edge-url">{entry.url}</span>}
                    </button>
                  </td>
                  <td>
                    <span className={entry.alive ? "badge online" : "badge offline"}>
                      {entry.alive ? "Online" : "Offline"}
                    </span>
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
              );
            })}
        </tbody>
      </table>
    </section>
  );
}
