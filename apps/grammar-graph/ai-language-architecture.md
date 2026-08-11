# Slopmissle language architecture and declaration relationship guide

This guide explains how the complete Slopmissle grammar fits together. The canonical `slopmissle.langium` supplied beside this document is authoritative for exact syntax, cardinality, keywords, and reference types.

## Compilation model

```text
.slop source
  -> Langium AST and reference linking
  -> canonical Application IR (provider-neutral intent)
  -> specialized IR layers (relational, retrieval, UI, authorization, runtime)
  -> target/deployment planning
  -> generated hosts, clients, schemas, adapters, and conformance checks
```

Stable authored identities connect source declarations to IR nodes, graph nodes, migrations, diagnostics, visual edits, audit history, and generated artifacts. Names resolve references inside the language. Never substitute a quoted identity where a name reference is required.

## File composition

- `app` names the application and may declare its stable identity.
- `import` brings another named module into scope.
- `module` groups declarations and may contain imports.
- `Declaration` is the complete union of application intent described below.
- `target` selects persistence dialect, deployment, renderer, host, template, and design system. Targets must come after declarations.

## Configuration and feature control

- `configuration`: typed environment-backed configuration with secrecy, defaults, and environment scope. Other declarations refer to environment key names, never secret values.
- `featureFlag`: typed flag defaults, rollout, targeting, unavailability behavior, and per-environment overrides.
- `deprecation`: records replacement and removal intent for a declaration or field.

Configuration flows into deployment/runtime assembly. Feature flags can guard generated behavior and UI while preserving one canonical application model.

## Type and domain model

- `type`: aliases primitive, literal, named, optional, list, reference, object, or union type expressions.
- `entity`: persistent domain object with typed fields and stable field identities.
- `relation`: typed entity relationship, inverse, cardinality, optional join entity, and requiredness.
- `invariant`: domain rule attached to an entity field; enforced independently of any single mutation path.
- `persistence`: groups entities stored transactionally and is selected by build targets.

Entities and relations lower to relational IR. Queries read them; mutations and transactions write them; search/vector indexes project them; classification/consent govern their fields; persistence adapters execute the plan.

## Read and write behavior

- `query`: authorized read algebra with parameters, traversal, filtering, grouping, ordering, pagination, and selection.
- `mutation`: authorized command with parameters and a transaction body.
- `transaction`: reusable transactional operation where supported by the grammar.
- Transaction statements assert conditions, create/update/delete entities, and emit events.
- `action`: invocation-facing alias that invokes a query, mutation, action, or job according to its typed grammar reference.
- `event`: typed fact emitted by mutations or runtime behavior.
- `subscription`: continuous event-facing interface.
- `effect`: event-triggered user-supplied handler boundary.

Queries and mutations are transport/domain operations. Actions are UI/runtime commands. Events decouple writes from projections, cache invalidation, effects, workflows, subscriptions, webhooks, and audit-adjacent processing.

## Functions and custom code boundaries

- `function`: typed pure or declared-determinism function usable by supported expression/planner contexts.
- `extern function`: user-supplied typed function contract.
- `extern handler`: user-supplied durable handler contract.
- `integration`: named outbound service contract with operations.

Custom implementations live outside canonical intent. Generated wrappers validate inputs/outputs, enforce authorization, control retries/transactions, and prevent provider credentials from entering UI or canonical IR.

## Events, jobs, workflows, and durable work

- `job`: retryable handler or integration call with backoff policy.
- `schedule`: cron/interval trigger for supported runtime invocation targets.
- `workflow`: event-triggered ordered jobs with failure policy.
- `outbox`: persistence-backed event delivery policy.
- `process`: durable state machine with states, transitions, timeouts, operations, and compensation.
- `consistency`: consistency policy over a process.
- `saga`: durable operation/compensator sequence.
- `handoff`: typed transfer between agents.

Events trigger workflows/effects/subscriptions and refresh projections. Outbox guarantees bridge transactions to asynchronous delivery. Processes and sagas represent durable multi-step coordination; jobs are execution units.

## Agents

- `agent`: model/provider, instructions, tools, memory, output contract, and optional guards.
- `handoff`: source/target agent transfer with typed context rules.
- Agent guards reference policy intent and run before tool/model execution.
- Agent tools reference query, mutation, action, job, integration, function, or external boundaries allowed by the grammar.

