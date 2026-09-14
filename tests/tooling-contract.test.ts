import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { handleCompileRequest, handleEditRequest, handleWorkerMessage, matchesCompileResponse, parseCompileRequest, parseEditRequest } from "../apps/grammar-graph/src/compiler-protocol.js";
import { registerCompilerWorker } from "../apps/grammar-graph/src/compiler-worker.js";
import { createCompilerClient, SemanticEditClientError, type WorkerLike } from "../apps/grammar-graph/src/compiler-client.js";
import { disposeResources } from "../apps/grammar-graph/src/dispose-resources.js";
import { missingPayloadFields, numericPayloadFields, semanticEditKinds, semanticEditPayloadSchema, semanticPayloadFields } from "../apps/grammar-graph/src/semantic-edit-schema.js";
import { activateLanguageExtension } from "../apps/vscode/src/extension-runtime.js";
import { bootLanguageServer } from "../apps/vscode/src/server-runtime.js";

const restaurantSource = readFileSync("examples/restaurant-sqlite/app.slop", "utf8");

const editOperation = (overrides: Record<string, unknown> = {}) => ({
  operationId: "operation-1",
  kind: "updateProperty",
  targetStableId: "entity:Record",
  expectedSourceVersion: 0,
  payload: { path: "description", value: "Updated" },
  ...overrides,
});

