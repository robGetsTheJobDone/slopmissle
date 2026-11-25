# Test framework

The test-plan IR says what must be verified. The test framework runs it. One core package defines the contract, and one package per layer-and-stack combination binds that contract to a real host, the way renderer packages bind the renderer contract to React, Preact, and Expo.

```sh
pnpm tsx apps/cli/src/index.ts path/to/app.slop \
  --target Local \
  --test-suite tests/
```

That writes the plan, the application graph, and one vitest suite per stack. Generated suites are disposable; the plan and the drivers are not.

## A worked example

`examples/restaurant-sqlite` carries its generated suites in `tests/`, checked in and run by the repository's own test command.

```sh
pnpm generate:demo:tests   # regenerate the suites from the application
pnpm test:demo             # regenerate, then run them
```

Regenerating writes six files: the plan, the application graph, and one suite per layer. A case reads like the declaration it came from.

```ts
it("AddRestaurant rejects input that fails \"Restaurant capacity must be positive\" [high]", async (context) => {
  const result = await harness.run("case:backend:mutation-guard:mutation-restaurant-add:1");
  if (result.status === "unsupported") context.skip(describeUnsupported(result));
  expect(describeFailures(result), describeFailures(result)).toBe("");
}, 15000);
```

Twenty-one cases pass against a real SQLite database and a real renderer. Five skip, each naming the step its stack cannot run: the scheduler and webhook cases need the generated runtime, and the form-validation case needs a host that enforces required fields. Nothing is reported as verified that was not.

The richer example applications run the same way. Across the four applications in `examples`, every backend case either passes against a real database or reports the step its stack cannot reach; none fail.

The example is covered by the freshness test, so a change to the lowering that would alter these suites fails the build until they are regenerated.

## Browser journeys

Run a generated browser case directly from the app source. Install the Chromium headless shell once:

```sh
PLAYWRIGHT_SKIP_BROWSER_GC=1 pnpm exec playwright-core install chromium --only-shell
pnpm test:browser examples/ember/app.slop Local swipe-card-gesture-release
pnpm test:browser examples/private-club/app.slop Local handoff:case:e2e:journey:action-club-apply-for-membership
```

The optional case filter is a substring of the generated case ID. With no filter, the runner attempts all UI journeys. It generates the app into a temporary directory, starts a fresh SQLite database for each case, and drives real DOM interactions. Browser requests are confined to the local test server. For password authentication it provisions each actor in the test database and signs in through the app in a separate browser context. It observes action responses, stored records, and committed outbox entries when the plan calls for them. Add `--headed` to watch the run in a visible Chrome window with slower interactions. Set `SLOPMISSLE_BROWSER_EXECUTABLE` to use a specific Chromium executable.

## The contract

`@slopmissle/test-harness` owns four things.

- **Drivers.** A driver executes one plan step against a real host and reports what happened. It never asserts. A step the stack cannot run raises `UnsupportedTestStepError`.
- **Observations.** What a driver reports: whether the call was allowed, what it returned, which events were emitted, what rendered, which tools an agent called, and so on. Every field is optional.
- **Assertions.** The evaluator decides each plan assertion from the observations. An assertion the driver could not observe is `unverified`, never `satisfied`. `strict: true` turns unverified into failure.
- **Emission.** A stack descriptor plus the plan produces a vitest file. Every stack emits the same suite shape and differs only where it must.

A case ends in one of three states. `passed` means it ran and every assertion that could be decided held. `failed` means an assertion was violated or a step threw. `unsupported` means this stack cannot run one of the steps, so the generated suite skips it with the reason. Unsupported is not a pass: a database-backed backend driver genuinely cannot deliver a webhook, and the report says so rather than hiding it.

## Stacks

| Package | Layer | Runs against |
| --- | --- | --- |
| `test-backend-sqlite` | backend | A real in-memory SQLite database: relational schema, foreign-key-aware seeding, queries and mutations through the persistence adapter. |
| `test-backend-runtime` | backend | The application's own generated entrypoints, composed over that database. Decides capability denial, event emission, audit, and transaction rollback, because the emitted code performs them. |
| `test-frontend` | frontend | A real renderer host, default in-memory. Mounts surfaces from UI lowering and invokes controls through the host. |
| `test-frontend-react-dom` | frontend | The React DOM host. Submits forms through the rendered submit handler. |
| `test-frontend-preact-dom` | frontend | The Preact DOM host. Submits forms through the rendered submit handler. |
| `test-frontend-expo` | frontend | The Expo host. Form submission is unsupported because that host exposes no submit handler. |
| `test-e2e-http` | e2e | A wired HTTP transport binding. Denials are read off real status codes. |
| `test-agent-scripted` | agent | A scripted model behind an `AgentModel` seam, so agent tests are reproducible. |
| `test-eval-scripted` | eval | A scripted model plus a `RubricJudge` seam, scored over the samples and threshold the plan declares. |

