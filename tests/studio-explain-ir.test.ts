import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildWorkspaceModel } from "@slopmissle/dsl";
import { decompose } from "../apps/grammar-graph/src/flow-model.js";
import { flowIr } from "../apps/grammar-graph/src/flow-ir.js";
import { explainContext, explainFlow } from "../apps/grammar-graph/src/explain-ir.js";

const load = (path: string) => {
  const model = buildWorkspaceModel(readFileSync(path, "utf8"));
  const decomposition = decompose(model);
  const context = explainContext(model, decomposition);
  return {
    model,
    decomposition,
    flows: decomposition.flows.map((flow) => explainFlow(flow, flowIr(flow, decomposition, model), decomposition, model, context)),
  };
};

const kindred = load("examples/tinder/app.slop");
const club = load("examples/private-club/app.slop");
const all = [...kindred.flows, ...club.flows];

describe("explain IR is a semantic boundary", () => {
  /**
   * The invariant that keeps this layer from drifting back into a view model:
   * names and enums are allowed, sentences are not. A sentence here would make
   * wording a compiler contract and block verbosity modes, localization, CLI
   * output and agent consumption.
   */
  it("contains no human-facing sentences", () => {
    const source = readFileSync("apps/grammar-graph/src/explain-ir.ts", "utf8");
    // Per line: a literal does not span lines here, and stripping block
    // comments first would pair the end of one literal with the start of the
    // next.
    const sentences: string[] = [];
    for (const raw of source.split("\n")) {
      const line = raw.replace(/^\s*(\*|\/\/).*$/, "").replace(/\/\/.*$/, "");
      for (const match of line.matchAll(/"([^"\\]*)"|'([^'\\]*)'/g)) {
        const value = (match[1] ?? match[2] ?? "").trim();
        // Two or more lower-case words in a row is a sentence, not an enum.
        if (value.length >= 12 && /[a-z]+\s+[a-z]+\s+[a-z]+/i.test(value)) sentences.push(value);
      }
    }
    expect(sentences).toEqual([]);
  });

  it("uses one canonical direction per relationship verb", () => {
    const seen = new Map<string, string>();
    for (const flow of all) {
      for (const edge of flow.relationships) {
        const from = flow.steps.find((step) => step.ref.stableId === edge.from)?.ref.kind;
        const to = flow.steps.find((step) => step.ref.stableId === edge.to)?.ref.kind;
        if (!from || !to) continue;
        const previous = seen.get(edge.kind);
        const shape = `${from}->${to}`;
        if (previous && previous !== shape) {
          // The same verb may join several kind pairs, but never the reverse of
          // one it already joins. `subscribes` used to run both ways.
          expect(previous).not.toBe(`${to}->${from}`);
        }
        seen.set(edge.kind, shape);
      }
    }
    expect(seen.size).toBeGreaterThan(0);
  });

  it("never lists an invariant as a runtime step", () => {
    const kinds = all.flatMap((flow) => flow.steps.map((step) => step.ref.kind));
    expect(kinds).not.toContain("invariant");
  });

  it("separates performing a change from being changed", () => {
    const messages = kindred.flows.find((flow) => flow.name === "Messages");
    expect(messages?.steps.find((step) => step.ref.name === "SendMessage")?.role).toBe("change");
    expect(messages?.steps.find((step) => step.ref.name === "Message")?.role).toBe("resource");
  });

  it("classifies UI artifacts as presentation, not every frontend thing", () => {
    const messages = kindred.flows.find((flow) => flow.name === "Messages");
    expect(messages?.steps.find((step) => step.ref.name === "KindredNavigation")?.role).toBe("presentation");
    expect(messages?.steps.find((step) => step.ref.name === "MessageRefresh")?.role).toBe("effect");
  });

  it("classifies state by what happens to it, not by being state", () => {
    const discover = kindred.flows.find((flow) => flow.name === "Discover");
    // DeckDrag is written by the component that owns it; DeckMoving is derived
    // from DeckDrag and only ever consumed.
    expect(discover?.steps.find((step) => step.ref.name === "DeckDrag")?.role).toBe("change");
    expect(discover?.steps.find((step) => step.ref.name === "DeckMoving")?.role).toBe("read");
    for (const name of ["DeckDrag", "DeckMoving"]) {
      expect(discover?.steps.find((step) => step.ref.name === name)?.role).not.toBe("presentation");
    }
  });

  it("gives every edge a stable id and keeps provenance when it flips one", () => {
    for (const flow of all) {
      const ids = flow.relationships.map((edge) => edge.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const edge of flow.relationships) expect(edge.id).toBe(`${edge.from}|${edge.kind}|${edge.to}`);
    }
    const messages = kindred.flows.find((flow) => flow.name === "Messages");
    const triggers = messages?.relationships.find((edge) => edge.kind === "triggers");
    expect(triggers?.source?.flipped).toBe(true);
  });

  it("reports an absent gate as ungated, never as a deliberate choice", () => {
    const messages = kindred.flows.find((flow) => flow.name === "Messages");
    const send = messages?.steps.find((step) => step.ref.name === "SendMessage");
    expect(send?.access?.mode).toBe("ungated");
    expect(send?.access?.mode).not.toBe("public");
  });

  it("keeps provenance when a fact is derived rather than declared", () => {
    const families = club.flows.find((flow) => flow.name === "Families");
    const action = families?.steps.find((step) => step.ref.kind === "action");
    expect(action?.access?.source.kind).toBe("invoked-operation");
    expect(action?.access?.source.ref?.name).toBeTruthy();
  });

  it("counts an action and the operation it resolves through as one gate", () => {
    for (const flow of all) {
      const subjects = flow.findings.filter((f) => f.kind === "ungated-operation").flatMap((f) => f.subjects);
      expect(new Set(subjects).size).toBe(subjects.length);
    }
  });

  it("only reports a missing refresh where there is a screen to refresh", () => {
    const worker = load("examples/outbox-worker/app.slop");
    for (const flow of worker.flows) {
      if (flow.start.kind === "screen" || flow.start.kind === "route") continue;
      expect(flow.findings.map((finding) => finding.kind)).not.toContain("missing-refresh");
    }
  });

  it("summarises from edges, so a count means exactly one thing", () => {
    const messages = kindred.flows.find((flow) => flow.name === "Messages");
    expect(messages?.summary.relationships).toMatchObject({ writes: 1, calls: 1, emits: 1, triggers: 1 });
    expect(messages?.summary.findings).toEqual({ errors: 2, warnings: 0 });
    // Every count is an edge count, so each equals the edges of that kind.
    for (const flow of all) {
      for (const [kind, count] of Object.entries(flow.summary.relationships)) {
        expect(count).toBe(flow.relationships.filter((edge) => edge.kind === kind).length);
      }
    }
  });
});
