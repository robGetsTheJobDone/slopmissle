// Generated from a target-specific runtime assembly. Do not edit.
import {
  createRuntimeDiagnosticObserver,
  runtimeDiagnosticEventSchema,
  type RuntimeDiagnosticObserver,
  type RuntimeDiagnosticObserverOptions,
  type RuntimeDiagnosticSink,
} from "@slopmissle/runtime";

export { runtimeDiagnosticEventSchema };

export function createApplicationDiagnostics(
  sink: RuntimeDiagnosticSink,
  options: RuntimeDiagnosticObserverOptions = {},
): RuntimeDiagnosticObserver {
  return createRuntimeDiagnosticObserver("Production", sink, options);
}
