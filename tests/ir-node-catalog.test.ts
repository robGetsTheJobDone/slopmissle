import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  applicationIrVocabulary,
  canonicalNodeCatalog,
  conceptImplementationStatus,
  nodeSchema,
} from "@slopmissle/ir";
import { describe, expect, it } from "vitest";

function sorted(values: Iterable<string>): string[] {
  return [...values].sort((left, right) => left.localeCompare(right));
}

describe("canonical node catalog", () => {
  it("classifies every node kind accepted by the canonical schema", () => {
    const schemaKinds = nodeSchema.options.map((option) => option.shape.kind.value);

    expect(sorted(Object.keys(canonicalNodeCatalog))).toEqual(sorted(schemaKinds));
  });

  it("contains every concept in the legacy seven-layer core vocabulary", () => {
    const coreConcepts = Object.values(applicationIrVocabulary).flat();
    const catalogKinds = new Set(Object.keys(canonicalNodeCatalog));

    expect(coreConcepts.filter((concept) => !catalogKinds.has(concept))).toEqual([]);
    expect(sorted(Object.keys(conceptImplementationStatus))).toEqual(
      sorted(coreConcepts),
    );
  });

  it("states every support stage explicitly for every node kind", () => {
    const expectedStages = [
      "analysis",
      "lowering",
      "runtimeExecution",
      "schema",
      "targetLowering",
    ];

    for (const metadata of Object.values(canonicalNodeCatalog)) {
      expect(sorted(Object.keys(metadata.support))).toEqual(expectedStages);
    }
  });

  it("keeps the documented extended vocabulary synchronized with the catalog", () => {
    const documentation = readFileSync(
      resolve("docs/application-ir.md"),
      "utf8",
    );
    const coreConcepts = new Set<string>(
      Object.values(applicationIrVocabulary).flat(),
    );
    const extendedKinds = Object.keys(canonicalNodeCatalog).filter(
      (kind) => !coreConcepts.has(kind),
    );

    for (const kind of extendedKinds) {
      expect(documentation, `missing documented node kind ${kind}`).toContain(
        `\`${kind}\``,
      );
    }
  });
});
