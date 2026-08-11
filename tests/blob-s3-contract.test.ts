import { describe, expect, it, vi } from "vitest";
import { createS3BlobAdapter, s3BlobApplicationTarget } from "@slopmissle/blob-s3";
import { AssetRuntimeError, type AssetMetadata } from "@slopmissle/runtime";

const definition = (temporary = false) => ({
  id: "asset.avatar", kind: "asset", name: "Avatar", mediaTypes: ["image/png"], maximumBytes: 10,
  access: "public", ownership: "none", scan: "required", retention: temporary ? { kind: "temporary", seconds: 2 } : { kind: "permanent" },
});
const store = { id: "store.s3", kind: "blobStore", name: "S3", capabilities: ["checksums", "directUpload", "directDownload"] };

function harness() {
  const metadata = new Map<string, AssetMetadata>();
  const objects = new Map<string, { ContentLength?: number; ContentType?: string; ChecksumSHA256?: string }>();
  const send = vi.fn(async (command: { constructor: { name: string }; input: Record<string, unknown> }) => {
    const kind = command.constructor.name;
    const key = String(command.input.Key);
    if (kind === "PutObjectCommand" && key.includes("/metadata/")) {
      const value = JSON.parse(String(command.input.Body)) as AssetMetadata;
      metadata.set(value.id, value);
      return {};
    }
    if (kind === "GetObjectCommand") {
      const id = key.split("/").at(-1)?.replace(/\.json$/, "") ?? "";
      const value = metadata.get(id);
      if (!value) throw Object.assign(new Error("missing"), { name: "NoSuchKey" });
      return { Body: { transformToString: async () => JSON.stringify(value) } };
    }
    if (kind === "HeadObjectCommand") {
      const id = key.split("/").at(-1) ?? "";
      const value = objects.get(id);
      if (!value) throw new Error("missing bytes");
      return value;
    }
    if (kind === "DeleteObjectCommand") return {};
    return {};
  });
  const presign = vi.fn(async (_client, command: { constructor: { name: string } }) => `https://storage.test/${command.constructor.name}`);
  const adapter = createS3BlobAdapter({ client: { send } as never, bucket: "bucket", prefix: "/prefix/", serverSideEncryption: "aws:kms", kmsKeyId: "key", hostCapabilities: ["versioning"], presign: presign as never });
  return { adapter, metadata, objects, send, presign };
}

