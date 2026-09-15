import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { grammarVocabulary } from "@slopmissle/explain";

const grammar = "packages/dsl/src/slopmissle.langium";
const generated = "apps/studio/lib/vocabulary.generated.ts";

describe("editor vocabulary", () => {
  const vocabulary = grammarVocabulary(grammar);
  const source = readFileSync(generated, "utf8");
  const listed = [...source.matchAll(/"([^"]+)"/g)].map((match) => match[1]);

  /**
   * The bug this pins: both previous editors hand-listed keywords, so `form`,
   * `field`, `label`, `placeholder` and `submit` rendered as unrecognised text
   * while `entity` and `identity` were coloured.
   */
  it("covers the words a hand-written list kept missing", () => {
    for (const word of ["form", "field", "label", "placeholder", "submit", "options", "dispatch"]) {
      expect(vocabulary.keywords).toContain(word);
    }
  });

  it("is generated from the grammar, not maintained by hand", () => {
    expect(source).toContain("Do not edit");
    for (const keyword of vocabulary.keywords) expect(listed).toContain(keyword);
    for (const type of vocabulary.types) expect(listed).toContain(type);
  });

  it("stays in step with the grammar", () => {
    const missing = vocabulary.keywords.filter((keyword) => !listed.includes(keyword));
    expect(missing, `run \`pnpm vocabulary:generate\`; missing ${missing.slice(0, 5).join(", ")}`).toEqual([]);
  });

  it("keeps types apart from keywords, so they can read differently", () => {
    expect(vocabulary.types).toContain("string");
    expect(vocabulary.keywords).not.toContain("string");
  });

  it("orders longest first, so a longer keyword matches before its prefix", () => {
    const shellLayout = vocabulary.keywords.indexOf("shellLayout");
    const layout = vocabulary.keywords.indexOf("layout");
    if (shellLayout >= 0 && layout >= 0) expect(shellLayout).toBeLessThan(layout);
  });
});