Agent declarations describe orchestration intent; providers and secrets remain deployment/runtime concerns.

## Authentication and authorization

- `identity`: principal claims.
- `authentication`: password/OIDC providers, account linking, and session policy for a principal identity.
- `capability`: named coarse-grained permission granted by roles.
- `role`: grants capabilities.
- `policy`: connects principal/role context to authorizable queries and mutations.
- `relationship`: resource relationship kinds such as owner, author, member, parent, or assignee.
- `permission`: named resource action derived from roles, relationships, attributes, and resource state.
- `operation`: binds an executable query/mutation to the exact resource and permission authorizing it.
- `sessionState`: exposes constrained identity/role state to runtime/UI.

Authentication establishes a principal. Roles grant capabilities. `requires` protects coarse-grained operations. Relationship/permission/operation declarations support resource-scoped authorization and visibility predicates. Server enforcement is authoritative; UI visibility is convenience, never the security boundary.

## Audit, governance, privacy, and compliance

- `audit`: records mutation/authorization boundaries with actor, subject, retention, capture, and unavailable behavior.
- `classification`: labels data sensitivity and handling policy.
- `consent`: declares purpose, subject, data, grant/revoke behavior, and retention implications.
- `migration`: explicit add/backfill intent for reviewed schema evolution.
- `sync`: local/remote entity synchronization, conflict policy, merge fields, and transport behavior.
- `collaboration`: shared presence/history model over synchronized data.

Governance attaches to domain fields and operations, then influences storage, transport, audit, retention, generated APIs, and deployment validation.

## Assets and binary data

- `asset`: content class, accepted media types, size, access, ownership, scanning, and retention.
- `blobStore`: groups assets and declares encryption/versioning/transfer intent.
- `blobAdapter`: binds a blob store to local/S3-compatible runtime configuration.
- UI `image` renders an image expression; upload form fields reference image assets.

Direct upload/download uses signed grants while authorization remains server-controlled. Local MinIO and remote S3 are deployment choices for the same canonical asset/store intent.

## Cache and key-value state

- `queryCache`: query key, TTL, stale-while-revalidate, event invalidation, and stampede behavior.
- `cacheAdapter`: binds query cache intent to memory/Redis runtime configuration.
- `keyValueStore`: named namespaces for idempotency, rate limits, webhook replay, feature/runtime state, and durability.
- `keyValueAdapter`: binds key-value intent to memory/Redis runtime configuration.
- `rateLimit`: protects an invocation target using a key-value namespace and failure policy.
- `idempotencyPolicy`: protects durable commands/actions using a key-value namespace and retention policy.

Query caches store authorized query results and must scope keys by relevant principal/permission context. Key-value stores support coordination primitives, not domain relational truth.

## Search and vector retrieval

- `searchIndex`: entity projection, document ID, searchable/filterable/sortable/stored fields, refresh event, and consistency.
- `searchAdapter`: OpenSearch-compatible local/remote execution binding.
- `vectorIndex`: entity projection, embedded fields, dimensions, metric, metadata, refresh event, and consistency.
- `embeddingProvider`: local/OpenAI-compatible embedding execution binding.
- `vectorAdapter`: Qdrant/pgvector/OpenSearch-kNN-compatible vector execution binding as allowed by grammar/runtime support.

Queries/functions lower supported predicates to provider-neutral Retrieval IR. Indexes describe projection intent; adapters/providers describe deployment execution. Dimensions must agree across vector index and embedding provider.

## Webhooks and external delivery

- `webhook` outbound: sends events with endpoint, signing, secret rotation, retries, backoff, timeout, and dead letter policy.
- `webhook` inbound: receives events with signature verification, replay window, and replay-store namespace.
- `integration`: typed outbound service operations called by jobs or custom boundaries.

Outbound events should use outbox/durable delivery where required. Inbound delivery verifies signatures and replay before invoking application behavior.

## UI state and surfaces

