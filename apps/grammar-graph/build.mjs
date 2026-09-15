import { build, context, transform } from "esbuild";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { cp, mkdir, readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, resolve } from "node:path";

const root = new URL(".", import.meta.url).pathname;
const dist = join(root, "dist");
const workspaceRoot = resolve(root, "../..");
const aiLanguageGuide = await readFile(join(root, "ai-language-guide.generated.md"), "utf8");
const aiLanguageArchitecture = await readFile(join(root, "ai-language-architecture.md"), "utf8");
const canonicalSlopmissleGrammar = await readFile(join(workspaceRoot, "packages/dsl/src/slopmissle.langium"), "utf8");

async function localEnvironment() {
  let source = "";
  try { source = await readFile(join(workspaceRoot, ".env"), "utf8"); } catch { /* Optional local configuration. */ }
  const values = {};
  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const separator = line.indexOf("=");
    if (separator < 1) continue;
    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    values[key] = value;
  }
  return { ...values, ...process.env };
}

function json(response, status, value) {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  response.end(JSON.stringify(value));
}

async function readJsonBody(request, maximumBytes = 1_500_000) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maximumBytes) throw new Error("AI request is too large.");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}

function outputText(result) {
  if (typeof result.output_text === "string") return result.output_text;
  for (const item of result.output ?? []) {
    for (const content of item.content ?? []) if (content.type === "output_text" && typeof content.text === "string") return content.text;
  }
  throw new Error("The model returned no plan.");
}

/**
 * The 22 semantic edit kinds and their payload requirements come from the same
 * `semantic-edit-schema.ts` the studio uses, so the OpenAI plan schema can never
 * drift from the compiler contract. It carries only a type-only dependency on
 * @slopmissle/dsl, so transpiling it here keeps Langium out of the build.
 */
const { code: semanticEditSchemaCode } = await transform(await readFile(join(root, "src/semantic-edit-schema.ts"), "utf8"), { loader: "ts", format: "esm" });
const { semanticEditKinds, semanticEditPayloadSchema, semanticPayloadFields, missingPayloadFields } =
  await import(`data:text/javascript;base64,${Buffer.from(semanticEditSchemaCode).toString("base64")}`);

const semanticPayloadProperties = Object.fromEntries(semanticPayloadFields.map((field) => [field, { type: ["string", "null"] }]));

function semanticPayload(kind, envelope) {
  if (!Object.hasOwn(semanticEditPayloadSchema, kind)) throw new Error(`Unsupported semantic edit kind: ${kind}.`);
  const payload = Object.fromEntries(Object.entries(envelope).filter(([, value]) => typeof value === "string" && value.length > 0));
  const missing = missingPayloadFields(kind, payload);
  if (missing.length) throw new Error(`${kind} requires payload.${missing.join(", payload.")}.`);
  return payload;
}

