import { describe, expect, it } from "vitest";
import {
  createArgon2PasswordHasher,
  createNodeOidcAdapter,
  createOidcTransactionCodec,
  createPostgresAuthenticationSessionStore,
  createPostgresAuthenticationTokenService,
  createSmtpAuthenticationNotifications,
  decodeOidcTransactionKey,
  postgresAuthenticationSchema,
} from "@slopmissle/auth-node";
import type { PasswordAuthenticationProvider } from "@slopmissle/ir";

describe("Node authentication adapters", () => {
  it("hashes and verifies passwords with Argon2id", async () => {
    const hasher = await createArgon2PasswordHasher({
      memoryCost: 8_192,
      timeCost: 1,
      parallelism: 1,
    });
    const digest = await hasher.hash("correct horse battery staple");
    expect(digest).toMatch(/^\$argon2id\$/);
    await expect(hasher.verify("correct horse battery staple", digest)).resolves.toBe(true);
    await expect(hasher.verify("wrong password", digest)).resolves.toBe(false);
    await expect(hasher.verify("wrong password", hasher.dummyHash)).resolves.toBe(false);
  });

  it("encrypts and authenticates OIDC transaction state", () => {
    const codec = createOidcTransactionCodec(new Uint8Array(32).fill(7));
    const transaction = codec.encode({
      providerId: "authentication.app.provider.google",
      redirectUri: "https://app.test/auth/callback",
      codeVerifier: "verifier",
      state: "state",
      nonce: "nonce",
      expiresAt: 123_456,
    });
    expect(transaction).not.toContain("verifier");
    expect(codec.decode(transaction)).toMatchObject({ state: "state", nonce: "nonce" });
    const tampered = `${transaction.slice(0, -1)}${transaction.endsWith("a") ? "b" : "a"}`;
    expect(codec.decode(tampered)).toBeUndefined();
    expect(() => decodeOidcTransactionKey("too-short")).toThrow(RangeError);
  });

  it("fails closed when an OIDC provider has no server configuration", async () => {
    const adapter = createNodeOidcAdapter({
      configuration: {},
      transactionKey: new Uint8Array(32).fill(1),
      redirectUris: ["https://app.test/auth/callback"],
    });
    await expect(adapter.begin({
      provider: {
        kind: "oidc",
        id: "google",
        name: "Google",
        issuer: "https://accounts.google.com",
        clientIdConfigurationKey: "GOOGLE_CLIENT_ID",
        clientSecretConfigurationKey: "GOOGLE_CLIENT_SECRET",
        scopes: ["openid"],
        accountLinking: "explicit",
      },
      redirectUri: "https://app.test/auth/callback",
    })).rejects.toMatchObject({ code: "provider_not_supported", status: 503 });
    await expect(adapter.begin({
      provider: {
        kind: "oidc",
        id: "google",
        name: "Google",
        issuer: "https://accounts.google.com",
        clientIdConfigurationKey: "GOOGLE_CLIENT_ID",
        clientSecretConfigurationKey: "GOOGLE_CLIENT_SECRET",
        scopes: ["openid"],
        accountLinking: "explicit",
      },
      redirectUri: "https://evil.test/callback",
    })).rejects.toMatchObject({ code: "invalid_request", status: 400 });
  });

  it("sends verification and reset links through an injected SMTP transport", async () => {
    const messages: Array<Record<string, unknown>> = [];
    const notifications = createSmtpAuthenticationNotifications({
      transport: {
        async sendMail(message: Record<string, unknown>) {
          messages.push(message);
          return {};
        },
      } as never,
      from: "security@app.test",
      publicBaseUrl: "https://app.test",
      applicationName: "Journal",
    });
    const provider: PasswordAuthenticationProvider = {
      kind: "password",
      id: "email-password",
      name: "EmailPassword",
      identifierClaim: "email",
      identifierInput: "email",
      requireVerifiedIdentifier: true,
      passwordReset: true,
      minimumLength: 12,
      maximumLength: 128,
    };
    await notifications.sendIdentifierVerification({
      provider,
      identifier: "person@example.com",
      token: "secret token",
    });
    await notifications.sendPasswordReset({
      provider,
      identifier: "person@example.com",
      token: "reset token",
    });
    expect(messages).toHaveLength(2);
    expect(messages[0]).toMatchObject({
      from: "security@app.test",
      to: "person@example.com",
      subject: "Verify your Journal account",
    });
    expect(messages[0]?.text).toContain("https://app.test/verify-email?provider=EmailPassword&token=secret+token");
    expect(messages[1]?.text).toContain("https://app.test/reset-password?provider=EmailPassword&token=reset+token");
  });

  it("stores only digests for opaque session and one-time credentials", async () => {
    const calls: Array<{ text: string; values: unknown[] }> = [];
    const pool = {
      async query(text: string, values: unknown[] = []) {
        calls.push({ text, values });
        return { rows: [] };
      },
    } as never;
    const sessions = createPostgresAuthenticationSessionStore(pool);
    const credential = await sessions.create({
      principal: { id: "user-1", roles: [] },
      issuedAt: 1_000,
      idleExpiresAt: 2_000,
      absoluteExpiresAt: 3_000,
    });
    const sessionInsert = calls[0]!;
    expect(sessionInsert.values).not.toContain(credential.token);
    expect(sessionInsert.values[1]).toMatch(/^[a-f0-9]{64}$/);

    const tokens = createPostgresAuthenticationTokenService(pool);
    const token = await tokens.issue({
      purpose: "reset-password",
      providerId: "password",
      userId: "user-1",
    });
    const tokenInsert = calls[1]!;
    expect(tokenInsert.values).not.toContain(token);
    expect(tokenInsert.values[0]).toMatch(/^[a-f0-9]{64}$/);
    expect(postgresAuthenticationSchema).toContain("primary key (issuer, subject)");
    expect(postgresAuthenticationSchema).toContain("token_hash char(64)");
  });
});
