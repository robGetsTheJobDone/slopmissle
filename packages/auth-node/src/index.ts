import { Pool, type PoolConfig } from "pg";
import type { AuthenticationManifest } from "@slopmissle/ir";
import {
  createAuthenticationRuntime,
  type AuthenticationNotificationService,
  type AuthenticationRuntime,
  type AuthenticationRuntimeAdapters,
} from "@slopmissle/runtime";
import { createArgon2PasswordHasher, type Argon2PasswordHasherOptions } from "./crypto.js";
import { createNodeOidcAdapter, type NodeOidcAdapterOptions } from "./oidc.js";
import {
  createPostgresAuthenticationIdentityStore,
  createPostgresAuthenticationSessionStore,
  createPostgresAuthenticationTokenService,
} from "./postgres.js";
import { postgresAuthenticationSchema, postgresAuthenticationCleanupSql } from "./schema.js";

export * from "./crypto.js";
export * from "./email.js";
export * from "./oidc.js";
export * from "./postgres.js";
export * from "./schema.js";

export interface NodeAuthenticationOptions {
  manifest: AuthenticationManifest;
  pool: Pool;
  configuration: Readonly<Record<string, string | undefined>>;
  oidcTransactionKey: Uint8Array;
  oidcRedirectUris: readonly string[];
  notifications: AuthenticationNotificationService;
  passwordHashing?: Argon2PasswordHasherOptions;
  tokenLifetimeSeconds?: number;
  oidcTransactionLifetimeSeconds?: number;
  oidcFetch?: NodeOidcAdapterOptions["fetch"];
  now?: () => number;
  initialRoles?: readonly string[];
}

export interface NodeAuthentication {
  runtime: AuthenticationRuntime;
  adapters: AuthenticationRuntimeAdapters;
}

export async function createNodeAuthentication(
  options: NodeAuthenticationOptions,
): Promise<NodeAuthentication> {
  const adapters: AuthenticationRuntimeAdapters = {
    identities: createPostgresAuthenticationIdentityStore(options.pool, {
      ...(options.initialRoles ? { initialRoles: options.initialRoles } : {}),
    }),
    passwords: await createArgon2PasswordHasher(options.passwordHashing),
    sessions: createPostgresAuthenticationSessionStore(options.pool),
    tokens: createPostgresAuthenticationTokenService(options.pool, {
      ...(options.tokenLifetimeSeconds === undefined
        ? {}
        : { lifetimeSeconds: options.tokenLifetimeSeconds }),
    }),
    notifications: options.notifications,
    oidc: createNodeOidcAdapter({
      configuration: options.configuration,
      transactionKey: options.oidcTransactionKey,
      redirectUris: options.oidcRedirectUris,
      ...(options.oidcTransactionLifetimeSeconds === undefined
        ? {}
        : { transactionLifetimeSeconds: options.oidcTransactionLifetimeSeconds }),
      ...(options.now ? { now: options.now } : {}),
      ...(options.oidcFetch ? { fetch: options.oidcFetch } : {}),
    }),
    ...(options.now ? { now: options.now } : {}),
  };
  return {
    adapters,
    runtime: createAuthenticationRuntime(options.manifest, adapters),
  };
}

export async function migratePostgresAuthentication(pool: Pool): Promise<void> {
  await pool.query(postgresAuthenticationSchema);
}

export async function cleanupPostgresAuthentication(pool: Pool): Promise<void> {
  await pool.query(postgresAuthenticationCleanupSql);
}

export function decodeOidcTransactionKey(value: string): Uint8Array {
  const key = Buffer.from(value, "base64url");
  if (key.byteLength !== 32 || key.toString("base64url") !== value) {
    throw new RangeError("OIDC transaction key must be a base64url-encoded 32-byte secret");
  }
  return key;
}

export function createAuthenticationPostgresPool(
  configuration: PoolConfig,
): Pool {
  if (configuration.max !== undefined &&
    (!Number.isInteger(configuration.max) || configuration.max <= 0)) {
    throw new RangeError("Authentication PostgreSQL pool max must be a positive integer");
  }
  if (configuration.connectionString !== undefined) {
    let url: URL;
    try {
      url = new URL(configuration.connectionString);
    } catch {
      throw new TypeError("Authentication PostgreSQL connection string must be a valid PostgreSQL URL");
    }
    if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
      throw new TypeError("Authentication PostgreSQL connection string must use postgres: or postgresql:");
    }
  }
  return new Pool(configuration);
}
