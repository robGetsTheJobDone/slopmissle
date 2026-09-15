/**
 * Emit Explain IR as JSON for the studio to render.
 *
 * The studio consumes data, never the compiler: that keeps the Explain IR an
 * actual boundary rather than an internal detail, and keeps Langium out of a
 * browser bundle. Re-run whenever an example changes.
 *
 *   pnpm explain:generate
 */
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildWorkspaceModel } from "@slopmissle/dsl";
import { decompose, explainContext, explainFlow, flowIr, studioAppModel } from "@slopmissle/explain";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const examples = join(root, "examples");
const out = join(root, "apps", "studio", "data");

async function main(): Promise<void> {
  await mkdir(out, { recursive: true });
  const entries = await readdir(examples, { withFileTypes: true });
  const index: Array<{
    slug: string; name: string; flows: number; errors: number;
    counts: { surfaces: number; behaviors: number; resources: number; automations: number; issues: number };
  }> = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    let source: string;
    try {
      source = await readFile(join(examples, entry.name, "app.slop"), "utf8");
    } catch {
      continue;
    }

    const model = buildWorkspaceModel(source);
    const decomposition = decompose(model);
    const context = explainContext(model, decomposition);
    const flows = decomposition.flows.map((flow) =>
      explainFlow(flow, flowIr(flow, decomposition, model), decomposition, model, context),
    );

    // Stable ids are what the IR refers to; a renderer needs the authored name.
    const names: Record<string, string> = {};
    for (const declaration of model.declarations) names[declaration.stableId] = declaration.name;

    const name = model.app?.name ?? entry.name;
    // Explain IR is the truth; the studio model is a derived index over it.
    const app = { slug: entry.name, name, flows, names, studio: studioAppModel(entry.name, name, flows) };
    await writeFile(join(out, `${entry.name}.json`), `${JSON.stringify(app, null, 2)}\n`);
    index.push({
      slug: entry.name,
      name,
      flows: flows.length,
      errors: flows.reduce((total, flow) => total + flow.summary.findings.errors, 0),
      counts: app.studio.counts,
    });
  }

  await writeFile(join(out, "index.json"), `${JSON.stringify(index, null, 2)}\n`);
  console.log(`explain: wrote ${index.length} applications to apps/studio/data`);
  for (const app of index) {
    const c = app.counts;
    console.log(`  ${app.slug.padEnd(20)} ${c.surfaces} screens · ${c.behaviors} actions · ${c.resources} data · ${c.automations} auto · ${c.issues} issues`);
  }
}

await main();
