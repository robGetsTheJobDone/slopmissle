# Application IR roadmap

The canonical IR is a typed semantic graph. Its original seven layers classify
the portable application semantics below; they are not nested storage
containers and do not determine code ownership. The current schema also accepts
operational, deployment, extension, governance, verification, and advanced
nodes described in the next section. Therefore the seven-layer vocabulary is a
stable semantic core, not an exhaustive list of every canonical node kind.

```text
Application IR
├── Domain
│   ├── Types           ← implemented
│   ├── Entities        ← implemented
│   ├── Relations       ← implemented
│   └── Invariants      ← implemented
├── Data
│   ├── Queries         ← implemented
│   ├── Mutations       ← implemented
│   ├── Transactions    ← implemented
│   └── Subscriptions   ← implemented
├── Behavior
│   ├── Actions         ← implemented
│   ├── Events          ← implemented
│   ├── Effects         ← implemented
│   └── Workflows       ← implemented
├── Interface
│   ├── Components      ← implemented
│   ├── Layouts         ← implemented
│   ├── Views           ← implemented
│   ├── Navigation      ← implemented
│   ├── Design tokens   ← implemented
│   ├── Design assets   ← implemented
│   └── Design systems  ← implemented
├── State
│   ├── Local state     ← implemented
│   ├── Session state   ← implemented
│   ├── Derived state   ← implemented
│   └── Server state    ← implemented
├── Security
│   ├── Identity        ← implemented
│   ├── Roles           ← implemented
│   ├── Policies        ← implemented
│   └── Capabilities    ← implemented
└── Runtime
    ├── Persistence      ← implemented
    ├── Jobs             ← implemented
    ├── Integrations     ← implemented
    └── Deployment       ← implemented
```

The machine-readable vocabulary and implementation-status manifest in
`packages/ir/src/vocabulary.ts` cover this core. Every listed core concept has a
concept-specific Zod schema; none currently use the former generic stub
contract.

## Canonical node families beyond the core

The authoritative set of accepted node kinds is the `nodeSchema` union in
`packages/ir/src/index.ts`, backed by schemas under `packages/ir/src/layers`.
The exhaustive `canonicalNodeCatalog` in `packages/ir/src/node-catalog.ts`
classifies all 73 current node kinds across 18 families. In addition to the
seven-layer core, the main extensions are:

| Catalog family | Additional node kinds |
| --- | --- |
| Structural | `application`, `field` |
| Domain and runtime extensions | `function`, `externFunction`, `externHandler` |
| Retrieval | `searchIndex`, `vectorIndex`, `embeddingProvider` |
| Runtime resources | `asset`, `blobStore`, `queryCache`, `keyValueStore` |
| Languages | `localization`, `translation` |
| Operations | `schedule`, `configuration`, `featureFlag`, `outbox`, `mcpServer`, `rateLimit`, `idempotencyPolicy`, `webhook`, `audit` |
| Deployment | `blobAdapter`, `cacheAdapter`, `keyValueAdapter`, `schedulerAdapter`, `searchAdapter`, `vectorAdapter` |
| Agents and orchestration | `agent`, `handoff`, `process`, `consistency`, `saga` |
| Evolution and collaboration | `migration`, `deprecation`, `sync`, `collaboration` |
| Verification and observability | `spec`, `semanticTest`, `property`, `observe`, `performanceBudget` |
| Governance | `classification`, `consent` |

These nodes are canonical because the compiler preserves their identity,
references, and constraints. Intent nodes remain provider-neutral; adapter nodes
describe the deployment contracts available to a target. Inclusion in the
schema does not imply identical execution coverage across every target.
Depending on the concept, current support may consist of schema validation and
semantic analysis, runtime assembly requirements, generated contracts, or
complete adapter-backed execution. The relevant target package and vertical
tests are authoritative for executable coverage.

The catalog records support independently for schema acceptance, authoring
lowering, semantic analysis, target lowering, and runtime execution. A stage may
be `supported`, `partial`, `not-applicable`, or `not-claimed`; support at one
stage does not imply support at a later stage. TypeScript exhaustiveness and a
schema-parity test require every new `NodeKind` to receive catalog metadata.

Provider selection and credentials remain outside portable application
semantics. A build target selects a deployment separately from `ApplicationIr`,
and adapter declarations contain configuration-key contracts rather than secret
values.

If a new core concept is introduced, it should first receive a named schema,
legal graph relationships, semantic invariants, and a vertical compiler test.
Do not infer feature completeness merely from a node being accepted and
serialized by the canonical schema.

## Current semantic slice

```text
Application
├── contains ──▶ Entity
│                └── contains ──▶ Field
├── contains ──▶ Query
│                ├── parameters / cardinality / result type
│                ├── reads ─────▶ Entity
│                ├── traverses ─▶ Relation
│                ├── filter / order / page / group / select expressions
│                └── requires ──▶ Capability
└── contains ──▶ View
                 ├── binds ─────▶ Query
                 └── renderTree ─▶ ComponentInstance
                                      └── instantiates ─▶ Component

Component
├── props / slots / variants
├── renderTree ─▶ RenderNode (recursive)
└── dispatches ─▶ Action

Action
└── invokes ────▶ Mutation

Mutation
├── statements ─▶ Let | Query | Create | Update | Delete | Assert | Invoke | Emit | Return
├── queries ────▶ Query
├── writes ─────▶ Entity
├── calls ──────▶ Integration
├── emits ──────▶ Event
└── requires ───▶ Capability

Relation
├── relatesFrom ▶ Entity
└── relatesTo ──▶ Entity

Invariant
└── constrains ─▶ Field

Transaction
├── includes ───▶ Mutation
└── uses ───────▶ Persistence

Persistence
└── stores ─────▶ Entity

Mutation
└── emits ──────▶ Event

Effect
└── handles ────▶ Event

Workflow
├── triggeredBy ▶ Event
└── schedules ──▶ Job (ordered)

Subscription
├── subscribes ─▶ Event
└── refreshes ──▶ ServerState

ServerState
└── binds ──────▶ Query

View
└── binds ──────▶ ServerState

ShellLayout
└── places ─────▶ View (named region)

Navigation
├── usesLayout ─▶ ShellLayout
└── routes ─────▶ View (name, path, order)

LocalState
└── ownedBy ────▶ Component

DerivedState
├── derivesFrom ▶ LocalState (field)
└── exposesTo ──▶ Component

SessionState
├── represents ─▶ Identity
├── holdsRole ──▶ Role
└── provides ───▶ Capability

Job
└── calls ───────▶ Integration (operation)

Deployment
└── bindsIntegration ─▶ Integration (configuration key)

Role
└── grants ─────▶ Capability

Policy
├── appliesTo ──▶ Identity
├── requiresRole ▶ Role
└── authorizes ─▶ Query | Mutation
```

The separation is intentional:

- Domain describes durable business meaning.
- Data describes how application capabilities read that domain.
- Interface consumes data capabilities without owning persistence semantics.
- Behavior connects interface intent to data mutations.
- State gives views a query-backed reactive boundary; generated clients can realize it through the framework-neutral runtime cache without selecting a UI framework or transport subscription protocol.
- Security proves a path from principal identity and role to every capability required by a protected query or mutation.
- Relational lowering depends on the canonical graph, not on the Langium AST; dialect emitters depend only on Relational IR.

## Identity and serialization

Declarations accept an optional explicit `identity` string. When present, that ID survives renaming the declaration; name-derived IDs remain a convenience fallback for prototypes. `serializeIr` emits a deterministic, validated JSON representation, and `parseSerializedIr` validates it on the way back in.

## Rules for growing the IR

1. Add a concept only with a real vertical use case.
2. Define its node schema and legal edge matrix.
3. Add semantic checks that Zod cannot express.
4. Lower authoring syntax into the canonical graph.
5. Make generators consume target-specific projections, never authoring AST nodes.
6. Keep generated artifacts disposable.

## Recursive type rules

Every value-bearing declaration uses the same recursive `TypeExpression`: primitive, named, optional, list, entity reference, object, or union. Named types are durable semantic aliases rather than target-language typedefs. Analysis rejects missing references, named-type cycles, duplicate object fields, duplicate union members, contradictory field optionality, and references to entities outside the selected persistence boundary.

Targets interpret this canonical structure independently. TypeScript emits aliases and structural types; relational lowering maps primitives and references to native columns and structural values to JSON (`jsonb` in PostgreSQL and validated `text` in SQLite). The Langium authoring AST remains a parsing concern and is normalized into this representation before analysis or generation.

## Query invariant

A query declares typed parameters with optional literal defaults, one source entity and alias, zero or more relation-backed traversals, an optional boolean predicate, ordered sort expressions, limit/offset pagination, grouping expressions, computed named selections, explicit `one`, `optionalOne`, `many`, or `page` cardinality, an optional declared result type, and capability requirements.

The expression algebra contains typed literals and paths, boolean and comparison operators, string containment, integer arithmetic, unary operators, and `count`, `sum`, `average`, `minimum`, and `maximum` aggregates. Analysis resolves aliases through domain relations, type-checks every expression, validates parameter defaults and page bounds, enforces grouped-versus-aggregated selections, and proves object-shaped projections against their declared result type. A `page` query must be bounded by a limit.

TypeScript generation emits parameter interfaces, result contracts for every cardinality, query descriptors, and executable runtime calls. Secured queries authorize the principal before crossing the runtime query port. The canonical graph and generated contracts do not select SQL syntax, an ORM, a filtering library, or a transport protocol.

## Shared expression invariant

Queries, mutation statements, component bindings, component conditions, repeat collections, text values, and navigation arguments use one canonical `Expression` algebra. It contains literals, paths, binary and unary operators, aggregates, calls, conditionals, objects, and lists. The old query-specific name remains only as a compatibility alias; the canonical schema and authoring grammar are shared.

Expression consumers provide their own scope and expected type. Query analysis resolves parameters and entity aliases. Mutation analysis resolves parameters and sequential `let` bindings. UI render trees preserve expressions for the renderer and the next binding-analysis slice. This separation keeps expression meaning portable while allowing each context to enforce the symbols it owns.

Keywords are contextual where practical, and field paths may use backticks when a domain name collides with language syntax—for example, `restaurant.\`order\``. Lowering removes the escape markers, so canonical identities and generated targets retain the domain name `order`.

## Provider expression IR

Canonical serialization includes a versioned, provider-neutral expression manifest. It normalizes native function bodies and their query, invariant, and mutation call sites into explicit scalar arithmetic, relation access, collection projection, element-wise arithmetic and broadcasting, aggregates, resolved calls, and value types. Relation expressions retain the stable relation ID and cardinality, so a database adapter never has to infer whether `order.items` means a JSON member or a relational collection.

Every native function records purity, determinism, direct dependencies, recursive groups, and the capabilities needed to execute it. Extern calls retain their declared purity and determinism. `inlineProviderFunctions` expands non-recursive native calls after substituting typed arguments and rejects recursion explicitly. `analyzeProviderCompatibility` computes transitive requirements and extern bindings for both declarations and call sites, producing `provider`, `application`, or `rejected` decisions. Application fallback is therefore an explicit target policy rather than a silent change in semantics.

The relational package translates this manifest through `emitProviderSqlExpression` and `emitProviderSqlQuery`. PostgreSQL exposes `emitPostgresExpression` and `emitPostgresQuery`; SQLite exposes the equivalent `emitSqliteExpression` and `emitSqliteQuery`. Native calls are inlined before translation. Relation-backed projections become correlated subqueries, vector arithmetic becomes row arithmetic, and aggregates use `coalesce(..., 0)` to preserve Slopmissle's empty-collection semantics. Parameters remain bound placeholders (`$n` in PostgreSQL and `?n` in SQLite). Recursive functions, extern functions without a provider binding, unrelated collection operands, and expression shapes that cannot be represented safely fail explicitly instead of falling back to application execution.

`createPostgresDatabasePlan` and `createSqliteDatabasePlan` produce a versioned executable database manifest. Each query records its source ID, precompiled SQL, ordered typed parameters and defaults, row codec, cardinality, page lookahead metadata, and entity/function/relation/extern dependencies. Entity records map semantic field names to physical columns. Mutation plans contain ordered SQL, nested-query, assertion, and return steps and always execute through a transaction boundary. The CLI writes this artifact with `--database-plan`; optional `--extern-sql-bindings` JSON maps extern declaration IDs to SQL function names plus matching purity and determinism contracts.

`createPostgresDatabaseAdapter` and `createSqliteDatabaseAdapter` consume the manifest directly. They validate and bind inputs, decode driver-specific booleans and numerics, restore semantic field names, enforce `one`, `optionalOne`, `many`, and `page`, and expose query, create, update, delete, transaction, and compiled-mutation operations. Page plans fetch one extra row to compute `hasMore`. SQLite uses `BEGIN IMMEDIATE`; PostgreSQL acquires a transaction client and preserves it across nested adapter calls. Failed assertions and driver errors roll back the complete mutation. Integration invocations and event publication remain application-runtime effects and are rejected inside a database-only mutation plan.

## Mutation statement-tree invariant

A generalized mutation declares typed parameters, an optional result type, capability requirements, and an explicit transaction block containing an ordered statement tree. Statements may bind query results, created entities, integration results, or expressions; create, update, and delete entities; assert boolean conditions with user-facing messages; invoke abstract integration operations; emit typed events; and return a result.

Analysis processes statements in order. It rejects undeclared or duplicate bindings, invalid query arguments, unknown entities, incorrect or missing create fields, invalid updates, non-boolean assertions, unknown integration operations, malformed event payloads, non-terminal or incorrectly typed returns, and protected query calls whose capabilities are not propagated to the mutation. Dependency edges expose every query, entity, integration, event, and capability touched by the statement tree.

TypeScript generation authorizes first and then executes the complete tree inside one `runtime.transaction` callback. Runtime ports provide query, create, update, delete, invoke, aggregate, and emit operations without selecting a database transaction API, ORM, payment SDK, or message broker. The earlier direct-update syntax remains accepted as a compatibility form.

