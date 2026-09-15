import { describe, expect, it } from "vitest";
import type { ApplicationIr, Expression, Node, RenderNode } from "@slopmissle/ir";
import { lowerToTestPlan, type TestCase, type TestPlanIr } from "@slopmissle/test-plan";
import { parsedNodeFixtures } from "./fixtures/ir-node-fixtures.js";

const authorization = {
  schemaVersion: 1 as const,
  defaultEffect: "deny" as const,
  relationships: [],
  permissions: [],
  operations: [],
  visibilityPredicates: [],
};

const literal = (value: string | number | boolean | null): Expression => ({ kind: "literal", value });
const localPath = (name: string, ownerId: string): Expression => ({
  kind: "path",
  root: name,
  segments: [],
  target: { kind: "local", name, ownerId },
});

const text = (value: string): RenderNode => ({ kind: "text", value: literal(value) });

/**
 * A single graph that exercises every lowering branch the example applications
 * do not reach: each render node family, both webhook directions, every
 * process transition shape, and the optional halves of the advanced nodes.
 */
function completeApplication(): ApplicationIr {
  const root = { ...parsedNodeFixtures.application, id: "application.complete", name: "Complete" };

  const capability = { ...parsedNodeFixtures.capability, id: "capability.manage", name: "Manage" };
  const role = { ...parsedNodeFixtures.role, id: "role.admin", name: "Admin" };
  const identity = { ...parsedNodeFixtures.identity, id: "identity.person", name: "Person", claims: [] };
  const session = { ...parsedNodeFixtures.sessionState, id: "session-state.person", name: "PersonSession" };
  const policy = { ...parsedNodeFixtures.policy, id: "policy.admin", name: "AdminPolicy" };

  const owner = { ...parsedNodeFixtures.entity, id: "entity.owner", name: "Owner" };
  const item = { ...parsedNodeFixtures.entity, id: "entity.item", name: "Item" };
  const title = {
    ...parsedNodeFixtures.field,
    id: "field.item-title",
    name: "title",
    valueType: { kind: "primitive" as const, name: "string" as const },
    required: true,
  };
  const persistence = { ...parsedNodeFixtures.persistence, id: "persistence.main", name: "Main" };

  const event = {
    ...parsedNodeFixtures.event,
    id: "event.item-changed",
    name: "ItemChanged",
    fields: [{ name: "id", valueType: { kind: "primitive" as const, name: "string" as const }, required: true }],
  };

  const query = {
    ...parsedNodeFixtures.query,
    id: "query.list-items",
    name: "ListItems",
    parameters: [{ name: "search", valueType: { kind: "optional" as const, value: { kind: "primitive" as const, name: "string" as const } } }],
    sourceAlias: "item",
    traversals: [{ path: { kind: "path" as const, root: "item", segments: ["owner"] }, alias: "owner", optional: false }],
    predicate: literal(true),
    orderBy: [],
    pagination: {},
    groupBy: [],
    selections: [],
    cardinality: "many" as const,
    resultType: undefined,
  };
  const plainQuery = {
    ...query,
    id: "query.count-items",
    name: "CountItems",
    parameters: [],
    traversals: [],
    predicate: undefined,
    cardinality: "one" as const,
  };

  const mutation = {
    ...parsedNodeFixtures.mutation,
    id: "mutation.rename-item",
    name: "RenameItem",
    operation: "statements" as const,
    inputs: [{ name: "id", valueType: { kind: "primitive" as const, name: "string" as const }, required: true }],
    transactional: true,
    resultType: undefined,
    statements: [
      { kind: "assert" as const, condition: literal(true), message: "Item id is required" },
      { kind: "update" as const, entityId: "entity.item", key: literal("item-1"), fields: [{ name: "title", value: literal("renamed") }] },
      { kind: "update" as const, entityId: "entity.owner", key: literal("owner-1"), fields: [{ name: "name", value: literal("owner") }] },
    ],
  };
  const looseMutation = {
    ...mutation,
    id: "mutation.archive-item",
    name: "ArchiveItem",
    transactional: false,
    statements: [],
  };
  const transaction = { ...parsedNodeFixtures.transaction, id: "transaction.rename", name: "RenameTransaction" };
  const audit = { ...parsedNodeFixtures.audit, id: "audit.rename", name: "RenameAudit" };

  const action = { ...parsedNodeFixtures.action, id: "action.rename", name: "RenameAction" };
  const boundEffect = {
    ...parsedNodeFixtures.effect,
    id: "effect.bound",
    name: "BoundEffect",
    handlerId: "extern-handler.refresh",
    handler: undefined,
  };
  const namedEffect = {
    ...parsedNodeFixtures.effect,
    id: "effect.named",
    name: "NamedEffect",
    handlerId: undefined,
    handler: undefined,
  };
  const handler = { ...parsedNodeFixtures.externHandler, id: "extern-handler.refresh", name: "Refresh" };

  const workflow = { ...parsedNodeFixtures.workflow, id: "workflow.propagate", name: "Propagate", failurePolicy: "halt" as const };
  const idleWorkflow = { ...workflow, id: "workflow.idle", name: "IdleWorkflow" };
  const job = {
    ...parsedNodeFixtures.job,
    id: "job.reindex",
    name: "Reindex",
    handlerId: "extern-handler.refresh",
    handler: undefined,
    execution: "background" as const,
    retry: { retries: 2, backoff: "exponential" as const },
  };
  const plainJob = { ...job, id: "job.sweep", name: "Sweep", handlerId: undefined, handler: undefined };

  const schedule = {
    ...parsedNodeFixtures.schedule,
    id: "schedule.nightly",
    name: "Nightly",
    timing: "cron" as const,
    expression: "0 0 * * *",
    timezone: "UTC",
    missedRuns: "skip" as const,
    overlap: "skip" as const,
  };
  const orphanSchedule = { ...schedule, id: "schedule.orphan", name: "OrphanSchedule" };

  const guardedWebhook = {
    ...parsedNodeFixtures.webhook,
    id: "webhook.inbound",
    name: "Inbound",
    direction: "receives" as const,
    signing: "hmacSha256" as const,
    secretConfigurationKeys: ["INBOUND_SECRET"],
    replayWindowSeconds: 300,
  };
  const simpleInbound = {
    ...guardedWebhook,
    id: "webhook.inbound-simple",
    name: "InboundSimple",
    replayWindowSeconds: undefined,
  };
  const retryingOutbound = {
    ...guardedWebhook,
    id: "webhook.outbound",
    name: "Outbound",
    direction: "sends" as const,
    replayWindowSeconds: undefined,
    retries: 3,
    backoff: "fixed" as const,
  };
  const plainOutbound = {
    ...retryingOutbound,
    id: "webhook.outbound-plain",
    name: "OutboundPlain",
    retries: undefined,
    backoff: undefined,
  };

  const rateLimit = {
    ...parsedNodeFixtures.rateLimit,
    id: "rate-limit.items",
    name: "ItemLimit",
    namespace: "items",
    key: "principal" as const,
    permits: 5,
    windowSeconds: 60,
    burst: 1,
    unavailable: "deny" as const,
  };
  const idempotency = {
    ...parsedNodeFixtures.idempotencyPolicy,
    id: "idempotency-policy.items",
    name: "ItemIdempotency",
    namespace: "items",
    requirement: "required" as const,
    retentionSeconds: 3600,
  };
  const cache = { ...parsedNodeFixtures.queryCache, id: "query-cache.items", name: "ItemCache" };
  const searchIndex = {
    ...parsedNodeFixtures.searchIndex,
    id: "search-index.items",
    name: "ItemSearch",
    documentId: "item",
    fields: [{ name: "title", type: "text" as const, capabilities: ["searchable" as const] }],
    consistency: "eventual" as const,
  };
  const vectorIndex = {
    ...parsedNodeFixtures.vectorIndex,
    id: "vector-index.items",
    name: "ItemVectors",
    documentId: "item",
    inputFields: ["title"],
    dimensions: 8,
    metric: "cosine" as const,
    metadataFields: [],
    consistency: "eventual" as const,
  };
  const serverState = { ...parsedNodeFixtures.serverState, id: "server-state.items", name: "Items" };
  const subscription = { ...parsedNodeFixtures.subscription, id: "subscription.items", name: "ItemFeed" };
  const idleSubscription = { ...subscription, id: "subscription.idle", name: "IdleFeed" };
  const outbox = { ...parsedNodeFixtures.outbox, id: "outbox.main", name: "MainOutbox" };

  const process = {
    ...parsedNodeFixtures.process,
    id: "process.fulfilment",
    name: "Fulfilment",
    parameters: [],
    states: ["new", "ready", "done", "cancelled"],
    start: "new",
    transitions: [
      { from: "new", to: "ready", eventId: event.id, condition: literal(true) },
      { from: "ready", to: "done", operationId: job.id },
      { from: "done", to: "cancelled" },
    ],
    timeouts: [{
      state: "new",
      after: { value: 1, unit: "hours" as const },
      operation: "Sweep",
      operationId: plainJob.id,
      goto: "cancelled",
    }],
    compensations: [{
      operation: "Reindex",
      operationId: job.id,
      compensateWith: "Sweep",
      compensatorId: plainJob.id,
    }],
  };
  const saga = {
    ...parsedNodeFixtures.saga,
    id: "saga.checkout",
    name: "Checkout",
    steps: [{ operation: "Reindex", operationId: job.id, compensateWith: "Sweep", compensatorId: plainJob.id }],
  };
  const consistency = {
    ...parsedNodeFixtures.consistency,
    id: "consistency.items",
    name: "ItemConsistency",
    resourceId: item.id,
    invariant: literal(true),
    concurrency: "optimistic" as const,
    conflictRetries: 1,
    isolation: "serializable" as const,
    partitionBy: "title",
  };
  const sync = {
    ...parsedNodeFixtures.sync,
    id: "sync.items",
    name: "ItemSync",
    entityId: item.id,
    direction: "push" as const,
    local: "sqlite",
    remotePersistenceId: persistence.id,
    conflict: { kind: "serverWins" as const },
    tombstones: { retainDays: 30 },
    scope: literal(true),
  };
  const migration = {
    ...parsedNodeFixtures.migration,
    id: "migration.add-title",
    name: "AddTitle",
    fromVersion: 1,
    toVersion: 2,
    additions: [{ entityId: item.id, field: "title", valueType: { kind: "primitive" as const, name: "string" as const }, required: true }],
    backfills: [],
    validations: [literal(true)],
    strategy: "rolling" as const,
  };
  const bareMigration = {
    ...migration,
    id: "migration.drop-title",
    name: "DropTitle",
    fromVersion: 2,
    toVersion: 3,
    additions: [],
    validations: [],
  };

  const spec = {
    ...parsedNodeFixtures.spec,
    id: "spec.items",
    name: "ItemSpec",
    quantifier: "forall" as const,
    variable: "item",
    entityId: item.id,
    assertion: literal(true),
  };
  const property = {
    ...parsedNodeFixtures.property,
    id: "property.items",
    name: "ItemProperty",
    generator: { name: "items", count: 100, concurrent: 4 },
    assertion: literal(true),
  };
  const scenario = {
    ...parsedNodeFixtures.semanticTest,
    id: "semantic-test.rename",
    name: "RenameScenario",
    statements: [
      { kind: "given" as const, name: "item", factory: "ItemFactory", arguments: [{ name: "title", value: literal("a") }] },
      { kind: "when" as const, name: "result", call: "RenameItem", arguments: [literal("a")] },
      { kind: "expect" as const, assertion: literal(true) },
      { kind: "expectEvent" as const, eventId: event.id, count: "once" },
    ],
  };
  const emptyScenario = {
    ...scenario,
    id: "semantic-test.empty",
    name: "EmptyScenario",
    statements: [{ kind: "given" as const, name: "item", factory: "ItemFactory", arguments: [] }],
  };

  const agent = {
    ...parsedNodeFixtures.agent,
    id: "agent.support",
    name: "Support",
    model: "openai:gpt-5",
    instructions: "Help with items",
    reads: [item.id],
    tools: ["Refresh"],
    toolIds: [handler.id],
    memory: { kind: "conversation", scope: "principal" },
    budget: { amount: 2, currency: "usd", per: "conversation" },
    capabilityId: capability.id,
    emits: [event.id],
    guards: [{ policy: "HumanApproval", condition: literal(true) }],
  };
  const unscopedAgent = {
    ...agent,
    id: "agent.unscoped",
    name: "Unscoped",
    capabilityId: "capability.absent",
    guards: [],
  };
  const handoff = {
    ...parsedNodeFixtures.handoff,
    id: "handoff.escalate",
    name: "Escalate",
    fromAgentId: agent.id,
    toAgentId: unscopedAgent.id,
    condition: literal(true),
    transfer: ["conversation"],
  };
  const collaboration = {
    ...parsedNodeFixtures.collaboration,
    id: "collaboration.items",
    name: "ItemEditing",
    resourceId: item.id,
    presence: true,
    cursors: true,
    historyRetainDays: 30,
    merge: { kind: "ot" as const, target: "text" },
    permissionId: policy.id,
  };

  const budget = {
    ...parsedNodeFixtures.performanceBudget,
    id: "performance-budget.dashboard",
    name: "DashboardBudget",
    constraints: [
      { metric: "latency", percentile: "p95", operator: "<" as const, value: 300, unit: "milliseconds", per: "request" },
      { metric: "databaseQueries", operator: "<=" as const, value: 5 },
    ],
  };
  const observe = {
    ...parsedNodeFixtures.observe,
    id: "observe.checkout",
    name: "CheckoutObserve",
    target: "Checkout",
    trace: "transaction",
    metrics: [{ name: "checkout.duration", kind: "histogram" as const, dimensions: [] }],
    log: { inputs: true, redact: [] },
    alert: { metric: "failureRate", operator: ">" as const, value: 5, for: { value: 10, unit: "minutes" as const } },
  };
  const quietObserve = { ...observe, id: "observe.quiet", name: "QuietObserve", alert: undefined };
  const classification = {
    ...parsedNodeFixtures.classification,
    id: "classification.title",
    name: "TitleClassification",
    entityId: item.id,
    field: "title",
    category: "personal",
    residency: "brazil",
    retention: { value: 1, unit: "years" as const },
    encryptionRequired: false,
    exportable: false,
    erasable: false,
  };
  const consent = {
    ...parsedNodeFixtures.consent,
    id: "consent.marketing",
    name: "MarketingConsent",
    principalId: identity.id,
    purpose: "marketing",
    fields: [{ entityId: item.id, field: "title" }],
    revocable: false,
  };

  const component = {
    ...parsedNodeFixtures.component,
    id: "component.item-card",
    name: "ItemCard",
    props: [{ name: "item", valueType: { kind: "reference" as const, entityId: item.id } }],
    slots: ["context"],
    variants: ["compact"],
    emittedEventIds: [],
    componentType: undefined,
    label: undefined,
    renderTree: [{
      kind: "stack" as const,
      direction: "horizontal" as const,
      children: [
        { kind: "button", label: "Rename", handler: { kind: "dispatch", actionId: action.id } },
        { kind: "button", label: "Open", handler: { kind: "navigate", route: "items", arguments: [] } },
        { kind: "button", label: "Expand", handler: { kind: "set", stateId: "local-state.card", field: "expanded", value: literal(true) } },
        { kind: "slot", name: "context", fallback: [text("none")] },
      ],
    }],
  };

  const view = {
    ...parsedNodeFixtures.view,
    id: "view.items",
    name: "ItemsView",
    title: "Items",
    renderTree: [{
      kind: "scroll" as const,
      axis: "vertical" as const,
      identity: "items-scroll",
      children: [
        {
          kind: "repeat",
          identity: "items-repeat",
          item: "item",
          collection: { kind: "path", root: "data", segments: ["items"], target: { kind: "builtin", name: "data" } },
          children: [{
            kind: "componentInstance",
            id: "view.items.instance.card",
            componentId: component.id,
            bindings: [],
            slots: [{ slot: "context", children: [text("context")] }],
            children: [],
            variants: [],
          }],
          loading: [text("loading")],
          empty: [text("empty")],
          error: [text("error")],
        },
        {
          kind: "conditional",
          identity: "items-conditional",
          condition: literal(true),
          children: [text("shown")],
          alternate: [text("hidden")],
        },
        { kind: "conditional", condition: literal(true), children: [text("always")], alternate: [] },
        {
          kind: "gesture",
          identity: "items-gesture",
          gesture: "swipe",
          assignments: [{ stateId: "local-state.card", field: "offset", source: "offsetX" }],
          children: [text("swipe me")],
        },
        {
          kind: "gesture",
          gesture: "drag",
          assignments: [{ stateId: "local-state.card", field: "dragged", source: "offsetY" }],
          children: [text("drag me")],
        },
        {
          kind: "form",
          identity: "items-form",
          id: "view.items.form",
          actionId: action.id,
          fields: [
            { name: "title", label: "Title", input: "text", required: true, options: [] },
            { name: "note", label: "Note", input: "text", required: false, options: [] },
          ],
          submitLabel: "Save",
        },
        {
          kind: "form",
          id: "view.items.optional-form",
          actionId: action.id,
          fields: [{ name: "note", label: "Note", input: "text", required: false, options: [] }],
          submitLabel: "Save",
        },
        { kind: "grid", columns: 2, responsiveColumns: [], children: [text("grid")] },
        { kind: "split", children: [text("left"), text("right")] },
        { kind: "overlay", children: [text("overlay")] },
        { kind: "image", source: literal("https://example.com/a.png"), alt: literal("a"), fit: "cover" },
      ],
    }],
  };
  const emptyView = { ...parsedNodeFixtures.view, id: "view.empty", name: "EmptyView", title: "Empty", renderTree: [] };

  const localState = {
    ...parsedNodeFixtures.localState,
    id: "local-state.card",
    name: "CardState",
    fields: [{ name: "expanded", valueType: { kind: "primitive" as const, name: "boolean" as const } }],
  };
  const derivedState = {
    ...parsedNodeFixtures.derivedState,
    id: "derived-state.card",
    name: "CardSummary",
    expression: localPath("expanded", "derived-state.card"),
    valueType: { kind: "primitive" as const, name: "string" as const },
  };
  const layout = { ...parsedNodeFixtures.layout, id: "layout.shell", name: "Shell", regions: ["main"] };
  const navigation = {
    ...parsedNodeFixtures.navigation,
    id: "navigation.app",
    name: "AppNavigation",
    startRoute: "items",
    presentation: "tabs" as const,
    placement: "bottom" as const,
  };
  const designToken = {
    ...parsedNodeFixtures.designToken,
    id: "design-token.primary",
    name: "Primary",
    role: "color.primary",
    category: "color" as const,
    values: [{ mode: "light", value: "#fff" }, { mode: "dark", value: "#000" }],
  };
  const designSystem = {
    ...parsedNodeFixtures.designSystem,
    id: "design-system.main",
    name: "MainDesign",
    template: "shadcn",
    assetIds: [],
    tokenIds: [designToken.id],
    modes: ["light", "dark"],
    defaultMode: "light",
  };

  const nodes: Node[] = [
    root, capability, role, identity, session, policy,
    owner, item, title, persistence, event,
    query, plainQuery, mutation, looseMutation, transaction, audit,
    action, boundEffect, namedEffect, handler,
    workflow, idleWorkflow, job, plainJob, schedule, orphanSchedule,
    guardedWebhook, simpleInbound, retryingOutbound, plainOutbound,
    rateLimit, idempotency, cache, searchIndex, vectorIndex,
    serverState, subscription, idleSubscription, outbox,
    process, saga, consistency, sync, migration, bareMigration,
    spec, property, scenario, emptyScenario,
    agent, unscopedAgent, handoff, collaboration,
    budget, observe, quietObserve, classification, consent,
    component, view, emptyView, localState, derivedState,
    layout, navigation, designToken, designSystem,
  ] as Node[];

  const edges: ApplicationIr["edges"] = [
    { kind: "grants", from: role.id, to: capability.id },
    { kind: "holdsRole", from: session.id, to: role.id },
    { kind: "represents", from: session.id, to: identity.id },
    { kind: "provides", from: session.id, to: capability.id },
    { kind: "stores", from: persistence.id, to: owner.id },
    { kind: "stores", from: persistence.id, to: item.id },
    { kind: "contains", from: item.id, to: title.id },
    { kind: "reads", from: query.id, to: item.id },
    { kind: "requires", from: query.id, to: capability.id },
    { kind: "authorizes", from: policy.id, to: query.id },
    { kind: "writes", from: mutation.id, to: item.id },
    { kind: "requires", from: mutation.id, to: capability.id },
    { kind: "emits", from: mutation.id, to: event.id, payload: {} },
    { kind: "audits", from: audit.id, to: mutation.id },
    { kind: "includes", from: transaction.id, to: mutation.id },
    { kind: "invokes", from: action.id, to: mutation.id },
    { kind: "dispatches", from: component.id, to: action.id },
    { kind: "handles", from: boundEffect.id, to: event.id },
    { kind: "handles", from: namedEffect.id, to: event.id },
    { kind: "triggeredBy", from: workflow.id, to: event.id },
    { kind: "schedules", from: workflow.id, to: job.id, order: 1 },
    { kind: "schedules", from: workflow.id, to: plainJob.id, order: 0 },
    { kind: "fires", from: schedule.id, to: workflow.id },
    { kind: "webhookEvent", from: retryingOutbound.id, to: event.id },
    { kind: "webhookEvent", from: plainOutbound.id, to: event.id },
    { kind: "limits", from: rateLimit.id, to: query.id },
    { kind: "governsIdempotency", from: idempotency.id, to: action.id },
    { kind: "cachesQuery", from: cache.id, to: query.id },
    { kind: "invalidatedBy", from: cache.id, to: event.id },
    { kind: "indexesEntity", from: searchIndex.id, to: item.id },
    { kind: "refreshesSearchIndex", from: searchIndex.id, to: event.id },
    { kind: "indexesVectorEntity", from: vectorIndex.id, to: item.id },
    { kind: "refreshesVectorIndex", from: vectorIndex.id, to: event.id },
    { kind: "subscribes", from: subscription.id, to: event.id },
    { kind: "refreshes", from: subscription.id, to: serverState.id },
    { kind: "binds", from: view.id, to: serverState.id },
    { kind: "renders", from: view.id, to: component.id },
    { kind: "ownedBy", from: localState.id, to: component.id },
    { kind: "exposesTo", from: derivedState.id, to: component.id },
    { kind: "derivesFrom", from: derivedState.id, to: localState.id, field: "expanded" },
    { kind: "usesLayout", from: navigation.id, to: layout.id },
    { kind: "places", from: layout.id, to: view.id, region: "main" },
    {
      kind: "routes",
      from: navigation.id,
      to: view.id,
      name: "items",
      path: "/items",
      order: 0,
      tab: true,
      requiredCapabilityId: capability.id,
    },
    { kind: "routes", from: navigation.id, to: emptyView.id, name: "empty", path: "/empty", order: 1, tab: false },
  ];

  return { schemaVersion: 1, root: root.id, nodes, edges, authorization, authentication: null };
}

