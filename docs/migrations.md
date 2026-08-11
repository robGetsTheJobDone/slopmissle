# Database migrations

Slopmissle migrations are derived from stable relational IR identities and emitted per SQL dialect. Application startup verifies the resulting schema fingerprint; it does not run production migrations.

## Create a migration

```sh
pnpm tsx apps/cli/src/index.ts migration create path/to/app.slop \
  --target Local \
  --name AddMemberNickname
```

The default directory is `migrations/<dialect>` beside the application source. Each migration produces:

- an immutable, reviewable numbered SQL file;
- a checksummed migration artifact containing the plan and SQL;
- the relational IR snapshot used as the next diff baseline.

Create migrations for every deployed dialect. PostgreSQL and SQLite artifacts share canonical schema identities but contain provider-specific SQL.

Automatic planning supports new tables, nullable or system-managed columns, and stable-identity column renames. Required columns without a safe backfill, removed columns, type/nullability changes, and constraint changes stop generation with diagnostics.

For a reviewed expand/backfill/contract or table-rebuild migration, declare its intent in the Slopmissle grammar and supply provider-specific SQL explicitly:

```sh
pnpm tsx apps/cli/src/index.ts migration create path/to/app.slop \
  --target Local \
  --name RebuildMemberAccount \
  --manual-sql migrations/drafts/rebuild-member-account.sqlite.sql
```

The `--name` must match the canonical migration declaration. Its versions, strategy, additions, backfills, and validation count are copied into the checksummed artifact. The CLI appends the target fingerprint update and includes the manual SQL in the same checksum. The runner still verifies that execution produced the exact target schema before recording the ledger entry.

## Inspect and apply

```sh
DATABASE_PATH=.data/application.sqlite \
  pnpm tsx apps/cli/src/index.ts migration status path/to/app.slop --target Local

DATABASE_PATH=.data/application.sqlite \
  pnpm tsx apps/cli/src/index.ts migration apply path/to/app.slop --target Local
```

Use `DATABASE_URL` instead for PostgreSQL. SQLite uses `BEGIN IMMEDIATE`; PostgreSQL uses a session advisory lock and a transaction. Each applied artifact is recorded in `slopmissle_app_migrations`. A checksum mismatch, broken fingerprint chain, unexpected ledger row, or manual schema fingerprint change is reported as drift.

Applying the same chain again is idempotent. Failed SQL and its ledger write are rolled back together.

## Adopt an existing database

If a database was created before the ledger existed but already exactly matches the final schema fingerprint, record the chain without replaying it:

```sh
DATABASE_PATH=.data/application.sqlite \
  pnpm tsx apps/cli/src/index.ts migration adopt path/to/app.slop --target Local
```

Adoption refuses partial or mismatched schemas and refuses databases whose ledger is already populated.

## Deployment rule

Run `migration status` in CI, apply migrations in a deployment job, and start the new application only after migration succeeds. `SLOPMISSLE_AUTO_MIGRATE=true` remains a fresh-development bootstrap convenience and is not a production migration mechanism.
