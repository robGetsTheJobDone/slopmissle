/**
 * Internal: parses a `.slop` source once and derives the studio workspace model
 * from the Langium AST/CST, keeping the AST/CST handles around for the
 * semantic-edit engine. Not part of the public package surface.
 */
import {
  AstUtils,
  CstUtils,
  isReference,
  GrammarUtils,
  type AstNode,
  type CstNode,
  type LeafCstNode,
  type Reference,
} from "langium";
import { isDeploymentDeclaration, isIdentityDeclaration, isNavigationDeclaration, isRenderNode, isRoleDeclaration, type Model } from "./generated/ast.js";
import { createSlopmissleServices } from "./slopmissle-module.js";
import { renderSlopmissleType } from "./slopmissle-lsp.js";
import { buildTargetProfiles, slug } from "./build-targets.js";
import type {
  WorkspaceCategory,
  WorkspaceDeclaration,
  DiagnosticFix,
  WorkspaceDiagnostic,
  WorkspaceModel,
  WorkspacePrincipal,
  WorkspaceReference,
  WorkspaceRoute,
  WorkspaceRole,
  WorkspaceSpan,
  WorkspaceTarget,
  WorkspaceTargetBinding,
  WorkspaceUiNode,
} from "./workspace-model.js";

export const workspaceServices = createSlopmissleServices();
const reflection = workspaceServices.shared.AstReflection;

export interface AnalyzedUiNode {
  node: WorkspaceUiNode;
  ast: AstNode;
  owner: AnalyzedDeclaration;
  parent: AnalyzedUiNode | undefined;
  /** AST node whose `containerProperty` array holds this node (declaration, render node, or slot fill). */
  containerAst: AstNode;
  containerProperty: string;
  index: number;
  siblings: AstNode[];
}

export interface AnalyzedDeclaration {
  node: WorkspaceDeclaration;
  ast: AstNode;
  /** Every UI node of the declaration in document order (roots first, depth-first). */
  ui: AnalyzedUiNode[];
}

export interface WorkspaceAnalysis {
  source: string;
  model: WorkspaceModel;
  ast: Model;
  /** Declarations in document order, including build targets. */
  declarations: AnalyzedDeclaration[];
  /** Lexer + parser error messages (multiset) for BROKEN_SOURCE comparison. */
  errorMessages: string[];
}

type ScalarValue = string | number | boolean;

export function leavesOf(cst: CstNode): LeafCstNode[] {
  return CstUtils.flattenCst(cst).filter((leaf) => !leaf.hidden).toArray();
}

export function spanOf(cst: CstNode): WorkspaceSpan {
  return {
    start: cst.offset,
    end: cst.end,
    line: cst.range.start.line + 1,
    column: cst.range.start.character + 1,
  };
}

const dataKinds = new Set(["type", "trait", "entity", "relation", "persistence", "searchIndex", "vectorIndex", "asset", "blobStore", "keyValueStore"]);
const behaviorKinds = new Set(["query", "mutation", "action", "subscription", "transaction", "event", "effect", "workflow", "schedule", "job", "function", "predicate", "handler", "invariant", "process", "saga"]);
const interfaceKinds = new Set(["component", "view", "shellLayout", "layout", "navigation", "designToken", "designAsset", "designSystem", "designStyle", "localState", "derivedState", "sessionState", "serverState"]);
const securityKinds = new Set(["identity", "role", "capability", "policy", "authentication", "relationship", "permission", "operation", "authorization", "audit", "classification", "consent"]);

export function categoryFor(kind: string): WorkspaceCategory {
  if (kind === "app") return "application";
  if (dataKinds.has(kind)) return "data";
  if (behaviorKinds.has(kind)) return "behavior";
  if (interfaceKinds.has(kind)) return "interface";
  if (securityKinds.has(kind)) return "security";
  return "runtime";
}

/** Compiler-compatible derived id prefix: `DesignTokenDeclaration` → `design-token`, `BuildTarget` → `target`. */
export function derivedKindPrefix(ast: AstNode): string {
  if (ast.$type === "BuildTarget") return "target";
  return slug(ast.$type.replace(/Declaration$/, ""));
}

function isPrimitive(value: unknown): value is ScalarValue {
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean";
}

function isAstNode(value: unknown): value is AstNode {
  return typeof value === "object" && value !== null && typeof (value as AstNode).$type === "string";
}

