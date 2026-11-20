import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { compileProject } from "@slopmissle/dsl";
import { lowerToUi } from "@slopmissle/ui";

const source = readFileSync(resolve("examples/tinder/app.slop"), "utf8");

describe("Kindred Tinder-style example", () => {
  it("models a gesture-driven reciprocal match without extern handlers", () => {
    const { application } = compileProject(source);
    const mutation = application.nodes.find(
      (node) => node.kind === "mutation" && node.name === "SubmitSwipe",
    );
    expect(mutation).toMatchObject({ operation: "statements" });
    const statements = mutation?.kind === "mutation" ? mutation.statements ?? [] : [];
    expect(statements).toContainEqual(expect.objectContaining({
      kind: "let",
      name: "reciprocal",
      value: expect.objectContaining({ kind: "query" }),
    }));
    const conditional = statements.find((statement) => statement.kind === "if");
    expect(conditional).toMatchObject({
      kind: "if",
      then: expect.arrayContaining([
        expect.objectContaining({ kind: "create" }),
        expect.objectContaining({ kind: "emit" }),
      ]),
    });
    expect(application.nodes.some((node) => node.kind === "externHandler")).toBe(false);
    expect(application.edges).toContainEqual({
      kind: "dispatches",
      from: "component.kindred.swipe-card",
      to: "action.kindred.record-swipe",
    });

    const surface = lowerToUi(application).surfaces.find(
      (candidate) => candidate.name === "SwipeDeckCard",
    );
    expect(surface?.nodes[0]).toMatchObject({
      interaction: {
        gesture: {
          kind: "swipe",
          threshold: 120,
          springTokenId: "design-token.motion-swipe-spring",
          durationTokenId: "design-token.motion-swipe-duration",
          releases: [{ action: "RecordSwipe", threshold: 120 }],
        },
      },
    });
  });

  it("derives message redaction and ships both maintained application targets", () => {
    const project = compileProject(source);
    const { application } = project;
    expect(application.nodes).toContainEqual(expect.objectContaining({
      kind: "observe",
      name: "SendMessage",
      log: { inputs: true, redact: ["body"] },
    }));
    expect(application.nodes).toContainEqual(expect.objectContaining({
      kind: "entity",
      name: "Profile",
    }));
    expect(project.targets.map((target) => target.name)).toEqual([
      "Local",
      "Expo",
    ]);
  });
});
