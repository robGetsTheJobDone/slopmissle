import type { GrammarEdge, GrammarGraph, GrammarNode, GraphCategory } from "./grammar-parser.js";

const declarations = [
  "app", "configuration", "featureFlag", "type", "entity", "relation", "invariant", "query",
  "queryCache", "mutation", "action", "subscription", "transaction", "event", "effect", "workflow", "schedule", "job",
  "function", "integration", "webhook", "audit", "searchIndex", "searchAdapter", "vectorIndex",
  "embeddingProvider", "vectorAdapter", "asset", "blobStore", "blobAdapter", "cacheAdapter",
  "keyValueStore", "keyValueAdapter", "schedulerAdapter", "rateLimit", "idempotencyPolicy",
  "component", "view", "shellLayout", "navigation", "designToken", "designAsset", "designSystem", "localState", "derivedState",
  "sessionState", "serverState", "identity", "role", "capability", "policy", "authentication",
  "relationship", "permission", "operation", "persistence", "deployment", "target", "agent",
  "handoff", "process", "consistency", "saga", "migration", "deprecation", "sync",
  "collaboration", "spec", "test", "property", "observe", "budget", "classification", "consent",
] as const;

const declarationPattern = new RegExp(`^(?:(extern)\\s+)?(${declarations.join("|")})\\s+([A-Za-z_$][\\w$]*)`);
const identifier = /[A-Za-z_$][\w$]*/g;
const blockKinds: ReadonlySet<string> = new Set(declarations.filter((kind) => ![
  "app", "configuration", "type", "capability",
].includes(kind)));

const categoryFor = (kind: string): GraphCategory => {
  if (kind === "app") return "application";
  if (["type", "entity", "relation", "persistence", "searchIndex", "vectorIndex", "asset", "blobStore", "keyValueStore"].includes(kind)) return "data";
  if (["query", "mutation", "action", "subscription", "transaction", "event", "effect", "workflow", "schedule", "job", "function", "invariant", "process", "saga"].includes(kind)) return "behavior";
  if (["component", "view", "shellLayout", "navigation", "designToken", "designAsset", "designSystem", "localState", "derivedState", "sessionState", "serverState"].includes(kind)) return "interface";
  if (["identity", "role", "capability", "policy", "authentication", "relationship", "permission", "operation", "audit", "classification", "consent"].includes(kind)) return "security";
  return "runtime";
};

function mask(source: string): string {
  let output = "";
  let index = 0;
  let state: "code" | "line" | "block" | "string" = "code";
  while (index < source.length) {
    const char = source[index]!;
    const next = source[index + 1];
    if (state === "code" && char === "/" && next === "/") { state = "line"; output += "  "; index += 2; continue; }
    if (state === "code" && char === "/" && next === "*") { state = "block"; output += "  "; index += 2; continue; }
    if (state === "code" && char === '"') { state = "string"; output += " "; index += 1; continue; }
    if (state === "line") { output += char === "\n" ? "\n" : " "; if (char === "\n") state = "code"; index += 1; continue; }
    if (state === "block") {
      if (char === "*" && next === "/") { state = "code"; output += "  "; index += 2; }
      else { output += char === "\n" ? "\n" : " "; index += 1; }
      continue;
    }
    if (state === "string") {
      if (char === "\\") { output += "  "; index += 2; continue; }
      if (char === '"') state = "code";
      output += char === "\n" ? "\n" : " "; index += 1; continue;
    }
    output += char;
    index += 1;
  }
  return output;
}

function closingBrace(source: string, opening: number): number {
  let depth = 0;
  for (let index = opening; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    else if (source[index] === "}" && --depth === 0) return index + 1;
  }
  return source.length;
}

function authoredIdentity(source: string): string | undefined {
  return source.match(/\bidentity\s+"([^"]+)"/)?.[1];
}

function editableProperties(source: string, absoluteStart: number): GrammarNode["propertyPaths"] {
  const properties: GrammarNode["propertyPaths"] = [];
  const pattern = /^(\s*)([A-Za-z][\w-]*)(?:\s+)([^\n{}]+)/gm;
  for (const match of source.matchAll(pattern)) {
    const key = match[2]!;
    if (["app", "extern", ...declarations].includes(key as typeof declarations[number])) continue;
    const localStart = (match.index ?? 0) + match[1]!.length;
    properties.push({
      path: key,
      start: absoluteStart + localStart,
      end: absoluteStart + localStart + match[0].trimEnd().length,
    });
  }
  return properties;
}

