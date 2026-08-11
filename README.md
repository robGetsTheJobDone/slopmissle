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

Slopmissle asks you to describe the restaurant once:

```slopmissle
app Bistro

type RestaurantSummary = object {
  id: string
  name: string
  capacity: integer
  active: boolean
}

entity Restaurant {
  name: string required
  capacity: integer required
  active: boolean required
}

invariant PositiveCapacity {
  on Restaurant.capacity
  check greaterThan 0
  message "A restaurant cannot seat negative people, even disruptively"
}

persistence PrimaryStore {
  stores Restaurant
  consistency transactional
}

event RestaurantChanged {
  id: string required
  active: boolean required
}

query ListRestaurants(
  limit: integer = 50,
  offset: integer = 0
): page<RestaurantSummary> {
  from Restaurant as restaurant
  order by restaurant.name ascending
  limit limit
  offset offset
  select {
    id: restaurant.id
    name: restaurant.name
    capacity: restaurant.capacity
    active: restaurant.active
  }
}

mutation ToggleRestaurant(id: string, active: boolean) {
  transaction {
    update Restaurant by id {
      active: active
    }
    emit RestaurantChanged {
      id: id
      active: active
    }
  }
}

action ToggleRestaurantActive {
  invokes ToggleRestaurant
}

subscription RestaurantUpdates {
  on RestaurantChanged
}

serverState Restaurants {
  query ListRestaurants
  refreshOn RestaurantUpdates
}

view RestaurantList {
  title "Restaurants"
  data Restaurants
  scroll vertical {
    repeat restaurant in data.items {
      text restaurant.name
    }
  }
}

target Local {
  persistence PrimaryStore
  dialect sqlite
  renderer "react-dom"
  host "local-node"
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
- `packages/app-generator` — assembles complete target applications
- `packages/postgres` and `packages/sqlite` — persistence generators and adapters
- `packages/react-dom`, `packages/preact-dom`, and `packages/expo` — renderer hosts
- `packages/auth-node` — production authentication adapters
- `apps/cli` — the end-to-end compiler command
- `apps/vscode` — the `.slop` language extension
- `apps/grammar-graph` — visual graph, source editor, inspector, AI plans, and live preview
- `examples` — increasingly unreasonable demonstrations
- `tests` — 1,320 reasons to touch the compiler carefully

## Architecture documents for serious people

Once the jokes have lowered your defenses:

- [Application IR](docs/application-ir.md)
- [Language expansion](docs/language-expansion.md)
- [Authentication](docs/authentication.md)
- [Role-based access control](docs/rbac.md)
- [Runtime primitives](docs/runtime-primitives.md)
- [Migrations](docs/migrations.md)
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
