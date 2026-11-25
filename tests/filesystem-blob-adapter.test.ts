import { describe, expect, it } from "vitest";
import { compile, CompileError } from "@slopmissle/dsl";
import { localBlobApplicationTarget } from "@slopmissle/blob-local";

const app = (adapter: string) => `app Files
asset Photo {
  content image
  types "image/png"
  maximumSize 2 mb
  access owner
  ownership uploader
  scan required
  retention permanent
}
blobStore Photos {
  stores Photo
  encryption none
  versioning disabled
  transfer proxy
}
${adapter}
deployment Dev { environment local  bindBlob ${/blobAdapter (\w+)/.exec(adapter)![1]} }
`;

const codes = (source: string): string[] => {
  try { compile(source); } catch (error) {
    if (error instanceof CompileError) return error.diagnostics.map((diagnostic) => diagnostic.code);
    throw error;
  }
  return [];
};

describe("filesystem blob adapters", () => {
  it("keeps uploads in a directory named by configuration", () => {
    const source = app(`blobAdapter Disk { for Photos  protocol filesystem  directory "PHOTO_DIR" }`);
    expect(codes(source)).toEqual([]);
    const ir = compile(source);
    expect(ir.nodes.find((node) => node.kind === "blobAdapter")).toMatchObject({ protocol: "filesystem", directoryConfigurationKey: "PHOTO_DIR" });
    const emitted = localBlobApplicationTarget({ adapterId: "blob-adapter.disk" }).emit({ application: ir } as never) as { files: Array<{ path: string; contents: string }>; dependencies: Record<string, string> };
    expect(emitted.dependencies).toHaveProperty("@slopmissle/blob-local");
    const runtime = emitted.files.find((file) => file.path === "src/assets.generated.ts")!.contents;
    expect(runtime).toContain("createLocalBlobAdapter");
    expect(runtime).toContain('process.env["PHOTO_DIR"] || join(directory, ".assets")');
  });

  it("still requires every S3 setting for an S3 adapter", () => {
    expect(codes(app(`blobAdapter Cloud { for Photos  protocol s3  region "R"  bucket "B"  accessKey "A"  secretKey "S"  pathStyle enabled }`))).toEqual([]);
  });

  it("refuses to generate a filesystem runtime for an S3 adapter", () => {
    const ir = compile(app(`blobAdapter Cloud { for Photos  protocol s3  region "R"  bucket "B"  accessKey "A"  secretKey "S"  pathStyle enabled }`));
    expect(() => localBlobApplicationTarget({ adapterId: "blob-adapter.cloud" }).emit({ application: ir } as never)).toThrow(/not a filesystem adapter/);
  });
});
