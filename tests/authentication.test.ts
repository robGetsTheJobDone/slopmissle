import { describe, expect, it } from "vitest";
import { compile, CompileError } from "@slopmissle/dsl";
import {
  createAuthenticationRuntime,
  AuthenticationRuntimeError,
  type AuthenticationIdentityStore,
  type AuthenticationRuntimeAdapters,
  type AuthenticationSessionRecord,
} from "@slopmissle/runtime";
import { createHttpJsonTransportAdapter } from "@slopmissle/http-json";
import type { AuthenticationManifest } from "@slopmissle/ir";
import { emitTypeScript, emitHttpJsonClient } from "@slopmissle/typescript";

const source = `app Journal
identity User {
  claim email: string
  claim roles: string many
}
authentication AppAuth {
  principal User
  provider password EmailPassword {
    identifier email
    input email
    verifyIdentifier
    passwordReset
    minimumLength 12
    maximumLength 128
  }
  provider oidc Google {
    issuer "https://accounts.google.com"
    clientId "GOOGLE_CLIENT_ID"
    clientSecret "GOOGLE_CLIENT_SECRET"
    scopes "openid", "email", "profile"
    accountLinking explicit
  }
  session BrowserSession {
    transport cookie
    cookieName "slopmissle_session"
    sameSite lax
    idleTimeoutSeconds 3600
    absoluteTimeoutSeconds 86400
    rotateOn login, privilegeChange, passwordChange
  }
}`;

const manifest = compile(source).authentication!;

function memoryAdapters() {
  let nextUser = 1;
  let nextSession = 1;
  let nextToken = 1;
  const passwordIdentities = new Map<string, {
    userId: string;
    identifier: string;
    identifierVerified: boolean;
    passwordHash: string;
  }>();
  const externalIdentities = new Map<string, {
    userId: string;
    issuer: string;
    subject: string;
  }>();
  const principals = new Map<string, { id: string; roles: string[]; claims: { email?: string } }>();
  const sessions = new Map<string, AuthenticationSessionRecord>();
  const sessionTokens = new Map<string, string>();
  const tokens = new Map<string, { purpose: "verify-identifier" | "reset-password"; providerId: string; userId: string }>();
  const notifications: Array<{ kind: "verify" | "reset"; token: string }> = [];
  let verifyCalls = 0;

  const identities: AuthenticationIdentityStore = {
    async findPasswordIdentity(providerId, identifier) {
      return passwordIdentities.get(`${providerId}:${identifier}`);
    },
    async createPasswordIdentity(input) {
      const userId = `user-${nextUser++}`;
      const identity = {
        userId,
        identifier: input.identifier,
        identifierVerified: false,
        passwordHash: input.passwordHash,
      };
      passwordIdentities.set(`${input.providerId}:${input.identifier}`, identity);
      principals.set(userId, { id: userId, roles: ["Author"], claims: { email: input.identifier } });
      return identity;
    },
    async setIdentifierVerified(userId, providerId) {
      for (const [key, identity] of passwordIdentities) {
        if (key.startsWith(`${providerId}:`) && identity.userId === userId) identity.identifierVerified = true;
      }
    },
    async updatePassword(userId, providerId, passwordHash) {
      for (const [key, identity] of passwordIdentities) {
        if (key.startsWith(`${providerId}:`) && identity.userId === userId) identity.passwordHash = passwordHash;
      }
    },
    async findExternalIdentity(issuer, subject) {
      return externalIdentities.get(`${issuer}:${subject}`);
    },
    async createExternalIdentity(input) {
      const userId = `user-${nextUser++}`;
      const identity = { userId, issuer: input.issuer, subject: input.subject };
      externalIdentities.set(`${input.issuer}:${input.subject}`, identity);
      const email = input.claims.email;
      principals.set(userId, {
        id: userId,
        roles: [],
        claims: typeof email === "string" ? { email } : {},
      });
      return identity;
    },
    async principalForUser(userId) {
      return principals.get(userId);
    },
  };

  const adapters: AuthenticationRuntimeAdapters = {
    identities,
    passwords: {
      dummyHash: "hash:dummy-password",
      async hash(password) { return `hash:${password}`; },
      async verify(password, hash) {
        verifyCalls++;
        return hash === `hash:${password}`;
      },
    },
    sessions: {
      async create(input) {
        const id = `session-${nextSession++}`;
        const token = `secret-${id}`;
        const session = { id, ...input };
        sessions.set(id, session);
        sessionTokens.set(token, id);
        return { token, session };
      },
      async resolve(token) {
        const id = sessionTokens.get(token);
        return id ? sessions.get(id) : undefined;
      },
      async touch(id, idleExpiresAt) {
        const session = sessions.get(id);
        if (session) session.idleExpiresAt = idleExpiresAt;
      },
      async revoke(token) {
        const id = sessionTokens.get(token);
        if (id) sessions.delete(id);
        sessionTokens.delete(token);
      },
      async revokeUser(userId) {
        for (const [token, id] of sessionTokens) {
          if (sessions.get(id)?.principal.id === userId) {
            sessions.delete(id);
            sessionTokens.delete(token);
          }
        }
      },
    },
    tokens: {
      async issue(input) {
        const token = `token-${nextToken++}`;
        tokens.set(token, input);
        return token;
      },
      async consume(input) {
        const value = tokens.get(input.token);
        if (!value || value.purpose !== input.purpose || value.providerId !== input.providerId) return undefined;
        tokens.delete(input.token);
        return { userId: value.userId };
      },
    },
    notifications: {
      async sendIdentifierVerification({ token }) { notifications.push({ kind: "verify", token }); },
      async sendPasswordReset({ token }) { notifications.push({ kind: "reset", token }); },
    },
    oidc: {
      async begin({ provider, redirectUri }) {
        return { authorizationUrl: `${provider.issuer}/authorize?redirect_uri=${encodeURIComponent(redirectUri)}`, transaction: "pkce-state-nonce" };
      },
      async complete({ provider, transaction }) {
        if (transaction !== "pkce-state-nonce") throw new Error("invalid transaction");
        return { issuer: provider.issuer, subject: "google-subject", claims: { email: "same@example.com" } };
      },
    },
  };
  return { adapters, notifications, get verifyCalls() { return verifyCalls; } };
}

