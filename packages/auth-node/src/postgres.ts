import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import {
  AuthenticationRuntimeError,
  type AuthenticationIdentityStore,
  type AuthenticationPrincipal,
  type AuthenticationSessionStore,
  type AuthenticationTokenPurpose,
  type AuthenticationTokenService,
} from "@slopmissle/runtime";

export const MAX_AUTHENTICATION_LIFETIME_SECONDS = 31_536_000;

function digest(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function opaqueToken(): string {
  return randomBytes(32).toString("base64url");
}

function jsonObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

async function transaction<TResult>(
  pool: Pool,
  work: (client: PoolClient) => Promise<TResult>,
): Promise<TResult> {
  const client = await pool.connect();
  let began = false;
  let result!: TResult;
  let failed = false;
  let failure: unknown;
  try {
    await client.query("begin");
    began = true;
    result = await work(client);
    await client.query("commit");
  } catch (error) {
    failed = true;
    failure = error;
    if (began) {
      try { await client.query("rollback"); } catch { /* Preserve the original transaction failure. */ }
    }
  }
  let releaseFailed = false;
  let releaseFailure: unknown;
  try { client.release(); } catch (error) {
    releaseFailed = true;
    releaseFailure = error;
  }
  if (failed) throw failure;
  if (releaseFailed) throw releaseFailure;
  return result;
}

function isUniqueViolation(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && "code" in error && error.code === "23505");
}

export function createPostgresAuthenticationIdentityStore(
  pool: Pool,
  options: { initialRoles?: readonly string[] } = {},
): AuthenticationIdentityStore {
  return {
    async findPasswordIdentity(providerId, identifier) {
      const result = await pool.query<{
        user_id: string;
        identifier: string;
        identifier_verified: boolean;
        password_hash: string;
        disabled: boolean;
      }>(`select p.user_id, p.identifier, p.identifier_verified, p.password_hash, u.disabled
          from slopmissle_auth_password_identities p
          join slopmissle_auth_users u on u.id = p.user_id
          where p.provider_id = $1 and p.identifier = $2`, [providerId, identifier]);
      const row = result.rows[0];
      return row ? {
        userId: row.user_id,
        identifier: row.identifier,
        identifierVerified: row.identifier_verified,
        passwordHash: row.password_hash,
        disabled: row.disabled,
      } : undefined;
    },
    async createPasswordIdentity(input) {
      try {
        return await transaction(pool, async (client) => {
          const userId = randomUUID();
          const claims = { [input.identifierClaim]: input.identifier };
          await client.query(
            "insert into slopmissle_auth_users (id, claims, roles) values ($1, $2::jsonb, $3::jsonb)",
            [userId, JSON.stringify(claims), JSON.stringify(options.initialRoles ?? [])],
          );
          await client.query(
            `insert into slopmissle_auth_password_identities
              (provider_id, identifier, user_id, password_hash)
             values ($1, $2, $3, $4)`,
            [input.providerId, input.identifier, userId, input.passwordHash],
          );
          return {
            userId,
            identifier: input.identifier,
            identifierVerified: false,
            passwordHash: input.passwordHash,
          };
        });
      } catch (error) {
        if (isUniqueViolation(error)) throw new AuthenticationRuntimeError(
          "invalid_request", "Account cannot be created", 409,
        );
        throw error;
      }
    },
    async setIdentifierVerified(userId, providerId) {
      await pool.query(
        `update slopmissle_auth_password_identities set identifier_verified = true
         where user_id = $1 and provider_id = $2`,
        [userId, providerId],
      );
    },
    async updatePassword(userId, providerId, passwordHash) {
      await pool.query(
        `update slopmissle_auth_password_identities set password_hash = $3
         where user_id = $1 and provider_id = $2`,
        [userId, providerId, passwordHash],
      );
    },
    async findExternalIdentity(issuer, subject) {
      const result = await pool.query<{
        user_id: string;
        issuer: string;
        subject: string;
        disabled: boolean;
      }>(`select e.user_id, e.issuer, e.subject, u.disabled
          from slopmissle_auth_external_identities e
          join slopmissle_auth_users u on u.id = e.user_id
          where e.issuer = $1 and e.subject = $2`, [issuer, subject]);
      const row = result.rows[0];
      return row ? {
        userId: row.user_id,
        issuer: row.issuer,
        subject: row.subject,
        disabled: row.disabled,
      } : undefined;
    },
    async createExternalIdentity(input) {
      try {
        return await transaction(pool, async (client) => {
          const userId = randomUUID();
          await client.query(
            "insert into slopmissle_auth_users (id, claims, roles) values ($1, $2::jsonb, $3::jsonb)",
            [userId, JSON.stringify(input.claims), JSON.stringify(options.initialRoles ?? [])],
          );
          await client.query(
            `insert into slopmissle_auth_external_identities
              (issuer, subject, provider_id, user_id, claims)
             values ($1, $2, $3, $4, $5::jsonb)`,
            [input.issuer, input.subject, input.providerId, userId, JSON.stringify(input.claims)],
          );
          return { userId, issuer: input.issuer, subject: input.subject };
        });
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
        const existing = await this.findExternalIdentity(input.issuer, input.subject);
        if (existing) return existing;
        throw new AuthenticationRuntimeError("invalid_request", "External account cannot be created", 409);
      }
    },
    async principalForUser(userId) {
      const result = await pool.query<{
        id: string;
        roles: unknown;
        claims: unknown;
        disabled: boolean;
      }>("select id, roles, claims, disabled from slopmissle_auth_users where id = $1", [userId]);
      const row = result.rows[0];
      if (!row || row.disabled) return undefined;
      return {
        id: row.id,
        roles: stringList(row.roles),
        claims: jsonObject(row.claims),
      };
    },
  };
}

