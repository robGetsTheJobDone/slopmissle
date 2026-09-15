import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildWorkspaceModel } from "@slopmissle/dsl";
import { accessFacts, decompose, explainApp, studioAppModel } from "@slopmissle/explain";

const load = (path: string) => {
  const model = buildWorkspaceModel(readFileSync(path, "utf8"));
  const decomposition = decompose(model);
  return { model, decomposition, app: explainApp("t", model, decomposition), facts: accessFacts(model) };
};

const club = load("examples/private-club/app.slop");
const kindred = load("examples/tinder/app.slop");

describe("resolved access", () => {
  it("resolves capability through role to operation", () => {
    // ClubMember holds ViewMemberPortal; ListMemberAccounts requires it.
    const member = club.facts.subjects.find((subject) => subject.name === "ClubMember");
    const operation = club.facts.operations.find((op) => op.name === "ListMemberAccounts");
    const fact = club.facts.facts.find((f) => f.subject === member?.id && f.operation === operation?.stableId);
    expect(fact?.allowed).toBe(true);
    expect(fact?.via).toBe("capability");
  });

  it("denies a subject that lacks a required capability", () => {
    const applicant = club.facts.subjects.find((subject) => subject.name === "ClubApplicant");
    const operation = club.facts.operations.find((op) => op.name === "ListMemberAccounts");
    const fact = club.facts.facts.find((f) => f.subject === applicant?.id && f.operation === operation?.stableId);
    expect(fact?.allowed).toBe(false);
  });

  it("never lets anonymous reach a gated operation", () => {
    const anonymous = club.facts.facts.filter((fact) => fact.subject === "anonymous");
    expect(anonymous.length).toBeGreaterThan(0);
    expect(anonymous.every((fact) => fact.allowed === false)).toBe(true);
    expect(club.facts.publicOperations).toEqual([]);
  });

  it("reports an application with no authentication as fully reachable", () => {
    expect(kindred.facts.unauthenticated).toBe(true);
    expect(kindred.facts.publicOperations.length).toBe(kindred.facts.operations.length);
    const anonymous = kindred.facts.facts.filter((fact) => fact.subject === "anonymous");
    expect(anonymous.every((fact) => fact.allowed)).toBe(true);
  });

  it("resolves access once and shares it with every step", () => {
    // A step's requirement is a view of the same facts, not a second pass.
    const flows = club.app.flows;
    const gated = flows.flatMap((flow) => flow.steps).filter((step) => step.access?.mode === "restricted");
    expect(gated.length).toBeGreaterThan(0);
    for (const step of gated) {
      const operation = club.facts.operations.find((op) => op.stableId === step.ref.stableId);
      if (!operation) continue;
      expect(club.facts.publicOperations).not.toContain(operation.stableId);
    }
  });

  it("derives the grid in the studio model, not in the IR", () => {
    const model = studioAppModel("t", club.app.name, club.app.flows, club.app.access);
    expect(model.access?.subjects.length).toBe(club.facts.subjects.length);
    expect(model.access?.cells.length).toBe(club.facts.facts.length);
    // Every cell agrees with the fact it came from.
    for (const cell of model.access?.cells ?? []) {
      const fact = club.facts.facts.find((f) => f.subject === cell.subject && f.operation === cell.operation);
      expect(cell.allowed).toBe(fact?.allowed);
    }
  });

  it("keeps application-level findings out of the flows", () => {
    expect(kindred.app.findings.some((finding) => finding.kind === "ungated-operation")).toBe(true);
    expect(club.app.findings).toEqual([]);
  });
});
