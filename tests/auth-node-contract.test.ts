import { createSign, generateKeyPairSync, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { compile } from "@slopmissle/dsl";
import {
  cleanupPostgresAuthentication,
  createArgon2PasswordHasher,
  createAuthenticationPostgresPool,
  createNodeAuthentication,
  createNodeOidcAdapter,
  createOidcTransactionCodec,
  createPostgresAuthenticationIdentityStore,
  createPostgresAuthenticationSessionStore,
  createPostgresAuthenticationTokenService,
  createSmtpAuthenticationNotifications,
  decodeOidcTransactionKey,
  migratePostgresAuthentication,
  postgresAuthenticationCleanupSql,
  postgresAuthenticationSchema,
  MAX_AUTHENTICATION_LIFETIME_SECONDS,
} from "@slopmissle/auth-node";
import type { OidcAuthenticationProvider, PasswordAuthenticationProvider } from "@slopmissle/ir";
import { AuthenticationRuntimeError } from "@slopmissle/runtime";
import { describe, expect, it } from "vitest";

interface QueryCall { text: string; values: readonly unknown[] }

function fakePool(handler: (call: QueryCall) => unknown | Promise<unknown>, releaseError?: Error) {
  const calls: QueryCall[] = [];
  let releases = 0;
  const query = async (text: string, values: readonly unknown[] = []) => {
    const call = { text, values };
    calls.push(call);
    const result = await handler(call);
    return result && typeof result === "object" && "rows" in result
      ? result
      : { rows: result ?? [] };
  };
  const client = { query, release() { releases++; if (releaseError) throw releaseError; } };
  return {
    pool: { query, async connect() { return client; } } as never,
    calls,
    get releases() { return releases; },
  };
}

const passwordProvider: PasswordAuthenticationProvider = {
  kind: "password",
  id: "provider.password",
  name: "EmailPassword",
  identifierClaim: "email",
  identifierInput: "email",
  requireVerifiedIdentifier: true,
  passwordReset: true,
  minimumLength: 12,
  maximumLength: 128,
};

const oidcProvider: OidcAuthenticationProvider = {
  kind: "oidc",
  id: "provider.oidc",
  name: "ExampleOidc",
  issuer: "https://issuer.example",
  clientIdConfigurationKey: "OIDC_CLIENT_ID",
  clientSecretConfigurationKey: "OIDC_CLIENT_SECRET",
  scopes: ["openid", "email"],
  accountLinking: "explicit",
};

describe("PostgreSQL authentication stores", () => {
  it("commits identity creation and rolls back unique or unexpected failures", async () => {
    const success = fakePool(() => []);
    const store = createPostgresAuthenticationIdentityStore(success.pool, { initialRoles: ["Member"] });
    const identity = await store.createPasswordIdentity({
      providerId: "password", identifierClaim: "email", identifier: "person@example.com", passwordHash: "digest",
    });
    expect(identity).toMatchObject({ identifier: "person@example.com", identifierVerified: false, passwordHash: "digest" });
    expect(success.calls.map((call) => call.text.trim().split(/\s+/)[0])).toEqual(["begin", "insert", "insert", "commit"]);
    expect(success.calls[1]?.values[1]).toBe(JSON.stringify({ email: "person@example.com" }));
    expect(success.calls[1]?.values[2]).toBe(JSON.stringify(["Member"]));
    expect(success.releases).toBe(1);

    for (const [error, expected] of [
      [{ code: "23505" }, AuthenticationRuntimeError],
      [new Error("database unavailable"), Error],
    ] as const) {
      const failure = fakePool(({ text }) => {
        if (text.includes("slopmissle_auth_password_identities")) throw error;
        return [];
      });
      const failingStore = createPostgresAuthenticationIdentityStore(failure.pool);
      await expect(failingStore.createPasswordIdentity({
        providerId: "password", identifierClaim: "email", identifier: "duplicate@example.com", passwordHash: "digest",
      })).rejects.toBeInstanceOf(expected);
      expect(failure.calls.at(-1)?.text).toBe("rollback");
      expect(failure.releases).toBe(1);
    }

    const beginFailure = fakePool(({ text }) => {
      if (text === "begin") throw new Error("begin failed");
      return [];
    });
    await expect(createPostgresAuthenticationIdentityStore(beginFailure.pool).createPasswordIdentity({
      providerId: "password", identifierClaim: "email", identifier: "begin@example.com", passwordHash: "digest",
    })).rejects.toThrow("begin failed");
    expect(beginFailure.calls.map((call) => call.text)).toEqual(["begin"]);
    expect(beginFailure.releases).toBe(1);

    const commitFailure = fakePool(({ text }) => {
      if (text === "commit") throw new Error("commit failed");
      if (text === "rollback") throw new Error("rollback also failed");
      return [];
    });
    await expect(createPostgresAuthenticationIdentityStore(commitFailure.pool).createPasswordIdentity({
      providerId: "password", identifierClaim: "email", identifier: "commit@example.com", passwordHash: "digest",
    })).rejects.toThrow("commit failed");
    expect(commitFailure.calls.slice(-2).map((call) => call.text)).toEqual(["commit", "rollback"]);
    expect(commitFailure.releases).toBe(1);

    const workAndReleaseFailure = fakePool(({ text }) => {
      if (text.includes("slopmissle_auth_password_identities")) throw new Error("work failed");
      return [];
    }, new Error("release failed"));
    await expect(createPostgresAuthenticationIdentityStore(workAndReleaseFailure.pool).createPasswordIdentity({
      providerId: "password", identifierClaim: "email", identifier: "work@example.com", passwordHash: "digest",
    })).rejects.toThrow("work failed");
    expect(workAndReleaseFailure.releases).toBe(1);

    const releaseOnlyFailure = fakePool(() => [], new Error("release failed"));
    await expect(createPostgresAuthenticationIdentityStore(releaseOnlyFailure.pool).createPasswordIdentity({
      providerId: "password", identifierClaim: "email", identifier: "release@example.com", passwordHash: "digest",
    })).rejects.toThrow("release failed");
    expect(releaseOnlyFailure.calls.at(-1)?.text).toBe("commit");
    expect(releaseOnlyFailure.releases).toBe(1);
  });

  it("finds, verifies, updates, disables, and creates external identities", async () => {
    let externalLookup = 0;
    const database = fakePool(({ text }) => {
      if (text.includes("from slopmissle_auth_password_identities")) return [{
        user_id: "user-1", identifier: "person@example.com", identifier_verified: true,
        password_hash: "digest", disabled: true,
      }];
      if (text.includes("from slopmissle_auth_external_identities")) {
        externalLookup++;
        return externalLookup === 1 ? [] : [{
          user_id: "user-existing", issuer: "https://issuer.example", subject: "subject", disabled: false,
        }];
      }
      if (text.includes("select id, roles, claims, disabled")) return [{
        id: "user-1", roles: ["Member", 7], claims: { email: "person@example.com" }, disabled: false,
      }];
      return [];
    });
    const store = createPostgresAuthenticationIdentityStore(database.pool);
    await expect(store.findPasswordIdentity("password", "person@example.com")).resolves.toMatchObject({
      userId: "user-1", identifierVerified: true, disabled: true,
    });
    await expect(createPostgresAuthenticationIdentityStore(fakePool(() => []).pool)
      .findPasswordIdentity("password", "missing@example.com")).resolves.toBeUndefined();
    await store.setIdentifierVerified("user-1", "password");
    await store.updatePassword("user-1", "password", "new-digest");
    await expect(store.findExternalIdentity("https://issuer.example", "missing")).resolves.toBeUndefined();
    await expect(store.principalForUser("user-1")).resolves.toEqual({
      id: "user-1", roles: ["Member"], claims: { email: "person@example.com" },
    });
    expect(database.calls.some((call) => call.text.includes("identifier_verified = true"))).toBe(true);
    expect(database.calls.some((call) => call.values.includes("new-digest"))).toBe(true);

    const disabled = fakePool(({ text }) => text.includes("select id, roles")
      ? [{ id: "disabled", roles: [], claims: {}, disabled: true }]
      : []);
    await expect(createPostgresAuthenticationIdentityStore(disabled.pool).principalForUser("disabled"))
      .resolves.toBeUndefined();
    const malformedPrincipal = fakePool(({ text }) => text.includes("select id, roles")
      ? [{ id: "malformed", roles: "not-json", claims: [], disabled: false }]
      : []);
    await expect(createPostgresAuthenticationIdentityStore(malformedPrincipal.pool).principalForUser("malformed"))
      .resolves.toEqual({ id: "malformed", roles: [], claims: {} });

    const externalSuccess = fakePool(() => []);
    await expect(createPostgresAuthenticationIdentityStore(externalSuccess.pool).createExternalIdentity({
      providerId: "oidc", issuer: "https://issuer.example", subject: "new-subject", claims: { email: "new@example.com" },
    })).resolves.toMatchObject({ issuer: "https://issuer.example", subject: "new-subject" });
    expect(externalSuccess.calls.at(-1)?.text).toBe("commit");

    const conflict = fakePool(({ text }) => {
      if (text.includes("slopmissle_auth_external_identities") && text.trimStart().startsWith("insert")) {
        throw { code: "23505" };
      }
      if (text.includes("from slopmissle_auth_external_identities")) return [{
        user_id: "user-existing", issuer: "https://issuer.example", subject: "subject", disabled: false,
      }];
      return [];
    });
    await expect(createPostgresAuthenticationIdentityStore(conflict.pool).createExternalIdentity({
      providerId: "oidc", issuer: "https://issuer.example", subject: "subject", claims: { email: "person@example.com" },
    })).resolves.toMatchObject({ userId: "user-existing" });
    expect(conflict.calls.some((call) => call.text === "rollback")).toBe(true);

    const orphanedConflict = fakePool(({ text }) => {
      if (text.includes("slopmissle_auth_external_identities") && text.trimStart().startsWith("insert")) throw { code: "23505" };
      return [];
    });
    await expect(createPostgresAuthenticationIdentityStore(orphanedConflict.pool).createExternalIdentity({
      providerId: "oidc", issuer: "https://issuer.example", subject: "orphaned", claims: {},
    })).rejects.toMatchObject({ code: "invalid_request", status: 409 });

    const externalFailure = fakePool(({ text }) => {
      if (text.includes("slopmissle_auth_external_identities") && text.trimStart().startsWith("insert")) {
        throw new Error("external identity unavailable");
      }
      return [];
    });
    await expect(createPostgresAuthenticationIdentityStore(externalFailure.pool).createExternalIdentity({
      providerId: "oidc", issuer: "https://issuer.example", subject: "failed", claims: {},
    })).rejects.toThrow("external identity unavailable");
    expect(externalFailure.calls.at(-1)?.text).toBe("rollback");
  });

  it("stores session digests and denies expired or disabled-user sessions", async () => {
    let resolvedRows: unknown[] = [{
      id: "session-1", principal: { id: "user-1", roles: ["Member"] }, issued_at: new Date(1_000),
      idle_expires_at: new Date(2_000), absolute_expires_at: new Date(3_000),
    }];
    const database = fakePool(({ text }) => text.includes("from slopmissle_auth_sessions") ? resolvedRows : []);
    const sessions = createPostgresAuthenticationSessionStore(database.pool);
    const credential = await sessions.create({
      principal: { id: "user-1", roles: ["Member"] }, issuedAt: 1_000, idleExpiresAt: 2_000, absoluteExpiresAt: 3_000,
    });
    expect(credential.token).not.toBe(database.calls[0]?.values[1]);
    expect(database.calls[0]?.values[1]).toMatch(/^[a-f0-9]{64}$/);
    await expect(sessions.resolve(credential.token)).resolves.toMatchObject({ id: "session-1", idleExpiresAt: 2_000 });
    const resolveSql = database.calls[1]!.text;
    expect(resolveSql).toContain("u.disabled = false");
    expect(resolveSql).toContain("s.idle_expires_at > now()");
    expect(resolveSql).toContain("s.absolute_expires_at > now()");
    resolvedRows = [];
    await expect(sessions.resolve("expired-or-disabled")).resolves.toBeUndefined();
    await sessions.touch("session-1", 4_000);
    await sessions.revoke(credential.token);
    await sessions.revokeUser!("user-1");
    expect(database.calls.some((call) => call.text.includes("least($2, absolute_expires_at)"))).toBe(true);
    expect(database.calls.filter((call) => call.text.includes("delete from slopmissle_auth_sessions"))).toHaveLength(2);
  });

  it("issues expiring one-time tokens and consumes each digest at most once", async () => {
    let consumes = 0;
    const database = fakePool(({ text }) => text.includes("update slopmissle_auth_tokens")
      ? (consumes++ === 0 ? [{ user_id: "user-1" }] : [])
      : []);
    const tokens = createPostgresAuthenticationTokenService(database.pool, { lifetimeSeconds: 90 });
    const token = await tokens.issue({ purpose: "reset-password", providerId: "password", userId: "user-1" });
    expect(database.calls[0]?.values[0]).toMatch(/^[a-f0-9]{64}$/);
    expect(database.calls[0]?.values).not.toContain(token);
    expect(database.calls[0]?.values[4]).toBe(90);
    await expect(tokens.consume({ purpose: "reset-password", providerId: "password", token }))
      .resolves.toEqual({ userId: "user-1" });
    await expect(tokens.consume({ purpose: "reset-password", providerId: "password", token }))
      .resolves.toBeUndefined();
    expect(database.calls[1]?.text).toContain("consumed_at is null and expires_at > now()");
    expect(() => createPostgresAuthenticationTokenService(database.pool, {
      lifetimeSeconds: MAX_AUTHENTICATION_LIFETIME_SECONDS,
    })).not.toThrow();
    for (const lifetimeSeconds of [0, -1, 1.5, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER, Number.MAX_VALUE]) {
      expect(() => createPostgresAuthenticationTokenService(database.pool, { lifetimeSeconds }))
        .toThrow("positive integer no greater");
    }
  });
});

describe("authentication security utilities", () => {
  it("migrates, cleans up, validates pool configuration, and decodes keys", async () => {
    const database = fakePool(() => []);
    await migratePostgresAuthentication(database.pool);
    await cleanupPostgresAuthentication(database.pool);
    expect(database.calls.map((call) => call.text)).toEqual([
      postgresAuthenticationSchema, postgresAuthenticationCleanupSql,
    ]);
    expect([...decodeOidcTransactionKey(Buffer.alloc(32, 3).toString("base64url"))]).toEqual([...new Uint8Array(32).fill(3)]);
    expect(() => decodeOidcTransactionKey("short")).toThrow("32-byte secret");
    expect(() => decodeOidcTransactionKey(`${Buffer.alloc(32, 3).toString("base64url")}=`)).toThrow("32-byte secret");
    expect(() => createAuthenticationPostgresPool({ max: 0 })).toThrow("positive integer");
    expect(() => createAuthenticationPostgresPool({ connectionString: "https://database.example" }))
      .toThrow("postgres: or postgresql:");
    expect(() => createAuthenticationPostgresPool({ connectionString: "not a URL" })).toThrow("valid PostgreSQL URL");
    const pool = createAuthenticationPostgresPool({ connectionString: "postgresql://user:password@localhost/database", max: 1 });
    await pool.end();
  });

  it("rejects malformed password hashes and transaction ciphertext", async () => {
    const defaultHasher = await createArgon2PasswordHasher();
    expect(defaultHasher.dummyHash).toContain("$m=19456,p=1,t=2$");
    expect(Buffer.from(defaultHasher.dummyHash.split("$").at(-1)!, "base64")).toHaveLength(32);
    const hasher = await createArgon2PasswordHasher({ memoryCost: 8_192, timeCost: 1, parallelism: 1 });
    const digest = await hasher.hash("password");
    await expect(hasher.verify("password", digest)).resolves.toBe(true);
    await expect(hasher.verify("password", "not-an-argon-hash")).resolves.toBe(false);
    expect(() => createOidcTransactionCodec(new Uint8Array(31))).toThrow("exactly 32 bytes");
    const codec = createOidcTransactionCodec(new Uint8Array(32).fill(4));
    const encoded = codec.encode({
      providerId: "oidc", redirectUri: "https://app.example/callback", codeVerifier: "verifier",
      state: "state", nonce: "nonce", expiresAt: 10,
    });
    expect(codec.decode(encoded)).toMatchObject({ providerId: "oidc", state: "state" });
    expect(codec.decode(codec.encode({
      providerId: "oidc", redirectUri: "https://app.example/callback", codeVerifier: "verifier",
      state: "state", nonce: "nonce", expiresAt: "not-a-number",
    } as never))).toBeUndefined();
    const encodedParts = encoded.split(".");
    const tamperedCiphertext = Buffer.from(encodedParts[3]!, "base64url");
    tamperedCiphertext[0] = tamperedCiphertext[0]! ^ 1;
    encodedParts[3] = tamperedCiphertext.toString("base64url");
    const tampered = encodedParts.join(".");
    expect(codec.decode(tampered)).toBeUndefined();
    for (const malformed of ["", "v2.a.b.c", `${encoded}.extra`, "v1.***.***.***"] ) {
      expect(codec.decode(malformed)).toBeUndefined();
    }
  });

  it("redacts one-time credentials from notification delivery errors", async () => {
    const messages: Array<Record<string, unknown>> = [];
    const notifications = createSmtpAuthenticationNotifications({
      transport: {
        async sendMail(message: Record<string, unknown>) {
          messages.push(message);
          if (messages.length === 2) throw new Error(JSON.stringify(message));
          return {};
        },
      } as never,
      from: "security@app.example", publicBaseUrl: "https://app.example/base/", applicationName: "Journal",
      verificationPath: "/custom-verify", passwordResetPath: "/custom-reset",
    });
    await notifications.sendIdentifierVerification({
      provider: passwordProvider, identifier: "person@example.com", token: "verify secret",
    });
    expect(messages[0]?.text).toContain("/custom-verify?provider=EmailPassword&token=verify+secret");
    const reset = notifications.sendPasswordReset({
      provider: passwordProvider, identifier: "person@example.com", token: "reset secret",
    });
    await expect(reset).rejects.toThrow("Authentication notification delivery failed");
    await expect(reset).rejects.not.toThrow("reset secret");
    const defaults: Array<Record<string, unknown>> = [];
    const defaultNotifications = createSmtpAuthenticationNotifications({
      transport: { async sendMail(message: Record<string, unknown>) { defaults.push(message); return {}; } } as never,
      from: "security@app.example", publicBaseUrl: "https://app.example",
    });
    await defaultNotifications.sendIdentifierVerification({
      provider: passwordProvider, identifier: "person@example.com", token: "token",
    });
    expect(defaults[0]).toMatchObject({ subject: "Verify your Application account" });
    expect(() => createSmtpAuthenticationNotifications({
      from: "security@app.example", publicBaseUrl: "https://app.example",
    })).toThrow("SMTP configuration or an existing Nodemailer transport is required");
    expect(() => createSmtpAuthenticationNotifications({
      transport: { async sendMail() { return {}; } } as never,
      from: "security@app.example", publicBaseUrl: "https://app.example",
      verificationPath: "https://attacker.example/collect",
    })).toThrow("Verification path must resolve on the authentication public origin");
    expect(() => createSmtpAuthenticationNotifications({
      transport: { async sendMail() { return {}; } } as never,
      from: "security@app.example", publicBaseUrl: "https://app.example",
      passwordResetPath: "//attacker.example/collect",
    })).toThrow("Password reset path must resolve on the authentication public origin");
  });
});

function jwt(privateKey: ReturnType<typeof generateKeyPairSync>["privateKey"], kid: string, claims: object): string {
  const header = Buffer.from(JSON.stringify({ alg: "RS256", kid, typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const signature = createSign("RSA-SHA256").update(`${header}.${payload}`).end().sign(privateKey, "base64url");
  return `${header}.${payload}.${signature}`;
}

describe("configured Node OIDC adapter", () => {
  it("discovers, creates PKCE state, verifies callback claims, and caches discovery", async () => {
    const transactionKey = new Uint8Array(32).fill(9);
    const codec = createOidcTransactionCodec(transactionKey);
    const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const jwk = publicKey.export({ format: "jwk" });
    const kid = "test-key";
    const clock = Date.now();
    const epochSeconds = Math.floor(clock / 1_000);
    let nonce = "";
    const requests: string[] = [];
    const fetch: NonNullable<Parameters<typeof createNodeOidcAdapter>[0]["fetch"]> = async (input) => {
      const url = input;
      requests.push(url);
      if (url.endsWith("/.well-known/openid-configuration")) return Response.json({
        issuer: oidcProvider.issuer,
        authorization_endpoint: `${oidcProvider.issuer}/authorize`,
        token_endpoint: `${oidcProvider.issuer}/token`,
        jwks_uri: `${oidcProvider.issuer}/jwks`,
        response_types_supported: ["code"],
        subject_types_supported: ["public"],
        id_token_signing_alg_values_supported: ["RS256"],
        token_endpoint_auth_methods_supported: ["client_secret_basic"],
      });
      if (url === `${oidcProvider.issuer}/token`) return Response.json({
        access_token: "access-token", token_type: "Bearer",
        id_token: jwt(privateKey, kid, {
          iss: oidcProvider.issuer, aud: "client-id", sub: "subject-1", nonce,
          iat: epochSeconds, exp: epochSeconds + 600, email: "person@example.com",
        }),
      });
      if (url === `${oidcProvider.issuer}/jwks`) return Response.json({
        keys: [{ ...jwk, kid, use: "sig", alg: "RS256" }],
      });
      return new Response("not found", { status: 404 });
    };
    const adapter = createNodeOidcAdapter({
      configuration: { OIDC_CLIENT_ID: "client-id", OIDC_CLIENT_SECRET: "client-secret" },
      transactionKey, redirectUris: ["https://app.example/auth/callback"],
      transactionLifetimeSeconds: 60, now: () => clock, fetch,
    });
    const begun = await adapter.begin({ provider: oidcProvider, redirectUri: "https://app.example/auth/callback" });
    expect(begun.authorizationUrl).toContain("code_challenge=");
    const saved = codec.decode(begun.transaction)!;
    nonce = saved.nonce;
    expect(saved).toMatchObject({ providerId: oidcProvider.id, expiresAt: clock + 60_000 });
    const result = await adapter.complete({
      provider: oidcProvider, redirectUri: "https://app.example/auth/callback",
      transaction: begun.transaction, parameters: { code: "authorization-code", state: saved.state },
    });
    expect(result).toEqual({
      issuer: oidcProvider.issuer, subject: "subject-1",
      claims: expect.objectContaining({ email: "person@example.com", sub: "subject-1" }),
    });
    expect(requests.filter((url) => url.includes("openid-configuration"))).toHaveLength(1);
  });

  it("fails closed for invalid redirects, expiry, discovery, callbacks, and claims", async () => {
    let now = 1_000;
    const failingFetch: NonNullable<Parameters<typeof createNodeOidcAdapter>[0]["fetch"]> = async () => { throw new Error("secret upstream failure"); };
    const unavailable = createNodeOidcAdapter({
      configuration: { OIDC_CLIENT_ID: "client-id", OIDC_CLIENT_SECRET: "client-secret" },
      transactionKey: new Uint8Array(32).fill(1), redirectUris: ["https://app.example/callback"],
      fetch: failingFetch,
    });
    await expect(unavailable.begin({ provider: oidcProvider, redirectUri: "https://app.example/callback" }))
      .rejects.toMatchObject({ code: "provider_not_supported", message: "OIDC provider is unavailable", status: 503 });
    await expect(unavailable.begin({ provider: oidcProvider, redirectUri: "not a URL" }))
      .rejects.toMatchObject({ code: "invalid_request", status: 400 });
    await expect(unavailable.begin({ provider: oidcProvider, redirectUri: "https://app.example/not-allowed" }))
      .rejects.toMatchObject({ code: "invalid_request", status: 400 });
    const unconfiguredKey = new Uint8Array(32).fill(8);
    const unconfigured = createNodeOidcAdapter({
      configuration: {}, transactionKey: unconfiguredKey, redirectUris: ["https://app.example/callback"], now: () => 10,
    });
    const forged = createOidcTransactionCodec(unconfiguredKey).encode({
      providerId: oidcProvider.id, redirectUri: "https://app.example/callback", codeVerifier: "verifier",
      state: "state", nonce: "nonce", expiresAt: 20,
    });
    await expect(unconfigured.complete({
      provider: oidcProvider, redirectUri: "https://app.example/callback", transaction: forged,
      parameters: { code: "code", state: "state" },
    })).rejects.toMatchObject({ code: "provider_not_supported", status: 503 });

    const discoveryOnly: NonNullable<Parameters<typeof createNodeOidcAdapter>[0]["fetch"]> = async (input) => {
      const url = input;
      if (url.includes("openid-configuration")) return Response.json({
        issuer: oidcProvider.issuer, authorization_endpoint: `${oidcProvider.issuer}/authorize`,
        token_endpoint: `${oidcProvider.issuer}/token`, jwks_uri: `${oidcProvider.issuer}/jwks`,
        response_types_supported: ["code"], subject_types_supported: ["public"],
        id_token_signing_alg_values_supported: ["RS256"], token_endpoint_auth_methods_supported: ["client_secret_basic"],
      });
      return new Response("invalid callback", { status: 400 });
    };
    const adapter = createNodeOidcAdapter({
      configuration: { OIDC_CLIENT_ID: "client-id", OIDC_CLIENT_SECRET: "client-secret" },
      transactionKey: new Uint8Array(32).fill(2), redirectUris: ["https://app.example/callback"],
      transactionLifetimeSeconds: 1, now: () => now, fetch: discoveryOnly,
    });
    const begun = await adapter.begin({ provider: oidcProvider, redirectUri: "https://app.example/callback" });
    now = 2_000;
    await expect(adapter.complete({
      provider: oidcProvider, redirectUri: "https://app.example/callback", transaction: begun.transaction,
      parameters: { code: "code", state: "wrong" },
    })).rejects.toMatchObject({ code: "invalid_oidc_response", message: "OIDC transaction is invalid or expired" });
    now = 1_500;
    await expect(adapter.complete({
      provider: oidcProvider, redirectUri: "https://app.example/callback", transaction: begun.transaction,
      parameters: { code: "code", state: "wrong" },
    })).rejects.toMatchObject({ code: "invalid_oidc_response", message: "OIDC response could not be verified" });

    expect(() => createNodeOidcAdapter({
      configuration: {}, transactionKey: new Uint8Array(32), redirectUris: [],
      transactionLifetimeSeconds: MAX_AUTHENTICATION_LIFETIME_SECONDS,
    })).not.toThrow();
    for (const lifetime of [0, -1, 1.5, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER, Number.MAX_VALUE]) {
      expect(() => createNodeOidcAdapter({
        configuration: {}, transactionKey: new Uint8Array(32), redirectUris: [],
        transactionLifetimeSeconds: lifetime,
      })).toThrow("positive integer no greater");
    }
  });

  it("deduplicates concurrent discovery but evicts rejected discoveries for retry", async () => {
    let calls = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const metadata = {
      issuer: oidcProvider.issuer, authorization_endpoint: `${oidcProvider.issuer}/authorize`,
      token_endpoint: `${oidcProvider.issuer}/token`, jwks_uri: `${oidcProvider.issuer}/jwks`,
      response_types_supported: ["code"], subject_types_supported: ["public"],
      id_token_signing_alg_values_supported: ["RS256"], token_endpoint_auth_methods_supported: ["client_secret_basic"],
    };
    const concurrent = createNodeOidcAdapter({
      configuration: { OIDC_CLIENT_ID: "client", OIDC_CLIENT_SECRET: "secret" },
      transactionKey: new Uint8Array(32).fill(7), redirectUris: ["https://app.example/callback"],
      fetch: async () => { calls++; await gate; return Response.json(metadata); },
    });
    const first = concurrent.begin({ provider: oidcProvider, redirectUri: "https://app.example/callback" });
    const second = concurrent.begin({ provider: oidcProvider, redirectUri: "https://app.example/callback" });
    release();
    await Promise.all([first, second]);
    expect(calls).toBe(1);

    let retryCalls = 0;
    const retrying = createNodeOidcAdapter({
      configuration: { OIDC_CLIENT_ID: "client", OIDC_CLIENT_SECRET: "secret" },
      transactionKey: new Uint8Array(32).fill(6), redirectUris: ["https://app.example/callback"],
      fetch: async () => {
        retryCalls++;
        if (retryCalls === 1) throw new Error("temporary outage");
        return Response.json(metadata);
      },
    });
    await expect(retrying.begin({ provider: oidcProvider, redirectUri: "https://app.example/callback" }))
      .rejects.toMatchObject({ code: "provider_not_supported" });
    await expect(retrying.begin({ provider: oidcProvider, redirectUri: "https://app.example/callback" }))
      .resolves.toHaveProperty("authorizationUrl");
    expect(retryCalls).toBe(2);
  });
});

describe("composed Node authentication", () => {
  it("constructs every adapter while forwarding deterministic options", async () => {
    const manifest = compile(`app AuthContract
identity User { claim email: string }
authentication Auth {
  principal User
  provider password Password { identifier email input email verifyIdentifier passwordReset minimumLength 12 maximumLength 128 }
  session Browser { transport cookie cookieName "session" sameSite lax idleTimeoutSeconds 60 absoluteTimeoutSeconds 600 rotateOn login }
}`).authentication!;
    const database = fakePool(() => []);
    const result = await createNodeAuthentication({
      manifest, pool: database.pool, configuration: {}, oidcTransactionKey: new Uint8Array(32).fill(5),
      oidcRedirectUris: ["https://app.example/callback"], notifications: {
        async sendIdentifierVerification() {}, async sendPasswordReset() {},
      },
      passwordHashing: { memoryCost: 8_192, timeCost: 1, parallelism: 1 },
      tokenLifetimeSeconds: 120, oidcTransactionLifetimeSeconds: 30, now: () => 123,
      initialRoles: ["Member"], oidcFetch: async () => new Response("not used"),
    });
    expect(result.runtime.manifest).toBe(manifest);
    expect(result.adapters).toMatchObject({ identities: expect.any(Object), sessions: expect.any(Object), oidc: expect.any(Object) });
    const defaults = await createNodeAuthentication({
      manifest, pool: database.pool, configuration: {}, oidcTransactionKey: new Uint8Array(32).fill(6),
      oidcRedirectUris: ["https://app.example/callback"], notifications: {
        async sendIdentifierVerification() {}, async sendPasswordReset() {},
      },
      passwordHashing: { memoryCost: 8_192, timeCost: 1, parallelism: 1 },
    });
    expect(defaults.runtime.manifest).toBe(manifest);
    const compositionBase = {
      manifest, pool: database.pool, configuration: {}, oidcTransactionKey: new Uint8Array(32).fill(6),
      oidcRedirectUris: ["https://app.example/callback"], notifications: {
        async sendIdentifierVerification() {}, async sendPasswordReset() {},
      },
      passwordHashing: { memoryCost: 8_192, timeCost: 1, parallelism: 1 },
    };
    await expect(createNodeAuthentication({
      ...compositionBase, tokenLifetimeSeconds: Number.MAX_SAFE_INTEGER,
    })).rejects.toThrow("Authentication token lifetime must be a positive integer no greater");
    await expect(createNodeAuthentication({
      ...compositionBase, oidcTransactionLifetimeSeconds: Number.MAX_VALUE,
    })).rejects.toThrow("OIDC transaction lifetime must be a positive integer no greater");
  });
});

describe("real PostgreSQL authentication contract", () => {
  it.runIf(Boolean(process.env.SLOPMISSLE_POSTGRES_TEST_URL))(
    "atomically consumes tokens and enforces disabled/expiry session boundaries",
    async () => {
      const admin = new Pool({ connectionString: process.env.SLOPMISSLE_POSTGRES_TEST_URL! });
      const schema = `slopmissle_auth_${randomUUID().replaceAll("-", "")}`;
      await admin.query(`create schema ${schema}`);
      const pool = new Pool({
        connectionString: process.env.SLOPMISSLE_POSTGRES_TEST_URL!,
        options: `-c search_path=${schema}`,
      });
      try {
        await migratePostgresAuthentication(pool);
        await pool.query("insert into slopmissle_auth_users (id) values ('user-1')");
        const tokens = createPostgresAuthenticationTokenService(pool, { lifetimeSeconds: 60 });
        const token = await tokens.issue({ purpose: "reset-password", providerId: "password", userId: "user-1" });
        const consumed = await Promise.all(Array.from({ length: 8 }, () =>
          tokens.consume({ purpose: "reset-password", providerId: "password", token })
        ));
        expect(consumed.filter(Boolean)).toEqual([{ userId: "user-1" }]);

        const sessions = createPostgresAuthenticationSessionStore(pool);
        const active = await sessions.create({
          principal: { id: "user-1", roles: [] }, issuedAt: Date.now() - 1_000,
          idleExpiresAt: Date.now() + 60_000, absoluteExpiresAt: Date.now() + 120_000,
        });
        await expect(sessions.resolve(active.token)).resolves.toBeDefined();
        await pool.query("update slopmissle_auth_users set disabled = true where id = 'user-1'");
        await expect(sessions.resolve(active.token)).resolves.toBeUndefined();
        await pool.query("update slopmissle_auth_users set disabled = false where id = 'user-1'");
        await pool.query("update slopmissle_auth_sessions set idle_expires_at = now() where id = $1", [active.session.id]);
        await expect(sessions.resolve(active.token)).resolves.toBeUndefined();
      } finally {
        await pool.end();
        await admin.query(`drop schema ${schema} cascade`);
        await admin.end();
      }
    },
    30_000,
  );
});
