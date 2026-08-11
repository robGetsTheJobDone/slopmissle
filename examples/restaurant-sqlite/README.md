# Local Bistro

This is the first fully generated Slopmissle product slice. The only app-specific source is `app.slop`: it defines the restaurant entity, invariant, queries, mutations, form, actions, reactive state, navigation, and target. The package in `generated/` is produced by composing independent React DOM, SQLite, and local Node host target contributors.

Run it from the repository root:

```sh
pnpm demo:sqlite
```

Open <http://127.0.0.1:4173>. The generated navigation graph moves between the live dining-room view at `/` and the editorial story view at `/story`, including browser back/forward support. Creating and toggling restaurants writes to `.data/restaurants.sqlite`; stop and restart the process to verify persistence. `GET /health` verifies the generated schema fingerprint.

Set `DATABASE_PATH` to use another database path or `PORT` to use another local port.

Regenerate without starting it:

```sh
pnpm generate:demo:sqlite
```

There is no handwritten application shell, route map, form, client, or database server in this example. `generated/` is disposable build output; target contributors own framework/provider glue and the core package generator only validates and composes their capabilities.
