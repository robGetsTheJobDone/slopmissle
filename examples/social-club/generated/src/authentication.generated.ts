// Generated SQLite authentication adapter. Do not edit.
import { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { createAuthenticationRuntime, AuthenticationRuntimeError, type AuthenticationPrincipal, type AuthenticationRuntimeAdapters, type AuthenticationSessionRecord } from "@slopmissle/runtime";
import { manifest } from "./generated.js";

const scrypt = promisify(scryptCallback);
const authentication = manifest.authentication!;
const initialRoles = (process.env.SLOPMISSLE_REGISTRATION_ROLES ?? "").split(",").map((role: string) => role.trim()).filter(Boolean);
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const json = <T>(value: string): T => JSON.parse(value) as T;

export async function createGeneratedAuthentication(location: string) {
  const database = new DatabaseSync(location);
  database.exec(`
    pragma foreign_keys = on;
    create table if not exists slopmissle_auth_users (
      id text primary key,
      provider_id text not null,
      identifier text not null,
      password_hash text not null,
      identifier_verified integer not null default 1,
      claims_json text not null default '{}',
      roles_json text not null,
      disabled integer not null default 0 check (disabled in (0, 1)),
      created_at text not null default current_timestamp,
      unique(provider_id, identifier)
    );
    create table if not exists slopmissle_auth_sessions (
      token_hash text primary key,
      id text not null unique,
      user_id text not null references slopmissle_auth_users(id) on delete cascade,
      principal_json text not null,
      issued_at integer not null,
      idle_expires_at integer not null,
      absolute_expires_at integer not null
    );
    create table if not exists slopmissle_auth_tokens (
      token_hash text primary key,
      purpose text not null,
      provider_id text not null,
      user_id text not null references slopmissle_auth_users(id) on delete cascade,
      expires_at integer not null
    );
  `);
  const authenticationUserColumns = database.prepare("pragma table_info(slopmissle_auth_users)").all() as Array<{ name: string }>;
  if (!authenticationUserColumns.some((column) => column.name === "disabled")) {
    database.exec("alter table slopmissle_auth_users add column disabled integer not null default 0 check (disabled in (0, 1))");
  }
  if (!authenticationUserColumns.some((column) => column.name === "claims_json")) {
    database.exec("alter table slopmissle_auth_users add column claims_json text not null default '{}'");
  }
  for (const row of database.prepare("select id, provider_id, identifier, claims_json from slopmissle_auth_users").all() as Array<Record<string, unknown>>) {
    const claims = json<Record<string, unknown>>(String(row.claims_json));
    if (Object.keys(claims).length > 0) continue;
    const provider = authentication.providers.find((candidate) => candidate.id === String(row.provider_id));
    if (provider?.kind !== "password") continue;
    database.prepare("update slopmissle_auth_users set claims_json = ? where id = ?")
      .run(JSON.stringify({ [provider.identifierClaim]: String(row.identifier) }), String(row.id));
  }

  const passwordHash = async (password: string): Promise<string> => {
    const salt = randomBytes(16);
    const derived = await scrypt(password, salt, 64) as Buffer;
    return `scrypt:${salt.toString("base64url")}:${derived.toString("base64url")}`;
  };
  const verifyPassword = async (password: string, encoded: string): Promise<boolean> => {
    const [, saltText, hashText] = encoded.split(":");
    if (!saltText || !hashText) return false;
    const expected = Buffer.from(hashText, "base64url");
    const actual = await scrypt(password, Buffer.from(saltText, "base64url"), expected.length) as Buffer;
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  };
  const dummyHash = await passwordHash(randomBytes(24).toString("base64url"));
  const principalForUser = (userId: string): AuthenticationPrincipal | undefined => {
    const row = database.prepare("select id, claims_json, roles_json, disabled from slopmissle_auth_users where id = ?").get(userId) as Record<string, unknown> | undefined;
    if (!row || Boolean(row.disabled)) return undefined;
    return {
      id: String(row.id),
      roles: json<string[]>(String(row.roles_json)),
      claims: json<Record<string, unknown>>(String(row.claims_json)),
    };
  };
  const adapters: AuthenticationRuntimeAdapters = {
    identities: {
      async findPasswordIdentity(providerId, identifier) {
        const row = database.prepare("select * from slopmissle_auth_users where provider_id = ? and identifier = ?").get(providerId, identifier) as Record<string, unknown> | undefined;
        return row ? { userId: String(row.id), identifier: String(row.identifier), identifierVerified: Boolean(row.identifier_verified), passwordHash: String(row.password_hash), disabled: Boolean(row.disabled) } : undefined;
      },
      async createPasswordIdentity(input) {
        const id = randomUUID();
        try {
          database.prepare("insert into slopmissle_auth_users (id, provider_id, identifier, password_hash, identifier_verified, claims_json, roles_json) values (?, ?, ?, ?, 1, ?, ?)")
            .run(id, input.providerId, input.identifier, input.passwordHash, JSON.stringify({ [input.identifierClaim]: input.identifier }), JSON.stringify(initialRoles));
        } catch {
          throw new AuthenticationRuntimeError("invalid_request", "An account already exists for this identifier", 409);
        }
        return { userId: id, identifier: input.identifier, identifierVerified: true, passwordHash: input.passwordHash };
      },
      async setIdentifierVerified(userId) { database.prepare("update slopmissle_auth_users set identifier_verified = 1 where id = ?").run(userId); },
      async updatePassword(userId, _providerId, hash) { database.prepare("update slopmissle_auth_users set password_hash = ? where id = ?").run(hash, userId); },
      async findExternalIdentity() { return undefined; },
      async createExternalIdentity() { throw new AuthenticationRuntimeError("provider_not_supported", "OIDC is not configured by the SQLite adapter", 400); },
      async principalForUser(userId) { return principalForUser(userId); },
    },
    passwords: { dummyHash, hash: passwordHash, verify: verifyPassword },
    sessions: {
      async create(input) {
        const id = randomUUID();
        const token = randomBytes(32).toString("base64url");
        database.prepare("insert into slopmissle_auth_sessions (token_hash, id, user_id, principal_json, issued_at, idle_expires_at, absolute_expires_at) values (?, ?, ?, ?, ?, ?, ?)")
          .run(digest(token), id, input.principal.id, JSON.stringify(input.principal), input.issuedAt, input.idleExpiresAt, input.absoluteExpiresAt);
        return { token, session: { id, ...input } };
      },
      async resolve(token) {
        const row = database.prepare("select * from slopmissle_auth_sessions where token_hash = ?").get(digest(token)) as Record<string, unknown> | undefined;
        if (!row) return undefined;
        return { id: String(row.id), principal: principalForUser(String(row.user_id)) ?? json<AuthenticationPrincipal>(String(row.principal_json)), issuedAt: Number(row.issued_at), idleExpiresAt: Number(row.idle_expires_at), absoluteExpiresAt: Number(row.absolute_expires_at) };
      },
      async touch(id, idleExpiresAt) { database.prepare("update slopmissle_auth_sessions set idle_expires_at = ? where id = ?").run(idleExpiresAt, id); },
      async revoke(token) { database.prepare("delete from slopmissle_auth_sessions where token_hash = ?").run(digest(token)); },
      async revokeUser(userId) { database.prepare("delete from slopmissle_auth_sessions where user_id = ?").run(userId); },
    },
    tokens: {
      async issue(input) { const token = randomBytes(32).toString("base64url"); database.prepare("insert into slopmissle_auth_tokens values (?, ?, ?, ?, ?)").run(digest(token), input.purpose, input.providerId, input.userId, Date.now() + 3600000); return token; },
      async consume(input) { const row = database.prepare("select * from slopmissle_auth_tokens where token_hash = ? and purpose = ? and provider_id = ? and expires_at > ?").get(digest(input.token), input.purpose, input.providerId, Date.now()) as Record<string, unknown> | undefined; if (!row) return undefined; database.prepare("delete from slopmissle_auth_tokens where token_hash = ?").run(digest(input.token)); return { userId: String(row.user_id) }; },
    },
    notifications: { async sendIdentifierVerification() {}, async sendPasswordReset() {} },
    oidc: { async begin() { throw new AuthenticationRuntimeError("provider_not_supported", "OIDC is not configured", 400); }, async complete() { throw new AuthenticationRuntimeError("provider_not_supported", "OIDC is not configured", 400); } },
  };
  const authRuntime = createAuthenticationRuntime(JSON.parse(JSON.stringify(authentication)), adapters);

  const bootstrapIdentifier = process.env.SLOPMISSLE_BOOTSTRAP_IDENTITY?.trim();
  const bootstrapPassword = process.env.SLOPMISSLE_BOOTSTRAP_PASSWORD;
  const bootstrapRoles = (process.env.SLOPMISSLE_BOOTSTRAP_ROLES ?? "").split(",").map((role: string) => role.trim()).filter(Boolean);
  if (bootstrapIdentifier && bootstrapPassword) {
    const provider = authentication.providers.find((value) => value.kind === "password")!;
    const existing = database.prepare("select id from slopmissle_auth_users where provider_id = ? and identifier = ?").get(provider.id, bootstrapIdentifier);
    if (!existing) database.prepare("insert into slopmissle_auth_users (id, provider_id, identifier, password_hash, identifier_verified, claims_json, roles_json) values (?, ?, ?, ?, 1, ?, ?)")
      .run(randomUUID(), provider.id, bootstrapIdentifier, await passwordHash(bootstrapPassword), JSON.stringify({ [provider.identifierClaim]: bootstrapIdentifier }), JSON.stringify(bootstrapRoles));
  }

  return {
    runtime: authRuntime,
    close() { database.close(); },
  };
}
