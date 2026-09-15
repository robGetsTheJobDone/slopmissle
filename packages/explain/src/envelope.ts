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

export const envelopeVersion = 1;

export interface CompileDiagnostic {
  code: string;
  message: string;
  line?: number;
  column?: number;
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
  /** True when explain and studio predate this source. */
  stale: boolean;
}
