import { createHash, randomBytes, randomUUID } from "node:crypto";
import { basename, join } from "node:path";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import type { ApplicationTargetContributor } from "@slopmissle/app-generator";
import {
  AssetRuntimeError,
  type AssetDownloadGrant,
  type AssetMetadata,
  type AssetStorageAdapter,
  type AssetUploadGrant,
  type BlobStoreDefinition,
} from "@slopmissle/runtime";

interface UploadGrantRecord {
  assetId: string;
  expiresAt: number;
  contentType: string;
  size: number;
  checksum?: string;
}

interface DownloadGrantRecord {
  assetId: string;
  expiresAt: number;
}

export interface LocalBlobAdapterOptions {
  rootDirectory: string;
  /** Declare capabilities supplied by the host volume or surrounding platform. */
  hostCapabilities?: readonly BlobStoreDefinition["capabilities"][number][];
}

function token(): string {
  return randomBytes(32).toString("base64url");
}

function checksum(bytes: Uint8Array): string {
  return `sha256:${createHash("sha256").update(bytes).digest("hex")}`;
}

function normalizedChecksum(value: string): string {
  const normalized = value.toLowerCase();
  return normalized.startsWith("sha256:") ? normalized : `sha256:${normalized}`;
}

function safeFilename(value: string): string {
  const name = basename(value).replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return name || "asset";
}

const localAssetId = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function localAssetPath(directory: string, id: string, suffix = ""): string {
  if (!localAssetId.test(id)) {
    throw new AssetRuntimeError("asset_not_found", "Asset not found", 404);
  }
  return join(directory, `${id}${suffix}`);
}

