// Generated PostgreSQL authentication adapter. Do not edit.
import { randomBytes } from "node:crypto";
import type { Pool } from "pg";
import { createNodeAuthentication, decodeOidcTransactionKey, migratePostgresAuthentication } from "@slopmissle/auth-node";
import { manifest } from "./generated.js";

const authentication = manifest.authentication!;

export async function createGeneratedAuthentication(pool: Pool) {
  await migratePostgresAuthentication(pool);
  const configuredKey = process.env.SLOPMISSLE_OIDC_TRANSACTION_KEY;
  const hasOidc = false;
  if (hasOidc && !configuredKey) throw new Error("Missing OIDC transaction key (SLOPMISSLE_OIDC_TRANSACTION_KEY)");
  const identity = await createNodeAuthentication({
    manifest: JSON.parse(JSON.stringify(authentication)),
    pool,
    configuration: process.env,
    oidcTransactionKey: configuredKey ? decodeOidcTransactionKey(configuredKey) : randomBytes(32),
    oidcRedirectUris: (process.env.SLOPMISSLE_OIDC_REDIRECT_URIS ?? "").split(",").map((value: string) => value.trim()).filter(Boolean),
    notifications: { async sendIdentifierVerification() {}, async sendPasswordReset() {} },
    initialRoles: (process.env.SLOPMISSLE_REGISTRATION_ROLES ?? "").split(",").map((role: string) => role.trim()).filter(Boolean),
  });
  const bootstrapIdentifier = process.env.SLOPMISSLE_BOOTSTRAP_IDENTITY?.trim();
  const bootstrapPassword = process.env.SLOPMISSLE_BOOTSTRAP_PASSWORD;
  const bootstrapRoles = (process.env.SLOPMISSLE_BOOTSTRAP_ROLES ?? "").split(",").map((role: string) => role.trim()).filter(Boolean);
  if (bootstrapIdentifier && bootstrapPassword) {
    const provider = authentication.providers.find((value) => value.kind === "password");
    if (!provider) throw new Error("Bootstrap identity requires a password provider");
    let existing = await pool.query<{ user_id: string }>("select user_id from slopmissle_auth_password_identities where provider_id = $1 and identifier = $2", [provider.id, bootstrapIdentifier]);
    if (!existing.rows[0]) {
      await identity.runtime.passwordSignUp(provider.name, { identifier: bootstrapIdentifier, password: bootstrapPassword });
      existing = await pool.query<{ user_id: string }>("select user_id from slopmissle_auth_password_identities where provider_id = $1 and identifier = $2", [provider.id, bootstrapIdentifier]);
      await pool.query("update slopmissle_auth_password_identities set identifier_verified = true where provider_id = $1 and user_id = $2", [provider.id, existing.rows[0]!.user_id]);
      await pool.query("update slopmissle_auth_users set roles = $2::jsonb where id = $1", [existing.rows[0]!.user_id, JSON.stringify(bootstrapRoles)]);
    }
  }
  return { runtime: identity.runtime, close() {} };
}
