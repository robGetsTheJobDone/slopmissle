import { randomUUID } from "node:crypto";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  type ServerSideEncryption,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { ApplicationTargetContributor } from "@slopmissle/app-generator";
import {
  AssetRuntimeError,
  type AssetMetadata,
  type AssetStorageAdapter,
  type BlobStoreDefinition,
} from "@slopmissle/runtime";

export interface S3BlobAdapterOptions {
  client: S3Client;
  bucket: string;
  prefix?: string;
  serverSideEncryption?: ServerSideEncryption;
  kmsKeyId?: string;
  hostCapabilities?: readonly BlobStoreDefinition["capabilities"][number][];
  presign?: typeof getSignedUrl;
}

function safeFilename(value: string): string {
  return value.split(/[\\/]/).at(-1)?.replace(/[\u0000-\u001f\u007f]/g, "").trim() || "asset";
}

function normalizedChecksum(value: string): string {
  return value.startsWith("sha256:") ? value.toLowerCase() : `sha256:${value.toLowerCase()}`;
}

function checksumBase64(value: string): string {
  return Buffer.from(normalizedChecksum(value).slice("sha256:".length), "hex").toString("base64");
}

function checksumHex(value: string): string {
  return `sha256:${Buffer.from(value, "base64").toString("hex")}`;
}

