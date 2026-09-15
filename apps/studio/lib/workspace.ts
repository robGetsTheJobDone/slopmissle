/**
 * Projects on disk. Real files, real git, no database to invent.
 *
 *   workspace/<slug>/app.slop   editable
 *   examples/<slug>/app.slop    read-only, forkable
 *
 * Server only. Every path is resolved and checked to stay inside its root, so a
 * crafted slug cannot escape the workspace.
 */
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { starterSource } from "./starter";

const repoRoot = resolve(process.cwd(), "..", "..");
const workspaceRoot = join(repoRoot, "workspace");
const examplesRoot = join(repoRoot, "examples");

export interface Project {
  slug: string;
  /** Editable projects live in the workspace; examples are read-only. */
  origin: "workspace" | "example";
  updatedAt: number;
}

export class ProjectError extends Error {
  constructor(readonly code: "invalid-slug" | "exists" | "missing" | "read-only", message: string) {
    super(message);
    this.name = "ProjectError";
  }
}

const slugPattern = /^[a-z0-9][a-z0-9-]{0,63}$/;

/** A slug names a directory, so it is checked rather than trusted. */
export function assertSlug(slug: string): string {
  if (!slugPattern.test(slug)) {
    throw new ProjectError("invalid-slug", "Use lower-case letters, numbers and dashes.");
  }
  return slug;
}

function pathFor(slug: string, origin: Project["origin"]): string {
  const root = origin === "workspace" ? workspaceRoot : examplesRoot;
  const directory = resolve(root, assertSlug(slug));
  if (!directory.startsWith(root)) throw new ProjectError("invalid-slug", "Path escapes its root.");
  return join(directory, "app.slop");
}

async function listIn(root: string, origin: Project["origin"]): Promise<Project[]> {
  let entries;
  try {
    entries = await readdir(root, { withFileTypes: true });
  } catch {
    return [];
  }
  const found: Project[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !slugPattern.test(entry.name)) continue;
    try {
      const info = await stat(join(root, entry.name, "app.slop"));
      found.push({ slug: entry.name, origin, updatedAt: info.mtimeMs });
    } catch {
      // Not every directory holds an application.
    }
  }
  return found;
}

export async function listProjects(): Promise<{ workspace: Project[]; examples: Project[] }> {
  const [workspace, examples] = await Promise.all([
    listIn(workspaceRoot, "workspace"),
    listIn(examplesRoot, "example"),
  ]);
  const byName = (a: Project, b: Project) => a.slug.localeCompare(b.slug);
  return { workspace: workspace.sort(byName), examples: examples.sort(byName) };
}

export async function readProject(slug: string, origin: Project["origin"] = "workspace"): Promise<string> {
  try {
    return await readFile(pathFor(slug, origin), "utf8");
  } catch {
    throw new ProjectError("missing", `No project named ${slug}.`);
  }
}

export async function writeProject(slug: string, source: string): Promise<void> {
  const file = pathFor(slug, "workspace");
  await mkdir(join(workspaceRoot, assertSlug(slug)), { recursive: true });
  await writeFile(file, source, "utf8");
}

/** Create empty, from the starter, or forked from an example. */
export async function createProject(slug: string, from?: { example: string } | "starter" | "empty"): Promise<Project> {
  assertSlug(slug);
  try {
    await stat(pathFor(slug, "workspace"));
    throw new ProjectError("exists", `A project named ${slug} already exists.`);
  } catch (error) {
    if (error instanceof ProjectError) throw error;
  }
  const source = from === "empty" ? `app ${slug} identity "app.${slug}"\n`
    : from && typeof from === "object" ? await readProject(from.example, "example")
    : starterSource;
  await writeProject(slug, source);
  return { slug, origin: "workspace", updatedAt: Date.now() };
}

export async function renameProject(slug: string, to: string): Promise<Project> {
  assertSlug(slug);
  assertSlug(to);
  const from = resolve(workspaceRoot, slug);
  const target = resolve(workspaceRoot, to);
  if (!from.startsWith(workspaceRoot) || !target.startsWith(workspaceRoot)) {
    throw new ProjectError("invalid-slug", "Path escapes the workspace.");
  }
  try {
    await stat(target);
    throw new ProjectError("exists", `A project named ${to} already exists.`);
  } catch (error) {
    if (error instanceof ProjectError) throw error;
  }
  await rename(from, target);
  return { slug: to, origin: "workspace", updatedAt: Date.now() };
}

export async function deleteProject(slug: string): Promise<void> {
  assertSlug(slug);
  const directory = resolve(workspaceRoot, slug);
  if (!directory.startsWith(workspaceRoot)) throw new ProjectError("invalid-slug", "Path escapes the workspace.");
  await rm(directory, { recursive: true, force: true });
}
