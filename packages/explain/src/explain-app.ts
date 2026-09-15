/**
 * The application-level Explain artifact.
 *
 * `ExplainFlow[]` had no container, so anything true of the whole application -
 * who can reach what, findings that belong to no single flow - had nowhere to
 * live and got recomputed per consumer.
 *
 * Access is resolved ONCE here and read by everything downstream. A step's
 * `access` is a view of these facts, not a second resolution; two resolvers
 * over the same rules is how a studio ends up disagreeing with its compiler.
 */
import type { WorkspaceModel } from "@slopmissle/dsl";
import type { FlowDecomposition } from "./flow-model.js";
import { explainContext, explainFlow, type ExplainFinding, type ExplainFlow } from "./explain-ir.js";
import { flowIr } from "./flow-ir.js";
import { accessFacts, type AccessFacts } from "./access.js";

export const explainAppVersion = 1;

export interface ExplainApp {
  version: number;
  id: string;
  name: string;
  flows: ExplainFlow[];
  /** Resolved once, read by every consumer. */
  access: AccessFacts;
  /** Findings that belong to the application rather than to one flow. */
  findings: ExplainFinding[];
  /** Stable id to the name the author wrote. */
  names: Record<string, string>;
}

export function explainApp(
  id: string,
  model: WorkspaceModel,
  decomposition: FlowDecomposition,
): ExplainApp {
  const context = explainContext(model, decomposition);
  const access = accessFacts(model);
  const flows = decomposition.flows.map((flow) =>
    explainFlow(flow, flowIr(flow, decomposition, model), decomposition, model, context, access),
  );

  // Application-level findings: true of the program, not of one journey.
  const findings: ExplainFinding[] = [];
  if (access.unauthenticated && access.operations.length > 0) {
    findings.push({
      severity: "error",
      kind: "ungated-operation",
      subjects: access.publicOperations,
    });
  }

  const names: Record<string, string> = {};
  for (const declaration of model.declarations) names[declaration.stableId] = declaration.name;

  return {
    version: explainAppVersion,
    id,
    name: model.app?.name ?? id,
    flows,
    access,
    findings,
    names,
  };
}
