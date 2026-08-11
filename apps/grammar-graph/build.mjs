import { build, context } from "esbuild";
import { randomUUID } from "node:crypto";
import { cp, mkdir, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, resolve } from "node:path";

const root = new URL(".", import.meta.url).pathname;
const dist = join(root, "dist");
const workspaceRoot = resolve(root, "../..");
const aiLanguageGuide = await readFile(join(root, "ai-language-guide.md"), "utf8");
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

const semanticOperationKinds = [
  "createDeclaration", "replaceDeclaration", "deleteDeclaration", "renameDeclaration", "updateProperty",
  "connectDeclarations", "disconnectDeclarations", "addField", "bindQuery", "bindAction",
  "moveToSlot", "wrapLayout", "changeVariant", "applyDesignToken",
  "setVisibilityPermission", "addStateBoundary", "extractComponent", "createDeploymentBinding",
];

const requiredPayloadFields = {
  createDeclaration: ["source"],
  replaceDeclaration: ["source"],
  deleteDeclaration: [],
  renameDeclaration: ["name"],
  updateProperty: ["path", "value"],
  connectDeclarations: ["property", "value"],
  disconnectDeclarations: ["property", "value"],
  addField: ["name", "type"],
  bindQuery: ["property", "value"],
  bindAction: ["value"],
  moveToSlot: [],
  wrapLayout: ["layout"],
  changeVariant: ["value"],
  applyDesignToken: ["token"],
  setVisibilityPermission: ["value"],
  addStateBoundary: ["state"],
  extractComponent: ["name"],
  createDeploymentBinding: ["property", "value"],
};

const semanticPayloadProperties = Object.fromEntries([
  "source", "name", "type", "path", "value", "property", "token", "slot",
  "beforeStableId", "layout", "state", "label", "identity",
].map((field) => [field, { type: ["string", "null"] }]));

function semanticPayload(kind, envelope) {
  const payload = Object.fromEntries(Object.entries(envelope).filter(([, value]) => typeof value === "string"));
  const missing = (requiredPayloadFields[kind] ?? []).filter((field) => typeof payload[field] !== "string" || payload[field].length === 0);
  if (kind === "moveToSlot" && !payload.slot && !payload.beforeStableId) missing.push("slot or beforeStableId");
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
        "Supported payloads: createDeclaration/replaceDeclaration {source}; deleteDeclaration {}; renameDeclaration {name}; updateProperty {path,value}; connectDeclarations/bindQuery/createDeploymentBinding {property,value}; disconnectDeclarations {property,value}; addField {name,type}; bindAction {value,label?}; moveToSlot {slot,beforeStableId?}; wrapLayout {layout}; changeVariant {value}; applyDesignToken {token}; setVisibilityPermission {value}; addStateBoundary {state,label?}; extractComponent {name,identity?}.",
        "Only use updateProperty paths supported by the editor, especially renderTree.0.direction and renderTree.0.gap.",
        "Design tokens are referenced by their authored name. A proposal is subsequently compiler-validated, so keep it small and precise.",
        "Slopmissle UI syntax is declarative and is not JSX or function-call syntax. Never add render wrappers, parentheses around UI properties, commas, or semicolons.",
        "A valid standalone component looks exactly like: component WelcomeCard identity \"component.welcome-card\" { stack vertical identity \"ui.welcome-card.root\" gap 12 { text \"Welcome\" identity \"ui.welcome-card.title\" emphasis high } }.",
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
                    kind: { type: "string", enum: semanticOperationKinds },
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
await mkdir(dist, { recursive: true });
await Promise.all([
  cp(join(root, "index.html"), join(dist, "index.html")),
  cp(join(root, "preview.html"), join(dist, "preview.html")),
  cp(join(root, "src/style.css"), join(dist, "style.css")),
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
  alias: { "node:crypto": resolve(root, "../../packages/react-dom/src/node-crypto-browser.ts") },
};

if (!process.argv.includes("--serve")) {
  await build(options);
  console.log(`Built grammar graph at ${join(dist, "index.html")}`);
} else {
  const buildContext = await context(options);
  await buildContext.watch();
  const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".map": "application/json", ".langium": "text/plain" };
  const server = createServer(async (request, response) => {
    const pathname = request.url === "/" ? "/index.html" : (request.url ?? "/index.html").split("?")[0];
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