describe("authentication slice", () => {
  it("lowers password, OIDC, and session policy into canonical IR and generated contracts", () => {
    const application = compile(source);
    expect(application.authentication).toMatchObject({
      identityId: "identity.user",
      providers: [
        { kind: "password", name: "EmailPassword", identifierClaim: "email", requireVerifiedIdentifier: true },
        { kind: "oidc", name: "Google", issuer: "https://accounts.google.com", accountLinking: "explicit" },
      ],
      operations: [
        { kind: "password-sign-up", providerName: "EmailPassword", authorization: { kind: "public" }, result: "registration" },
        { kind: "password-sign-in", providerName: "EmailPassword", authorization: { kind: "public" }, result: "session" },
        { kind: "password-verify-identifier", providerName: "EmailPassword", result: "none" },
        { kind: "password-request-reset", providerName: "EmailPassword", result: "none" },
        { kind: "password-reset", providerName: "EmailPassword", result: "none" },
        { kind: "oidc-start", providerName: "Google", result: "oidc-authorization" },
        { kind: "oidc-callback", providerName: "Google", result: "session" },
        { kind: "session-resolve", result: "optional-principal" },
        { kind: "session-sign-out", result: "none" },
      ],
      session: { transport: "cookie", cookieName: "slopmissle_session", secure: true, httpOnly: true },
    });
    expect(application.authentication!.operations.map((operation) => operation.kind))
      .not.toEqual(expect.arrayContaining(["applications-list", "application-review"]));
    expect(emitTypeScript(application)).toContain("export const applicationAuthentication");
    expect(emitTypeScript(application)).toContain('type OidcAuthenticationProviderName = "Google"');
    expect(emitHttpJsonClient(application)).toContain("createApplicationAuthenticationClient");
    expect(emitHttpJsonClient(application)).toContain('client.password.signIn("EmailPassword"');
  });

  it("rejects unsafe authentication policy", () => {
    expect(() => compile(source.replace('"https://accounts.google.com"', '"http://accounts.google.com"'))).toThrowError(CompileError);
    try {
      compile(source.replace('"https://accounts.google.com"', '"http://accounts.google.com"'));
    } catch (error) {
      expect((error as CompileError).diagnostics).toContainEqual(expect.objectContaining({ code: "INSECURE_OIDC_ISSUER" }));
    }
  });

  it("runs verification, generic password failures, resets, and explicit OIDC identities", async () => {
    const memory = memoryAdapters();
    const runtime = createAuthenticationRuntime(manifest, memory.adapters);
    await expect(runtime.passwordSignUp("EmailPassword", {
      identifier: "person@example.com",
      password: "correct horse battery staple",
    })).resolves.toEqual({ verificationRequired: true });
    expect(memory.notifications).toEqual([{ kind: "verify", token: "token-1" }]);
    await expect(runtime.passwordSignIn("EmailPassword", {
      identifier: "missing@example.com",
      password: "not the password",
    })).rejects.toMatchObject({ code: "invalid_credentials" });
    expect(memory.verifyCalls).toBe(1);
    await runtime.verifyIdentifier("EmailPassword", "token-1");
    const signedIn = await runtime.passwordSignIn("EmailPassword", {
      identifier: "person@example.com",
      password: "correct horse battery staple",
    });
    await expect(runtime.resolveSession(signedIn.credential.token)).resolves.toMatchObject({ id: "user-1" });
    await runtime.requestPasswordReset("EmailPassword", "person@example.com");
    await runtime.resetPassword("EmailPassword", { token: "token-2", password: "an entirely new password" });
    await expect(runtime.resolveSession(signedIn.credential.token)).resolves.toBeUndefined();

    const started = await runtime.beginOidc("Google", "https://app.test/auth/callback");
    const first = await runtime.completeOidc("Google", {
      redirectUri: "https://app.test/auth/callback",
      transaction: started.transaction,
      parameters: { code: "one" },
    });
    const second = await runtime.completeOidc("Google", {
      redirectUri: "https://app.test/auth/callback",
      transaction: started.transaction,
      parameters: { code: "two" },
    });
    expect(second.principal.id).toBe(first.principal.id);
    expect(first.principal.id).not.toBe("user-1");
  });

  it("sets a hardened cookie and injects the resolved principal into protected routes", async () => {
    const memory = memoryAdapters();
    const runtime = createAuthenticationRuntime(manifest, memory.adapters);
    const received: unknown[] = [];
    const adapter = createHttpJsonTransportAdapter<{ request: { principal?: unknown } }>({
      authentication: { runtime },
    });
    const binding = adapter.bind({
      manifest: {
        schemaVersion: 1,
        entrypoints: [{ kind: "query", name: "PrivatePosts", authenticated: true }],
        definitions: {},
      } as never,
      dispatcher: { async dispatch(invocation) { received.push(invocation.request.principal); return []; } },
    });
    await binding.handle(new Request("https://app.test/auth/password/EmailPassword/sign-up", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ input: { identifier: "person@example.com", password: "correct horse battery staple" } }),
    }));
    await runtime.verifyIdentifier("EmailPassword", "token-1");
    const login = await binding.handle(new Request("https://app.test/auth/password/EmailPassword/sign-in", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ input: { identifier: "person@example.com", password: "correct horse battery staple" } }),
    }));
    expect(login.status).toBe(200);
    const cookie = login.headers.get("set-cookie")!;
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Secure");
    expect(cookie).toContain("SameSite=Lax");
    expect(await login.json()).not.toHaveProperty("result.token");

    const response = await binding.handle(new Request("https://app.test/runtime/queries/PrivatePosts", {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({ input: {} }),
    }));
    expect(response.status).toBe(200);
    expect(received).toEqual([expect.objectContaining({ id: "user-1", roles: ["Author"] })]);

    const logout = await binding.handle(new Request("https://app.test/auth/sign-out", {
      method: "POST",
      headers: { cookie },
    }));
    expect(logout.headers.get("set-cookie")).toContain("Max-Age=0");
  });
});
