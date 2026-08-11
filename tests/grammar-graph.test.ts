import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseGrammar } from "../apps/grammar-graph/src/grammar-parser.js";
import { parseSlopmissleApplication } from "../apps/grammar-graph/src/slopmissle-parser.js";
import { createPreviewRendererPackage } from "../apps/grammar-graph/src/preview-package.js";

describe("grammar graph parser", () => {
  it("extracts declarations and aggregates typed connections without treating interface fields as rules", () => {
    const graph = parseGrammar(`grammar Demo
interface Named extends Base { name: string }
interface Base { id: string }
type Choice = Named | Base;
entry Model returns Named: items+=Item*;
Item returns Base: target=[Named:ID] value=Choice;
terminal ID: /[a-z]+/;
`);
    expect(graph.name).toBe("Demo");
    expect(graph.nodes.map((node) => `${node.kind}:${node.name}`)).toEqual([
      "grammar:Demo",
      "interface:Named",
      "interface:Base",
      "type:Choice",
      "rule:Model",
      "rule:Item",
      "terminal:ID",
    ]);
    expect(graph.edges).toEqual(expect.arrayContaining([
      expect.objectContaining({ source: "interface:Named", target: "interface:Base", kind: "extends" }),
      expect.objectContaining({ source: "rule:Model", target: "interface:Named", kind: "returns" }),
      expect.objectContaining({ source: "rule:Item", target: "interface:Named", kind: "cross-reference" }),
      expect.objectContaining({ source: "rule:Item", target: "type:Choice", kind: "uses" }),
    ]));
  });

  it("ignores identifiers inside comments and quoted grammar literals", () => {
    const graph = parseGrammar(`grammar Clean
Rule: 'Other' /* Other */ value=Other;
Other: name=ID;
terminal ID: /[a-z]+/;
`);
    const uses = graph.edges.filter((edge) => edge.source === "rule:Rule" && edge.target === "rule:Other");
    expect(uses).toHaveLength(1);
    expect(uses[0]?.count).toBe(1);
  });

  it("bounds unterminated and nested declarations at EOF without leaking masked tokens", () => {
    const open = parseGrammar("grammar Open\ninterface Record {\n  value: string\n");
    expect(open.nodes.find((node) => node.name === "Record")?.source).toContain("value: string");
    const semicolonless = parseGrammar("grammar Open\ntype Shape = { nested: [Record] }\n");
    expect(semicolonless.nodes.find((node) => node.name === "Shape")?.source).toContain("nested");
    const lexical = parseGrammar(`grammar Lexical
// final-line-like comment
Rule: first=Other second=Other own=Rule text='escaped \\' Other' other="escaped \\" Other";
Other: name=ID;
terminal ID: /[a-z]+/; // eof comment`);
    expect(lexical.edges.find((edge) => edge.source === "rule:Rule" && edge.target === "rule:Other")).toMatchObject({ count: 2 });
    expect(lexical.edges.some((edge) => edge.source === "rule:Rule" && edge.target === "rule:Rule")).toBe(false);
  });

  it("handles every lexical state, nested delimiter, duplicate, and relationship branch", () => {
    const graph = parseGrammar(`grammar Branches
interface Base {}
interface Other {}
interface Child extends Base, Other {
  literal: string
}
type Shape = ({ left: Base; tuple: [Other] });
entry Model infers Child: call=(items=[Other] values=(Shape)) repeated=Other repeatedAgain=Other;
fragment Piece: 'unterminated
hidden terminal WS: /\\s+/;
// line comment at eof`);
    expect(graph.nodes.map((node) => `${node.kind}:${node.name}`)).toEqual(expect.arrayContaining([
      "interface:Child", "type:Shape", "rule:Model", "terminal:Piece",
    ]));
    expect(graph.edges).toEqual(expect.arrayContaining([
      expect.objectContaining({ source: "interface:Child", target: "interface:Base", kind: "extends" }),
      expect.objectContaining({ source: "interface:Child", target: "interface:Other", kind: "extends" }),
      expect.objectContaining({ source: "rule:Model", target: "interface:Child", kind: "returns" }),
      expect.objectContaining({ source: "rule:Model", target: "interface:Other", kind: "cross-reference" }),
      expect.objectContaining({ source: "rule:Model", target: "type:Shape", kind: "uses" }),
    ]));
    expect(parseGrammar("/* unterminated\n grammar Hidden", "Fallback")).toMatchObject({ name: "Fallback", nodes: [] });
    expect(parseGrammar("grammar Quoted\nRule: text='unterminated\\\\", "Fallback").nodes.map((node) => node.name)).toEqual(["Quoted", "Rule"]);
    expect(parseGrammar("grammar Terminals\nhidden terminal WS: /\\s+/;").nodes.map((node) => node.name)).toEqual(["Terminals", "WS"]);
  });
});

