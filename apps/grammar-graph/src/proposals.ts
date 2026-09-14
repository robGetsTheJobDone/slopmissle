/**
 * Proposal pipeline: resolve planned operations against the grammar, apply them
 * in the worker, then compile the candidate source for validation. Nothing is
 * written back to the editor until the user accepts the proposal.
 */
import type { SemanticEditRequest } from "@slopmissle/dsl";
import { SemanticEditClientError, type CompilerClient } from "./compiler-client.js";
import { resolveOperations, type ResolvedOperations } from "./edit-resolution.js";
import type { Proposal, ProposalOrigin, StudioStore } from "./store.js";

export function errorMessage(error: unknown): string {
  if (error instanceof SemanticEditClientError) return `${error.code}: ${error.message}`;
  return error instanceof Error ? error.message : String(error);
}

export interface Proposer {
  propose(title: string, origin: ProposalOrigin, input: SemanticEditRequest[] | ResolvedOperations): Promise<boolean>;
}

export function createProposer(store: StudioStore, client: CompilerClient): Proposer {
  return {
    async propose(title, origin, input) {
      const state = store.getState();
      const resolved = Array.isArray(input) ? resolveOperations(state.model, input) : input;
      if (!resolved.operations.length) return false;
      store.dispatch({ type: "aiStatus", status: { tone: "working", text: `Validating ${resolved.operations.length} semantic operation${resolved.operations.length === 1 ? "" : "s"}…` } });
      try {
        const result = await client.edit(state.source, state.sourceVersion, resolved.operations);
        const proposal: Proposal = {
          title,
          origin,
          operations: resolved.operations,
          assumptions: resolved.assumptions,
          before: state.source,
          after: result.source,
          changedStableIds: result.changedStableIds,
          validation: "pending",
          diagnostics: [],
        };
        store.dispatch({ type: "proposalCreated", proposal });
        const response = await client.compile(result.source, state.sourceVersion, "proposal");
        store.dispatch({ type: "proposalValidated", after: result.source, response });
        return store.getState().proposal?.validation === "passed";
      } catch (error) {
        store.dispatch({ type: "aiStatus", status: { tone: "error", text: errorMessage(error) } });
        return false;
      }
    },
  };
}
