import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createLocalBlobAdapter } from "@slopmissle/blob-local";

const directories: string[] = [];
const temporaryDirectory = async () => {
  const directory = await mkdtemp(join(tmpdir(), "slopmissle-blob-local-"));
  directories.push(directory);
  return directory;
};
afterEach(async () => Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))));

const definition = (temporary = false, scan = "disabled") => ({
  id: "asset.image", name: "Image", blobStoreId: "blob.local",
  retention: temporary ? { kind: "temporary", seconds: 10 } : { kind: "permanent" },
  scan, access: "public", ownership: "none", contentTypes: ["image/png"], maximumBytes: 100,
}) as never;
const store = { id: "blob.local", name: "Local", capabilities: ["checksums", "lifecycleExpiration"] } as never;
const bytes = new TextEncoder().encode("image");
const digest = createHash("sha256").update(bytes).digest("hex");

async function begin(root: string, options: { temporary?: boolean; scan?: "required" | "disabled"; checksum?: string; expiresInSeconds?: number; filename?: string; ownerId?: string | null } = {}) {
  const adapter = await createLocalBlobAdapter({ rootDirectory: root, hostCapabilities: ["encryption"] });
  const result = await adapter.beginUpload({
    definition: definition(options.temporary, options.scan), store, ownerId: options.ownerId ?? null, now: 1_000,
    upload: {
      filename: options.filename ?? "image.png", contentType: "image/png", size: bytes.byteLength,
      ...(options.checksum === undefined ? {} : { checksum: options.checksum }),
      ...(options.expiresInSeconds === undefined ? {} : { expiresInSeconds: options.expiresInSeconds }),
    },
  });
  if (result.grant.transfer !== "proxy") throw new Error("Expected proxy grant");
  return { adapter, ...result, token: result.grant.token };
}

