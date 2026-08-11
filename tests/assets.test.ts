import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { S3Client } from "@aws-sdk/client-s3";
import { compile, compileProject, CompileError } from "@slopmissle/dsl";
import { createAssetRuntime, AssetRuntimeError, assembleRuntime } from "@slopmissle/runtime";
import { createRuntimeMutableReactiveValue, createRuntimeReactiveViewModel } from "@slopmissle/runtime";
import { lowerToUi } from "@slopmissle/ui";
import { createRendererPlan } from "@slopmissle/renderer";
import { createLocalBlobAdapter } from "@slopmissle/blob-local";
import { createS3BlobAdapter } from "@slopmissle/blob-s3";
import { createHttpJsonApplicationClient, createHttpJsonAssetClient, createHttpJsonTransportAdapter } from "@slopmissle/http-json";
import { emitHttpJsonClient, emitTypeScript } from "@slopmissle/typescript";

const source = `app Media
asset RestaurantImage {
  content image
  types "image/jpeg", "image/png", "image/webp"
  maximumSize 1 mb
  access owner
  ownership uploader
  scan required
  retention permanent
}
blobStore MediaStore {
  stores RestaurantImage
  encryption none
  versioning disabled
  transfer proxy
}`;

const temporaryDirectories: string[] = [];

async function temporaryDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "slopmissle-assets-"));
  temporaryDirectories.push(directory);
  return directory;
}

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) =>
    rm(directory, { recursive: true, force: true })
  ));
});