- `component`: reusable UI surface with typed props, slots, variants, emitted events, and render nodes.
- `view`: page-level surface with title, query/server-state data, permissions, and render nodes.
- `shellLayout`: named regions and view placement.
- `navigation`: start route, route paths, views, layout, and optional permission requirements.
- `localState`: component-owned client state.
- `derivedState`: computed state exposed to a component.
- `sessionState`: safe principal/role state.
- `serverState`: query-backed state refreshed by subscriptions.

Only views are pages. Shell layout places views; navigation makes them reachable. Components are reused through `instance`, prop bindings, and slots. UI commands dispatch actions. UI data comes from view data/server state/component props/session/local/derived state.

## Render-tree algebra

- Layout nodes: `stack`, `grid`, `split`, `overlay`, `scroll`, and `slot`.
- Content nodes: `text`, `image`, and component `instance`.
- Control nodes: `button` and `form` with typed fields/submission.
- Flow nodes: `repeat` with loading/empty/error boundaries and `when` branches.
- Expressions support literals, references, access, calls where allowed, lists, objects, unary/binary logic, and action-state lookups.
- Presentation metadata carries recipe, variant, tone, emphasis, density, style token, spacing, alignment, and other grammar-defined properties into UI IR.

Every binding must resolve in its lexical roots. Component instances bind declared props and fill declared slots. Action-state expressions require the runtime action-state store and exact action input identity.

## Design system

- `designToken`: semantic role, category, and per-mode values.
- `designAsset`: named design-system asset.
- `designSystem`: theme modes, tokens, assets, component catalog, and template integration as defined by grammar.

Tokens lower to UI themes and renderer variables. Style recipes resolve semantic primitives to catalog components. Every style entry component must exist in the selected catalog, and required token roles/categories/modes must be present.

## Deployment and adapters

- `deployment`: environment plus bindings for integrations, blob, cache, key-value, scheduler, search, embedding, vector, and other grammar-defined adapters.
- `target`: persistence, dialect, deployment, renderer, host, template, and design system selection.
- `schedulerAdapter`: runtime schedule/job execution binding.

Canonical declarations describe required behavior. Adapter declarations describe provider configuration via environment keys. Deployment chooses one unambiguous adapter per required primitive. Target chooses the complete generated application shape.

## Specifications and verification

- `spec`: named semantic examples/properties as defined by grammar.
- `test`: given/when/expect/event-expect semantic conformance scenario.
- `property`: property-based invariant with generators/runs/seed.
- `observe`: metrics/telemetry policy.
- `budget`: performance constraints over observed measures.

These declarations turn application intent into generated conformance, property, observability, and performance checks rather than ordinary runtime business behavior.

## Cross-layer feature checklist

For each requested feature, decide explicitly whether it needs:

1. Domain types/entities/relations/invariants.
2. Persistence inclusion and migration intent.
3. Query/mutation/action/event behavior.
4. Authentication, capability, policy, or resource permission.
5. Audit, classification, consent, rate limit, or idempotency.
6. Cache/search/vector/blob/key-value/runtime primitives.
7. Component/view/state/navigation and design tokens.
8. Deployment adapter bindings and target compatibility.
9. Spec/test/property/observe/budget coverage.

Do not add layers the user did not request merely because they exist. Do not omit layers explicitly required for a feature to compile, be reachable, persist, authorize, or render.

## Canonical declaration coverage index

This index uses the canonical AST family names in readable form so grammar-guide drift can be checked mechanically:

- Configuration, feature flag, outbox, type, trait, entity, relation, invariant, persistence, and deprecation declarations.
- Query, query cache, mutation, transaction, action, event, subscription, and effect declarations.
- Workflow, schedule, job, process, consistency, saga, and handoff declarations.
- Function, predicate, extern function, extern handler, integration, agent, and webhook declarations.
- Audit, classification, consent, migration, sync, and collaboration declarations.
- Search index, search adapter, vector index, embedding provider, and vector adapter declarations.
- Asset, blob store, blob adapter, cache adapter, key value store, key value adapter, scheduler adapter, rate limit, and idempotency policy declarations.
- Component, view, layout, navigation, design token, design asset, design system, local state, derived state, session state, and server state declarations.
- Identity, authentication, role, capability, policy, authorization relationship, permission, and authorization operation declarations.
- Deployment declarations and build targets.
- Spec, semantic test, property, observe, performance budget, and feature-verification declarations.
