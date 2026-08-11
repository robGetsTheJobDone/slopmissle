import { createHmac, createSign, generateKeyPairSync } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  createArgon2PasswordHasher,
  createNodeOidcAdapter,
  createOidcTransactionCodec,
  createPostgresAuthenticationSessionStore,
  createPostgresAuthenticationTokenService,
  createSmtpAuthenticationNotifications,
} from "@slopmissle/auth-node";
import {
  createHttpJsonApplicationClient,
  createHttpJsonAssetClient,
  createHttpJsonAssetRequestHandler,
  createHttpJsonAuthenticationClient,
  createHttpJsonAuthenticationRequestHandler,
  createHttpJsonClientTransport,
  createHttpJsonTransportAdapter,
} from "@slopmissle/http-json";
import {
  assetAnonymousPrincipal,
  AssetRuntimeError,
  createAssetRuntime,
  resolveEnvironmentConfiguration,
  verifyWebhookRequest,
} from "@slopmissle/runtime";

const future = () => Date.now() + 60_000;

const signedJwt = (
  privateKey: ReturnType<typeof generateKeyPairSync>["privateKey"],
  kid: string,
  claims: object,
): string => {
  const header = Buffer.from(JSON.stringify({ alg: "RS256", kid, typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const signature = createSign("RSA-SHA256").update(`${header}.${payload}`).end().sign(privateKey, "base64url");
  return `${header}.${payload}.${signature}`;
};

describe("exact security denial and secret boundaries", () => {
  it("resolves exact configuration boolean and absolute-URL alternatives", () => {
    const descriptor = (environmentKey: string, valueKind: "boolean" | "url") => ({
      id: `configuration.${environmentKey}`, name: environmentKey, environmentKey,
      valueKind, secret: false, required: true,
    });
    expect(resolveEnvironmentConfiguration([
      descriptor("ENABLED", "boolean"), descriptor("ENDPOINT", "url"),
    ], { ENABLED: "true", ENDPOINT: "https://api.test/path" })).toEqual({
      ENABLED: true, ENDPOINT: "https://api.test/path",
    });
    expect(() => resolveEnvironmentConfiguration([descriptor("ENDPOINT", "url")], { ENDPOINT: "mailto:user@example.test" }))
      .toThrow("must be an absolute URL");
  });

  it("rejects signed webhook bodies that are JSON but not envelope records", async () => {
    const definition = {
      id: "webhook.in", name: "Inbound", direction: "receives", events: ["Changed"],
      signing: "hmacSha256", secretConfigurationKeys: ["SECRET"], replayWindowSeconds: 60, replayNamespace: "replay",
    } as const;
    const request = (body: string) => {
      const timestamp = 1;
      const deliveryId = "delivery";
      const digest = createHmac("sha256", "secret")
        .update(`v1.${timestamp}.${deliveryId}.Changed.${body}`)
        .digest("hex");
      return { body, headers: {
        "slopmissle-webhook-signature": `v=1,t=${timestamp},s=${digest}`,
        "slopmissle-webhook-event": "Changed", "slopmissle-webhook-delivery": deliveryId,
      } };
    };
    const setIfAbsent = vi.fn();
    const replay = { setIfAbsent } as never;
    for (const body of ["null", "[]"]) {
      await expect(verifyWebhookRequest(definition as never, request(body), ["secret"], replay, 1_000))
        .rejects.toMatchObject({ code: "invalid_payload" });
    }
    expect(setIfAbsent).not.toHaveBeenCalled();
  });
  it("authenticates password and OIDC ciphertext without exposing or accepting forged secrets", async () => {
    const hasher = await createArgon2PasswordHasher({ memoryCost: 8_192, timeCost: 1 });
    const digest = await hasher.hash("correct horse battery staple");
    await expect(hasher.verify("correct horse battery staple", digest)).resolves.toBe(true);
    await expect(hasher.verify("wrong", digest)).resolves.toBe(false);
    await expect(hasher.verify("wrong", "not-an-argon-digest")).resolves.toBe(false);

    const codec = createOidcTransactionCodec(new Uint8Array(32).fill(23));
    const payload = {
      providerId: "provider.oidc", redirectUri: "https://app.test/auth/callback",
      codeVerifier: "verifier-secret", state: "state-secret", nonce: "nonce-secret", expiresAt: 100,
    };
    const encoded = codec.encode(payload);
    expect(encoded).not.toContain("verifier-secret");
    expect(codec.decode(encoded)).toEqual(payload);
    const parts = encoded.split(".");
    const ciphertext = Buffer.from(parts[3]!, "base64url");
    ciphertext[0] = ciphertext[0]! ^ 1;
    parts[3] = ciphertext.toString("base64url");
    expect(codec.decode(parts.join("."))).toBeUndefined();
    for (const malformed of ["", "v2.a.b.c", `${encoded}.extra`, "v1.%.tag.body"]) {
      expect(codec.decode(malformed)).toBeUndefined();
    }
  });

  it("keeps email actions on the configured origin and redacts delivery failures", async () => {
    const sendMail = vi.fn(async () => { throw new Error("SMTP transcript contains one-time-token"); });
    const notifications = createSmtpAuthenticationNotifications({
      transport: { sendMail } as never,
      from: "security@app.test",
      publicBaseUrl: "https://app.test/root/",
      verificationPath: "/verify",
      passwordResetPath: "/reset",
    });
    const provider = { kind: "password", id: "password", name: "Email", identifierClaim: "email" } as never;
    await expect(notifications.sendIdentifierVerification({
      provider, identifier: "person@example.com", token: "one-time-token",
    })).rejects.toThrow("Authentication notification delivery failed");
    await expect(notifications.sendIdentifierVerification({
      provider, identifier: "person@example.com", token: "one-time-token",
    })).rejects.not.toThrow("one-time-token");
    expect(() => createSmtpAuthenticationNotifications({
      transport: { sendMail: vi.fn() } as never,
      from: "security@app.test", publicBaseUrl: "https://app.test",
      verificationPath: "https://attacker.test/steal",
    })).toThrow("authentication public origin");
    expect(() => createSmtpAuthenticationNotifications({
      transport: { sendMail: vi.fn() } as never,
      from: "security@app.test", publicBaseUrl: "https://app.test",
      passwordResetPath: "//attacker.test/steal",
    })).toThrow("authentication public origin");
    expect(() => createSmtpAuthenticationNotifications({
      smtp: { host: "127.0.0.1", port: 2525 },
      from: "security@app.test", publicBaseUrl: "https://app.test",
    })).not.toThrow();
  });

  it("rejects a cryptographically valid OIDC callback whose ID token has no subject", async () => {
    const provider = {
      kind: "oidc" as const, id: "provider.oidc", name: "Oidc", issuer: "https://issuer.test",
      clientIdConfigurationKey: "CLIENT_ID", clientSecretConfigurationKey: "CLIENT_SECRET",
      scopes: ["openid"], accountLinking: "explicit" as const,
    };
    const key = new Uint8Array(32).fill(9);
    const codec = createOidcTransactionCodec(key);
    const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const jwk = publicKey.export({ format: "jwk" });
    const kid = "security-key";
    const now = Date.now();
    let nonce = "";
    const adapter = createNodeOidcAdapter({
      configuration: { CLIENT_ID: "client", CLIENT_SECRET: "secret" }, transactionKey: key,
      redirectUris: ["https://app.test/auth/callback"], now: () => now,
      fetch: async (input) => {
        const url = String(input);
        if (url.endsWith("/.well-known/openid-configuration")) return Response.json({
          issuer: provider.issuer, authorization_endpoint: `${provider.issuer}/authorize`,
          token_endpoint: `${provider.issuer}/token`, jwks_uri: `${provider.issuer}/jwks`,
          response_types_supported: ["code"], subject_types_supported: ["public"],
          id_token_signing_alg_values_supported: ["RS256"], token_endpoint_auth_methods_supported: ["client_secret_basic"],
        });
        if (url === `${provider.issuer}/token`) return Response.json({
          access_token: "access", token_type: "Bearer",
          id_token: signedJwt(privateKey, kid, {
            iss: provider.issuer, aud: "client", nonce,
            iat: Math.floor(now / 1_000), exp: Math.floor(now / 1_000) + 600,
          }),
        });
        if (url === `${provider.issuer}/jwks`) return Response.json({ keys: [{ ...jwk, kid, use: "sig", alg: "RS256" }] });
        return new Response("not found", { status: 404 });
      },
    });
    const begun = await adapter.begin({ provider, redirectUri: "https://app.test/auth/callback" });
    const transaction = codec.decode(begun.transaction)!;
    nonce = transaction.nonce;
    await expect(adapter.complete({
      provider, redirectUri: "https://app.test/auth/callback", transaction: begun.transaction,
      parameters: { code: "code", state: transaction.state },
    })).rejects.toMatchObject({ code: "invalid_oidc_response", status: 401 });
  });

  it("uses the platform fetch for OIDC discovery when no custom fetch is configured", async () => {
    const provider = {
      kind: "oidc" as const, id: "provider.platform", name: "Platform", issuer: "https://platform-issuer.test",
      clientIdConfigurationKey: "CLIENT_ID", clientSecretConfigurationKey: "CLIENT_SECRET",
      scopes: ["openid"], accountLinking: "explicit" as const,
    };
    const originalFetch = globalThis.fetch;
    const platformFetch = vi.fn(async () => Response.json({
      issuer: provider.issuer, authorization_endpoint: `${provider.issuer}/authorize`,
      token_endpoint: `${provider.issuer}/token`, jwks_uri: `${provider.issuer}/jwks`,
      response_types_supported: ["code"], subject_types_supported: ["public"],
      id_token_signing_alg_values_supported: ["RS256"], token_endpoint_auth_methods_supported: ["client_secret_basic"],
    }));
    globalThis.fetch = platformFetch as never;
    try {
      const adapter = createNodeOidcAdapter({
        configuration: { CLIENT_ID: "client", CLIENT_SECRET: "secret" },
        transactionKey: new Uint8Array(32).fill(4), redirectUris: ["https://app.test/callback"],
      });
      await expect(adapter.begin({ provider, redirectUri: "https://app.test/callback" })).resolves.toHaveProperty("transaction");
      expect(platformFetch).toHaveBeenCalledOnce();
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("stores session and one-time credentials only as digests and denies missing or consumed rows", async () => {
    const calls: Array<{ text: string; values: readonly unknown[] }> = [];
    let sessionRow = true;
    let tokenRow = true;
    const pool = { async query(text: string, values: readonly unknown[] = []) {
      calls.push({ text, values });
      if (text.includes("from slopmissle_auth_sessions") && sessionRow) return { rows: [{
        id: "session-1", principal: { id: "user-1", roles: [] }, issued_at: new Date(1),
        idle_expires_at: new Date(2), absolute_expires_at: new Date(3),
      }] };
      if (text.includes("returning user_id") && tokenRow) return { rows: [{ user_id: "user-1" }] };
      return { rows: [] };
    } } as never;
    const sessions = createPostgresAuthenticationSessionStore(pool);
    const created = await sessions.create({
      principal: { id: "user-1", roles: [] }, issuedAt: 1, idleExpiresAt: 2, absoluteExpiresAt: 3,
    });
    expect(calls[0]!.values).not.toContain(created.token);
    expect(calls[0]!.values[1]).toMatch(/^[a-f0-9]{64}$/);
    await expect(sessions.resolve(created.token)).resolves.toMatchObject({ id: "session-1", principal: { id: "user-1" } });
    sessionRow = false;
    await expect(sessions.resolve(created.token)).resolves.toBeUndefined();
    await sessions.touch("session-1", 4);
    await sessions.revoke(created.token);
    await sessions.revokeUser!("user-1");

    const tokens = createPostgresAuthenticationTokenService(pool, { lifetimeSeconds: 1 });
    const token = await tokens.issue({ purpose: "reset-password", providerId: "password", userId: "user-1" });
    expect(calls.at(-1)!.values).not.toContain(token);
    expect(calls.at(-1)!.values[0]).toMatch(/^[a-f0-9]{64}$/);
    await expect(tokens.consume({ token, purpose: "reset-password", providerId: "password" })).resolves.toEqual({ userId: "user-1" });
    tokenRow = false;
    await expect(tokens.consume({ token, purpose: "reset-password", providerId: "password" })).resolves.toBeUndefined();
  });

  it("keeps bearer authority on control-plane and validated proxy requests only", async () => {
    const requests: Request[] = [];
    const application = createHttpJsonApplicationClient({ baseUrl: "https://api.test", fetch: async (request) => {
      requests.push(request);
      if (new URL(request.url).pathname.endsWith("sign-in")) {
        return Response.json({ ok: true, result: { principal: { id: "user-1", roles: [] }, token: "bearer-secret" } });
      }
      return request.url.includes("/assets/")
        ? Response.json({ ok: true, result: { id: "asset-1" } })
        : new Response("bytes");
    } });
    await application.authentication.password.signIn("Email", { identifier: "a", password: "b" });
    await application.assets.download({ kind: "download", transfer: "direct", assetId: "a", method: "GET", url: "/admin/export", expiresAt: future(), headers: {} });
    await application.assets.upload({ kind: "upload", transfer: "direct", assetId: "a", method: "PUT", url: "/api/profile", expiresAt: future(), headers: {} }, "bytes");
    await application.assets.download({ kind: "download", transfer: "proxy", assetId: "a", method: "GET", url: "/assets/downloads/token", expiresAt: future() });
    expect(requests.slice(1).map((request) => [new URL(request.url).pathname, request.headers.get("authorization"), request.credentials])).toEqual([
      ["/admin/export", null, "omit"], ["/api/profile", null, "omit"], ["/assets/downloads/token", "Bearer bearer-secret", "include"],
    ]);

    const fetch = vi.fn();
    const assets = createHttpJsonAssetClient({ baseUrl: "https://api.test", fetch });
    const symbolGrant = { kind: "download", transfer: "proxy", assetId: "a", method: "GET", url: "/assets/downloads/token", expiresAt: future(), [Symbol("hidden")]: "authority" };
    await expect(assets.download(symbolGrant as never)).rejects.toThrow("string-named data properties");
    await expect(assets.download({ kind: "download", transfer: "proxy", assetId: "a", method: "GET", url: "/assets/downloads/%", expiresAt: future() } as never)).rejects.toThrow("valid token");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("covers application base selection and malformed transport error envelopes", async () => {
    const processEnvironment = process.env;
    const originalApi = processEnvironment.SLOPMISSLE_API_URL;
    const originalExpo = processEnvironment.EXPO_PUBLIC_API_URL;
    const originalLocation = Object.getOwnPropertyDescriptor(globalThis, "location");
    try {
      delete processEnvironment.SLOPMISSLE_API_URL;
      processEnvironment.EXPO_PUBLIC_API_URL = "https://expo.test/";
      expect(createHttpJsonApplicationClient().assetUrl("/a.png")).toBe("https://expo.test/a.png");
      delete processEnvironment.EXPO_PUBLIC_API_URL;
      Object.defineProperty(globalThis, "location", { configurable: true, value: { origin: "https://browser.test/" } });
      expect(createHttpJsonApplicationClient().assetUrl("/a.png")).toBe("https://browser.test/a.png");
      delete (globalThis as { location?: unknown }).location;
      expect(createHttpJsonApplicationClient().assetUrl("/a.png")).toBe("http://127.0.0.1:4173/a.png");
    } finally {
      if (originalApi === undefined) delete processEnvironment.SLOPMISSLE_API_URL;
      else processEnvironment.SLOPMISSLE_API_URL = originalApi;
      if (originalExpo === undefined) delete processEnvironment.EXPO_PUBLIC_API_URL;
      else processEnvironment.EXPO_PUBLIC_API_URL = originalExpo;
      if (originalLocation) Object.defineProperty(globalThis, "location", originalLocation);
      else delete (globalThis as { location?: unknown }).location;
    }

    const transport = createHttpJsonClientTransport({
      baseUrl: "https://api.test",
      fetch: async () => Response.json({ ok: false, error: {} }, { status: 400 }),
    });
    await expect(transport.invoke("query", "Read", {})).rejects.toMatchObject({
      code: "invalid_error_response", message: "HTTP/JSON response did not contain a valid error",
    });
  });

  it("bounds resolved-asset caching and applies bearer headers only after authentication", async () => {
    const requests: Request[] = [];
    const app = createHttpJsonApplicationClient({ baseUrl: "https://api.test", fetch: async (request) => {
      requests.push(request);
      const path = new URL(request.url).pathname;
      if (path.endsWith("sign-in")) return Response.json({ ok: true, result: { principal: { id: "user", roles: [] }, token: "secret" } });
      if (path.startsWith("/assets/") && path.endsWith("/download")) {
        const id = path.split("/")[2]!;
        return Response.json({ ok: true, result: { kind: "download", transfer: "proxy", assetId: id, method: "GET", url: `/assets/downloads/${id}`, expiresAt: future() } });
      }
      return Response.json({ result: "ok" });
    } });
    await expect(app.query("Before", {})).resolves.toBe("ok");
    expect(requests.at(-1)!.headers.get("authorization")).toBeNull();
    await app.authentication.password.signIn("Email", { identifier: "a", password: "b" });
    await expect(app.query("After", {})).resolves.toBe("ok");
    expect(requests.at(-1)!.headers.get("authorization")).toBe("Bearer secret");
    await Promise.all(Array.from({ length: 257 }, (_, index) => app.resolveAssetSource(`asset-${index}`)));
    expect(requests.filter((request) => new URL(request.url).pathname.endsWith("/download"))).toHaveLength(257);
  });

  it("preserves root authentication and asset base paths", async () => {
    const paths: string[] = [];
    const authentication = createHttpJsonAuthenticationClient({
      baseUrl: "https://api.test",
      basePath: "/",
      fetch: async (request) => {
        paths.push(new URL(request.url).pathname);
        return Response.json({ ok: true, result: { principal: null } });
      },
    });
    await expect(authentication.session()).resolves.toBeNull();
    const rootAuthenticationHandler = createHttpJsonAuthenticationRequestHandler({ runtime: {} as never, basePath: "/" });
    await expect(rootAuthenticationHandler(new Request("https://api.test/unrelated", { method: "GET" })))
      .resolves.toBeUndefined();
    await expect(rootAuthenticationHandler(new Request("https://api.test/unrelated", { method: "POST" })))
      .resolves.toBeUndefined();
    await expect(rootAuthenticationHandler(new Request("https://api.test/unknown/provider/operation", {
      method: "POST",
    }))).resolves.toBeUndefined();
    const normalAuthenticationHandler = createHttpJsonAuthenticationRequestHandler({ runtime: {} as never });
    const unknownAuthenticationRoute = await normalAuthenticationHandler(new Request("https://api.test/auth/unknown/provider/operation", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ input: {} }),
    }));
    expect(unknownAuthenticationRoute?.status).toBe(404);

    const assets = createHttpJsonAssetClient({
      baseUrl: "https://api.test",
      basePath: "/",
      fetch: async (request) => {
        paths.push(new URL(request.url).pathname);
        return Response.json({ ok: true, result: { id: "asset" } });
      },
    });
    await expect(assets.metadata("asset")).resolves.toEqual({ id: "asset" });
    expect(paths).toEqual(["/session", "/asset"]);
  });

  it("normalizes every proxy upload error envelope and completion checksum shape", async () => {
    const grant = { kind: "upload", transfer: "proxy", assetId: "a", method: "PUT", url: "/assets/uploads/token", expiresAt: future(), headers: {} } as const;
    for (const { response, expected } of [
      {
        response: () => Response.json({ ok: false }, { status: 400 }),
        expected: { code: "asset_upload_failed", message: "Asset upload failed" },
      },
      {
        response: () => Response.json({ ok: false, error: { code: "custom" } }, { status: 400 }),
        expected: { code: "custom", message: "Asset upload failed" },
      },
      {
        response: () => Response.json({ ok: false, error: { message: "custom message" } }, { status: 400 }),
        expected: { code: "asset_upload_failed", message: "custom message" },
      },
      {
        response: () => new Response("not-json", { status: 500 }),
        expected: { code: "asset_upload_failed", message: "Asset upload failed" },
      },
    ]) {
      const client = createHttpJsonAssetClient({
        baseUrl: "https://api.test",
        fetch: async () => response(),
      });
      await expect(client.upload(grant, "bytes")).rejects.toMatchObject(expected);
    }

    const requests: Request[] = [];
    const client = createHttpJsonAssetClient({ baseUrl: "https://api.test", fetch: async (request) => {
      requests.push(request);
      return Response.json({ ok: true, result: {} });
    } });
    await client.completeUpload("a", "a".repeat(64));
    await client.completeUpload("a");
    expect(requests.slice(-2).map(async (request) => (await request.clone().json()).input)).toHaveLength(2);
    expect(await requests.at(-2)!.clone().json()).toEqual({ input: { checksum: "a".repeat(64) } });
    expect(await requests.at(-1)!.clone().json()).toEqual({ input: {} });
  });

  it("exercises asset handler optional inputs, direct grants, and runtime authentication tokens", async () => {
    const metadata = {
      id: "file", assetId: "asset", assetName: "Asset", blobStoreId: "blob", storageKey: "file",
      filename: "a.png", contentType: "image/png", declaredSize: 1, integrity: "verified",
      state: "ready", scanRequired: false, ownerId: null, createdAt: 0,
    } as const;
    const assetPort = {
      definitions: [],
      beginUpload: vi.fn(async () => ({ metadata, grant: {
        kind: "upload", transfer: "direct", assetId: "file", method: "PUT",
        url: "https://storage.test/upload", expiresAt: future(), headers: {},
      } })),
      writeProxyUpload: vi.fn(), completeUpload: vi.fn(async () => metadata), abortUpload: vi.fn(),
      metadata: vi.fn(async () => metadata), beginDownload: vi.fn(async () => ({
        kind: "download", transfer: "direct", assetId: "file", method: "GET",
        url: "https://storage.test/download", expiresAt: future(), headers: {},
      })),
      readProxyDownload: vi.fn(), recordScan: vi.fn(), delete: vi.fn(),
    };
    const authentication = {
      manifest: { session: { transport: "bearer" } },
      resolveSession: vi.fn(async (token: string) => token === "valid" ? { id: "user", roles: [] } : undefined),
    };
    const handle = createHttpJsonAssetRequestHandler({ runtime: assetPort as never, authentication: authentication as never });
    const jsonRequest = (path: string, input: unknown, headers: HeadersInit = {}) => new Request(`https://api.test${path}`, {
      method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify({ input }),
    });
    const begun = await handle(jsonRequest("/assets/Asset/uploads", {
      filename: "a.png", contentType: "image/png", size: 1, checksum: "a".repeat(64), expiresInSeconds: 30,
    }, { authorization: "Bearer valid" }));
    expect(begun?.status).toBe(201);
    expect(assetPort.beginUpload).toHaveBeenCalledWith("Asset", { id: "user", roles: [] }, expect.objectContaining({ checksum: "a".repeat(64), expiresInSeconds: 30 }));
    expect(await begun?.json()).toMatchObject({ result: { grant: { transfer: "direct", method: "PUT" } } });
    const download = await handle(jsonRequest("/assets/file/download", {}, { authorization: "Bearer valid" }));
    expect(await download?.json()).toMatchObject({ result: { transfer: "direct", method: "GET" } });
    expect((await handle(jsonRequest("/assets/file/complete", null)))?.status).toBe(400);
    expect((await handle(jsonRequest("/assets/file/complete", {})))?.status).toBe(200);
    expect(assetPort.completeUpload).toHaveBeenCalledWith("file", { id: null, roles: [] }, undefined);
  });

  it("parses bearer and cookie sessions without accepting malformed credentials", async () => {
    const runtime = {
      manifest: { session: { transport: "cookie", cookieName: "slopmissle_session", sameSite: "lax" } },
      resolveSession: vi.fn(async (token: string) => token === "cookie token" ? { id: "user", roles: [] } : undefined),
      signOut: vi.fn(),
    };
    const handle = createHttpJsonAuthenticationRequestHandler({ runtime: runtime as never });
    const session = (cookie?: string) => handle(new Request("https://api.test/auth/session", {
      method: "GET", ...(cookie === undefined ? {} : { headers: { cookie } }),
    }));
    expect(await (await session("other=x; broken; slopmissle_session=cookie%20token"))?.json()).toEqual({ ok: true, result: { principal: { id: "user", roles: [] } } });
    expect(await (await session("other=x"))?.json()).toEqual({ ok: true, result: { principal: null } });
    expect(await (await session())?.json()).toEqual({ ok: true, result: { principal: null } });
    const invalid = await handle(new Request("https://api.test/auth/password/Email/sign-in", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ input: null }),
    }));
    expect(invalid?.status).toBe(400);
  });

  it("authenticates generated-host API and asset routes through the composed runtime", async () => {
    const authentication = {
      manifest: { session: { transport: "bearer" } },
      resolveSession: vi.fn(async (token: string) => token === "valid" ? { id: "user", roles: ["Member"] } : undefined),
    };
    const metadata = { id: "file", contentType: "image/png", filename: "a.png" };
    const assets = {
      metadata: vi.fn(async (_id: string, principal: { id: string | null; roles: string[] }) => {
        if (principal.id === null) throw new AssetRuntimeError("asset_access_denied", "Authentication is required", 401);
        return { ...metadata, principal };
      }),
    };
    const manifest = { schemaVersion: 1, definitions: {}, entrypoints: [
      { kind: "query", name: "Private", authenticated: true },
    ] } as never;
    const dispatch = vi.fn(async (invocation: unknown) => invocation);
    const binding = createHttpJsonTransportAdapter({
      authentication: { runtime: authentication as never },
      assets: { runtime: assets as never },
    }).bind({ manifest, dispatcher: { dispatch } });
    const api = (authorization?: string) => binding.handle(new Request("https://api.test/runtime/queries/Private", {
      method: "POST", headers: { "content-type": "application/json", ...(authorization ? { authorization } : {}) },
      body: JSON.stringify({ input: {} }),
    }));
    expect((await api()).status).toBe(401);
    expect((await api("Bearer valid")).status).toBe(200);
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ request: expect.objectContaining({ principal: { id: "user", roles: ["Member"] } }) }));
    const anonymousAsset = await binding.handle(new Request("https://api.test/assets/file", { method: "GET" }));
    expect(anonymousAsset.status).toBe(401);
    const anonymousOnlyBinding = createHttpJsonTransportAdapter({
      assets: { runtime: assets as never },
    }).bind({ manifest, dispatcher: { dispatch } });
    expect((await anonymousOnlyBinding.handle(new Request("https://api.test/assets/file", { method: "GET" }))).status)
      .toBe(401);
    const asset = await binding.handle(new Request("https://api.test/assets/file", { method: "GET", headers: { authorization: "Bearer valid" } }));
    expect(asset.status).toBe(200);
    expect(assets.metadata).toHaveBeenCalledWith("file", { id: "user", roles: ["Member"] });

    const rootDispatch = vi.fn(async (invocation: unknown) => invocation);
    const rootBinding = createHttpJsonTransportAdapter({
      basePath: "/",
      authentication: { runtime: authentication as never, basePath: "/" },
      assets: { runtime: assets as never, basePath: "/" },
    }).bind({ manifest, dispatcher: { dispatch: rootDispatch } });
    const applicationResponse = await rootBinding.handle(new Request("https://api.test/queries/Private", {
      method: "POST", headers: { "content-type": "application/json", authorization: "Bearer valid" },
      body: JSON.stringify({ input: {} }),
    }));
    expect(applicationResponse.status).toBe(200);
    expect(rootDispatch).toHaveBeenCalledOnce();
    const rootAsset = await rootBinding.handle(new Request("https://api.test/file", {
      method: "GET", headers: { authorization: "Bearer valid" },
    }));
    expect(rootAsset.status).toBe(200);
  });

  it("denies malformed asset principals and invalid proxy grants before adapter authority", async () => {
    const definition = { id: "asset.private", kind: "asset", name: "Private", access: "authenticated", ownership: "none", maximumBytes: 4, mediaTypes: ["image/png"], scan: "required", retentionSeconds: 60 } as const;
    const store = { id: "blob", kind: "blobStore", name: "Blob", capabilities: [] } as never;
    const metadata = { id: "file", assetId: definition.id, assetName: definition.name, blobStoreId: "blob", storageKey: "file", filename: "a.png", contentType: "image/png", declaredSize: 1, integrity: "verified", state: "ready", scanRequired: true, ownerId: null, createdAt: 0 } as const;
    const adapter = {
      capabilities: new Set<string>(), beginUpload: vi.fn(), completeUpload: vi.fn(), abortUpload: vi.fn(),
      getMetadata: vi.fn(async () => metadata), createDownloadGrant: vi.fn(), recordScan: vi.fn(), delete: vi.fn(),
    };
    const runtime = createAssetRuntime({ definitions: [definition], stores: [store], bindings: [{ storeId: "blob", assetId: definition.id }] } as never, adapter as never, { now: () => 10 });
    let reads = 0;
    const roles: string[] = [];
    Object.defineProperty(roles, "0", { enumerable: false, value: "system" });
    Object.defineProperty(roles, "length", { value: 1 });
    const invalidLengthRoles = new Proxy([] as string[], {
      ownKeys: () => ["length"],
      getOwnPropertyDescriptor: (target, property) => property === "length"
        ? { value: Number.NaN, writable: true, enumerable: false, configurable: false }
        : Reflect.getOwnPropertyDescriptor(target, property),
    });
    const accessor = { id: null, get roles() { reads += 1; return ["system"]; } };
    await expect(runtime.recordScan("file", true, { id: null, roles } as never)).rejects.toMatchObject({ code: "asset_access_denied", status: 401 });
    await expect(runtime.recordScan("file", true, { id: null, roles: invalidLengthRoles } as never)).rejects.toMatchObject({ code: "asset_access_denied", status: 401 });
    await expect(runtime.recordScan("file", true, accessor as never)).rejects.toMatchObject({ code: "asset_access_denied", status: 401 });
    await expect(runtime.metadata("file", assetAnonymousPrincipal())).rejects.toMatchObject({ code: "asset_access_denied", status: 401 });
    expect(reads).toBe(0);
    expect(adapter.recordScan).not.toHaveBeenCalled();
    await expect(runtime.readProxyDownload("")).rejects.toMatchObject({ code: "unsupported_asset_capability" });
    await expect(runtime.writeProxyUpload("token", new Uint8Array([1]), { contentType: "image/png" })).rejects.toMatchObject({ code: "unsupported_asset_capability" });
    await expect(runtime.beginDownload("file", { id: "user-1", roles: [] }, 0)).rejects.toMatchObject({ code: "invalid_asset_input" });

    const proxyAdapter = { ...adapter, readProxyDownload: vi.fn(), writeProxyUpload: vi.fn() };
    const proxyRuntime = createAssetRuntime({ definitions: [definition], stores: [store], bindings: [{ storeId: "blob", assetId: definition.id }] } as never, proxyAdapter as never, { now: () => 10, authorize: async () => true });
    await expect(proxyRuntime.writeProxyUpload("token", new Uint8Array([1]), { contentType: "IMAGE/PNG" })).resolves.toBeUndefined();
    await expect(proxyRuntime.readProxyDownload("")).rejects.toMatchObject({ code: "invalid_asset_grant" });
    await expect(proxyRuntime.beginUpload("Private", { id: "user-1", roles: [] }, {
      filename: "a.png", contentType: "image/png", size: 1, expiresInSeconds: 3_601,
    })).rejects.toMatchObject({ code: "invalid_asset_input" });
    await expect(proxyRuntime.completeUpload("file", { id: "user-1", roles: [] }, "a".repeat(64))).resolves.toBeUndefined();
    proxyAdapter.getMetadata.mockResolvedValueOnce({ ...metadata, assetId: "asset.missing" } as never);
    await expect(proxyRuntime.metadata("file", { id: "user-1", roles: [] })).rejects.toMatchObject({ code: "asset_not_found" });
    expect(AssetRuntimeError).toBeTypeOf("function");
  });
});