async function planWithOpenAI(input, environment) {
  const apiKey = environment.OPENAI_API_KEY?.trim();
  if (!apiKey) throw new Error("OPENAI_API_KEY is not configured in the workspace .env file.");
  const model = environment.OPENAI_MODEL?.trim() || "gpt-5.6-sol";
  const sourceVersion = Number.isInteger(input.sourceVersion) ? input.sourceVersion : 0;
  const selectedStableId = typeof input.selectedStableId === "string" ? input.selectedStableId : null;
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({
      model,
      store: false,
      reasoning: { effort: environment.OPENAI_REASONING_EFFORT?.trim() || "low" },
      max_output_tokens: 5000,
      instructions: [
        "You are the semantic edit planner for the Slopmissle application language visual editor.",
        "Plan against the supplied Slopmissle language guide. It is authoritative together with compiler feedback and the current source.",
        "First reason about the complete user intent: data model, persistence, authorization, behavior, UI visibility, navigation, and deployment bindings. Return only the layers actually requested, but do not omit a layer explicitly requested by the user.",
        "Return only supported semantic operations; never return a raw source patch outside createDeclaration.payload.source or replaceDeclaration.payload.source.",
        "Prefer the selected stable ID as the target. For createDeclaration, target the app stable ID from context.",
        "Use only stable IDs and declarations present in context, except identities introduced inside a new declaration.",
        "Fill the typed payload envelope for every operation. Use strings for fields required by that operation and null for every unused field. Do not include operationId or expectedSourceVersion.",
        "Payload values are logical values: do not add Slopmissle source quotes around updateProperty values; the semantic operation layer preserves the target property's literal type.",
        "The supported operation kinds and their payloads are listed in the language guide's semantic operation catalog; map the user's wording with its intent table.",
        "Use setRenderProperty to change a scalar property on a render node (emphasis, tone, density, style, gap, direction, text). Use updateProperty only for declaration-level properties.",
        "The grammar orders render-node properties: a node must carry style \"variant\" before emphasis, tone, or density. Emit the style operation first when the node has no style yet.",
        "Design tokens are referenced by their authored name. A proposal is subsequently compiler-validated, so keep it small and precise.",
        "Slopmissle UI syntax is declarative and is not JSX or function-call syntax. Never add render wrappers, parentheses around UI properties, commas, or semicolons.",
        "A valid standalone component looks exactly like: component WelcomeCard identity \"component.welcome-card\" { stack vertical identity \"ui.welcome-card.root\" gap 12 { text \"Welcome\" identity \"ui.welcome-card.title\" style \"title\" emphasis high } }.",
        "Copy syntax patterns from editorContext.source whenever creating a declaration; every authored UI node should have a unique quoted identity.",
        "When compilerFeedback is present, the previous candidate was rejected. Repair the listed diagnostics rather than repeating the same plan. Treat compiler diagnostics as authoritative.",
        "--- BEGIN SLOPMISSLE LANGUAGE GUIDE ---",
        aiLanguageGuide,
        "--- END SLOPMISSLE LANGUAGE GUIDE ---",
        "--- BEGIN SLOPMISSLE LANGUAGE ARCHITECTURE ---",
        aiLanguageArchitecture,
        "--- END SLOPMISSLE LANGUAGE ARCHITECTURE ---",
        "--- BEGIN CANONICAL SLOPMISSLE LANGIUM GRAMMAR ---",
        canonicalSlopmissleGrammar,
        "--- END CANONICAL SLOPMISSLE LANGIUM GRAMMAR ---",
      ].join("\n"),
      input: JSON.stringify({
        request: input.prompt,
        selectedStableId,
        sourceVersion,
        editorContext: input.context ?? {},
        compilerFeedback: input.feedback ?? null,
      }),
      text: {
        format: {
          type: "json_schema",
          name: "slopmissle_semantic_plan",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            required: ["summary", "assumptions", "operations"],
            properties: {
              summary: { type: "string" },
              assumptions: { type: "array", items: { type: "string" } },
              operations: {
                type: "array",
                minItems: 1,
                maxItems: 12,
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["kind", "targetStableId", "payload"],
                  properties: {
                    kind: { type: "string", enum: semanticEditKinds },
                    targetStableId: { type: "string", minLength: 1 },
                    payload: {
                      type: "object",
                      additionalProperties: false,
                      required: Object.keys(semanticPayloadProperties),
                      properties: semanticPayloadProperties,
                    },
                  },
                },
              },
            },
          },
        },
      },
    }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error?.message || `OpenAI request failed (${response.status}).`);
  const plan = JSON.parse(outputText(result));
  const operations = plan.operations.map((item) => {
    const payload = semanticPayload(item.kind, item.payload);
    return { operationId: randomUUID(), kind: item.kind, targetStableId: item.targetStableId, expectedSourceVersion: sourceVersion, payload };
  });
  return { model, summary: plan.summary, assumptions: plan.assumptions, operations };
}
/**
 * Tailwind. `src/tailwind.css` is the entry: it imports the Tailwind theme and
 * utilities and maps the studio `--studio-*` tokens into the `@theme` block, so
 * every utility resolves the one palette. The CLI scans `src/**\/*.ts` for the
 * class names the ui-kit emits (they are written as whole literal strings there,
 * never assembled, so the scanner sees all of them).
 *
 * The output lands in dist/ beside the hand-written sheets and is pulled in by
 * `style.css`'s own `@import "./tailwind.css"`, which is why index.html needs no
 * new <link>. `--watch` keeps it rebuilding under `--serve`.
 */
const tailwindBin = join(root, "node_modules/.bin/tailwindcss");
const tailwindInput = join(root, "src/tailwind.css");
const tailwindOutput = join(dist, "tailwind.css");

function compileTailwind({ watch }) {
  return new Promise((fulfil, fail) => {
    const args = ["--input", tailwindInput, "--output", tailwindOutput, ...(watch ? ["--watch"] : ["--minify"])];
    // stdin is a live pipe we never close: the Tailwind watcher shuts itself
    // down when its stdin ends, so `stdio: "ignore"` here stops the rebuild.
    const child = spawn(tailwindBin, args, { stdio: [watch ? "pipe" : "ignore", "inherit", "inherit"] });
    child.on("error", fail);
    if (watch) {
      // The watcher never exits; resolve once the first sheet is on disk.
      child.on("exit", (code) => fail(new Error(`Tailwind watch exited (${code}).`)));
      const poll = setInterval(async () => {
        try {
          if ((await stat(tailwindOutput)).size > 0) { clearInterval(poll); fulfil(child); }
        } catch { /* Not written yet. */ }
      }, 50);
      return;
    }
    child.on("exit", (code) => (code === 0 ? fulfil(child) : fail(new Error(`Tailwind build failed (${code}).`))));
  });
}

