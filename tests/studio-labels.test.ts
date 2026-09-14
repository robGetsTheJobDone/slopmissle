import { describe, expect, it } from "vitest";
import { reflection } from "../packages/dsl/src/generated/ast.js";
import { allLabels, labelFor, searchKinds, type Label } from "../apps/grammar-graph/src/labels.js";

/**
 * Every concrete member of the grammar's `Declaration` union, taken from Langium
 * reflection rather than a hand-written list, so a new grammar kind fails this
 * suite instead of silently shipping without a label.
 */
const declarationKinds = reflection
  .getAllSubTypes("Declaration")
  .filter((type) => type !== "Declaration")
  .sort();

const labels = allLabels();
const byAstType = new Map<string, Label[]>();
for (const label of labels) {
  const astType = label.astType;
  if (astType === undefined) continue;
  byAstType.set(astType, [...(byAstType.get(astType) ?? []), label]);
}

/**
 * Human phrases that are friendly and wrong. A reader who learns one of these
 * has to unlearn it, which costs more than reading the keyword would have.
 */
const blocklistedHumanPhrases = [
  // A mutation may create nothing and only call an integration.
  "what gets saved",
  "saves data",
  "the save step",
  // A subscription is a standing interest, not a handler, and "when/then" reads
  // as sequencing to most people.
  "when this happens",
  "when this runs",
  "then do this",
  // Queries read; they are not the database itself.
  "the database",
  // A capability names a right; who holds it is decided elsewhere.
  "the user",
];

describe("studio label coverage", () => {
  it("covers every declaration kind in the grammar", () => {
    expect(declarationKinds.length).toBeGreaterThan(50);
    const uncovered = declarationKinds.filter((kind) => !byAstType.has(kind));
    expect(uncovered).toEqual([]);
  });

  it("labels no ast type the grammar does not have", () => {
    const known = new Set(declarationKinds);
    expect(labels.filter((label) => label.astType !== undefined && !known.has(label.astType))).toEqual([]);
  });

  it("gives every label a gloss and at least three aliases", () => {
    for (const label of labels) {
      expect(label.keyword.length, label.keyword).toBeGreaterThan(0);
      expect(label.human.length, label.keyword).toBeGreaterThan(0);
      expect(label.gloss.trim().length, label.keyword).toBeGreaterThan(0);
      expect(label.aliases.length, label.keyword).toBeGreaterThanOrEqual(3);
    }
  });

  it("keeps every alias list lowercase, duplicate free, and containing its own keyword", () => {
    for (const label of labels) {
      expect(label.aliases, label.keyword).toContain(label.keyword.toLowerCase());
      expect(label.aliases.map((alias) => alias.toLowerCase()), label.keyword).toEqual(label.aliases);
      expect(new Set(label.aliases).size, label.keyword).toBe(label.aliases.length);
    }
  });

  it("uses no known-wrong human phrase", () => {
    for (const label of labels) {
      expect(blocklistedHumanPhrases, label.keyword).not.toContain(label.human.toLowerCase());
    }
  });

  it("keeps the keyword as the human phrase where no accurate short phrase exists", () => {
    // The two worked examples from the research: both tempting, both wrong.
    expect(labelFor("mutation").human).toBe("mutation");
    expect(labelFor("subscription").human).toBe("subscription");
    // The refusals are deliberate and a minority; most kinds do have an
    // accurate short phrase drawn from what the grammar rule contains.
    const refusals = labels.filter((label) => label.human === label.keyword);
    expect(refusals.length).toBeGreaterThan(0);
    expect(refusals.length).toBeLessThan(labels.length / 2);
  });
});