describe("local blob adapter contract", () => {
  it("normalizes grants, filenames, retention, capabilities, and verified ready uploads", async () => {
    const root = await temporaryDirectory();
    const prefixed = await begin(root, { temporary: true, checksum: `SHA256:${digest.toUpperCase()}`, expiresInSeconds: 60, filename: "../\u0000  " });
    expect([...prefixed.adapter.capabilities]).toEqual(["checksums", "lifecycleExpiration", "encryption"]);
    expect(prefixed.metadata).toMatchObject({ filename: "asset", ownerId: null, expiresAt: 11_000, state: "uploading" });
    expect(prefixed.grant).toMatchObject({ expiresAt: 11_000, headers: { "content-type": "image/png", "x-content-sha256": `sha256:${digest}` } });
    const uploaded = await prefixed.adapter.writeProxyUpload!({ token: prefixed.token, bytes, contentType: "IMAGE/PNG", now: 2_000 });
    expect(uploaded).toMatchObject({ state: "ready", integrity: "verified", checksum: `sha256:${digest}`, observedSize: bytes.byteLength });
    await expect(prefixed.adapter.completeUpload({ assetId: uploaded.id, checksum: digest.toUpperCase(), now: 2_000 })).resolves.toEqual(uploaded);
    const download = await prefixed.adapter.createDownloadGrant({ metadata: uploaded, expiresInSeconds: 100, now: 2_000 });
    if (download.transfer !== "proxy") throw new Error("Expected proxy grant");
    expect(download.expiresAt).toBe(11_000);
    await expect(prefixed.adapter.readProxyDownload!(download.token, 10_999)).resolves.toMatchObject({ metadata: uploaded, bytes });
    await expect(prefixed.adapter.readProxyDownload!(download.token, 11_000)).rejects.toMatchObject({ code: "invalid_asset_grant", status: 401 });

    const { expiresAt: _ignoredExpiry, ...forgedMetadata } = uploaded;
    const forged = await prefixed.adapter.createDownloadGrant({ metadata: forgedMetadata, expiresInSeconds: 100, now: 2_000 });
    if (forged.transfer !== "proxy") throw new Error("Expected proxy grant");
    expect(forged.expiresAt).toBe(11_000);
    await expect(prefixed.adapter.readProxyDownload!(forged.token, 11_000)).rejects.toMatchObject({ code: "invalid_asset_grant", status: 401 });

    const staleGrant = await prefixed.adapter.createDownloadGrant({ metadata: uploaded, expiresInSeconds: 100, now: 2_000 });
    if (staleGrant.transfer !== "proxy") throw new Error("Expected proxy grant");
    await writeFile(join(root, "metadata", `${uploaded.id}.json`), JSON.stringify({ ...uploaded, expiresAt: 3_000 }));
    await expect(prefixed.adapter.readProxyDownload!(staleGrant.token, 3_000)).rejects.toMatchObject({ code: "invalid_asset_grant", status: 401 });
  });

  it("rejects invalid grants, mismatched bytes and checksums, stale metadata, and invalid completion state", async () => {
    const root = await temporaryDirectory();
    const missing = await begin(root);
    await expect(missing.adapter.writeProxyUpload!({ token: "missing", bytes, contentType: "image/png", now: 1_000 })).rejects.toMatchObject({ code: "invalid_asset_grant" });

    const expired = await begin(root, { expiresInSeconds: 1 });
    await expect(expired.adapter.writeProxyUpload!({ token: expired.token, bytes, contentType: "image/png", now: 2_000 })).rejects.toMatchObject({ code: "invalid_asset_grant" });

    const content = await begin(root);
    await expect(content.adapter.writeProxyUpload!({ token: content.token, bytes, contentType: "text/plain", now: 1_001 })).rejects.toMatchObject({ code: "invalid_asset_input" });
    await expect(content.adapter.writeProxyUpload!({ token: content.token, bytes: new Uint8Array(), contentType: "image/png", now: 1_001 })).rejects.toMatchObject({ code: "invalid_asset_input" });

    const claimed = await begin(root);
    await expect(claimed.adapter.writeProxyUpload!({ token: claimed.token, bytes, contentType: "image/png", checksum: "0".repeat(64), now: 1_001 })).rejects.toMatchObject({ code: "invalid_asset_input" });
    await expect(claimed.adapter.writeProxyUpload!({ token: claimed.token, bytes, contentType: "image/png", checksum: digest, now: 1_001 })).resolves.toMatchObject({ state: "ready" });
    await expect(claimed.adapter.completeUpload({ assetId: claimed.metadata.id, checksum: "0".repeat(64), now: 1_001 })).rejects.toMatchObject({ code: "invalid_asset_input" });

    const stale = await begin(root, { temporary: true });
    await writeFile(join(root, "metadata", `${stale.metadata.id}.json`), JSON.stringify({ ...stale.metadata, expiresAt: 1_000 }));
    await expect(stale.adapter.writeProxyUpload!({ token: stale.token, bytes, contentType: "image/png", now: 1_001 })).rejects.toMatchObject({ code: "invalid_asset_grant" });

    const completed = await begin(root);
    await writeFile(join(root, "metadata", `${completed.metadata.id}.json`), JSON.stringify({ ...completed.metadata, state: "ready" }));
    await expect(completed.adapter.writeProxyUpload!({ token: completed.token, bytes, contentType: "image/png", now: 1_001 })).rejects.toMatchObject({ code: "invalid_asset_grant", status: 409 });
    const pending = await begin(root);
    await expect(pending.adapter.completeUpload({ assetId: pending.metadata.id, now: 1_001 })).rejects.toMatchObject({ code: "asset_not_ready" });
  });

  it("covers quarantine scan outcomes, abort/delete idempotent file cleanup, missing metadata, and corrupt records", async () => {
    const root = await temporaryDirectory();
    const upload = await begin(root, { scan: "required", ownerId: "owner" });
    const quarantined = await upload.adapter.writeProxyUpload!({ token: upload.token, bytes, contentType: "image/png", now: 2_000 });
    expect(quarantined.state).toBe("quarantined");
    const grant = await upload.adapter.createDownloadGrant({ metadata: quarantined, expiresInSeconds: 10, now: 2_000 });
    if (grant.transfer !== "proxy") throw new Error("Expected proxy grant");
    await expect(upload.adapter.readProxyDownload!(grant.token, 2_001)).rejects.toMatchObject({ code: "asset_not_ready" });
    await expect(upload.adapter.recordScan({ assetId: quarantined.id, safe: true, now: 2_001 })).resolves.toMatchObject({ state: "ready" });
    await expect(upload.adapter.recordScan({ assetId: quarantined.id, safe: true, now: 2_002 })).rejects.toMatchObject({ code: "asset_not_ready" });

    const rejected = await begin(root, { scan: "required" });
    await rejected.adapter.writeProxyUpload!({ token: rejected.token, bytes, contentType: "image/png", now: 2_000 });
    await expect(rejected.adapter.recordScan({ assetId: rejected.metadata.id, safe: false, now: 2_001 })).resolves.toMatchObject({ state: "rejected", deletedAt: 2_001 });

    const aborted = await begin(root);
    await aborted.adapter.abortUpload(aborted.metadata.id);
    await expect(aborted.adapter.getMetadata(aborted.metadata.id)).resolves.toMatchObject({ state: "deleted" });
    await expect(aborted.adapter.writeProxyUpload!({ token: aborted.token, bytes, contentType: "image/png", now: 2_000 })).rejects.toMatchObject({ code: "invalid_asset_grant" });
    await upload.adapter.abortUpload("00000000-0000-4000-8000-000000000000");

    const deleted = await begin(root);
    const ready = await deleted.adapter.writeProxyUpload!({ token: deleted.token, bytes, contentType: "image/png", now: 2_000 });
    await expect(deleted.adapter.delete(ready.id, 3_000)).resolves.toMatchObject({ state: "deleted", deletedAt: 3_000 });
    await expect(deleted.adapter.delete(ready.id, 3_001)).resolves.toMatchObject({ state: "deleted", deletedAt: 3_001 });
    await expect(deleted.adapter.getMetadata("00000000-0000-4000-8000-000000000000")).resolves.toBeUndefined();
    await writeFile(join(root, "metadata", `${ready.id}.json`), "{");
    await expect(deleted.adapter.getMetadata(ready.id)).rejects.toBeInstanceOf(SyntaxError);
  });

  it("rejects path-traversal asset ids without reading or deleting outside the adapter root", async () => {
    const root = await temporaryDirectory();
    const victim = join(root, "..", `slopmissle-blob-victim-${Date.now()}.json`);
    await writeFile(victim, JSON.stringify({ secret: true }));
    try {
      await expect((await createLocalBlobAdapter({ rootDirectory: root })).getMetadata(`../../${victim.split("/").at(-1)!.replace(/\.json$/, "")}`))
        .rejects.toMatchObject({ code: "asset_not_found", status: 404 });
      expect(await readFile(victim, "utf8")).toContain("secret");
    } finally {
      await rm(victim, { force: true });
    }
  });
});