function declarationKeyword(cst: CstNode, ast: AstNode): { kind: string; extern: boolean } {
  const leaves = leavesOf(cst);
  const first = leaves[0];
  if (first?.text === "extern") {
    return { kind: leaves[1]?.text ?? slug(ast.$type), extern: true };
  }
  return { kind: first?.text ?? slug(ast.$type), extern: false };
}

function declarationProperties(ast: AstNode): WorkspaceDeclaration["properties"] {
  const properties: WorkspaceDeclaration["properties"] = {};
  for (const [key, value] of Object.entries(ast)) {
    if (key.startsWith("$") || key === "name" || key === "identity") continue;
    if (isPrimitive(value)) properties[key] = value;
    else if (isReference(value)) properties[key] = value.$refText;
    else if (Array.isArray(value) && value.length > 0) {
      if (value.every(isPrimitive)) properties[key] = value.map(String);
      else if (value.every(isReference)) properties[key] = value.map((item: Reference) => item.$refText);
    }
  }
  return properties;
}

function uiProperties(ast: AstNode): WorkspaceUiNode["properties"] {
  const properties: WorkspaceUiNode["properties"] = {};
  for (const [key, value] of Object.entries(ast)) {
    if (key.startsWith("$") || key === "identity") continue;
    const name = key === "value" && ast.$type === "TextRenderNode" ? "text" : key;
    if (key === "appearance" && isAstNode(value)) {
      const appearance = value as AstNode & Record<string, unknown>;
      if (typeof appearance.variant === "string") properties.style = appearance.variant;
      for (const property of ["tone", "emphasis", "density"]) {
        if (typeof appearance[property] === "string") properties[property] = appearance[property] as string;
      }
      continue;
    }
    if (isPrimitive(value)) properties[name] = value;
    else if (isReference(value)) properties[name] = value.$refText;
    else if (Array.isArray(value)) {
      if (value.length > 0 && value.every(isPrimitive)) properties[name] = value.map(String).join(", ");
    } else if (isAstNode(value) && !isRenderNode(value) && value.$cstNode) {
      properties[name] = value.$cstNode.text;
    }
  }
  return properties;
}

interface ChildGroup {
  containerAst: AstNode;
  property: string;
  pathPrefix: string;
  items: AstNode[];
}

function childGroups(ast: AstNode, path: string): ChildGroup[] {
  const groups: ChildGroup[] = [];
  for (const [key, value] of Object.entries(ast)) {
    if (key.startsWith("$") || !Array.isArray(value) || value.length === 0) continue;
    if (value.every(isRenderNode)) {
      groups.push({ containerAst: ast, property: key, pathPrefix: `${path}.${key}`, items: value });
    } else if (key === "slotFills") {
      value.forEach((fill: unknown, index: number) => {
        if (!isAstNode(fill)) return;
        const children = (fill as AstNode & { children?: unknown }).children;
        if (Array.isArray(children) && children.length > 0 && children.every(isRenderNode)) {
          groups.push({ containerAst: fill, property: "children", pathPrefix: `${path}.slotFills.${index}.children`, items: children });
        }
      });
    }
  }
  return groups;
}

function walkRenderNode(
  owner: AnalyzedDeclaration,
  ast: AstNode,
  path: string,
  parent: AnalyzedUiNode | undefined,
  group: { containerAst: AstNode; property: string; items: AstNode[] },
  index: number,
): WorkspaceUiNode {
  const cst = ast.$cstNode!;
  const identity = (ast as AstNode & { identity?: unknown }).identity;
  const node: WorkspaceUiNode = {
    stableId: typeof identity === "string" ? identity : `${owner.node.stableId}#${path}`,
    kind: leavesOf(cst)[0]?.text ?? slug(ast.$type.replace(/RenderNode$/, "")),
    path,
    span: spanOf(cst),
    properties: uiProperties(ast),
    children: [],
  };
  const analyzed: AnalyzedUiNode = {
    node,
    ast,
    owner,
    parent,
    containerAst: group.containerAst,
    containerProperty: group.property,
    index,
    siblings: group.items,
  };
  owner.ui.push(analyzed);
  const children = childGroups(ast, path)
    .flatMap((childGroup) => childGroup.items.map((item, itemIndex) => ({ item, group: childGroup, itemIndex })))
    .filter((entry) => entry.item.$cstNode)
    .sort((left, right) => left.item.$cstNode!.offset - right.item.$cstNode!.offset);
  node.children = children.map((entry) =>
    walkRenderNode(owner, entry.item, `${entry.group.pathPrefix}.${entry.itemIndex}`, analyzed, entry.group, entry.itemIndex));
  return node;
}

