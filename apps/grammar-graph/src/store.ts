/**
 * The single studio store. State is derived only from compiler outputs
 * (`WorkspaceModel`, `ApplicationIr`, `UiIr`, diagnostics) plus UI choices.
 * Reducers are pure; the store is a plain emitter with no DOM dependency.
 */
import type { SemanticEditRequest, WorkspaceDeclaration, WorkspaceModel, WorkspaceTarget, WorkspaceUiNode } from "@slopmissle/dsl";
import type { ApplicationIr } from "@slopmissle/ir";
import type { UiIr } from "@slopmissle/ui";
import type { CompileDiagnostic, CompileResponse } from "./compiler-protocol.js";

export type SelectionOrigin = "none" | "source" | "graph" | "canvas" | "inspector" | "preview";
export type Theme = "light" | "dark";
export type Viewport = "phone" | "tablet" | "desktop";
export type PreviewState = "ready" | "loading" | "empty" | "error" | "unauthorized";
export type ProposalOrigin = "visual" | "ai";
export type CompileStatus = "idle" | "compiling" | "ready" | "error";
export const anonymousRole = "anonymous";

export interface Proposal {
  title: string;
  origin: ProposalOrigin;
  operations: SemanticEditRequest[];
  /** Human-readable assumptions surfaced in the drawer (e.g. auto-inserted style variants). */
  assumptions: string[];
  before: string;
  after: string;
  changedStableIds: string[];
  validation: "pending" | "passed" | "failed";
  diagnostics: CompileDiagnostic[];
  afterModel?: WorkspaceModel;
  afterUi?: UiIr;
  afterApplication?: ApplicationIr;
}

export interface HistoryEntry { title: string; origin: ProposalOrigin; operations: SemanticEditRequest[]; before: string; after: string; time: number }
export interface PreviewTemplateInfo { id: string; source: string; approximated: boolean; note?: string | undefined; requestedTemplate?: string | undefined }
export interface StatusNote { tone: "working" | "ready" | "error"; text: string }

export interface StudioState {
  fileName: string;
  source: string;
  sourceVersion: number;
  model: WorkspaceModel;
  compiled?: { application?: ApplicationIr | undefined; ui?: UiIr | undefined; diagnostics: CompileDiagnostic[] };
  diagnostics: CompileDiagnostic[];
  compileStatus: CompileStatus;
  selection: { stableId?: string | undefined; origin: SelectionOrigin };
  /** Selected `target` declaration name (defaults to the first target). */
  target: string;
  role: string;
  theme: Theme;
  viewport: Viewport;
  previewState: PreviewState;
  /** Preview surface id (component/view); defaults to the first view. */
  surfaceId?: string | undefined;
  proposal?: Proposal | undefined;
  history: { past: HistoryEntry[]; future: HistoryEntry[] };
  previewTemplate?: PreviewTemplateInfo | undefined;
  runtimeError?: string | undefined;
  aiStatus?: StatusNote | undefined;
}

export type StudioAction =
  | { type: "load"; fileName: string; source: string }
  | { type: "sourceEdited"; source: string }
  | { type: "compiling" }
  | { type: "compiled"; response: CompileResponse }
  | { type: "select"; stableId: string | undefined; origin: SelectionOrigin }
  | { type: "setTarget"; name: string }
  | { type: "setRole"; role: string }
  | { type: "setTheme"; theme: Theme }
  | { type: "setViewport"; viewport: Viewport }
  | { type: "setPreviewState"; state: PreviewState }
  | { type: "setSurface"; surfaceId: string | undefined }
  | { type: "proposalCreated"; proposal: Proposal }
  | { type: "proposalValidated"; after: string; response: CompileResponse }
  | { type: "proposalDismissed" }
  | { type: "proposalAccepted"; time: number }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "previewReady"; template: PreviewTemplateInfo | undefined }
  | { type: "runtimeError"; message: string | undefined }
  | { type: "aiStatus"; status: StatusNote | undefined };

export const emptyModel: WorkspaceModel = { app: undefined, declarations: [], references: [], targets: [], roles: [], principals: [], diagnostics: [] };

export function initialState(fileName = "restaurant/app.slop"): StudioState {
  return {
    fileName,
    source: "",
    sourceVersion: 0,
    model: emptyModel,
    diagnostics: [],
    compileStatus: "idle",
    selection: { origin: "none" },
    target: "",
    role: anonymousRole,
    theme: "light",
    viewport: "desktop",
    previewState: "ready",
    history: { past: [], future: [] },
  };
}

