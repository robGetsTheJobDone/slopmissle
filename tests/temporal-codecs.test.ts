import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { compileProject } from "@slopmissle/dsl";
import { formatRuntimeTextValue, validateRuntimeJsonValue } from "@slopmissle/runtime";
import { decodeDatabaseValue, encodeDatabaseValue, lowerToRelational } from "@slopmissle/relational";
import { emitSqlite } from "@slopmissle/sqlite";
import { emitPostgres } from "@slopmissle/postgres";
import { currencyMinorUnitDigits, parseMoneyInputToMinorUnits } from "@slopmissle/renderer";

describe("first-class temporal codecs", () => {
  it("accepts canonical dates and rejects invalid calendar dates", () => {
    const schema = { type: "string", format: "date" } as const;
    expect(validateRuntimeJsonValue(schema, "2026-09-15")).toEqual([]);
    expect(validateRuntimeJsonValue(schema, "2026-02-31")).toMatchObject([
      { code: "format", expected: expect.stringContaining("YYYY-MM-DD") },
    ]);
    expect(() => encodeDatabaseValue("2026-02-31", { kind: "scalar", type: "date" }, "sqlite"))
      .toThrow("ISO 8601 calendar date");
  });

  it("requires timezone-bearing timestamps at transport and database boundaries", () => {
    const schema = { type: "string", format: "date-time" } as const;
    expect(validateRuntimeJsonValue(schema, "2026-10-17T19:30:00.000Z")).toEqual([]);
    expect(validateRuntimeJsonValue(schema, "2026-10-17T19:30")).toMatchObject([
      { code: "format", expected: expect.stringContaining("timezone") },
    ]);
    expect(() => encodeDatabaseValue("2026-10-17 19:30", { kind: "scalar", type: "timestamp" }, "postgres"))
      .toThrow("RFC 3339");
  });

  it("normalizes database temporal results to the generated transport contract", () => {
    expect(decodeDatabaseValue("2026-08-05 19:22:11", { kind: "scalar", type: "timestamp" }, "sqlite"))
      .toBe("2026-08-05T19:22:11Z");
    expect(decodeDatabaseValue(new Date("2026-08-05T19:22:11.000Z"), { kind: "scalar", type: "timestamp" }, "postgres"))
      .toBe("2026-08-05T19:22:11.000Z");
    expect(decodeDatabaseValue(new Date("2026-08-05T00:00:00.000Z"), { kind: "scalar", type: "date" }, "postgres"))
      .toBe("2026-08-05");
    expect(() => decodeDatabaseValue("2026-02-31", { kind: "scalar", type: "date" }, "sqlite"))
      .toThrow("ISO 8601 calendar date");
  });

  it("formats temporal values and minor-unit money from grammar-owned intent", () => {
    expect(formatRuntimeTextValue("2026-09-15", { kind: "date", locale: "en-US" })).toBe("Sep 15, 2026");
    expect(formatRuntimeTextValue(24500, { kind: "money", currency: "USD", locale: "en-US" })).toBe("$245.00");
    expect(formatRuntimeTextValue("2026-10-17T19:30:00Z", { kind: "datetime", locale: "en-US" }))
      .toContain("Oct 17, 2026");
  });

  it("normalizes currency-aware form values into database minor units", () => {
    expect(currencyMinorUnitDigits("USD")).toBe(2);
    expect(parseMoneyInputToMinorUnits("245.00", "USD")).toBe(24_500);
    expect(parseMoneyInputToMinorUnits("19.5", "USD")).toBe(1_950);
    expect(currencyMinorUnitDigits("JPY")).toBe(0);
    expect(parseMoneyInputToMinorUnits("1200", "JPY")).toBe(1_200);
    expect(() => parseMoneyInputToMinorUnits("19.999", "USD")).toThrow("at most 2 decimal places");
  });

  it("preserves temporal semantics from grammar through IR and both SQL dialects", () => {
    const project = compileProject(readFileSync(resolve("examples/private-club/app.slop"), "utf8"));
    const event = project.application.nodes.find((node) => node.kind === "entity" && node.name === "ClubEvent");
    const statement = project.application.nodes.find((node) => node.kind === "entity" && node.name === "BillingStatement");
    const containedFields = (entityId: string) => project.application.edges
      .filter((edge) => edge.kind === "contains" && edge.from === entityId)
      .map((edge) => project.application.nodes.find((node) => node.id === edge.to))
      .filter((node): node is Extract<typeof project.application.nodes[number], { kind: "field" }> => node?.kind === "field");

    expect(event?.kind).toBe("entity");
    expect(statement?.kind).toBe("entity");
    expect(containedFields(event!.id).find((field) => field.name === "startsAt")?.valueType)
      .toEqual({ kind: "primitive", name: "timestamp" });
    expect(containedFields(statement!.id).find((field) => field.name === "dueAt")?.valueType)
      .toEqual({ kind: "primitive", name: "date" });

    const relational = lowerToRelational(project.application);
    const eventTable = relational.databases[0]!.tables.find((table) => table.name === "club_event");
    const statementTable = relational.databases[0]!.tables.find((table) => table.name === "billing_statement");
    expect(eventTable?.columns.find((column) => column.name === "starts_at")?.type).toBe("timestamp");
    expect(statementTable?.columns.find((column) => column.name === "due_at")?.type).toBe("date");

    const sqlite = emitSqlite(relational);
    expect(sqlite).toContain("due_at text not null check");
    expect(sqlite).toContain("date(due_at) = due_at");
    expect(sqlite).toContain("starts_at text not null check");
    expect(sqlite).toContain("datetime(starts_at) is not null");
    expect(sqlite).toContain("starts_at glob '*Z' or starts_at glob '*+[0-9][0-9]:[0-9][0-9]'");
    expect(sqlite).toContain("default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))");
    expect(sqlite).toContain("updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')");

    const postgres = emitPostgres(relational);
    expect(postgres).toContain("due_at date not null");
    expect(postgres).toContain("starts_at timestamptz not null");

    const application = JSON.stringify(project.application);
    expect(application).toContain('"name":"startsAt","label":"Starts at","input":"datetime"');
    expect(application).toContain('"name":"dueAt","label":"Due date","input":"date"');
    expect(application).toMatch(/"name":"amountCents","label":"Amount","input":"money",(?:"required":true,"currency":"USD"|"currency":"USD","required":true)/);
    expect(application).toContain('"kind":"datetime","locale":"en-US"');
    expect(application).toContain('"kind":"date","locale":"en-US"');
  });
});
