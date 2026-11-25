# Test-plan IR

The test-plan IR is a lowering of the canonical application graph into the verification work the application needs. It answers what must be exercised, by whom, with which seed data, and what must be true afterwards. It emits no executable test code: a harness generator consumes the plan the way the SQL emitters consume relational IR.

```sh
pnpm tsx apps/cli/src/index.ts path/to/app.slop \
  --target Production \
  --test-plan generated/application.test-plan.json
```

```ts
import { lowerToTestPlan, summarizeTestPlan } from "@slopmissle/test-plan";

const plan = lowerToTestPlan(applicationIr);
const plan1 = lowerToTestPlan(applicationIr, { layers: ["backend", "e2e"] });
```

## Shape

A plan is five suites over one shared world.

- **actors** — the principals a case runs as: anonymous, one per declared role with the capabilities that role grants, and a system actor that holds everything.
- **fixtures** — one seedable factory per entity, with a value generator per field, a reference for every relation the entity owns, the invariants that constrain it, and the fixtures it depends on.
- **seedOrder** — fixtures sorted so a fixture is seeded only after everything it references. A reference cycle keeps declaration order rather than failing.
- **suites** — one per layer, each with a harness description and its cases.
- **coverage**, **uncovered**, **diagnostics** — which graph node each case exercises, which verifiable nodes nothing reaches, and what the lowering could not build.

A case names its layer, kind, priority, source nodes, actor, fixtures, steps, and assertions. Steps and assertions are closed unions, so a harness generator can switch exhaustively over them.

## Layers

| Layer | Harness | What it verifies |
| --- | --- | --- |
| backend | node, server | Queries, mutations, invariants, authorization, jobs, schedules, webhooks, caches, indexes, processes, sagas, sync, migrations, and declared scenarios. |
| frontend | dom, browser | Views, component props and variants, slot fallbacks, collection loading/empty/error branches, conditional branches, form validation, gestures, routing, theming, and state isolation. |
| e2e | browser, application | Route and authentication checks, UI dispatch journeys, and direct transport cases. |
| agent | agent, application | Declared agents against their tool and read restrictions, guards, budgets, and handoffs, plus a driving agent asked to accomplish each action unaided. |
| eval | eval, application | Scored runs: agent quality and refusal rubrics, performance budgets, telemetry, and data governance. Each eval case carries a sample count and a pass threshold. |

## UI journeys

A dispatch journey identifies a routed view and a concrete button, form, or gesture release in its render tree. It follows component instances and slots, carries the authored control identity when available, and chooses an actor with the route and mutation capabilities. The journey requires evidence that the control dispatched the action. Direct invocation is a separate transport case. A journey reports missing dispatch evidence as a failure when its driver can execute the steps.

For a control inside a collection, the planner can seed rows from its view's query and use supported predicates and mutation guards to choose field values. It checks simple stored field updates and records unconditional durable events from the step that produced them. If one routed action returns a new record ID and another actor can operate on the same entity through a collection, the planner can generate a two-session journey. The second action must send the ID returned by the first.

The browser runner currently supports generated local-node SQLite targets and password authentication. Conditional event branches, opaque integration inputs, and target-specific bindings beyond this runner still require additional coverage.

## What the lowering guarantees

Every case traces back to the node that motivated it, so a graph change that leaves a node unexercised shows up in `uncovered` with a matching diagnostic instead of silently shrinking the suite. Declarations whose targets are missing are reported, not dropped: a field referencing an entity the graph never declares still yields a seedable fixture plus a `TEST_PLAN_FIXTURE_MISSING` diagnostic.

`testPlanFingerprint` gives a plan a stable identity, so a harness can tell whether a regenerated plan differs from the suite already on disk. `summarizeTestPlan` reports case counts per layer and per priority alongside covered and uncovered node counts.
