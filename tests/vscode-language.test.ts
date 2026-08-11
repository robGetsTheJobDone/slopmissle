import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

describe("VS Code grammar synchronization", () => {
  it("classifies every canonical Slopmissle keyword", async () => {
    const grammar = await readFile("packages/dsl/src/slopmissle.langium", "utf8");
    const syntax = JSON.parse(await readFile("apps/vscode/syntaxes/slopmissle.tmLanguage.json", "utf8")) as {
      repository: Record<string, { match?: string }>;
    };
    const canonicalKeywords = [...new Set(
      [...grammar.matchAll(/'((?:\\.|[^'\\])*)'/gu)]
        .map((match) => match[1]!.replace(/\\'/gu, "'"))
        .filter((value) => /^[A-Za-z][A-Za-z0-9]*$/u.test(value)),
    )];
    const classifiedPatterns = ["declarationNames", "types", "constants", "keywords"]
      .map((name) => syntax.repository[name]?.match)
      .filter((match): match is string => match !== undefined)
      .map((match) => new RegExp(match, "u"));

    for (const keyword of canonicalKeywords) {
      expect(
        classifiedPatterns.some((pattern) => pattern.test(`${keyword} Example`)),
        `missing VS Code highlighting for ${keyword}`,
      ).toBe(true);
    }
    expect(canonicalKeywords).toContain("format");
    expect(canonicalKeywords).toContain("identifierLabel");
  });

  it("classifies every top-level Slopmissle declaration keyword as a declaration", async () => {
    const grammar = await readFile("packages/dsl/src/slopmissle.langium", "utf8");
    const syntax = JSON.parse(await readFile("apps/vscode/syntaxes/slopmissle.tmLanguage.json", "utf8")) as {
      repository: { declarationNames: { match: string } };
    };
    const union = /type Declaration\s*=\s*([^;]+);/u.exec(grammar)?.[1];
    if (!union) throw new Error("Slopmissle grammar has no Declaration union");
    const declarationTypes = new Set(["Model", "ModuleDeclaration", "BuildTarget", ...(union.match(/[A-Za-z][A-Za-z0-9]*/gu) ?? [])]);
    const keywords = [...grammar.matchAll(/^(?:entry\s+)?[A-Za-z][A-Za-z0-9]*\s+returns\s+([A-Za-z][A-Za-z0-9]*):\s*\n?\s*'([A-Za-z][A-Za-z0-9]*)'/gmu)]
      .flatMap((match) => {
        const type = match[1];
        const keyword = match[2];
        return type && keyword && declarationTypes.has(type) ? [keyword] : [];
      });
    const declarationPattern = new RegExp(syntax.repository.declarationNames.match, "u");
    for (const keyword of keywords) {
      expect(declarationPattern.test(`${keyword} Example`), `missing declaration highlighting for ${keyword}`).toBe(true);
    }
    expect(keywords).toContain("feature");
    expect(keywords).toContain("queryCache");
    expect(keywords).toContain("searchAdapter");
  });
});
