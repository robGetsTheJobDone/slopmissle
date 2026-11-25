import { DatabaseSync } from "node:sqlite";
import { describe, expect, it, vi } from "vitest";
import { compile, CompileError } from "@slopmissle/dsl";
import { evaluateBuiltinFunction } from "@slopmissle/ir";
import { lowerToRelational } from "@slopmissle/relational";
import { createSqliteDatabaseAdapter, createSqliteDatabasePlan, emitSqlite } from "@slopmissle/sqlite";
import { lowerToUi } from "@slopmissle/ui";
import { createRuntimeReactiveViewModel } from "@slopmissle/runtime";
import { createInMemoryRendererTarget, inMemoryRendererHost, mountReactiveRenderer } from "@slopmissle/renderer";
import { postgresIt, withPostgresApplication } from "./support-postgres.js";

const app = (extra = "") => `app Clock
entity Visit { startedAt: timestamp required  endedAt: timestamp required  spent: integer required }
persistence Store { stores Visit consistency transactional }
designToken Ink { role "content.foreground" category color light "#111111" dark "#eeeeee" }
designToken Space { role "layout.spacing" category spacing light 16 dark 16 }
query SameDay(moment: timestamp): many<object { id: string  spent: integer }> {
  from Visit as visit
  where visit.startedAt >= startOfDay(moment) and visit.startedAt < addDays(startOfDay(moment), 1)
  order by visit.spent ascending
  select { id: visit.id  spent: visit.spent }
}
mutation Log(startedAt: timestamp, endedAt: timestamp): integer {
  transaction {
    let taken = minutesBetween(startedAt, endedAt)
    create Visit { startedAt: startedAt  endedAt: endedAt  spent: taken }
    return taken
  }
}
mutation Span(opening: timestamp, closing: timestamp): integer {
  transaction {
    return daysBetween(opening, closing)
  }
}
mutation Later(moment: timestamp, shift: integer): timestamp {
  transaction {
    return addMinutes(moment, shift)
  }
}
component Badge(startedAt: timestamp, endedAt: timestamp) {
  stack vertical {
    text minutesBetween(startedAt, endedAt)
    text startOfDay(startedAt)
  }
}
${extra}
`;

const codes = (source: string): string[] => {
  try { compile(source); } catch (error) {
    if (error instanceof CompileError) return error.diagnostics.map((diagnostic) => diagnostic.code);
    throw error;
  }
  return [];
};

const visits = [
  ["2026-03-01T09:00:00.000Z", "2026-03-01T17:30:00.000Z"],
  ["2026-03-01T23:50:00.000Z", "2026-03-02T00:20:00.000Z"],
  ["2026-03-02T08:00:00.000Z", "2026-03-02T08:00:59.000Z"],
] as const;

// What any backend must answer, from the reference implementation.
const expected = {
  logged: visits.map(([from, to]) => evaluateBuiltinFunction("minutesBetween", [from, to])),
  span: evaluateBuiltinFunction("daysBetween", ["2026-03-01T09:00:00.000Z", "2026-03-04T08:59:00.000Z"]),
  later: evaluateBuiltinFunction("addMinutes", ["2026-03-01T23:30:00.000Z", 45]),
};

async function exercise(adapter: { executeMutation<T>(name: string, input: Record<string, unknown>): Promise<T>; query<T>(request: { query: string; descriptor: null; parameters: Record<string, unknown> }): Promise<T> }) {
  const logged: unknown[] = [];
  for (const [startedAt, endedAt] of visits) logged.push(await adapter.executeMutation("Log", { startedAt, endedAt }));
  expect(logged).toEqual(expected.logged);
  await expect(adapter.executeMutation("Span", { opening: "2026-03-01T09:00:00.000Z", closing: "2026-03-04T08:59:00.000Z" })).resolves.toBe(expected.span);
  expect(new Date(String(await adapter.executeMutation("Later", { moment: "2026-03-01T23:30:00.000Z", shift: 45 }))).toISOString()).toBe(expected.later);
  const firstDay = await adapter.query<Array<{ spent: number }>>({ query: "SameDay", descriptor: null, parameters: { moment: "2026-03-01T12:00:00.000Z" } });
  expect(firstDay.map((row) => row.spent)).toEqual([30, 510]);
  const secondDay = await adapter.query<Array<{ spent: number }>>({ query: "SameDay", descriptor: null, parameters: { moment: "2026-03-02T23:59:59.000Z" } });
  expect(secondDay.map((row) => row.spent)).toEqual([0]);
}

describe("time built-ins", () => {
  it("follow one reference implementation", () => {
    expect(expected.logged).toEqual([510, 30, 0]);
    expect(evaluateBuiltinFunction("minutesBetween", ["2026-03-01T10:00:00Z", "2026-03-01T09:58:30Z"])).toBe(-1);
    expect(expected.span).toBe(2);
    expect(evaluateBuiltinFunction("startOfDay", ["2026-03-01T23:59:59.999Z"])).toBe("2026-03-01T00:00:00.000Z");
    expect(evaluateBuiltinFunction("addDays", ["2026-03-01T10:00:00.000Z", -1])).toBe("2026-02-28T10:00:00.000Z");
    expect(expected.later).toBe("2026-03-02T00:15:00.000Z");
    expect(evaluateBuiltinFunction("addDays", [null, 1])).toBeNull();
    expect(evaluateBuiltinFunction("now", [], () => new Date("2026-01-01T00:00:00Z"))).toBe("2026-01-01T00:00:00.000Z");
  });

  it("type-check their arguments", () => {
    expect(codes(app())).toEqual([]);
    expect(codes(app(`mutation Bad(moment: timestamp): integer { transaction { return minutesBetween(moment, 3) } }`))).toContain("INVALID_BUILTIN_CALL");
    expect(codes(app(`mutation Bad(moment: timestamp): timestamp { transaction { return addDays(moment) } }`))).toContain("INVALID_BUILTIN_CALL");
  });

  it("run the same in SQLite", async () => {
    const application = compile(app());
    const relational = lowerToRelational(application);
    const database = new DatabaseSync(":memory:");
    database.exec(emitSqlite(relational));
    await exercise(await createSqliteDatabaseAdapter({ client: database, plan: createSqliteDatabasePlan(application, relational, "persistence.store") }) as never);
  });

  postgresIt("run the same in PostgreSQL", async () => {
    const application = compile(app());
    await withPostgresApplication(application, lowerToRelational(application), "persistence.store", async ({ adapter }) => {
      await exercise(adapter as never);
    });
  });

  it("run the same on screen", () => {
    const ui = lowerToUi(compile(app()));
    const badge = ui.surfaces.find((surface) => surface.name === "Badge")!;
    const model = createRuntimeReactiveViewModel(badge.nodes, {
      roots: { startedAt: visits[1][0], endedAt: visits[1][1] },
    });
    const target = createInMemoryRendererTarget();
    mountReactiveRenderer(model, { surfaceId: badge.id, surfaceName: badge.name, capabilities: ui.capabilities }, target, inMemoryRendererHost, { dispatch: vi.fn(), navigate: vi.fn() });
    const json = JSON.stringify(target.nodes);
    expect(json).toContain('"value":30');
    expect(json).toContain('"value":"2026-03-01T00:00:00.000Z"');
    model.dispose();
  });
});
