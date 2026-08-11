import { AstUtils, type AstNode } from "langium";
import { describe, expect, it } from "vitest";
import { CompletionItemKind, SymbolKind } from "vscode-languageserver";
import { createSlopmissleServices } from "../src/slopmissle-module.js";
import {
  describeSlopmissleNode,
  renderSlopmissleType,
  SlopmissleNodeKindProvider,
  SlopmissleInlayHintProvider,
  SlopmissleCodeActionProvider,
  SlopmissleSignatureHelpProvider,
  slopmissleAppSignature,
  stableIdentityFor,
} from "../src/slopmissle-lsp.js";

const source = `app LanguageTools
type Status = union<"draft", "paid", null>
configuration PublicApi: string key "PUBLIC_API" scope staging, production = "https://example.test"
configuration SecretToken: string secret key "SECRET_TOKEN" = "do-not-render"
feature Checkout {
  type boolean
  default false
  environment staging = true
  rollout 25 percent
  key principal
  whenUnavailable useDefault
}
function Add(left: integer, right: decimal): decimal {
  return left + right
}
extern function Normalize(value: string): string purity pure determinism deterministic
function Use(): decimal {
  return Add(1, 2.5)
}
entity Order { status: Status required }
`;

function parse() {
  return createSlopmissleServices().Slopmissle.parser.LangiumParser.parse(source);
}

function positionAt(offset: number): { line: number; character: number } {
  const before = source.slice(0, offset);
  const lines = before.split("\n");
  return { line: lines.length - 1, character: lines.at(-1)!.length };
}

describe("Slopmissle language-server providers", () => {
  it("assigns useful document-symbol and completion kinds", () => {
    const provider = new SlopmissleNodeKindProvider();
    expect(provider.getSymbolKind({ $type: "EntityDeclaration" } as AstNode)).toBe(SymbolKind.Struct);
    expect(provider.getCompletionItemKind({ $type: "FunctionDeclaration" } as AstNode)).toBe(CompletionItemKind.Function);
    expect(provider.getSymbolKind({ type: "EventDeclaration", name: "Changed", documentUri: undefined, path: "" } as never)).toBe(SymbolKind.Event);
  });

  it("renders recursive types and semantic hover signatures", () => {
    const result = parse();
    expect(result.parserErrors).toEqual([]);
    const nodes = [...AstUtils.streamAst(result.value)];
    const status = nodes.find((node) => node.$type === "TypeDeclaration") as AstNode & { value: unknown };
    const add = nodes.find((node) => node.$type === "FunctionDeclaration" && (node as AstNode & { name?: string }).name === "Add")!;
    const normalize = nodes.find((node) => node.$type === "ExternFunctionDeclaration")!;
    const feature = nodes.find((node) => node.$type === "FeatureFlagDeclaration")!;
    const configuration = nodes.find((node) => node.$type === "ConfigurationDeclaration" && (node as AstNode & { name?: string }).name === "PublicApi")!;
    const secret = nodes.find((node) => node.$type === "ConfigurationDeclaration" && (node as AstNode & { name?: string }).name === "SecretToken")!;
    expect(renderSlopmissleType(status.value)).toBe('union<"draft", "paid", null>');
    expect(slopmissleAppSignature(add)).toBe("Add(left: integer, right: decimal): decimal");
    expect(describeSlopmissleNode(normalize)).toContain("Normalize(value: string): string");
    expect(describeSlopmissleNode(normalize)).toContain("purity: `pure`");
    expect(describeSlopmissleNode(normalize)).toContain("determinism: `deterministic`");
    expect(describeSlopmissleNode(feature)).toContain("Rollout: `25%`");
    expect(describeSlopmissleNode(feature)).toContain("Targeting: `principal`");
    expect(describeSlopmissleNode(feature)).toContain("Environment overrides: `staging`");
    expect(describeSlopmissleNode(configuration)).toContain("Environment scopes: `staging`, `production`");
    expect(describeSlopmissleNode(configuration)).toContain("Environment key: `PUBLIC_API`");
    expect(describeSlopmissleNode(secret)).not.toContain("do-not-render");
  });

  it("returns call-site signature help with the active argument", () => {
    const result = parse();
    const provider = new SlopmissleSignatureHelpProvider();
    const targetOffset = source.indexOf("2.5") + 1;
    const document = {
      parseResult: result,
      textDocument: {
        getText: () => source,
        offsetAt: (position: { line: number; character: number }) => {
          const lines = source.split("\n");
          return lines.slice(0, position.line).reduce((total, line) => total + line.length + 1, 0) + position.character;
        },
      },
    };
    const help = provider.provideSignatureHelp(document as never, {
      textDocument: { uri: "memory:///language-tools.slop" },
      position: positionAt(targetOffset),
    });
    expect(help).toMatchObject({
      activeParameter: 1,
      signatures: [{ label: "Add(left: integer, right: decimal): decimal" }],
    });
    const call = [...AstUtils.streamAst(result.value)].find((node) => node.$type === "CallExpression")!;
    const hints: Array<{ label: string }> = [];
    new SlopmissleInlayHintProvider().computeInlayHint(call, (hint) => hints.push(hint as { label: string }));
    expect(hints).toMatchObject([{ label: "left:" }, { label: "right:" }]);
  });

  it("offers a deterministic stable-identity refactor", () => {
    const result = parse();
    const add = [...AstUtils.streamAst(result.value)].find((node) => node.$type === "FunctionDeclaration" && (node as AstNode & { name?: string }).name === "Add")!;
    expect(stableIdentityFor(add)).toBe("function.add");
    const feature = [...AstUtils.streamAst(result.value)].find((node) => node.$type === "FeatureFlagDeclaration")!;
    const configuration = [...AstUtils.streamAst(result.value)].find((node) => node.$type === "ConfigurationDeclaration")!;
    expect(stableIdentityFor(result.value)).toBe("app.language-tools");
    expect(stableIdentityFor(feature)).toBe("feature-flag.checkout");
    expect(stableIdentityFor(configuration)).toBe("configuration.public-api");
    const nameOffset = source.indexOf("Add(left");
    const document = {
      parseResult: result,
      textDocument: {
        getText: () => source,
        offsetAt: (position: { line: number; character: number }) => {
          const lines = source.split("\n");
          return lines.slice(0, position.line).reduce((total, line) => total + line.length + 1, 0) + position.character;
        },
      },
    };
    const actions = new SlopmissleCodeActionProvider().getCodeActions(document as never, {
      textDocument: { uri: "memory:///language-tools.slop" },
      range: { start: positionAt(nameOffset), end: positionAt(nameOffset + 3) },
      context: { diagnostics: [] },
    });
    expect(actions).toMatchObject([{
      title: 'Add stable identity "function.add"',
      edit: { changes: { "memory:///language-tools.slop": [{ newText: ' identity "function.add"' }] } },
    }]);
  });
});