describe("grammar graph compiler protocol", () => {
  it("registers the worker transport and returns protocol-safe responses", () => {
    let listener: ((event: MessageEvent) => void) | undefined;
    const posted: unknown[] = [];
    registerCompilerWorker({
      addEventListener: (_kind, callback) => { listener = callback as (event: MessageEvent) => void; },
      postMessage: (value) => posted.push(value),
    });
    listener?.(new MessageEvent("message", { data: { kind: "compile", requestId: -1 } }));
    expect(posted).toEqual([expect.objectContaining({ kind: "protocol-error" })]);
  });

  it("strictly validates untrusted worker requests and never throws from the boundary", () => {
    for (const input of [null, [], { kind: "other" }, { kind: "compile", requestId: -1, source: "", sourceVersion: 0 },
      { kind: "compile", requestId: 1, source: "", sourceVersion: 0, extra: true }, Object.create({ kind: "compile" })]) {
      expect(handleCompileRequest(input)).toMatchObject({ kind: "protocol-error", diagnostics: [{ code: "INVALID_COMPILE_REQUEST" }] });
    }
    const hostile = new Proxy({}, { getPrototypeOf() { throw new Error("hostile prototype"); } });
    expect(handleCompileRequest(hostile)).toMatchObject({ kind: "protocol-error" });
    expect(handleWorkerMessage(hostile)).toMatchObject({ kind: "protocol-error" });
    expect(() => parseCompileRequest({ kind: "compile", requestId: Number.MAX_SAFE_INTEGER + 1, source: "", sourceVersion: 0 })).toThrow("safe integer");
    for (const invalid of [
      { kind: "compile", requestId: 1.5, source: "", sourceVersion: 0 },
      { kind: "compile", requestId: 1, source: 3, sourceVersion: 0 },
      { kind: "compile", requestId: 1, source: "", sourceVersion: -1 },
      { kind: "compile", requestId: 1, source: "", sourceVersion: 0, purpose: "other" },
    ]) expect(() => parseCompileRequest(invalid)).toThrow();
    const nullPrototype = Object.assign(Object.create(null), { kind: "compile", requestId: 1, source: "app Empty", sourceVersion: 0 });
    expect(parseCompileRequest(nullPrototype).purpose).toBeUndefined();
    for (const invalid of [
      { kind: "edit", requestId: 1, source: "", sourceVersion: 0, operations: [] },
      { kind: "edit", requestId: 1, source: 2, sourceVersion: 0, operations: [editOperation()] },
      { kind: "compile", requestId: 1, source: "", sourceVersion: 0, operations: [editOperation()] },
    ]) expect(() => parseEditRequest(invalid)).toThrow();
    expect(parseEditRequest({ kind: "edit", requestId: 4, source: "app A", sourceVersion: 2, operations: [editOperation()] }).operations).toHaveLength(1);
  });

  it("returns the workspace model with diagnostics, and the compiled IR without them", () => {
    const broken = handleCompileRequest({ kind: "compile", requestId: 7, sourceVersion: 3, purpose: "proposal", source: "app Broken\nentity Record {" });
    expect(broken).toMatchObject({ kind: "compiled", requestId: 7, sourceVersion: 3, purpose: "proposal" });
    expect(broken.kind === "compiled" && broken.model.declarations.map((declaration) => declaration.name)).toEqual(expect.arrayContaining(["Record"]));
    expect(broken.kind === "compiled" && broken.application).toBeUndefined();
    expect(broken.diagnostics.length).toBeGreaterThan(0);

    const valid = handleCompileRequest({ kind: "compile", requestId: 8, sourceVersion: 4, source: restaurantSource });
    expect(valid).toMatchObject({ kind: "compiled", requestId: 8, sourceVersion: 4, diagnostics: [] });
    if (valid.kind !== "compiled") throw new Error("expected a compile response");
    expect(valid.ui?.surfaces.length).toBeGreaterThan(0);
    expect(valid.application).toBeDefined();
    expect(valid.model.targets.length).toBeGreaterThan(0);
    expect(valid.targets.map((target) => target.name)).toEqual(valid.model.targets.map((target) => target.name));
    expect(matchesCompileResponse(valid, { requestId: 8, sourceVersion: 4, purpose: "editor" })).toBe(true);
    expect(matchesCompileResponse(valid, { requestId: 9, sourceVersion: 4, purpose: "editor" })).toBe(false);
    expect(matchesCompileResponse(valid, { requestId: 8, sourceVersion: 5, purpose: "editor" })).toBe(false);
    expect(matchesCompileResponse(valid, { requestId: 8, sourceVersion: 4, purpose: "proposal" })).toBe(false);
  });

  it("applies semantic edit batches atomically and reports typed failures", () => {
    const source = 'app Ops\ncomponent Card identity "component.card" {\n  stack vertical identity "ui.card.root" gap 8 {\n    text "Hello" identity "ui.card.title"\n  }\n}\n';
    const applied = handleEditRequest({
      kind: "edit", requestId: 1, source, sourceVersion: 0,
      operations: [{ operationId: "a", kind: "setRenderProperty", targetStableId: "ui.card.root", expectedSourceVersion: 0, payload: { property: "gap", value: 16 } }],
    });
    expect(applied.kind === "edited" && applied.result?.source).toContain("gap 16");

    const duplicate = handleEditRequest({
      kind: "edit", requestId: 2, source, sourceVersion: 0,
      operations: [
        { operationId: "a", kind: "setRenderProperty", targetStableId: "ui.card.root", expectedSourceVersion: 0, payload: { property: "gap", value: 4 } },
        { operationId: "a", kind: "setRenderProperty", targetStableId: "ui.card.root", expectedSourceVersion: 0, payload: { property: "gap", value: 5 } },
      ],
    });
    expect(duplicate).toMatchObject({ kind: "edited", error: { code: "INVALID_OPERATION" } });

    const stale = handleEditRequest({
      kind: "edit", requestId: 3, source, sourceVersion: 2,
      operations: [{ operationId: "a", kind: "setRenderProperty", targetStableId: "ui.card.root", expectedSourceVersion: 0, payload: { property: "gap", value: 4 } }],
    });
    expect(stale).toMatchObject({ kind: "edited", error: { code: "STALE_VERSION" } });

    const styleless = handleEditRequest({
      kind: "edit", requestId: 4, source, sourceVersion: 0,
      operations: [{ operationId: "a", kind: "setRenderProperty", targetStableId: "ui.card.title", expectedSourceVersion: 0, payload: { property: "emphasis", value: "high" } }],
    });
    expect(styleless).toMatchObject({ kind: "edited", error: { code: "INVALID_PAYLOAD" } });
    expect(handleWorkerMessage({ kind: "edit", requestId: 5, source, sourceVersion: 0, operations: 1 })).toMatchObject({ kind: "protocol-error" });
  });

  it("correlates client requests and rejects stale or failed worker responses", async () => {
    const posted: unknown[] = [];
    let listener: ((event: MessageEvent) => void) | undefined;
    const terminate = vi.fn();
    const worker: WorkerLike = {
      postMessage: (value) => { posted.push(value); listener?.(new MessageEvent("message", { data: handleWorkerMessage(value) })); },
      addEventListener: (_kind, callback) => { listener = callback; },
      terminate,
    };
    const protocolErrors: string[] = [];
    const client = createCompilerClient(worker, (message) => protocolErrors.push(message));
    const compiled = await client.compile("app Tiny\n", 0, "editor");
    expect(compiled.purpose).toBe("editor");
    expect(client.pending).toBe(0);
    await expect(client.edit('app Tiny\ncomponent Card { text "x" identity "ui.x" }\n', 0, [
      { operationId: "missing", kind: "renameDeclaration", targetStableId: "component:Nope", expectedSourceVersion: 0, payload: { name: "Other" } },
    ])).rejects.toBeInstanceOf(SemanticEditClientError);
    listener?.(new MessageEvent("message", { data: { kind: "protocol-error", requestId: -1, diagnostics: [{ code: "INVALID_COMPILE_REQUEST", message: "bad" }] } }));
    expect(protocolErrors).toEqual(["bad"]);
    listener?.(new MessageEvent("message", { data: null }));
    client.dispose();
    expect(terminate).toHaveBeenCalledOnce();
  });

  it("exposes exactly the 22 semantic edit kinds with their payload requirements", () => {
    expect(semanticEditKinds).toHaveLength(22);
    expect(Object.keys(semanticEditPayloadSchema)).toEqual(semanticEditKinds);
    expect(semanticEditKinds).toEqual(expect.arrayContaining(["setRenderProperty", "insertRenderNode", "deleteRenderNode", "reorderRenderNode"]));
    expect(missingPayloadFields("setRenderProperty", {})).toEqual(["property"]);
    expect(missingPayloadFields("setRenderProperty", { property: "emphasis" })).toEqual([]);
    expect(missingPayloadFields("moveToSlot", {})).toEqual(["slot or beforeStableId"]);
    expect(missingPayloadFields("moveToSlot", { slot: "content" })).toEqual([]);
    expect(missingPayloadFields("deleteRenderNode", {})).toEqual([]);
    expect(missingPayloadFields("reorderRenderNode", { index: 0 })).toEqual([]);
    for (const fields of Object.values(semanticEditPayloadSchema)) {
      for (const field of fields) expect(semanticPayloadFields).toContain(field);
    }
    expect(numericPayloadFields).toEqual(["index"]);
  });

  it("exhausts cleanup with first-error precedence", () => {
    const first = new Error("renderer cleanup");
    const second = vi.fn(() => { throw new Error("model cleanup"); });
    const final = vi.fn();
    expect(() => disposeResources([undefined, () => { throw first; }, second], final)).toThrow(first);
    expect(second).toHaveBeenCalledOnce();
    expect(final).toHaveBeenCalledOnce();
  });
});