describe("Slopmissle application graph parser", () => {
  it("masks multiline comments, escaped strings, and comment terminators", () => {
    const graph = parseSlopmissleApplication(`app Masked\n/* entity Hidden { id: string }\n   still hidden */\nentity Visible { note: string }\ncomponent Card { text "escaped \\\" entity AlsoHidden" }\n`);
    expect(graph.nodes.map((node) => node.name)).toEqual(["Masked", "Visible", "Card"]);
  });

  it("connects data, behavior, events, adapters, and deployments from a .slop file", () => {
    const graph = parseSlopmissleApplication(`app Bistro
entity Restaurant { name: string required }
event RestaurantChanged { id: string required }
mutation RenameRestaurant(
  id: string,
  name: string
) {
  transaction {
    update Restaurant by id { name: name }
    emit RestaurantChanged { id: id }
  }
}
searchIndex RestaurantSearch {
  source Restaurant
  documentId id
  field name searchable
  refreshOn RestaurantChanged
  consistency eventual
}
searchAdapter LocalSearch {
  for RestaurantSearch
  protocol opensearch
  url "OPENSEARCH_URL"
  indexPrefix "bistro"
  authentication none
}
deployment LocalRuntime {
  environment local
  bindSearch LocalSearch
}
`);
    expect(graph.name).toBe("Bistro");
    expect(graph.nodes.map((node) => `${node.kind}:${node.name}`)).toEqual([
      "app:Bistro", "entity:Restaurant", "event:RestaurantChanged", "mutation:RenameRestaurant",
      "searchIndex:RestaurantSearch", "searchAdapter:LocalSearch", "deployment:LocalRuntime",
    ]);
    expect(graph.edges).toEqual(expect.arrayContaining([
      expect.objectContaining({ source: "mutation:RenameRestaurant", target: "entity:Restaurant", kind: "writes" }),
      expect.objectContaining({ source: "mutation:RenameRestaurant", target: "event:RestaurantChanged", kind: "emits" }),
      expect.objectContaining({ source: "searchIndex:RestaurantSearch", target: "entity:Restaurant", kind: "projects" }),
      expect.objectContaining({ source: "searchIndex:RestaurantSearch", target: "event:RestaurantChanged", kind: "reacts-to" }),
      expect.objectContaining({ source: "searchAdapter:LocalSearch", target: "searchIndex:RestaurantSearch", kind: "adapts" }),
      expect.objectContaining({ source: "deployment:LocalRuntime", target: "searchAdapter:LocalSearch", kind: "binds" }),
    ]));
  });

  it("classifies every Slopmissle relationship family and parser boundary", () => {
    const graph = parseSlopmissleApplication(`app Branches
entity Record identity "record" { id: string }
event Changed { id: string }
query Read { from Record }
mutation Write { create Record }
effect Publish { emit Changed }
action Invoke { invokes Write }
policy Guard { requires Read }
permission Grant { grants Write }
operation Authorize { authorizes Invoke }
relation Link { from Record to Changed }
searchIndex Search { source Record refreshOn Changed }
schedule Watch { on Changed }
searchAdapter SearchPort { for Search }
vectorIndex Vector { source Record }
vectorAdapter VectorPort { for Vector }
blobStore Blobs { }
blobAdapter BlobPort { for Blobs }
cacheAdapter Cache { }
keyValueAdapter Kv { }
schedulerAdapter Clock { }
deployment Runtime {
  bindSearch SearchPort
  bindVector VectorPort
  bindBlob BlobPort
  bindCache Cache
  bindKeyValue Kv
  bindScheduler Clock
}
extern integration Remote
type Details object { label: string }
configuration Settings
capability Manage
// entity Hidden { }
component Card { text "entity AlsoHidden" }
`);
    const kinds = new Set(graph.edges.map((edge) => edge.kind));
    for (const kind of ["contains", "relates", "writes", "emits", "invokes", "requires", "grants", "authorizes", "projects", "reacts-to", "adapts", "binds"] as const) {
      expect(kinds.has(kind), kind).toBe(true);
    }
    expect(graph.nodes.find((node) => node.name === "Record")?.stableId).toBe("record");
    expect(graph.nodes.find((node) => node.name === "Remote")?.kind).toBe("extern integration");
    expect(parseSlopmissleApplication("/* unterminated\nentity Hidden {}", "Fallback")).toMatchObject({ name: "Fallback", nodes: [] });
    expect(parseSlopmissleApplication('app Strings\ncomponent Card { text "unterminated\\\\')).toMatchObject({ name: "Strings" });
  });
});

describe("grammar graph React preview", () => {
  it("declares every semantic primitive used by the style template, including images", () => {
    const package_ = createPreviewRendererPackage({
      id: "preview",
      name: "Preview",
      modes: ["light"],
      tokens: [],
    });
    expect(package_.catalog.map((entry) => entry.component)).toContain("image");
  });
});

describe("AI Slopmissle language grounding", () => {
  it("documents declaration ordering, authorization, pages, and compiler repair rules", () => {
    const guide = readFileSync(new URL("../apps/grammar-graph/ai-language-guide.md", import.meta.url), "utf8");
    expect(guide).toContain("All `target Name { ... }` blocks must remain last");
    expect(guide).toContain("Policies authorize queries or mutations, not action aliases");
    expect(guide).toContain("Only `view` declarations are pages");
    expect(guide).toContain("The compiler is authoritative");
  });

  it("includes the complete canonical grammar and covers every declaration family in the architecture guide", () => {
    const grammar = readFileSync(new URL("../packages/dsl/src/slopmissle.langium", import.meta.url), "utf8");
    const architecture = readFileSync(new URL("../apps/grammar-graph/ai-language-architecture.md", import.meta.url), "utf8");
    const declarationUnion = grammar.match(/type Declaration\s*=([\s\S]*?);/)?.[1] ?? "";
    const declarationTypes = [...declarationUnion.matchAll(/([A-Z][A-Za-z]+Declaration)/g)].map((match) => match[1]!);
    expect(declarationTypes.length).toBeGreaterThan(60);
    const missing = declarationTypes.filter((type) => {
      const readable = type.replace(/Declaration$/, "").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
      return !architecture.toLowerCase().includes(readable);
    });
    expect(missing).toEqual([]);
    expect(grammar).toContain("BuildTarget returns BuildTarget");
  });
});