## Domain relation and invariant rules

A relation has exactly one source and target entity, a unique source-side property, `manyToOne` cardinality, and explicit optionality. Any persistence boundary storing the source must also store the target. Relational lowering creates a UUID reference column, non-unique index, and foreign key, while TypeScript generation adds the typed relation property and an engine-neutral descriptor.

An invariant constrains exactly one integer field with a numeric comparison and a user-facing failure message. It lowers into a structured relational check rendered by each SQL dialect and into a TypeScript validation function. Constraint changes are never silently migrated; the migration planner requires an explicit strategy.

## Authorization invariant

A query or mutation with a `requires` edge is protected. For every required capability, semantic analysis must find a role that grants it and a policy that applies to an identity, requires that role, and authorizes that resource. Missing links fail compilation with `UNAUTHORIZED_QUERY` or `UNAUTHORIZED_MUTATION`; generated protected handlers authorize before querying or mutating runtime state.

## The caller in server code

A mutation that always runs for a signed-in caller (it `requires` a capability, a policy authorizes it, or an `authorization` names it) reads that caller as `principal`: `principal.id` and every claim of the session's identity. The same values may be passed to a query the mutation runs, such as `query ByOwner(principal.id)`. A mutation that could run without a caller and reads `principal` reports `MUTATION_PRINCIPAL_UNAVAILABLE`.

A record that belongs to whoever makes it uses a `create` authorization:

```slopmissle
relationship OwnedBy { resource Note  subject principal Person  field ownerId  cardinality one  mutability immutable  onCreate principal }
permission OwnNote on Note { allow relationship OwnedBy }
authorization JotOwn {
  operation Jot
  permission OwnNote
  create Note
  assign OwnedBy from principal
}
```

The mutation leaves `ownerId` out of its `create`; the server fills it with the caller's id. Before running, the permission is checked against the record as it will be made: the inputs plus every assigned field. `CREATE_AUTHORIZATION_WITHOUT_CREATE` reports a `create` authorization whose operation does not create that entity. The database plan binds the caller as a `principal` parameter source, and the generated server passes the signed-in caller to every mutation it runs.

## Public routes and operations

In an application that signs people in, every operation needs a signed-in caller by default. `public` opens one to anyone:

```slopmissle
query Events(limit: integer = 20, offset: integer = 0): page<...> { public  from ClubEvent as event ... }
mutation Subscribe(email: string): string { public  transaction { ... } }
navigation Main {
  ...
  route events at "/" view EventsScreen label "What's on" public
}
```

A public query or mutation runs with no caller: it cannot also `requires` a capability or have an authorization (`PUBLIC_OPERATION_PROTECTED`), and it cannot read `principal`. A public route cannot `requires` a capability (`PUBLIC_ROUTE_PROTECTED`), and in an application with authentication its view's data must be a public query (`PUBLIC_ROUTE_DATA_PROTECTED`).

Signed out, the web and Expo hosts open on the public routes. Navigating to a route that needs a signed-in person shows the sign-in screen, and signing in continues to that route; on the web, opening a protected address directly does the same. The manifest lists `publicQueries` and `publicActions`, and the generated server runs those without asking for a session.

## Time

Five built-ins work with time alongside `now()`. Timestamps are ISO-8601 instants and every function works in UTC, so a query, a mutation and a screen agree:

| call | result |
| --- | --- |
| `minutesBetween(a, b)`, `daysBetween(a, b)` | whole minutes or days from `a` to `b`, truncated toward zero |
| `startOfDay(t)` | midnight UTC of `t`'s day |
| `addDays(t, n)`, `addMinutes(t, n)` | `t` moved by `n`, which may be negative |

```slopmissle
query SalesToday: many<...> { from Sale as sale  where sale.soldAt >= startOfDay(now()) ... }
mutation ClockOut(shiftId: string): string { transaction { ... minutes: minutesBetween(shift.startedAt, now()) ... } }
```

A null argument gives null. Wrong argument counts or kinds report `INVALID_BUILTIN_CALL`. SQLite, PostgreSQL, the client runtime and emitted TypeScript all follow `evaluateBuiltinFunction` in `@slopmissle/ir`.

## Agents that run

An `agent` with `on` triggers runs inside the generated server on LangGraph (`createAgent` from `langchain`), so any provider LangChain supports works. The model is named as `provider:model`:

```slopmissle
type ReceiptTotal = object { receiptId: string  totalCents: integer }

agent ReceiptReader {
  model "openai:gpt-6.2-sol"
  instructions "Record every line with RecordLine. Ask with AskAbout when unsure, and stop until answered."
  on ReceiptUploaded, QuestionAnswered
  attach imageId as ReceiptPhoto
  returns ReceiptTotal into Finish
  reads Receipt, ReceiptLine, Product
  tools Stock, RecordLine, AskAbout, Confirm
  memory conversation scoped receiptId
  budget 200000 tokens per receipt
  requires ManageStock
  emits ReceiptRead
}
```

