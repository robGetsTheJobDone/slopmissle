/**
 * Generates apps/grammar-graph/ai-language-guide.generated.md, the system prompt
 * the studio copilot plans semantic edits against.
 *
 * Everything that can be derived from truth is derived:
 *   - declaration reference: every member of the grammar's `Declaration` union,
 *     with a syntax skeleton derived from its parser rule and one real example
 *     pulled from examples/<name>/app.slop;
 *   - render-node reference: every `RenderNode` alternative with its scalar
 *     properties and allowed values;
 *   - operation catalog: every `semanticEditKinds` entry (the TypeScript
 *     `satisfies` clause below fails to compile when the contract grows).
 *
 * Handwritten prose lives in apps/grammar-graph/ai-guide-sections/NN-name.md and
 * is stitched in by numeric prefix around the generated blocks (200 declarations,
 * 300 render nodes, 500 operation catalog). tests/ai-guide.test.ts keeps the
 * checked-in output current; regenerate with `pnpm ai-guide:generate`.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { SlopmissleGrammar } from "../packages/dsl/src/generated/grammar.js";
import { createSlopmissleServices } from "../packages/dsl/src/slopmissle-module.js";
import { semanticEditKinds, type SemanticEditKind } from "../packages/dsl/src/semantic-edits.js";

export const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const generatedGuidePath = join(repositoryRoot, "apps/grammar-graph/ai-language-guide.generated.md");
export const guideSectionsDirectory = join(repositoryRoot, "apps/grammar-graph/ai-guide-sections");
export const examplesDirectory = join(repositoryRoot, "examples");
/** Hard ceiling for the system prompt, asserted by tests/ai-guide.test.ts. */
export const guideSizeCeilingBytes = 40 * 1024;

// ---------------------------------------------------------------------------
// Minimal structural view of the loaded Langium grammar (avoids a root-level
// dependency on the `langium` package; only `$type` discrimination is needed).
// ---------------------------------------------------------------------------

interface GrammarElement {
  $type: string;
  cardinality?: "?" | "*" | "+";
  elements?: GrammarElement[];
  value?: string;
  feature?: string;
  operator?: string;
  terminal?: GrammarElement;
  rule?: { ref?: GrammarRule };
  type?: { ref?: { name: string } };
}

interface GrammarRule {
  $type: string;
  name: string;
  definition: GrammarElement;
  dataType?: string;
  fragment?: boolean;
}

const grammar = SlopmissleGrammar() as unknown as { rules: GrammarRule[] };
const rulesByName = new Map(grammar.rules.map((rule) => [rule.name, rule]));

function rule(name: string): GrammarRule {
  const found = rulesByName.get(name);
  if (!found) throw new Error(`Grammar rule ${name} not found`);
  return found;
}

function children(element: GrammarElement): GrammarElement[] {
  if (element.elements) return element.elements;
  if (element.terminal) return [element.terminal];
  return [];
}

function alternativeRuleNames(name: string): string[] {
  const definition = rule(name).definition;
  const elements = definition.$type === "Alternatives" ? definition.elements ?? [] : [definition];
  return elements.map((element) => {
    if (element.$type !== "RuleCall" || !element.rule?.ref) throw new Error(`${name} alternative is not a rule call`);
    return element.rule.ref.name;
  });
}