await mkdir(dist, { recursive: true });
await Promise.all([
  cp(join(root, "index.html"), join(dist, "index.html")),
  cp(join(root, "preview.html"), join(dist, "preview.html")),
  cp(join(root, "src/style.css"), join(dist, "style.css")),
  cp(join(root, "src/strip.css"), join(dist, "strip.css")),
  cp(join(root, "src/app-tier.css"), join(dist, "app-tier.css")),
  cp(join(root, "src/consequence.css"), join(dist, "consequence.css")),
  cp(join(root, "src/detail-surface.css"), join(dist, "detail-surface.css")),
  cp(join(root, "src/preview.css"), join(dist, "preview.css")),
  cp(resolve(root, "../../examples/restaurant/app.slop"), join(dist, "sample-app.slop")),
]);

const options = {
  entryPoints: {
    app: join(root, "src/main.ts"),
    preview: join(root, "src/preview.ts"),
    "compiler-worker": join(root, "src/compiler-worker-entry.ts"),
    "monaco-worker": join(root, "node_modules/monaco-editor/esm/vs/editor/editor.worker.js"),
  },
  bundle: true,
  sourcemap: true,
  format: "esm",
  target: "es2022",
  outdir: dist,
  entryNames: "[name]",
  loader: { ".ttf": "file" },
  alias: {
    "node:crypto": resolve(root, "../../packages/react-dom/src/node-crypto-browser.ts"),
    // @slopmissle/template-shadcn reads its generator assets with node:fs; the
    // preview only uses its renderer template package, so the stub is inert.
    "node:fs": resolve(root, "src/node-fs-browser.ts"),
  },
};

if (!process.argv.includes("--serve")) {
  await compileTailwind({ watch: false });
  await build(options);
  console.log(`Built grammar graph at ${join(dist, "index.html")}`);
  console.log(`Built Tailwind stylesheet at ${tailwindOutput}`);
} else {
  await compileTailwind({ watch: true });
  const buildContext = await context(options);
  await buildContext.watch();
  /**
   * Studio telemetry is a dev-server-only surface: the module is bundled in
   * memory here, inside the `--serve` branch, so `pnpm grammar-graph:build`
   * never emits a route handler or a ring buffer into dist/.
   */
  const telemetryBundle = await build({
    entryPoints: [resolve(workspaceRoot, "packages/studio-telemetry/src/server.ts")],
    bundle: true, write: false, format: "esm", platform: "node", target: "node20",
  });
  const { createTelemetryServer } = await import(`data:text/javascript;base64,${Buffer.from(telemetryBundle.outputFiles[0].text).toString("base64")}`);
  const telemetry = createTelemetryServer();
  const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".map": "application/json", ".langium": "text/plain" };
  const server = createServer(async (request, response) => {
    const pathname = request.url === "/" ? "/index.html" : (request.url ?? "/index.html").split("?")[0];
    telemetry.instrument(request, response);
    if (await telemetry.handle(request, response)) return;
    if (pathname === "/api/ai/status" && request.method === "GET") {
      const environment = await localEnvironment();
      json(response, 200, { configured: Boolean(environment.OPENAI_API_KEY?.trim()), model: environment.OPENAI_MODEL?.trim() || "gpt-5.6-sol" });
      return;
    }
    if (pathname === "/api/ai/plan" && request.method === "POST") {
      try {
        const input = await readJsonBody(request);
        if (typeof input.prompt !== "string" || !input.prompt.trim()) throw new Error("Describe the change you want first.");
        json(response, 200, await planWithOpenAI(input, await localEnvironment()));
      } catch (error) {
        json(response, 400, { error: error instanceof Error ? error.message : String(error) });
      }
      return;
    }
    const path = join(dist, pathname);
    try {
      const content = await readFile(path);
      response.writeHead(200, { "content-type": mime[extname(path)] ?? "application/octet-stream", "cache-control": "no-store" });
      response.end(content);
    } catch {
      response.writeHead(404);
      response.end("Not found");
    }
  });
  const requestedPort = process.argv.find((argument) => argument.startsWith("--port="));
  const port = Number(requestedPort?.split("=")[1] ?? 4174);
  server.listen(port, "127.0.0.1", () => console.log(`Grammar graph: http://127.0.0.1:${port}`));
}