- **Triggers.** Each event named by `on` runs the agent with the event payload. `memory conversation scoped <field>` names the payload field that identifies the conversation: every trigger must carry it, and each value is one LangGraph thread, so a later event (an answer to a question the agent asked) continues the same conversation, across restarts.
- **Tools.** Queries, actions, and mutations an action invokes. They run through the same query and action path as a person, as a principal holding the roles that grant the agent's `requires` capability.
- **Attachments.** `attach <field> as <Asset>` shows the model the uploaded file the trigger names, as a LangChain standard image block. The server reads it with `readAsServer`, which is never reachable over HTTP and reads only files of that asset.
- **Structured results.** `returns <Type> into <Action>` ends the run with a value LangChain validates against the type (the provider's native structured output where supported, a tool call otherwise) and passes to the action as its input. The type's fields must be exactly the action's inputs (`AGENT_RESULT_ACTION_MISMATCH`).
- **Budgets.** Spend is the conversation's recorded token usage. `budget N tokens per …` caps tokens; a money budget needs a per-million-token price for the model in `SLOPMISSLE_AGENT_PRICES` (JSON, by declared model), and without one the agent does not run.
- **Storage.** Conversations live in a LangGraph checkpointer for the target's database: SQLite through Node's built-in `node:sqlite` (`.data/agents.sqlite`, or `SLOPMISSLE_AGENT_DIR`), PostgreSQL through `DATABASE_URL`.

The generator adds the pinned LangChain packages and the provider package for each model (`@langchain/openai`, `@langchain/anthropic`). Diagnostics: `AGENT_MODEL_PROVIDER_REQUIRED`, `INVALID_AGENT_TRIGGER`, `AGENT_TRIGGER_FIELD_MISSING`, `INVALID_AGENT_ATTACHMENT`, `AGENT_TOOL_NOT_RUNNABLE`, `AGENT_RESULT_ACTION_MISMATCH`. An event an agent runs on counts as consumed.

## Transactional event invariant

A legacy direct-update mutation belongs to at most one external transaction declaration; a statement-tree mutation carries its own explicit transaction scope. Emitted payloads are checked against the event's required fields and recursive types, and every declared event must have both an emitter and at least one effect, subscription, or workflow consumer. The TypeScript target performs authorization before entering the transaction callback.

## Reactive state invariant

A subscription consumes exactly one typed event and must refresh at least one server-state node. Server state binds exactly one query and must have at least one incoming refresh path. Views may bind server state for reactive data or bind a query directly for compatibility. TypeScript generation emits transport-neutral subscription, server-state, and view descriptors; a runtime may implement them with push delivery, polling, invalidation, or another strategy.

## Durable workflow invariant

A workflow is triggered by exactly one typed event and schedules one or more jobs in a unique, contiguous order. Each job must belong to at least one workflow and declares background execution, a non-negative retry count, and fixed or exponential backoff. Workflows select `halt` or `continue` failure behavior. TypeScript generation emits engine-neutral descriptors, leaving queues, workers, persistence, leases, and orchestration engines to the runtime.

## Component render-tree invariant

A component is a reusable definition with typed props, named slots, declared variants, an emitted-event contract, and a recursive render tree. A view contains component instances rather than bare definition references. Each instance has a stable identity, binds required props exactly once, fills only declared slots, selects only declared variants, and may contain child render nodes.

The render algebra includes vertical and horizontal stacks, grids with responsive column declarations, splits, overlays, scroll containers, slots with fallbacks, nested component instances, conditions, repeats, text, and buttons. Button handlers dispatch typed actions with named inputs or navigate by route name. Canonical analysis rejects missing definitions, duplicate instance identities, invalid prop bindings, invalid slot fills, invalid variants, undeclared rendered slots, direct component recursion, and unknown navigation routes. TypeScript generation emits props interfaces and plain recursive descriptors; it does not select a renderer, component framework, CSS system, or platform widget toolkit.

Interface expressions are analyzed in lexical scopes. Components receive typed prop roots, component-owned local and derived values under `state`, and authenticated session data under `session`. Views receive the exact result of their bound query or server state under `data`; cardinality distinguishes singular, optional, list, and page-envelope values. Repeats require a list and introduce a typed item symbol only within their children. Conditions require booleans, text requires a renderable primitive, instance bindings must be assignable to their declared prop types, and navigation arguments must exactly satisfy the string parameters declared by `:name` route segments. These checks operate entirely on canonical expressions and route edges without selecting a renderer or router.

Components may read keyed invocation state only for actions they dispatch. The expression form is `actionState.ActionName.member(object { ...input })`, where `member` is `status`, `pending`, `pendingCount`, or `error`. The object and a dispatch handler's named arguments are both checked against the exact inputs of the action's invoked mutation: duplicate, missing, additional, and incorrectly typed values fail compilation.

`pending` is boolean, `pendingCount` is integer, `status` is string, and `error` is optional string for safe rendering. Application IR keeps these as canonical call expressions. UI lowering resolves each dependency to its prop, data, state, session, repeat, or action-state source, so downstream runtime code does not need to rediscover binding scope.

```slopmissle
component RestaurantToggle(id: string, active: boolean) {
  stack vertical {
    when actionState.ToggleRestaurantActive.pending(object {
      id: id
      active: not active
    }) {
      text "Saving restaurant"
    }
    text actionState.ToggleRestaurantActive.error(object {
      id: id
      active: not active
    })
    button "Toggle" {
      dispatch ToggleRestaurantActive(id: id, active: not active)
    }
  }
}
```

### UI target IR

Application IR preserves interface meaning and author intent. `packages/ui` lowers component and view render trees into a dedicated, strict UI IR: layouts become normalized containers; expressions carry resolved dependency metadata; dispatch and navigation handlers become explicit controls; conditions have two branches; repeats own lexical bodies; and component instances expose normalized props and slots.

Every normalized node also carries semantic presentation, accessibility, and interaction intent. Presentation selects a recipe, variant, tone, emphasis, density, and semantic token roles. Accessibility declares a framework-neutral role, label or description when available, live-announcement behavior, focus intent, and visibility to assistive technology. Interaction records whether a node is focusable and operable. Lowering infers safe defaults—for example, dispatched controls are accessible buttons, navigation controls are links, and action-state text is a polite status announcement.

The UI document declares the capabilities a renderer must support. `assertUiTargetCapabilities` rejects targets missing required layout, action, navigation, repetition, conditional, slot, component, or reactivity features. `--ui-ir` emits a deterministic JSON snapshot for inspection, testing, and renderer conformance.

UI IR deliberately contains no JSX, hooks, HTML elements, CSS class names, React imports, React Native primitives, Expo Router APIs, or Preact signals. Those belong in renderer hosts. React, Preact, and Expo consume the same Renderer Plan and differ only in their final semantic-primitive realization.

### Reactive view models

The runtime evaluates UI IR into a reactive, renderer-neutral tree. Text values become primitives, conditions select one resolved branch, repeats expand with lexical item scopes, component bindings become concrete props, and controls contain evaluated action inputs or navigation arguments. Normalized containers, slots, instances, and variants retain their structural meaning.

Roots may be static values or `RuntimeReactiveValue` sources. Generated component factories type prop roots exactly and add the component's combined local/derived `state` plus authenticated `session` when available. The generic host uses the same mechanism for query-backed `data`, so query-cache adapters can expose results without coupling evaluation to the cache implementation.

Action-state dependencies are dynamic. Each evaluation records the canonical action name and evaluated input, subscribes through `RuntimeActionStateStore`, and reconciles those subscriptions after every root change. When a prop changes the action input, the old key is unsubscribed and the new key becomes authoritative. Disposal removes every root and action subscription deterministically.

```ts
const restaurant = createRuntimeMutableReactiveValue(summary);
const state = createRuntimeMutableReactiveValue({
  showInactive: false,
  hideInactive: true,
});
const viewModel = createRestaurantToggleViewModel(application, {
  restaurant,
  state,
});

const stop = viewModel.subscribe(({ tree }) => renderer.update(tree));
restaurant.set({ ...restaurant.read(), active: false });
stop();
viewModel.dispose();
```

The evaluator provides no DOM, component lifecycle, diffing algorithm, CSS mapping, router, or platform widgets. Generated component factories embed their lowered UI surface rather than sending canonical Application IR render nodes directly to the runtime.

### Renderer Plan and Host Contract

`packages/renderer` lowers each reactive view-model snapshot into a strict Renderer Plan. Conditions become deterministically identified fragments, while repetitions retain a first-class collection boundary with keyed items. Component props and slots are concrete, text is renderable, and controls carry complete action or navigation commands. Plans have a surface identity, monotonic revision, and the exact UI capabilities required from a host. Their deterministic serializer supports snapshots without encoding a framework.

One universal renderer realizes that plan through `RendererHost<TNode, TTarget>`. The contract exposes semantic creation operations for containers, text, controls, components, slots, and fragments plus mount, update, and unmount lifecycle operations. Action dispatch and navigation are injected command handlers, so hosts do not own application behavior.

```ts
const target = createInMemoryRendererTarget();
const mounted = mountReactiveRenderer(
  viewModel,
  {
    surfaceId: "component.restaurant-toggle",
    surfaceName: "RestaurantToggle",
    capabilities: ui.capabilities,
  },
  target,
  inMemoryRendererHost,
  {
    dispatch: command => application.actions[command.action](command.input),
    navigate: command => navigation.open(command.route, command.arguments),
  },
);

mounted.dispose();
```

The in-memory reference host records semantic nodes and lifecycle transitions without a DOM or native toolkit. `runRendererHostConformance` exercises primitive realization, action routing, navigation routing, monotonic updates, and deterministic idempotent unmounting. Future React, Preact, and Expo packages implement this same host contract and supply a conformance driver; no compiler branch or target-specific Renderer Plan is required.

### Style templates and component catalogs

A renderer style template maps semantic selectors to component-catalog bindings. Selectors match renderer primitive, recipe, and variant, with `*` wildcards for reusable defaults. A resolved binding contains an opaque component key, catalog variant, semantic-token mapping, and small declarative property bag. Application IR and UI IR never contain library component imports, class names, DOM attributes, or native style props.

Templates are ordinary validated data and support extension with selector replacement. A shadcn-oriented template can map the semantic primary control to its `Button` catalog entry, while an Ant Design template can map the same intent to its own `Button` entry. Both consume the identical Renderer Plan:

```ts
const shadcn = extendRendererStyleTemplate(
  semanticRendererStyleTemplate,
  {
    id: "shadcn",
    name: "shadcn",
    entries: [{
      selector: {
        primitive: "control",
        recipe: "control",
        variant: "primary",
      },
      component: "Button",
      resolvedVariant: "default",
      tokenBindings: {
        "control.background": "color.primary",
        "control.foreground": "color.on-primary",
        "control.radius": "radius.control",
        "control.spacing": "spacing.control",
      },
      properties: { size: "default" },
    }],
  },
);
```

`createRendererStyleTemplate` rejects duplicate selectors. Exact matches outrank wildcard entries, inherited selectors provide fallbacks, and `assertRendererStyleTemplateCoverage` rejects a template before mounting if any plan node lacks a recipe. Hosts receive both the resolved style binding and the original semantic accessibility and interaction intent; only the final host translates those into DOM, React Native, or another platform vocabulary.

### Design tokens and theme modes

Design tokens are canonical Application IR nodes with stable identity, a unique semantic role, a typed category, and values for every theme mode. The initial categories are `color`, `spacing`, `radius`, `typography`, `duration`, and `number`. Every token must define light and dark modes; all tokens in an application must expose the same mode set. Numeric categories reject strings and negative values, while color and typography categories require strings.

```slopmissle
designToken PrimaryColor identity "token.color.primary" {
  role "color.primary"
  category color
  light "#18181b"
  dark "#fafafa"
}

designToken ControlRadius {
  role "radius.control"
  category radius
  light 6
  dark 6
}
```

UI lowering collects canonical tokens into a deterministic theme document containing its available modes and token values. TypeScript generation emits literal design-token descriptors, an `ApplicationThemeMode` union, and `applicationTheme`. Selecting a mode at renderer mount time resolves each style-template token binding to a concrete value:

```ts
mountReactiveRenderer(
  viewModel,
  surface,
  target,
  host,
  commands,
  shadcn,
  { theme: ui.themes[0], mode: "dark" },
);
```

Resolution accepts a canonical token ID, declaration name, or semantic role. Unknown tokens, unsupported modes, and tokens missing the selected mode fail template preflight before the host mounts. The resolved host binding retains both token references and concrete values, allowing one host to emit CSS variables, another to pass component-library theme values, and Expo to build native style objects without changing the Renderer Plan.

### Design styles

A `designStyle` gives one authored `style "…"` name its look. It is the default way to style an application; the project-owned `styles.css` / `styles.ts` files remain as an escape hatch layered on top.

```slopmissle
designStyle Chip identity "design-style.bistro.chip" {
  variant "chip"
  background PrimaryColor
  foreground "#ffffff"
  paddingX 12
  paddingY 4
  radius ControlRadius
  fontWeight 700
  elevation 1
  on hover { opacity 90 }
  on pressed { opacity 70 }
  on disabled { opacity 40 }
  at Tablet { paddingX 16 }
}
```

The property vocabulary is closed. Every property lowers to both CSS and React Native unless the last column says otherwise:

| Kind | Properties | Token categories | Literal | Native |
| --- | --- | --- | --- | --- |
| colour | `background`, `foreground`, `borderColor` | `color` | hex string or `"transparent"` | same |
| fade | `gradientTo`, `foregroundTo` | `color` | hex string or `"transparent"` | solid `background` / `foreground` |
| angle | `gradientAngle`, `rotate` | none | whole degrees, −360 to 360 | `rotate` only |
| length | `borderWidth`, `radius`, `radiusTopLeft` … `radiusBottomRight`, `padding`, `paddingX`, `paddingY`, `paddingTop` … `paddingRight`, `margin`, `marginX`, `marginY`, `marginTop`, `marginBottom`, `gap`, `minHeight`, `maxWidth`, `fontSize`, `lineHeight` | `spacing`, `radius`, `number` | whole pixels | same |
| size | `width`, `height` | `spacing`, `number` | whole pixels or `"fill"` | same |
| font | `fontFamily` | `typography` | family name | same |
| weight | `fontWeight` | `number` | 100–900 in hundreds | same |
| tracking | `letterSpacing` | none | pixels, −20 to 20, decimals allowed | same |
| percent | `opacity` | `number` | 0–100 | same |
| scale | `scale` | none | percentage, 0–400 | same |
| offset | `translateX`, `translateY` | none | whole pixels, −2000 to 2000 | same |
| duration | `transition` | `duration` | whole milliseconds | instant |
| share | `grow` | none | 0–12 | same |
| level | `elevation` | none | 0–5 on a shared shadow scale | same |
| word | `textAlign`, `contentAlign` (`"start"`, `"center"`, `"end"`); `alignSelf`, `justifySelf` (also `"stretch"`); `justify` (`"start"`, `"center"`, `"end"`, `"between"`); `wrap` (`"wrap"`, `"nowrap"`); `direction` (`"vertical"`, `"horizontal"`); `display` (`"shown"`, `"hidden"`); `overflow` (`"hidden"`, `"visible"`); `borderStyle` (`"solid"`, `"dashed"`, `"dotted"`); `pin` (`"top"`, `"bottom"`) | none | the listed words | `justifySelf` has no native effect |

`gradientTo` fades a `background` to a second colour and `foregroundTo` fades the lettering itself, both along `gradientAngle`; a style may fade one or the other. `rotate`, `scale`, `translateX`, and `translateY` compose, and a state that changes one of them keeps the others. `pin` fixes an element, centred, to the top or bottom edge of the screen above the content: narrow it with `maxWidth` and lift it off the edge with a margin. React Native has no viewport-fixed position, so on native a pinned element keeps its place in the flow.

States are `hover`, `pressed`, `focused`, `disabled`, and `current`. `current` applies to a navigation control whose route is the one on screen, which is how a tab bar lights the active tab. An `at` block names a number token with a `viewport.breakpoint.*` role and applies from that width upward. With `direction` and `display` a layout can change with the screen: `direction "vertical" at Tablet { direction "horizontal" }` stacks a pair on a phone and sets it side by side from tablet width, and `display "hidden" at Tablet { display "shown" }` keeps an element to phones. On the web both are important rules, because hosts lay stacks out inline, and `display` is emitted as the width ranges where the element is hidden. A `part` block styles a piece the host draws inside the node; forms expose `label`, `input`, and `submit`:

```slopmissle
designStyle Composer {
  variant "composer"
  padding 20  radius PanelRound
  part input  { paddingX 16  radius 16 }
  part submit { justifySelf "end"  background PrimaryColor  gradientTo AccentGlow }
}
```

A style may `extends` another and override it property by property; states, breakpoints, and parts merge the same way. A style with no `variant` is a base that only exists to be extended:

```slopmissle
designStyle RoundAction { padding 0  radius ControlRadius  on pressed { scale 94 } }
designStyle RoundLike extends RoundAction { variant "round-like"  foreground Positive }
```

Compilation rejects unknown properties, states, and parts (with source positions), values or tokens of the wrong kind, number tokens that are out of range in any mode, fades with nothing to fade from, unknown or circular bases, and duplicate variants, properties, states, breakpoints, or parts.

UI lowering folds each `extends` chain, resolves each token reference, and adds an optional `styles` table to the UI IR, omitted when nothing is declared. DOM templates emit the table into the regenerated `theme.generated.css` as `[data-slopmissle-variant="…"]` rules that reference theme custom properties, so they follow the active mode. The Expo template resolves the table for the selected mode into `designStyles` in `shell-styles.generated.ts` and layers the project-owned `styles.ts` over it; native breakpoints are cumulative to match `min-width` media queries, and the Expo host applies `pressed`, `disabled`, and `current` looks to controls and part looks to forms. `hover` and `focused` are pointer and keyboard states and have no effect on touch-only native targets.

#### Host mechanics

The same regenerated sheet carries the behaviour every DOM host needs before any look applies, so no project restates it:

- An `overlay` stacks its children in one cell, later children on top. Place a child with `alignSelf` and `justifySelf`.
- A `repeat` adds no box of its own. Its items are laid out by the enclosing `stack` or `grid`, so `grid columns 2 { repeat … }` is a two-up wall and a `stack vertical gap 10 { repeat … }` spaces its items. A loading, empty, or error state takes the whole row.
- Navigation controls are links without underlines; images are block-level and never wider than their container.

A gesture can move what it renders. `follow` names the axes along which the content tracks the pointer, and the gesture's `duration` token times the return to rest. DOM hosts also publish the live offset as `--slopmissle-gesture-x`, `--slopmissle-gesture-y` and the unitless `--slopmissle-gesture-dx`, so a project stylesheet can add its own effects (a lean, a fade) on top:

```slopmissle
gesture swipe {
  set CardDrag.offsetX from offsetX
  duration SwipeTime
  follow offsetX
  render overlay { … }
}
```

A gesture may carry several `on release when …` rules. They are checked in the order written and only the first match dispatches, so a card can like on `offsetX > 110` and pass on `offsetX < -110`.

All three hosts implement `follow`. The DOM hosts ease the content back to rest over the gesture's `duration`; on Expo it returns at once, since React Native style objects cannot animate.

Two scaffolded defaults changed with this: text now takes the colour of what contains it and low emphasis is a muted colour rather than a see-through one, and component instances no longer receive padding or a background unless a design style gives them one. A number token with the role `layout.content-width` sets the page width. Existing projects keep their preserved `styles.css` and are unaffected until they regenerate it.

### Disabling a button

`disabled when <condition>` makes a button inoperable while a boolean expression holds:

```slopmissle
button "Invite the crowd" disabled when data.total > 0 dispatches Invite
```

DOM hosts set `disabled` (or `aria-disabled` on a link) and ignore presses; Expo disables the pressable. A label that changes while an action runs, or an inline failure message, needs no extra syntax: read `actionState.<Action>.pending(...)` or `.error(...)` in a `when` or a `text`.

### Inputs bound to local state

`input State.field` types straight into a field of the component's own local state, with no form and no action:

```slopmissle
component Finder {
  stack vertical {
    input Search.query label "Search" placeholder "Name"
    input Search.urgent label "Urgent only"
  }
}
localState Search {
  owner Finder
  field query: string
  field urgent: boolean
}
```

The field's type picks the control: `string` is a text field, `integer` and `decimal` are number fields (a value that is not yet a number, such as an empty field, leaves the state unchanged), and `boolean` is a checkbox on the web and a switch on Expo. Expressions read what was typed as `state.query`, so queries, `when` branches and derived state can react to it. Compilation requires the component to own the state and the field to be one of those four types.

### A view reading more than one list

A view's first `data` is read as `data`. Further lists follow, each named:

```slopmissle
view FamilyScreen {
  title "My family"
  data Family
  data ClassList as classes
  stack vertical {
    repeat child in data.items { ... }
    form Enroll dispatch SignUp {
      field classId: lookup from classes.items select id fields title where title required label "Class"
      submit "Sign up"
    }
  }
}
```

Each further list is loaded and paginated like the first, filled from route parameters the same way, and refreshed after an action. Names cannot repeat or reuse a built-in root (`data`, `state`, `session`, `route`, `principal`, `resource`, `actionState`), reported as `INVALID_VIEW_DATA_NAME`; a source that is not a query or server state is `INVALID_VIEW_DATA_SOURCE`. On a public route every list must be a public query. The manifest carries them as `additional` on the view's surface query.

### Form arguments

A form may send inputs the person never edits, written like a button's dispatch arguments:

```slopmissle
repeat child in data.items {
  form Enroll dispatch SignUp(childId: child.id) {
    field classId: lookup from classes.items select id fields title where title required label "Class"
    submit "Sign up"
  }
}
```

Arguments are evaluated where the form is drawn and merged into what it submits. They are checked like dispatch arguments (`UNKNOWN_ACTION_ARGUMENT`, `ACTION_ARGUMENT_TYPE_MISMATCH`), count towards the action's required inputs, and may not repeat a field (`DUPLICATE_FORM_INPUT`).

### Optional form fields

A form field without `required` may be left empty. An empty field sends `null`, so its action input must be `optional<…>`; otherwise compilation reports `FORM_OPTIONAL_FIELD_REQUIRED_INPUT`. A `null` input can be stored in an entity field that is `optional<…>` or not `required`, both of which the database stores as nullable columns.

```slopmissle
mutation AddNote(body: string, pages: optional<integer>): string { ... }
form NewNote dispatch Add {
  field body: string required label "Text"
  field pages: integer label "Pages"
  submit "Save"
}
```

### Form initial values

`initial <expression>` sets what a form field shows before the person edits it. It is how an edit form starts from the record it changes:

```slopmissle
repeat note in data.items {
  form EditNote dispatch SaveNote {
    field id: string required label "Id" initial note.id
    field body: string required label "Text" initial note.body
    field cents: money currency "USD" required label "Price" initial note.cents
    submit "Save"
  }
}
```

The expression is in the action input's own units: money is whole minor units and a timestamp is an ISO string. Hosts write it back as editable text (`1250` in USD shows as `12.50`). Compilation reports `FORM_INITIAL_TYPE_MISMATCH` when the value's type is not the input's type. Resetting the form after a submit returns each field to its initial value, and when the data behind it changes the field shows the new value.

### Route parameters

A route path can name parameters with `:name`, and `navigate` fills them in. The view that route opens reads them in two ways:

```slopmissle
query OneNote(id: string, limit: integer = 1, offset: integer = 0): page<...> { ... where note.id == id ... }
serverState NoteDetail { query OneNote refreshOn NoteFeed }
view NoteScreen {
  title "Note"
  data NoteDetail
  stack vertical { text route.id }
}
navigation Main {
  ...
  route note at "/notes/:id" view NoteScreen
}
```

- A query parameter of the view's data with the same name as a path parameter is filled from it, read as the parameter's type (`integer`, `decimal`, `boolean` or `string`). Opening another record on the same screen loads its data afresh.
- `route.<name>` is the parameter as a string anywhere in the view. Only parameters every route to the view declares are available; reading one that is not reports `UNKNOWN_INTERFACE_PATH`, and `route` in a view no route gives parameters reports `UNKNOWN_INTERFACE_SYMBOL`.

On the web the parameters come from the address; on Expo they come from the `navigate` arguments.

### Optimistic actions

An action can promise its effect on a list before the server answers:

```slopmissle
action RemoveNote {
  invokes Remove
  optimistic hide NoteList where id == noteId
}
```

When `RemoveNote` is dispatched, every loaded list of `NoteList` drops the item whose `id` equals the action's `noteId` input. If the action fails, those lists reload from the server. Success needs nothing extra, because the reload that follows replaces the optimistic page. Compilation checks that `NoteList` is a server state bound to a query that selects `id`, and that the invoked mutation takes `noteId`.

### Design assets and design systems

Brand assets are separate from runtime-uploaded `asset` declarations. A `designAsset` describes a stable logo, icon, illustration, font, or texture; a `designSystem` binds those assets, an explicit token set, supported modes, and a renderer-template family into one canonical contract.

```slopmissle
designAsset BistroMark identity "design-asset.bistro.mark" {
  kind logo
  source "/brand/bistro.svg"
  alt "Bistro"
}

designSystem BistroDesign identity "design-system.bistro" {
  template "shadcn"
  assets BistroMark
  tokens PrimaryColor, ControlRadius
  modes light, dark
  default light
}
```

Build targets select the named design system rather than repeating its template package. Compilation verifies asset references, token references, mode coverage, and the default mode. During complete-application generation, project-relative asset sources are read at the CLI boundary, SHA-256 fingerprinted, copied into the generated public package, and rewritten to immutable public URLs in both UI IR and the design-system manifest.

An asset can participate directly in a framework-neutral render tree:

```slopmissle
asset BistroMark identity "ui.navigation.mark" style "nav-mark"
```

That intent lowers through UI IR, reactive view models, and Renderer Plans. DOM hosts produce accessible `<img>` elements, Expo receives an injected native image primitive, and the reference host retains the typed asset binding for conformance tests. Renderer hosts also expose the selected design-system identity and active mode on their host document.

### Renderer template package contract

`packages/renderer-template` turns a style template into an independently versioned, publishable contract. A package manifest declares semantic version, supported platforms, Renderer Host/UI IR/Renderer Plan contract versions, required host capabilities, external toolkit metadata, catalog component keys, semantic token requirements, and the underlying style template.

```ts
export const package_ = createRendererTemplatePackage({
  schemaVersion: 1,
  id: "my-design-system",
  name: "My Design System",
  version: "1.0.0",
  compatibility: {
    rendererContract: 1,
    uiIr: 1,
    rendererPlan: 1,
  },
  platforms: ["dom"],
  requiredHostCapabilities: [
    "accessibility",
    "actions",
    "semantic-styling",
  ],
  dependencies: [{
    name: "my-component-library",
    versionRange: "^1.0.0",
    optional: false,
  }],
  catalog,
  tokenRequirements,
  styleTemplate,
});
```

Manifest validation rejects duplicate platforms, catalog keys, token requirements, or capabilities; undeclared component keys; token bindings without declared requirements; malformed semantic versions; and invalid style selectors. Compatibility assessment checks contract versions, platform support, and host capabilities without importing the external toolkit.

`createRendererTemplateRegistry` stores multiple package versions, rejects duplicate `id@version` registrations, resolves an exact version when requested, and otherwise selects the newest semantic version. This is the loading boundary for future package discovery without putting package-manager behavior into Application IR or Renderer Plan.

`runRendererTemplateConformance` validates the manifest, environment compatibility, required theme tokens, complete recipe coverage, and a real mount/unmount through the in-memory reference host. Template authors may add named package-specific probes. The structured report keeps every check result rather than stopping at the first failure.

Two package examples prove that the same primary-control intent can select different catalog variants while sharing UI IR, Renderer Plan, host protocol, and theme:

- [`examples/templates/shadcn.ts`](../examples/templates/shadcn.ts) maps it to a shadcn `Button` with the `default` catalog variant.
- [`examples/templates/ant-design.ts`](../examples/templates/ant-design.ts) maps it to an Ant Design `Button` with the `primary` catalog variant.

These examples contain contract metadata and catalog keys only. They do not install, import, or claim ownership of either toolkit; the React DOM host performs component binding only when the application injects a matching catalog.

### React DOM Renderer Host

`packages/react-dom` is the first concrete implementation of `RendererHost`. It consumes the same runtime Renderer Plan used by the in-memory host and realizes semantic primitives as React elements. It owns React `createRoot`, update, and unmount lifecycle; no React node, hook, JSX syntax, HTML tag, or DOM property enters Application IR, UI IR, or Renderer Plan.

The host translates framework-neutral intent at the final boundary:

- flex, grid, split, overlay, and scroll layouts become DOM style properties;
- semantic accessibility becomes appropriate roles, labels, descriptions, live regions, hidden state, and focusability;
- selected theme values become namespaced CSS custom properties;
- action and navigation controls invoke the existing injected command handlers;
- reactive view-model revisions render through the same React root;
- template properties are passed only to explicitly injected catalog components.

Component libraries remain runtime selections. A catalog maps opaque component keys declared by the selected template package to actual React component implementations:

```ts
const mounted = mountReactDomRenderer(
  viewModel,
  surface,
  document.getElementById("app")!,
  commands,
  {
    package_: shadcnRendererTemplatePackage,
    catalog: {
      Button: ShadcnButton,
    },
    theme: ui.themes[0],
    mode: "dark",
  },
);
```

Selecting the Ant Design package changes only `package_` and the `Button` catalog implementation. `assertReactDomTemplateCatalog` rejects missing catalog components before creating a React root. Package platform, host capability, token, mode, and recipe coverage checks also run before mount.

The root factory is injectable for tests and non-browser coordination; production defaults to `react-dom/client.createRoot` and requires an `Element` or `DocumentFragment`. `createReactDomRendererConformanceDriver` runs the generic Renderer Host suite against captured React element trees, proving primitive realization, actions, navigation, updates, and deterministic unmount independently of a browser DOM implementation.

### React DOM SSR, hydration, and navigation

Server rendering and client takeover consume the same Renderer Plan and selected template package. `renderReactDomViewModelToString` captures one view-model snapshot, validates the DOM host/package/theme/catalog combination, renders it with `react-dom/server`, and returns both HTML and hydration metadata. The metadata fingerprints the complete Renderer Plan and theme as well as recording the surface revision, template package version, style-template identity, and selected mode.

```ts
const navigation = {
  href: ({ route, arguments: values }) => router.href(route, values),
  navigate: ({ route, arguments: values }) => router.navigate(route, values),
};

const server = renderReactDomViewModelToString(viewModel, surface, {
  package_: shadcnRendererTemplatePackage,
  catalog: { Button: ShadcnButton },
  theme: ui.themes[0],
  mode: "dark",
  navigation,
});

const hydrationDocument = serializeReactDomHydrationMetadata(server.hydration);
```

`serializeReactDomHydrationMetadata` escapes characters that are unsafe inside an HTML script element. The application transports that document alongside `server.html`; it is not hidden global state owned by the renderer.

On the client, `hydrateReactDomRenderer` recreates the current plan and checks every identity field and fingerprint before calling `hydrateRoot`. A mismatch throws `ReactDomHydrationError` before React touches the target. Optional React hydration settings, including the `identifierPrefix` needed by catalog components that use `useId`, flow through `hydrationOptions`; the prefix is also part of the verified metadata. A successful takeover subscribes to the reactive view model, sends later revisions through the hydrated root, and retains deterministic disposal:

```ts
const mounted = hydrateReactDomRenderer(
  viewModel,
  surface,
  document.getElementById("app")!,
  createReactDomCommandHandler({ dispatch, navigation }),
  {
    package_: shadcnRendererTemplatePackage,
    catalog: { Button: ShadcnButton },
    theme: ui.themes[0],
    mode: "dark",
    navigation,
    metadata: parseReactDomHydrationMetadata(hydrationDocument),
  },
);
```

The navigation bridge is deliberately smaller than a router. `href` gives server-rendered controls crawlable, open-in-new-tab-compatible URLs; `navigate` handles an intercepted ordinary client click. Modified clicks and non-primary-button clicks keep native browser behavior, and adapters may override interception policy. Route matching, history ownership, loaders, and router APIs remain outside Application IR, UI IR, Renderer Plan, and the React host.

### Preact DOM Renderer Host

`packages/preact-dom` proves that Renderer Plan is the reusable boundary rather than React. The adapter uses native Preact VNodes and Preact's core `render` and `hydrate` operations; it does not route through `preact/compat`, import React, or add a Preact-specific lowering stage.

The same semantic style-template package can be selected for either DOM host. Its opaque catalog keys and token mappings are reusable, while the injected component implementations remain native to the chosen runtime:

```ts
const mounted = mountPreactDomRenderer(
  viewModel,
  surface,
  document.getElementById("app")!,
  createPreactDomCommandHandler({ dispatch, navigation }),
  {
    package_: shadcnRendererTemplatePackage,
    catalog: {
      Button: PreactButton,
    },
    theme: ui.themes[0],
    mode: "dark",
    navigation,
  },
);
```

Client mounting, monotonic reactive updates, accessibility, semantic CSS custom properties, component props and slots, action dispatch, native-link behavior, and deterministic unmount all implement the universal Renderer Host contract. `createPreactDomRendererConformanceDriver` runs the same host suite used by the reference and React hosts.

SSR uses `preact-render-to-string`. `renderPreactDomViewModelToString` returns HTML, the exact plan, and a deterministic hydration document containing plan, theme, template-package, style-template, mode, surface, and revision identity. `hydratePreactDomRenderer` verifies that document before invoking Preact's `hydrate`; later view-model revisions use ordinary Preact rendering on the hydrated target. `PreactDomHydrationError` prevents a mismatched client tree from silently taking over server markup.

React and Preact therefore share Application IR, UI IR, Renderer Plan, template manifests, navigation intent, command handlers, and conformance semantics. Their VNode types and lifecycle APIs exist only inside their respective final host packages.

### Expo Native Renderer Host

`packages/expo` realizes the same Renderer Plan through React Native primitives. It does not emit DOM tags, CSS properties, URLs, or router calls. Applications inject `View`, `Text`, `Pressable`, and `ScrollView` from the React Native version selected by their Expo SDK target, then hand the generated root component to Expo's `registerRootComponent` boundary:

```ts
import { registerRootComponent } from "expo";
import { Pressable, ScrollView, Text, View } from "react-native";

const target = createExpoRendererTarget();
registerExpoRendererRoot(registerRootComponent, target);

const mounted = mountExpoRenderer(
  viewModel,
  surface,
  target,
  createExpoCommandHandler({ dispatch, navigation }),
  {
    package_: expoNativeRendererTemplatePackage,
    primitives: { View, Text, Pressable, ScrollView },
    theme: ui.themes[0],
    mode: "dark",
  },
);
```

The target is an external-store boundary with explicit empty, mounted, and unmounted phases. Expo registers one stable React root component; Renderer Plan revisions update its snapshot rather than re-registering the application. The package never imports Expo Router. Native navigation remains an injected `navigate` operation with the same typed route command used by every other host.

Semantic intent maps at the final boundary:

- text is always nested in a native `Text` primitive;
- controls use `Pressable`, `onPress`, `accessibilityRole`, `accessibilityLabel`, disabled state, and a nested text label;
- flex, split, overlay, and vertical, horizontal, or two-axis scroll layouts become native view structures and style objects;
- color, spacing, radius, and typography token roles become native `backgroundColor`, `color`, `padding`, `borderRadius`, and `fontFamily` values;
- component identities become `nativeID` and deterministic `testID` values;
- hidden, live-region, focus, label, and description semantics become React Native accessibility properties.

The host advertises capabilities conditionally. Grid layout is available only when the host receives both the environment viewport source and an explicit breakpoint map. Without those target inputs, a grid-requiring plan fails `RendererCapabilityError` rather than receiving a misleading approximation.

Template compatibility is also target-specific. [`examples/templates/expo-native.ts`](../examples/templates/expo-native.ts) declares the native platform and Expo/React Native runtime ranges while retaining the semantic reference style template. Selecting a DOM-only shadcn or Ant Design package against the Expo host fails platform validation before the root target is mounted. Actual component imports remain in the application catalog, not in Application IR, UI IR, Renderer Plan, or template manifests.

`createExpoRendererConformanceDriver` runs the universal host suite over captured native React element trees. The same suite proves semantic primitives, action and navigation routing, monotonic updates, and deterministic unmount across the in-memory, React DOM, Preact DOM, and Expo native hosts.

### Expo safe area, keyboard, and appearance bridge

Device environment is runtime input, not application meaning. `createExpoEnvironmentBridge` combines three injected external-store sources into one revisioned snapshot:

```ts
interface ExpoEnvironmentSnapshot {
  revision: number;
  safeArea: { top: number; right: number; bottom: number; left: number };
  keyboard: { visible: boolean; height: number };
  colorScheme: "light" | "dark" | null;
  viewport: { width: number; height: number; scale: number; fontScale: number };
}
```

An Expo application binds those sources to its selected runtime libraries. Safe-area values normally come from `useSafeAreaInsets` inside a `SafeAreaProvider`; keyboard visibility and height can come from React Native `Keyboard` show/hide events and `metrics()`; appearance can come from `Appearance.getColorScheme()` and `addChangeListener()`; viewport values can come from `useWindowDimensions`. The compiler and Expo host do not import those global modules, so tests, Expo SDK upgrades, native shells, and alternate providers can supply the same small source contract.

```ts
const environment = createExpoEnvironmentBridge({
  safeArea: safeAreaSource,
  keyboard: keyboardSource,
  appearance: appearanceSource,
  viewport: viewportSource,
});

registerExpoRendererRoot(registerRootComponent, target, {
  environment,
  primitives: { View },
  framePolicy: {
    safeAreaEdges: ["top", "right", "bottom", "left"],
    keyboardAvoidance: "inset",
  },
});

const mounted = mountExpoRenderer(viewModel, surface, target, commands, {
  package_: expoNativeRendererTemplatePackage,
  primitives: { View, Text, Pressable, ScrollView },
  theme,
  mode: "light",
  environment,
});
```

The registered root subscribes independently to Renderer Plan and environment snapshots. `resolveExpoEnvironmentFrameStyle` applies selected safe-area edges and, under the `inset` keyboard policy, uses the greater of the bottom safe-area inset or visible keyboard height. `keyboardAvoidance: "none"` retains only the safe-area inset. This explicit policy avoids silently combining native automatic adjustment with a second generated offset.

Appearance affects renderer selection rather than canonical state. When the environment reports `light` or `dark` and the theme defines that mode, `mountExpoRenderer` calls the renderer's `updateTheme` lifecycle operation. The mounted plan is re-realized with new token values while retaining its surface ID, revision, command bindings, root target, and view-model subscription. `appearanceModes` can map device schemes to differently named theme modes; the authored `mode` remains the fallback for unavailable or unspecified schemes.

Environment changes that do not alter the selected appearance mode or viewport do not rebuild the Renderer Plan. Safe-area and keyboard revisions redraw only the root frame. Disposing the bridge removes all four provider subscriptions; disposing the mounted renderer removes its environment subscription before deterministic target unmount.

Insets, keyboard metrics, and viewport dimensions reject negative or non-finite values at the bridge boundary; scale and font scale must also be positive. This keeps invalid device-provider data out of native styles and makes provider conformance failures immediate and reproducible.

### Expo viewport and responsive layout

Responsive breakpoint names remain author intent. The Expo target supplies their concrete minimum window widths as density-independent native units:

```ts
const breakpoints = {
  mobile: 0,
  tablet: 600,
  desktop: 1024,
};

const mounted = mountExpoRenderer(viewModel, surface, target, commands, {
  package_: expoNativeRendererTemplatePackage,
  primitives: { View, Text, Pressable, ScrollView },
  theme,
  mode: "light",
  environment,
  breakpoints,
});
```

`resolveExpoResponsiveGrid` validates every referenced name, rejects repeated names and ambiguous equal-width thresholds, and selects the satisfied breakpoint with the greatest minimum width. Below every mapped threshold it retains the grid's authored base column count. Viewport width, height, pixel scale, and font scale must be finite; dimensions may be zero during an initial native measurement, while scale values must be positive.

React Native does not provide CSS Grid. The Expo host realizes resolved grids as a vertical stack of flex rows. Each row contains the selected number of equal-flex cells, uses native numeric `gap`, and receives inaccessible placeholders when its final row is incomplete. This avoids the overflow caused by combining percentage widths with fixed gaps while preserving deterministic columns and ordering.

The host advertises `grid-layout` only when both `environment` and `breakpoints` are configured. Static and responsive grids then use the same implementation. Missing mappings raise `ExpoResponsiveLayoutError`; a host without viewport configuration fails the ordinary renderer capability check before realization.

Window changes do not mutate Application IR, UI IR, or Renderer Plan revision. The environment bridge publishes a viewport revision, and `mountExpoRenderer` re-realizes the current plan against the new width. Safe-area, keyboard, and appearance-only changes retain their existing isolated update paths. This follows the same behavior as React Native's `useWindowDimensions`, including rotation, split-screen, foldable, scale, and font-scale changes.

### Collection semantics and native virtualization

A reactive `repeat` is preserved as a Renderer Plan `collection` instead of being flattened into anonymous fragments. Each item carries its current index, renderer identity, stable-identity flag, and child plan. Runtime evaluation derives stable identities from unique primitive values or an object's unique string/number `id` or `key`. Duplicate values and anonymous objects receive deterministic index identities marked unstable; that fallback is correct for eager rendering but is explicitly visible to hosts that require durable keys.

The Renderer Host contract receives collection metadata plus a lazy `renderItem` function. The in-memory, React DOM, and Preact DOM reference implementations realize every item eagerly while retaining item keys. Expo may instead receive an injected `VirtualizedList` primitive and policy:

```ts
createExpoRendererHost({
  primitives: { View, Text, Pressable, ScrollView, VirtualizedList: FlatList },
  virtualization: {
    minimumItemCount: 20,
    estimatedItemSize: 56,
    unstableIdentity: "error",
  },
});
```

Eligible stable collections are passed as list data without realizing their child trees. The injected list invokes `renderItem` only for rows it needs, uses the plan identity as its key, and receives a constant `getItemLayout` calculation when an estimate is configured. Small collections, custom template collection components, missing virtual-list primitives, and unstable collections under the default `eager` policy use the ordinary native `View` path. The optional `error` policy rejects an eligible unstable collection instead of silently virtualizing with positional identity.

`VirtualizedList`, `FlatList`, window sizes, recycling policy, and native tuning remain Expo host concerns. Application IR and UI IR retain only repetition meaning; Renderer Plan retains structural collection semantics; each renderer decides how that structure is executed.

### Pagination and incremental collection loading

`createRuntimePaginatedCollection` turns the existing query `page<T>` envelope into a reactive, query-library-neutral collection controller. Its loader receives a typed operation, requested offset, page limit, and current page:

```ts
const restaurants = createRuntimePaginatedCollection({
  id: "restaurants",
  pageSize: 20,
  load: ({ offset, limit }) =>
    client.query.SearchRestaurants({ offset, limit }),
});

await restaurants.loadInitial();
```

The controller publishes `idle`, `initial`, `prepend`, `append`, `refresh`, and `error` phases. Initial loads and refreshes replace the item set; appends concatenate the next page and prepends concatenate the previous page. Append offsets are derived from the retained window start plus its item count; prepend offsets move toward zero by the page limit. Returned page offsets must match the request. Invalid page envelopes fail with `RuntimePaginationError`. A request already in flight is returned to every concurrent caller, continuation becomes the initial load before any page has succeeded, and exhausted directions are no-ops.

Failed append or refresh operations retain the last successful items and page information while publishing the operation and error. The next append or refresh can retry. This gives interfaces stable content during transient failures without coupling cache retention to TanStack Query, SWR, Apollo, or another client library.

When a UI repeat resolves `data.items` from a paginated collection root, reactive view-model evaluation attaches serializable continuation state to that repeat. Renderer Plan preserves the collection ID, loaded flag, phase, last operation, `hasMore`, and normalized error message. It contains neither callbacks nor target event names. During realization, the Renderer Host binding receives guarded `requestAppend` and `requestRefresh` functions routed through the view model's collection-command boundary.

Reference, React DOM, Preact DOM, and Expo hosts all pass collection-command conformance. Custom DOM template components receive `collectionState`, `onLoadMore`, and `onRefresh` adapter props; default DOM collections expose state only as semantic data attributes. Expo custom components receive the equivalent adapter props. An injected native virtualized list maps the same renderer intent to `onEndReached`, `onRefresh`, and `refreshing` only inside the Expo adapter. Pending operations suppress duplicate triggers, and `hasMore: false` removes the append trigger.

```text
typed page<T> → paginated runtime state → collection continuation intent
                                              ├─ custom DOM template
                                              └─ Expo virtual-list events
```

Cursor pagination, prefetch distance, bidirectional continuation, offline persistence, and visual loading/empty/error presentation remain separate policies rather than assumptions embedded in this offset-page slice.

### Collection loading, empty, and error boundaries

Repeat declarations may author state-specific content directly beside their item body:

```slopmissle
repeat restaurant in data.items {
  text restaurant.name
} loading {
  text "Loading restaurants"
} empty {
  text "No restaurants"
} error retry "Try again" {
  text "Restaurants unavailable"
}
```

All three branches are optional and remain ordinary recursive interface trees, so they can contain layouts, text, components, conditions, slots, and other framework-neutral intent. They are analyzed in the repeat's outer lexical scope because no item exists while a collection boundary is being rendered. `retry` is valid only as part of the error branch and supplies semantic control intent rather than naming a callback or toolkit component.

Runtime evaluation selects boundaries deterministically. `loading` is active only during the first unresolved load, before any page has succeeded. `empty` is active after a successful load yields no items; plain non-paginated empty arrays may use the same branch. `error` is active after initial, append, or refresh failure. Existing items remain rendered beside an append or refresh error boundary, preserving useful content while surfacing failure. Missing branches produce no implicit visual element.

An authored retry becomes an ordinary Renderer Plan control with a `collection` command. Failed appends retry append; failed initial loads and refreshes retry refresh. It therefore uses the same accessibility, semantic styling, focus, invocation, and conformance paths as authored action controls. The command contains only collection identity and operation—never a fetch function, cursor, URL, or library object.

Renderer Plan collection boundaries carry a state kind plus normal child plan nodes. Eager hosts append those nodes after retained items. Custom React, Preact, and Expo template components also receive `collectionBoundary` alongside `collectionState`. When Expo uses an injected virtualized list, an empty collection maps the boundary to the native empty-component input, while a retained-item error maps it to the footer input. These target property names never leave the Expo adapter.

Templates remain responsible for visual language. A reference template may show plain status text; shadcn, Ant Design, or native packages may select skeletons, alerts, illustrations, or progress indicators by mapping the same semantic recipes. Application IR describes when and what the fallback means, UI IR normalizes its structure, and renderer packages decide how it looks and executes.

### Cursor continuation and prefetch policy

`createRuntimeCursorCollection` complements the offset controller with opaque forward continuation:

```ts
const restaurants = createRuntimeCursorCollection({
  id: "restaurants",
  pageSize: 20,
  prefetchAheadItems: 5,
  load: ({ cursor, limit }) => client.query.Restaurants({ cursor, limit }),
});
```

The loader receives the initial cursor, if configured, for initial loads and refreshes. Appends receive only the last successful `endCursor`. A result claiming `hasMore` must provide a non-empty cursor different from the requested cursor; otherwise the controller fails with `RuntimePaginationError` instead of entering a continuation loop. Concurrent calls still coalesce, exhaustion still makes append a no-op, refresh still replaces retained items, and failures retain the last successful window. Existing `createRuntimePaginatedCollection` callers remain offset-based and source-compatible.

Cursor values are deliberately absent from runtime view-model snapshots and Renderer Plans. The collection continuation exposes only its strategy (`offset` or `cursor`), phase, `hasMore`, and optional prefetch distance. Tokens stay inside the runtime controller and its loader call, preventing renderer snapshots, hydration metadata, template props, and native element trees from becoming continuation-token transports.

`prefetchAheadItems` is a host-neutral item-distance policy. Renderer realization exposes `reportVisibleRange(lastVisibleIndex)` and requests append only when the remaining realized items are within the configured distance. Invalid indexes fail explicitly; pending or exhausted collections suppress the request; the collection controller provides final coalescing if multiple host signals arrive together.

Custom React, Preact, and Expo collection components receive the visible-range reporter as `onVisibleRangeChange`. Expo virtualized lists translate native `onViewableItemsChanged` reports into the greatest valid visible item index. The existing end-reached callback remains a target fallback and is safe to coexist because append calls coalesce. The neutral plan does not encode React Native's viewport-relative `onEndReachedThreshold`, viewability configuration, pixels, or scroll events.

This separation allows DOM intersection observers, native viewability reports, headless tests, and future renderers to drive the same item-distance rule without exposing a cursor or standardizing on one scrolling API.

### Collection retention, eviction, and scroll restoration

Both incremental controllers accept an optional positive `maxRetainedItems` policy. Initial loads and refreshes start a new logical window; appends concatenate the successful page and evict overflow from the head, while prepends evict overflow from the tail. Snapshots expose only neutral window metadata: the configured bound, the logical index of the first retained item, cumulative eviction counts for both edges, and the count and edge removed by the latest successful transition.

```ts
const restaurants = createRuntimeCursorCollection({
  id: "restaurants",
  pageSize: 20,
  maxRetainedItems: 100,
  load: ({ cursor, limit }) => client.query.Restaurants({ cursor, limit }),
});
```

Offset continuation uses `window.startIndex + retained item count`, so eviction cannot cause an old page to be requested again. Cursor continuation remains based on its private last successful token. Failed operations do not evict content, exhausted appends remain no-ops, and refresh resets the logical window before applying the same retention bound. `maxRetainedItems` is runtime policy rather than Application IR author intent.

Renderer Plan carries serializable window metadata but no scroll object, pixel offset, list reference, or target callback. Renderer realization can capture the first visible stable item as `{ collectionId, itemIdentity, logicalIndex }` and later resolve that anchor against the current retained items. Evicted anchors resolve to no position; anchors that survive head eviction resolve to their new local index. Positional or duplicate item identities are rejected for restoration because they cannot identify the same logical item after a window shift.

Custom React, Preact, and Expo collection components receive capture and resolution functions as adapter props. The Expo virtualized-list adapter records the first visible stable item from its native viewability report and supplies the resolved local index when the collection is realized again. Stable identity and item indexes cross the renderer boundary; native viewability records and `initialScrollIndex` remain Expo implementation details. This keeps retention independent of a virtual-list, cache, router, or navigation lifecycle while making restoration state portable to future hosts.

### Bidirectional pagination and prepend

Incremental collections expose `prepend()` beside `append()`. Offset controllers may start from `initialOffset`; their previous-page request clamps toward zero and `hasPrevious` becomes false at the beginning. Cursor pages may carry `hasPrevious` and an opaque `startCursor` alongside the existing forward fields. A previous result that still has earlier data must advance `startCursor`, just as a forward result must advance `endCursor`.

```ts
const timeline = createRuntimeCursorCollection({
  id: "timeline",
  pageSize: 20,
  initialCursor: selectedMessageCursor,
  prefetchBehindItems: 4,
  prefetchAheadItems: 6,
  maxRetainedItems: 100,
  load: ({ operation, cursor, limit }) =>
    client.query.Messages({ direction: operation, cursor, limit }),
});
```

Appending preserves the successful previous-page boundary; prepending preserves the successful next-page boundary. Neither cursor is copied into the reactive view model, Renderer Plan, template props, or native nodes. The serializable continuation contains only `hasPrevious`, `hasMore`, the two optional item-distance policies, phase, strategy, and bounded-window metadata.

Renderer realization adds guarded `requestPrepend()` and `reportVisibleWindow(firstVisibleIndex, lastVisibleIndex)`. The leading distance drives previous-page prefetch; the trailing distance drives next-page prefetch. Pending work coalesces in the runtime controller, exhausted edges are suppressed, invalid visible ranges fail explicitly, and loading-error retry repeats the failed direction.

Custom React, Preact, and Expo collection components receive neutral previous/next requests and visible-window reporting. Expo translates its viewability records into the minimum and maximum retained indexes, captures the first stable identity before requesting more data, and resolves that anchor after items are inserted above it. Prepend-triggered overflow is removed from the tail; append-triggered overflow is removed from the head. Thus a surviving item retains its visual position without putting inversion flags, scroll events, pixels, refs, or a particular virtual-list API into canonical or renderer IR.

### Collection persistence and offline rehydration

A loaded incremental collection can create a versioned runtime checkpoint containing its bounded items, strategy, page size, logical window, directional continuation, save time, and latest stable scroll anchor. Offset and cursor checkpoints are distinct tagged shapes. Opaque cursor values live only inside the checkpoint's runtime continuation payload; reactive view models and Renderer Plans continue to omit them.

```ts
await persistRuntimeCollectionCheckpoint(storage, restaurants, restaurantCodec);

const checkpoint = await loadRuntimeCollectionCheckpoint(
  storage,
  "restaurants",
  restaurantCodec,
  { maxAgeMs: 24 * 60 * 60 * 1_000 },
);

const restaurants = createRuntimeCursorCollection({
  id: "restaurants",
  pageSize: 20,
  maxRetainedItems: 100,
  checkpoint: checkpoint?.strategy === "cursor" ? checkpoint : undefined,
  load: loadRestaurants,
});
```

`RuntimeCollectionPersistencePort` contains only `read`, `write`, and `remove` over strings. Browser storage, protected native storage, files, databases, and test memory maps can implement it without entering Application IR or Renderer Plan. An explicit item codec converts every item to and from unknown JSON data, preventing an unvalidated storage payload from being treated as a domain value.

Checkpoint loading validates schema version, collection identity, strategy, page size, continuation shape, retention bounds, window counters, and the stable anchor. Optional maximum age expires and removes stale records. Invalid JSON, codec failures, unknown strategies, mismatched policies, unretained anchors, and malformed cursor envelopes fail with `RuntimeCollectionPersistenceError`. Unloaded collections cannot be checkpointed.

A successfully rehydrated collection begins in loaded, idle state and exposes its content synchronously without performing an initial request. Its next prepend or append resumes from the restored private continuation. The restored anchor is the only persistence metadata carried into Renderer Plan. Expo seeds its host-local anchor registry from that value and resolves the retained identity to a native initial index; custom renderers receive the same neutral capture and resolution contract.

Cursor checkpoints can contain authorization-sensitive continuation tokens. Storage adapters are therefore responsible for the protection appropriate to their target; the compiler does not copy those tokens into HTML, hydration documents, diagnostic events, template props, or native element trees. Removing a checkpoint is an explicit provider-neutral operation.

### Stale-while-revalidate and connectivity

`RuntimeConnectivitySource` is a two-state provider-neutral boundary with `read` and `subscribe`. Browser online events, Expo network information, desktop reachability, test controls, or another environment adapter can implement it. The runtime also provides a mutable reference source for tests and simple hosts; neither Application IR nor Renderer Plan names a connectivity provider.

```ts
const restaurants = createRuntimeCursorCollection({
  id: "restaurants",
  pageSize: 20,
  checkpoint,
  revalidation: {
    connectivity,
    staleAfterMs: 5 * 60 * 1_000,
    onHydrate: "stale",
    onReconnect: "stale",
  },
  load: loadRestaurants,
});
```

A rehydrated collection publishes freshness as `checkpoint`, its save time, current connectivity, and a policy-derived stale flag. `staleAfterMs` is non-negative; hydrate and reconnect modes are `always`, `stale`, or `never`. The default is to refresh stale checkpoints when online and again when a reconnect reveals that the current checkpoint or network result has aged past its threshold.

Offline collection operations do not invoke the loader. Restored items remain synchronously readable and renderable. On an eligible reconnect, the collection enters its existing `refresh` phase while retaining those items. Concurrent requests still coalesce. Success atomically replaces the window and publishes fresh `network` state with a revalidation time; failure retains the last successful items and stale metadata while using the existing error phase and retry path.

Renderer continuation state contains only `{ source, connectivity, stale }`. Custom collection components receive it through their existing `collectionState`; default React and Preact collections expose semantic stale and connectivity data attributes. No timestamps, event listeners, browser globals, native reachability objects, or retry timers enter Renderer Plan. Calling `dispose()` detaches the collection from its connectivity source.

Without a reconciliation policy, revalidation intentionally refreshes with the authoritative page as one atomic replacement. Background checkpoint writes and durable optimistic replay remain subsequent runtime concerns.

### Collection identity diff and merge policy

Authoritative refreshes retain replacement semantics by default. A collection may opt into `RuntimeCollectionReconciliationPolicy` when it needs to preserve deliberate local state while accepting a server page:

```ts
reconciliation: {
  identity: (item) => item.id,
  equals: (retained, authoritative) => retained.version === authoritative.version,
  merge: ({ retained, authoritative }) => retained.optimistic
    ? { ...authoritative, label: retained.label, optimistic: true }
    : authoritative,
  retainRemoved: (item) => item.optimistic === true,
  order: "authoritative",
}
```

`reconcileRuntimeCollectionItems` indexes retained and authoritative inputs before producing output. Empty or duplicate identities fail. Matching identities are classified as unchanged or updated through the policy equality function; unmatched authoritative identities are added; unmatched retained identities are removed and may be selectively retained. Ordering is explicitly authoritative-first or retained-first. A merge result must preserve its identity.

The merge callback receives only the retained item, authoritative item, and stable identity. It can preserve optimistic fields, combine server versions with local presentation state, or implement another application-specific rule without teaching the runtime about entity shapes. Retained removals make pending local creations or tombstones survivable until a later policy decision. Without a callback, authoritative values win.

Reconciliation runs only for a loaded collection's `refresh` operation, after the page envelope is validated and before retention or publication. The result, page metadata, bounded window, freshness transition, and surviving scroll anchor publish atomically. Policy exceptions, duplicate server identities, and identity-changing merges enter the existing error phase while leaving the prior items untouched.

Runtime snapshots retain the exact identity diff for diagnostics and policy code. Renderer Plan receives counts only: added, updated, unchanged, removed, and retained-removed. Item identities, conflict values, local fields, and merge functions do not enter continuation metadata. A stable scroll anchor that survives the merge is resolved against the reordered result; an authoritative removal clears it.

Identity reconciliation remains policy-driven and in memory. The mutation queue below makes optimistic commands and ordered replay durable; tombstone compaction, server conflict responses, and cross-device synchronization remain separate concerns.

### Offline collection mutation queue and replay

`createRuntimeCollectionMutationQueue` attaches typed optimistic commands to an incremental collection without putting a transport, database, or sync-engine concept into Application IR. Each queue receives a command codec, an optimistic `apply` policy, optional `commit` and `rollback` policies, and an asynchronous executor. Enqueue applies the projection immediately and durably records the command before returning.

The persisted checkpoint contains a schema version, collection identity, save time, stable mutation IDs, enqueue times, attempt counts, and codec-encoded commands. Loading validates the envelope and rejects malformed or duplicate entries. By default, constructing a queue from a checkpoint reapplies its commands in FIFO order to an authoritative rehydrated collection. A caller whose collection checkpoint already includes those projections can set `reapplyCheckpoint: false` to avoid applying them twice.

Replay begins automatically when connectivity becomes online and processes only the head command. The executor receives the stable mutation ID and current attempt so a transport adapter can provide idempotency. Every attempt is persisted before execution. A successful result removes the command durably and then applies its commit projection. A failure retains the head command and its local projection, publishes its ID, stops the queue, and requires `retry()` or `discard()`; retry preserves identity and increments the attempt, while discard is head-only so later commands can never overtake it. If persistence fails during enqueue, commit, or discard, in-memory command and collection state are restored.

Collection snapshots expose only `{ pending, replaying, failedMutationId }` as optimism metadata. Reactive view models and Renderer Plans preserve that serializable status. Custom renderer components receive it through `collectionState`; default React and Preact collection elements expose pending and replaying data attributes. Commands, results, rollback functions, persistence keys, connectivity subscriptions, and executor callbacks never cross the renderer boundary.

### Mutation failure classification and conflict resolution

An optional `RuntimeCollectionMutationFailurePolicy` classifies executor failures as `retryable`, `conflict`, or `permanent`. Retryable failures represent transport and availability conditions. Conflicts carry an application-typed authoritative payload, such as a server entity and version. Permanent failures represent commands the authoritative runtime will not accept. Without a classifier, failures remain retryable for backward compatibility.

Every classification blocks the queue at its failed head, including new online enqueues and connectivity transitions. `retry()` accepts only retryable failures. `discard()` accepts the head, applies the configured rollback, and then releases later commands. `overwrite()` accepts only conflicts and re-executes the same command with an explicit overwrite resolution. `merge()` invokes the configured typed merge policy with the current collection items, local command, authoritative conflict payload, and mutation identity; the policy returns a replacement command and optimistic item projection before replay continues.

Overwrite and merge intent is stored on the mutation entry before execution. It therefore survives offline resolution and process restart, preserves the original idempotency identity, and remains attached through retryable transport failures. Persistence failure restores the prior command, resolution, classification, and collection projection. A conflict encountered after overwrite or merge blocks again rather than silently choosing another policy.

The queue API exposes the typed conflict only for its current head. Collection snapshots and Renderer Plans expose the safe status `{ failedMutationId, failureKind }`; authoritative entities, validation details, commands, classifier functions, and merge functions stay in the runtime. Default React and Preact collections add a semantic failure-kind data attribute, while custom components continue to receive the normalized collection state.

### Retry scheduling, backoff, and dead letters

An optional `RuntimeCollectionMutationRetryPolicy` adds a positive maximum-attempt budget, an application-defined delay function, and a one-shot scheduler port. The delay function receives the stable mutation ID and completed attempt number and returns milliseconds; fixed, exponential, jittered, or domain-specific backoff therefore remains policy rather than a compiler branch. `maxAttempts` includes the initial execution.

After a retryable failure below the budget, the queue computes an absolute `retryAt`, persists it on the head entry, publishes the scheduled state, and registers one wake-up. The scheduler receives only collection ID, mutation ID, absolute run time, and an asynchronous callback. A timer, durable worker, mobile background facility, or external queue can implement that port. Connectivity remains authoritative: a wake-up while offline leaves the durable time intact, and reconnect registers the head again. Rehydrating a checkpoint with a scheduled head also restores its registration.

When the budget is exhausted, the head moves atomically into the checkpoint's dead-letter set and its optimistic projection uses the configured rollback. Permanent failures do the same immediately by default; conflicts never do, because they retain their explicit discard, overwrite, or merge path. Once a terminal entry is persisted, replay continues with the next FIFO command. Each dead letter keeps the encoded command, stable mutation identity, enqueue time, attempt count, optional resolution, terminal reason, failure time, and safe message.

`redrive()` moves a selected dead letter to the active tail, resets its attempt budget, reapplies its optimistic projection, and preserves its mutation ID. `removeDeadLetter()` acknowledges and removes terminal work without replaying it. Both transitions are persistence-atomic. Dead letters remain stored even when the active queue is empty; the persistence record is removed only after both sets are empty.

Optimism metadata adds `nextRetryAt` and a dead-letter count. Renderer Plans and custom components receive those serializable values, while default React and Preact collections expose semantic data attributes. Scheduler registrations, dead-letter commands, error payloads, delay functions, and callbacks stay inside the runtime.

### Command compaction and dependency ordering

`enqueue()` may attach unique active mutation IDs through `dependsOn`. These edges describe unresolved prerequisites, not historical ancestry. Checkpoint loading validates referenced active IDs and rejects self-dependencies, duplicates, and cycles. Replay selects the earliest runnable entry whose dependency set is empty, so even a restored checkpoint whose storage order differs from its causal order executes correctly.

Successful execution removes the command and its ID from every direct dependent in the same persistence transition. This gradually releases the graph without maintaining an unbounded completed-ID ledger. A conflict or scheduled retry still blocks global replay at the failed command. When a permanent or retry-exhausted command enters dead-letter storage, every transitively dependent active command follows it with `dependency-failed`; their optimistic projections roll back together and independent runnable work continues. Explicit discard similarly removes and rolls back the dependent closure, because silently releasing orphaned commands would violate causality.

An optional `RuntimeCollectionMutationCompactionPolicy` identifies commands with an application-defined key. Only commands that have never been attempted, scheduled, or given a conflict resolution are eligible. The policy receives current optimistic items, the retained command, the incoming command, and retained mutation ID, then either declines or returns one replacement command and collection projection.

Compaction preserves the retained mutation ID and enqueue position, increments its durable `compactedCount`, and unions unresolved dependencies. A candidate that would gain a transitive dependency on itself is skipped, leaving the incoming command separate. This means coalescing repeated field edits, quantities, toggles, or tombstones never changes idempotency identity or creates a causal cycle. Command replacement, dependency metadata, optimistic projection, and checkpoint write are atomic and restore their prior values on persistence failure.

Dead-letter redrive retains dependency metadata where it still references active work, rejects prerequisites that remain dead-lettered, and removes already-resolved edges. The runtime does not infer entity keys, decide whether two commands commute, or synthesize merge functions.

### Batch replay and partial acknowledgement

An optional `RuntimeCollectionMutationBatchPolicy` defines a positive maximum size, an optional compatibility key, and a transport-neutral batch executor. Replay selects causally runnable commands in queue order. Without a key they share one batch up to the limit; with a key, only commands matching the first runnable command are included, and an undefined key makes that command deliberately single-item. Dependent commands are never dispatched together with unresolved prerequisites, while later independent commands may fill the batch.

Every request carries its command, stable mutation ID, persisted attempt number, and optional merge or overwrite resolution. Attempts for the entire dispatch are written before the adapter runs. The adapter returns unique per-mutation acknowledgements and may identify one explicit failed mutation. Acknowledgements are validated against the dispatched set, normalized back into dispatch order, and committed in one persistence transition. Each acknowledged ID is removed from active storage and released from all dependents atomically.

Partial acknowledgement is intentionally strict: a dispatched mutation omitted from both acknowledgements and the explicit failure remains active and becomes the earliest retryable failure. It is never inferred successful or deleted. Successfully acknowledged peers remain committed, including peers positioned after the missing response. Retry reuses the stable identity and increments only the commands actually dispatched again; newly released dependents retain their own first-attempt budget.

An explicit batch failure enters the existing classifier and therefore keeps the same retry, scheduling, conflict, overwrite, merge, permanent, and dead-letter behavior as a single dispatch. A thrown whole-batch transport error is assigned to the first dispatched command while every command remains durable for idempotent replay. Malformed, duplicate, unknown, or simultaneously acknowledged-and-failed identities are terminal adapter-contract errors and cannot mutate queue membership.

Batch commit policy, dependency release, collection projection, and checkpoint mutation are atomic on persistence failure. The runtime does not choose a transport batch format.

### Queue partitioning and concurrency control

An optional `RuntimeCollectionMutationPartitionPolicy` supplies a stable command-derived partition key and positive maximum concurrency. Partitioned replay requires the batch contract. Enqueue stores the partition on every entry, and checkpoint rehydration verifies that the current policy derives the same value. Compaction and conflict merge are rejected if they would change a retained command's partition identity.

The orchestrator selects the earliest causally runnable partition, creates at most one ordered batch for it, and continues selecting distinct partitions until the global concurrency limit is reached. Cross-partition dependencies remain ordinary unresolved edges, so a command cannot become eligible merely because capacity exists. Batch compatibility keys still apply inside each selected partition.

Attempt increments for the complete dispatch wave are persisted once before transport work begins. Partition executors then run concurrently. The runtime waits for that bounded wave, removes its in-flight ownership markers, and applies each result deterministically through the existing serialized acknowledgement and checkpoint path. Persistence writes and collection projections therefore never race even though network execution overlaps.

Failures are owned by partition rather than a single global slot. A conflict, partial acknowledgement, scheduled retry, or permanent failure blocks new work only for its partition; completed results and new batches from other partitions continue. Retry registrations are tracked independently, `retry(mutationId)` targets one failed partition, and `getConflict(mutationId)` exposes the corresponding typed conflict payload. Legacy callers may omit the retry ID or read the first conflict when using the serial queue.

Optimism state adds safe blocked-partition and in-flight-partition counts. Renderer Plans and custom components receive those values, while default React and Preact collections expose semantic data attributes. Partition keys, command payloads, executor promises, and scheduler registrations remain runtime-only.

This boundary caps simultaneous partition dispatches and guarantees one owner per partition. It does not select a worker pool.

### Backpressure, fairness, and admission control

An optional `RuntimeCollectionMutationAdmissionPolicy` defines a positive global active-command limit, an optional positive per-partition limit, and FIFO or round-robin partition fairness. Per-partition limits and round-robin scheduling require partitioned replay. Active queued and in-flight commands consume capacity; terminal dead letters do not.

Ordinary enqueue and dead-letter redrive check capacity before changing optimistic items or durable storage. Saturation raises `RuntimeCollectionMutationAdmissionError` with `queue` or `partition` scope and the applicable limit. Rejected work never obtains a mutation ID, never enters dependency graphs, and never becomes visible as an optimistic collection change. Compaction remains allowed at capacity because it replaces an existing untouched entry instead of increasing queued work.

Round-robin scheduling uses a ready ring rather than repeatedly scanning from the queue head. Eligible partitions enter once, selected partitions leave the front, and a still-hot partition rejoins behind peers waiting from the prior wave. Blocked, dependency-gated, scheduled, and in-flight partitions are absent from the ring until they become eligible. FIFO remains available when insertion precedence is the desired policy.

Optimism state adds remaining global admission capacity, saturated-partition count, and a runtime rejected-admission counter alongside blocked and in-flight counts. Renderer Plans and custom components receive those serializable pressure signals. Default React and Preact collections expose semantic data attributes; limits, partition keys, commands, and admission errors remain runtime-only.

Limits and fairness policy are deterministic, but rejected-admission counts and ready-ring position are intentionally process-local diagnostics. The queue does not wait callers for capacity, persist rejected commands, reserve tenant quotas, assign priorities, or choose an administration transport.

### Pause, drain, and maintenance control

Queue operations expose independent admission and replay gates. `pauseAdmission()` rejects enqueue and dead-letter redrive before compaction, optimistic projection, identity allocation, or persistence. `pauseReplay()` cancels future retry wake-ups and waits for the active replay wave to settle and commit its acknowledgements; it does not abandon in-flight transport work or begin another wave. Either gate may be used independently, while both gates produce maintenance mode.

`drain()` closes admission, temporarily opens replay, and runs all immediately runnable work to quiescence. It then closes replay, cancels future retry registrations, and enters maintenance. Its result distinguishes a complete active queue from a quiescent queue that still retains conflict-blocked, retry-delayed, or dependency-blocked work, and reports dead letters separately. Durable entries, retry timestamps, conflicts, dead letters, attempts, and optimistic collection state remain intact.

`resume()` opens both gates, re-arms durable retry timestamps, and restores automatic replay when configured. Operational control state is deliberately process-local: a restarted host begins in running mode and reconstructs work from its checkpoint. Concurrent drain calls share one operation, and resume is rejected while a drain owns the queue.

Snapshots expose `running`, `admission-paused`, `replay-paused`, `draining`, or `maintenance` as renderer-safe queue mode. Renderer Plans and custom components receive the mode, and React and Preact hosts expose `data-slopmissle-collection-queue-mode`. Commands, transport promises, scheduler registrations, and operator authority remain runtime-only. No administration protocol, distributed lease, or multi-host coordination scheme is selected by this boundary.

## Shell layout and navigation invariant

A shell layout declares unique named regions and places each view at most once into a declared region. This is deliberately distinct from the recursive visual layout nodes inside component and view render trees. Every shell layout must be used by a navigation graph. Navigation uses exactly one shell layout, declares unique route names and paths in stable order, and selects an existing start route. Every routed view must be placed by that shell layout. TypeScript generation emits plain shell and navigation descriptors, leaving route matching, history, rendering, and transitions to the runtime.

## Local and derived state invariant

Local state declares unique typed fields and belongs to exactly one component. Each local-state node must feed at least one derived value. Derived state references exactly one existing local field, applies a type-compatible pure operator, and may only be exposed to the component owning its source state. The initial operator set intentionally contains boolean `not`; TypeScript generation emits a state interface, dependency descriptor, and pure derivation function without selecting a store or reactivity model.

## Authenticated session invariant

An authenticated session represents exactly one identity and holds at least one explicit role. The identity must expose a many-valued string `roles` claim, and every admitted role must participate in a policy path for that identity. Session capabilities must exactly equal the union granted by its roles; lowering materializes this closure as graph edges. TypeScript generation emits literal role and capability unions, a typed principal-bearing session contract, and a provider-neutral descriptor without choosing authentication middleware or storage.

## Integration and deployment invariant

An integration declares unique abstract operation names and must be called by a job or mutation and bound by at least one deployment. Calls are checked against the declared operation set. A deployment names an environment and binds each integration once to a unique uppercase configuration key; values and credentials are deliberately absent. Build targets select deployment IDs in project configuration outside Application IR. TypeScript generation emits port interfaces, caller descriptors, and configuration-key bindings without choosing providers or infrastructure clients.

## Runtime assembly boundary

Runtime assembly is a target artifact, not a canonical node. It combines one resolved build target with Application IR and emits a strict manifest containing the selected persistence boundary and dialect, the persistence operations actually required by the application, the selected deployment environment, every required integration port and operation, and configuration-key names. Assembly fails when the target references a missing persistence or deployment node, omits a deployment required by a called integration, or selects a deployment that does not bind every required port.

The generated bootstrap contract contains structural adapter interfaces and startup validation for every required method and non-empty configuration value. Adapters and configuration are supplied by the host application. The contract neither reads environment variables nor names providers, credentials, infrastructure SDKs, connection libraries, or client constructors. Runtime assembly manifests use strict schemas so those fields cannot be smuggled into the target artifact.

## Adapter conformance boundary

Each runtime assembly can emit a target-specific TypeScript conformance harness. Its probe interface requires one host-authored probe for every persistence and integration operation in the manifest. This gives adapter packages compile-time evidence that they implement the complete target contract and runtime evidence that each operation behaves correctly against a safe test instance chosen by the adapter author.

The harness executes probes sequentially, continues after individual failures, and returns a strict report containing the target, adapter, operation, status, duration, and normalized failure message. The platform deliberately supplies no records, keys, endpoints, or destructive test behavior: probe authors control fixtures, isolation, cleanup, and whether an implementation is suitable for local, containerized, or remote conformance testing. Configuration values are passed to integration probes only after bootstrap validation.

## Application runtime composition boundary

A selected assembly can emit an `ApplicationRuntime` composition that first validates its bootstrap input and host services. Query, transaction, create, update, and delete operations route to the selected persistence adapter. Named integration invocations route to the matching bound adapter operation. Authorization, event publication, and aggregate evaluation route to explicit provider-neutral host services because they are platform behavior rather than persistence or deployment choices.

The composition implements the complete canonical runtime interface while requiring only the persistence capabilities discovered during assembly. Calling a persistence operation absent from the target manifest fails explicitly, as does invoking an unknown integration or operation. The transaction label remains an application scope identifier; the selected target determines the persistence adapter that executes it. Composition imports only generated contracts and never reads configuration sources, constructs clients, or imports infrastructure SDKs.

## Runtime lifecycle and health boundary

A composed runtime host declares explicit lifecycle adapters for persistence, every selected integration, and platform services. Startup proceeds in dependency order: persistence first, integrations next, and platform ingress last. A startup failure stops every participant that already started in reverse order. Readiness checks run sequentially and return a strict target report with healthy, degraded, or unhealthy status for every participant; thrown or malformed health responses become unhealthy checks rather than escaping the report.

Draining and shutdown reverse dependency order so platform ingress stops accepting work before integrations and persistence are torn down. Every drain and stop hook is attempted even when an earlier participant fails, and failures are returned together in a lifecycle error. Repeated drain and shutdown calls are idempotent, lifecycle phase is explicit, and hosts may restart after stopping. Adapter authors control the actual client lifecycle behavior; generated code defines ordering and contracts without signals, process handlers, orchestrators, probes, or provider SDKs.

## Observability and diagnostics boundary

Runtime diagnostics use one strict vendor-neutral event protocol across application operations, lifecycle transitions, readiness checks, and adapter conformance probes. Events identify the target, kind, subject, status, correlation ID, span ID, optional parent span, duration, normalized failure message, and primitive stable attributes. Async and synchronous spans emit paired start and completion or failure events with the same span identity. A host-supplied context accessor propagates correlation without selecting async-local storage, tracing headers, request middleware, or a transport.

Generated compositions observe persistence operations, integration invocation, authorization, event publication, and aggregation. Lifecycle controllers observe phase transitions and participant hooks; health checks report their exact health status and timing; conformance probes report adapter and operation identity. The diagnostic boundary deliberately excludes query parameters, mutation values, event payloads, integration inputs, configuration values, credentials, and adapter client objects. Sink exceptions are isolated so telemetry cannot alter application, lifecycle, or conformance behavior. Targets emit a small diagnostic factory, while sinks remain free to buffer, log, export, sample, or discard events without introducing a vendor into generated code.

## Typed entrypoint boundary

A target can emit a transport-neutral registry with one named handler for every query, action, and background job. Query handlers use the generated parameter and result contracts. Action handlers use the invoked mutation input and return contracts. Protected queries and actions require a typed principal in their request envelope. Job payloads are inferred from the event types of every workflow that schedules the job, producing a union when one job serves multiple triggers.

Every request may carry a diagnostic correlation context. A host-supplied context runner decides how that context is propagated, allowing async-local state or another mechanism without embedding one in the platform. Entrypoints reject work unless the runtime lifecycle is running and emit safe timed entrypoint spans when diagnostics are enabled. The registry records only entrypoint kind and canonical name; principals, query parameters, mutation inputs, event payloads, and job data remain outside diagnostics. Generated handlers contain no paths, verbs, status codes, serialization, headers, command-line parsing, acknowledgements, queue clients, or transport SDKs, so HTTP, RPC, CLI, and messaging adapters can all consume the same contract.

### Invocation policies

The same request envelope can carry transport-neutral invocation controls: an absolute deadline, a cancellation signal, and an idempotency key. Generated policy maps are keyed by the exact query, action, and job names, so misspelled or stale configuration fails type checking. A policy can impose a relative deadline, require or optionally honor idempotency, cap concurrent executions, and either reject overload immediately or wait for capacity.

The default executor includes bounded in-memory idempotency and concurrency coordinators. Both coordinator contracts are replaceable so a multi-process host can supply durable or distributed implementations without changing generated handlers. Idempotency is scoped by entrypoint kind and name, shares in-flight work, retains successful results, and removes failed attempts so they may be retried. Waiting concurrency calls remain deadline- and cancellation-aware.

Deadline or cancellation ends the caller's wait but cannot forcibly terminate arbitrary application code. Cooperative job handlers receive the original request controls and can observe their cancellation signal; adapters may also translate native cancellation into the neutral signal. This preserves honest semantics while avoiding dependencies on web abort APIs, queue leases, process signals, or a specific scheduler.

## Transport adapter boundary

The generated transport artifact converts the entrypoint registry into one discriminated invocation union. Every member fixes the entrypoint kind, canonical name, exact request envelope, and awaited result type. Its dispatcher performs name-based routing and reports unknown entrypoints with a stable runtime error. A validated manifest advertises every available query, action, and job plus whether the boundary requires an authenticated principal.

Protocol implementations conform through `ApplicationTransportAdapter<TBinding>`. Binding receives only the manifest and dispatcher and returns an adapter-owned binding such as a router, server handle, command registry, or consumer set. Optional unbinding provides deterministic cleanup. Paths, methods, headers, codecs, status codes, acknowledgements, delivery guarantees, and protocol clients remain the adapter's responsibility and do not enter Application IR or generated application handlers.

The generated conformance harness binds an adapter to isolated probe handlers and drives it through an adapter-supplied test driver. It verifies every generated query, action, and job; preservation of inputs, principals, diagnostic context, and invocation controls; result propagation; failure propagation; unknown-entrypoint rejection; and cleanup. Results use the existing structured conformance report and diagnostic protocol with `transport` as an adapter kind. This lets an HTTP, RPC, CLI, or messaging package prove the common decoded-envelope contract while retaining protocol-specific integration tests of its own.

### Runtime codecs and boundary validation

The compiler lowers Application IR types into a compact JSON-Schema-compatible codec document. Definitions preserve primitive and named types, strict nested objects, nullable values, unions, lists, entity references and relations, events, query parameters and results, mutation inputs and results, and the base principal contract. Entrypoint records associate those definitions with the exact query, action, and job names.

The runtime validator performs no coercion. Integers must be finite safe integers, required and additional properties are enforced, unions must match at least one member, and `$defs` references resolve through the generated document. Failures contain stable codes and JSON Pointer paths but never rejected values. The generated dispatcher validates inputs and principals before application execution and declared results afterward. A missing or malformed input therefore cannot reach domain behavior, while an invalid application result becomes a server-side contract failure.

The HTTP/JSON adapter maps input failures to `400`, principal failures to `401`, and result failures to `500`. Client-visible input and principal errors include safe structural issues; result issues remain hidden. Transport conformance uses sentinel values and disables domain validation explicitly, keeping protocol fidelity tests separate from application schema tests.

The same codec document emits OpenAPI 3.1. Routes reference shared component schemas rather than duplicating application shapes. Operations describe JSON envelopes, metadata and invocation-control headers, success types, and deterministic error responses. Authentication remains host-defined, so protected operations use the machine-readable `x-authenticated` marker instead of inventing a bearer, cookie, or API-key scheme.

### Contract evolution and compatibility

`--contract` serializes the validated codec document as a semantic snapshot. Compatibility analysis compares those snapshots rather than diffing generated TypeScript text or formatting-sensitive OpenAPI JSON. It follows `$defs` references transitively, so a change to a shared alias, entity, event, query item, or principal is attributed to every affected entrypoint path.

Compatibility is directional. A new server must continue accepting every request accepted by the baseline: adding an optional input or relaxing a requirement is additive, while adding a required input, removing an accepted property, narrowing a union, or requiring authentication is breaking. Previous consumers must continue understanding new results: narrowing produced values and adding response fields are additive under the tolerant-reader convention, while removing required output fields or widening output types is breaking. Entrypoint additions are additive and removals are breaking.

The comparator emits stable JSON Pointer paths, change kinds, human-readable messages, and `additive` or `breaking` classifications. `backward-compatible` rejects breaking changes, `exact` rejects every semantic change, and `allow-breaking` records changes without failing. The CLI accepts `--contract-baseline`, writes `--contract-report`, and applies `--compatibility`; the report is written before a failing policy raises its concise build error.

```bash
pnpm dev examples/restaurant/app.slop \
  --target Production \
  --contract-baseline previous-contract.json \
  --contract-report contract-report.json \
  --compatibility backward-compatible
```

### Generated TypeScript client

`--client` emits an application-specific HTTP/JSON client from the same types and codec snapshot used by the server. Its canonical-name surface separates `queries`, `actions`, and `jobs`; every method accepts the exact generated input type and returns the exact awaited result type. Job payloads remain derived from workflow trigger events.

The client validates input before allocating a request, so dynamically sourced invalid values fail locally without network activity. Successful response values are validated against the generated result codec before they reach application code. Invalid JSON, malformed envelopes, declared remote failures, and response-schema violations therefore remain distinct failure modes.

The reusable client transport uses Web `Request`, `Response`, `Headers`, `AbortSignal`, and an injectable `fetch(Request)` function. A static or asynchronous header provider supplies authentication without selecting bearer tokens, cookies, or another credential mechanism. Per-call options carry cancellation, absolute deadlines, idempotency keys, correlation IDs, parent spans, and additional headers.

Remote error envelopes become `HttpJsonResponseError` values with stable status, code, safe structural issues, and returned correlation ID. Network and native cancellation failures are not rewritten, preserving the host platform's retry and abort semantics. The generated client imports application types and codecs only; it has no dependency on server lifecycle, persistence, deployment configuration, or a UI framework.

### Reactive client cache

The same client artifact exposes `createApplicationCachedClient`. Each generated query becomes a typed resource with `fetch`, `peek`, `subscribe`, and `invalidate` operations. The shared runtime cache uses deterministic keys for JSON-shaped parameters, deduplicates concurrent reads, observes configurable freshness windows, retains the last successful value across refresh failures, and reports `idle`, `loading`, `ready`, or `error` snapshots. It is an observable store with no React, Redux, signals, or browser dependency.

Server-state and subscription declarations are compiled into executable cache wiring. A named server state invalidates its bound query. A typed event method follows `Event → Subscription → ServerState → Query`, marks every affected key stale, and by default refetches keys with active observers. Unobserved data remains stale until its next read, avoiding background work for inactive screens. Hosts can inject a cache instance to control its clock, freshness policy, and lifetime.

```ts
const remote = createApplicationClient({ baseUrl, fetch });
const application = createApplicationCachedClient(remote);
const stop = application.queries.SearchRestaurants.subscribe(
  { search: "pizza" },
  (snapshot) => render(snapshot),
);

await application.queries.SearchRestaurants.fetch({ search: "pizza" });
await application.events.RestaurantActiveChanged({ id, active: false });
stop();
```

### Action-driven cache coherence

The cached client also exposes every generated action with its exact mutation input and awaited result types. The compiler derives affected queries through `Action → Mutation → Event → Subscription → ServerState → Query`; no hand-maintained invalidation tags or endpoint naming conventions are involved.

Invalidation is success-gated. A rejected remote action leaves cached data untouched. After a successful action, every derived query is marked stale and active observers refetch by default. A caller can disable active refetch while retaining stale marking through `{ invalidation: { refetchActive: false } }`.

Follow-up read failures are recorded on cache snapshots while retaining the last successful value, but they do not reject the already-committed action. This prevents callers from retrying a mutation merely because reconciliation failed. The subscription event pump remains authoritative for changes made by other clients and can safely invalidate the same query again.

```ts
await application.actions.ToggleRestaurantActive(
  { id, active: false },
  {
    request: { idempotencyKey: `toggle-${id}` },
    invalidation: { refetchActive: true },
  },
);
```

### Optimistic cache transactions

An action call may provide an `optimistic` callback. Its generated transaction surface contains one method per typed query, accepting that query's exact parameter and result types. Updates are applied synchronously before the remote action begins, and query snapshots expose `optimistic: true` while the transaction owns their values.

If the action fails—or the optimistic callback itself throws—the cache restores every recorded baseline and notifies observers. A successful action commits the projected values, clears their optimistic marker, and then follows the normal graph-derived invalidation and reconciliation path. This makes the optimistic projection temporary policy around the existing action rather than a second mutation model.

Authoritative data is protected by a per-entry data version. If a subscription-triggered or explicit server refresh completes while an optimistic action remains in flight, a later rollback cannot overwrite that newer result. Concurrent optimistic transactions targeting the same query key are rejected explicitly; transactions over different keys remain independent.

```ts
await application.actions.ToggleRestaurantActive(
  { id, active: false },
  {
    optimistic: ({ queries }) => {
      queries.SearchRestaurants({ search: "" }, (current) => ({
        ...current!,
        items: current!.items.map((restaurant) =>
          restaurant.id === id
            ? { ...restaurant, active: false }
            : restaurant
        ),
      }));
    },
  },
);
```

### Action invocation state

Every cached action has a matching typed resource under `actionState`. `peek` returns its current snapshot, `subscribe` observes transitions, and `reset` clears a settled outcome. Resources use the action's exact mutation-input and awaited-result types, while the shared runtime store remains independent of UI frameworks and form libraries.

State is keyed by canonical action name plus deterministically serialized input. Snapshots report `idle`, `pending`, `success`, or `error`, the number of matching calls still pending, the latest invocation ID, timing, and the latest result or error. Resetting pending state is rejected so active work cannot disappear from the interface accidentally.

Overlapping calls are ordered by invocation ID. Pending count includes all active calls, but an older call settling later cannot replace the newer call's outcome. Remote settlement ends the action's pending state before cache reconciliation; refresh failures therefore remain query-cache errors rather than being misreported as action failures.

```ts
const input = { id, active: false };
const stop = application.actionState.ToggleRestaurantActive.subscribe(
  input,
  ({ status, error }) => renderActionState(status, error),
);

await application.actions.ToggleRestaurantActive(input);
application.actionState.ToggleRestaurantActive.reset(input);
stop();
```

### Subscription event pump

`createApplicationEventPump` connects the cached client to a transport-neutral `RuntimeSubscriptionSource`. A source opens an `AsyncIterable` for the generated event-name set and receives an abort signal plus the last successfully handled cursor. That boundary can be implemented by SSE, WebSockets, long polling, a service worker, or a queue SDK without changing the Application IR, cache, or generated client.

Every incoming event name is checked against the compiled subscription graph and its payload is validated against the generated event codec before dispatch. The cursor advances only after validation and cache invalidation succeed. On connection loss or handler failure, the pump applies a bounded or unbounded host-selected reconnect policy and resumes from the last acknowledged cursor.

The pump implements the shared lifecycle adapter contract: `start` is idempotent, `health` distinguishes connected, retrying, and failed states, while `drain` and `stop` abort the source and await deterministic completion. Its observable snapshot exposes phase, reconnect attempts, cursor, and terminal error without selecting an observability or UI library.

```ts
const pump = createApplicationEventPump(application, source, {
  maxReconnectAttempts: 8,
  reconnectDelayMs: (attempt) => Math.min(500 * 2 ** attempt, 30_000),
});

pump.start();
await pump.health();
await pump.drain();
```

### HTTP/JSON profile

`@slopmissle/http-json` is the first concrete transport package. It depends on the runtime contract but not on Application IR, compiler internals, Node's HTTP server, or a web framework. It binds a generated dispatcher to Web-standard `Request` and `Response` values and exposes one handler that can be mounted in any compatible host.

The default route profile is `POST /runtime/{queries|actions|jobs}/{canonicalName}` with a JSON body shaped as `{ "input": ... }`. An injected authenticator derives the principal from trusted protocol state; principals in the body are ignored. `x-correlation-id` and `x-parent-span-id` become diagnostic context, `idempotency-key` becomes invocation control, `x-deadline-at` carries an absolute epoch-millisecond deadline, and the native request abort signal becomes the neutral cancellation signal.

Successful dispatch returns `{ "ok": true, "result": ... }`. Jobs omit the undefined result. Protocol failures use `{ "ok": false, "error": { "code", "message" } }`; authentication, codec validation, media type, malformed JSON, missing routes, invocation deadlines, cancellation, overload, and missing idempotency keys have deterministic statuses. Unexpected failures are reported as `internal_error` without exposing their message unless a host explicitly opts into development disclosure.

The package includes an HTTP conformance driver that translates generated probe invocations into real Web requests. The generated transport suite therefore exercises the actual JSON serialization, route lookup, authentication hook, metadata headers, response parsing, and error mapping rather than merely reusing the dispatcher in memory.

## Persistence lowering

Canonical persistence nodes describe ownership and consistency without naming a database engine. They lower into a separate validated Relational IR containing databases, tables, columns, primary keys, indexes, foreign keys, and checks:

```text
Application IR
      ↓ lowerToRelational
Relational IR
      ├── snapshot diff → Migration plan
      ├── PostgreSQL emitter → SQL
      └── SQLite emitter → SQL
```

The dialect packages depend on `@slopmissle/relational`, not `@slopmissle/ir`. Build-target declarations remain outside the canonical graph and select a persistence boundary plus dialect for a particular compilation. Migration planning matches tables and columns by durable source-derived IDs, plans additive and rename operations, flags type/nullability changes for manual strategy, and never automatically plans destructive column removal.
