/**
 * The studio's information hierarchy.
 *
 * Two orthogonal questions, kept apart on purpose: CATEGORY (what kind of thing
 * is this?) and REACH (how do you get to it?). These tests hold the split in
 * place and, more importantly, hold the mapping TOTAL: the keyword set is
 * derived from the grammar itself, so a new declaration that nobody classified
 * fails here rather than quietly landing in a residual bucket.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { WorkspaceDeclaration } from "@slopmissle/dsl";
import {
  categories,
  categoryOf,
  categoryPresentation,
  classifiedKinds,
  ontologyContractVersion,
  placementOf,
  presentationOf,
  reachOf,
  type Category,
  type Reach,
} from "../apps/grammar-graph/src/ontology.js";
import { declarationKinds } from "../apps/grammar-graph/src/flow-model.js";

const reaches: readonly Reach[] = ["flow", "catalogue", "both"];

/**
 * Independent oracle for the kind vocabulary: the leading keyword of every rule
 * in the grammar's `Declaration` union, plus `target` (build targets are
 * surfaced as declarations by the workspace model). Derived from the grammar so
 * a new declaration cannot be added without this module classifying it.
 */
function grammarDeclarationKinds(): Set<string> {
  const grammar = readFileSync(new URL("../packages/dsl/src/slopmissle.langium", import.meta.url), "utf8");
  const union = /^type Declaration = ([^;]+);/m.exec(grammar);
  expect(union).not.toBeNull();
  const kinds = new Set<string>(["target"]);
  for (const type of union![1]!.split("|").map((entry) => entry.trim())) {
    const rule = new RegExp(`^${type} returns [^:]+:([\\s\\S]*?);\\s*$`, "m").exec(grammar);
    expect(rule, `no parser rule for ${type}`).not.toBeNull();
    const body = rule![1]!;
    const head = body.slice(0, body.indexOf("name="));
    for (const keyword of head.matchAll(/'([^']+)'/g)) {
      if (keyword[1] !== "extern") kinds.add(keyword[1]!);
    }
  }
  return kinds;
}

function declarationOfKind(kind: string): WorkspaceDeclaration {
  const span = { start: 0, end: 0, line: 1, column: 1 };
  return {
    id: `${kind}:Probe`,
    stableId: `${kind}.probe`,
    hasAuthoredIdentity: false,
    name: "Probe",
    kind,
    category: "runtime",
    extern: false,
    span,
    nameSpan: span,
    source: "",
    properties: {},
    ui: [],
  };
}

describe("ontology coverage", () => {
  const kinds = grammarDeclarationKinds();

  it("classifies exactly the grammar's declaration keywords", () => {
    expect(ontologyContractVersion).toBe(1);
    // Same vocabulary the flow model classifies: one grammar, one keyword set.
    expect([...classifiedKinds].sort()).toEqual([...declarationKinds].sort());
    expect([...classifiedKinds].sort()).toEqual([...kinds].sort());
  });

  it("gives every grammar declaration kind a category and a reach, and never throws", () => {
    for (const kind of kinds) {
      expect(() => categoryOf(kind), kind).not.toThrow();
      expect(() => reachOf(kind), kind).not.toThrow();
      expect(categories, kind).toContain(categoryOf(kind));
      expect(reaches, kind).toContain(reachOf(kind));

      const placement = placementOf(declarationOfKind(kind));
      expect(placement.category, kind).toBe(categoryOf(kind));
      expect(placement.reach, kind).toBe(reachOf(kind));
      expect(typeof placement.shareable, kind).toBe("boolean");
    }
  });

  it("stays total for a keyword it has never met, rather than throwing at the surface", () => {
    // The safety net, not a hiding place: the coverage test above is what keeps
    // a real grammar addition from ending up here.
    expect(categoryOf("someKindInventedTomorrow")).toBe("infrastructure");
    expect(reachOf("someKindInventedTomorrow")).toBe("catalogue");
    expect(placementOf({ kind: "someKindInventedTomorrow" })).toEqual({
      category: "infrastructure",
      reach: "catalogue",
      shareable: false,
    });
  });

  it("uses six categories and no seventh", () => {
    expect(categories).toEqual(["data", "behaviour", "interface", "access", "appearance", "infrastructure"]);
    expect(new Set(kinds.size ? [...kinds].map(categoryOf) : [])).toEqual(new Set(categories));
  });
});

