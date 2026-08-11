# Alder Club

Alder Club is the flagship Slopmissle example: a private-club operating system generated from one framework-neutral application model.

The current vertical slice includes password authentication, domain-modeled membership applications, capability-protected approval/rejection, authenticated sessions, member onboarding, membership billing, auto-pay preferences, payment settlement, events and shows, a private newsfeed, administration, durable domain events, outbox-backed workflows, and responsive navigation.

One canonical application model generates the complete target matrix: React or Expo over SQLite or PostgreSQL. Renderer hosts contain only generic identity/session and navigation mechanics; persistence contributors contain only provider bindings. Club roles, authorization, workflows, copy, routes, and views remain in `app.slop` and its generated IR.

## Generate

```sh
pnpm generate:club
pnpm generate:club:expo
pnpm generate:club:postgres:react
pnpm generate:club:postgres:expo
```

## Run the React target

```sh
SLOPMISSLE_BOOTSTRAP_IDENTITY=admin@alder.club \
SLOPMISSLE_BOOTSTRAP_PASSWORD='AlderClubDemo2026!' \
SLOPMISSLE_BOOTSTRAP_ROLES=ClubAdministrator \
SLOPMISSLE_REGISTRATION_ROLES=ClubApplicant \
PORT=4180 pnpm --dir examples/private-club/generated start
```

Open <http://127.0.0.1:4180/>.

The local demo administrator is `admin@alder.club` with password `AlderClubDemo2026!`. These bootstrap credentials are local-example configuration, not canonical Application IR or generated source.

## Run the Expo target

Start its API:

```sh
SLOPMISSLE_BOOTSTRAP_IDENTITY=admin@alder.club \
SLOPMISSLE_BOOTSTRAP_PASSWORD='AlderClubDemo2026!' \
SLOPMISSLE_BOOTSTRAP_ROLES=ClubAdministrator \
SLOPMISSLE_REGISTRATION_ROLES=ClubApplicant \
PORT=4181 pnpm --dir examples/private-club/generated-expo start
```

Then launch Expo with a reachable API URL:

```sh
EXPO_PUBLIC_API_URL=http://127.0.0.1:4181 pnpm --dir examples/private-club/generated-expo mobile
```

## Migrate and run database targets

The checked-in migration chains live in `migrations/sqlite` and `migrations/postgres`. Apply the appropriate chain before starting a generated server:

```sh
DATABASE_PATH=examples/private-club/.data/alder.sqlite pnpm migration:club:apply:sqlite
DATABASE_URL=postgres://localhost/alder_club pnpm migration:club:apply:postgres
```

The PostgreSQL targets use the same client and application contracts:

```sh
DATABASE_URL=postgres://localhost/alder_club \
SLOPMISSLE_REGISTRATION_ROLES=ClubApplicant \
SLOPMISSLE_BOOTSTRAP_IDENTITY=admin@alder.club \
SLOPMISSLE_BOOTSTRAP_PASSWORD='AlderClubDemo2026!' \
SLOPMISSLE_BOOTSTRAP_ROLES=ClubAdministrator \
PORT=4182 pnpm --dir examples/private-club/generated-postgres-react start
```

For Expo, start `generated-postgres-expo` on another port and point `EXPO_PUBLIC_API_URL` at it exactly as with SQLite. See [the migration lifecycle](../../docs/migrations.md) for create, status, apply, adoption, locking, and drift rules.

Generated `src/styles.css` and `src/styles.ts` are project-owned and preserved on regeneration. Compiler-owned manifests, clients, schemas, assets, and runtime bindings are overwritten deterministically.
