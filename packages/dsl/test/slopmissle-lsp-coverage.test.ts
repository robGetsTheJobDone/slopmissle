import { AstUtils, EmptyFileSystem, type AstNode } from "langium";
import { DefaultCompletionProvider } from "langium/lsp";
import { describe, expect, it, vi } from "vitest";
import { CompletionItemKind, DiagnosticSeverity, SymbolKind } from "vscode-languageserver";
import { createSlopmissleLspServices, createSlopmissleServices } from "../src/slopmissle-module.js";
import {
  describeSlopmissleNode,
  renderSlopmissleType,
  stableIdentityFor,
  slopmissleAppSignature,
  SlopmissleCodeActionProvider,
  SlopmissleCompletionProvider,
  SlopmissleFormatter,
  SlopmissleHoverProvider,
  SlopmissleInlayHintProvider,
  SlopmissleNodeKindProvider,
  SlopmissleSemanticTokenProvider,
  SlopmissleSignatureHelpProvider,
} from "../src/slopmissle-lsp.js";

const ast = ($type: string, values: Record<string, unknown> = {}): AstNode => ({ $type, ...values } as AstNode);
const ref = ($refText: string) => ({ $refText, ref: undefined });

function documentFor(text: string) {
  const parseResult = createSlopmissleServices().Slopmissle.parser.LangiumParser.parse(text);
  const lines = text.split("\n");
  return {
    parseResult,
    textDocument: {
      getText: () => text,
      offsetAt: ({ line, character }: { line: number; character: number }) =>
        lines.slice(0, line).reduce((sum, value) => sum + value.length + 1, 0) + character,
      positionAt: (offset: number) => {
        const prefix = text.slice(0, offset).split("\n");
        return { line: prefix.length - 1, character: prefix.at(-1)!.length };
      },
    },
  };
}

