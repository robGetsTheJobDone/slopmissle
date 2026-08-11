import { build } from "esbuild";
import { rm } from "node:fs/promises";
import "./generate-syntax.mjs";

await rm("dist", { recursive: true, force: true });

await Promise.all([
  build({
    entryPoints: ["src/extension.ts"],
    outfile: "dist/extension.cjs",
    bundle: true,
    format: "cjs",
    platform: "node",
    target: "node20",
    external: ["vscode"],
    sourcemap: true,
  }),
  build({
    entryPoints: ["src/server.ts"],
    outfile: "dist/server.cjs",
    bundle: true,
    format: "cjs",
    platform: "node",
    target: "node20",
    sourcemap: true,
  }),
]);