// ---------------------------------------------------------------------------
// Selectors (pure queries over state)
// ---------------------------------------------------------------------------

export function selectedTarget(state: Pick<StudioState, "model" | "target">): WorkspaceTarget | undefined {
  return state.model.targets.find((target) => target.name === state.target) ?? state.model.targets[0];
}

export function availableSurfaces(state: Pick<StudioState, "compiled">): Array<{ id: string; name: string; kind: string }> {
  return (state.compiled?.ui?.surfaces ?? []).map(({ id, name, kind }) => ({ id, name, kind }));
}

export function selectedSurfaceId(state: Pick<StudioState, "compiled" | "surfaceId">): string | undefined {
  const surfaces = state.compiled?.ui?.surfaces ?? [];
  if (state.surfaceId && surfaces.some((surface) => surface.id === state.surfaceId)) return state.surfaceId;
  return (surfaces.find((surface) => surface.kind === "view") ?? surfaces[0])?.id;
}

export function findDeclaration(model: WorkspaceModel, id: string | undefined): WorkspaceDeclaration | undefined {
  if (!id) return undefined;
  return model.declarations.find((declaration) => declaration.stableId === id || declaration.id === id);
}

export function walkUi(nodes: WorkspaceUiNode[], visit: (node: WorkspaceUiNode, parent: WorkspaceUiNode | undefined, depth: number) => void, parent?: WorkspaceUiNode, depth = 0): void {
  for (const node of nodes) {
    visit(node, parent, depth);
    walkUi(node.children, visit, node, depth + 1);
  }
}

export interface UiNodeLocation { declaration: WorkspaceDeclaration; node: WorkspaceUiNode; parent: WorkspaceUiNode | undefined; index: number }

export function findUiNode(model: WorkspaceModel, stableId: string | undefined): UiNodeLocation | undefined {
  if (!stableId) return undefined;
  for (const declaration of model.declarations) {
    let found: UiNodeLocation | undefined;
    walkUi(declaration.ui, (node, parent) => {
      if (found || node.stableId !== stableId) return;
      const siblings = parent ? parent.children : declaration.ui;
      found = { declaration, node, parent, index: siblings.indexOf(node) };
    });
    if (found) return found;
  }
  return undefined;
}

/** The declaration that owns the selection: a declaration itself, or the owner of a selected render node. */
export function ownerDeclaration(model: WorkspaceModel, stableId: string | undefined): WorkspaceDeclaration | undefined {
  return findDeclaration(model, stableId) ?? findUiNode(model, stableId)?.declaration;
}

export function declarationAtOffset(model: WorkspaceModel, offset: number): WorkspaceDeclaration | undefined {
  return model.declarations.find((declaration) => offset >= declaration.span.start && offset <= declaration.span.end);
}

/** Deepest render node whose span contains the offset, else the declaration. */
export function selectionAtOffset(model: WorkspaceModel, offset: number): string | undefined {
  const declaration = declarationAtOffset(model, offset);
  if (!declaration) return undefined;
  let deepest: WorkspaceUiNode | undefined;
  walkUi(declaration.ui, (node) => { if (offset >= node.span.start && offset <= node.span.end) deepest = node; });
  return deepest?.stableId ?? declaration.stableId;
}

// ---------------------------------------------------------------------------
// Reducer
// ---------------------------------------------------------------------------

function firstTargetName(model: WorkspaceModel, current: string): string {
  if (model.targets.some((target) => target.name === current)) return current;
  return model.targets[0]?.name ?? "";
}

