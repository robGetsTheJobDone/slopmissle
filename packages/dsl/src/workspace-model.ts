 /**
 * Workspace model: the studio-facing semantic view of a `.slop` source file.
 *
 * This is the single contract the studio consumes. It is derived from the
 * Langium AST/CST so the editor never re-parses source itself.
 *
 * CONTRACT — implemented in this file. Types are frozen for parallel work;
 * extend with optional fields only.
 */
import type { BuildTargetProfile } from "./index.js";
import { analyzeWorkspace } from "./workspace-ast.js";

export type WorkspaceCategory = "application" | "data" | "behavior" | "interface" | "security" | "runtime";

export interface WorkspaceSpan {
  /** Absolute character offset (inclusive). */
  start: number;
  /** Absolute character offset (exclusive). */
  end: number;
  /** 1-based. */
  line: number;
  /** 1-based. */
  column: number;
}

export interface WorkspaceUiNode {
  /** Authored `identity "..."` or a deterministic derived id (`<declStableId>#<path>`). */
  stableId: string;
  /** Render primitive kind: stack, grid, text, button, repeat, when, slot, instance, form, field, asset, scroll... */
  kind: string;
  /** Dot path from owning declaration's render tree root, e.g. `renderTree.0.children.2`. */
  path: string;
  span: WorkspaceSpan;
  /** Scalar properties present on the node (direction, gap, style, variant, emphasis, text...). */
  properties: Record<string, string | number | boolean>;
  children: WorkspaceUiNode[];
}

export interface WorkspaceDeclaration {
  /** `<kind>:<name>` — unique within a file. */
  id: string;
  /** Authored identity or derived `<kind>.<slug(name)>`. */
  stableId: string;
  hasAuthoredIdentity: boolean;
  name: string;
  /** Grammar declaration kind keyword, e.g. `entity`, `query`, `designToken`. */
  kind: string;
  category: WorkspaceCategory;
  extern: boolean;
  span: WorkspaceSpan;
  nameSpan: WorkspaceSpan;
  identitySpan?: WorkspaceSpan;
  /** Raw source text of the declaration. */
  source: string;
  /** Scalar top-level properties (e.g. `dialect`, `consistency`, `template`). */
  properties: Record<string, string | number | boolean | string[]>;
  /** Render tree for component/view declarations. */
  ui: WorkspaceUiNode[];
}

export interface WorkspaceReference {
  /** Declaration id. */
  from: string;
  /** Declaration id. */
  to: string;
  /** Grammar property that carries the reference: `stores`, `invokes`, `requires`, `on`, `for`, `bindCache`... */
  kind: string;
  span: WorkspaceSpan;
}

export interface WorkspaceRoute {
  name: string;
  path: string;
  viewId?: string;
  viewName: string;
  navigationId: string;
  start: boolean;
  label?: string;
  requiredCapability?: string;
  tab: boolean;
}

export interface WorkspaceTargetBinding {
  /** `blob` | `cache` | `keyValue` | `search` | `embedding` | `vector` | `integration` | `scheduler` | ... */
  kind: string;
  /** Declaration id of the adapter/provider bound. */
  adapterId: string;
  /** Environment variable names the adapter requires. */
  environmentKeys: string[];
}

export interface WorkspaceTarget extends BuildTargetProfile {
  /** Declaration id of the `target` declaration. */
  id: string;
  stableId: string;
  environment?: string;
  bindings: WorkspaceTargetBinding[];
}

export interface WorkspaceRole {
  id: string;
  stableId: string;
  name: string;
  grants: string[];
}

export interface WorkspacePrincipal {
  /** Declaration id of the `identity` declaration. */
  id: string;
  name: string;
  claims: Array<{ name: string; type: string; many: boolean }>;
}

/** A repair the studio can apply without asking the author to retype anything. */
export interface DiagnosticFix {
  /** Imperative and specific, e.g. "Wrap `title` in backticks". */
  label: string;
  /** Character offsets into the source that produced this diagnostic. */
  edits: Array<{ start: number; end: number; text: string }>;
}

export interface WorkspaceDiagnostic {
  code: string;
  message: string;
  line?: number;
  column?: number;
  targetId?: string;
  /** Absent unless the repair is unambiguous. */
  fix?: DiagnosticFix;
}

export interface WorkspaceModel {
  app: { name: string; stableId: string } | undefined;
  declarations: WorkspaceDeclaration[];
  references: WorkspaceReference[];
  routes: WorkspaceRoute[];
  targets: WorkspaceTarget[];
  roles: WorkspaceRole[];
  principals: WorkspacePrincipal[];
  /** Syntax-level diagnostics only. Semantic diagnostics come from `compileProject`. */
  diagnostics: WorkspaceDiagnostic[];
}

/**
 * Build the workspace model from source. Must succeed (with diagnostics) even
 * when the source has syntax errors — best-effort partial model.
 */
export function buildWorkspaceModel(source: string): WorkspaceModel {
  return analyzeWorkspace(source).model;
}
