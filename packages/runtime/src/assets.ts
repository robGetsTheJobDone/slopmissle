import type { ApplicationIr, Node } from "@slopmissle/ir";
import type { AuthorizationPrincipal } from "./index.js";

export type AssetDefinition = Extract<Node, { kind: "asset" }>;
export type BlobStoreDefinition = Extract<Node, { kind: "blobStore" }>;
export type AssetLifecycleState =
  | "uploading"
  | "quarantined"
  | "ready"
  | "rejected"
  | "deleted";

export interface AssetMetadata {
  id: string;
  assetId: string;
  assetName: string;
  blobStoreId: string;
  storageKey: string;
  filename: string;
  contentType: string;
  declaredSize: number;
  observedSize?: number;
  checksum?: string;
  expectedChecksum?: string;
  integrity: "pending" | "verified" | "failed";
  state: AssetLifecycleState;
  scanRequired: boolean;
  ownerId: string | null;
  createdAt: number;
  completedAt?: number;
  expiresAt?: number;
  deletedAt?: number;
}

export type AssetUploadGrant = {
  kind: "upload";
  assetId: string;
  expiresAt: number;
  headers: Readonly<Record<string, string>>;
} & (
  | { transfer: "proxy"; token: string }
  | { transfer: "direct"; method: "PUT" | "POST"; url: string; fields?: Readonly<Record<string, string>> }
);

export type AssetDownloadGrant = {
  kind: "download";
  assetId: string;
  expiresAt: number;
} & (
  | { transfer: "proxy"; token: string }
  | { transfer: "direct"; method: "GET"; url: string; headers: Readonly<Record<string, string>> }
);

export interface AssetUploadInput {
  filename: string;
  contentType: string;
  size: number;
  checksum?: string;
  expiresInSeconds?: number;
}

export interface AssetStorageAdapter {
  readonly capabilities: ReadonlySet<BlobStoreDefinition["capabilities"][number]>;
  beginUpload(input: {
    definition: AssetDefinition;
    store: BlobStoreDefinition;
    ownerId: string | null;
    upload: AssetUploadInput;
    now: number;
  }): Promise<{ metadata: AssetMetadata; grant: AssetUploadGrant }>;
  writeProxyUpload?(input: {
    token: string;
    bytes: Uint8Array;
    contentType: string;
    checksum?: string;
    now: number;
  }): Promise<AssetMetadata>;
  completeUpload(input: {
    assetId: string;
    checksum?: string;
    now: number;
  }): Promise<AssetMetadata>;
  abortUpload(assetId: string): Promise<void>;
  getMetadata(assetId: string): Promise<AssetMetadata | undefined>;
  createDownloadGrant(input: {
    metadata: AssetMetadata;
    expiresInSeconds: number;
    now: number;
  }): Promise<AssetDownloadGrant>;
  readProxyDownload?(token: string, now: number): Promise<{
    metadata: AssetMetadata;
    bytes: Uint8Array;
  }>;
  recordScan(input: { assetId: string; safe: boolean; now: number }): Promise<AssetMetadata>;
  delete(assetId: string, now: number): Promise<AssetMetadata>;
}

export type AssetOperation = "upload" | "read" | "download" | "delete" | "scan";

export interface AssetAuthorizationInput {
  operation: AssetOperation;
  principal: AuthorizationPrincipal;
  definition: AssetDefinition;
  metadata?: AssetMetadata;
}

export interface AssetRuntimeOptions {
  now?: () => number;
  defaultGrantLifetimeSeconds?: number;
  authorize?(input: AssetAuthorizationInput): boolean | Promise<boolean>;
}

export interface AssetManifest {
  definitions: readonly AssetDefinition[];
  stores: readonly BlobStoreDefinition[];
  bindings: readonly { storeId: string; assetId: string }[];
}

export type AssetRuntimeErrorCode =
  | "asset_not_found"
  | "asset_not_ready"
  | "asset_access_denied"
  | "invalid_asset_input"
  | "unsupported_asset_capability"
  | "invalid_asset_grant";

export class AssetRuntimeError extends Error {
  constructor(
    readonly code: AssetRuntimeErrorCode,
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "AssetRuntimeError";
  }
}

