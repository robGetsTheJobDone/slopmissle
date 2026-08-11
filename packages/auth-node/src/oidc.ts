import * as oidc from "openid-client";
import {
  AuthenticationRuntimeError,
  type AuthenticationOidcAdapter,
} from "@slopmissle/runtime";
import { createOidcTransactionCodec, type OidcTransactionCodec } from "./crypto.js";
import { MAX_AUTHENTICATION_LIFETIME_SECONDS } from "./postgres.js";

export interface NodeOidcAdapterOptions {
  configuration: Readonly<Record<string, string | undefined>>;
  transactionKey: Uint8Array;
  redirectUris: readonly string[];
  transactionLifetimeSeconds?: number;
  now?: () => number;
  fetch?: NonNullable<Parameters<typeof oidc.discovery>[4]>[typeof oidc.customFetch];
}

export function createNodeOidcAdapter(
  options: NodeOidcAdapterOptions,
): AuthenticationOidcAdapter {
  const transactionCodec: OidcTransactionCodec = createOidcTransactionCodec(options.transactionKey);
  const lifetimeSeconds = options.transactionLifetimeSeconds ?? 600;
  if (!Number.isInteger(lifetimeSeconds) || !Number.isFinite(lifetimeSeconds) ||
    lifetimeSeconds <= 0 || lifetimeSeconds > MAX_AUTHENTICATION_LIFETIME_SECONDS) {
    throw new RangeError(`OIDC transaction lifetime must be a positive integer no greater than ${MAX_AUTHENTICATION_LIFETIME_SECONDS} seconds`);
  }
  const lifetime = lifetimeSeconds * 1_000;
  const now = options.now ?? Date.now;
  const configurations = new Map<string, Promise<oidc.Configuration>>();
  const redirectUris = new Set(options.redirectUris.map((value) => new URL(value).href));
  const assertRedirectUri = (value: string): string => {
    let normalized: string;
    try {
      normalized = new URL(value).href;
    } catch {
      throw new AuthenticationRuntimeError("invalid_request", "OIDC redirect URI is invalid", 400);
    }
    if (!redirectUris.has(normalized)) throw new AuthenticationRuntimeError(
      "invalid_request", "OIDC redirect URI is not allowed", 400,
    );
    return normalized;
  };
  const configuration = (provider: Parameters<AuthenticationOidcAdapter["begin"]>[0]["provider"]) => {
    let pending = configurations.get(provider.id);
    if (!pending) {
      const clientId = options.configuration[provider.clientIdConfigurationKey];
      const clientSecret = options.configuration[provider.clientSecretConfigurationKey];
      if (!clientId || !clientSecret) throw new AuthenticationRuntimeError(
        "provider_not_supported", "OIDC provider is not configured", 503,
      );
      pending = oidc.discovery(
        new URL(provider.issuer),
        clientId,
        { client_secret: clientSecret },
        oidc.ClientSecretBasic(clientSecret),
        options.fetch ? { [oidc.customFetch]: options.fetch } : undefined,
      );
      configurations.set(provider.id, pending);
      void pending.catch(() => {
        if (configurations.get(provider.id) === pending) configurations.delete(provider.id);
      });
    }
    return pending;
  };
  return {
    async begin({ provider, redirectUri }) {
      try {
        redirectUri = assertRedirectUri(redirectUri);
        const config = await configuration(provider);
        const codeVerifier = oidc.randomPKCECodeVerifier();
        const codeChallenge = await oidc.calculatePKCECodeChallenge(codeVerifier);
        const state = oidc.randomState();
        const nonce = oidc.randomNonce();
        const authorizationUrl = oidc.buildAuthorizationUrl(config, {
          response_type: "code",
          redirect_uri: redirectUri,
          scope: provider.scopes.join(" "),
          code_challenge: codeChallenge,
          code_challenge_method: "S256",
          state,
          nonce,
        });
        return {
          authorizationUrl: authorizationUrl.href,
          transaction: transactionCodec.encode({
            providerId: provider.id,
            redirectUri,
            codeVerifier,
            state,
            nonce,
            expiresAt: now() + lifetime,
          }),
        };
      } catch (error) {
        if (error instanceof AuthenticationRuntimeError) throw error;
        throw new AuthenticationRuntimeError("provider_not_supported", "OIDC provider is unavailable", 503);
      }
    },
    async complete({ provider, redirectUri, transaction, parameters }) {
      redirectUri = assertRedirectUri(redirectUri);
      const saved = transactionCodec.decode(transaction);
      if (
        !saved ||
        saved.providerId !== provider.id ||
        saved.redirectUri !== redirectUri ||
        saved.expiresAt <= now()
      ) throw new AuthenticationRuntimeError("invalid_oidc_response", "OIDC transaction is invalid or expired", 401);
      try {
        const config = await configuration(provider);
        const callback = new URL(redirectUri);
        for (const [name, value] of Object.entries(parameters)) callback.searchParams.set(name, value);
        const tokens = await oidc.authorizationCodeGrant(config, callback, {
          pkceCodeVerifier: saved.codeVerifier,
          expectedState: saved.state,
          expectedNonce: saved.nonce,
          idTokenExpected: true,
        });
        const claims = tokens.claims()!;
        return {
          issuer: provider.issuer,
          subject: claims.sub,
          claims: { ...claims },
        };
      } catch (error) {
        if (error instanceof AuthenticationRuntimeError) throw error;
        throw new AuthenticationRuntimeError("invalid_oidc_response", "OIDC response could not be verified", 401);
      }
    },
  };
}
