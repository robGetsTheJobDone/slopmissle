import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { semanticEditKinds } from "@slopmissle/dsl";
import { SlopmissleGrammar } from "../packages/dsl/src/generated/grammar.js";
import {
  declarationKeywords,
  generatedGuidePath,
  generateAiGuide,
  guideSectionsDirectory,
  guideSizeCeilingBytes,
  renderNodeKeywords,
  writeAiGuide,
} from "../scripts/generate-ai-guide.js";

const checkedIn = readFileSync(generatedGuidePath, "utf8");

interface RuleLike { name: string; definition: { $type: string; elements?: { rule?: { ref?: { name: string } } }[] } }

/** Independent read of a union from the generated grammar, so the generator cannot silently skip members. */
function unionMembers(ruleName: string): string[] {
  const grammar = SlopmissleGrammar() as unknown as { rules: RuleLike[] };
  const rule = grammar.rules.find((candidate) => candidate.name === ruleName);
  expect(rule, `${ruleName} rule`).toBeDefined();
  return (rule!.definition.elements ?? []).map((element) => element.rule?.ref?.name ?? "");
}

describe("AI language guide generator", () => {
  it("is deterministic and the checked-in guide is up to date", () => {
    const directory = mkdtempSync(join(tmpdir(), "ai-guide-"));
    try {
      const first = writeAiGuide(join(directory, "guide.md"));
      const second = generateAiGuide();
      expect(second).toBe(first);
      expect(readFileSync(join(directory, "guide.md"), "utf8")).toBe(first);
      if (first !== checkedIn) {
        throw new Error("apps/grammar-graph/ai-language-guide.generated.md is stale: run `pnpm ai-guide:generate`.");
      }
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("documents every Declaration union member with its keyword", () => {
    const members = unionMembers("Declaration");
    expect(members.length).toBeGreaterThan(60);
    const keywords = declarationKeywords();
    expect(keywords.map((entry) => entry.rule)).toEqual(members);
    const section = checkedIn.slice(checkedIn.indexOf("## Declaration reference"), checkedIn.indexOf("## UI render nodes"));
    for (const { keyword } of keywords) expect(section).toContain(`### \`${keyword}\``);
    expect(section).toContain("### `entity`");
    expect(section).toContain("### `view`");
  });

  it("documents every render primitive with its scalar properties", () => {
    const members = unionMembers("RenderNode");
    expect(members.length).toBeGreaterThan(10);
    const keywords = renderNodeKeywords();
    expect(keywords.map((entry) => entry.rule)).toEqual(members);
    const section = checkedIn.slice(checkedIn.indexOf("## UI render nodes"), checkedIn.indexOf("## UI rules of thumb"));
    for (const { keyword } of keywords) expect(section).toContain(`### \`${keyword}\``);
    for (const keyword of ["stack", "grid", "scroll", "slot", "instance", "when", "repeat", "text", "asset", "image", "form", "button"]) {
      expect(section).toContain(`### \`${keyword}\``);
    }
    expect(section).toContain("`emphasis`: low|regular|high *(via style)*");
    expect(section).toContain("`gap` int");
    expect(section).toContain("`direction` vertical|horizontal");
  });

  it("catalogs every semantic edit kind", () => {
    const catalog = checkedIn.slice(checkedIn.indexOf("## Semantic operation catalog"), checkedIn.indexOf("## Intent"));
    for (const kind of semanticEditKinds) expect(catalog).toContain(`| \`${kind}\` |`);
  });

  it("has a valid intent table that maps bold to emphasis high", () => {
    const source = readFileSync(join(guideSectionsDirectory, "600-intent-table.md"), "utf8");
    const rows = source.split("\n").filter((line) => line.startsWith("| ") && !line.startsWith("| User says") && !line.startsWith("| ---"));
    expect(rows.length).toBeGreaterThan(20);
    const referenced = new Set<string>();
    for (const row of rows) {
      const cells = row.split("|").map((cell) => cell.trim());
      const operation = cells[2]?.match(/^`([A-Za-z]+)`$/)?.[1];
      expect(operation, `operation cell in row: ${row}`).toBeDefined();
      expect(semanticEditKinds as readonly string[], `unknown kind ${operation}`).toContain(operation!);
      referenced.add(operation!);
    }
    for (const kind of semanticEditKinds) expect([...referenced], `intent table lacks ${kind}`).toContain(kind);
    const bold = rows.find((row) => /\bbold\b/.test(row));
    expect(bold).toContain("`setRenderProperty`");
    expect(bold).toContain('"property": "emphasis", "value": "high"');
    expect(checkedIn).toContain("emphasis high");
  });

  it("stitches every handwritten section and stays under the size ceiling", () => {
    for (const name of readdirSync(guideSectionsDirectory).filter((entry) => entry.endsWith(".md"))) {
      const heading = readFileSync(join(guideSectionsDirectory, name), "utf8").split("\n").find((line) => line.startsWith("## "));
      expect(heading, name).toBeDefined();
      expect(checkedIn).toContain(heading!);
    }
    expect(checkedIn).toContain("All `target Name { ... }` blocks must remain last");
    expect(checkedIn).toContain("The compiler is authoritative");
    expect(Buffer.byteLength(checkedIn, "utf8")).toBeLessThanOrEqual(guideSizeCeilingBytes);
  });
});