describe("Slopmissle LSP coverage contracts", () => {
  it("constructs and registers all core and LSP provider services", () => {
    const core = createSlopmissleServices();
    expect(core.shared.ServiceRegistry.all).toContain(core.Slopmissle);

    const services = createSlopmissleLspServices(EmptyFileSystem);
    expect(services.shared.ServiceRegistry.all).toContain(services.Slopmissle);
    expect(services.Slopmissle.lsp.HoverProvider).toBeInstanceOf(SlopmissleHoverProvider);
    expect(services.Slopmissle.lsp.CompletionProvider).toBeDefined();
    expect(services.Slopmissle.lsp.Formatter).toBeInstanceOf(SlopmissleFormatter);
    expect(services.Slopmissle.lsp.SemanticTokenProvider).toBeInstanceOf(SlopmissleSemanticTokenProvider);
    expect(services.Slopmissle.lsp.SignatureHelp).toBeInstanceOf(SlopmissleSignatureHelpProvider);
    expect(services.Slopmissle.lsp.InlayHintProvider).toBeInstanceOf(SlopmissleInlayHintProvider);
    expect(services.Slopmissle.lsp.CodeActionProvider).toBeInstanceOf(SlopmissleCodeActionProvider);
    expect(services.shared.lsp.NodeKindProvider).toBeInstanceOf(SlopmissleNodeKindProvider);
  });

  it("converts escaped identifiers and booleans without changing default conversion", () => {
    const parser = createSlopmissleServices().Slopmissle.parser.LangiumParser;
    const parsed = parser.parse("app MyApp\ntype Yes = true\nfeature Flag { type boolean default true rollout 100 percent key global whenUnavailable useDefault }\nfunction Read(): string { return data.`foo` }");
    expect(parsed.parserErrors).toEqual([]);
    expect((parsed.value as AstNode & { name: string }).name).toBe("MyApp");
    const declarations = (parsed.value as AstNode & { declarations: Array<Record<string, unknown>> }).declarations;
    expect(declarations[1]!.defaultBoolean).toBe("true");
    const booleanType = [...AstUtils.streamAst(parsed.value)].find((node) => node.$type === "BooleanLiteralType") as AstNode & { value: boolean };
    expect(booleanType.value).toBe(true);
    const path = [...AstUtils.streamAst(parsed.value)].find((node) => node.$type === "PathExpression") as AstNode & { segments: string[] };
    expect(path.segments).toContain("foo");
  });

  it("maps known, fallback declaration, and fallback reference symbol kinds", () => {
    const provider = new SlopmissleNodeKindProvider();
    expect(provider.getSymbolKind(ast("Application"))).toBe(SymbolKind.Namespace);
    expect(provider.getSymbolKind(ast("NovelDeclaration"))).toBe(SymbolKind.Class);
    expect(provider.getSymbolKind(ast("NovelNode"))).toBe(SymbolKind.Variable);
    expect(provider.getCompletionItemKind(ast("NovelNode"))).toBe(CompletionItemKind.Variable);
    const original = provider.getSymbolKind;
    provider.getSymbolKind = () => 999 as SymbolKind;
    expect(provider.getCompletionItemKind(ast("NovelNode"))).toBe(CompletionItemKind.Reference);
    provider.getSymbolKind = original;
  });

  it("decorates references and expands both declaration completion edit forms into snippets", async () => {
    const provider = createSlopmissleLspServices(EmptyFileSystem).Slopmissle.lsp.CompletionProvider as SlopmissleCompletionProvider;
    const referenceSpy = vi.spyOn(DefaultCompletionProvider.prototype as never, "createReferenceCompletionItem" as never)
      .mockReturnValue({ label: "Order" } as never);
    expect((provider as never as { createReferenceCompletionItem(...args: unknown[]): { detail: string } })
      .createReferenceCompletionItem({ type: "EntityDeclaration" }, {}, {})).toMatchObject({ detail: "entity" });
    referenceSpy.mockRestore();

    const completionSpy = vi.spyOn(DefaultCompletionProvider.prototype, "getCompletion");
    completionSpy.mockResolvedValueOnce(undefined);
    expect(await provider.getCompletion({} as never, {} as never)).toBeUndefined();
    completionSpy.mockResolvedValueOnce({
      isIncomplete: false,
      items: [
        { label: "configuration", textEdit: { range: { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } }, newText: "configuration" } },
        { label: "feature" },
        { label: "ordinary" },
      ],
    });
    const completion = await provider.getCompletion({} as never, {} as never);
    expect(completion?.items.slice(0, 2)).toMatchObject([
      { label: "configuration declaration", kind: CompletionItemKind.Snippet, textEdit: { newText: expect.stringContaining("ENVIRONMENT_KEY") } },
      { label: "feature declaration", kind: CompletionItemKind.Snippet, insertText: expect.stringContaining("rollout") },
    ]);
    expect(completion?.items.at(-1)?.label).toBe("ordinary");
    completionSpy.mockRestore();
  });

  it("formats punctuation, braces, operators, and model declaration groups", () => {
    const calls: string[] = [];
    const region = {
      prepend: () => { calls.push("prepend"); return region; },
      append: () => { calls.push("append"); return region; },
      surround: () => { calls.push("surround"); return region; },
    };
    const formatter = new (class extends SlopmissleFormatter {
      run(node: AstNode) { this.format(node); }
      protected override getNodeFormatter(): never {
        return {
          keywords: () => region,
          keyword: () => region,
          interior: () => region,
          nodes: () => region,
        } as never;
      }
    })();
    formatter.run(ast("FieldDeclaration"));
    formatter.run(ast("Model", { declarations: [], modules: [], targets: [] }));
    formatter.run(ast("Model"));
    expect(calls).toContain("surround");
    expect(calls.filter((call) => call === "prepend").length).toBeGreaterThan(8);
  });

  it("classifies declaration, reference, literal, path, and workflow semantic tokens", () => {
    const accepted: Array<Record<string, unknown>> = [];
    const provider = new (class extends SlopmissleSemanticTokenProvider {
      run(node: AstNode) { this.highlightElement(node, (token) => accepted.push(token as Record<string, unknown>)); }
    })(createSlopmissleLspServices(EmptyFileSystem).Slopmissle);
    const nodeTypes = [
      "FunctionDeclaration", "EventDeclaration", "Application", "QueryParameter",
      "FieldDeclaration", "TypeDeclaration", "EntityDeclaration", "OddNode",
    ];
    nodeTypes.forEach(($type) => provider.run(ast($type, { name: $type })));
    provider.run(ast("WorkflowDeclaration", {
      name: "Flow", event: ref("Event"), handler: ref("Handle"), fieldRef: ref("field"),
      source: ref("Source"), other: ref("Other"), handlers: [ref("One"), "ignored"],
      states: ["new", "done"], startState: "new", state: "new", from: "new", to: "done", target: "done",
      field: "id", keyField: "id", documentId: "id", operation: "create",
    }));
    provider.run(ast("PrimitiveType", { primitive: "string" }));
    provider.run(ast("PathExpression", { root: "order", segments: ["customer", "name"] }));
    provider.run(ast("PathExpression", { root: "order", segments: "none" }));
    expect(new Set(accepted.map((token) => token.type))).toEqual(new Set([
      "function", "event", "namespace", "parameter", "property", "type", "class", "variable", "enumMember", "method",
    ]));
    expect(accepted.some((token) => token.index === 1 && token.type === "property")).toBe(true);
  });

  it("renders every type form and safely falls back for incomplete type shapes", () => {
    expect(renderSlopmissleType(undefined)).toBeUndefined();
    expect(renderSlopmissleType("string")).toBeUndefined();
    expect(renderSlopmissleType(ast("PrimitiveType", { primitive: "integer" }))).toBe("integer");
    expect(renderSlopmissleType(ast("NamedType", { target: ref("Order") }))).toBe("Order");
    expect(renderSlopmissleType(ast("NamedType"))).toBe("unknown");
    expect(renderSlopmissleType(ast("ReferenceType", { entity: ref("Order") }))).toBe("reference<Order>");
    expect(renderSlopmissleType(ast("ReferenceType"))).toBe("reference<unknown>");
    expect(renderSlopmissleType(ast("ListType", { item: ast("PrimitiveType", { primitive: "string" }) }))).toBe("list<string>");
    expect(renderSlopmissleType(ast("ListType"))).toBe("list<unknown>");
    expect(renderSlopmissleType(ast("OptionalType", { value: ast("PrimitiveType", { primitive: "boolean" }) }))).toBe("optional<boolean>");
    expect(renderSlopmissleType(ast("OptionalType"))).toBe("optional<unknown>");
    expect(renderSlopmissleType(ast("UnionType", { members: [ast("NullLiteralType"), ast("StringLiteralType", { value: "x" })] }))).toBe('union<null, "x">');
    expect(renderSlopmissleType(ast("UnionType", { members: [ast("UnknownType")] }))).toBe("union<unknown>");
    expect(renderSlopmissleType(ast("UnionType"))).toBe("union<>");
    expect(renderSlopmissleType(ast("ObjectType", { fields: [{ name: "id", valueType: ast("PrimitiveType", { primitive: "integer" }) }, { name: "bad" }] }))).toBe("object { id: integer, bad: unknown }");
    expect(renderSlopmissleType(ast("ObjectType"))).toBe("object {  }");
    expect(renderSlopmissleType(ast("IntegerLiteralType", { value: 1 }))).toBe("1");
    expect(renderSlopmissleType(ast("DecimalLiteralType", { value: 1.5 }))).toBe("1.5");
    expect(renderSlopmissleType(ast("BooleanLiteralType", { value: false }))).toBe("false");
    expect(renderSlopmissleType(ast("UnknownType"))).toBeUndefined();
  });

  it("renders complete hover metadata and rejects unnamed non-declarations", () => {
    expect(slopmissleAppSignature(ast("OddNode", { name: "x" }))).toBeUndefined();
    expect(slopmissleAppSignature(ast("FunctionDeclaration"))).toBeUndefined();
    expect(slopmissleAppSignature(ast("FunctionDeclaration", { name: "ping" }))).toBe("ping()");
    expect(slopmissleAppSignature(ast("IntegrationOperation", {
      name: "send", inputs: [null, "bad", {}, { name: "optional", required: false }, { name: "required", valueType: ast("PrimitiveType", { primitive: "string" }) }],
      result: { valueType: ast("PrimitiveType", { primitive: "boolean" }) },
    }))).toBe("send(optional?: unknown, required: string): boolean");
    expect(describeSlopmissleNode(ast("OddNode"))).toBeUndefined();
    const description = describeSlopmissleNode(ast("ScheduleDeclaration", {
      description: "Runs billing", identity: "schedule.billing", fields: [null, "bad", {}, { name: "when" }],
      inputs: [{ name: "tenant", valueType: ast("NamedType") }], states: ["ready", "done"],
      source: ref("Order"), handler: ref("Run"), workflow: ref("Billing"), resultType: ast("PrimitiveType", { primitive: "boolean" }),
      valueKind: "scalar", cardinality: "many", timing: "after", expression: "x", timezone: "UTC", protocol: "http",
      dialect: "sql", purity: "pure", determinism: "deterministic", consistency: "strong", backoff: "linear",
      transactional: true, secret: false, retries: 3,
    }))!;
    for (const text of ["Runs billing", "Stable identity", "Fields", "Parameters", "States", "Uses", "Handler", "Workflow", "Returns", "Transactional", "Secret", "Retries"]) {
      expect(description).toContain(text);
    }
    const unnamed = describeSlopmissleNode(ast("ScheduleDeclaration"));
    expect(unnamed).toContain("**schedule**");
    const hover = new (class extends SlopmissleHoverProvider {
      run(node: AstNode) { return this.getAstNodeHoverContent(node); }
    })(createSlopmissleLspServices(EmptyFileSystem).Slopmissle);
    expect(hover.run(ast("EntityDeclaration", { name: "Order" }))).toContain("Order");
  });

  it("covers feature/configuration metadata including falsey defaults and malformed overrides", () => {
    const feature = describeSlopmissleNode(ast("FeatureFlagDeclaration", {
      name: "Gate", defaultString: "", defaultInteger: 0, defaultBoolean: false,
      rolloutPercentage: 0, targeting: "global", unavailable: "fail",
      overrides: [null, "bad", {}, { environment: 3 }, { environment: "prod" }],
    }))!;
    expect(feature).toContain("Default: ``");
    expect(feature).toContain("Rollout: `0%`");
    expect(feature).toContain("Environment overrides: `prod`");
    expect(describeSlopmissleNode(ast("FeatureFlagDeclaration", { name: "Empty", overrides: [] }))).not.toContain("Environment overrides");
    const config = describeSlopmissleNode(ast("ConfigurationDeclaration", {
      name: "Port", environmentKey: "PORT", environmentScopes: ["prod"], secret: false, defaultInteger: 0,
    }))!;
    expect(config).toContain("Default: `0`");
    expect(describeSlopmissleNode(ast("ConfigurationDeclaration", { name: "Secret", secret: true, defaultString: "hidden" }))).not.toContain("hidden");
    expect(describeSlopmissleNode(ast("ConfigurationDeclaration", { name: "Boolean", secret: false, defaultBoolean: false }))).toContain("Default: `false`");
  });

  it("returns no signature help outside valid call sites and handles nested/quoted arguments", () => {
    const provider = new SlopmissleSignatureHelpProvider();
    const absent = { parseResult: { value: ast("Model") }, textDocument: { offsetAt: () => 0, getText: () => "" } };
    expect(provider.provideSignatureHelp(absent as never, { textDocument: { uri: "memory:///x" }, position: { line: 0, character: 0 } })).toBeUndefined();

    const text = `app X\nfunction F(a: string, b: string, c: string): string { return a }\nfunction Use(): string { return F("a,b", F("x", "y"), "c") }`;
    const document = documentFor(text);
    const offset = text.lastIndexOf('"c"') + 1;
    const position = document.textDocument.positionAt(offset);
    expect(provider.provideSignatureHelp(document as never, { textDocument: { uri: "memory:///x" }, position })).toMatchObject({ activeParameter: 2 });
    const outside = document.textDocument.positionAt(text.indexOf("app"));
    expect(provider.provideSignatureHelp(document as never, { textDocument: { uri: "memory:///x" }, position: outside })).toBeUndefined();
  });

  it("emits inlay hints only for valid positional arguments and parameters", () => {
    const accepted: unknown[] = [];
    const provider = new SlopmissleInlayHintProvider();
    provider.computeInlayHint(ast("EntityDeclaration"), (hint) => accepted.push(hint));
    provider.computeInlayHint(ast("CallExpression", { callee: { root: "missing" }, arguments: [] }), (hint) => accepted.push(hint));
    provider.computeInlayHint(ast("CallExpression", { callee: { root: "remote", segments: ["method"] }, arguments: [] }), (hint) => accepted.push(hint));
    expect(accepted).toEqual([]);

    const query = ast("QueryDeclaration", { name: "Find", inputs: [{ name: "id" }] });
    const argument = ast("StringLiteral", { $cstNode: { range: { start: { line: 2, character: 3 } } } });
    const queryCall = ast("QueryMutationStatement", { query: { ref: query }, arguments: [argument] });
    provider.computeInlayHint(queryCall, (hint) => accepted.push(hint));
    expect(accepted).toMatchObject([{ label: "id:" }]);
    provider.computeInlayHint(ast("QueryMutationStatement", { query: { ref: ast("QueryDeclaration", { name: "Empty" }) }, arguments: [] }), () => undefined);
    provider.computeInlayHint(ast("QueryMutationStatement", { query: { ref: query }, arguments: "invalid" }), () => undefined);
    provider.computeInlayHint(ast("QueryMutationStatement", { query: { ref: ast("QueryDeclaration", { name: "Bad", inputs: [{}] }) }, arguments: [argument] }), () => undefined);
  });

  it("resolves external callables through the workspace index without guessing missing documents", () => {
    const description = { type: "FunctionDeclaration", name: "Remote", documentUri: {}, path: "remote" };
    const call = ast("CallExpression", { callee: { root: "Remote", segments: [] }, arguments: [] });
    const services = (document: unknown) => ({
      shared: { workspace: { IndexManager: { allElements: () => [description] }, LangiumDocuments: { getDocument: () => document } } },
      workspace: { AstNodeLocator: { getAstNode: () => ast("FunctionDeclaration", { name: "Remote" }) } },
    });
    expect(() => new SlopmissleInlayHintProvider(services(undefined) as never).computeInlayHint(call, () => undefined)).not.toThrow();
    expect(() => new SlopmissleInlayHintProvider(services({ parseResult: { value: ast("Model") } }) as never).computeInlayHint(call, () => undefined)).not.toThrow();
  });

  it("offers field-type and brace quick fixes, including multiple braces and newline handling", () => {
    const diagnostic = { range: { start: { line: 1, character: 10 }, end: { line: 1, character: 10 } }, message: "missing", severity: DiagnosticSeverity.Error };
    const text = "app Broken\nentity X: { {\n";
    const document = documentFor(text);
    const provider = new SlopmissleCodeActionProvider();
    const actions = provider.getCodeActions(document as never, {
      textDocument: { uri: "memory:///broken.slop" }, range: diagnostic.range, context: { diagnostics: [diagnostic] },
    })!;
    expect(actions.map((action) => action.title)).toContain("Use string as the missing field type");
    expect(actions.map((action) => action.title)).toContain("Insert 2 missing closing braces");
    expect(actions.find((action) => action.title.includes("closing braces"))?.edit?.changes?.["memory:///broken.slop"]?.[0]?.newText).toBe("}\n}\n");

    const oneText = "app Broken\nentity X {";
    const one = documentFor(oneText);
    const oneDiagnostic = { ...diagnostic, range: { start: { line: 1, character: 8 }, end: { line: 1, character: 8 } } };
    expect(provider.getCodeActions(one as never, {
      textDocument: { uri: "memory:///one.slop" }, range: oneDiagnostic.range, context: { diagnostics: [oneDiagnostic] },
    })?.find((action) => action.title.includes("closing brace"))?.edit?.changes?.["memory:///one.slop"]?.[0]?.newText).toBe("\n}\n");

    const quickOnly = { parseResult: { value: ast("Model") }, textDocument: documentFor("app X\nfield:").textDocument };
    const quickDiagnostic = { ...diagnostic, range: { start: { line: 1, character: 6 }, end: { line: 1, character: 6 } } };
    expect(provider.getCodeActions(quickOnly as never, {
      textDocument: { uri: "memory:///quick.slop" }, range: quickDiagnostic.range, context: { diagnostics: [quickDiagnostic] },
    })).toHaveLength(1);

    const empty = { parseResult: { value: ast("Model") }, textDocument: documentFor("app Fine\n").textDocument };
    expect(provider.getCodeActions(empty as never, {
      textDocument: { uri: "memory:///fine.slop" }, range: { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } }, context: { diagnostics: [] },
    })).toBeUndefined();
  });

  it("does not propose duplicate or unsupported stable identities", () => {
    const parsed = createSlopmissleServices().Slopmissle.parser.LangiumParser.parse('app Existing identity "app.existing"');
    expect(stableIdentityFor(parsed.value)).toBeUndefined();
    expect(stableIdentityFor(ast("PrimitiveType", { name: "x" }))).toBeUndefined();
  });
});