describe("labelFor", () => {
  it("is total over every declaration kind, via each label's keyword", () => {
    for (const kind of declarationKinds) {
      const written = byAstType.get(kind) ?? [];
      expect(written.length, kind).toBeGreaterThan(0);
      for (const label of written) {
        expect(labelFor(label.keyword), label.keyword).toEqual(label);
      }
    }
  });

  it("is case- and space-insensitive over kind strings", () => {
    expect(labelFor("searchIndex").keyword).toBe("searchIndex");
    expect(labelFor("  KEY value store ").keyword).toBe("keyValueStore");
    expect(labelFor("shellLayout").astType).toBe("LayoutDeclaration");
    // The workspace model reports an extern handler's kind as `handler`.
    expect(labelFor("handler").keyword).toBe("extern handler");
  });

  it("echoes unknown kinds instead of guessing", () => {
    const unknown = labelFor("quasiFlange");
    expect(unknown.keyword).toBe("quasiFlange");
    expect(unknown.human).toBe("quasiFlange");
    expect(unknown.aliases).toEqual(["quasiflange"]);
    expect(labelFor("").keyword).toBe("");
  });

  it("hands back copies, so a caller cannot edit the table", () => {
    labelFor("view").aliases.push("mangled");
    expect(labelFor("view").aliases).not.toContain("mangled");
  });
});

describe("searchKinds", () => {
  it("returns nothing for an empty or whitespace term", () => {
    expect(searchKinds("")).toEqual([]);
    expect(searchKinds("   ")).toEqual([]);
    expect(searchKinds("\t\n ")).toEqual([]);
  });

  it("ignores case and whitespace", () => {
    expect(searchKinds("  VIEW ")[0]?.kind).toBe("view");
    expect(searchKinds("key value store")[0]?.kind).toBe("keyValueStore");
    expect(searchKinds("SearchIndex")[0]?.kind).toBe("searchIndex");
  });

  it("ranks exact keyword over exact alias over prefix over substring", () => {
    const hits = searchKinds("permission");
    const [first, second] = hits;
    expect(first?.kind).toBe("permission");
    expect(first?.score).toBe(100);
    expect(second?.kind).toBe("capability");
    expect(second?.score).toBe(75);
    // `authorization` only contains the word inside a longer phrase.
    const authorization = hits.find((hit) => hit.kind === "authorization");
    expect(authorization?.score).toBeLessThan(75);
    for (let index = 1; index < hits.length; index += 1) {
      expect(hits[index]?.score).toBeLessThanOrEqual(hits[index - 1]?.score ?? 0);
    }
  });

  it("reports which alias matched, so the UI can say why a hit appeared", () => {
    const capability = searchKinds("can").find((hit) => hit.kind === "capability");
    expect(capability?.matched).toBe("can");
    expect(capability?.score).toBe(75);
    const view = searchKinds("screen").find((hit) => hit.kind === "view");
    expect(view?.matched).toBe("screen");
    expect(view?.label.keyword).toBe("view");
  });

  it("reaches view from screen, page and route", () => {
    for (const term of ["screen", "page", "route", "Screen", " PAGE "]) {
      const hit = searchKinds(term).find((candidate) => candidate.kind === "view");
      expect(hit, term).toBeDefined();
      expect(hit?.score, term).toBeGreaterThanOrEqual(75);
    }
  });

  it("reaches capability from every designer word for it", () => {
    for (const term of ["capability", "permission", "can", "allowed", "access", "right"]) {
      expect(searchKinds(term).map((hit) => hit.kind), term).toContain("capability");
    }
  });

  it("has ambiguous aliases, and breaks the tie deterministically by keyword", () => {
    const shared = new Map<string, string[]>();
    for (const label of labels) {
      for (const alias of label.aliases) {
        shared.set(alias, [...(shared.get(alias) ?? []), label.keyword]);
      }
    }
    const ambiguous = [...shared.entries()].filter(([, kinds]) => kinds.length > 1);
    // Aliases are deliberately generous, so collisions are expected; the
    // contract is that ranking resolves them the same way every time.
    expect(ambiguous.length).toBeGreaterThan(0);

    const cache = searchKinds("cache").filter((hit) => hit.score === 75);
    expect(cache.map((hit) => hit.kind)).toEqual(["keyValueStore", "queryCache", "serverState"]);
    const handler = searchKinds("handler").filter((hit) => hit.score === 75);
    expect(handler.map((hit) => hit.kind)).toEqual(["action", "effect", "extern handler"]);

    for (const term of ["cache", "handler", "store", "state", "index"]) {
      expect(searchKinds(term), term).toEqual(searchKinds(term.toUpperCase()));
    }
  });

  it("finds nothing for a term no alias resembles", () => {
    expect(searchKinds("qqzzxw")).toEqual([]);
  });
});