export async function createLocalBlobAdapter(
  options: LocalBlobAdapterOptions,
): Promise<AssetStorageAdapter> {
  const metadataDirectory = join(options.rootDirectory, "metadata");
  const blobDirectory = join(options.rootDirectory, "blobs");
  await mkdir(metadataDirectory, { recursive: true, mode: 0o700 });
  await mkdir(blobDirectory, { recursive: true, mode: 0o700 });
  const uploads = new Map<string, UploadGrantRecord>();
  const downloads = new Map<string, DownloadGrantRecord>();
  const capabilities = new Set<BlobStoreDefinition["capabilities"][number]>([
    "checksums",
    "lifecycleExpiration",
    ...(options.hostCapabilities ?? []),
  ]);
  const metadataPath = (id: string) => localAssetPath(metadataDirectory, id, ".json");
  const blobPath = (id: string) => localAssetPath(blobDirectory, id);
  const save = async (metadata: AssetMetadata): Promise<void> => {
    const temporary = `${metadataPath(metadata.id)}.${randomUUID()}.tmp`;
    await writeFile(temporary, JSON.stringify(metadata), { encoding: "utf8", mode: 0o600, flag: "wx" });
    await rename(temporary, metadataPath(metadata.id));
  };
  const load = async (id: string): Promise<AssetMetadata | undefined> => {
    try {
      return JSON.parse(await readFile(metadataPath(id), "utf8")) as AssetMetadata;
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return undefined;
      throw error;
    }
  };
  const required = async (id: string): Promise<AssetMetadata> => {
    const metadata = await load(id);
    if (!metadata) throw new AssetRuntimeError("asset_not_found", "Asset not found", 404);
    return metadata;
  };
  const adapter: AssetStorageAdapter = {
    capabilities,
    async beginUpload({ definition, store, ownerId, upload, now }) {
      const id = randomUUID();
      const expiresAt = definition.retention.kind === "temporary"
        ? now + definition.retention.seconds * 1_000
        : undefined;
      const metadata: AssetMetadata = {
        id,
        assetId: definition.id,
        assetName: definition.name,
        blobStoreId: store.id,
        storageKey: id,
        filename: safeFilename(upload.filename),
        contentType: upload.contentType,
        declaredSize: upload.size,
        integrity: "pending",
        state: "uploading",
        scanRequired: definition.scan === "required",
        ownerId,
        createdAt: now,
        ...(expiresAt === undefined ? {} : { expiresAt }),
      };
      await save(metadata);
      const grantToken = token();
      const grantExpiresAt = Math.min(
        now + (upload.expiresInSeconds ?? 600) * 1_000,
        expiresAt ?? Number.POSITIVE_INFINITY,
      );
      uploads.set(grantToken, {
        assetId: id,
        expiresAt: grantExpiresAt,
        contentType: upload.contentType,
        size: upload.size,
        ...(upload.checksum ? { checksum: normalizedChecksum(upload.checksum) } : {}),
      });
      const grant: AssetUploadGrant = {
        kind: "upload",
        transfer: "proxy",
        assetId: id,
        token: grantToken,
        expiresAt: grantExpiresAt,
        headers: {
          "content-type": upload.contentType,
          ...(upload.checksum ? { "x-content-sha256": normalizedChecksum(upload.checksum) } : {}),
        },
      };
      return { metadata, grant };
    },
    async writeProxyUpload({ token: grantToken, bytes, contentType, checksum: claimedChecksum, now }) {
      const grant = uploads.get(grantToken);
      if (!grant || grant.expiresAt <= now) {
        uploads.delete(grantToken);
        throw new AssetRuntimeError("invalid_asset_grant", "Upload grant is invalid or expired", 401);
      }
      if (contentType.toLowerCase() !== grant.contentType || bytes.byteLength !== grant.size) {
        throw new AssetRuntimeError("invalid_asset_input", "Uploaded bytes do not match the grant", 400);
      }
      const observedChecksum = checksum(bytes);
      const expectedChecksum = grant.checksum ?? (claimedChecksum ? normalizedChecksum(claimedChecksum) : undefined);
      if (expectedChecksum && expectedChecksum !== observedChecksum) {
        throw new AssetRuntimeError("invalid_asset_input", "Asset checksum does not match", 400);
      }
      const metadata = await required(grant.assetId);
      if (metadata.expiresAt !== undefined && metadata.expiresAt <= now) {
        uploads.delete(grantToken);
        throw new AssetRuntimeError("invalid_asset_grant", "Upload grant is invalid or expired", 401);
      }
      if (metadata.state !== "uploading") throw new AssetRuntimeError("invalid_asset_grant", "Upload is already complete", 409);
      const temporary = `${blobPath(metadata.id)}.${randomUUID()}.tmp`;
      await writeFile(temporary, bytes, { mode: 0o600, flag: "wx" });
      await rename(temporary, blobPath(metadata.id));
      const updated: AssetMetadata = {
        ...metadata,
        observedSize: bytes.byteLength,
        checksum: observedChecksum,
        integrity: "verified",
        state: metadata.scanRequired ? "quarantined" : "ready",
        completedAt: now,
      };
      await save(updated);
      uploads.delete(grantToken);
      return updated;
    },
    async completeUpload({ assetId, checksum: expected }) {
      const metadata = await required(assetId);
      if (expected && metadata.checksum !== normalizedChecksum(expected)) {
        throw new AssetRuntimeError("invalid_asset_input", "Asset checksum does not match", 400);
      }
      if (metadata.state === "uploading") throw new AssetRuntimeError("asset_not_ready", "Asset bytes have not been uploaded", 409);
      return metadata;
    },
    async abortUpload(assetId) {
      uploads.forEach((grant, key) => {
        if (grant.assetId === assetId) uploads.delete(key);
      });
      const metadata = await load(assetId);
      if (metadata) await save({ ...metadata, state: "deleted", deletedAt: Date.now() });
      await unlink(blobPath(assetId)).catch(() => undefined);
    },
    getMetadata: load,
    async createDownloadGrant({ metadata, expiresInSeconds, now }) {
      const authoritative = await required(metadata.id);
      const grantToken = token();
      const expiresAt = Math.min(
        now + expiresInSeconds * 1_000,
        authoritative.expiresAt ?? Number.POSITIVE_INFINITY,
      );
      downloads.set(grantToken, { assetId: authoritative.id, expiresAt });
      const grant: AssetDownloadGrant = {
        kind: "download",
        transfer: "proxy",
        assetId: authoritative.id,
        token: grantToken,
        expiresAt,
      };
      return grant;
    },
    async readProxyDownload(grantToken, now) {
      const grant = downloads.get(grantToken);
      if (!grant || grant.expiresAt <= now) {
        downloads.delete(grantToken);
        throw new AssetRuntimeError("invalid_asset_grant", "Download grant is invalid or expired", 401);
      }
      const metadata = await required(grant.assetId);
      if (metadata.expiresAt !== undefined && metadata.expiresAt <= now) {
        downloads.delete(grantToken);
        throw new AssetRuntimeError("invalid_asset_grant", "Download grant is invalid or expired", 401);
      }
      if (metadata.state !== "ready") throw new AssetRuntimeError("asset_not_ready", "Asset is not ready", 409);
      return { metadata, bytes: new Uint8Array(await readFile(blobPath(metadata.id))) };
    },
    async recordScan({ assetId, safe, now }) {
      const metadata = await required(assetId);
      if (metadata.state !== "quarantined") throw new AssetRuntimeError("asset_not_ready", "Asset is not awaiting a scan", 409);
      const updated: AssetMetadata = {
        ...metadata,
        state: safe ? "ready" : "rejected",
        ...(!safe ? { deletedAt: now } : {}),
      };
      if (!safe) await unlink(blobPath(assetId)).catch(() => undefined);
      await save(updated);
      return updated;
    },
    async delete(assetId, now) {
      const metadata = await required(assetId);
      await unlink(blobPath(assetId)).catch(() => undefined);
      const updated: AssetMetadata = { ...metadata, state: "deleted", deletedAt: now };
      await save(updated);
      return updated;
    },
  };
  return adapter;
}