describe("VS Code entrypoint wiring", () => {
  it("constructs the exact IPC server and Slopmissle document client contract", async () => {
    const start = vi.fn(async () => undefined);
    const stop = vi.fn(async () => undefined);
    const client = { start, stop };
    const createClient = vi.fn(() => client);
    const subscriptions: unknown[] = [];
    const { LanguageClientLifecycle } = await import("../apps/vscode/src/extension-lifecycle.js");
    const lifecycle = new LanguageClientLifecycle();
    await activateLanguageExtension(lifecycle, { transportIpc: "ipc", createClient }, {
      asAbsolutePath: (relative) => `/extension/${relative}`,
      subscriptions: { push: (value) => subscriptions.push(value) },
    });
    expect(createClient).toHaveBeenCalledWith(
      "slopmissleAppLanguageServer",
      "Slopmissle Language Server",
      {
        run: { module: "/extension/dist/server.cjs", transport: "ipc" },
        debug: { module: "/extension/dist/server.cjs", transport: "ipc", options: { execArgv: ["--nolazy", "--inspect=6009"] } },
      },
      { documentSelector: [{ scheme: "file", language: "slopmissle" }], synchronize: { fileEvents: [] } },
    );
    expect(start).toHaveBeenCalledOnce();
    expect(subscriptions).toEqual([client]);
    await lifecycle.deactivate();
    expect(stop).toHaveBeenCalledOnce();
  });

  it("boots the language server through its exact injected process boundary", () => {
    const connection = { dispose: vi.fn() };
    const shared = { workspace: "ready" };
    const createConnection = vi.fn(() => connection);
    const createServices = vi.fn(() => ({ shared }));
    const start = vi.fn();
    expect(bootLanguageServer({ createConnection, createServices, start })).toEqual({ connection, shared });
    expect(createConnection).toHaveBeenCalledOnce();
    expect(createServices).toHaveBeenCalledWith(connection);
    expect(start).toHaveBeenCalledWith(shared);
  });
});