export interface AssetRuntime {
  readonly definitions: readonly AssetDefinition[];
  beginUpload(asset: string, principal: AuthorizationPrincipal, input: AssetUploadInput): Promise<{
    metadata: AssetMetadata;
    grant: AssetUploadGrant;
  }>;
  writeProxyUpload(token: string, bytes: Uint8Array, input: { contentType: string; checksum?: string }): Promise<AssetMetadata>;
  completeUpload(assetId: string, principal: AuthorizationPrincipal, checksum?: string): Promise<AssetMetadata>;
  abortUpload(assetId: string, principal: AuthorizationPrincipal): Promise<void>;
  metadata(assetId: string, principal: AuthorizationPrincipal): Promise<AssetMetadata>;
  beginDownload(assetId: string, principal: AuthorizationPrincipal, expiresInSeconds?: number): Promise<AssetDownloadGrant>;
  readProxyDownload(token: string): Promise<{ metadata: AssetMetadata; bytes: Uint8Array }>;
  /**
   * Reads a ready file for code inside the server, such as an agent shown the
   * photo its trigger names. No caller is checked, so this is never reachable
   * over HTTP; it reads only files of the named asset.
   */
  readAsServer(asset: string, fileId: string): Promise<{ metadata: AssetMetadata; bytes: Uint8Array }>;
  recordScan(assetId: string, safe: boolean, principal: AuthorizationPrincipal): Promise<AssetMetadata>;
  delete(assetId: string, principal: AuthorizationPrincipal): Promise<AssetMetadata>;
}

function safeAssetPrincipal(value: AuthorizationPrincipal): AuthorizationPrincipal | undefined {
  try {
    if (!value || typeof value !== "object" || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) return undefined;
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const id = descriptors.id;
    const roles = descriptors.roles;
    if (!id || !("value" in id) || (id.value !== null && (typeof id.value !== "string" || !id.value)) ||
      !roles || !("value" in roles) || !Array.isArray(roles.value) || Object.getPrototypeOf(roles.value) !== Array.prototype) return undefined;
    if (Object.getOwnPropertySymbols(roles.value).length > 0) return undefined;
    const roleDescriptors = Object.getOwnPropertyDescriptors(roles.value);
    const length = (roleDescriptors as Record<string, PropertyDescriptor>).length;
    if (!length || !("value" in length) || typeof length.value !== "number" || !Number.isSafeInteger(length.value)) return undefined;
    const roleCount = length.value;
    if (Object.keys(roleDescriptors).length !== roleCount + 1) return undefined;
    const snapshot: string[] = [];
    for (let index = 0; index < roleCount; index += 1) {
      const descriptor = roleDescriptors[String(index)];
      if (!descriptor || !("value" in descriptor) || !descriptor.enumerable || typeof descriptor.value !== "string") return undefined;
      snapshot.push(descriptor.value);
    }
    return { id: id.value as string | null, roles: snapshot };
  } catch {
    return undefined;
  }
}

function anonymousPrincipal(): AuthorizationPrincipal {
  return { id: null, roles: [] };
}

function validSha256(value: string): boolean {
  return /^(?:sha256:)?[a-f0-9]{64}$/i.test(value);
}