function analyzeDeclaration(ast: AstNode): AnalyzedDeclaration | undefined {
  const record = ast as AstNode & { name?: unknown; identity?: unknown; renderTree?: unknown };
  const cst = ast.$cstNode;
  if (!cst || typeof record.name !== "string") return undefined;
  const { kind, extern } = declarationKeyword(cst, ast);
  const nameNode = GrammarUtils.findNodeForProperty(cst, "name");
  const identityNode = GrammarUtils.findNodeForProperty(cst, "identity");
  const hasAuthoredIdentity = typeof record.identity === "string";
  const declaration: WorkspaceDeclaration = {
    id: `${kind}:${record.name}`,
    stableId: hasAuthoredIdentity ? (record.identity as string) : `${derivedKindPrefix(ast)}.${slug(record.name)}`,
    hasAuthoredIdentity,
    name: record.name,
    kind,
    category: categoryFor(kind),
    extern,
    span: spanOf(cst),
    nameSpan: nameNode ? spanOf(nameNode) : spanOf(cst),
    ...(identityNode && hasAuthoredIdentity ? { identitySpan: spanOf(identityNode) } : {}),
    source: cst.text,
    properties: declarationProperties(ast),
    ui: [],
  };
  const analyzed: AnalyzedDeclaration = { node: declaration, ast, ui: [] };
  if (Array.isArray(record.renderTree)) {
    const roots = record.renderTree.filter((item): item is AstNode => isRenderNode(item) && Boolean(item.$cstNode));
    declaration.ui = roots.map((root, index) =>
      walkRenderNode(analyzed, root, `renderTree.${index}`, undefined, { containerAst: ast, property: "renderTree", items: record.renderTree as AstNode[] }, index));
  }
  return analyzed;
}

function collectReferences(
  declaration: AnalyzedDeclaration,
  byName: Map<string, AnalyzedDeclaration[]>,
): WorkspaceReference[] {
  const references: WorkspaceReference[] = [];
  const nodes = [declaration.ast, ...AstUtils.streamAllContents(declaration.ast)];
  for (const container of nodes) {
    for (const [property, value] of Object.entries(container)) {
      if (property.startsWith("$")) continue;
      const candidates: Reference[] = isReference(value) ? [value] : Array.isArray(value) ? value.filter(isReference) : [];
      for (const reference of candidates) {
        if (!reference.$refNode) continue;
        let referenceType: string | undefined;
        try {
          referenceType = reflection.getReferenceType({ container, property, reference });
        } catch {
          referenceType = undefined;
        }
        const matches = byName.get(reference.$refText) ?? [];
        const target = matches.find((candidate) => !referenceType || reflection.isSubtype(candidate.ast.$type, referenceType)) ?? matches[0];
        if (!target || target === declaration) continue;
        references.push({
          from: declaration.node.id,
          to: target.node.id,
          kind: property,
          span: spanOf(reference.$refNode),
        });
      }
    }
  }
  return references;
}

const environmentKeyPattern = /^[A-Z][A-Z0-9_]*$/;

function environmentKeysOf(declaration: AnalyzedDeclaration | undefined): string[] {
  if (!declaration) return [];
  const keys: string[] = [];
  for (const [key, value] of Object.entries(declaration.ast)) {
    if (key.startsWith("$") || key === "name" || key === "identity") continue;
    if (typeof value === "string" && environmentKeyPattern.test(value)) keys.push(value);
  }
  return keys;
}