export function createPostgresAuthenticationSessionStore(
  pool: Pool,
): AuthenticationSessionStore {
  return {
    async create(input) {
      const id = randomUUID();
      const token = opaqueToken();
      await pool.query(
        `insert into slopmissle_auth_sessions
          (id, token_hash, user_id, principal, issued_at, idle_expires_at, absolute_expires_at)
         values ($1, $2, $3, $4::jsonb, $5, $6, $7)`,
        [
          id,
          digest(token),
          input.principal.id,
          JSON.stringify(input.principal),
          new Date(input.issuedAt),
          new Date(input.idleExpiresAt),
          new Date(input.absoluteExpiresAt),
        ],
      );
      return { token, session: { id, ...input } };
    },
    async resolve(token) {
      const result = await pool.query<{
        id: string;
        principal: AuthenticationPrincipal;
        issued_at: Date;
        idle_expires_at: Date;
        absolute_expires_at: Date;
      }>(`select s.id, s.principal, s.issued_at, s.idle_expires_at, s.absolute_expires_at
          from slopmissle_auth_sessions s
          join slopmissle_auth_users u on u.id = s.user_id
          where s.token_hash = $1 and u.disabled = false
            and s.idle_expires_at > now() and s.absolute_expires_at > now()`, [digest(token)]);
      const row = result.rows[0];
      return row ? {
        id: row.id,
        principal: row.principal,
        issuedAt: row.issued_at.getTime(),
        idleExpiresAt: row.idle_expires_at.getTime(),
        absoluteExpiresAt: row.absolute_expires_at.getTime(),
      } : undefined;
    },
    async touch(id, idleExpiresAt) {
      await pool.query(
        `update slopmissle_auth_sessions
         set idle_expires_at = least($2, absolute_expires_at)
         where id = $1`,
        [id, new Date(idleExpiresAt)],
      );
    },
    async revoke(token) {
      await pool.query("delete from slopmissle_auth_sessions where token_hash = $1", [digest(token)]);
    },
    async revokeUser(userId) {
      await pool.query("delete from slopmissle_auth_sessions where user_id = $1", [userId]);
    },
  };
}

export function createPostgresAuthenticationTokenService(
  pool: Pool,
  options: { lifetimeSeconds?: number } = {},
): AuthenticationTokenService {
  const lifetimeSeconds = options.lifetimeSeconds ?? 3_600;
  if (!Number.isInteger(lifetimeSeconds) || !Number.isFinite(lifetimeSeconds) ||
    lifetimeSeconds <= 0 || lifetimeSeconds > MAX_AUTHENTICATION_LIFETIME_SECONDS) {
    throw new RangeError(`Authentication token lifetime must be a positive integer no greater than ${MAX_AUTHENTICATION_LIFETIME_SECONDS} seconds`);
  }
  return {
    async issue(input) {
      const token = opaqueToken();
      await pool.query(
        `insert into slopmissle_auth_tokens
          (token_hash, purpose, provider_id, user_id, expires_at)
         values ($1, $2, $3, $4, now() + ($5 * interval '1 second'))`,
        [digest(token), input.purpose, input.providerId, input.userId, lifetimeSeconds],
      );
      return token;
    },
    async consume(input) {
      const result = await pool.query<{ user_id: string }>(
        `update slopmissle_auth_tokens set consumed_at = now()
         where token_hash = $1 and purpose = $2 and provider_id = $3
           and consumed_at is null and expires_at > now()
         returning user_id`,
        [digest(input.token), input.purpose satisfies AuthenticationTokenPurpose, input.providerId],
      );
      return result.rows[0] ? { userId: result.rows[0].user_id } : undefined;
    },
  };
}