export function createS3BlobAdapter(options: S3BlobAdapterOptions): AssetStorageAdapter {
  if (!options.bucket) throw new Error("S3 bucket is required");
  const prefix = (options.prefix ?? "slopmissle-assets").replace(/^\/+|\/+$/g, "");
  const objectKey = (id: string) => `${prefix}/objects/${id}`;
  const metadataKey = (id: string) => `${prefix}/metadata/${id}.json`;
  const encryption = options.serverSideEncryption
    ? {
        ServerSideEncryption: options.serverSideEncryption,
        ...(options.kmsKeyId ? { SSEKMSKeyId: options.kmsKeyId } : {}),
      }
    : {};
  const capabilities = new Set<BlobStoreDefinition["capabilities"][number]>([
    "checksums",
    "directUpload",
    "directDownload",
    ...(options.serverSideEncryption ? ["encryption" as const] : []),
    ...(options.hostCapabilities ?? []),
  ]);
  const presign = options.presign ?? getSignedUrl;
  const save = async (metadata: AssetMetadata): Promise<void> => {
    await options.client.send(new PutObjectCommand({
      Bucket: options.bucket,
      Key: metadataKey(metadata.id),
      Body: JSON.stringify(metadata),
      ContentType: "application/json",
      ...encryption,
    }));
  };
  const load = async (id: string): Promise<AssetMetadata | undefined> => {
    try {
      const result = await options.client.send(new GetObjectCommand({
        Bucket: options.bucket,
        Key: metadataKey(id),
      }));
      const text = await result.Body?.transformToString();
      return text ? JSON.parse(text) as AssetMetadata : undefined;
    } catch (error) {
      if (error && typeof error === "object" && "name" in error &&
        (error.name === "NoSuchKey" || error.name === "NotFound")) return undefined;
      throw error;
    }
  };
  const required = async (id: string): Promise<AssetMetadata> => {
    const metadata = await load(id);
    if (!metadata) throw new AssetRuntimeError("asset_not_found", "Asset not found", 404);
    return metadata;
  };
  return {
    capabilities,
    async beginUpload({ definition, store, ownerId, upload, now }) {
      const id = randomUUID();
      const expiresAt = definition.retention.kind === "temporary"
        ? now + definition.retention.seconds * 1_000
        : undefined;
      const expectedChecksum = upload.checksum ? normalizedChecksum(upload.checksum) : undefined;
      const metadata: AssetMetadata = {
        id,
        assetId: definition.id,
        assetName: definition.name,
        blobStoreId: store.id,
        storageKey: objectKey(id),
        filename: safeFilename(upload.filename),
        contentType: upload.contentType,
        declaredSize: upload.size,
        integrity: "pending",
        state: "uploading",
        scanRequired: definition.scan === "required",
        ownerId,
        createdAt: now,
        ...(expectedChecksum ? { expectedChecksum } : {}),
        ...(expiresAt === undefined ? {} : { expiresAt }),
      };
      await save(metadata);
      const lifetime = Math.min(
        upload.expiresInSeconds ?? 600,
        expiresAt === undefined ? 3_600 : Math.max(1, Math.floor((expiresAt - now) / 1_000)),
      );
      const checksum = expectedChecksum ? checksumBase64(expectedChecksum) : undefined;
      const headers = {
        "content-type": upload.contentType,
        "if-none-match": "*",
        ...(checksum ? { "x-amz-checksum-sha256": checksum } : {}),
        ...(options.serverSideEncryption ? { "x-amz-server-side-encryption": options.serverSideEncryption } : {}),
      };
      const command = new PutObjectCommand({
        Bucket: options.bucket,
        Key: objectKey(id),
        ContentType: upload.contentType,
        IfNoneMatch: "*",
        ...(checksum ? { ChecksumSHA256: checksum } : {}),
        ...encryption,
      });
      const url = await presign(options.client, command, {
        expiresIn: lifetime,
        unhoistableHeaders: new Set([
          "if-none-match",
          ...(checksum ? ["x-amz-checksum-sha256"] : []),
        ]),
      });
      return {
        metadata,
        grant: {
          kind: "upload",
          transfer: "direct",
          method: "PUT",
          url,
          assetId: id,
          expiresAt: now + lifetime * 1_000,
          headers,
        },
      };
    },
    async completeUpload({ assetId, checksum: claimedChecksum, now }) {
      const metadata = await required(assetId);
      if (metadata.state !== "uploading") return metadata;
      let head;
      try {
        head = await options.client.send(new HeadObjectCommand({
          Bucket: options.bucket,
          Key: objectKey(assetId),
          ChecksumMode: "ENABLED",
        }));
      } catch {
        throw new AssetRuntimeError("asset_not_ready", "Asset bytes have not been uploaded", 409);
      }
      const observedChecksum = head.ChecksumSHA256 ? checksumHex(head.ChecksumSHA256) : undefined;
      const expectedChecksum = metadata.expectedChecksum ??
        (claimedChecksum ? normalizedChecksum(claimedChecksum) : undefined);
      if (
        head.ContentLength !== metadata.declaredSize ||
        head.ContentType?.toLowerCase() !== metadata.contentType ||
        (expectedChecksum && observedChecksum !== expectedChecksum)
      ) {
        await options.client.send(new DeleteObjectCommand({ Bucket: options.bucket, Key: objectKey(assetId) }));
        const rejected: AssetMetadata = { ...metadata, integrity: "failed", state: "rejected", deletedAt: now };
        await save(rejected);
        throw new AssetRuntimeError("invalid_asset_input", "Uploaded object does not match its grant", 400);
      }
      const updated: AssetMetadata = {
        ...metadata,
        observedSize: head.ContentLength,
        ...(observedChecksum ? { checksum: observedChecksum } : {}),
        integrity: "verified",
        state: metadata.scanRequired ? "quarantined" : "ready",
        completedAt: now,
      };
      await save(updated);
      return updated;
    },
    async abortUpload(assetId) {
      await options.client.send(new DeleteObjectCommand({ Bucket: options.bucket, Key: objectKey(assetId) }));
      const metadata = await load(assetId);
      if (metadata) await save({ ...metadata, state: "deleted", deletedAt: Date.now() });
    },
    getMetadata: load,
    async createDownloadGrant({ metadata, expiresInSeconds, now }) {
      const command = new GetObjectCommand({
        Bucket: options.bucket,
        Key: objectKey(metadata.id),
        ResponseContentType: metadata.contentType,
        ResponseContentDisposition: `inline; filename*=UTF-8''${encodeURIComponent(metadata.filename)}`,
      });
      return {
        kind: "download",
        transfer: "direct",
        method: "GET",
        url: await presign(options.client, command, { expiresIn: expiresInSeconds }),
        headers: {},
        assetId: metadata.id,
        expiresAt: now + expiresInSeconds * 1_000,
      };
    },
    async recordScan({ assetId, safe, now }) {
      const metadata = await required(assetId);
      if (metadata.state !== "quarantined") throw new AssetRuntimeError("asset_not_ready", "Asset is not awaiting a scan", 409);
      if (!safe) await options.client.send(new DeleteObjectCommand({ Bucket: options.bucket, Key: objectKey(assetId) }));
      const updated: AssetMetadata = { ...metadata, state: safe ? "ready" : "rejected", ...(!safe ? { deletedAt: now } : {}) };
      await save(updated);
      return updated;
    },
    async delete(assetId, now) {
      const metadata = await required(assetId);
      await options.client.send(new DeleteObjectCommand({ Bucket: options.bucket, Key: objectKey(assetId) }));
      const updated: AssetMetadata = { ...metadata, state: "deleted", deletedAt: now };
      await save(updated);
      return updated;
    },
  };
}