function deploymentBindings(
  deployment: AnalyzedDeclaration | undefined,
  byName: Map<string, AnalyzedDeclaration[]>,
): WorkspaceTargetBinding[] {
  if (!deployment) return [];
  const bindings: WorkspaceTargetBinding[] = [];
  for (const [key, value] of Object.entries(deployment.ast)) {
    if (key.startsWith("$") || !Array.isArray(value) || !/[bB]indings$/.test(key)) continue;
    const kind = key === "bindings" ? "integration" : key.replace(/Bindings$/, "");
    for (const binding of value) {
      if (!isAstNode(binding)) continue;
      const record = binding as AstNode & Record<string, unknown>;
      const referenceEntry = Object.entries(record).find(([property, item]) => !property.startsWith("$") && isReference(item));
      if (!referenceEntry) continue;
      const reference = referenceEntry[1] as Reference;
      let referenceType: string | undefined;
      try {
        referenceType = reflection.getReferenceType({ container: binding, property: referenceEntry[0], reference });
      } catch {
        referenceType = undefined;
      }
      const matches = byName.get(reference.$refText) ?? [];
      const adapter = matches.find((candidate) => !referenceType || reflection.isSubtype(candidate.ast.$type, referenceType)) ?? matches[0];
      const environmentKeys = typeof record.configurationKey === "string"
        ? [record.configurationKey]
        : environmentKeysOf(adapter);
      bindings.push({ kind, adapterId: adapter?.node.id ?? reference.$refText, environmentKeys });
    }
  }
  return bindings;
}

/**
 * The grammar has ~550 keywords, so an everyday word like `status` or `label`
 * can collide with one in a position that wanted a name. The raw Chevrotain
 * message ("Expecting token of type '}' but found `status`") points at the
 * right place but says nothing about the way out, which is backticks.
 *
 * Two positions qualify, and nothing else: the parser explicitly asked for an
 * identifier, or the keyword is immediately followed by `:`, which is how
 * every field, parameter and property is declared. A cascading error also
 * lands on a keyword token (a missing brace reported against the next
 * `entity`), and suggesting backticks there would send the author the wrong
 * way entirely.
 *
 * The repair is exact - wrap the token in backticks, which the ESCAPED_ID
 * terminal accepts anywhere a name is legal - so it ships as an edit the
 * studio can apply rather than as advice the author has to act on.
 */
function reservedWordRepair(
  source: string,
  message: string,
  token: { image?: string; tokenType?: { name?: string }; startOffset?: number; endOffset?: number },
): { hint: string; fix?: DiagnosticFix } {
  const none = { hint: "" };
  const image = token.image;
  const type = token.tokenType?.name;
  if (typeof image !== "string" || !/^[A-Za-z][A-Za-z0-9_]*$/.test(image)) return none;
  // An identifier-shaped token that is not an identifier token is a keyword.
  if (type === undefined || type === "ID" || type === "ESCAPED_ID") return none;
  if (type !== image) return none;

  const wantedAName = message.includes("[ID]") || message.includes("[ESCAPED_ID]");
  const start = token.startOffset;
  const end = token.endOffset;
  const followedByColon = typeof end === "number" && /^\s*:/.test(source.slice(end + 1, end + 8));
  if (!wantedAName && !followedByColon) return none;

  const hint = ` \`${image}\` is a reserved word. To use it as a name, write it in backticks: \`${image}\`.`;
  if (typeof start !== "number" || typeof end !== "number") return { hint };
  return {
    hint,
    fix: {
      label: `Wrap \`${image}\` in backticks`,
      // Chevrotain's endOffset is inclusive; a slice end is not.
      edits: [{ start, end: end + 1, text: `\`${image}\`` }],
    },
  };
}

function syntaxDiagnostics(source: string, result: ReturnType<typeof workspaceServices.Slopmissle.parser.LangiumParser.parse>): WorkspaceDiagnostic[] {
  const parserLocation = (error: (typeof result.parserErrors)[number]): { line: number; column: number } => {
    const line = error.token.startLine;
    const column = error.token.startColumn;
    if (typeof line === "number" && typeof column === "number" && Number.isFinite(line) && Number.isFinite(column)) return { line, column };
    const lines = source.split(/\r\n|\r|\n/);
    return { line: lines.length, column: (lines.at(-1)?.length ?? 0) + 1 };
  };
  return [
    ...result.lexerErrors.map((error): WorkspaceDiagnostic => ({
      code: "LEXER_ERROR",
      message: error.message,
      ...(typeof error.line === "number" ? { line: error.line } : {}),
      ...(typeof error.column === "number" ? { column: error.column } : {}),
    })),
    // Only the first parser error is trustworthy. Everything after it is the
    // parser resynchronising, so a repair offered there would edit source the
    // author never got wrong.
    ...result.parserErrors.map((error, index): WorkspaceDiagnostic => {
      const repair = index === 0
        ? reservedWordRepair(source, error.message, error.token)
        : { hint: "" };
      return {
        code: "PARSER_ERROR",
        message: error.message + repair.hint,
        ...parserLocation(error),
        ...(repair.fix ? { fix: repair.fix } : {}),
      };
    }),
  ];
}

