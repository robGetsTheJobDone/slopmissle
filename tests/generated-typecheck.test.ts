import { execFile } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

const run = promisify(execFile);
const root = join(import.meta.dirname, "..");
const tsc = join(root, "node_modules", ".bin", "tsc");

// Every checked-in generated application, each with its own tsconfig.
const projects = readdirSync(join(root, "examples"), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .flatMap((example) => readdirSync(join(root, "examples", example.name), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name.startsWith("generated"))
    .map((entry) => join("examples", example.name, entry.name)))
  .filter((project) => existsSync(join(root, project, "tsconfig.json")))
  .sort();

describe("generated applications type-check", () => {
  it("compiles every generated example without TypeScript errors", async () => {
    expect(projects.length).toBeGreaterThan(0);
    const results = await Promise.all(projects.map(async (project) => {
      try {
        await run(tsc, ["--noEmit", "-p", join(root, project)], { cwd: root, maxBuffer: 16 * 1024 * 1024 });
        return { project, errors: [] as string[] };
      } catch (error) {
        const output = String((error as { stdout?: string }).stdout ?? error);
        return { project, errors: output.split("\n").filter((line) => line.includes("error TS")) };
      }
    }));
    expect(results.filter((result) => result.errors.length > 0)).toEqual([]);
  }, 300_000);
});