export interface S3BlobApplicationTargetOptions {
  adapterId: string;
}

/** S3-compatible asset runtime contribution for a selected deployment adapter. */
export function s3BlobApplicationTarget(
  options: S3BlobApplicationTargetOptions,
): ApplicationTargetContributor {
  return {
    id: `s3-blob:${options.adapterId}`,
    role: "asset",
    provides: ["assets:runtime", "assets:s3"],
    emit: (context) => {
      const adapter = context.application.nodes.find(
        (node) => node.kind === "blobAdapter" && node.id === options.adapterId,
      );
      if (adapter?.kind !== "blobAdapter") {
        throw new Error(`Selected blob adapter ${options.adapterId} does not exist`);
      }
      if (adapter.protocol === "filesystem") throw new Error(`Selected blob adapter ${adapter.name} is not an S3 adapter`);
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
          "@aws-sdk/client-s3": "^3.1103.0",
          "@slopmissle/blob-s3": "workspace:*",
          "@slopmissle/runtime": "workspace:*",
        },
        files: [{
          path: "src/assets.generated.ts",
          contents: `// Generated S3-compatible asset runtime. Do not edit.\n` +
            `import { S3Client } from "@aws-sdk/client-s3";\n` +
            `import { createS3BlobAdapter } from "@slopmissle/blob-s3";\n` +
            `import { createAssetRuntime, type AssetManifest } from "@slopmissle/runtime";\n` +
            `const manifest = ${JSON.stringify(manifest, null, 2)} as AssetManifest;\n` +
            `export async function createGeneratedAssetRuntime(_directory: string) {\n` +
            `  const region = process.env[${JSON.stringify(adapter.regionConfigurationKey)}];\n` +
            `  const bucket = process.env[${JSON.stringify(adapter.bucketConfigurationKey)}];\n` +
            `  if (!region || !bucket) throw new Error("Missing generated S3 asset configuration");\n` +
            `  const accessKeyId = process.env[${JSON.stringify(adapter.accessKeyConfigurationKey)}];\n` +
            `  const secretAccessKey = process.env[${JSON.stringify(adapter.secretKeyConfigurationKey)}];\n` +
            `  const endpoint = ${adapter.endpointConfigurationKey ? `process.env[${JSON.stringify(adapter.endpointConfigurationKey)}]` : "undefined"};\n` +
            `  const client = new S3Client({ region, ...(endpoint ? { endpoint } : {}), forcePathStyle: ${adapter.forcePathStyle}, ...(accessKeyId && secretAccessKey ? { credentials: { accessKeyId, secretAccessKey } } : {}) });\n` +
            `  const storage = createS3BlobAdapter({ client, bucket, hostCapabilities: ${JSON.stringify(store.capabilities)} });\n` +
            `  return createAssetRuntime(manifest, storage);\n` +
            `}\n`,
        }],
      };
    },
  };
}