export function createAssetRuntime(
  application: ApplicationIr | AssetManifest,
  adapter: AssetStorageAdapter,
  options: AssetRuntimeOptions = {},
): AssetRuntime {
  const manifest: AssetManifest = "definitions" in application
    ? application
    : {
        definitions: application.nodes.filter(
          (node): node is AssetDefinition => node.kind === "asset",
        ),
        stores: application.nodes.filter(
          (node): node is BlobStoreDefinition => node.kind === "blobStore",
        ),
        bindings: application.edges.flatMap((edge) => edge.kind === "storesAsset"
          ? [{ storeId: edge.from, assetId: edge.to }]
          : []),
      };
  const definitions = [...manifest.definitions];
  const stores = new Map<string, BlobStoreDefinition>();
  for (const store of manifest.stores) {
    if (stores.has(store.id)) throw new AssetRuntimeError("invalid_asset_input", `Duplicate blob store ${store.id}`, 500);
    stores.set(store.id, store);
  }
  const definitionsByReference = new Map<string, AssetDefinition>();
  for (const definition of definitions) {
    if (definitionsByReference.has(definition.id) || definitionsByReference.has(definition.name)) {
      throw new AssetRuntimeError("invalid_asset_input", `Duplicate asset reference ${definition.id} or ${definition.name}`, 500);
    }
    definitionsByReference.set(definition.id, definition);
    definitionsByReference.set(definition.name, definition);
  }
  const boundAssets = new Set<string>();
  for (const binding of manifest.bindings) {
    if (boundAssets.has(binding.assetId)) throw new AssetRuntimeError("invalid_asset_input", `Duplicate asset storage binding ${binding.assetId}`, 500);
    if (!definitionsByReference.has(binding.assetId) || !stores.has(binding.storeId)) {
      throw new AssetRuntimeError("invalid_asset_input", `Invalid asset storage binding ${binding.assetId}`, 500);
    }
    boundAssets.add(binding.assetId);
  }
  const storeFor = (assetId: string): BlobStoreDefinition => {
    const binding = manifest.bindings.find((candidate) => candidate.assetId === assetId);
    const store = binding ? stores.get(binding.storeId) : undefined;
    if (!store) throw new AssetRuntimeError("asset_not_found", "Asset storage is not configured", 500);
    for (const capability of store.capabilities) {
      if (!adapter.capabilities.has(capability)) throw new AssetRuntimeError(
        "unsupported_asset_capability",
        `Asset adapter does not satisfy ${capability}`,
        500,
      );
    }
    return store;
  };
  const now = options.now ?? Date.now;
  const defaultLifetime = options.defaultGrantLifetimeSeconds ?? 600;
  if (!Number.isSafeInteger(defaultLifetime) || defaultLifetime <= 0 || defaultLifetime > 3_600) {
    throw new AssetRuntimeError("invalid_asset_input", "Default asset grant lifetime is invalid", 500);
  }
  const definitionForMetadata = (metadata: AssetMetadata): AssetDefinition => {
    const definition = definitionsByReference.get(metadata.assetId);
    if (!definition) throw new AssetRuntimeError("asset_not_found", "Asset definition not found", 404);
    return definition;
  };
  const allowedByPolicy = (
    operation: AssetOperation,
    principal: AuthorizationPrincipal,
    definition: AssetDefinition,
    metadata?: AssetMetadata,
  ): boolean => {
    if (operation === "scan") return principal.roles.includes("system");
    if (operation === "upload") {
      return metadata
        ? definition.ownership === "uploader" && principal.id !== null && metadata.ownerId === principal.id
        : definition.ownership !== "uploader" || principal.id !== null;
    }
    if (operation === "delete") {
      return principal.id !== null && metadata?.ownerId === principal.id;
    }
    if (definition.access === "public") return true;
    if (definition.access === "authenticated") return principal.id !== null;
    return principal.id !== null && metadata?.ownerId === principal.id;
  };
  const authorize = async (
    operation: AssetOperation,
    principal: AuthorizationPrincipal,
    definition: AssetDefinition,
    metadata?: AssetMetadata,
  ): Promise<AuthorizationPrincipal> => {
    const safePrincipal = safeAssetPrincipal(principal);
    if (!safePrincipal) throw new AssetRuntimeError("asset_access_denied", "Asset access denied", 401);
    const allowed = options.authorize
      ? await options.authorize({ operation, principal: safePrincipal, definition, ...(metadata ? { metadata } : {}) })
      : allowedByPolicy(operation, safePrincipal, definition, metadata);
    if (!allowed) throw new AssetRuntimeError("asset_access_denied", "Asset access denied", safePrincipal.id ? 403 : 401);
    return safePrincipal;
  };
  const load = async (assetId: string): Promise<AssetMetadata> => {
    const metadata = await adapter.getMetadata(assetId);
    if (!metadata || metadata.state === "deleted") throw new AssetRuntimeError("asset_not_found", "Asset not found", 404);
    if (metadata.expiresAt !== undefined && metadata.expiresAt <= now()) {
      await adapter.delete(assetId, now());
      throw new AssetRuntimeError("asset_not_found", "Asset not found", 404);
    }
    return metadata;
  };
  return {
    definitions,
    async beginUpload(reference, principal, input) {
      const definition = definitionsByReference.get(reference);
      if (!definition) throw new AssetRuntimeError("asset_not_found", "Asset definition not found", 404);
      const safePrincipal = await authorize("upload", principal, definition);
      if (!Number.isSafeInteger(input.size) || input.size < 0 || input.size > definition.maximumBytes) {
        throw new AssetRuntimeError("invalid_asset_input", "Asset size is invalid", 400);
      }
      if (!definition.mediaTypes.includes(input.contentType.toLowerCase())) {
        throw new AssetRuntimeError("invalid_asset_input", "Asset content type is not allowed", 400);
      }
      if (!input.filename.trim()) throw new AssetRuntimeError("invalid_asset_input", "Asset filename is required", 400);
      if (input.checksum && !validSha256(input.checksum)) {
        throw new AssetRuntimeError("invalid_asset_input", "Asset checksum must be a SHA-256 hex digest", 400);
      }
      if (
        input.expiresInSeconds !== undefined &&
        (!Number.isSafeInteger(input.expiresInSeconds) || input.expiresInSeconds <= 0 || input.expiresInSeconds > 3_600)
      ) throw new AssetRuntimeError("invalid_asset_input", "Upload grant lifetime is invalid", 400);
      return adapter.beginUpload({
        definition,
        store: storeFor(definition.id),
        ownerId: definition.ownership === "uploader" ? safePrincipal.id : null,
        upload: { ...input, contentType: input.contentType.toLowerCase() },
        now: now(),
      });
    },
    async writeProxyUpload(token, bytes, input) {
      if (!adapter.writeProxyUpload) throw new AssetRuntimeError("unsupported_asset_capability", "Proxy upload is unavailable", 501);
      if (!token || !(bytes instanceof Uint8Array) || !input.contentType?.trim()) {
        throw new AssetRuntimeError("invalid_asset_input", "Proxy upload input is invalid", 400);
      }
      if (input.checksum && !validSha256(input.checksum)) {
        throw new AssetRuntimeError("invalid_asset_input", "Asset checksum must be a SHA-256 hex digest", 400);
      }
      return adapter.writeProxyUpload({ token, bytes, ...input, contentType: input.contentType.toLowerCase(), now: now() });
    },
    async completeUpload(assetId, principal, checksum) {
      const metadata = await load(assetId);
      const definition = definitionForMetadata(metadata);
      await authorize("upload", principal, definition, metadata);
      if (checksum && !validSha256(checksum)) {
        throw new AssetRuntimeError("invalid_asset_input", "Asset checksum must be a SHA-256 hex digest", 400);
      }
      return adapter.completeUpload({ assetId, ...(checksum ? { checksum } : {}), now: now() });
    },
    async abortUpload(assetId, principal) {
      const metadata = await load(assetId);
      await authorize("upload", principal, definitionForMetadata(metadata), metadata);
      await adapter.abortUpload(assetId);
    },
    async metadata(assetId, principal) {
      const metadata = await load(assetId);
      await authorize("read", principal, definitionForMetadata(metadata), metadata);
      return metadata;
    },
    async beginDownload(assetId, principal, expiresInSeconds = defaultLifetime) {
      const metadata = await load(assetId);
      const definition = definitionForMetadata(metadata);
      await authorize("download", principal, definition, metadata);
      if (metadata.state !== "ready") throw new AssetRuntimeError("asset_not_ready", "Asset is not ready", 409);
      if (!Number.isSafeInteger(expiresInSeconds) || expiresInSeconds <= 0 || expiresInSeconds > 3_600) {
        throw new AssetRuntimeError("invalid_asset_input", "Download grant lifetime is invalid", 400);
      }
      return adapter.createDownloadGrant({ metadata, expiresInSeconds, now: now() });
    },
    async readAsServer(asset, fileId) {
      const metadata = await load(fileId);
      const definition = definitionForMetadata(metadata);
      if (definition.name !== asset) throw new AssetRuntimeError("asset_not_found", "Asset not found", 404);
      if (metadata.state !== "ready") throw new AssetRuntimeError("asset_not_ready", "Asset is not ready", 409);
      if (!adapter.readProxyDownload) throw new AssetRuntimeError("unsupported_asset_capability", "Proxy download is unavailable", 501);
      const grant = await adapter.createDownloadGrant({ metadata, expiresInSeconds: 60, now: now() });
      if (grant.transfer !== "proxy") throw new AssetRuntimeError("unsupported_asset_capability", "Server reads need a proxy-capable store", 501);
      return adapter.readProxyDownload(grant.token, now());
    },
    async readProxyDownload(token) {
      if (!adapter.readProxyDownload) throw new AssetRuntimeError("unsupported_asset_capability", "Proxy download is unavailable", 501);
      if (!token) throw new AssetRuntimeError("invalid_asset_grant", "Proxy download token is required", 400);
      return adapter.readProxyDownload(token, now());
    },
    async recordScan(assetId, safe, principal) {
      if (typeof safe !== "boolean") throw new AssetRuntimeError("invalid_asset_input", "Asset scan result must be boolean", 400);
      const metadata = await load(assetId);
      await authorize("scan", principal, definitionForMetadata(metadata), metadata);
      return adapter.recordScan({ assetId, safe, now: now() });
    },
    async delete(assetId, principal) {
      const metadata = await load(assetId);
      await authorize("delete", principal, definitionForMetadata(metadata), metadata);
      return adapter.delete(assetId, now());
    },
  };
}

export const assetAnonymousPrincipal = anonymousPrincipal;