export function analyzeWorkspace(source: string): WorkspaceAnalysis {
  const result = workspaceServices.Slopmissle.parser.LangiumParser.parse<Model>(source);
  const ast = result.value;
  const diagnostics = syntaxDiagnostics(source, result);

  const candidates: AstNode[] = [
    ...(Array.isArray(ast.declarations) ? ast.declarations : []),
    ...(Array.isArray(ast.modules) ? ast.modules.flatMap((module) => Array.isArray(module.declarations) ? module.declarations : []) : []),
    ...(Array.isArray(ast.targets) ? ast.targets : []),
  ];
  const declarations = candidates
    .map(analyzeDeclaration)
    .filter((declaration): declaration is AnalyzedDeclaration => declaration !== undefined)
    .sort((left, right) => left.node.span.start - right.node.span.start);

  const byName = new Map<string, AnalyzedDeclaration[]>();
  for (const declaration of declarations) {
    byName.set(declaration.node.name, [...(byName.get(declaration.node.name) ?? []), declaration]);
  }
  const references = declarations.flatMap((declaration) => collectReferences(declaration, byName));
  const routes: WorkspaceRoute[] = declarations.flatMap((declaration) => {
    if (!isNavigationDeclaration(declaration.ast)) return [];
    const navigation = declaration.ast;
    return navigation.routes.map((route) => {
      const view = (byName.get(route.view.$refText) ?? []).find((candidate) => candidate.node.kind === "view");
      return {
        name: route.name,
        path: route.path,
        viewName: route.view.$refText,
        ...(view ? { viewId: view.node.stableId } : {}),
        navigationId: declaration.node.stableId,
        start: route.name === navigation.startRoute,
        ...(route.label ? { label: route.label } : {}),
        ...(route.requiredCapability ? { requiredCapability: route.requiredCapability.$refText } : {}),
        tab: route.tab,
      };
    });
  });

  const profiles = buildTargetProfiles({
    declarations: Array.isArray(ast.declarations) ? ast.declarations : [],
    targets: Array.isArray(ast.targets) ? ast.targets : [],
  }).targets;
  const targets: WorkspaceTarget[] = (Array.isArray(ast.targets) ? ast.targets : []).flatMap((target, index) => {
    const profile = profiles[index];
    const analyzed = declarations.find((declaration) => declaration.ast === target);
    if (!profile || !analyzed) return [];
    const deploymentName = target.deployment?.$refText;
    const deployment = deploymentName
      ? (byName.get(deploymentName) ?? []).find((candidate) => isDeploymentDeclaration(candidate.ast))
      : undefined;
    const environment = deployment ? (deployment.ast as AstNode & { environment?: unknown }).environment : undefined;
    return [{
      ...profile,
      id: analyzed.node.id,
      stableId: analyzed.node.stableId,
      ...(typeof environment === "string" ? { environment } : {}),
      bindings: deploymentBindings(deployment, byName),
    }];
  });

  const roles: WorkspaceRole[] = declarations.flatMap((declaration) => {
    if (!isRoleDeclaration(declaration.ast)) return [];
    return [{
      id: declaration.node.id,
      stableId: declaration.node.stableId,
      name: declaration.node.name,
      grants: declaration.ast.capabilities.map((capability) => capability.$refText),
    }];
  });
  const principals: WorkspacePrincipal[] = declarations.flatMap((declaration) => {
    if (!isIdentityDeclaration(declaration.ast)) return [];
    return [{
      id: declaration.node.id,
      name: declaration.node.name,
      claims: declaration.ast.claims.map((claim) => ({
        name: claim.name,
        type: renderSlopmissleType(claim.valueType) ?? "unknown",
        many: claim.many,
      })),
    }];
  });

  const model: WorkspaceModel = {
    app: typeof ast.name === "string"
      ? { name: ast.name, stableId: typeof ast.identity === "string" ? ast.identity : `app.${slug(ast.name)}` }
      : undefined,
    declarations: declarations.map((declaration) => declaration.node),
    references,
    routes,
    targets,
    roles,
    principals,
    diagnostics,
  };
  return {
    source,
    model,
    ast,
    declarations,
    errorMessages: diagnostics.map((diagnostic) => diagnostic.message),
  };
}
