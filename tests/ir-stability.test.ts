import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { compile } from "@slopmissle/dsl";
import { serializeIr, type ApplicationIr } from "@slopmissle/ir";
import { describe, expect, it } from "vitest";

const restaurantSource = readFileSync(
  resolve("examples/restaurant/app.slop"),
  "utf8",
);

function digest(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

describe("canonical application IR stability", () => {
  it("keeps the representative restaurant compilation stable", () => {
    const serialized = serializeIr(compile(restaurantSource));

    // Deliberately covers the complete canonical document, including manifests and
    // nested expression/render trees, without duplicating a large generated file.
    expect(digest(serialized)).toBe(
      "8c79419b6bd45f86c4c4b5f784f7d34ec5e6d5af58990d63db2854fc8c05134c",
    );
  });

  it("preserves representative runtime-intent and deployment semantics", () => {
    const application = compile(restaurantSource);
    const representativeIds = new Set([
      "persistence.primary",
      "blob-store.media-store",
      "blob-adapter.local-media",
      "deployment.local-runtime",
    ]);
    const projection = {
      nodes: application.nodes.filter((node) => representativeIds.has(node.id)),
      edges: application.edges.filter(
        (edge) => representativeIds.has(edge.from) && representativeIds.has(edge.to),
      ),
    };

    expect(projection).toMatchInlineSnapshot(`
      {
        "edges": [
          {
            "from": "blob-adapter.local-media",
            "kind": "adaptsBlobStore",
            "to": "blob-store.media-store",
          },
          {
            "from": "deployment.local-runtime",
            "kind": "bindsBlobAdapter",
            "to": "blob-adapter.local-media",
          },
        ],
        "nodes": [
          {
            "capabilities": [
              "checksums",
              "versioning",
              "directUpload",
              "directDownload",
            ],
            "encryption": "none",
            "id": "blob-store.media-store",
            "kind": "blobStore",
            "name": "MediaStore",
            "transfer": "direct",
            "versioning": "enabled",
          },
          {
            "accessKeyConfigurationKey": "S3_ACCESS_KEY_ID",
            "bucketConfigurationKey": "S3_BUCKET",
            "endpointConfigurationKey": "S3_ENDPOINT",
            "forcePathStyle": true,
            "id": "blob-adapter.local-media",
            "kind": "blobAdapter",
            "name": "LocalMedia",
            "protocol": "s3",
            "regionConfigurationKey": "S3_REGION",
            "secretKeyConfigurationKey": "S3_SECRET_ACCESS_KEY",
          },
          {
            "consistency": "transactional",
            "id": "persistence.primary",
            "kind": "persistence",
            "name": "PrimaryStore",
          },
          {
            "environment": "local",
            "id": "deployment.local-runtime",
            "kind": "deployment",
            "name": "LocalRuntime",
          },
        ],
      }
    `);
  });

  it("serializes the same canonical document regardless of graph insertion order", () => {
    const application = compile(restaurantSource);
    const reordered: ApplicationIr = {
      ...application,
      nodes: [...application.nodes].reverse(),
      edges: [...application.edges].reverse(),
    };

    expect(serializeIr(reordered)).toBe(serializeIr(application));
  });
});
