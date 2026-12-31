import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useEdgeLogs } from "./useEdgeLogs";

describe("useEdgeLogs", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("polls /logs scoped to activeTab when panel is open", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => [
        {
          id: "log-1",
          edge_id: "edge2",
          level: "WARN",
          msg: "queue overloaded",
          ts: 1735634000,
        },
      ],
    } as Response);

    const { result } = renderHook(() =>
      useEdgeLogs({
        panelMode: "open",
        activeTab: "edge2",
        openTabs: ["edge1", "edge2"],
        paused: true,
      })
    );

    await waitFor(() => expect(result.current.loaded).toBe(true));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("/logs?edge_id=edge2&limit=200");
    expect(result.current.logs).toHaveLength(1);
    expect(result.current.countsByEdge.edge2).toBe(1);
  });

  it("aborts in-flight requests on unmount and skips fetching when closed", () => {
    let capturedSignal: AbortSignal | undefined;
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation((_url, init) => {
      capturedSignal = init?.signal as AbortSignal | undefined;
      return new Promise(() => {});
    });

    const { unmount: unmountClosed } = renderHook(() =>
      useEdgeLogs({
        panelMode: "closed",
        activeTab: null,
        openTabs: [],
        paused: false,
      })
    );
    expect(fetchMock).not.toHaveBeenCalled();
    unmountClosed();

    const { unmount } = renderHook(() =>
      useEdgeLogs({
        panelMode: "open",
        activeTab: "edge1",
        openTabs: ["edge1"],
        paused: false,
      })
    );
    expect(capturedSignal).toBeDefined();
    expect(capturedSignal?.aborted).toBe(false);

    unmount();
    expect(capturedSignal?.aborted).toBe(true);
  });

  it("fetches per-edge logs when minimized to keep counts isolated", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const u = String(url);
      if (u.includes("edge_id=edge1")) {
        return {
          ok: true,
          json: async () => [
            { id: "a", edge_id: "edge1", level: "INFO", msg: "one", ts: 1 },
            { id: "b", edge_id: "edge1", level: "INFO", msg: "two", ts: 2 },
          ],
        } as Response;
      }
      return {
        ok: true,
        json: async () => [
          { id: "c", edge_id: "edge3", level: "WARN", msg: "three", ts: 3 },
        ],
      } as Response;
    });

    const { result } = renderHook(() =>
      useEdgeLogs({
        panelMode: "minimized",
        activeTab: "edge1",
        openTabs: ["edge1", "edge3"],
        paused: true,
      })
    );

    await waitFor(() => expect(result.current.countsByEdge.edge3).toBe(1));
    expect(result.current.countsByEdge.edge1).toBe(2);
    expect(fetchMock).toHaveBeenCalledWith(
      "/logs?edge_id=edge1&limit=200",
      expect.any(Object)
    );
    expect(fetchMock).toHaveBeenCalledWith(
      "/logs?edge_id=edge3&limit=200",
      expect.any(Object)
    );
  });
});