describe("ontology placement", () => {
  it("puts `invariant` in data: it constrains values, not actors", () => {
    expect(categoryOf("invariant")).toBe("data");
    // The move is what makes `access` a category rather than a bag: what is
    // left there is uniformly about who may act.
    for (const kind of ["identity", "role", "capability", "policy", "authentication", "relationship", "permission", "authorization", "audit", "consent"]) {
      expect(categoryOf(kind), kind).toBe("access");
    }
    expect(categoryOf("entity")).toBe("data");
    expect(categoryOf("consistency")).toBe("data");
  });

  it("gives `component` one home: interface, reachable both ways, and shareable", () => {
    const placement = placementOf(declarationOfKind("component"));
    expect(placement).toEqual({ category: "interface", reach: "both", shareable: true });
    // A component is a reusable interface part, not a screen.
    expect(categoryOf("view")).toBe("interface");
    expect(reachOf("view")).toBe("flow");
  });

  it("marks every reach-`both` kind shareable and nothing else", () => {
    const shareable = [...classifiedKinds].filter((kind) => placementOf({ kind }).shareable);
    expect(shareable.sort()).toEqual(["capability", "component", "entity", "invariant", "role"]);
    for (const kind of classifiedKinds) {
      expect(placementOf({ kind }).shareable, kind).toBe(reachOf(kind) === "both");
    }
  });

  it("keeps configured-only material out of flows and journey material out of the catalogue", () => {
    expect(categoryOf("designToken")).toBe("appearance");
    expect(reachOf("designToken")).toBe("catalogue");
    for (const kind of ["designAsset", "designSystem"]) expect(categoryOf(kind), kind).toBe("appearance");

    expect(categoryOf("mutation")).toBe("behaviour");
    expect(reachOf("mutation")).toBe("flow");
    for (const kind of ["query", "action", "event", "subscription", "effect", "workflow", "job", "outbox", "schedule"]) {
      expect(categoryOf(kind), kind).toBe("behaviour");
    }

    // Adapters and build targets are where the app runs, not what it is.
    for (const kind of ["target", "persistence", "deployment", "searchAdapter", "vectorAdapter", "blobAdapter", "cacheAdapter", "keyValueAdapter", "schedulerAdapter", "embeddingProvider"]) {
      expect(categoryOf(kind), kind).toBe("infrastructure");
      expect(reachOf(kind), kind).toBe("catalogue");
    }
  });
});

describe("category presentation", () => {
  it("returns all six in `categories` order with plain titles and real blurbs", () => {
    const presentation = categoryPresentation();
    expect(presentation.map((entry) => entry.category)).toEqual([...categories]);
    for (const entry of presentation) {
      expect(entry.title.length, entry.category).toBeGreaterThan(0);
      expect(entry.blurb.length, entry.category).toBeGreaterThan(20);
      expect(presentationOf(entry.category)).toEqual(entry);
    }
  });

  it("names categories plainly rather than inventing friendly vocabulary", () => {
    const titles = categoryPresentation().map((entry) => entry.title);
    expect(titles).toEqual(["Data", "Behaviour", "Interface", "Access", "Appearance", "Infrastructure"]);
    // The seven families' friendly-but-lossy names do not come back.
    for (const title of titles) expect(title).not.toMatch(/^(Things|Screens|Moves|Rules|Reactions|Look|Plumbing)$/);
    // And no category apologises for being the leftovers.
    for (const entry of categoryPresentation()) expect(entry.blurb, entry.category).not.toMatch(/everything else|leftover|misc/i);
  });
});
