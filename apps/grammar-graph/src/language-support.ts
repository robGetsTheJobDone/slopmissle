/**
 * Monaco language features computed from the WorkspaceModel: completion,
 * hover, definition, references, and diagnostics markers. Pure; no Monaco
 * import so the logic is unit-testable and the editor panel stays thin.
 */
import type { WorkspaceDeclaration, WorkspaceModel, WorkspaceSpan } from "@slopmissle/dsl";
import type { CompileDiagnostic } from "./compiler-protocol.js";

export const languageKeywords = [
  "app", "entity", "type", "query", "mutation", "action", "component", "view", "designToken", "designSystem", "identity", "role",
  "permission", "operation", "policy", "deployment", "target", "navigation", "shellLayout", "persistence", "stack", "grid", "scroll",
  "text", "button", "repeat", "when", "form", "field", "instance", "slot", "style", "emphasis", "tone", "density", "gap", "padding",
];

export interface CompletionSuggestion { label: string; insertText: string; kind: "keyword" | "declaration"; detail?: string | undefined }

export function completionSuggestions(model: WorkspaceModel): CompletionSuggestion[] {
  return [
    ...languageKeywords.map((keyword) => ({ label: keyword, insertText: keyword, kind: "keyword" as const })),
    ...model.declarations.map((declaration) => ({ label: declaration.name, insertText: declaration.name, kind: "declaration" as const, detail: `${declaration.kind} · ${declaration.stableId}` })),
  ];
}

function contains(span: WorkspaceSpan, offset: number): boolean {
  return offset >= span.start && offset <= span.end;
}

/** Declaration named at the offset: its own name, or the target of a reference under the cursor. */
export function declarationAt(model: WorkspaceModel, offset: number): WorkspaceDeclaration | undefined {
  const byName = model.declarations.find((declaration) => contains(declaration.nameSpan, offset));
  if (byName) return byName;
  const reference = model.references.find((candidate) => contains(candidate.span, offset));
  return reference ? model.declarations.find((declaration) => declaration.id === reference.to) : undefined;
}

export interface HoverInfo { title: string; detail: string }

export function hoverAt(model: WorkspaceModel, offset: number): HoverInfo | undefined {
  const declaration = declarationAt(model, offset);
  if (!declaration) return undefined;
  const properties = Object.entries(declaration.properties).slice(0, 6).map(([key, value]) => `${key}: ${Array.isArray(value) ? value.join(", ") : String(value)}`);
  return {
    title: `**${declaration.extern ? "extern " : ""}${declaration.kind} ${declaration.name}**`,
    detail: [`Stable ID: \`${declaration.stableId}\``, `Line ${declaration.span.line} · ${declaration.category}`, ...properties].join("  \n"),
  };
}

export function definitionAt(model: WorkspaceModel, offset: number): WorkspaceSpan | undefined {
  return declarationAt(model, offset)?.nameSpan;
}

/** The declaration's name span followed by every reference span pointing at it. */
export function referencesAt(model: WorkspaceModel, offset: number): WorkspaceSpan[] {
  const declaration = declarationAt(model, offset);
  if (!declaration) return [];
  return [declaration.nameSpan, ...model.references.filter((reference) => reference.to === declaration.id).map((reference) => reference.span)];
}

export interface DiagnosticMarker { message: string; startLineNumber: number; startColumn: number; endLineNumber: number; endColumn: number }

export function diagnosticMarkers(diagnostics: readonly CompileDiagnostic[]): DiagnosticMarker[] {
  return diagnostics.map((diagnostic) => ({
    message: `${diagnostic.code}: ${diagnostic.message}`,
    startLineNumber: diagnostic.line ?? 1,
    startColumn: diagnostic.column ?? 1,
    endLineNumber: diagnostic.line ?? 1,
    endColumn: (diagnostic.column ?? 1) + 1,
  }));
}

export function formatSource(lines: readonly string[]): string {
  return `${lines.map((line) => line.replace(/\s+$/, "")).join("\n").trimEnd()}\n`;
}
