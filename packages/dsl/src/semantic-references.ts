import { AstUtils, GrammarUtils, isReference, type AstNode, type Reference } from "langium";
import { createSlopmissleServices } from "./slopmissle-module.js";

export interface SemanticReferenceSpan {
  start: number;
  end: number;
}

export interface SemanticRenameTarget {
  name: string;
  declarationOffset: number;
}

const semanticServices = createSlopmissleServices();

/**
 * Returns the declaration-name and grammar cross-reference spans that resolve
 * to one declaration kind. Plain identifiers in expressions, field names,
 * aliases, comments, and literals are intentionally absent.
 */
export function semanticRenameReferenceSpans(source: string, target: SemanticRenameTarget): SemanticReferenceSpan[] {
  const parsed = semanticServices.Slopmissle.parser.LangiumParser.parse<AstNode>(source);
  const root = parsed.value;
  const nodes = [root, ...AstUtils.streamAllContents(root)];
  const declaration = nodes.find((candidate) => {
    const record = candidate as AstNode & { name?: unknown };
    return record.name === target.name && candidate.$cstNode?.offset === target.declarationOffset;
  });
  if (!declaration?.$cstNode) return [];
  const declarationName = GrammarUtils.findNodeForProperty(declaration.$cstNode, "name");
  if (!declarationName) return [];

  const spans: SemanticReferenceSpan[] = [{ start: declarationName.offset, end: declarationName.end }];
  const reflection = semanticServices.shared.AstReflection;
  const model = root as AstNode & {
    imports: Array<{ module: string }>;
    declarations: AstNode[];
    modules: Array<AstNode & { name: string; imports: Array<{ module: string }>; declarations: AstNode[] }>;
  };
  const appScope = {
    owner: "app",
    imports: new Set(model.imports.map((item) => item.module)),
  };
  const moduleScopes = new Map<AstNode, { owner: string; imports: Set<string> }>(model.modules.map((module) => [module, {
      owner: module.name,
      imports: new Set(module.imports.map((item) => item.module)),
    }] as const));
  const declarations = [
    ...model.declarations.map((node) => ({ node, owner: "app" })),
    ...model.modules.flatMap((module) => module.declarations.map((node) => ({ node, owner: module.name }))),
  ];
  const scopeFor = (node: AstNode) => {
    let cursor: AstNode | undefined = node;
    while (cursor) {
      const moduleScope = moduleScopes.get(cursor);
      if (moduleScope) return moduleScope;
      cursor = cursor.$container;
    }
    return appScope;
  };
  for (const container of nodes) {
    for (const [property, value] of Object.entries(container)) {
      if (property.startsWith("$")) continue;
      const references: Reference[] = isReference(value)
        ? [value]
        : Array.isArray(value) ? value.filter(isReference) : [];
      for (const reference of references) {
        if (reference.$refText !== target.name || !reference.$refNode) continue;
        const referenceType = reflection.getReferenceType({ container, property, reference });
        if (!reflection.isSubtype(declaration.$type, referenceType)) continue;
        const scope = scopeFor(container);
        const candidates = declarations.filter((candidate) => {
          const record = candidate.node as AstNode & { name?: unknown };
          return record.name === reference.$refText && reflection.isSubtype(candidate.node.$type, referenceType);
        });
        const local = candidates.find((candidate) => candidate.owner === scope.owner);
        const imported = candidates.filter((candidate) => candidate.owner !== "app" && scope.imports.has(candidate.owner));
        const resolved = local ?? (imported.length === 1 ? imported[0] : undefined);
        if (resolved?.node !== declaration) continue;
        spans.push({ start: reference.$refNode.offset, end: reference.$refNode.end });
      }
    }
  }
  return spans;
}