describe("asset runtime primitive", () => {
  it("lowers dynamic images and policy-backed upload fields through the renderer plan", () => {
    const application = compile(`app MemberMedia
asset ProfilePhoto {
  content image
  types "image/jpeg", "image/png"
  maximumSize 5 mb
  access owner
  ownership uploader
  scan optional
  retention permanent
}
blobStore MemberMediaStore {
  stores ProfilePhoto
  encryption managed
  versioning enabled
  transfer proxy
}
entity Member { photoId: string required }
mutation SaveMemberPhoto(id: string, photoId: string) {
  transaction { update Member by id { photoId: photoId } }
}
action UpdateMemberPhoto { invokes SaveMemberPhoto }
component MemberProfile(id: string, photoId: string) {
  stack vertical {
    image photoId identity "ui.member.photo" alt "Member profile photo" width 160 height 160 aspect 1:1 fit cover style "avatar"
    form MemberPhotoForm dispatch UpdateMemberPhoto {
      field id required label "Member ID"
      field photoId: upload ProfilePhoto required label "Profile photo" placeholder "Choose a photo"
      submit "Save photo"
    }
  }
}`);
    const component = application.nodes.find((node) => node.kind === "component" && node.name === "MemberProfile");
    if (component?.kind !== "component") throw new Error("missing member profile component");
    expect(component.renderTree[0]).toMatchObject({
      kind: "stack",
      children: [
        { kind: "image", width: 160, height: 160, aspectRatio: 1, fit: "cover" },
        { kind: "form", fields: expect.arrayContaining([
          expect.objectContaining({ input: "upload", assetId: "asset.profile-photo" }),
        ]) },
      ],
    });

    const ui = lowerToUi(application);
    expect(ui.capabilities).toEqual(expect.arrayContaining(["images", "asset-upload"]));
    const surface = ui.surfaces.find((candidate) => candidate.name === "MemberProfile");
    if (!surface) throw new Error("missing member profile surface");
    const model = createRuntimeReactiveViewModel(surface.nodes, {
      roots: {
        id: createRuntimeMutableReactiveValue("member-1"),
        photoId: createRuntimeMutableReactiveValue("asset-1"),
      },
    });
    const plan = createRendererPlan(model.snapshot, {
      surfaceId: surface.id,
      surfaceName: surface.name,
      capabilities: ui.capabilities,
    });
    const root = plan.nodes[0];
    if (root?.kind !== "container") throw new Error("missing rendered profile container");
    expect(root.children[0]).toMatchObject({
      kind: "image", source: "asset-1", alt: "Member profile photo", width: 160, fit: "cover",
    });
    const form = root.children[1];
    if (form?.kind !== "form") throw new Error("missing rendered profile form");
    expect(form.fields.find((field) => field.name === "photoId")).toMatchObject({
      input: "upload",
      upload: { asset: "ProfilePhoto", mediaTypes: ["image/jpeg", "image/png"], maximumBytes: 5_242_880 },
    });
  });

  it("lowers asset policy and blob requirements into canonical IR and generated clients", () => {
    const application = compile(source);
    expect(application.nodes).toContainEqual(expect.objectContaining({
      kind: "asset",
      id: "asset.restaurant-image",
      maximumBytes: 1_048_576,
      access: "owner",
      scan: "required",
    }));
    expect(application.nodes).toContainEqual(expect.objectContaining({
      kind: "blobStore",
      id: "blob-store.media-store",
      capabilities: ["checksums"],
    }));
    expect(application.edges).toContainEqual({
      kind: "storesAsset",
      from: "blob-store.media-store",
      to: "asset.restaurant-image",
    });
    expect(emitTypeScript(application)).toContain("export const applicationAssets");
    expect(emitTypeScript(application)).toContain('ApplicationAssetName = "RestaurantImage"');
    expect(emitHttpJsonClient(application)).toContain("createApplicationAssetClient");
  });

  it("rejects owner-only assets without recorded ownership", () => {
    try {
      compile(source.replace("ownership uploader", "ownership none"));
      throw new Error("expected compilation to fail");
    } catch (error) {
      expect(error).toBeInstanceOf(CompileError);
      expect((error as CompileError).diagnostics).toContainEqual(expect.objectContaining({
        code: "OWNER_ACCESS_REQUIRES_OWNERSHIP",
      }));
    }
  });

  it("selects a local S3-compatible adapter without leaking it into asset intent", () => {
    const project = compileProject(`${source.replace("transfer proxy", "transfer direct")}
entity Marker { name: string required }
persistence PrimaryStore { stores Marker consistency transactional }
blobAdapter LocalMedia {
  for MediaStore
  protocol s3
  endpoint "S3_ENDPOINT"
  region "S3_REGION"
  bucket "S3_BUCKET"
  accessKey "S3_ACCESS_KEY_ID"
  secretKey "S3_SECRET_ACCESS_KEY"
  pathStyle enabled
}
deployment LocalRuntime {
  environment local
  bindBlob LocalMedia
}
target Local {
  persistence PrimaryStore
  dialect sqlite
  deployment LocalRuntime
}`);
    const manifest = assembleRuntime(project.application, project.targets[0]!);
    expect(manifest.blobAdapters).toEqual([expect.objectContaining({
      name: "LocalMedia",
      storeId: "blob-store.media-store",
      protocol: "s3",
      endpointConfigurationKey: "S3_ENDPOINT",
      forcePathStyle: true,
    })]);
    expect(manifest.configurationKeys).toEqual([
      "S3_ENDPOINT",
      "S3_REGION",
      "S3_BUCKET",
      "S3_ACCESS_KEY_ID",
      "S3_SECRET_ACCESS_KEY",
    ]);
  });

  it("issues and completes real S3-style presigned direct transfers", async () => {
    const metadata = new Map<string, string>();
    let head: { ContentLength: number; ContentType: string; ChecksumSHA256: string } | undefined;
    const sent: Array<{ name: string; input: Record<string, unknown> }> = [];
    const client = {
      async send(command: { constructor: { name: string }; input: Record<string, unknown> }) {
        const name = command.constructor.name;
        sent.push({ name, input: command.input });
        if (name === "PutObjectCommand" && String(command.input.Key).includes("/metadata/")) {
          metadata.set(String(command.input.Key), String(command.input.Body));
          return {};
        }
        if (name === "GetObjectCommand" && String(command.input.Key).includes("/metadata/")) {
          const value = metadata.get(String(command.input.Key));
          if (!value) throw Object.assign(new Error("missing"), { name: "NoSuchKey" });
          return { Body: { transformToString: async () => value } };
        }
        if (name === "HeadObjectCommand") {
          if (!head) throw new Error("missing object");
          return head;
        }
        return {};
      },
    } as unknown as S3Client;
    const application = compile(source
      .replace("scan required", "scan disabled")
      .replace("transfer proxy", "transfer direct"));
    const presign = (async (
      _client: S3Client,
      command: { constructor: { name: string }; input: Record<string, unknown> },
    ) => {
      sent.push({ name: command.constructor.name, input: command.input });
      return `https://objects.test/${command.constructor.name}`;
    }) as never;
    const runtime = createAssetRuntime(application, createS3BlobAdapter({
      client,
      bucket: "assets",
      presign,
    }), { now: () => 20_000 });
    const bytes = new TextEncoder().encode("direct image payload");
    const digest = createHash("sha256").update(bytes).digest("hex");
    const owner = { id: "user-1", roles: [] };
    const started = await runtime.beginUpload("RestaurantImage", owner, {
      filename: "restaurant.png",
      contentType: "image/png",
      size: bytes.byteLength,
      checksum: digest,
    });
    expect(started.grant).toMatchObject({
      transfer: "direct",
      method: "PUT",
      url: "https://objects.test/PutObjectCommand",
      headers: { "content-type": "image/png", "if-none-match": "*" },
    });
    expect(sent.find((item) => item.name === "PutObjectCommand" && !String(item.input.Key).includes("/metadata/"))?.input)
      .toMatchObject({ IfNoneMatch: "*" });
    head = {
      ContentLength: bytes.byteLength,
      ContentType: "image/png",
      ChecksumSHA256: Buffer.from(digest, "hex").toString("base64"),
    };
    const completed = await runtime.completeUpload(started.metadata.id, owner);
    expect(completed).toMatchObject({ state: "ready", checksum: `sha256:${digest}` });
    expect(await runtime.beginDownload(completed.id, owner)).toMatchObject({
      transfer: "direct",
      method: "GET",
      url: "https://objects.test/GetObjectCommand",
    });
    expect(sent.some((item) => item.name === "HeadObjectCommand" && item.input.ChecksumMode === "ENABLED")).toBe(true);
  });

  it("enforces upload constraints, quarantine, scanning, owner downloads, and deletion", async () => {
    const application = compile(source);
    const adapter = await createLocalBlobAdapter({ rootDirectory: await temporaryDirectory() });
    const runtime = createAssetRuntime(application, adapter, { now: () => 10_000 });
    const owner = { id: "user-1", roles: [] };
    const bytes = new TextEncoder().encode("fake image bytes");
    const started = await runtime.beginUpload("RestaurantImage", owner, {
      filename: "../restaurant.png",
      contentType: "image/png",
      size: bytes.byteLength,
    });
    expect(started.metadata.filename).toBe("restaurant.png");
    expect(started.grant.transfer).toBe("proxy");
    const token = started.grant.transfer === "proxy" ? started.grant.token : "";
    const uploaded = await runtime.writeProxyUpload(token, bytes, { contentType: "image/png" });
    expect(uploaded).toMatchObject({
      state: "quarantined",
      integrity: "verified",
      observedSize: bytes.byteLength,
    });
    await expect(runtime.beginDownload(uploaded.id, owner)).rejects.toMatchObject({
      code: "asset_not_ready",
    });
    await expect(runtime.recordScan(uploaded.id, true, owner)).rejects.toMatchObject({
      code: "asset_access_denied",
    });
    await runtime.recordScan(uploaded.id, true, { id: "scanner", roles: ["system"] });
    await expect(runtime.beginDownload(uploaded.id, { id: "user-2", roles: [] })).rejects.toMatchObject({
      code: "asset_access_denied",
    });
    const download = await runtime.beginDownload(uploaded.id, owner);
    const downloadToken = download.transfer === "proxy" ? download.token : "";
    const result = await runtime.readProxyDownload(downloadToken);
    expect(result.bytes).toEqual(bytes);
    await runtime.delete(uploaded.id, owner);
    await expect(runtime.metadata(uploaded.id, owner)).rejects.toBeInstanceOf(AssetRuntimeError);
  });

  it("runs the owner-authorized upload and download flow through HTTP and the client", async () => {
    const application = compile(source.replace("scan required", "scan disabled"));
    const storage = await createLocalBlobAdapter({ rootDirectory: await temporaryDirectory() });
    const runtime = createAssetRuntime(application, storage);
    const transport = createHttpJsonTransportAdapter<never>({
      assets: { runtime, maximumProxyBytes: 1_048_576 },
      authenticate: (request) => {
        const id = request.headers.get("x-user-id");
        return id ? { id, roles: [] } : undefined;
      },
    });
    const binding = transport.bind({
      manifest: { schemaVersion: 1, entrypoints: [], definitions: {} } as never,
      dispatcher: { dispatch: async () => undefined },
    });
    const fetchRequest = (request: Request) => {
      const headers = new Headers(request.headers);
      headers.set("x-user-id", "user-1");
      return binding.handle(new Request(request, { headers }));
    };
    const client = createHttpJsonAssetClient({
      baseUrl: "https://app.test",
      fetch: fetchRequest,
    });
    const bytes = new TextEncoder().encode("image payload");
    const started = await client.beginUpload("RestaurantImage", {
      filename: "restaurant.png",
      contentType: "image/png",
      size: bytes.byteLength,
    });
    expect(started.grant.url).toMatch(/^\/assets\/uploads\//);
    const uploaded = await client.upload(started.grant, bytes);
    expect(uploaded).toBeDefined();
    if (!uploaded) throw new Error("Proxy upload did not return metadata");
    expect(uploaded.state).toBe("ready");
    const grant = await client.beginDownload(uploaded.id);
    const response = await client.download(grant);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
    await client.delete(uploaded.id);
  });

  it("composes asset transfer into the transport-neutral generated application client", async () => {
    const application = compile(source
      .replace("access owner", "access public")
      .replace("ownership uploader", "ownership none")
      .replace("scan required", "scan disabled"));
    const storage = await createLocalBlobAdapter({ rootDirectory: await temporaryDirectory() });
    const runtime = createAssetRuntime(application, storage);
    const binding = createHttpJsonTransportAdapter<never>({ assets: { runtime } }).bind({
      manifest: { schemaVersion: 1, entrypoints: [], definitions: {} } as never,
      dispatcher: { dispatch: async () => undefined },
    });
    let downloadGrantRequests = 0;
    const client = createHttpJsonApplicationClient({
      baseUrl: "https://app.test",
      fetch: (request) => {
        if (new URL(request.url).pathname.endsWith("/download")) downloadGrantRequests += 1;
        return binding.handle(request);
      },
    });
    const bytes = new TextEncoder().encode("application image upload");
    const uploaded = await client.uploadAsset("RestaurantImage", {
      filename: "restaurant.png",
      contentType: "image/png",
      size: bytes.byteLength,
      bytes,
    });
    expect(uploaded).toMatchObject({ state: "ready", filename: "restaurant.png" });
    const first = await client.resolveAssetSource(uploaded.id);
    const second = await client.resolveAssetSource(uploaded.id);
    expect(first).toEqual(second);
    expect(first.uri).toMatch(/^https:\/\/app\.test\/assets\/downloads\//);
    expect(first.expiresAt).toBeGreaterThan(Date.now());
    expect(downloadGrantRequests).toBe(1);
    expect(await client.resolveAssetSource("/assets/brand.svg")).toEqual({
      uri: "https://app.test/assets/brand.svg",
    });
  });
});
