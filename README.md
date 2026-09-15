# Slopmissle 🚀

> Write slop. Launch software.

Slopmissle is a compiler for building applications from `.slop` files. You describe what your app *means*—its data, queries, mutations, permissions, screens, jobs, events, and deployment targets—and Slopmissle emits the mountain of code everyone was pretending they enjoyed writing by hand.

Yes, “missle” is spelled wrong. The correct spelling was too enterprise.

## The idea

Most application stacks ask you to describe the same restaurant seventeen times:

- once to the database;
- once to the API;
- once to TypeScript;
- once to the UI;
- once to the authorization layer;
- and once more at 2:13 a.m. when the migration disagrees with production.

Slopmissle asks you to describe the product once:

```slopmissle
app MissionControl

type MissionCard = object {
  id: string
  headline: string
  pilot: string
  priority: integer
}

designToken Ink {
  role "content.foreground"
  category color
  light "#172033"
  dark "#f7f8ff"
}

designToken Canvas {
  role "surface.canvas"
  category color
  light "#f4f6ff"
  dark "#090b14"
}

designToken Plasma {
  role "accent.background"
  category color
  light "#6d3cff"
  dark "#a78bfa"
}

designToken Orbit {
  role "layout.spacing"
  category spacing
  light 16
  dark 16
}

designToken Capsule {
  role "component.radius"
  category radius
  light 18
  dark 18
}

designAsset MissionMark {
  kind icon
  source "./assets/slopmissle-mark.svg"
  alt "Slopmissle in flight"
}

designSystem FlightDeck {
  template "shadcn"
  assets MissionMark
  tokens Ink, Canvas, Plasma, Orbit, Capsule
  modes light, dark
  default dark
}

entity Mission {
  headline: string required
  pilot: string required
  priority: integer required
  status: string required
}

persistence Hangar {
  stores Mission
  consistency transactional
}

query ReadyMissions(limit: integer = 12): page<MissionCard> {
  from Mission as mission
  where mission.status == "ready"
  order by mission.priority descending
  limit limit
  offset 0
  select {
    id: mission.id
    headline: mission.headline
    pilot: mission.pilot
    priority: mission.priority
  }
}

event MissionQueued {
  id: string required
}

mutation QueueMission(headline: string, pilot: string, priority: integer): string {
  transaction {
    assert headline != "" message "Every missile needs a mission"
    let mission = create Mission {
      headline: headline
      pilot: pilot
      priority: priority
      status: "ready"
    }
    emit MissionQueued { id: mission.id }
    return mission.id
  }
}

action AddMission {
  invokes QueueMission
}

subscription MissionUpdates {
  on MissionQueued
}

serverState LaunchQueue {
  query ReadyMissions
  refreshOn MissionUpdates
}

view FlightDeck {
  title "Mission Control"
  data LaunchQueue
  stack vertical gap 24 style "page" {
    stack vertical gap 8 style "hero" {
      asset MissionMark style "mission-mark"
      text "SLOPMISSLE FLIGHT DECK" style "eyebrow" emphasis high
      text "Ship ideas at irresponsible velocity." style "display" emphasis high
      text "One source file. An unreasonable amount of application." style "lede" emphasis low
    }
    grid columns 3 gap 16 responsive phone: 1, tablet: 2, desktop: 3 {
      repeat mission in data.items {
        stack vertical gap 8 padding 16 style "mission-card" {
          text mission.headline style "card-title" emphasis high
          text mission.pilot style "label" emphasis low
          text mission.priority style "priority" tone positive
        }
      } empty {
        text "The launch queue is suspiciously peaceful."
      }
    }
    form NewMission title "Queue a mission" style "panel" dispatch AddMission {
      field headline: string required label "Mission" placeholder "Replace the CRUD layer"
      field pilot: string required label "Pilot" placeholder "Ada"
      field priority: integer required label "Priority" placeholder "9001"
      submit "Arm the slopmissle"
    }
  }
}

target Web {
  persistence Hangar
  dialect sqlite
  renderer "react-dom"
  host "local-node"
  designSystem FlightDeck
}
```

Then it turns that tasteful puddle of slop into typed application machinery.

```text
                         app.slop
                            │
                    Langium parser + LSP
                            │
                   canonical semantic graph
                  (the adult in the room)
                            │
          ┌─────────────────┼──────────────────┐
          │                 │                  │
     relational IR      runtime IR           UI IR
          │                 │                  │
   SQLite/Postgres     APIs, jobs, auth    React/Preact/Expo
          │                 │                  │
          └─────────────────┴──────────────────┘
                            │
                    an alarming amount
                      of generated code
```

Generated code is disposable. The semantic graph is the source of truth. This means you can throw the output away, regenerate it, and experience the rare software-engineering sensation known as “calm.”

## What can go in the slop?

Quite a lot, unfortunately for anyone hoping this was a weekend parser project:

- entities, relations, invariants, literals, unions, temporal types, and decimals;
- typed queries, transactions, mutations, actions, events, subscriptions, and workflows;
- identities, roles, capabilities, policies, sessions, password auth, and OIDC;
- views, components, layouts, navigation, state, themes, assets, and responsive rendering;
- scheduled jobs, durable processes, transactional outboxes, retries, and dead letters;
- blobs, caches, key-value stores, search indexes, vector indexes, webhooks, and rate limits;
- SQLite and PostgreSQL persistence;
- React DOM, native Preact, and Expo/React Native targets;
- generated OpenAPI, HTTP clients, codecs, migration plans, runtime assembly, and diagnostics.

