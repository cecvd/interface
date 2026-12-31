import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CrashReport } from "./CrashReport";
import type { LogEntry } from "../types";

const sampleLogs: LogEntry[] = [
  {
    id: "l-5",
    edge_id: "edge2",
    level: "INFO",
    msg: "node back online after restart",
    ts: 1735634020,
    fields: { restarts: 1 },
  },
  {
    id: "l-4",
    edge_id: "edge2",
    level: "WARN",
    msg: "node restarting",
    ts: 1735634014,
    fields: { attempt: 1 },
  },
  {
    id: "l-3",
    edge_id: "edge2",
    level: "ERROR",
    msg: "node crashed after overload",
    ts: 1735634008,
    fields: { reason: "oom_kill", queue_len: 98, cpu_util: 0.99 },
  },
  {
    id: "l-2",
    edge_id: "edge2",
    level: "WARN",
    msg: "queue overloaded",
    ts: 1735634000,
    fields: { queue_len: 96, threshold: 80 },
  },
  {
    id: "l-1",
    edge_id: "edge7",
    level: "ERROR",
    msg: "heartbeat timeout exceeded",
    ts: 1735633900,
    fields: { last_seen_sec: 120 },
  },
];

describe("CrashReport", () => {
  it("renders empty state when no crashes exist", () => {
    render(
      <CrashReport
        logs={[
          {
            id: "ok-1",
            edge_id: "edge4",
            level: "INFO",
            msg: "edge status updated",
            ts: 1735634000,
          },
        ]}
        state={null}
        loaded
        error={null}
        onOpenNodeLogs={vi.fn()}
      />
    );

    expect(screen.getByText("No crashes recorded.")).toBeInTheDocument();
  });

  it("groups crash incidents with metrics, logs, filter, and copy", async () => {
    const onOpenNodeLogs = vi.fn();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    render(
      <CrashReport
        logs={sampleLogs}
        state={null}
        loaded
        error={null}
        onOpenNodeLogs={onOpenNodeLogs}
      />
    );

    expect(screen.getByText("oom_kill")).toBeInTheDocument();
    expect(screen.getByText("98 / 100")).toBeInTheDocument();
    expect(screen.getByText("99.0%")).toBeInTheDocument();
    expect(screen.getAllByText("12s").length).toBeGreaterThan(0);
    expect(screen.getByText("Recovered")).toBeInTheDocument();
    expect(screen.getByText("Down")).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: "Copy report" })[0]);
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText.mock.calls[0][0]).toContain("Incident: edge2 (RECOVERED)");
    expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Node"), {
      target: { value: "edge7" },
    });
    expect(screen.queryByText("oom_kill")).not.toBeInTheDocument();
    expect(
      screen.getAllByText("heartbeat timeout exceeded").length
    ).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "Open logs" }));
    expect(onOpenNodeLogs).toHaveBeenCalledWith("edge7");
  });
});