function firstKeyword(element: GrammarElement): string | undefined {
  if (element.$type === "Keyword") return element.value;
  for (const child of children(element)) {
    const keyword = firstKeyword(child);
    if (keyword !== undefined) return keyword;
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Syntax skeleton rendering
// ---------------------------------------------------------------------------

/** Data-type rules whose alternatives are too large to inline. */
const nameLikeRules = new Set(["Identifier", "FieldName", "ClaimName", "QueryPathRoot", "ID", "ESCAPED_ID"]);
const terminalDisplay: Record<string, string> = {
  STRING: '"string"',
  SIGNED_INT: "int",
  DECIMAL: "decimal",
  NumberValue: "number",
  DurationLiteral: "duration",
};
/** Rule calls never expanded inline: large, recursive, or documented elsewhere. */
const opaqueRules = new Set(["Expression", "TypeExpression", "RenderNode", "Declaration", "RenderHandler", "DispatchHandler", "RenderAppearance"]);
const inlineLimit = 96;
const punctuation = new Set([",", ":", ".", "(", ")", "<", ">", "=", "->", "[", "]"]);

function keywordText(value: string): string {
  return value === "(" || value === ")" ? `'${value}'` : value;
}

function shortType(name: string): string {
  return name.replace(/Declaration$/, "");
}

function renderAlternatives(elements: GrammarElement[], stack: string[]): string {
  const parts = elements.map((element) => renderElement(element, stack)).filter((text) => text.length > 0);
  const enumeration = elements.every((element) => element.$type === "Keyword");
  return parts.join(enumeration ? "|" : " | ");
}

function renderRuleCall(target: GrammarRule, stack: string[]): string {
  if (nameLikeRules.has(target.name)) return "Name";
  if (terminalDisplay[target.name]) return terminalDisplay[target.name]!;
  if (target.$type === "TerminalRule") return target.name.toLowerCase();
  if (opaqueRules.has(target.name) || stack.includes(target.name)) return `<${shortType(target.name)}>`;
  if (target.dataType !== undefined) {
    const definition = target.definition;
    if (definition.$type === "Alternatives") return renderAlternatives(definition.elements ?? [], [...stack, target.name]);
    return renderElement(definition, [...stack, target.name]);
  }
  const expanded = renderElement(target.definition, [...stack, target.name]);
  if (expanded.length > inlineLimit) return `<${shortType(target.name)}>`;
  return `(${expanded})`;
}

function withCardinality(text: string, element: GrammarElement, grouped: boolean): string {
  if (!element.cardinality) return text;
  return `${grouped ? `(${text})` : text}${element.cardinality}`;
}

/** Assignments directly after a keyword read as plain syntax; otherwise the feature name is shown. */
function renderElement(element: GrammarElement, stack: string[], afterKeyword = false): string {
  switch (element.$type) {
    case "Keyword":
      return withCardinality(keywordText(element.value ?? ""), element, false);
    case "Assignment": {
      const terminal = element.terminal!;
      if (element.operator === "?=") return withCardinality(renderElement(terminal, stack), element, false);
      const value = renderElement(terminal, stack);
      const prefix = afterKeyword ? "" : `${element.feature}=`;
      return withCardinality(`${prefix}${value}`, element, /[ |]/.test(value) && !value.startsWith("("));
    }
    case "CrossReference":
      return withCardinality(`@${shortType(element.type?.ref?.name ?? "Name")}`, element, false);
    case "RuleCall":
      return withCardinality(renderRuleCall(element.rule!.ref!, stack), element, false);
    case "Group": {
      const parts: string[] = [];
      let previousKeyword = false;
      const siblings = element.elements ?? [];
      for (const child of siblings) {
        let text = renderElement(child, stack, previousKeyword);
        if (child.$type === "Alternatives" && !child.cardinality && siblings.length > 1 && text.includes(" | ")) text = `(${text})`;
        if (text.length > 0) parts.push(text);
        previousKeyword = child.$type === "Keyword" && (!punctuation.has(child.value ?? "") || child.value === ",");
      }
      return withCardinality(parts.join(" "), element, true);
    }
    case "Alternatives": {
      const text = renderAlternatives(element.elements ?? [], stack);
      return withCardinality(text, element, true);
    }
    case "UnorderedGroup": {
      const text = (element.elements ?? []).map((child) => renderElement(child, stack)).join(" & ");
      return withCardinality(text, element, true);
    }
    case "Action":
      return "";
    default:
      throw new Error(`Unsupported grammar element ${element.$type}`);
  }
}

/** Multi-line skeleton for a rule: top-level elements between braces go on their own lines. */
function renderSkeleton(name: string): string {
  const definition = rule(name).definition;
  const top = definition.$type === "Group" ? definition.elements ?? [] : [definition];
  const lines: string[] = [];
  let current = "";
  let depth = 0;
  const flush = () => {
    if (current.trim().length > 0) lines.push(`${"  ".repeat(depth)}${current.trim()}`);
    current = "";
  };
  let previousKeyword = false;
  for (const element of top) {
    let text = renderElement(element, [name], previousKeyword);
    if (element.$type === "Alternatives" && !element.cardinality && top.length > 1 && text.includes(" | ")) text = `(${text})`;
    previousKeyword = element.$type === "Keyword" && (!punctuation.has(element.value ?? "") || element.value === ",");
    if (text.length === 0) continue;
    if (element.$type === "Keyword" && element.value === "{" && !element.cardinality) {
      current += " {";
      flush();
      depth += 1;
      continue;
    }
    if (element.$type === "Keyword" && element.value === "}" && !element.cardinality) {
      flush();
      depth = Math.max(0, depth - 1);
      current = "}";
      continue;
    }
    const lead = firstKeyword(element);
    const leadsLine = element.$type === "Assignment"
      ? element.operator === "+=" && element.cardinality !== undefined
      : lead !== undefined && !punctuation.has(lead);
    if (depth > 0 && (leadsLine || current.length === 0)) {
      flush();
      current = text;
    } else {
      current += ` ${text}`;
    }
  }
  flush();
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Examples: the first declaration of each kind found in examples/*/app.slop
// ---------------------------------------------------------------------------

interface AstNode { $type: string; $cstNode?: { text: string }; declarations?: AstNode[]; modules?: AstNode[] }

/** Examples are shown only when they fit the budget; longer declarations rely on the skeleton. */
const exampleLineLimit = 6;
const exampleByteLimit = 260;

function collectExamples(): Map<string, string> {
  const services = createSlopmissleServices();
  const examples = new Map<string, string>();
  const directories = readdirSync(examplesDirectory, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  for (const directory of directories) {
    let source: string;
    try {
      source = readFileSync(join(examplesDirectory, directory, "app.slop"), "utf8");
    } catch {
      continue;
    }
    const model = services.Slopmissle.parser.LangiumParser.parse(source).value as unknown as AstNode;
    const declarations = [...(model.declarations ?? []), ...(model.modules ?? []).flatMap((module) => module.declarations ?? [])];
    for (const declaration of declarations) {
      const text = declaration.$cstNode?.text.replace(/\r\n/g, "\n");
      if (!text) continue;
      const existing = examples.get(declaration.$type);
      if (existing === undefined || text.length < existing.length) examples.set(declaration.$type, text);
    }
  }
  for (const [kind, text] of examples) {
    if (text.split("\n").length > exampleLineLimit || Buffer.byteLength(text, "utf8") > exampleByteLimit) examples.delete(kind);
  }
  return examples;
}

// ---------------------------------------------------------------------------
// Render-node scalar properties
// ---------------------------------------------------------------------------

interface ScalarProperty { property: string; feature: string; values: string; viaStyle: boolean }

function scalarLabel(scalar: ScalarProperty): string {
  return scalar.property === scalar.feature ? `\`${scalar.property}\`` : `\`${scalar.property}\` (AST \`${scalar.feature}\`)`;
}

function isScalarTerminal(terminal: GrammarElement): boolean {
  if (terminal.$type === "Alternatives") return (terminal.elements ?? []).every((element) => element.$type === "Keyword");
  if (terminal.$type === "Keyword") return true;
  if (terminal.$type === "RuleCall") {
    const target = terminal.rule!.ref!;
    return target.$type === "TerminalRule" || nameLikeRules.has(target.name) || target.dataType !== undefined ||
      terminalDisplay[target.name] !== undefined;
  }
  return false;
}

function collectScalarProperties(element: GrammarElement, out: ScalarProperty[], viaStyle: boolean, nodeKeyword: string, keywordBefore?: string): void {
  if (element.$type === "Assignment") {
    const terminal = element.terminal!;
    if (terminal.$type === "RuleCall" && terminal.rule?.ref?.name === "RenderAppearance") {
      collectScalarProperties(terminal.rule.ref.definition, out, true, nodeKeyword);
      return;
    }
    if (element.operator === "=" && isScalarTerminal(terminal)) {
      const keyword = keywordBefore !== undefined && keywordBefore !== nodeKeyword && !punctuation.has(keywordBefore) ? keywordBefore : undefined;
      out.push({ property: keyword ?? element.feature!, feature: element.feature!, values: renderElement(terminal, ["RenderNode"]), viaStyle });
    }
    return;
  }
  if (element.$type === "Group" || element.$type === "Alternatives" || element.$type === "UnorderedGroup") {
    let previousKeyword: string | undefined;
    for (const child of element.elements ?? []) {
      collectScalarProperties(child, out, viaStyle, nodeKeyword, previousKeyword);
      previousKeyword = child.$type === "Keyword" ? child.value : undefined;
    }
  }
}

// ---------------------------------------------------------------------------
// Operation catalog (type-checked against the frozen contract)
// ---------------------------------------------------------------------------

interface OperationDoc { target: string; payload: string; when: string }

const operationCatalog = {
  createDeclaration: { target: "the app stable id", payload: "{ source }", when: "Add a brand-new top-level declaration; `source` is complete Slopmissle text for exactly one declaration." },
  replaceDeclaration: { target: "declaration", payload: "{ source }", when: "Rewrite one declaration wholesale when no smaller typed operation fits; keep its name and identity." },
  deleteDeclaration: { target: "declaration", payload: "{}", when: "Remove a whole declaration (entity, view, policy, ...)." },
  renameDeclaration: { target: "declaration", payload: "{ name }", when: "Rename a declaration; every name reference is rewritten for you." },
  updateProperty: { target: "declaration", payload: "{ path, value }", when: "Change one scalar property of a declaration (e.g. a view `title`). Logical values, no source quotes." },
  connectDeclarations: { target: "declaration", payload: "{ property, value }", when: "Append a name reference to a list property (policy `authorizes`, role `grants`, persistence `stores`, navigation `views`)." },
  disconnectDeclarations: { target: "declaration", payload: "{ property, value }", when: "Remove one name reference from a list property." },
  addField: { target: "entity, object type, or component", payload: "{ name, type }", when: "Add a field/prop without rewriting the declaration. `type` is a type expression such as `optional<string>`." },
  bindQuery: { target: "view or serverState", payload: "{ property, value }", when: "Bind data from a query (view `data`, server state `query`)." },
  bindAction: { target: "button or form node", payload: "{ value, label? }", when: "Make a button/form dispatch an action (zero-input actions only for bare `dispatches`)." },
  moveToSlot: { target: "UI node", payload: "{ slot?, beforeStableId? }", when: "Move a node into a named slot of an instance, or before a sibling." },
  wrapLayout: { target: "UI node", payload: "{ layout }", when: "Wrap a node in a new container (`stack vertical`, `stack horizontal`, `grid columns N`, `scroll vertical`)." },
  changeVariant: { target: "UI node or instance", payload: "{ value }", when: "Switch the `style \"variant\"` string (or an instance `variant`)." },
  applyDesignToken: { target: "UI node or gesture", payload: "{ token }", when: "Reference an existing designToken by its authored name." },
  setVisibilityPermission: { target: "view, navigation, or component", payload: "{ value }", when: "Gate a page/route behind a capability or permission (`requires`)." },
  addStateBoundary: { target: "repeat node", payload: "{ state, label? }", when: "Add a `loading`, `empty`, or `error` branch to a repeat." },
  extractComponent: { target: "UI node", payload: "{ name, identity? }", when: "Lift a subtree into a new reusable component and replace it with an `instance`." },
  createDeploymentBinding: { target: "deployment", payload: "{ property, value }", when: "Bind an adapter/integration inside a deployment declaration." },
  setRenderProperty: { target: "UI node", payload: "{ property, value? }", when: "Set (or clear when `value` is omitted) one scalar property of a UI node: `emphasis`, `tone`, `density`, `style`, `gap`, `padding`, `align`, `direction`, `columns`, `text`, `label`, `format`, ... Never replaceDeclaration for this." },
  insertRenderNode: { target: "component or view (or a container node)", payload: "{ parentStableId?, index?, source }", when: "Insert a new UI node; `source` is one complete render node with a fresh identity." },
  deleteRenderNode: { target: "UI node", payload: "{}", when: "Remove one UI node (and its children)." },
  reorderRenderNode: { target: "UI node", payload: "{ index }", when: "Move a node among its siblings (0-based index)." },
} satisfies Record<SemanticEditKind, OperationDoc>;

// ---------------------------------------------------------------------------
// Guide assembly
// ---------------------------------------------------------------------------

interface GuidePart { order: number; markdown: string }

/** Every member of the grammar's `Declaration` union with its leading keyword. */
export function declarationKeywords(): { rule: string; keyword: string }[] {
  return alternativeRuleNames("Declaration").map((ruleName) => ({ rule: ruleName, keyword: firstKeyword(rule(ruleName).definition) ?? ruleName }));
}

/** Every member of the grammar's `RenderNode` union with its leading keyword. */
export function renderNodeKeywords(): { rule: string; keyword: string }[] {
  return alternativeRuleNames("RenderNode").map((ruleName) => ({ rule: ruleName, keyword: firstKeyword(rule(ruleName).definition) ?? ruleName }));
}

function declarationReference(): string {
  const examples = collectExamples();
  const lines = [
    "## Declaration reference (generated from the grammar)",
    "",
    "Skeleton notation: `\"string\"` quoted literal, `int` integer, `Name` identifier, `@X` name reference to an existing X declaration, `<X>` nested rule, `a|b` allowed values, `x?` optional, `x*` zero or more, `x+` one or more, `(...)` grouping, `'('` a literal parenthesis. `feature=` names the AST property when the syntax has no keyword. A compact real example follows the skeleton where one fits.",
    "",
  ];
  for (const { rule: ruleName, keyword } of declarationKeywords()) {
    lines.push(`### \`${keyword}\``, "", "```text", renderSkeleton(ruleName), "```");
    const example = examples.get(ruleName);
    if (example) lines.push("", "```slopmissle", example, "```");
    lines.push("");
  }
  return lines.join("\n");
}

function renderNodeReference(): string {
  const appearance: ScalarProperty[] = [];
  collectScalarProperties(rule("RenderAppearance").definition, appearance, true, "style");
  const lines = [
    "## UI render nodes (generated from the grammar)",
    "",
    "Render nodes live inside `component` and `view` bodies. Every node accepts an optional `identity \"string\"` (its stable id).",
    "",
    "### `style` appearance (shared by every node whose skeleton has `style <RenderAppearance>`)",
    "",
    "```text",
    `style ${renderElement(rule("RenderAppearance").definition, ["RenderAppearance"], true)}`,
    "```",
    "",
    "Properties marked *via style* are written after `style \"variant\"`, e.g. `text \"Title\" identity \"ui.x\" style \"title\" emphasis high`. Writing `emphasis`, `tone`, or `density` without a preceding `style \"...\"` is a parse error.",
    "",
    ...appearance.map((scalar) => `- ${scalarLabel(scalar)}: ${scalar.values} *(via style)*`),
    "",
  ];
  for (const { rule: ruleName, keyword } of renderNodeKeywords()) {
    const definition = rule(ruleName).definition;
    const scalars: ScalarProperty[] = [];
    collectScalarProperties(definition, scalars, false, keyword);
    lines.push(`### \`${keyword}\``, "", "```text", renderSkeleton(ruleName), "```", "");
    const own = scalars.filter((scalar) => !scalar.viaStyle && scalar.property !== "identity");
    const styled = scalars.some((scalar) => scalar.viaStyle);
    if (own.length > 0 || styled) {
      lines.push(`Scalar properties: ${[...own.map((scalar) => `${scalarLabel(scalar)} ${scalar.values}`), ...(styled ? ["`style` appearance (above)"] : [])].join("; ")}`, "");
    }
  }
  return lines.join("\n");
}

function operationCatalogReference(): string {
  const lines = [
    "## Semantic operation catalog (generated from the contract)",
    "",
    "Every operation is `{ kind, targetStableId, payload }`; `targetStableId` is a stable identity from editor context. Payload fields not listed for a kind are omitted or null.",
    "",
    "| kind | target | payload | when to use |",
    "| --- | --- | --- | --- |",
  ];
  for (const kind of semanticEditKinds) {
    const doc: OperationDoc = operationCatalog[kind];
    lines.push(`| \`${kind}\` | ${doc.target} | \`${doc.payload}\` | ${doc.when} |`);
  }
  lines.push("");
  return lines.join("\n");
}

function handwrittenParts(): GuidePart[] {
  return readdirSync(guideSectionsDirectory)
    .filter((name) => /^\d+-.*\.md$/.test(name))
    .sort()
    .map((name) => ({
      order: Number.parseInt(name, 10),
      markdown: readFileSync(join(guideSectionsDirectory, name), "utf8").replace(/\r\n/g, "\n").trimEnd(),
    }));
}

export function generateAiGuide(): string {
  const parts: GuidePart[] = [
    { order: 0, markdown: "# Slopmissle language guide for semantic edit planning\n\n<!-- GENERATED by scripts/generate-ai-guide.ts from the Langium grammar, examples/*/app.slop, packages/dsl/src/semantic-edits.ts, and apps/grammar-graph/ai-guide-sections/. Do not edit by hand; run `pnpm ai-guide:generate`. -->" },
    { order: 200, markdown: declarationReference().trimEnd() },
    { order: 300, markdown: renderNodeReference().trimEnd() },
    { order: 500, markdown: operationCatalogReference().trimEnd() },
    ...handwrittenParts(),
  ];
  parts.sort((left, right) => left.order - right.order);
  return `${parts.map((part) => part.markdown).join("\n\n")}\n`;
}

export function writeAiGuide(path = generatedGuidePath): string {
  const guide = generateAiGuide();
  writeFileSync(path, guide, "utf8");
  return guide;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const guide = writeAiGuide();
  const bytes = Buffer.byteLength(guide, "utf8");
  console.log(`Wrote ${generatedGuidePath} (${bytes} bytes, ceiling ${guideSizeCeilingBytes})`);
  if (bytes > guideSizeCeilingBytes) {
    console.error("Generated guide exceeds the size ceiling.");
    process.exit(1);
  }
}
