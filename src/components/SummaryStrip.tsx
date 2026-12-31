import { QUEUE_OVERLOAD, type ControllerState } from "../types";
import { normalizeCpuPct } from "../utils";

interface SummaryStripProps {
  state: ControllerState | null;
}

export function SummaryStrip({ state }: SummaryStripProps) {
  if (state === null) {
    return (
      <section className="metrics" aria-label="Edge summary">
        <div className="metric">
          <div className="metric-label">Edges online</div>
          <div className="metric-value">--</div>
          <div className="metric-note">Waiting for first poll</div>
        </div>
        <div className="metric">
          <div className="metric-label">Average queue</div>
          <div className="metric-value">--</div>
          <div className="metric-note">Out of 100 requests</div>
        </div>
        <div className="metric">
          <div className="metric-label">Average CPU</div>
          <div className="metric-value">--</div>
          <div className="metric-note">Across reporting edges</div>
        </div>
        <div className="metric">
          <div className="metric-label">Overloaded</div>
          <div className="metric-value">--</div>
          <div className="metric-note">Queue above 80 requests</div>
        </div>
      </section>
    );
  }

  const ids = Object.keys(state);
  let aliveCount = 0;
  let reportedCount = 0;
  let totalQueue = 0;
  let totalCpuPct = 0;
  let overloadedCount = 0;

  for (const id of ids) {
    const entry = state[id];
    if (entry.alive) aliveCount += 1;
    if (entry.report) {
      reportedCount += 1;
      const queue = Number(entry.report.queue_len) || 0;
      const cpuPct = normalizeCpuPct(Number(entry.report.cpu_util) || 0);
      totalQueue += queue;
      totalCpuPct += cpuPct;
      if (queue > QUEUE_OVERLOAD) overloadedCount += 1;
    }
  }

  const avgQueue = reportedCount > 0 ? (totalQueue / reportedCount).toFixed(1) : "--";
  const avgCpu = reportedCount > 0 ? `${(totalCpuPct / reportedCount).toFixed(1)}%` : "--";
  const aliveNote = ids.length === 0 ? "No edges configured" : `${reportedCount} reporting telemetry`;

  return (
    <section className="metrics" aria-label="Edge summary">
      <div className="metric">
        <div className="metric-label">Edges online</div>
        <div className="metric-value">
          {aliveCount} / {ids.length}
        </div>
        <div className="metric-note">{aliveNote}</div>
      </div>
      <div className="metric">
        <div className="metric-label">Average queue</div>
        <div className="metric-value">{avgQueue}</div>
        <div className="metric-note">Out of 100 requests</div>
      </div>
      <div className="metric">
        <div className="metric-label">Average CPU</div>
        <div className="metric-value">{avgCpu}</div>
        <div className="metric-note">Across reporting edges</div>
      </div>
      <div className="metric">
        <div className="metric-label">Overloaded</div>
        <div className={overloadedCount > 0 ? "metric-value danger" : "metric-value"}>
          {overloadedCount}
        </div>
        <div className="metric-note">Queue above 80 requests</div>
      </div>
    </section>
  );
}
