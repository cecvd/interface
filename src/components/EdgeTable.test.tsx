import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { EdgeTable } from "./EdgeTable";
import type { ControllerState } from "../types";

const sampleState: ControllerState = {
  edge1: {
    url: "http://edge1:8001",
    alive: true,
    report: { edge_id: "edge1", queue_len: 90, cpu_util: 0.9, ts: 1735634000 },
  },
  edge2: {
    url: "http://edge2:8002",
    alive: true,
    report: { edge_id: "edge2", queue_len: 70, cpu_util: 0.72, ts: 1735634000 },
  },
  edge3: {
    url: "http://edge3:8003",
    alive: true,
    report: { edge_id: "edge3", queue_len: 20, cpu_util: 0.25, ts: 1735634000 },
  },
  edge4: {
    url: "http://edge4:8004",
    alive: false,
    report: null,
  },
};

describe("EdgeTable", () => {
  it("renders load badges and no-report state", () => {
    render(
      <EdgeTable
        state={sampleState}
        stale={false}
        promptEdge={null}
        openTabs={[]}
        activeTab={null}
        panelMode="closed"
        onTogglePrompt={vi.fn()}
        onOpenLogs={vi.fn()}
      />
    );

    expect(screen.getByText("Overloaded")).toBeInTheDocument();
    expect(screen.getByText("Busy")).toBeInTheDocument();
    expect(screen.getByText("Normal")).toBeInTheDocument();
    expect(screen.getByText("No report")).toBeInTheDocument();
    expect(screen.getByText("No report yet")).toBeInTheDocument();
    expect(screen.getByText("Offline")).toBeInTheDocument();
  });

  it("shows inline toolbar when prompted and dismisses on Escape", () => {
    const onTogglePrompt = vi.fn();
    const onOpenLogs = vi.fn();

    render(
      <EdgeTable
        state={sampleState}
        stale={false}
        promptEdge="edge1"
        openTabs={[]}
        activeTab={null}
        panelMode="closed"
        onTogglePrompt={onTogglePrompt}
        onOpenLogs={onOpenLogs}
      />
    );

    expect(screen.getByRole("toolbar", { name: "Actions for edge1" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "View logs" }));
    expect(onOpenLogs).toHaveBeenCalledWith("edge1");

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onTogglePrompt).toHaveBeenCalledWith(null);
  });

  it("opens logs in one click via direct Logs button or Shift+click", () => {
    const onTogglePrompt = vi.fn();
    const onOpenLogs = vi.fn();

    render(
      <EdgeTable
        state={sampleState}
        stale={false}
        promptEdge={null}
        openTabs={[]}
        activeTab={null}
        panelMode="closed"
        onTogglePrompt={onTogglePrompt}
        onOpenLogs={onOpenLogs}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Open logs for edge2" }));
    expect(onOpenLogs).toHaveBeenCalledWith("edge2");
    expect(onTogglePrompt).not.toHaveBeenCalled();

    const edge3Row = screen.getByText("edge3").closest("tr")!;
    fireEvent.click(edge3Row, { shiftKey: true });
    expect(onOpenLogs).toHaveBeenCalledWith("edge3");
  });

  it("shows Restore logs when tab is minimized", () => {
    render(
      <EdgeTable
        state={sampleState}
        stale={false}
        promptEdge="edge1"
        openTabs={["edge1"]}
        activeTab="edge1"
        panelMode="minimized"
        onTogglePrompt={vi.fn()}
        onOpenLogs={vi.fn()}
      />
    );

    expect(screen.getByRole("button", { name: "Restore logs" })).toBeInTheDocument();
  });

  it("renders crashed, restarting, and restart count states", () => {
    const lifecycleState: ControllerState = {
      edge1: {
        url: "http://edge1:8001",
        alive: false,
        phase: "crashed",
        restarts: 1,
        report: { edge_id: "edge1", queue_len: 97, cpu_util: 0.98, ts: 1735634000 },
      },
      edge2: {
        url: "http://edge2:8002",
        alive: false,
        phase: "restarting",
        restarts: 2,
        report: { edge_id: "edge2", queue_len: 0, cpu_util: 0.12, ts: 1735634005 },
      },
    };

    render(
      <EdgeTable
        state={lifecycleState}
        stale={false}
        promptEdge={null}
        openTabs={[]}
        activeTab={null}
        panelMode="closed"
        onTogglePrompt={vi.fn()}
        onOpenLogs={vi.fn()}
      />
    );

    expect(screen.getByText("Crashed")).toBeInTheDocument();
    expect(screen.getByText("Down")).toBeInTheDocument();
    expect(screen.getByText("Restarts: 1")).toBeInTheDocument();
    expect(screen.getByText("Restarting")).toBeInTheDocument();
    expect(screen.getByText("Recovering")).toBeInTheDocument();
    expect(screen.getByText("Restarts: 2")).toBeInTheDocument();
  });
});
