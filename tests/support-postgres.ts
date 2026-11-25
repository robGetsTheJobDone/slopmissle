import { it } from "vitest";
import { Pool, type PoolClient } from "pg";
import type { ApplicationIr } from "@slopmissle/ir";
import type { lowerToRelational } from "@slopmissle/relational";
import { createPostgresDatabaseAdapter, createPostgresDatabasePlan, emitPostgres } from "@slopmissle/postgres";

const url = process.env.SLOPMISSLE_POSTGRES_TEST_URL ?? process.env.DATABASE_URL;

/** Runs only when a PostgreSQL test database is configured. */
export const postgresIt = url ? it : it.skip;

/**
 * A fresh PostgreSQL schema for one application: drops the tables it would
 * create, creates them, and hands back an adapter plus a raw query function.
 */
export async function withPostgresApplication(
  application: ApplicationIr,
  relational: ReturnType<typeof lowerToRelational>,
  persistenceId: string,
  run: (context: {
    adapter: ReturnType<typeof createPostgresDatabaseAdapter>;
    rows: (sql: string) => Promise<Array<Record<string, unknown>>>;
  }) => Promise<void>,
): Promise<void> {
  const pool = new Pool({ connectionString: url });
  try {
    for (const table of relational.databases.flatMap((database) => database.tables)) await pool.query(`drop table if exists "${table.name}" cascade`);
    await pool.query(emitPostgres(relational));
    const plan = createPostgresDatabasePlan(application, relational, persistenceId);
    const wrap = (client: typeof pool | PoolClient) => ({
      query: (text: string, values?: readonly unknown[]) => client.query(text, values ? [...values] : undefined),
      preparedQuery: (name: string, text: string, values: readonly unknown[]) => client.query({ name, text, values: [...values] }),
      ...(client !== pool ? { release: () => (client as PoolClient).release() } : {}),
    });
    const adapter = createPostgresDatabaseAdapter({ client: { ...wrap(pool), connect: async () => wrap(await pool.connect()) }, plan });
    await run({ adapter, rows: async (sql) => (await pool.query(sql)).rows });
  } finally {
    await pool.end();
  }
}
