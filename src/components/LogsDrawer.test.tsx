import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { LogsDrawer } from "./LogsDrawer";
import type { LogEntry } from "../types";

const baseLogs: LogEntry[] = [
  {
    id: "l-2",
    edge_id: "edge1",
    level: "WARN",
    msg: "queue overloaded",
    ts: 1735634010,
    fields: { queue_len: 90 },
  },
  {
    id: "l-1",
    edge_id: "edge1",
    level: "INFO",
    msg: "edge status updated",
    ts: 1735634000,
    fields: { alive: true },
  },
];

describe("LogsDrawer", () => {
  it("handles tab switching, closing, minimizing, and focusing", () => {
    const onSelectTab = vi.fn();
    const onCloseTab = vi.fn();
    const onMinimize = vi.fn();
    const onCloseAll = vi.fn();

    render(
      <LogsDrawer
        openTabs={["edge1", "edge2"]}
        activeTab="edge1"
        logs={baseLogs}
        loaded
        error={null}
        focusRequestId={1}
        onSelectTab={onSelectTab}
        onCloseTab={onCloseTab}
        onMinimize={onMinimize}
        onCloseAll={onCloseAll}
      />
    );

    expect(screen.getByRole("tab", { name: "edge1" })).toHaveFocus();

    fireEvent.click(screen.getByRole("tab", { name: "edge2" }));
    expect(onSelectTab).toHaveBeenCalledWith("edge2");

    fireEvent.click(screen.getByRole("button", { name: "Close edge2 logs" }));
    expect(onCloseTab).toHaveBeenCalledWith("edge2");

    fireEvent.click(screen.getByRole("button", { name: "Minimize logs" }));
    expect(onMinimize).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Close logs panel" }));
    expect(onCloseAll).toHaveBeenCalledTimes(1);
  });

  it("filters logs by level and search query", () => {
    render(
      <LogsDrawer
        openTabs={["edge1"]}
        activeTab="edge1"
        logs={baseLogs}
        loaded
        error={null}
        focusRequestId={0}
        onSelectTab={vi.fn()}
        onCloseTab={vi.fn()}
        onMinimize={vi.fn()}
        onCloseAll={vi.fn()}
      />
    );

    expect(screen.getByText("queue overloaded")).toBeInTheDocument();
    expect(screen.getByText("edge status updated")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Filter log level"), {
      target: { value: "WARN" },
    });
    expect(screen.getByText("queue overloaded")).toBeInTheDocument();
    expect(screen.queryByText("edge status updated")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Search node logs"), {
      target: { value: "missing-text" },
    });
    expect(screen.queryByText("queue overloaded")).not.toBeInTheDocument();
    expect(
      screen.getByText("No logs for edge1 matching the active filters.")
    ).toBeInTheDocument();
  });

  it("buffers incoming logs when scrolled down and shows them on click", () => {
    const { rerender } = render(
      <LogsDrawer
        openTabs={["edge1"]}
        activeTab="edge1"
        logs={baseLogs}
        loaded
        error={null}
        focusRequestId={0}
        onSelectTab={vi.fn()}
        onCloseTab={vi.fn()}
        onMinimize={vi.fn()}
        onCloseAll={vi.fn()}
      />
    );

    const logBody = screen.getByRole("log");
    Object.defineProperty(logBody, "scrollTop", {
      value: 120,
      writable: true,
      configurable: true,
    });
    fireEvent.scroll(logBody);

    const updatedLogs: LogEntry[] = [
      {
        id: "l-3",
        edge_id: "edge1",
        level: "ERROR",
        msg: "chunk deadline missed",
        ts: 1735634020,
      },
      ...baseLogs,
    ];

    rerender(
      <LogsDrawer
        openTabs={["edge1"]}
        activeTab="edge1"
        logs={updatedLogs}
        loaded
        error={null}
        focusRequestId={0}
        onSelectTab={vi.fn()}
        onCloseTab={vi.fn()}
        onMinimize={vi.fn()}
        onCloseAll={vi.fn()}
      />
    );

    expect(screen.queryByText("chunk deadline missed")).not.toBeInTheDocument();
    const showBtn = screen.getByRole("button", { name: "Show 1 new log" });
    fireEvent.click(showBtn);

    expect(screen.getByText("chunk deadline missed")).toBeInTheDocument();
    expect(logBody.scrollTop).toBe(0);
  });

  it("supports Copy and Clear view without mutating input logs", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    const { rerender } = render(
      <LogsDrawer
        openTabs={["edge1"]}
        activeTab="edge1"
        logs={baseLogs}
        loaded
        error={null}
        focusRequestId={0}
        onSelectTab={vi.fn()}
        onCloseTab={vi.fn()}
        onMinimize={vi.fn()}
        onCloseAll={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText.mock.calls[0][0]).toContain("queue overloaded");
    expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.queryByText("queue overloaded")).not.toBeInTheDocument();

    rerender(
      <LogsDrawer
        openTabs={["edge1"]}
        activeTab="edge1"
        logs={[
          {
            id: "l-4",
            edge_id: "edge1",
            level: "INFO",
            msg: "fresh after clear",
            ts: 1735634030,
          },
          ...baseLogs,
        ]}
        loaded
        error={null}
        focusRequestId={0}
        onSelectTab={vi.fn()}
        onCloseTab={vi.fn()}
        onMinimize={vi.fn()}
        onCloseAll={vi.fn()}
      />
    );

    expect(screen.getByText("fresh after clear")).toBeInTheDocument();
    expect(screen.queryByText("queue overloaded")).not.toBeInTheDocument();
  });
});