In short: it is a compiler-backed application platform disguised as a file extension that sounds like lunch at a gas station.

## Why a compiler?

Because stringly typed configuration is where confidence goes to die.

Slopmissle parses `.slop` into an authoring AST, lowers that into a normalized application graph, validates the graph, and only then allows target generators to touch it. Renderers do not secretly invent database behavior. Database adapters do not decide what a user is allowed to do. Deployment configuration does not quietly mutate application meaning behind a shed.

The boundaries are deliberate:

```text
authoring syntax → canonical meaning → target-specific plans → generated artifacts
```

That gives the compiler enough context to reject nonsense early, generate several targets from the same application, and prove that each layer agrees with the others.

## Try the slop

Requires Node.js and pnpm via Corepack.

```bash
corepack pnpm install
pnpm check
pnpm demo:sqlite
```

The demo generates and starts a React + SQLite restaurant manager at <http://127.0.0.1:4173>.

Its only hand-authored application source is [`examples/restaurant-sqlite/app.slop`](examples/restaurant-sqlite/app.slop). The client, server, persistence layer, styles, runtime contracts, and other suspiciously employable-looking files under `generated/` come from the compiler.

Other useful commands:

```bash
pnpm example:postgres       # Generate the PostgreSQL target
pnpm example:sqlite         # Generate the SQLite target
pnpm tinder:web             # Generate and run the Kindred example
pnpm club:web               # Generate and run the Alder Club example
pnpm grammar-graph:dev      # Run the visual compiler/editor
```

## VS Code support

Slopmissle includes a real language server because syntax highlighting alone is just colorful abandonment.

```bash
pnpm vscode:install
```

Reload VS Code and open a `.slop` file. The extension provides diagnostics, completion, hover information, definitions, references, rename, formatting, semantic highlighting, signatures, inlay hints, quick fixes, folding, and stable-identity refactors.

Run `pnpm vscode:smoke` to exercise the extension and language server over the actual LSP transport.

## Repository tour

- `packages/dsl` — Langium grammar, language server, and AST-to-IR lowering
- `packages/ir` — canonical application graph and semantic analysis
- `packages/relational` — database-neutral relational planning and migrations
- `packages/runtime` — execution, reactive state, retries, queues, and lifecycle machinery
- `packages/ui` — framework-neutral interface representation
- `packages/test-plan` — verification IR: e2e, frontend, backend, agent-driven, and eval suites
- `packages/test-harness` — driver contract, assertion evaluator, and suite emitter
- `packages/test-backend-sqlite`, `packages/test-backend-runtime`, `packages/test-frontend`, `packages/test-frontend-react-dom`, `packages/test-frontend-preact-dom`, `packages/test-frontend-expo`, `packages/test-e2e-http`, `packages/test-agent-scripted`, `packages/test-eval-scripted` — one verification stack per layer and host
- `packages/app-generator` — assembles complete target applications
- `packages/postgres` and `packages/sqlite` — persistence generators and adapters
- `packages/react-dom`, `packages/preact-dom`, and `packages/expo` — renderer hosts
- `packages/auth-node` — production authentication adapters
- `apps/cli` — the end-to-end compiler command
- `apps/vscode` — the `.slop` language extension
- `apps/grammar-graph` — visual graph, source editor, inspector, AI plans, and live preview
- `examples` — increasingly unreasonable demonstrations, including generated verification suites in `examples/restaurant-sqlite/tests`
- `tests` — 1,320 reasons to touch the compiler carefully

## Architecture documents for serious people

Once the jokes have lowered your defenses:

- [Application IR](docs/application-ir.md)
- [Language expansion](docs/language-expansion.md)
- [Authentication](docs/authentication.md)
- [Role-based access control](docs/rbac.md)
- [Runtime primitives](docs/runtime-primitives.md)
- [Migrations](docs/migrations.md)
- [Test-plan IR](docs/test-plan-ir.md)
- [Test framework](docs/test-framework.md)
- [Custom code extensions](docs/custom-code-extensions.md)
- [VS Code language server](docs/vscode-language-server.md)

The grammar itself lives at [`packages/dsl/src/slopmissle.langium`](packages/dsl/src/slopmissle.langium). After changing it, run:

```bash
pnpm langium:generate
pnpm check
```

## Current status

Slopmissle is an ambitious compiler project, not a finished hosted product. The repository contains working parsers, semantic validation, generators, runtime adapters, renderer hosts, examples, migrations, a VS Code language server, and an extensive test suite. It also contains enough architecture to frighten a principal engineer at twenty paces.

The next frontier is safe queue inspection, auditing, and repair—because every successful system eventually invents a queue and then needs to ask what, exactly, is happening inside it.

## Philosophy

Application code should say what the application is.

Infrastructure should remain replaceable. Generated code should remain disposable. Permissions should be checkable. Migrations should be boring. UI state should not secretly become a distributed systems protocol.

And if we must construct enormous software systems, we might as well launch them from a file called `app.slop`.
