# Expanded language features

The language supports richer relations, value types, time-driven workflows,
modules, typed host calls, and expressions throughout the semantic graph.

## Relations

Relations declare both traversal names and one of four cardinalities:

```slopmissle
relation ProjectMembers {
  from Project
  to User
  as members
  inverse projects
  cardinality manyToMany
  through Membership
}
```

`oneToOne`, `oneToMany`, `manyToOne`, and `manyToMany` are supported. The
optional `through` entity gives a many-to-many association a domain identity
for membership attributes. Relational lowering emits the owning foreign key or
a two-key join table, and generated entity contracts expose both directions.

## Types and literals

Primitive types include `string`, `integer`, `decimal`, `boolean`, `date`, and
`timestamp`. Quoted strings are type expressions, so literal unions produce
discriminated TypeScript unions and JSON Schema enums:

```slopmissle
type Status = union<"draft", "review", "published">
```

Decimal literals are accepted in expressions. PostgreSQL and SQLite lowering
map temporal and decimal fields to their corresponding target representations.

Every persisted entity and generated many-to-many join table receives
system-managed `created_at` and `updated_at` timestamp columns with a current
timestamp default. PostgreSQL and SQLite output also installs update triggers
that refresh `updated_at` on writes.

## Time-driven workflows

A workflow may be driven by one event or one schedule:

```slopmissle
extern handler sweepExpired(now: timestamp): boolean

job SweepExpired {
  handler sweepExpired
  retries 2
  backoff fixed
}

workflow ExpirySweep {
  steps SweepExpired
  failure halt
}

schedule EveryHour {
  interval 1 hours
  overlap queue
  timezone "UTC"
  missedRuns all
  fires ExpirySweep
}

schedulerAdapter DurableScheduler {
  protocol postgres
  url "DATABASE_URL"
  batchSize 32
  lease 5 minutes
  pollInterval 1 seconds
}

deployment ProductionRuntime {
  environment production
  bindScheduler DurableScheduler
}
```

Schedules accept validated five-field cron strings or reusable duration values
such as `15 minutes`, `1 hours`, and `7 days` (compact quoted forms remain
supported). They also carry an IANA timezone, `missedRuns skip|latest|all`, and
`overlap skip|queue`. Scheduler adapter options may appear in any order. These
semantics are preserved in Application IR, generated TypeScript descriptors,
and runtime assembly manifests. The assembly also records the ordered workflow
jobs and its `halt` or `continue` failure policy.

A target containing schedules requires a scheduler adapter at bootstrap. The
adapter registers each cron or interval definition and reports occurrences with
a unique ID and firing timestamp. The generated lifecycle host starts the
scheduler after the application dependencies are ready, drains it before those
dependencies, and dispatches each occurrence through typed job handlers in
workflow order. A `halt` workflow stops at the first failed job; a `continue`
workflow records the failure and moves to the next job. Generated adapter
conformance includes a scheduler registration-and-lifecycle probe.

The runtime exports `createInProcessSchedulerAdapter()` as an immediately usable
timer-backed provider. It supports interval durations and standard numeric
five-field cron syntax (wildcards, lists, ranges, and steps) evaluated in UTC.
Intervals use fixed-delay execution so the same registration never overlaps
itself. Production hosts can supply a durable scheduler through the same
`RuntimeSchedulerAdapter` contract.

A bound PostgreSQL scheduler is included in the runtime assembly and the
generated `createRuntimeBootstrap()` factory constructs it from the declared
URL configuration. The CLI option `--scheduler-sql scheduler.sql` emits its
migration. Every scheduled job input carries `idempotencyKey`, equal to its
stable occurrence ID. When the job has an `idempotencyPolicy`, the generated
lifecycle host automatically uses the configured key-value coordinator.

## Modules and imports

Inline modules establish stable namespaces for declaration identities and must
be imported explicitly by name:

```slopmissle
app Support
import Shared

module Shared {
  type TicketState = union<"open", "closed">
}

entity Ticket {
  state: TicketState required
}
```

