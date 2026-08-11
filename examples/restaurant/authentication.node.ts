import {
  createAuthenticationPostgresPool,
  createNodeAuthentication,
  createSmtpAuthenticationNotifications,
  decodeOidcTransactionKey,
  migratePostgresAuthentication,
} from "@slopmissle/auth-node";
import { S3Client } from "@aws-sdk/client-s3";
import { createS3BlobAdapter } from "@slopmissle/blob-s3";
import { createRedisQueryCacheAdapter } from "@slopmissle/cache-redis";
import { createRedisKeyValueAdapter } from "@slopmissle/key-value-redis";
import type { AuthenticationManifest } from "@slopmissle/ir";
import { createHttpJsonTransportAdapter } from "@slopmissle/http-json";
import { createAssetRuntime, createKeyValueRuntime, createKeyValueRuntimeIdempotencyCoordinator, createKeyValueRuntimeRateLimiter, createQueryResultCacheRuntime, type AssetManifest, type AuthenticationRuntime, type AssetRuntime, type KeyValueStoreDefinition, type QueryCacheManifest } from "@slopmissle/runtime";
import { applicationAssetManifest, applicationAuthentication, applicationKeyValueStores, applicationQueryCacheManifest } from "./generated/application.js";

export interface RestaurantAuthenticationEnvironment {
  DATABASE_URL: string;
  AUTH_OIDC_TRANSACTION_KEY: string;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  SMTP_HOST: string;
  SMTP_PORT: string;
  SMTP_USER: string;
  SMTP_PASSWORD: string;
  AUTH_EMAIL_FROM: string;
  PUBLIC_APP_URL: string;
  S3_ENDPOINT?: string;
  S3_REGION: string;
  S3_BUCKET: string;
  S3_ACCESS_KEY_ID: string;
  S3_SECRET_ACCESS_KEY: string;
  REDIS_URL: string;
}

export async function bootstrapRestaurantAuthentication(
  environment: RestaurantAuthenticationEnvironment,
) {
  const pool = createAuthenticationPostgresPool({
    connectionString: environment.DATABASE_URL,
    max: 10,
    idleTimeoutMillis: 30_000,
  });
  await migratePostgresAuthentication(pool);
  const notifications = createSmtpAuthenticationNotifications({
    smtp: {
      host: environment.SMTP_HOST,
      port: Number(environment.SMTP_PORT),
      secure: Number(environment.SMTP_PORT) === 465,
      auth: {
        user: environment.SMTP_USER,
        pass: environment.SMTP_PASSWORD,
      },
    },
    from: environment.AUTH_EMAIL_FROM,
    publicBaseUrl: environment.PUBLIC_APP_URL,
    applicationName: "Bistro",
  });
  const authentication = await createNodeAuthentication({
    manifest: applicationAuthentication as unknown as AuthenticationManifest,
    pool,
    configuration: {
      GOOGLE_CLIENT_ID: environment.GOOGLE_CLIENT_ID,
      GOOGLE_CLIENT_SECRET: environment.GOOGLE_CLIENT_SECRET,
    },
    oidcTransactionKey: decodeOidcTransactionKey(
      environment.AUTH_OIDC_TRANSACTION_KEY,
    ),
    oidcRedirectUris: [
      new URL("/authentication/google/callback", environment.PUBLIC_APP_URL).href,
    ],
    notifications,
  });
  const assets = createAssetRuntime(
    applicationAssetManifest as unknown as AssetManifest,
    createS3BlobAdapter({
      client: new S3Client({
        region: environment.S3_REGION,
        ...(environment.S3_ENDPOINT
          ? { endpoint: environment.S3_ENDPOINT, forcePathStyle: true }
          : {}),
        credentials: {
          accessKeyId: environment.S3_ACCESS_KEY_ID,
          secretAccessKey: environment.S3_SECRET_ACCESS_KEY,
        },
      }),
      bucket: environment.S3_BUCKET,
      hostCapabilities: ["versioning"],
    }),
  );
  const cacheAdapter = await createRedisQueryCacheAdapter({
    url: environment.REDIS_URL,
    namespace: environment.S3_ENDPOINT ? "bistro-local" : "bistro-production",
  });
  const queryCache = createQueryResultCacheRuntime(
    applicationQueryCacheManifest as unknown as QueryCacheManifest,
    cacheAdapter,
  );
  const keyValueAdapter = await createRedisKeyValueAdapter({
    url: environment.REDIS_URL,
    prefix: environment.S3_ENDPOINT ? "bistro-local-state" : "bistro-production-state",
  });
  const keyValueStore = applicationKeyValueStores.find(
    (store) => store.name === "RuntimeState",
  );
  if (!keyValueStore) throw new Error("RuntimeState key-value store is missing");
  const keyValue = createKeyValueRuntime(
    keyValueStore as unknown as KeyValueStoreDefinition,
    keyValueAdapter,
  );
  const idempotency = createKeyValueRuntimeIdempotencyCoordinator(keyValue);
  const rateLimiter = createKeyValueRuntimeRateLimiter(keyValue);
  return {
    ...authentication,
    assets,
    queryCache,
    keyValue,
    idempotency,
    rateLimiter,
    pool,
    close: async () => {
      await Promise.all([pool.end(), cacheAdapter.close(), keyValueAdapter.close()]);
    },
  };
}

export function createRestaurantHttpTransport<TInvocation>(
  authentication: AuthenticationRuntime,
  assets: AssetRuntime,
) {
  return createHttpJsonTransportAdapter<TInvocation>({
    authentication: { runtime: authentication },
    assets: { runtime: assets, maximumProxyBytes: 10 * 1_024 * 1_024 },
  });
}