describe("VS Code extension lifecycle", () => {
  it("replaces active clients, registers disposal, deactivates idempotently, and cleans failed starts", async () => {
    const { LanguageClientLifecycle } = await import("../apps/vscode/src/extension-lifecycle.js");
    const lifecycle = new LanguageClientLifecycle();
    const clients = Array.from({ length: 3 }, () => ({ start: vi.fn(async () => undefined), stop: vi.fn(async () => undefined) }));
    const registered: unknown[] = [];
    await lifecycle.activate(() => clients[0]!, (client) => registered.push(client));
    await lifecycle.activate(() => clients[1]!, (client) => registered.push(client));
    expect(clients[0]!.stop).toHaveBeenCalledOnce();
    expect(registered).toEqual([clients[0], clients[1]]);
    await lifecycle.deactivate();
    expect(clients[1]!.stop).toHaveBeenCalledOnce();
    await lifecycle.deactivate();
    clients[2]!.start.mockRejectedValueOnce(new Error("start failed"));
    await expect(lifecycle.activate(() => clients[2]!, (client) => registered.push(client))).rejects.toThrow("start failed");
    expect(clients[2]!.stop).toHaveBeenCalledOnce();
    expect(registered).not.toContain(clients[2]);
  });

  it("starts the language server once and disposes the connection on initialization failures", async () => {
    const { startManagedLanguageServer } = await import("../apps/vscode/src/server-lifecycle.js");
    const connection = { dispose: vi.fn() };
    const shared = { marker: true };
    const start = vi.fn();
    expect(startManagedLanguageServer({ createConnection: () => connection, createServices: () => ({ shared }), start }))
      .toEqual({ connection, shared });
    expect(start).toHaveBeenCalledWith(shared);
    expect(connection.dispose).not.toHaveBeenCalled();
    expect(() => startManagedLanguageServer({ createConnection: () => connection, createServices: () => { throw new Error("service failure"); }, start }))
      .toThrow("service failure");
    expect(connection.dispose).toHaveBeenCalledOnce();
  });

  it("serializes concurrent lifecycle transitions and cleans register failures exactly once", async () => {
    const { LanguageClientLifecycle } = await import("../apps/vscode/src/extension-lifecycle.js");
    const lifecycle = new LanguageClientLifecycle();
    let finish!: () => void;
    const started = new Promise<void>((resolve) => { finish = resolve; });
    const first = { start: vi.fn(() => started), stop: vi.fn(async () => undefined) };
    const activation = lifecycle.activate(() => first, () => undefined);
    const deactivation = lifecycle.deactivate();
    expect(first.stop).not.toHaveBeenCalled();
    finish();
    await Promise.all([activation, deactivation]);
    expect(first.stop).toHaveBeenCalledOnce();

    const registerFailure = { start: vi.fn(async () => undefined), stop: vi.fn(async () => undefined) };
    await expect(lifecycle.activate(() => registerFailure, () => { throw new Error("register failed"); })).rejects.toThrow("register failed");
    expect(registerFailure.stop).toHaveBeenCalledOnce();
    await lifecycle.deactivate();
    expect(registerFailure.stop).toHaveBeenCalledOnce();

    const primary = new Error("primary activation failure");
    const cleanupFailure = { start: vi.fn(async () => { throw primary; }), stop: vi.fn(async () => { throw new Error("cleanup failure"); }) };
    await expect(lifecycle.activate(() => cleanupFailure, () => undefined)).rejects.toBe(primary);
  });

  it("preserves server initialization failure when connection disposal also fails", async () => {
    const { startManagedLanguageServer } = await import("../apps/vscode/src/server-lifecycle.js");
    const primary = new Error("initialization failed");
    const connection = { dispose: vi.fn(() => { throw new Error("dispose failed"); }) };
    expect(() => startManagedLanguageServer({ createConnection: () => connection, createServices: () => { throw primary; }, start: vi.fn() })).toThrow(primary);
    expect(connection.dispose).toHaveBeenCalledOnce();
  });
});
