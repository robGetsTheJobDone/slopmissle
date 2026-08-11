import { readFile } from "node:fs/promises";
import { compileProject } from "@slopmissle/dsl";
import { parseMigrationArtifact, parseMigrationSnapshot } from "@slopmissle/migration";
import { lowerToRelational, relationalSchemaFingerprint } from "@slopmissle/relational";
import { describe, expect, it } from "vitest";

describe("private-club migration chains", () => {
  it("stay checksummed, dialect-complete, and synchronized with canonical relational IR", async () => {
    const source = await readFile("examples/private-club/app.slop", "utf8");
    const project = compileProject(source);
    const results = [];
    for (const [dialect, targetName] of [["sqlite", "Local"], ["postgres", "PostgresReact"]] as const) {
      const target = project.targets.find((candidate) => candidate.name === targetName)!;
      const relational = lowerToRelational(project.application, { persistenceId: target.persistenceId });
      const directory = `examples/private-club/migrations/${dialect}`;
      const snapshot = parseMigrationSnapshot(JSON.parse(await readFile(`${directory}/schema.snapshot.json`, "utf8")));
      const artifact = parseMigrationArtifact(JSON.parse(await readFile(`${directory}/0001_initial_schema.migration.json`, "utf8")));
      expect(snapshot.dialect).toBe(dialect);
      expect(snapshot.fingerprint).toBe(relationalSchemaFingerprint(relational));
      expect(snapshot.relational).toEqual(relational);
      expect(artifact.toFingerprint).toBe(snapshot.fingerprint);
      expect(await readFile(`${directory}/${artifact.id}.sql`, "utf8")).toBe(artifact.sql);
      expect(artifact.sql).toContain("slopmissle_app_schema_metadata");
      expect(artifact.sql).toContain("slopmissle_outbox_events");
      results.push(artifact.operations.map((operation) => operation.kind === "createTable" ? operation.table.id : operation.kind));
    }
    expect(results[0]).toEqual(results[1]);
  });
});
