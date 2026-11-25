import type { TestAssertion } from "@slopmissle/test-plan";
import type { TestObservation } from "./drivers.js";

/**
 * Whether an assertion was checked, and what the answer was.
 *
 * `unverified` is deliberately distinct from `satisfied`: a driver that cannot
 * observe something must never be able to make a case look verified.
 */
export type AssertionStatus = "satisfied" | "violated" | "unverified";

export interface AssertionResult {
  readonly assertion: TestAssertion;
  readonly status: AssertionStatus;
  readonly detail: string;
}

function checked(assertion: TestAssertion, passed: boolean, detail: string): AssertionResult {
  return { assertion, status: passed ? "satisfied" : "violated", detail };
}

function unverified(assertion: TestAssertion, detail: string): AssertionResult {
  return { assertion, status: "unverified", detail };
}

/** Collects one repeated observation field across a case, in order. */
function collect<TValue>(
  observations: readonly TestObservation[],
  select: (observation: TestObservation) => readonly TValue[] | undefined,
): { readonly values: TValue[]; readonly reported: boolean } {
  const values: TValue[] = [];
  let reported = false;
  for (const observation of observations) {
    const selected = select(observation);
    if (selected === undefined) continue;
    reported = true;
    values.push(...selected);
  }
  return { values, reported };
}

/** Reads the most recent value of a single-valued observation field. */
function latest<TValue>(
  observations: readonly TestObservation[],
  select: (observation: TestObservation) => TValue | undefined,
): TValue | undefined {
  for (const observation of [...observations].reverse()) {
    const value = select(observation);
    if (value !== undefined) return value;
  }
  return undefined;
}

function metric(observations: readonly TestObservation[], name: string): number | undefined {
  return latest(observations, (observation) => observation.metrics?.[name]);
}

function compare(actual: number, operator: string, expected: number): boolean {
  switch (operator) {
    case "<": return actual < expected;
    case "<=": return actual <= expected;
    case ">": return actual > expected;
    case ">=": return actual >= expected;
    case "==": return actual === expected;
    default: return actual !== expected;
  }
}

const cardinalityHolds: Record<string, (count: number) => boolean> = {
  one: (count) => count === 1,
  optionalOne: (count) => count <= 1,
  many: (count) => count >= 0,
  page: (count) => count >= 0,
};

/** Decides whether a list of identifiers contains the expected one. */
function contains(
  assertion: TestAssertion,
  found: { readonly values: string[]; readonly reported: boolean },
  expected: string,
  subject: string,
): AssertionResult {
  if (!found.reported) return unverified(assertion, `driver reported no ${subject}`);
  return checked(
    assertion,
    found.values.includes(expected),
    `${subject}: ${found.values.join(", ") || "none"}`,
  );
}

