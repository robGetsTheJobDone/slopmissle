export type GrammarNodeKind = "grammar" | "interface" | "type" | "rule" | "terminal";
export type GraphCategory = "application" | "data" | "behavior" | "interface" | "security" | "runtime";

export interface GrammarNode {
  id: string;
  /** Stable authored identity when present, otherwise the declaration identity. */
  stableId: string;
  name: string;
  kind: string;
  category: GraphCategory;
  line: number;
  source: string;
  body: string;
  sourceSpan: { start: number; end: number; line: number; column: number };
  propertyPaths: Array<{ path: string; start: number; end: number }>;
}

export interface GrammarEdge {
  id: string;
  source: string;
  target: string;
  kind: string;
  count: number;
}

export interface GrammarGraph {
  name: string;
  nodes: GrammarNode[];
  edges: GrammarEdge[];
}

const identifier = /[A-Za-z_$][\w$]*/g;

function maskedSource(source: string): string {
  let output = "";
  let index = 0;
  let state: "code" | "line" | "block" | "single" | "double" = "code";
  while (index < source.length) {
    const char = source[index]!;
    const next = source[index + 1];
    if (state === "code" && char === "/" && next === "/") { state = "line"; output += "  "; index += 2; continue; }
    if (state === "code" && char === "/" && next === "*") { state = "block"; output += "  "; index += 2; continue; }
    if (state === "code" && char === "'") { state = "single"; output += " "; index += 1; continue; }
    if (state === "code" && char === '"') { state = "double"; output += " "; index += 1; continue; }
    if (state === "line") { if (char === "\n") { state = "code"; output += "\n"; } else output += " "; index += 1; continue; }
    if (state === "block") {
      if (char === "*" && next === "/") { state = "code"; output += "  "; index += 2; }
      else { output += char === "\n" ? "\n" : " "; index += 1; }
      continue;
    }
    if (state === "single" || state === "double") {
      if (char === "\\") { output += "  "; index += 2; continue; }
      if ((state === "single" && char === "'") || (state === "double" && char === '"')) state = "code";
      output += char === "\n" ? "\n" : " "; index += 1; continue;
    }
    output += char;
    index += 1;
  }
  return output;
}

function lineAt(source: string, offset: number): number {
  return source.slice(0, offset).split("\n").length;
}

function findTerminator(source: string, start: number, terminator: ";" | "}"): number {
  if (terminator === "}") {
    let depth = 0;
    for (let index = start; index < source.length; index += 1) {
      if (source[index] === "{") depth += 1;
      if (source[index] === "}" && --depth === 0) return index + 1;
    }
    return source.length;
  }
  let braces = 0;
  let parentheses = 0;
  let brackets = 0;
  for (let index = start; index < source.length; index += 1) {
    const char = source[index];
    if (char === "{") braces += 1;
    else if (char === "}") braces -= 1;
    else if (char === "(") parentheses += 1;
    else if (char === ")") parentheses -= 1;
    else if (char === "[") brackets += 1;
    else if (char === "]") brackets -= 1;
    else if (char === ";" && braces === 0 && parentheses === 0 && brackets === 0) return index + 1;
  }
  return source.length;
}

export function parseGrammar(source: string, fallbackName = "Grammar"): GrammarGraph {
  const masked = maskedSource(source);
  const nodes: GrammarNode[] = [];
  const lines = masked.split("\n");
  let offset = 0;
  let grammarName = fallbackName;
  let coveredUntil = -1;

  for (const line of lines) {
    const leading = line.match(/^\s*/)?.[0].length ?? 0;
    const start = offset + leading;
    if (start < coveredUntil) {
      offset += line.length + 1;
      continue;
    }
    const rest = line.slice(leading);
    let kind: GrammarNodeKind | undefined;
    let name: string | undefined;
    let terminator: ";" | "}" = ";";
    let bodyStart = start;

    const grammar = rest.match(/^grammar\s+([A-Za-z_$][\w$]*)/);
    const interfaceMatch = rest.match(/^interface\s+([A-Za-z_$][\w$]*)/);
    const type = rest.match(/^type\s+([A-Za-z_$][\w$]*)\s*=/);
    const terminal = rest.match(/^(?:(?:hidden\s+)?terminal|fragment)\s+([A-Za-z_$][\w$]*)/);
    const rule = rest.match(/^(?:entry\s+)?([A-Za-z_$][\w$]*)(?:\s+(?:returns|infers)\s+[A-Za-z_$][\w$]*)?\s*:/);

    if (grammar) { kind = "grammar"; name = grammar[1]; grammarName = name!; bodyStart = start + grammar[0].length; }
    else if (interfaceMatch) { kind = "interface"; name = interfaceMatch[1]; terminator = "}"; bodyStart = masked.indexOf("{", start); }
    else if (type) { kind = "type"; name = type[1]; bodyStart = start + type[0].length; }
    else if (terminal) { kind = "terminal"; name = terminal[1]; bodyStart = start + terminal[0].length; }
    else if (rule) { kind = "rule"; name = rule[1]; bodyStart = start + rule[0].length; }

    if (kind && name && !nodes.some((node) => node.kind === kind && node.name === name)) {
      const end = kind === "grammar" ? offset + line.length : findTerminator(masked, Math.max(bodyStart, start), terminator);
      nodes.push({
        id: `${kind}:${name}`,
        stableId: `${kind}:${name}`,
        name,
        kind,
        category: kind === "grammar" ? "application" : kind === "rule" ? "behavior" : kind === "interface" ? "interface" : "data",
        line: lineAt(source, start),
        source: source.slice(start, end).trim(),
        body: masked.slice(bodyStart, end),
        sourceSpan: { start, end, line: lineAt(source, start), column: leading + 1 },
        propertyPaths: [],
      });
      coveredUntil = end;
    }
    offset += line.length + 1;
  }

  const byName = new Map<string, GrammarNode[]>();
  for (const node of nodes) byName.set(node.name, [...(byName.get(node.name) ?? []), node]);
  const edges = new Map<string, GrammarEdge>();
  const connect = (sourceNode: GrammarNode, targetName: string, edgeKind: GrammarEdge["kind"]) => {
    for (const target of byName.get(targetName) ?? []) {
      if (target.id === sourceNode.id) continue;
      const key = `${sourceNode.id}|${target.id}|${edgeKind}`;
      const current = edges.get(key);
      if (current) current.count += 1;
      else edges.set(key, { id: key, source: sourceNode.id, target: target.id, kind: edgeKind, count: 1 });
    }
  };

  for (const node of nodes) {
    const extendsMatch = node.source.match(/\bextends\s+([^\{]+)/);
    if (extendsMatch) for (const match of extendsMatch[1]!.matchAll(identifier)) connect(node, match[0], "extends");
    const returnsMatch = node.source.match(/\b(?:returns|infers)\s+([A-Za-z_$][\w$]*)/);
    if (returnsMatch) connect(node, returnsMatch[1]!, "returns");
    const explicit = new Set<string>();
    for (const match of node.body.matchAll(/@([A-Za-z_$][\w$]*)|\[([A-Za-z_$][\w$]*)\s*(?::|\])/g)) {
      const target = match[1] ?? match[2];
      if (target) { connect(node, target, "cross-reference"); explicit.add(target); }
    }
    for (const match of node.body.matchAll(identifier)) {
      if (!explicit.has(match[0])) connect(node, match[0], "uses");
    }
  }

  return { name: grammarName, nodes, edges: [...edges.values()] };
}