## What a stack can and cannot decide

A stack reports `unsupported` wherever the answer is genuinely outside its reach, rather than passing on its own silence. Three examples from the stacks that ship today.

- The SQLite backend driver runs a real database, so it decides queries, mutations, and invariants backed by a check constraint. It does not decide capability denial, event emission, or rollback, because the emitted code performs those rather than the adapter.
- The runtime backend driver composes the application's own generated entrypoints over that same database, so it decides all of those. What it still cannot reach is anything with no runtime path at all: webhook delivery, workflow scheduling, and concurrent replay.
- The frontend driver mounts real surfaces, so it decides rendering, collection branches, interactions, and state updates. Route guarding belongs to the router, so a guarded-route case is out of reach.
- Form validation is decided only by a renderer binding that declares `validatesForms`. A host that submits straight to the action cannot tell a blocked form from an accepted one, so those cases are reported unsupported.

Collection branches are driven through real runtime collections: the empty branch resolves with no rows, the error branch rejects, and the loading branch starts a load that never settles.

## Reaching the cases a database alone cannot

The two backend stacks answer different questions about the same application. Against the private-club example, the persistence-backed stack decides 66 cases and reports 37 as out of reach. The runtime-backed stack, composing that application's own generated entrypoints over the same database, decides 94 and reports 8.

What moved: capability denial, event emission, audit records, and transaction rollback are all performed by the emitted code, so a stack that only holds the database can only report them as unreached. What remains out of reach is what has no runtime path at all — job retry, workflow scheduling, webhook delivery, and concurrent replay.

Reproducing that measurement needs the application's runtime modules, which the example does not check in:

```sh
pnpm generate:club:runtime
```

## The capability seam

A generated application does not decide capabilities itself. It calls `runtime.authorize(principal, capability)` and the host answers, so a test that stubs the answer proves nothing. `createCapabilityAuthorizer` answers from the graph's own role grants, which makes the case meaningful in the other direction: it verifies that the emitted code asks about the capability the declaration named, at the point the declaration implies.

For the same reason the negative case authenticates as an identified principal holding nothing, rather than as an anonymous visitor. Refusing an anonymous caller and refusing a signed-in caller who lacks a capability are different claims, and only the second is about authorization.

## Writing a driver for a new stack

Implement `TestPlanDriver`, report only what you observed, and raise `UnsupportedTestStepError` for the rest.

```ts
import { UnsupportedTestStepError, type TestPlanDriver } from "@slopmissle/test-harness";

export function createMyTestDriver(options: MyOptions): TestPlanDriver {
  return {
    layer: "backend",
    name: "my-stack",
    setUp: () => { /* build the world for one case */ },
    tearDown: () => { /* tear it down, pass or fail */ },
    execute(step, context) {
      if (step.kind === "invokeQuery") return runQuery(step, context.inputs);
      throw new UnsupportedTestStepError(step, "my-stack");
    },
  };
}
```

Then export a `TestStackDescriptor` so suites can be emitted for it, and a contributor built with `createTestHarnessTarget` so a generated application package can include it.

## Test input

Input is generated from the plan's value generators and is deterministic in its seed, so a failing case reproduces from its identifier. A negative case does not blanket-violate its input. The lowering reads the guard's own condition and names the single input to break, and the value that breaks it: the literal an inequality refuses, the boundary a comparison rejects, or another input's value where the guard compares two. A guard the lowering cannot solve, or one sitting behind a lookup, yields no case at all rather than one that trips a different guard first.

Positive cases get the same treatment in reverse. Generated input satisfies the declared type without knowing the domain, so the guards say what a usable value looks like, and an input the operation feeds into a lookup is filled with the key of a row the driver actually seeded.

Guards over stored state get the same treatment. An operation that reads a record before checking it has its record seeded by the case rather than conjured to satisfy a foreign key, and the fields its guards read are seeded with values those guards accept: the literal an equality names, true for a flag read on its own, and a generous amount for a quantity compared against an input.

Two more pieces of the same idea sit in the drivers. A parameter a query matches against a stored field is filled with that field's value from a row the driver seeded, read off the predicate rather than guessed. A query carrying a visibility predicate is handed the principal the case authenticated as, with every member the predicate reads filled in, because the adapter refuses such a query outright without one.
