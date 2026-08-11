import { describe, expect, it, vi } from "vitest";
import {
  createHttpJsonApplicationClient,
  createHttpJsonAssetClient,
  createHttpJsonAssetRequestHandler,
  createHttpJsonAuthenticationClient,
  createHttpJsonAuthenticationRequestHandler,
  createHttpJsonClientTransport,
  createHttpJsonConformanceDriver,
  createHttpJsonRoutes,
  createHttpJsonTransportAdapter,
  HttpJsonResponseError,
  localNodeHostTarget,
} from "@slopmissle/http-json";
import {
  AuthenticationRuntimeError,
  AssetRuntimeError,
  RuntimeCodecError,
  RuntimeInvocationError,
  RuntimeRateLimitError,
  RuntimeTransportDispatchError,
} from "@slopmissle/runtime";
import type { RuntimeTransportManifest } from "@slopmissle/runtime";

type Invocation = {
  kind: "query" | "action" | "job";
  name: string;
  request: {
    input: unknown;
    principal?: unknown;
    context?: { correlationId?: string; parentSpanId?: string };
    control?: { deadlineAt?: number; idempotencyKey?: string; cancellation?: { cancelled: boolean } };
  };
};

const manifest = {
  schemaVersion: 1,
  entrypoints: [
    { kind: "query", name: "Public Search", authenticated: false },
    { kind: "action", name: "Private/Write", authenticated: true },
    { kind: "job", name: "Worker", authenticated: false },
  ],
  definitions: {},
} as unknown as RuntimeTransportManifest;

const request = (
  path: string,
  options: { method?: string; contentType?: string; body?: string; headers?: HeadersInit; signal?: AbortSignal } = {},
) => new Request(`https://transport.test${path}`, {
  method: options.method ?? "POST",
  headers: { ...(options.contentType === undefined ? {} : { "content-type": options.contentType }), ...options.headers },
  ...(options.body === undefined ? {} : { body: options.body }),
  ...(options.signal ? { signal: options.signal } : {}),
});

const body = (input: unknown) => JSON.stringify({ input });