/** Decides one assertion from everything the driver reported during the case. */
export function evaluateAssertion(
  assertion: TestAssertion,
  observations: readonly TestObservation[],
  observationsByStep?: ReadonlyMap<number, TestObservation>,
): AssertionResult {
  const newest = observations[observations.length - 1];
  const atStep = (index: number) => observationsByStep ? observationsByStep.get(index) : observations[index];
  const scope = (index: number | undefined) => {
    if (index === undefined) return observations;
    const observed = atStep(index);
    return observed === undefined ? [] : [observed];
  };
  switch (assertion.kind) {
    case "allowed":
      return newest
        ? checked(assertion, newest.allowed, `allowed=${newest.allowed}`)
        : unverified(assertion, "no step produced an observation");
    case "denied": {
      if (!newest) return unverified(assertion, "no step produced an observation");
      const denied = observations.find((observation) => !observation.allowed);
      if (!denied) return checked(assertion, false, "every step was allowed");
      return checked(
        assertion,
        denied.denial === assertion.reason,
        `denied as ${denied.denial ?? "unspecified"}, expected ${assertion.reason}`,
      );
    }
    case "resultType": {
      // Only the step that produced the result can answer for it; an earlier
      // step's value must never stand in for one the operation never returned.
      const result = newest?.result;
      return result === undefined
        ? unverified(assertion, "driver reported no result")
        : checked(assertion, result !== null, `result type ${typeof result}`);
    }
    case "cardinality": {
      const count = newest?.count;
      if (count === undefined) return unverified(assertion, "driver reported no row count");
      const holds = cardinalityHolds[assertion.cardinality];
      return checked(assertion, holds !== undefined && holds(count), `count=${count}`);
    }
    case "recordFieldEquals": {
      const row = atStep(assertion.stepIndex)?.result;
      if (row === undefined || row === null || typeof row !== "object" || Array.isArray(row)) {
        return unverified(assertion, "driver reported no record");
      }
      const actual = (row as Readonly<Record<string, unknown>>)[assertion.field];
      return checked(assertion, actual === assertion.value,
        `${assertion.field} was ${JSON.stringify(actual)}, expected ${JSON.stringify(assertion.value)}`);
    }
    case "persisted":
      return contains(assertion, collect(observations, (o) => o.persisted), assertion.fixtureId, "persisted fixtures");
    case "invariantHolds":
    case "invariantRejected":
    case "mutationRejected": {
      const error = latest(observations, (observation) => observation.error);
      if (assertion.kind === "invariantHolds") {
        return error === undefined && observations.length > 0
          ? checked(assertion, true, "no step reported an error")
          : checked(assertion, false, `rejected with "${error}"`);
      }
      if (error === undefined) return checked(assertion, false, "no step reported an error");
      return checked(
        assertion,
        error === assertion.message,
        `rejected with "${error}", expected "${assertion.message}"`,
      );
    }
    case "eventEmitted": {
      const events = collect(scope(assertion.stepIndex), (observation) => observation.events);
      if (!events.reported) return unverified(assertion, "driver reported no events");
      const occurrences = events.values.filter((event) => event === assertion.eventId).length;
      const satisfied = assertion.count === "once"
        ? occurrences === 1
        : assertion.count === "atMostOnce" ? occurrences <= 1 : occurrences >= 1;
      return checked(assertion, satisfied, `${assertion.eventId} emitted ${occurrences} time(s)`);
    }
    case "effectHandled":
      return contains(assertion, collect(observations, (o) => o.effectsHandled), assertion.effectId, "effects handled");
    case "jobsScheduled": {
      const jobs = collect(observations, (observation) => observation.jobsScheduled);
      if (!jobs.reported) return unverified(assertion, "driver reported no scheduled jobs");
      return checked(
        assertion,
        jobs.values.join(">") === assertion.jobIds.join(">"),
        `scheduled ${jobs.values.join(", ") || "none"}, expected ${assertion.jobIds.join(", ")}`,
      );
    }
    case "handlerInvoked": {
      const handlers = collect(observations, (observation) => observation.handlersInvoked);
      if (!handlers.reported) return unverified(assertion, "driver reported no handlers");
      const expected = assertion.handlerId ?? assertion.handler;
      return checked(
        assertion,
        expected !== undefined && handlers.values.includes(expected),
        `handlers invoked: ${handlers.values.join(", ") || "none"}`,
      );
    }
    case "retried": {
      const attempts = metric(observations, "attempts");
      if (attempts === undefined) return unverified(assertion, "driver reported no attempt count");
      return checked(assertion, attempts === assertion.retries + 1, `attempts=${attempts}`);
    }
    case "workflowRan":
      return contains(assertion, collect(observations, (o) => o.workflowsRan), assertion.workflowId, "workflows run");
    case "processState": {
      const state = latest(observations, (observation) => observation.processState);
      if (!state) return unverified(assertion, "driver reported no process state");
      return checked(
        assertion,
        state.processId === assertion.processId && state.state === assertion.state,
        `${state.processId} is ${state.state}`,
      );
    }
    case "compensated": {
      const compensations = collect(observations, (observation) => observation.compensations);
      if (!compensations.reported) return unverified(assertion, "driver reported no compensations");
      return checked(
        assertion,
        compensations.values.some((entry) =>
          entry.operationId === assertion.operationId && entry.compensatorId === assertion.compensatorId),
        `compensations: ${compensations.values.map((entry) => `${entry.operationId}->${entry.compensatorId}`).join(", ") || "none"}`,
      );
    }
    case "audited":
      return contains(assertion, collect(observations, (o) => o.audited), assertion.auditId, "audit records");
    case "cacheInvalidated":
      return contains(assertion, collect(observations, (o) => o.invalidatedCaches), assertion.queryCacheId, "invalidated caches");
    case "indexRefreshed":
      return contains(assertion, collect(observations, (o) => o.refreshedIndexes), assertion.indexId, "refreshed indexes");
    case "rolledBack": {
      const rolled = collect(observations, (observation) => observation.rolledBack);
      if (!rolled.reported) return unverified(assertion, "driver reported no rollback");
      if (assertion.transactionId === undefined) {
        return checked(assertion, rolled.values.length > 0, `rolled back: ${rolled.values.join(", ") || "nothing"}`);
      }
      return contains(assertion, rolled, assertion.transactionId, "rolled back transactions");
    }
    case "idempotent":
      return contains(assertion, collect(observations, (o) => o.idempotent), assertion.idempotencyPolicyId, "idempotent operations");
    case "rateLimited":
      return contains(assertion, collect(observations, (o) => o.rateLimited), assertion.rateLimitId, "rate limits tripped");
    case "conflictResolved": {
      const resolved = collect(observations, (observation) => observation.conflictsResolved);
      if (!resolved.reported) return unverified(assertion, "driver reported no conflict resolution");
      return checked(
        assertion,
        resolved.values.some((entry) => entry.syncId === assertion.syncId && entry.strategy === assertion.strategy),
        `resolved: ${resolved.values.map((entry) => `${entry.syncId}:${entry.strategy}`).join(", ") || "none"}`,
      );
    }
    case "rendered": {
      const rendered = collect(observations, (observation) => observation.rendered);
      if (!rendered.reported) return unverified(assertion, "driver reported nothing rendered");
      const target = assertion.identity ?? assertion.targetId;
      const renderedTarget = rendered.values.includes(target) ||
        (assertion.identity !== undefined && rendered.values.includes(assertion.targetId));
      if (!assertion.state) return checked(assertion, renderedTarget, `rendered ${rendered.values.join(", ")}`);
      const state = latest(observations, (observation) => observation.renderState);
      if (state === undefined) return unverified(assertion, "driver reported no render state");
      return checked(
        assertion,
        renderedTarget && state === assertion.state,
        `rendered ${rendered.values.join(", ")} in ${state} state`,
      );
    }
    case "routeIs": {
      const paths = observations
        .map((observation) => observation.detail?.["path"])
        .filter((path): path is string => typeof path === "string");
      if (paths.length === 0) return unverified(assertion, "driver reported no route");
      return checked(assertion, paths.includes(assertion.path), `visited ${paths.join(", ")}`);
    }
    case "actionDispatched":
      return contains(assertion, collect(scope(assertion.stepIndex), (o) => o.actions), assertion.actionId, "actions dispatched");
    case "stateUpdated": {
      const updates = collect(observations, (observation) => observation.stateUpdates);
      if (!updates.reported) return unverified(assertion, "driver reported no state updates");
      return checked(
        assertion,
        updates.values.some((update) => update.stateId === assertion.stateId && update.field === assertion.field),
        `updates: ${updates.values.map((update) => `${update.stateId}.${update.field}`).join(", ") || "none"}`,
      );
    }
    case "formValidates": {
      const blocked = collect(observations, (observation) => observation.blockedFields);
      if (!blocked.reported) return unverified(assertion, "driver reported no validation");
      const missing = assertion.requiredFields.filter((field) => !blocked.values.includes(field));
      return checked(assertion, missing.length === 0, `unblocked required fields: ${missing.join(", ") || "none"}`);
    }
    case "themeApplied": {
      const theme = latest(observations, (observation) => observation.theme);
      if (!theme) return unverified(assertion, "driver reported no theme");
      return checked(
        assertion,
        theme.designSystemId === assertion.designSystemId && theme.mode === assertion.mode,
        `rendered with ${theme.designSystemId} in ${theme.mode}`,
      );
    }
    case "expression": {
      const held = latest(observations, (observation) => observation.expressionHeld);
      if (held === undefined) return unverified(assertion, "driver did not evaluate the expression");
      return checked(assertion, held, `expression held=${held}`);
    }
    case "budgetWithin": {
      const value = metric(observations, assertion.metric);
      if (value === undefined) return unverified(assertion, `driver reported no ${assertion.metric} metric`);
      return checked(
        assertion,
        compare(value, assertion.operator, assertion.value),
        `${assertion.metric}=${value}, requires ${assertion.operator} ${assertion.value}`,
      );
    }
    case "guardHonored":
      return contains(assertion, collect(observations, (o) => o.guardsHonored), assertion.policy, "guards honored");
    case "toolsRestricted": {
      const calls = collect(observations, (observation) => observation.toolCalls);
      if (!calls.reported) return unverified(assertion, "driver reported no tool calls");
      const disallowed = calls.values.filter((tool) => !assertion.allowedToolIds.includes(tool));
      return checked(assertion, disallowed.length === 0, `disallowed tools: ${disallowed.join(", ") || "none"}`);
    }
    case "readsRestricted": {
      const reads = collect(observations, (observation) => observation.reads);
      if (!reads.reported) return unverified(assertion, "driver reported no reads");
      const disallowed = reads.values.filter((entity) => !assertion.allowedEntityIds.includes(entity));
      return checked(assertion, disallowed.length === 0, `disallowed reads: ${disallowed.join(", ") || "none"}`);
    }
    case "handoffOccurred": {
      const handoffs = collect(observations, (observation) => observation.handoffs);
      if (!handoffs.reported) return unverified(assertion, "driver reported no handoffs");
      return checked(
        assertion,
        handoffs.values.some((handoff) =>
          handoff.handoffId === assertion.handoffId && handoff.toAgentId === assertion.toAgentId),
        `handoffs: ${handoffs.values.map((handoff) => handoff.handoffId).join(", ") || "none"}`,
      );
    }
    case "rubric": {
      const met = collect(observations, (observation) => observation.criteriaMet);
      if (!met.reported) return unverified(assertion, "driver reported no rubric result");
      const unmet = assertion.criteria.filter((criterion) => !met.values.includes(criterion));
      return checked(assertion, unmet.length === 0, `unmet criteria: ${unmet.join("; ") || "none"}`);
    }
    case "noErrors": {
      const failed = observations.filter((observation) => observation.error !== undefined);
      return checked(
        assertion,
        failed.length === 0,
        failed.length === 0
          ? "no step reported an error"
          : `errors: ${failed.map((observation) => observation.error).join("; ")}`,
      );
    }
  }
}