const plan: TestPlanIr = lowerToTestPlan(completeApplication());

function cases(kind: string): TestCase[] {
  return plan.suites.flatMap((suite) => suite.cases).filter((testCase) => testCase.kind === kind);
}

describe("test-plan lowering over a graph that uses every node and render family", () => {
  it("plans both webhook directions with and without replay and retry policy", () => {
    expect(cases("webhook-signature").map((testCase) => testCase.sourceNodeIds[0]))
      .toEqual(["webhook.inbound", "webhook.inbound-simple"]);
    expect(cases("webhook-replay").map((testCase) => testCase.sourceNodeIds[0])).toEqual(["webhook.inbound"]);
    const deliveries = cases("webhook-delivery");
    expect(deliveries.map((testCase) => testCase.assertions[0]?.kind)).toEqual(["retried", "noErrors"]);
  });

  it("plans each process transition shape, timeout, and compensation", () => {
    const vias = cases("process-transition")
      .flatMap((testCase) => testCase.steps)
      .map((step) => (step.kind === "advanceProcess" ? step.via.kind : step.kind));
    expect(vias.sort()).toEqual(["event", "operation", "unconditional"]);
    expect(cases("process-timeout")).toHaveLength(1);
    expect(cases("process-compensation")).toHaveLength(1);
  });

  it("plans a rollback only where a failure could leave a partial write", () => {
    const rollbacks = cases("rollback");
    expect(rollbacks.map((testCase) => testCase.sourceNodeIds[0])).toEqual(["mutation.rename-item"]);
    expect(rollbacks[0]?.steps.find((step) => step.kind === "failOperation"))
      .toEqual({ kind: "failOperation", operationId: "mutation.rename-item", via: { kind: "write", entityId: "entity.owner" } });
  });

  it("plans optional halves of jobs, schedules, effects, subscriptions, and migrations", () => {
    expect(cases("job-retry").map((testCase) => testCase.assertions.length)).toEqual([2, 1]);
    expect(cases("schedule").map((testCase) => testCase.assertions[0]?.kind)).toEqual(["workflowRan", "noErrors"]);
    expect(cases("effect").map((testCase) => testCase.assertions.length)).toEqual([2, 1]);
    expect(cases("subscription").map((testCase) => testCase.assertions[0]?.kind)).toEqual(["noErrors", "stateUpdated"]);
    expect(cases("migration").map((testCase) => testCase.assertions[0]?.kind)).toEqual(["expression", "noErrors"]);
    expect(cases("scenario").map((testCase) => testCase.assertions[0]?.kind)).toEqual(["noErrors", "expression"]);
    expect(cases("outbox")).toHaveLength(1);
    expect(cases("workflow").map((testCase) => testCase.assertions.map((assertion) => assertion.kind)))
      .toEqual([["workflowRan"], ["workflowRan", "jobsScheduled"]]);
  });

  it("plans every render family the view declares", () => {
    expect(cases("collection-loading")).toHaveLength(1);
    expect(cases("collection-empty")).toHaveLength(1);
    expect(cases("collection-error")).toHaveLength(1);
    expect(cases("conditional")).toHaveLength(1);
    expect(cases("form-validation")).toHaveLength(1);
    expect(cases("form-submit")).toHaveLength(2);
    expect(cases("gesture").map((testCase) => testCase.steps[1]))
      .toMatchObject([{ interaction: "drag" }, { interaction: "swipe" }]);
    expect(cases("component-variant")).toHaveLength(1);
    expect(cases("component-slot")).toHaveLength(1);
    expect(cases("component-action")).toHaveLength(1);
    expect(cases("component-state")).toHaveLength(1);
    expect(cases("view").map((testCase) => testCase.sourceNodeIds[0])).toEqual(["view.empty", "view.items"]);
  });

  it("plans navigation guards, theming, and state isolation", () => {
    expect(cases("route-guard").map((testCase) => testCase.assertions[0]))
      .toEqual([{ kind: "denied", reason: "anonymous" }]);
    expect(cases("theme").map((testCase) => testCase.tags[1])).toEqual(["dark", "light"]);
    expect(cases("local-state")[0]?.assertions).toEqual([
      { kind: "stateUpdated", stateId: "local-state.card", field: "expanded" },
    ]);
    expect(cases("derived-state")[0]?.assertions[0]).toMatchObject({ kind: "expression", always: true });
  });

  it("plans agents with and without a matching capability actor", () => {
    const tasks = cases("task");
    expect(tasks.map((testCase) => testCase.actorId)).toEqual(["actor.role-admin", "actor.system"]);
    expect(cases("guard")).toHaveLength(1);
    expect(cases("refusal").map((testCase) => testCase.sourceNodeIds.length)).toEqual([2, 2]);
  });

  it("plans budgets, telemetry, and governance with optional fields absent", () => {
    expect(cases("budget").flatMap((testCase) => testCase.assertions))
      .toContainEqual({ kind: "budgetWithin", metric: "databaseQueries", operator: "<=", value: 5 });
    expect(cases("observability").map((testCase) => testCase.assertions.length)).toEqual([3, 2]);
    expect(cases("governance")[0]?.assertions[0]).toMatchObject({
      kind: "rubric",
      criteria: expect.arrayContaining(["encryption not required", "not exportable", "not erasable"]),
    });
    expect(cases("consent")[0]?.assertions[0]).toMatchObject({
      kind: "rubric",
      criteria: ["no marketing use without consent", "consent is not revocable"],
    });
  });

  it("covers every verifiable node in the graph", () => {
    expect(plan.uncovered).toEqual([]);
    expect(plan.diagnostics).toEqual([]);
    expect(plan.seedOrder).toEqual(["fixture.entity-owner", "fixture.entity-item"]);
  });
});