describe("S3 blob adapter provider contract", () => {
  it("validates configuration and exposes composed capabilities", () => {
    expect(() => createS3BlobAdapter({ client: {} as never, bucket: "" })).toThrow("bucket");
    const { adapter } = harness();
    expect([...adapter.capabilities]).toEqual(expect.arrayContaining(["checksums", "directUpload", "directDownload", "encryption", "versioning"]));
  });

  it("supports unencrypted defaults and both missing-object response forms", async () => {
    const empty = createS3BlobAdapter({ client: { send: vi.fn(async () => ({})) } as never, bucket: "bucket", presign: vi.fn() as never });
    expect([...empty.capabilities]).not.toContain("encryption");
    await expect(empty.getMetadata("missing")).resolves.toBeUndefined();
    const missing = createS3BlobAdapter({
      client: { send: vi.fn(async () => { throw Object.assign(new Error("missing"), { name: "NotFound" }); }) } as never,
      bucket: "bucket", presign: vi.fn() as never,
    });
    await expect(missing.getMetadata("missing")).resolves.toBeUndefined();
  });

  it("normalizes upload metadata, checksums, encryption, filenames, and expiry", async () => {
    const { adapter, metadata, presign } = harness();
    const begun = await adapter.beginUpload({
      definition: definition(true) as never, store: store as never, ownerId: null, now: 1_000,
      upload: { filename: "../bad\u0000/name.png", contentType: "image/png", size: 4, checksum: "AA", expiresInSeconds: 100 },
    });
    expect(begun.metadata).toMatchObject({ filename: "name.png", expectedChecksum: "sha256:aa", expiresAt: 3_000, state: "uploading" });
    expect(begun.grant).toMatchObject({ method: "PUT", expiresAt: 3_000, headers: { "content-type": "image/png", "x-amz-server-side-encryption": "aws:kms" } });
    expect(metadata.get(begun.metadata.id)).toEqual(begun.metadata);
    expect(presign).toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.objectContaining({ expiresIn: 2 }));

    const noChecksum = await adapter.beginUpload({ definition: definition() as never, store: store as never, ownerId: "u", now: 1_000, upload: { filename: "\u0000", contentType: "image/png", size: 1 } });
    expect(noChecksum.metadata).toMatchObject({ filename: "asset", ownerId: "u" });
    expect(noChecksum.metadata).not.toHaveProperty("expectedChecksum");
  });

  it("completes, rejects, aborts, scans, downloads, deletes, and reports missing state", async () => {
    const { adapter, metadata, objects, send } = harness();
    const begun = await adapter.beginUpload({ definition: definition() as never, store: store as never, ownerId: null, now: 1, upload: { filename: "a.png", contentType: "image/png", size: 4 } });
    objects.set(begun.metadata.id, { ContentLength: 4, ContentType: "image/png", ChecksumSHA256: Buffer.from("aa", "hex").toString("base64") });
    const completed = await adapter.completeUpload({ assetId: begun.metadata.id, now: 2 });
    expect(completed).toMatchObject({ state: "quarantined", integrity: "verified", observedSize: 4, checksum: "sha256:aa" });
    expect(await adapter.completeUpload({ assetId: begun.metadata.id, now: 3 })).toEqual(completed);
    const grant = await adapter.createDownloadGrant({ metadata: completed, expiresInSeconds: 5, now: 10 });
    expect(grant).toMatchObject({ method: "GET", expiresAt: 5_010, headers: {} });
    expect(await adapter.recordScan({ assetId: begun.metadata.id, safe: true, now: 4 })).toMatchObject({ state: "ready" });
    await expect(adapter.recordScan({ assetId: begun.metadata.id, safe: true, now: 5 })).rejects.toMatchObject({ code: "asset_not_ready" });
    expect(await adapter.delete(begun.metadata.id, 6)).toMatchObject({ state: "deleted", deletedAt: 6 });

    const unsafe = await adapter.beginUpload({ definition: definition() as never, store: store as never, ownerId: null, now: 1, upload: { filename: "b", contentType: "image/png", size: 2 } });
    objects.set(unsafe.metadata.id, { ContentLength: 2, ContentType: "image/png" });
    await adapter.completeUpload({ assetId: unsafe.metadata.id, now: 2 });
    expect(await adapter.recordScan({ assetId: unsafe.metadata.id, safe: false, now: 3 })).toMatchObject({ state: "rejected", deletedAt: 3 });

    const mismatch = await adapter.beginUpload({ definition: definition() as never, store: store as never, ownerId: null, now: 1, upload: { filename: "c", contentType: "image/png", size: 2, checksum: "aa" } });
    objects.set(mismatch.metadata.id, { ContentLength: 3, ContentType: "text/plain", ChecksumSHA256: Buffer.from("bb", "hex").toString("base64") });
    await expect(adapter.completeUpload({ assetId: mismatch.metadata.id, checksum: "cc", now: 3 })).rejects.toMatchObject({ code: "invalid_asset_input" });
    expect(metadata.get(mismatch.metadata.id)).toMatchObject({ state: "rejected" });

    const notReady = await adapter.beginUpload({ definition: definition() as never, store: store as never, ownerId: null, now: 1, upload: { filename: "d", contentType: "image/png", size: 1 } });
    await expect(adapter.completeUpload({ assetId: notReady.metadata.id, now: 2 })).rejects.toMatchObject({ code: "asset_not_ready" });
    await adapter.abortUpload(notReady.metadata.id);
    await adapter.abortUpload("missing");
    expect(metadata.get(notReady.metadata.id)).toMatchObject({ state: "deleted" });
    await expect(adapter.delete("missing", 1)).rejects.toBeInstanceOf(AssetRuntimeError);
    expect(send).toHaveBeenCalled();
  });

  it("validates and emits the deployment target", () => {
    const target = s3BlobApplicationTarget({ adapterId: "adapter" });
    expect(() => target.emit({ application: { nodes: [], edges: [] } } as never)).toThrow("does not exist");
    const adapterNode = { id: "adapter", kind: "blobAdapter", name: "S3", regionConfigurationKey: "REGION", bucketConfigurationKey: "BUCKET", accessKeyConfigurationKey: "ACCESS", secretKeyConfigurationKey: "SECRET", endpointConfigurationKey: "ENDPOINT", forcePathStyle: true };
    expect(() => target.emit({ application: { nodes: [adapterNode], edges: [] } } as never)).toThrow("has no store");
    const asset = definition();
    const emitted = target.emit({ application: {
      nodes: [adapterNode, store, asset],
      edges: [{ kind: "adaptsBlobStore", from: "adapter", to: store.id }, { kind: "storesAsset", from: store.id, to: asset.id }],
    } } as never);
    const source = emitted.files?.[0]?.contents ?? "";
    expect(source).toContain("createS3BlobAdapter");
    expect(source).toContain("process.env[\"ENDPOINT\"]");
    expect(emitted.dependencies).toHaveProperty("@aws-sdk/client-s3");
  });
});
