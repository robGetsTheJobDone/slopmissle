/**
 * The compile envelope: one response shape for every compile.
 *
 * Debounced edits race, so `revision` is not optional - a client drops anything
 * that does not echo the request it is waiting on. And when source stops
 * compiling the last good result is held rather than blanked, which is only
 * honest if it is marked `stale`; otherwise a person reads a view describing
 * source they have already replaced.
 */
import type { ExplainFlow } from "./explain-ir.js";
import type { StudioAppModel } from "./studio-model.js";
import type { SourceMap } from "./source-map.js";
import type { ScreenView } from "./screens.js";

export interface ProjectMap {
  routes: Array<{ name: string; path: string; viewId?: string; viewName: string; start: boolean; label?: string; requiredCapability?: string; tab: boolean }>;
  nodes: Array<{ id: string; name: string; kind: string }>;
  links: Array<{ from: string; to: string; kind: string }>;
}

export const envelopeVersion = 1;

/**
 * A repair the studio can apply on the author's behalf. Offsets are into the
 * exact source that was compiled, so an edit made in the meantime invalidates
 * them - the client applies a fix only against the revision it came back on.
 */
export interface DiagnosticFix {
  label: string;
  edits: Array<{ start: number; end: number; text: string }>;
}

export interface CompileDiagnostic {
  code: string;
  message: string;
  line?: number;
  column?: number;
  /** Absent unless the repair is unambiguous. */
  fix?: DiagnosticFix;
}

export interface CompileEnvelope {
  envelopeVersion: number;
  /** Echoes the request. Drop anything that does not match what you asked for. */
  revision: number;
  status: "ok" | "invalid";
  /** Always present, empty on success. */
  diagnostics: CompileDiagnostic[];
  /** Last good result when `status` is "invalid". */
  explain: ExplainFlow[];
  /** Last good result when `status` is "invalid". */
  studio: StudioAppModel;
  sourceMap: SourceMap;
  /** Stable id to the name the author wrote. */
  names: Record<string, string>;
  /** Render trees for every view and component, keyed by stable id. */
  screens: Record<string, ScreenView>;
  projectMap: ProjectMap;
  /** True when explain and studio predate this source. */
  stale: boolean;
}