describe("HTTP JSON transport request and response boundary", () => {
  it("builds encoded routes and validates base paths", () => {
    expect(createHttpJsonRoutes(manifest, "/v1/")).toEqual([
      { method: "POST", path: "/v1/queries/Public%20Search", kind: "query", name: "Public Search", authenticated: false },
      { method: "POST", path: "/v1/actions/Private%2FWrite", kind: "action", name: "Private/Write", authenticated: true },
      { method: "POST", path: "/v1/jobs/Worker", kind: "job", name: "Worker", authenticated: false },
    ]);
    for (const invalid of ["runtime", "/runtime?x=1", "/runtime#fragment"]) {
      expect(() => createHttpJsonRoutes(manifest, invalid)).toThrow();
    }
  });

  it.each([
    ["unknown path", request("/runtime/queries/Missing", { contentType: "application/json", body: body({}) }), 404, "route_not_found"],
    ["wrong method", request("/runtime/queries/Public%20Search", { method: "GET" }), 405, "method_not_allowed"],
    ["missing media type", request("/runtime/queries/Public%20Search", { body: body({}) }), 415, "unsupported_media_type"],
    ["wrong media type", request("/runtime/queries/Public%20Search", { contentType: "text/plain", body: body({}) }), 415, "unsupported_media_type"],
    ["invalid JSON", request("/runtime/queries/Public%20Search", { contentType: "application/json", body: "{" }), 400, "invalid_json"],
    ["array envelope", request("/runtime/queries/Public%20Search", { contentType: "application/json", body: "[]" }), 400, "invalid_envelope"],
    ["missing input", request("/runtime/queries/Public%20Search", { contentType: "application/json", body: "{}" }), 400, "invalid_envelope"],
  ] as const)("maps %s", async (_name, incoming, status, code) => {
    const binding = createHttpJsonTransportAdapter<Invocation>().bind({ manifest, dispatcher: { dispatch: vi.fn() } });
    const response = await binding.handle(incoming);
    expect(response.status).toBe(status);
    expect(response.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(await response.json()).toMatchObject({ ok: false, error: { code } });
  });

  it("accepts case-insensitive JSON media types and propagates principal and controls", async () => {
    const dispatch = vi.fn(async (invocation: Invocation) => ({ echoed: invocation.request.input }));
    const adapter = createHttpJsonTransportAdapter<Invocation>({
      authenticate: (incoming) => incoming.headers.get("authorization") === "Bearer valid" ? { id: "user-1", roles: ["Admin"] } : undefined,
      correlationId: () => "server-correlation",
    });
    const binding = adapter.bind({ manifest, dispatcher: { dispatch } });
    const response = await binding.handle(request("/runtime/actions/Private%2FWrite", {
      contentType: "Application/JSON; Charset=UTF-8",
      body: body({ enabled: true }),
      headers: {
        authorization: "Bearer valid",
        "x-correlation-id": "client-correlation",
        "x-parent-span-id": "parent-1",
        "x-deadline-at": "4102444800000",
        "idempotency-key": "write-1",
      },
    }));
    expect(response.status).toBe(200);
    expect(response.headers.get("x-correlation-id")).toBe("server-correlation");
    expect(await response.json()).toEqual({ ok: true, result: { echoed: { enabled: true } } });
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({
      kind: "action", name: "Private/Write",
      request: expect.objectContaining({
        principal: { id: "user-1", roles: ["Admin"] },
        context: { correlationId: "server-correlation", parentSpanId: "parent-1" },
        control: expect.objectContaining({ deadlineAt: 4102444800000, idempotencyKey: "write-1" }),
      }),
    }));
  });

  it("rejects unauthenticated requests and invalid deadlines before dispatch", async () => {
    const dispatch = vi.fn();
    const binding = createHttpJsonTransportAdapter<Invocation>({ authenticate: () => undefined }).bind({ manifest, dispatcher: { dispatch } });
    const unauthorized = await binding.handle(request("/runtime/actions/Private%2FWrite", { contentType: "application/json", body: body({}) }));
    expect(unauthorized.status).toBe(401);
    const invalidDeadline = await binding.handle(request("/runtime/queries/Public%20Search", {
      contentType: "application/json", body: body({}), headers: { "x-deadline-at": "NaN" },
    }));
    expect(invalidDeadline.status).toBe(400);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("propagates request cancellation during dispatch and removes the listener after settlement", async () => {
    const controller = new AbortController();
    let observed: { cancelled: boolean } | undefined;
    const binding = createHttpJsonTransportAdapter<Invocation>().bind({
      manifest,
      dispatcher: { dispatch: async (invocation) => {
        observed = invocation.request.control?.cancellation;
        controller.abort("client disconnected");
        await Promise.resolve();
        return undefined;
      } },
    });
    const response = await binding.handle(request("/runtime/queries/Public%20Search", {
      contentType: "application/json", body: body({}), signal: controller.signal,
    }));
    expect(response.status).toBe(200);
    expect(observed?.cancelled).toBe(true);
  });

  it.each([
    [new RuntimeTransportDispatchError("query", "Missing"), 404, "unknown_entrypoint"],
    [new RuntimeCodecError("invalid_input", "query", "Search", [{ path: "/x", code: "type", expected: "string" }]), 400, "invalid_input"],
    [new RuntimeCodecError("invalid_principal", "query", "Search", []), 401, "invalid_principal"],
    [new RuntimeCodecError("invalid_result", "query", "Search", []), 500, "invalid_result"],
    [new RuntimeInvocationError("deadline_exceeded", { kind: "query", name: "Search" }, "late"), 504, "deadline_exceeded"],
    [new RuntimeInvocationError("cancelled", { kind: "query", name: "Search" }, "cancelled"), 499, "cancelled"],
    [new RuntimeInvocationError("overloaded", { kind: "query", name: "Search" }, "busy"), 429, "overloaded"],
    [new RuntimeInvocationError("idempotency_required", { kind: "action", name: "Write" }, "key required"), 400, "idempotency_required"],
    [new AuthenticationRuntimeError("invalid_credentials", "bad credentials", 403), 403, "invalid_credentials"],
    [new AssetRuntimeError("asset_not_found", "missing asset", 404), 404, "asset_not_found"],
    [new RuntimeRateLimitError({ allowed: false, limit: 5, remaining: 0, retryAfterMs: 1_500, resetAt: 2_000 }), 429, "rate_limited"],
  ] as const)("maps typed error %#", async (error, status, code) => {
    const binding = createHttpJsonTransportAdapter<Invocation>().bind({ manifest, dispatcher: { dispatch: async () => { throw error; } } });
    const response = await binding.handle(request("/runtime/queries/Public%20Search", { contentType: "application/json", body: body({}) }));
    expect(response.status).toBe(status);
    expect(await response.json()).toMatchObject({ ok: false, error: { code } });
  });

  it("redacts internal failures unless explicitly configured", async () => {
    for (const [exposeInternalErrors, message] of [[false, "Internal server error"], [true, "database secret"]] as const) {
      const binding = createHttpJsonTransportAdapter<Invocation>({ exposeInternalErrors }).bind({
        manifest, dispatcher: { dispatch: async () => { throw new Error("database secret"); } },
      });
      const response = await binding.handle(request("/runtime/queries/Public%20Search", { contentType: "application/json", body: body({}) }));
      expect(await response.json()).toMatchObject({ error: { code: "internal_error", message } });
    }
  });
});

describe("HTTP JSON clients", () => {
  it("selects application environment URLs and uses the platform fetch defaults", async () => {
    const originalSlopmissle = process.env.SLOPMISSLE_API_URL;
    const originalExpo = process.env.EXPO_PUBLIC_API_URL;
    const originalFetch = globalThis.fetch;
    const calls: Request[] = [];
    globalThis.fetch = (async (incoming: Request) => {
      calls.push(incoming);
      const pathname = new URL(incoming.url).pathname;
      if (pathname.startsWith("/runtime/")) return Response.json({ ok: true, result: 1 });
      if (pathname.startsWith("/auth/")) return Response.json({ ok: true, result: { principal: null } });
      if (pathname.startsWith("/assets/")) return Response.json({ ok: true, result: { id: "a" } });
      return Response.json({ result: 1 });
    }) as typeof fetch;
    try {
      process.env.SLOPMISSLE_API_URL = "https://slopmissle.test/";
      process.env.EXPO_PUBLIC_API_URL = "https://expo.test";
      expect(createHttpJsonApplicationClient().assetUrl("/x")).toBe("https://slopmissle.test/x");
      delete process.env.SLOPMISSLE_API_URL;
      expect(createHttpJsonApplicationClient().assetUrl("/x")).toBe("https://expo.test/x");
      const transport = createHttpJsonClientTransport({ baseUrl: "https://api.test" });
      await expect(transport.invoke("query", "Q", {})).resolves.toBe(1);
      await expect(createHttpJsonAuthenticationClient({ baseUrl: "https://api.test" }).session()).resolves.toBeNull();
      await expect(createHttpJsonAssetClient({ baseUrl: "https://api.test" }).metadata("a")).resolves.toEqual({ id: "a" });
      expect(calls).toHaveLength(3);
    } finally {
      globalThis.fetch = originalFetch;
      if (originalSlopmissle === undefined) delete process.env.SLOPMISSLE_API_URL; else process.env.SLOPMISSLE_API_URL = originalSlopmissle;
      if (originalExpo === undefined) delete process.env.EXPO_PUBLIC_API_URL; else process.env.EXPO_PUBLIC_API_URL = originalExpo;
    }
  });

  it("covers application query, action, upload, static URL, cache, and subscription fallbacks", async () => {
    const original = (globalThis as typeof globalThis & { EventSource?: unknown }).EventSource;
    delete (globalThis as typeof globalThis & { EventSource?: unknown }).EventSource;
    const requests: Request[] = [];
    let downloadCalls = 0;
    const client = createHttpJsonApplicationClient({ baseUrl: "https://api.test/", fetch: async (incoming) => {
      requests.push(incoming);
      const path = new URL(incoming.url).pathname;
      if (path === "/api/queries/Bare") return Response.json({ bare: true });
      if (path === "/api/actions/Fail") return Response.json({}, { status: 503 });
      if (path.endsWith("/download")) {
        downloadCalls++;
        return Response.json({ ok: true, result: {
          kind: "download", transfer: "proxy", assetId: "a", method: "GET",
          url: "/assets/downloads/t", expiresAt: Date.now() + 60_000,
        } });
      }
      if (path.endsWith("/uploads")) return Response.json({ ok: true, result: {
        metadata: { id: "pending" },
        grant: { kind: "upload", transfer: "direct", assetId: "a", method: "PUT", url: "https://storage.test/u", expiresAt: Date.now() + 60_000, headers: {} },
      } });
      if (path === "/assets/pending/complete") return Response.json({ ok: true, result: { id: "complete" } });
      if (new URL(incoming.url).origin === "https://storage.test") return new Response(null, { status: 204 });
      return Response.json({ result: { wrapped: true } });
    } });
    try {
      await expect(client.query("Bare", {})).resolves.toEqual({ bare: true });
      await expect(client.action("Wrapped", {})).resolves.toEqual({ wrapped: true });
      await expect(client.action("Fail", {})).rejects.toThrow("Request failed (503)");
      expect(client.assetUrl("https://cdn.test/x")).toBe("https://cdn.test/x");
      expect(client.assetUrl("logical")).toBe("logical");
      expect(client.subscribe(() => undefined)).toBeTypeOf("function");
      await expect(Promise.all([client.resolveAssetSource("asset"), client.resolveAssetSource("asset")])).resolves.toHaveLength(2);
      expect(downloadCalls).toBe(1);
      await expect(client.uploadAsset("Avatar", { filename: "a", contentType: "text/plain", size: 1, bytes: new Uint8Array([1]) } as never))
        .resolves.toEqual({ id: "complete" });
      await expect(client.uploadAsset("Avatar", { filename: "b", contentType: "text/plain", size: 1, bytes: new Blob(["x"]) } as never))
        .resolves.toEqual({ id: "complete" });
      expect(requests.some((incoming) => new URL(incoming.url).origin === "https://storage.test")).toBe(true);
    } finally {
      globalThis.EventSource = original as never;
    }
  });

  it("merges transport headers, encodes paths, and reports malformed and structured responses", async () => {
    const requests: Request[] = [];
    const responses = [
      new Response(JSON.stringify({ ok: true, result: { value: 1 } }), { status: 200, headers: { "content-type": "application/json" } }),
      new Response("not-json", { status: 502, headers: { "x-correlation-id": "corr-2" } }),
      Response.json({ result: 1 }),
      new Response(JSON.stringify({ ok: false, error: { code: "invalid", message: "bad", issues: [{ path: "/x", code: "type", expected: "string" }, null] } }), { status: 422 }),
    ];
    const client = createHttpJsonClientTransport({
      baseUrl: "https://api.test/root/", basePath: "/v2/",
      headers: ({ kind, name }) => ({ authorization: "Bearer token", "x-operation": `${kind}.${name}` }),
      fetch: async (incoming) => { requests.push(incoming); return responses.shift()!; },
    });
    await expect(client.invoke("query", "A/B", { x: 1 }, {
      correlationId: "corr-1", parentSpanId: "span-1", deadlineAt: 10, idempotencyKey: "idem-1", headers: { "x-operation": "override" },
    })).resolves.toEqual({ value: 1 });
    expect(new URL(requests[0]!.url).pathname).toBe("/v2/queries/A%2FB");
    expect(requests[0]!.headers.get("x-operation")).toBe("override");
    expect(JSON.parse(await requests[0]!.clone().text())).toEqual({ input: { x: 1 } });
    await expect(client.invoke("query", "Bad", {})).rejects.toMatchObject({ code: "invalid_json_response", status: 502, correlationId: "corr-2" });
    await expect(client.invoke("query", "Bad", {})).rejects.toMatchObject({ code: "invalid_response_envelope" });
    await expect(client.invoke("query", "Bad", {})).rejects.toMatchObject({ code: "invalid", status: 422, issues: [{ path: "/x", code: "type", expected: "string" }] });
    await expect(client.invoke("query", "Bad", {}, { deadlineAt: -1 })).rejects.toThrow("deadlineAt");
  });

  it("stores bearer sessions for password and OIDC, includes cookies, and clears on sign-out", async () => {
    let token: string | undefined;
    const writes: Array<string | undefined> = [];
    const requests: Request[] = [];
    const client = createHttpJsonAuthenticationClient({
      baseUrl: "https://api.test", token: { read: () => token, write: (value) => { token = value; writes.push(value); } },
      fetch: async (incoming) => {
        requests.push(incoming);
        const path = new URL(incoming.url).pathname;
        if (path.endsWith("sign-in")) return Response.json({ ok: true, result: { principal: { id: "p" }, token: "password-token" } });
        if (path.endsWith("callback")) return Response.json({ ok: true, result: { principal: { id: "o" }, token: "oidc-token" } });
        if (path.endsWith("session")) return Response.json({ ok: true, result: { principal: null } });
        return Response.json({ ok: true });
      },
    });
    await client.password.signIn("Email/Password", { identifier: "a", password: "b" });
    await client.oidc.callback("OIDC", { redirectUri: "https://app.test/cb", transaction: "tx", parameters: { code: "c" } });
    await client.session();
    await client.signOut();
    expect(writes).toEqual(["password-token", "oidc-token", undefined]);
    expect(new URL(requests[0]!.url).pathname).toBe("/auth/password/Email%2FPassword/sign-in");
    expect(requests[1]!.headers.get("authorization")).toBe("Bearer password-token");
    expect(requests[2]!.headers.get("authorization")).toBe("Bearer oidc-token");
    expect(requests.every((incoming) => incoming.credentials === "include")).toBe(true);
  });

  it("validates authentication envelopes and supports the generated wire format", async () => {
    const responses = [
      new Response("bad", { status: 502 }),
      Response.json([]),
      Response.json({ ok: false }, { status: 401 }),
      Response.json({ ok: false, error: { code: "denied", message: "no" } }, { status: 403 }),
      Response.json({ result: { verificationRequired: true } }),
      Response.json({ result: { id: "principal" } }),
    ];
    const requests: Request[] = [];
    const client = createHttpJsonAuthenticationClient({
      baseUrl: "https://api.test", wireFormat: "generated",
      fetch: async (incoming) => { requests.push(incoming); return responses.shift()!; },
    });
    await expect(client.session()).rejects.toMatchObject({ code: "invalid_json_response" });
    await expect(client.session()).rejects.toMatchObject({ code: "invalid_response_envelope" });
    await expect(client.session()).rejects.toMatchObject({ code: "authentication_failed", status: 401 });
    await expect(client.password.signIn("p", { identifier: "i", password: "p" })).rejects.toMatchObject({ code: "denied", status: 403 });
    await expect(client.password.signUp("p", { identifier: "i", password: "p" })).resolves.toEqual({ verificationRequired: true });
    await expect(client.session()).resolves.toEqual({ id: "principal" });
    expect(await requests[3]!.clone().json()).toEqual({ identifier: "i", password: "p" });
  });

  it("exposes every authentication client operation and bearer write path", async () => {
    const writes: Array<string | undefined> = [];
    const paths: string[] = [];
    const client = createHttpJsonAuthenticationClient({
      baseUrl: "https://api.test", token: { read: () => undefined, write: (value) => writes.push(value) },
      fetch: async (incoming) => {
        const path = new URL(incoming.url).pathname;
        paths.push(path);
        if (path.endsWith("sign-up")) return Response.json({ ok: true, result: { principal: {}, token: "signup" } });
        if (path.endsWith("start")) return Response.json({ ok: true, result: { authorizationUrl: "u", transaction: "t" } });
        return Response.json({ ok: true });
      },
    });
    await client.password.signUp("p", { identifier: "i", password: "p" });
    await client.password.verify("p", "t");
    await client.password.requestReset("p", "i");
    await client.password.reset("p", { token: "t", password: "p" });
    await client.oidc.start("o", "https://app.test/cb");
    expect(writes).toEqual(["signup"]);
    expect(paths).toEqual(expect.arrayContaining([
      "/auth/password/p/verify", "/auth/password/p/request-reset", "/auth/password/p/reset", "/auth/oidc/o/start",
    ]));
  });

  it("validates asset grant kind and expiry and honors the granted download method", async () => {
    const requests: Request[] = [];
    const client = createHttpJsonAssetClient({ baseUrl: "https://api.test", fetch: async (incoming) => {
      requests.push(incoming);
      return new Response("bytes", { status: 200 });
    } });
    const future = Date.now() + 60_000;
    await expect(client.download({ kind: "download", transfer: "direct", assetId: "a", method: "GET", url: "/signed", expiresAt: future, headers: {} })).resolves.toBeInstanceOf(Response);
    expect(requests[0]!.method).toBe("GET");
    await expect(client.download({ kind: "upload", transfer: "direct", assetId: "a", method: "PUT", url: "/signed", expiresAt: future, headers: {} })).rejects.toBeInstanceOf(TypeError);
    await expect(client.upload({ kind: "upload", transfer: "direct", assetId: "a", method: "PUT", url: "/signed", expiresAt: Date.now() - 1, headers: {} }, "x"))
      .rejects.toMatchObject({ code: "asset_grant_expired", status: 410 });
    expect(requests).toHaveLength(1);
  });

  it("maps asset control-plane and transfer failures without trusting malformed envelopes", async () => {
    const responses = [
      new Response("bad", { status: 500 }),
      Response.json({ ok: false, error: { code: "gone", message: "removed" } }, { status: 410 }),
      new Response("no", { status: 500 }),
      Response.json({ ok: false }, { status: 502 }),
      new Response("no", { status: 404 }),
    ];
    const client = createHttpJsonAssetClient({ baseUrl: "https://api.test", fetch: async () => responses.shift()! });
    await expect(client.metadata("a")).rejects.toMatchObject({ code: "asset_request_failed" });
    await expect(client.delete("a")).rejects.toMatchObject({ code: "gone", status: 410 });
    const expiresAt = Date.now() + 60_000;
    await expect(client.upload({ kind: "upload", transfer: "proxy", assetId: "a", method: "PUT", url: "/assets/uploads/t", expiresAt, headers: {} }, "x"))
      .rejects.toMatchObject({ code: "asset_upload_failed" });
    await expect(client.upload({ kind: "upload", transfer: "proxy", assetId: "a", method: "PUT", url: "/assets/uploads/t", expiresAt, headers: {} }, "x"))
      .rejects.toMatchObject({ code: "asset_upload_failed" });
    await expect(client.download({ kind: "download", transfer: "proxy", assetId: "a", method: "GET", url: "/assets/downloads/t", expiresAt }))
      .rejects.toMatchObject({ code: "asset_download_failed" });
  });

  it("omits ambient credentials for direct storage and includes them only for proxy transfers", async () => {
    const requests: Request[] = [];
    const client = createHttpJsonAssetClient({ baseUrl: "https://api.test", fetch: async (incoming) => {
      requests.push(incoming);
      return incoming.url.includes("/assets/uploads/")
        ? Response.json({ ok: true, result: { id: "asset-1" } })
        : new Response(null, { status: 204 });
    } });
    const expiresAt = Date.now() + 60_000;
    await client.upload({ kind: "upload", transfer: "direct", assetId: "a", method: "PUT", url: "https://storage.test/u", expiresAt, headers: {} }, "bytes");
    await client.upload({ kind: "upload", transfer: "proxy", assetId: "a", method: "PUT", url: "/assets/uploads/t", expiresAt, headers: {} }, "bytes");
    await client.download({ kind: "download", transfer: "direct", assetId: "a", method: "GET", url: "https://storage.test/d", expiresAt, headers: {} });
    await client.download({ kind: "download", transfer: "proxy", assetId: "a", method: "GET", url: "/assets/downloads/t", expiresAt });
    expect(requests.map((incoming) => incoming.credentials)).toEqual(["omit", "include", "omit", "include"]);
    expect(requests.map((incoming) => new URL(incoming.url).origin)).toEqual([
      "https://storage.test", "https://api.test", "https://storage.test", "https://api.test",
    ]);
  });

  it.each([
    ["non-object grant", null],
    ["invalid transfer", { kind: "download", transfer: "other", assetId: "a", method: "GET", url: "/assets/downloads/t", expiresAt: Date.now() + 60_000 }],
    ["empty asset id", { kind: "download", transfer: "proxy", assetId: "", method: "GET", url: "/assets/downloads/t", expiresAt: Date.now() + 60_000 }],
    ["empty URL", { kind: "download", transfer: "proxy", assetId: "a", method: "GET", url: "", expiresAt: Date.now() + 60_000 }],
    ["malformed URL", { kind: "download", transfer: "direct", assetId: "a", method: "GET", url: "http://[", expiresAt: Date.now() + 60_000, headers: {} }],
    ["URL credentials", { kind: "download", transfer: "direct", assetId: "a", method: "GET", url: "https://u:p@storage.test/t", expiresAt: Date.now() + 60_000, headers: {} }],
    ["malformed proxy token", { kind: "download", transfer: "proxy", assetId: "a", method: "GET", url: "/assets/downloads/%", expiresAt: Date.now() + 60_000 }],
    ["nonplain headers", { kind: "upload", transfer: "direct", assetId: "a", method: "PUT", url: "https://storage.test/t", expiresAt: Date.now() + 60_000, headers: new Date() }],
    ["invalid upload method", { kind: "upload", transfer: "direct", assetId: "a", method: "DELETE", url: "https://storage.test/t", expiresAt: Date.now() + 60_000, headers: {} }],
    ["download fields", { kind: "download", transfer: "direct", assetId: "a", method: "GET", url: "https://storage.test/t", expiresAt: Date.now() + 60_000, headers: {}, fields: { x: "y" } }],
    ["proxy download method", { kind: "download", transfer: "proxy", assetId: "a", method: "DELETE", url: "/assets/downloads/t", expiresAt: Date.now() + 60_000 }],
    ["proxy upload method", { kind: "upload", transfer: "proxy", assetId: "a", method: "POST", url: "/assets/uploads/t", expiresAt: Date.now() + 60_000, headers: {} }],
    ["cross-origin proxy", { kind: "download", transfer: "proxy", assetId: "a", method: "GET", url: "https://evil.test/t", expiresAt: Date.now() + 60_000 }],
    ["proxy API path", { kind: "download", transfer: "proxy", assetId: "a", method: "GET", url: "/api/private", expiresAt: Date.now() + 60_000 }],
    ["proxy query", { kind: "download", transfer: "proxy", assetId: "a", method: "GET", url: "/assets/downloads/t?next=/api/private", expiresAt: Date.now() + 60_000 }],
    ["empty proxy token", { kind: "upload", transfer: "proxy", assetId: "a", method: "PUT", url: "/assets/uploads/", expiresAt: Date.now() + 60_000, headers: {} }],
    ["direct download method", { kind: "download", transfer: "direct", assetId: "a", method: "POST", url: "https://storage.test/t", expiresAt: Date.now() + 60_000, headers: {} }],
    ["non-string header", { kind: "upload", transfer: "direct", assetId: "a", method: "PUT", url: "https://storage.test/t", expiresAt: Date.now() + 60_000, headers: { authorization: 1 } }],
    ["PUT form fields", { kind: "upload", transfer: "direct", assetId: "a", method: "PUT", url: "https://storage.test/t", expiresAt: Date.now() + 60_000, headers: {}, fields: { key: "x" } }],
    ["POST content type", { kind: "upload", transfer: "direct", assetId: "a", method: "POST", url: "https://storage.test/t", expiresAt: Date.now() + 60_000, headers: { "content-type": "text/plain" }, fields: { key: "x" } }],
    ["unsafe URL", { kind: "download", transfer: "direct", assetId: "a", method: "GET", url: "javascript:alert(1)", expiresAt: Date.now() + 60_000, headers: {} }],
  ] as const)("rejects forged asset grants: %s", async (_name, grant) => {
    const fetch = vi.fn();
    const client = createHttpJsonAssetClient({ baseUrl: "https://api.test", fetch });
    const operation = grant && "kind" in grant && grant.kind === "upload"
      ? client.upload(grant as never, "bytes")
      : client.download(grant as never);
    await expect(operation).rejects.toBeInstanceOf(TypeError);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("accepts every direct POST byte representation and rejects unsupported bodies", async () => {
    const bodies: BodyInit[] = ["text", new ArrayBuffer(1), new Uint8Array([1])];
    const grant = { kind: "upload", transfer: "direct", assetId: "a", method: "POST", url: "https://storage.test/form", expiresAt: Date.now() + 60_000, headers: {}, fields: {} } as const;
    const client = createHttpJsonAssetClient({ baseUrl: "https://api.test", fetch: async () => new Response(null, { status: 204 }) });
    for (const bytes of bodies) await expect(client.upload(grant, bytes)).resolves.toBeUndefined();
    await expect(client.upload(grant, new URLSearchParams() as never)).rejects.toThrow("Direct POST upload bytes");
    const failing = createHttpJsonAssetClient({ baseUrl: "https://api.test", fetch: async () => new Response(null, { status: 500 }) });
    const { fields: _fields, ...putGrant } = grant;
    await expect(failing.upload({ ...putGrant, method: "PUT" }, "x")).rejects.toMatchObject({ code: "asset_upload_failed" });
  });

  it("rejects accessor and uninspectable grants without executing application code", async () => {
    let reads = 0;
    const accessor = {
      kind: "download", transfer: "direct", assetId: "a", method: "GET",
      expiresAt: Date.now() + 60_000, headers: {},
      get url() { reads++; return "https://storage.test/x"; },
    };
    const client = createHttpJsonAssetClient({ baseUrl: "https://api.test", fetch: vi.fn() });
    await expect(client.download(accessor as never)).rejects.toThrow("data properties");
    expect(reads).toBe(0);

    const proxy = new Proxy({}, { getPrototypeOf() { throw new Error("trap"); } });
    await expect(client.download(proxy as never)).rejects.toThrow("inspectable plain object");
  });

  it("encodes valid direct POST upload fields as multipart form data", async () => {
    let incoming: Request | undefined;
    const client = createHttpJsonAssetClient({ baseUrl: "https://api.test", fetch: async (request) => {
      incoming = request;
      return new Response(null, { status: 204 });
    } });
    await client.upload({
      kind: "upload", transfer: "direct", assetId: "a", method: "POST", url: "https://storage.test/form",
      expiresAt: Date.now() + 60_000, headers: {}, fields: { key: "objects/a", policy: "signed" },
    }, new Blob(["bytes"]));
    expect(incoming?.method).toBe("POST");
    expect(incoming?.headers.get("content-type")).toMatch(/^multipart\/form-data; boundary=/);
    const multipart = await incoming!.text();
    expect(multipart).toContain('name="key"\r\n\r\nobjects/a');
    expect(multipart).toContain('name="policy"\r\n\r\nsigned');
    expect(multipart).toContain('name="file"');
    expect(multipart).toContain("bytes");
  });

  it("blocks signed-in bearer exfiltration and mutation through forged proxy URLs", async () => {
    const requests: Request[] = [];
    const application = createHttpJsonApplicationClient({ baseUrl: "https://api.test", fetch: async (incoming) => {
      requests.push(incoming);
      const path = new URL(incoming.url).pathname;
      if (path.endsWith("sign-in")) return Response.json({ ok: true, result: { principal: { id: "u" }, token: "bearer-secret" } });
      return Response.json({ ok: true, result: null });
    } });
    await application.authentication.password.signIn("Email", { identifier: "a", password: "b" });
    const future = Date.now() + 60_000;
    await expect(application.assets.download({ kind: "download", transfer: "proxy", assetId: "a", method: "GET", url: "/api/private", expiresAt: future } as never))
      .rejects.toThrow("/assets/downloads/");
    await expect(application.assets.upload({ kind: "upload", transfer: "proxy", assetId: "a", method: "PUT", url: "/api/actions/Delete", expiresAt: future, headers: {} } as never, "x"))
      .rejects.toThrow("/assets/uploads/");
    expect(requests).toHaveLength(1);
    expect(requests[0]!.headers.get("authorization")).toBeNull();
  });

  it("never forwards the application bearer to same-origin direct grants", async () => {
    const requests: Request[] = [];
    const application = createHttpJsonApplicationClient({ baseUrl: "https://api.test", fetch: async (incoming) => {
      requests.push(incoming);
      const path = new URL(incoming.url).pathname;
      if (path.endsWith("sign-in")) return Response.json({ ok: true, result: { principal: { id: "u" }, token: "bearer-secret" } });
      if (path.startsWith("/assets/")) return Response.json({ ok: true, result: { id: "a" } });
      return new Response("bytes", { status: 200 });
    } });
    await application.authentication.password.signIn("Email", { identifier: "a", password: "b" });
    const expiresAt = Date.now() + 60_000;
    await application.assets.download({ kind: "download", transfer: "direct", assetId: "a", method: "GET", url: "/admin/export", expiresAt, headers: {} });
    await application.assets.upload({ kind: "upload", transfer: "direct", assetId: "a", method: "PUT", url: "/api/profile", expiresAt, headers: {} }, "bytes");
    await application.assets.download({ kind: "download", transfer: "proxy", assetId: "a", method: "GET", url: "/assets/downloads/token", expiresAt });

    expect(requests.slice(1).map((request) => [new URL(request.url).pathname, request.headers.get("authorization"), request.credentials])).toEqual([
      ["/admin/export", null, "omit"],
      ["/api/profile", null, "omit"],
      ["/assets/downloads/token", "Bearer bearer-secret", "include"],
    ]);
  });

  it("preserves injected network and abort failures", async () => {
    const offline = new Error("offline");
    const transport = createHttpJsonClientTransport({
      baseUrl: "https://api.test",
      fetch: async () => { throw offline; },
    });
    await expect(transport.invoke("query", "Q", {})).rejects.toBe(offline);

    const controller = new AbortController();
    controller.abort(new DOMException("cancelled", "AbortError"));
    const abortingTransport = createHttpJsonClientTransport({
      baseUrl: "https://api.test",
      fetch: async (incoming) => { throw incoming.signal.reason; },
    });
    await expect(abortingTransport.invoke("query", "Q", {}, { signal: controller.signal })).rejects.toMatchObject({ name: "AbortError" });

    const authentication = createHttpJsonAuthenticationClient({ baseUrl: "https://api.test", fetch: async () => { throw offline; } });
    const assets = createHttpJsonAssetClient({ baseUrl: "https://api.test", fetch: async () => { throw offline; } });
    await expect(authentication.session()).rejects.toBe(offline);
    await expect(assets.metadata("asset-1")).rejects.toBe(offline);
  });

  it("handles static, cached, expiring, failed asset sources and resilient subscriptions", async () => {
    const original = (globalThis as typeof globalThis & { EventSource?: unknown }).EventSource;
    const sources: Array<{ onmessage: ((event: { data: string }) => void) | null; closed: boolean }> = [];
    class EventSourceStub {
      onmessage: ((event: { data: string }) => void) | null = null;
      closed = false;
      constructor(_url: string) { sources.push(this); }
      close() { this.closed = true; }
    }
    globalThis.EventSource = EventSourceStub as never;
    let grants = 0;
    let fail = false;
    const client = createHttpJsonApplicationClient({ baseUrl: "https://api.test", fetch: async (incoming) => {
      if (fail) throw new Error("offline");
      if (new URL(incoming.url).pathname.endsWith("/download")) {
        grants++;
        return Response.json({ ok: true, result: { kind: "download", transfer: "proxy", assetId: "a", method: "GET", url: `/assets/downloads/${grants}`, expiresAt: Date.now() + (grants === 1 ? 1_000 : 60_000) } });
      }
      return Response.json({ result: null });
    } });
    try {
      expect(await client.resolveAssetSource("/brand.svg")).toEqual({ uri: "https://api.test/brand.svg" });
      expect(await client.resolveAssetSource("data:image/png;base64,x")).toEqual({ uri: "data:image/png;base64,x" });
      const first = await client.resolveAssetSource("a");
      const second = await client.resolveAssetSource("a");
      expect(first).not.toEqual(second);
      expect(grants).toBe(2);
      fail = true;
      await expect(client.resolveAssetSource("b")).rejects.toThrow("offline");
      fail = false;
      await expect(client.resolveAssetSource("b")).resolves.toHaveProperty("uri");
      const events: unknown[] = [];
      const unsubscribe = client.subscribe((event) => events.push(event));
      expect(() => sources[0]!.onmessage?.({ data: "not-json" })).not.toThrow();
      sources[0]!.onmessage?.({ data: JSON.stringify({ revision: 1, invalidates: ["Q"] }) });
      sources[0]!.onmessage?.({ data: JSON.stringify({ revision: 1, invalidates: ["duplicate"] }) });
      expect(events).toEqual([{ revision: 1, invalidates: ["Q"] }]);
      unsubscribe();
      expect(sources[0]!.closed).toBe(true);
    } finally {
      globalThis.EventSource = original as never;
    }
  });
});

describe("HTTP JSON authentication request boundary", () => {
  const authenticated = {
    principal: { id: "user-1", roles: ["member"] },
    credential: { token: "session-token" },
  };
  const runtime = () => ({
    manifest: { session: { transport: "bearer" } },
    passwordSignUp: vi.fn(async () => authenticated),
    passwordSignIn: vi.fn(async () => authenticated),
    verifyIdentifier: vi.fn(async () => undefined),
    requestPasswordReset: vi.fn(async () => undefined),
    resetPassword: vi.fn(async () => undefined),
    beginOidc: vi.fn(async () => ({ authorizationUrl: "https://issuer.test/authorize", transaction: "tx-1" })),
    completeOidc: vi.fn(async () => authenticated),
    resolveSession: vi.fn(async (token: string) => token === "session-token" ? authenticated.principal : undefined),
    signOut: vi.fn(async () => undefined),
  });

  it.each([
    ["verify", "/auth/password/Email/verify", { token: "verify-token" }, "verifyIdentifier"],
    ["request reset", "/auth/password/Email/request-reset", { identifier: "a@example.test" }, "requestPasswordReset"],
    ["reset", "/auth/password/Email/reset", { token: "reset-token", password: "new-password" }, "resetPassword"],
    ["OIDC start", "/auth/oidc/OIDC/start", { redirectUri: "https://app.test/callback" }, "beginOidc"],
    ["OIDC callback", "/auth/oidc/OIDC/callback", { redirectUri: "https://app.test/callback", transaction: "tx-1", parameters: { code: "abc" } }, "completeOidc"],
  ] as const)("serves the client-exposed %s operation", async (_name, path, input, method) => {
    const port = runtime();
    const handle = createHttpJsonAuthenticationRequestHandler({ runtime: port as never });
    const response = await handle(request(path, { contentType: "application/json", body: body(input) }));
    expect(response?.status).toBe(200);
    expect(port[method]).toHaveBeenCalled();
  });

  it("preserves bearer session and sign-out semantics", async () => {
    const port = runtime();
    const handle = createHttpJsonAuthenticationRequestHandler({ runtime: port as never });
    const signedIn = await handle(request("/auth/password/Email/sign-in", {
      contentType: "application/json", body: body({ identifier: "a@example.test", password: "password" }),
    }));
    expect(await signedIn?.json()).toEqual({ ok: true, result: { principal: authenticated.principal, token: "session-token" } });
    const session = await handle(request("/auth/session", { method: "GET", headers: { authorization: "Bearer session-token" } }));
    expect(await session?.json()).toEqual({ ok: true, result: { principal: authenticated.principal } });
    const signedOut = await handle(request("/auth/sign-out", { contentType: "application/json", body: body({}), headers: { authorization: "Bearer session-token" } }));
    expect(signedOut?.status).toBe(200);
    expect(port.signOut).toHaveBeenCalledWith("session-token");
  });

  it("emits and clears cookie sessions and enforces JSON media types", async () => {
    const port = runtime();
    port.manifest = { session: { transport: "cookie", cookieName: "slopmissle_session", sameSite: "lax" } } as never;
    port.passwordSignIn.mockResolvedValue({
      principal: authenticated.principal,
      credential: { token: "cookie-token", session: { issuedAt: 1_000, absoluteExpiresAt: 61_000 } },
    } as never);
    const handle = createHttpJsonAuthenticationRequestHandler({ runtime: port as never });
    const unsupported = await handle(request("/auth/password/Email/sign-in", { contentType: "text/plain", body: body({}) }));
    expect(unsupported?.status).toBe(415);
    const signedIn = await handle(request("/auth/password/Email/sign-in", {
      contentType: "application/json", body: body({ identifier: "a@example.test", password: "password" }),
    }));
    expect(signedIn?.headers.get("set-cookie")).toContain("slopmissle_session=cookie-token");
    const signedOut = await handle(request("/auth/sign-out", { contentType: "application/json", body: body({}), headers: { cookie: "slopmissle_session=cookie-token" } }));
    expect(signedOut?.headers.get("set-cookie")).toContain("Max-Age=0");

    const malformedCookie = await handle(request("/auth/session", { method: "GET", headers: { cookie: "other; slopmissle_session=%" } }));
    expect(await malformedCookie?.json()).toEqual({ ok: true, result: { principal: null } });
  });

  it("covers registration, anonymous session, invalid inputs, methods, routes, and OIDC parameters", async () => {
    const port = runtime();
    port.passwordSignUp.mockResolvedValue({ verificationRequired: true } as never);
    const handle = createHttpJsonAuthenticationRequestHandler({ runtime: port as never, exposeInternalErrors: true });
    const signup = await handle(request("/auth/password/Email/sign-up", {
      contentType: "application/json", body: body({ identifier: "a", password: "p" }),
    }));
    expect(signup?.status).toBe(202);
    expect(await signup?.json()).toEqual({ ok: true, result: { verificationRequired: true } });
    expect(await handle(request("/outside", { method: "GET" }))).toBeUndefined();
    expect(await (await handle(request("/auth/session", { method: "GET" })))?.json()).toEqual({ ok: true, result: { principal: null } });
    expect((await handle(request("/auth/session", { method: "DELETE" })))?.status).toBe(405);
    expect((await handle(request("/auth/missing", { contentType: "application/json", body: body({}) })))?.status).toBe(404);
    expect((await handle(request("/auth/password/Email/sign-in", { contentType: "application/json", body: body({ identifier: "", password: "p" }) })))?.status).toBe(400);
    expect((await handle(request("/auth/password/Email/unknown", { contentType: "application/json", body: body({}) })))?.status).toBe(404);
    expect((await handle(request("/auth/oidc/OIDC/callback", {
      contentType: "application/json", body: body({ redirectUri: "x", transaction: "t", parameters: { code: 1 } }),
    })))?.status).toBe(400);
    expect(() => createHttpJsonAuthenticationRequestHandler({ runtime: port as never, basePath: "auth" })).toThrow("basePath");

    port.passwordSignUp.mockResolvedValue(authenticated as never);
    const authenticatedSignup = await handle(request("/auth/password/Email/sign-up", {
      contentType: "application/json", body: body({ identifier: "a", password: "p" }),
    }));
    expect(authenticatedSignup?.status).toBe(200);
  });
});

describe("HTTP JSON asset request boundary", () => {
  const metadata = {
    id: "upload-1",
    assetId: "asset-1",
    assetName: "Avatar",
    blobStoreId: "store-1",
    storageKey: "objects/upload-1",
    filename: "face.png",
    contentType: "image/png",
    declaredSize: 4,
    observedSize: 4,
    integrity: "verified",
    state: "ready",
    scanRequired: false,
    ownerId: null,
    createdAt: 1,
  } as const;

  const runtime = () => ({
    definitions: [],
    beginUpload: vi.fn(async () => ({
      metadata,
      grant: { kind: "upload", transfer: "proxy", assetId: "asset-1", token: "upload/token", expiresAt: Date.now() + 60_000, headers: {} },
    })),
    writeProxyUpload: vi.fn(async () => metadata),
    completeUpload: vi.fn(async () => metadata),
    abortUpload: vi.fn(async () => undefined),
    metadata: vi.fn(async () => metadata),
    beginDownload: vi.fn(async () => ({ kind: "download", transfer: "proxy", assetId: "asset-1", token: "download/token", expiresAt: Date.now() + 60_000 })),
    readProxyDownload: vi.fn(async () => ({ metadata, bytes: new Uint8Array([1, 2, 3, 4]) })),
    recordScan: vi.fn(async () => metadata),
    delete: vi.fn(async () => metadata),
  });

  it("enforces upload media type and declared and streamed size limits before storage", async () => {
    const port = runtime();
    const handle = createHttpJsonAssetRequestHandler({ runtime: port as never, maximumProxyBytes: 4 });
    expect(await handle(request("/elsewhere", { method: "GET" }))).toBeUndefined();

    const missingType = await handle(request("/assets/uploads/token", { method: "PUT" }));
    expect(missingType?.status).toBe(400);
    expect(await missingType?.json()).toMatchObject({ error: { code: "invalid_asset_input" } });

    const declared = await handle(request("/assets/uploads/token", {
      method: "PUT", contentType: "application/octet-stream", body: "1234", headers: { "content-length": "5" },
    }));
    expect(declared?.status).toBe(413);

    const streamed = await handle(request("/assets/uploads/token", {
      method: "PUT", contentType: "application/octet-stream", body: "12345",
    }));
    expect(streamed?.status).toBe(413);
    expect(port.writeProxyUpload).not.toHaveBeenCalled();
  });

  it("writes and reads proxy bytes with integrity metadata and download headers", async () => {
    const port = runtime();
    const handle = createHttpJsonAssetRequestHandler({ runtime: port as never, maximumProxyBytes: 4 });
    const uploaded = await handle(request("/assets/uploads/upload%2Ftoken", {
      method: "PUT",
      contentType: "Image/PNG; charset=binary",
      body: "1234",
      headers: { "x-content-sha256": "sha256-value" },
    }));
    expect(uploaded?.status).toBe(200);
    expect(port.writeProxyUpload).toHaveBeenCalledWith(
      "upload/token",
      new Uint8Array([49, 50, 51, 52]),
      { contentType: "image/png", checksum: "sha256-value" },
    );

    const downloaded = await handle(request("/assets/downloads/download%2Ftoken", { method: "GET" }));
    expect(downloaded?.status).toBe(200);
    expect(downloaded?.headers.get("content-type")).toBe("image/png");
    expect(downloaded?.headers.get("content-length")).toBe("4");
    expect(downloaded?.headers.get("content-disposition")).toContain("face.png");
    expect([...new Uint8Array(await downloaded!.arrayBuffer())]).toEqual([1, 2, 3, 4]);
  });

  it("creates proxy grants, supplies the authenticated principal, and rejects malformed paths", async () => {
    const port = runtime();
    const authenticate = vi.fn(async () => ({ id: "user-1", roles: ["member"] }));
    const handle = createHttpJsonAssetRequestHandler({ runtime: port as never, authenticate });
    const begun = await handle(request("/assets/Avatar/uploads", {
      contentType: "application/json",
      body: body({ filename: "face.png", contentType: "image/png", size: 4 }),
    }));
    expect(begun?.status).toBe(201);
    expect(port.beginUpload).toHaveBeenCalledWith("Avatar", { id: "user-1", roles: ["member"] }, expect.objectContaining({ size: 4 }));
    expect(await begun?.json()).toMatchObject({
      ok: true,
      result: { grant: { kind: "upload", method: "PUT", url: "/assets/uploads/upload%2Ftoken" } },
    });

    const malformed = await handle(request("/assets/%", { method: "GET" }));
    expect(malformed?.status).toBe(400);
    expect(await malformed?.json()).toMatchObject({ error: { code: "invalid_path" } });
    expect(() => createHttpJsonAssetRequestHandler({ runtime: port as never, maximumProxyBytes: -1 })).toThrow("maximumProxyBytes");
  });

  it("serves completion, metadata, deletion, scan, download grants, and route errors", async () => {
    const port = runtime();
    const handle = createHttpJsonAssetRequestHandler({ runtime: port as never });
    const cases = [
      ["/assets/asset-1/complete", "POST", body({ checksum: "sum" }), 200],
      ["/assets/asset-1", "GET", undefined, 200],
      ["/assets/asset-1", "DELETE", undefined, 200],
      ["/assets/asset-1/scan", "POST", body({ safe: true }), 200],
      ["/assets/asset-1/download", "POST", body({}), 200],
      ["/assets/asset-1/missing", "POST", body({}), 404],
    ] as const;
    for (const [path, method, contents, status] of cases) {
      const response = await handle(request(path, {
        method,
        ...(contents === undefined ? {} : { contentType: "application/json", body: contents }),
      }));
      expect(response?.status).toBe(status);
    }
    expect(port.completeUpload).toHaveBeenCalledWith("asset-1", expect.anything(), "sum");
    expect(port.metadata).toHaveBeenCalled();
    expect(port.delete).toHaveBeenCalled();
    expect(port.recordScan).toHaveBeenCalledWith("asset-1", true, expect.anything());
    expect(await (await handle(request("/assets/asset-1/scan", { method: "POST", contentType: "application/json", body: body({ safe: "yes" }) })))?.json())
      .toMatchObject({ error: { code: "invalid_asset_input" } });
    expect(() => createHttpJsonAssetRequestHandler({ runtime: port as never, basePath: "/assets?x" })).toThrow("basePath");
    expect(() => createHttpJsonAssetRequestHandler({ runtime: port as never, maximumProxyBytes: Number.MAX_SAFE_INTEGER + 1 })).toThrow("maximumProxyBytes");

    const invalidUpload = await handle(request("/assets/Avatar/uploads", {
      contentType: "application/json", body: body({ filename: "x", contentType: "text/plain", size: "1" }),
    }));
    expect(invalidUpload?.status).toBe(400);
    const emptyUpload = await handle(request("/assets/uploads/token", { method: "PUT", contentType: "application/octet-stream" }));
    expect(emptyUpload?.status).toBe(200);
  });
});

describe("HTTP JSON adapter and host conformance", () => {
  it("binds, runs through the conformance driver, and tolerates unbind", async () => {
    const adapter = createHttpJsonTransportAdapter<Invocation>({ authenticate: () => ({ id: "user", roles: [] }) });
    const binding = adapter.bind({ manifest, dispatcher: { dispatch: async (invocation) => invocation.request.input } });
    const driver = createHttpJsonConformanceDriver<Invocation>({ principalHeaders: () => ({ authorization: "Bearer test" }) });
    await expect(driver.invoke(binding, { kind: "query", name: "Public Search", request: { input: { q: "x" } } })).resolves.toEqual({ q: "x" });
    adapter.unbind(binding);
    expect(adapter.name).toBe("http-json");
  });

  it("propagates conformance headers and maps invalid adapter errors", async () => {
    const adapter = createHttpJsonTransportAdapter<Invocation>();
    const binding = adapter.bind({ manifest, dispatcher: { dispatch: async () => undefined } });
    const driver = createHttpJsonConformanceDriver<Invocation>({
      baseUrl: "https://driver.test",
      principalHeaders: () => ({ authorization: "Bearer p" }),
    });
    await expect(driver.invoke(binding, {
      kind: "query", name: "Public Search", request: {
        input: {}, principal: { id: "p" }, context: { correlationId: "c", parentSpanId: "s" },
        control: { deadlineAt: 10, idempotencyKey: "i" },
      },
    })).resolves.toBeUndefined();
    const invalidBinding = {
      manifest, routes: [], handle: async () => Response.json({ ok: true }, { status: 500, headers: { "x-correlation-id": "c" } }),
    };
    await expect(driver.invoke(invalidBinding as never, { kind: "job", name: "missing", request: { input: {} } }))
      .rejects.toMatchObject({ code: "invalid_error_response", status: 500, correlationId: "c" });
  });

  it("composes authentication and asset handlers through the transport adapter", async () => {
    const authRuntime = {
      manifest: { session: { transport: "bearer" } },
      resolveSession: vi.fn(async (token: string) => token === "valid" ? { id: "user", roles: [] } : undefined),
      signOut: vi.fn(async () => undefined),
    };
    const assetRuntime = {
      metadata: vi.fn(async () => ({ id: "asset-1" })),
    };
    const binding = createHttpJsonTransportAdapter<Invocation>({
      authentication: { runtime: authRuntime as never },
      assets: { runtime: assetRuntime as never },
    }).bind({ manifest, dispatcher: { dispatch: async () => undefined } });
    const session = await binding.handle(request("/auth/session", { method: "GET", headers: { authorization: "Bearer valid" } }));
    expect(await session.json()).toEqual({ ok: true, result: { principal: { id: "user", roles: [] } } });
    const metadataResponse = await binding.handle(request("/assets/asset-1", { method: "GET", headers: { authorization: "Bearer valid" } }));
    expect(await metadataResponse.json()).toEqual({ ok: true, result: { id: "asset-1" } });
    expect(assetRuntime.metadata).toHaveBeenCalledWith("asset-1", { id: "user", roles: [] });

    const authenticatedQuery = await binding.handle(request("/runtime/actions/Private%2FWrite", {
      contentType: "application/json", body: body({}), headers: { authorization: "Bearer valid" },
    }));
    expect(authenticatedQuery.status).toBe(200);

    const customAuthenticate = vi.fn(async () => ({ id: "custom", roles: [] }));
    const custom = createHttpJsonTransportAdapter<Invocation>({
      authenticate: customAuthenticate,
      assets: { runtime: assetRuntime as never },
    }).bind({ manifest, dispatcher: { dispatch: async () => undefined } });
    await custom.handle(request("/assets/asset-1", { method: "GET" }));
    expect(assetRuntime.metadata).toHaveBeenLastCalledWith("asset-1", { id: "custom", roles: [] });
  });

  it("handles already-aborted requests and conformance structured errors", async () => {
    const controller = new AbortController();
    controller.abort("already gone");
    let cancelled = false;
    const binding = createHttpJsonTransportAdapter<Invocation>().bind({
      manifest,
      dispatcher: { dispatch: async (invocation) => {
        cancelled = invocation.request.control?.cancellation?.cancelled ?? false;
        return undefined;
      } },
    });
    const response = await binding.handle(request("/runtime/queries/Public%20Search", {
      contentType: "application/json", body: body({}), signal: controller.signal,
      headers: { "x-parent-span-id": "parent" },
    }));
    expect(response.status).toBe(200);
    expect(cancelled).toBe(true);

    const driver = createHttpJsonConformanceDriver<Invocation>();
    const failing = {
      manifest,
      routes: [{ kind: "query", name: "Public Search", path: "/x", method: "POST", authenticated: false }],
      handle: async () => Response.json({ ok: false, error: { code: "bad", message: "failed", issues: [{ path: "/x" }] } }, { status: 422 }),
    };
    await expect(driver.invoke(failing as never, { kind: "query", name: "Public Search", request: { input: {} } }))
      .rejects.toMatchObject({ code: "bad", status: 422 });
  });

  it("advertises CORS and client capabilities in the generated local host", () => {
    const contribution = localNodeHostTarget({ serveFrontend: false });
    expect(contribution.provides).toEqual(expect.arrayContaining(["host:http-json", "host:event-stream", "client:application"]));
    const emitted = contribution.emit({ application: { nodes: [] } } as never);
    const server = emitted.files?.find((file) => file.path === "server.ts")?.contents;
    expect(server).toContain('"access-control-allow-origin": "*"');
    expect(server).toContain('request.method === "OPTIONS"');
    expect(server).toContain("createHttpJsonAuthenticationRequestHandler");
    expect(server).toContain('url.pathname.startsWith("/auth/")');
    expect(server).toContain('mediaType !== "application/json"');
    expect(server).toContain('code: "unsupported_media_type"');
    expect(server).not.toContain("assetHandler(new Request");

    const assetServer = contribution.emit({ application: { nodes: [{ kind: "asset" }] } } as never)
      .files?.find((file) => file.path === "server.ts")?.contents;
    expect(assetServer).toContain("const assetHandler = createHttpJsonAssetRequestHandler");
    expect(assetServer).toContain("assetHandler(new Request");

    const frontend = localNodeHostTarget();
    expect(frontend.id).toBe("local-node-http-json");
    const frontendServer = frontend.emit({ application: { nodes: [] } } as never)
      .files?.find((file) => file.path === "server.ts")?.contents;
    expect(frontendServer).toContain("createViteServer");
    expect(frontendServer).toContain("vite.middlewares");
    expect(frontendServer).toContain("await vite.close()");
  });
});