Unknown and duplicate modules are compile errors. Module declarations receive
IDs such as `module.shared.type-declaration.ticket-state`, avoiding collisions
between declaration kinds in the normalized graph.

## Typed host boundaries

Extern handlers and integration operations declare checked inputs and outputs:

```slopmissle
extern handler processPayment(order: reference<Order>): string

integration Payments {
  operation charge(order: reference<Order>, amount: decimal): string
}
```

Mutation integration calls are checked for missing, unknown, duplicate, and
mistyped arguments. Their result type flows into `let` bindings and mutation
return checking. Generated TypeScript ports preserve each signature.

## Expressions everywhere

Invariants operate on arbitrary boolean expressions, derived state computes an
expression, and aggregates accept expressions in parentheses:

```slopmissle
invariant PositiveTotal {
  on LineItem
  check price * quantity > 0.0
  message "Line item total must be positive"
}

derivedState CartTotal {
  from CartUi
  compute state.price * state.quantity
  exposeTo Cart
}

query Totals: many<decimal> {
  from LineItem as line
  select { total: sum(line.price * line.quantity) }
}
```

These expressions use the shared AST/IR algebra and are preserved for semantic
analysis and target code generation.

## Autonomous agents and handoffs

Agents are typed application declarations rather than opaque model calls. Their
model, instruction set, readable entities, tools, memory scope, monetary budget,
required capability, emitted events, and conditional approval guards are all
preserved in Application IR. A `handoff` connects two agents with a typed
condition and an explicit context-transfer list. Agent event production also
participates in event-liveness analysis.

```slopmissle
agent SupportAgent {
  model "openai:gpt-5"
  instructions SupportInstructions
  reads Customer, Order, Ticket
  tools FindOrder, RefundOrder, EscalateTicket
  memory conversation scoped principal
  budget 2 usd per conversation
  requires SupportCustomer
  emits TicketResolved, TicketEscalated
  guard HumanApproval when refund.amount > 100
}
```

## Durable and distributed execution

`process` declares named states, a start state, event- or operation-driven
transitions, timeouts, and compensations. Compilation rejects duplicate or
unknown states, inert transitions, invalid timeout destinations, and duplicate
compensations. Process event consumption is included in event-liveness checks.

`consistency` carries an entity invariant, concurrency policy, retry limit,
isolation level, and partition field. Partition fields are checked against the
resource schema. `saga` preserves ordered steps and compensators and rejects
duplicate operations.

## Evolution, offline sync, and collaboration

`migration` represents one sequential schema-version step with additions,
backfills, validations, and an `expandContract`, `rolling`, or `offline`
deployment strategy. Existing-field additions, unknown backfill targets, and
non-sequential versions are rejected. `deprecation` records a checked field and
replacement plus an ISO removal date.

`sync` records local/remote stores, direction, tombstone retention, principal
scope, and either a clock-based policy or field-level merge policy. Conflict
fields are checked against the entity. `collaboration` adds presence, cursors,
history retention, CRDT/OT merge intent, and a permission that must govern the
collaborated resource.

## Verification, observability, budgets, and governance

The compiler normalizes universal `spec` assertions, example-based `test`
fixtures and event expectations, and concurrent generative `property` checks.
`observe` declarations preserve trace intent, metric shapes and dimensions,
redaction, and alert thresholds. `budget` declarations carry latency,
query-count, payload, cost, token, and tool-call constraints; duplicate metrics
and malformed percentiles are compile errors.

`classification` validates governed entity fields and records category,
residency, retention, encryption, export, and erasure requirements. `consent`
connects a principal and purpose to a checked, deduplicated field set and records
whether consent is revocable.

Generated TypeScript exports dedicated manifests for agents, handoffs,
processes, consistency policies, sagas, evolution, sync, collaboration,
specifications, observability, performance budgets, and data governance so
runtime and provider adapters can implement these semantics without reparsing
source text.