function connectionKind(context: string): string {
  const match = context.match(/\b(bindEmbedding|bindVector|bindSearch|bindBlob|bindCache|bindKeyValue|bindScheduler|bind|refreshOn|authorizes|requires|invokes|invoke|emits|emit|update|create|delete|stores|source|from|to|for|on|query|layout|place|renders|grants|reads|tools|uses)\b[^{}\n]*$/);
  const keyword = match?.[1];
  if (!keyword) return "uses";
  if (keyword.startsWith("bind")) return "binds";
  if (keyword === "refreshOn" || keyword === "on") return "reacts-to";
  if (keyword === "emit" || keyword === "emits") return "emits";
  if (keyword === "invoke" || keyword === "invokes") return "invokes";
  if (keyword === "update" || keyword === "create" || keyword === "delete") return "writes";
  if (keyword === "authorizes" || keyword === "requires" || keyword === "grants") return keyword;
  if (keyword === "from" || keyword === "to") return "relates";
  if (keyword === "for") return "adapts";
  if (keyword === "source") return "projects";
  if (keyword === "query") return "queries";
  return keyword;
}

export function parseSlopmissleApplication(source: string, fallbackName = "Slopmissle"): GrammarGraph {
  const masked = mask(source);
  const lines = masked.split("\n");
  const nodes: GrammarNode[] = [];
  let offset = 0;
  let coveredUntil = -1;
  let appName = fallbackName;

  for (const line of lines) {
    const leading = line.match(/^\s*/)?.[0].length ?? 0;
    const start = offset + leading;
    if (start < coveredUntil) { offset += line.length + 1; continue; }
    const match = line.slice(leading).match(declarationPattern);
    if (match) {
      const external = Boolean(match[1]);
      const baseKind = match[2]!;
      const kind = external ? `extern ${baseKind}` : baseKind;
      const name = match[3]!;
      if (baseKind === "app") appName = name;
      const lineEnd = offset + line.length;
      const typeHasBody = baseKind === "type" && /\bobject\b/.test(line);
      const expectsBlock = !external && (blockKinds.has(baseKind) || typeHasBody);
      const opening = expectsBlock ? masked.indexOf("{", start + match[0].length) : -1;
      const end = opening >= start ? closingBrace(masked, opening) : lineEnd;
      const declarationSource = source.slice(start, end).trim();
      nodes.push({
        id: `${kind}:${name}`,
        stableId: authoredIdentity(declarationSource) ?? `${kind}:${name}`,
        name,
        kind: kind as GrammarNode["kind"],
        category: categoryFor(baseKind),
        line: source.slice(0, start).split("\n").length,
        source: declarationSource,
        body: masked.slice(start + match[0].length, end),
        sourceSpan: {
          start,
          end,
          line: source.slice(0, start).split("\n").length,
          column: leading + 1,
        },
        propertyPaths: editableProperties(source.slice(start, end), start),
      });
      coveredUntil = end;
    }
    offset += line.length + 1;
  }

  const byName = new Map<string, GrammarNode[]>();
  for (const node of nodes) byName.set(node.name, [...(byName.get(node.name) ?? []), node]);
  const edges = new Map<string, GrammarEdge>();
  const app = nodes.find((node) => node.kind === "app");
  const connect = (from: GrammarNode, to: GrammarNode, kind: string) => {
    if (from.id === to.id) return;
    const key = `${from.id}|${to.id}|${kind}`;
    const current = edges.get(key);
    if (current) current.count += 1;
    else edges.set(key, { id: key, source: from.id, target: to.id, kind, count: 1 });
  };
  if (app) for (const node of nodes) if (node !== app) connect(app, node, "contains");

  for (const node of nodes) {
    for (const match of node.body.matchAll(identifier)) {
      for (const target of byName.get(match[0]) ?? []) {
        const context = node.body.slice(Math.max(0, match.index! - 240), match.index!);
        connect(node, target, connectionKind(context));
      }
    }
  }
  return { name: appName, nodes, edges: [...edges.values()] };
}
