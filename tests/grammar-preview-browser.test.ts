// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { compile } from "@slopmissle/dsl";
import { lowerToUi } from "@slopmissle/ui";

const preview = vi.hoisted(() => ({ rendererDispose: vi.fn(), modelDispose: vi.fn(), mount: vi.fn() }));
vi.mock("@slopmissle/react-dom", () => ({ mountReactDomRenderer: (...args: unknown[]) => { preview.mount(...args); return { dispose: preview.rendererDispose }; } }));
vi.mock("@slopmissle/runtime", () => ({
  createRuntimeActionStateStore: () => ({ begin: () => ({ succeed() {} }) }),
  createRuntimeReactiveViewModel: () => ({ dispose: preview.modelDispose }),
}));

beforeEach(() => {
  vi.resetModules(); preview.mount.mockClear(); preview.rendererDispose.mockClear(); preview.modelDispose.mockClear();
  document.open(); document.write(readFileSync("apps/grammar-graph/preview.html", "utf8")); document.close();
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { callback(0); return 1; });
  HTMLElement.prototype.scrollIntoView = vi.fn();
});

describe("grammar preview browser protocol", () => {
  it("accepts only parent messages, validates payloads, mounts valid UI, selects nodes, and disposes on pagehide", async () => {
    const postMessage = vi.spyOn(window, "postMessage").mockImplementation(() => undefined);
    await import("../apps/grammar-graph/src/preview.js");
    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ source: "slopmissle-preview", kind: "connected" }), window.location.origin);

    window.dispatchEvent(new MessageEvent("message", { source: {} as Window, origin: window.location.origin, data: { protocol: 1, source: "slopmissle-editor", kind: "update" } }));
    expect(preview.mount).not.toHaveBeenCalled();
    for (const data of [null, 3, { protocol: 0, source: "slopmissle-editor" }, { protocol: 1, source: "other" }]) {
      window.dispatchEvent(new MessageEvent("message", { source: window, origin: window.location.origin, data }));
    }
    window.dispatchEvent(new MessageEvent("message", { source: window, origin: window.location.origin, data: { protocol: 1, source: "slopmissle-editor", kind: "update", ui: null, fixtures: {} } }));
    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ kind: "runtime-error" }), window.location.origin);
    const ui = lowerToUi(compile(readFileSync("examples/restaurant-sqlite/app.slop", "utf8")));
    window.dispatchEvent(new MessageEvent("message", { source: window, origin: window.location.origin, data: {
      protocol: 1, source: "slopmissle-editor", kind: "update", ui, fixtures: [],
    } }));
    window.dispatchEvent(new MessageEvent("message", { source: window, origin: window.location.origin, data: {
      protocol: 1, source: "slopmissle-editor", kind: "select", stableId: "ui.inbound",
    } }));
    window.dispatchEvent(new MessageEvent("message", { source: window, origin: window.location.origin, data: {
      protocol: 1, source: "slopmissle-editor", kind: "select",
    } }));
    const surfaceId = ui.surfaces.find((surface) => surface.kind === "view")!.id;
    window.dispatchEvent(new MessageEvent("message", { source: window, origin: window.location.origin, data: {
      protocol: 1, source: "slopmissle-editor", kind: "update", ui, surfaceId, fixtures: { data: { items: [] } }, state: "ready", mode: "light",
    } }));
    expect(preview.mount).toHaveBeenCalledOnce();
    const handlers = preview.mount.mock.calls[0]![3] as { dispatch(command: unknown): void; navigate(command: unknown): void };
    handlers.dispatch({ kind: "action", action: "Refresh", input: {} });
    handlers.dispatch({ kind: "action", action: "RefreshAgain", input: {} });
    handlers.navigate({ kind: "navigation", route: "/members" });
    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ kind: "action" }), window.location.origin);
    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ kind: "navigate" }), window.location.origin);
    const selected = document.createElement("button"); selected.dataset.slopmissleId = "ui.member"; document.getElementById("root")!.append(selected); selected.click();
    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ kind: "select", stableId: "ui.member" }), window.location.origin);

    const rootedUi = { ...ui, surfaces: ui.surfaces.map((surface) => surface.id === surfaceId ? {
      ...surface,
      roots: [
        { name: "propRoot", source: "prop" as const }, { name: "stateRoot", source: "state" as const },
        { name: "sessionRoot", source: "session" as const }, { name: "dataRoot", source: "data" as const },
      ],
    } : surface) };
    window.dispatchEvent(new MessageEvent("message", { source: window, origin: window.location.origin, data: {
      protocol: 1, source: "slopmissle-editor", kind: "update", ui: rootedUi, surfaceId,
      fixtures: { data: { items: [{ id: "representative" }] } }, state: "ready", mode: "unknown-mode",
    } }));
    expect(preview.mount).toHaveBeenCalledTimes(2);
    const surfaceName = ui.surfaces.find((surface) => surface.id === surfaceId)!.name;
    window.dispatchEvent(new MessageEvent("message", { source: window, origin: window.location.origin, data: {
      protocol: 1, source: "slopmissle-editor", kind: "update", ui, surfaceId: surfaceName,
      selectedId: "ui.selected", fixtures: { session: {} }, state: null, mode: null,
    } }));
    expect(preview.mount).toHaveBeenCalledTimes(3);
    window.dispatchEvent(new MessageEvent("message", { source: window, origin: window.location.origin, data: {
      protocol: 1, source: "slopmissle-editor", kind: "update", ui, surfaceId, fixtures: {}, state: "empty", mode: "light",
    } }));
    expect(preview.mount).toHaveBeenCalledTimes(4);
    preview.mount.mockImplementationOnce(() => { throw new Error("mount failed"); });
    window.dispatchEvent(new MessageEvent("message", { source: window, origin: window.location.origin, data: {
      protocol: 1, source: "slopmissle-editor", kind: "update", ui, surfaceId, fixtures: {}, state: "ready", mode: "light",
    } }));
    expect(document.querySelector(".boundary-error")?.textContent).toContain("mount failed");
    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ kind: "runtime-error", message: "mount failed" }), window.location.origin);
    preview.mount.mockImplementationOnce(() => { throw "string failure"; });
    window.dispatchEvent(new MessageEvent("message", { source: window, origin: window.location.origin, data: {
      protocol: 1, source: "slopmissle-editor", kind: "update", ui, surfaceId, fixtures: {}, state: "ready", mode: "light",
    } }));
    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ kind: "runtime-error", message: "string failure" }), window.location.origin);

    for (const state of ["loading", "error", "unauthorized"]) {
      window.dispatchEvent(new MessageEvent("message", { source: window, origin: window.location.origin, data: {
        protocol: 1, source: "slopmissle-editor", kind: "update", ui, surfaceId, fixtures: {}, state, mode: "missing-mode",
      } }));
      expect(document.querySelector(`.boundary-${state}`)).not.toBeNull();
    }
    window.dispatchEvent(new MessageEvent("message", { source: window, origin: window.location.origin, data: {
      protocol: 1, source: "slopmissle-editor", kind: "update", ui: { ...ui, surfaces: [] }, fixtures: {}, state: "ready", mode: "light",
    } }));
    expect(document.querySelector(".boundary-empty")).not.toBeNull();
    window.dispatchEvent(new MessageEvent("message", { source: window, origin: window.location.origin, data: {
      protocol: 1, source: "slopmissle-editor", kind: "update", ui: { ...ui, themes: [] }, surfaceId, fixtures: {}, state: "ready", mode: "light",
    } }));
    expect(document.querySelector(".boundary-error")?.textContent).toContain("design tokens");
    document.getElementById("root")!.click();
    window.dispatchEvent(new ErrorEvent("error", { message: "window failed" }));
    window.dispatchEvent(new PromiseRejectionEvent("unhandledrejection", { promise: Promise.resolve(), reason: "promise failed" }));
    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ kind: "runtime-error", message: "window failed" }), window.location.origin);
    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ kind: "runtime-error", message: "promise failed" }), window.location.origin);
    window.dispatchEvent(new PageTransitionEvent("pagehide"));
    expect(preview.rendererDispose).toHaveBeenCalled();
    expect(preview.modelDispose).toHaveBeenCalled();
  });
});