export function reduce(state: StudioState, action: StudioAction): StudioState {
  switch (action.type) {
    case "load":
      // Editor-wide preferences and the copilot connection banner survive a file load.
      return { ...initialState(action.fileName), source: action.source, theme: state.theme, viewport: state.viewport, role: state.role, aiStatus: state.aiStatus };
    case "sourceEdited":
      if (action.source === state.source) return state;
      return { ...state, source: action.source, sourceVersion: state.sourceVersion + 1, history: { past: [], future: [] }, proposal: undefined };
    case "compiling":
      return { ...state, compileStatus: "compiling" };
    case "compiled": {
      const { response } = action;
      if (response.sourceVersion !== state.sourceVersion) return state;
      const diagnostics = [...response.model.diagnostics.map(({ code, message, line, column, targetId }) => ({ code, message, line, column, targetId })), ...response.diagnostics];
      const compiled = { application: response.application, ui: response.ui, diagnostics: response.diagnostics };
      return {
        ...state,
        model: response.model,
        compiled: response.application && response.ui ? compiled : state.compiled ? { ...state.compiled, diagnostics: response.diagnostics } : compiled,
        diagnostics,
        compileStatus: diagnostics.length ? "error" : "ready",
        target: firstTargetName(response.model, state.target),
      };
    }
    case "select":
      if (state.selection.stableId === action.stableId && state.selection.origin === action.origin) return state;
      return { ...state, selection: { stableId: action.stableId, origin: action.origin } };
    case "setTarget":
      return { ...state, target: action.name };
    case "setRole":
      return { ...state, role: action.role };
    case "setTheme":
      return { ...state, theme: action.theme };
    case "setViewport":
      return { ...state, viewport: action.viewport };
    case "setPreviewState":
      return { ...state, previewState: action.state };
    case "setSurface":
      return { ...state, surfaceId: action.surfaceId };
    case "proposalCreated":
      return { ...state, proposal: action.proposal, runtimeError: undefined };
    case "proposalValidated": {
      const { proposal } = state;
      if (!proposal || proposal.after !== action.after || action.response.sourceVersion !== state.sourceVersion) return state;
      const diagnostics = [...action.response.model.diagnostics.map(({ code, message, line, column }) => ({ code, message, line, column })), ...action.response.diagnostics];
      return {
        ...state,
        proposal: {
          ...proposal,
          validation: diagnostics.length ? "failed" : "passed",
          diagnostics,
          afterModel: action.response.model,
          ...(action.response.ui === undefined ? {} : { afterUi: action.response.ui }),
          ...(action.response.application === undefined ? {} : { afterApplication: action.response.application }),
        },
      };
    }
    case "proposalDismissed":
      return state.proposal ? { ...state, proposal: undefined } : state;
    case "proposalAccepted": {
      const { proposal } = state;
      if (!proposal || proposal.validation !== "passed") return state;
      const entry: HistoryEntry = { title: proposal.title, origin: proposal.origin, operations: proposal.operations, before: proposal.before, after: proposal.after, time: action.time };
      return { ...state, source: proposal.after, sourceVersion: state.sourceVersion + 1, proposal: undefined, history: { past: [...state.history.past, entry], future: [] } };
    }
    case "undo": {
      const entry = state.history.past.at(-1);
      if (!entry) return state;
      return { ...state, source: entry.before, sourceVersion: state.sourceVersion + 1, proposal: undefined, history: { past: state.history.past.slice(0, -1), future: [entry, ...state.history.future] } };
    }
    case "redo": {
      const entry = state.history.future[0];
      if (!entry) return state;
      return { ...state, source: entry.after, sourceVersion: state.sourceVersion + 1, proposal: undefined, history: { past: [...state.history.past, entry], future: state.history.future.slice(1) } };
    }
    case "previewReady":
      return { ...state, previewTemplate: action.template, runtimeError: undefined };
    case "runtimeError":
      return { ...state, runtimeError: action.message };
    case "aiStatus":
      return { ...state, aiStatus: action.status };
    default:
      return state;
  }
}

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

export type StoreListener = (state: StudioState, previous: StudioState, action: StudioAction) => void;

export interface StudioStore {
  getState(): StudioState;
  dispatch(action: StudioAction): StudioState;
  subscribe(listener: StoreListener): () => void;
}

export function createStore(state: StudioState = initialState()): StudioStore {
  const listeners = new Set<StoreListener>();
  let current = state;
  return {
    getState: () => current,
    dispatch(action) {
      const previous = current;
      current = reduce(previous, action);
      if (current !== previous) for (const listener of [...listeners]) listener(current, previous, action);
      return current;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

/** Subscribe to a derived slice; the callback runs when the slice changes by reference. */
export function watch<T>(store: StudioStore, select: (state: StudioState) => T, callback: (value: T, state: StudioState) => void, options: { immediate?: boolean } = {}): () => void {
  let last = select(store.getState());
  if (options.immediate) callback(last, store.getState());
  return store.subscribe((state) => {
    const next = select(state);
    if (Object.is(next, last)) return;
    last = next;
    callback(next, state);
  });
}