export interface LocalBlobApplicationTargetOptions {
  adapterId: string;
}

/**
 * Generates the asset runtime for a `protocol filesystem` blob adapter: files
 * live under the directory its configuration key names, or under `.assets`
 * beside the generated server when the key is unset.
 */
export function localBlobApplicationTarget(
  options: LocalBlobApplicationTargetOptions,
): ApplicationTargetContributor {
  return {
    id: `local-blob:${options.adapterId}`,
    role: "asset",
    provides: ["assets:runtime", "assets:filesystem"],
    emit: (context) => {
      const adapter = context.application.nodes.find(
        (node) => node.kind === "blobAdapter" && node.id === options.adapterId,
      );
      if (adapter?.kind !== "blobAdapter" || adapter.protocol !== "filesystem" || !adapter.directoryConfigurationKey) {
        throw new Error(`Selected blob adapter ${options.adapterId} is not a filesystem adapter`);
      }
      const storeEdge = context.application.edges.find(
        (edge) => edge.kind === "adaptsBlobStore" && edge.from === adapter.id,
      );
      const store = storeEdge
        ? context.application.nodes.find((node) => node.kind === "blobStore" && node.id === storeEdge.to)
        : undefined;
      if (store?.kind !== "blobStore") throw new Error(`Blob adapter ${adapter.name} has no store`);
      const definitions = context.application.nodes.filter(
        (node) => node.kind === "asset" && context.application.edges.some(
          (edge) => edge.kind === "storesAsset" && edge.from === store.id && edge.to === node.id,
        ),
      );
      const manifest = {
        definitions,
        stores: [store],
        bindings: definitions.map((definition) => ({ storeId: store.id, assetId: definition.id })),
      };
      return {
        dependencies: {
          "@slopmissle/blob-local": "workspace:*",
          "@slopmissle/runtime": "workspace:*",
        },
        files: [{
          path: "src/assets.generated.ts",
          contents: `// Generated filesystem asset runtime. Do not edit.\n` +
            `import { join } from "node:path";\n` +
            `import { createLocalBlobAdapter } from "@slopmissle/blob-local";\n` +
            `import { createAssetRuntime, type AssetManifest } from "@slopmissle/runtime";\n` +
            `const manifest = ${JSON.stringify(manifest, null, 2)} as AssetManifest;\n` +
            `export async function createGeneratedAssetRuntime(directory: string) {\n` +
            `  const rootDirectory = process.env[${JSON.stringify(adapter.directoryConfigurationKey)}] || join(directory, ".assets");\n` +
            `  const storage = await createLocalBlobAdapter({ rootDirectory, hostCapabilities: ${JSON.stringify(store.capabilities)} });\n` +
            `  return createAssetRuntime(manifest, storage);\n` +
            `}\n`,
        }],
      };
    },
  };
}
