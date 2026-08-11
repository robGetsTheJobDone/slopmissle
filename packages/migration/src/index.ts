import { createHash } from "node:crypto";
import {
  migrationOperationSchema,
  relationalIrSchema,
  type MigrationPlan,
  type RelationalIr,
} from "@slopmissle/relational";
import { z } from "zod";

export const migrationArtifactSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.string().regex(/^\d{4}_[a-z0-9]+(?:_[a-z0-9]+)*$/),
  sequence: z.number().int().positive(),
  name: z.string().min(1),
  dialect: z.enum(["postgres", "sqlite"]),
  fromFingerprint: z.string().regex(/^[a-f0-9]{16}$/).nullable(),
  toFingerprint: z.string().regex(/^[a-f0-9]{16}$/),
  mode: z.enum(["automatic", "manual"]),
  intent: z.object({
    id: z.string().min(1),
    name: z.string().min(1),
    fromVersion: z.number().int().nonnegative(),
    toVersion: z.number().int().positive(),
    strategy: z.enum(["expandContract", "offline", "rolling"]),
    additions: z.array(z.object({ entityId: z.string(), field: z.string(), required: z.boolean() })),
    backfills: z.array(z.object({ entityId: z.string(), field: z.string() })),
    validationCount: z.number().int().nonnegative(),
  }).nullable(),
  diagnostics: z.array(z.object({ code: z.string(), message: z.string(), targetId: z.string() })),
  operations: z.array(migrationOperationSchema),
  sql: z.string().min(1),
  checksum: z.string().regex(/^[a-f0-9]{64}$/),
});

export type MigrationArtifact = z.infer<typeof migrationArtifactSchema>;

export const migrationSnapshotSchema = z.object({
  schemaVersion: z.literal(1),
  dialect: z.enum(["postgres", "sqlite"]),
  fingerprint: z.string().regex(/^[a-f0-9]{16}$/),
  relational: relationalIrSchema,
});

export type MigrationSnapshot = z.infer<typeof migrationSnapshotSchema>;

export interface AppliedMigration {
  id: string;
  checksum: string;
  fromFingerprint: string | null;
  toFingerprint: string;
  appliedAt: string;
}

export interface MigrationStatusEntry {
  id: string;
  state: "pending" | "applied" | "drifted";
  expectedChecksum: string;
  appliedChecksum?: string;
}

const checksumDocument = (artifact: Omit<MigrationArtifact, "checksum">): string =>
  JSON.stringify(artifact);

export function migrationChecksum(artifact: Omit<MigrationArtifact, "checksum">): string {
  return createHash("sha256").update(checksumDocument(artifact)).digest("hex");
}

export function createMigrationArtifact(input: {
  sequence: number;
  name: string;
  dialect: "postgres" | "sqlite";
  fromFingerprint: string | null;
  plan: MigrationPlan;
  sql: string;
  allowUnsafe?: boolean;
  intent?: MigrationArtifact["intent"];
}): MigrationArtifact {
  if (input.allowUnsafe && !input.intent) {
    throw new MigrationPlanningError(["UNMODELED_MANUAL_MIGRATION: reviewed manual SQL requires a matching canonical migration declaration"]);
  }
  if (input.plan.diagnostics.length > 0 && !input.allowUnsafe) {
    throw new MigrationPlanningError(input.plan.diagnostics.map((diagnostic) => `${diagnostic.code}: ${diagnostic.message}`));
  }
  const unsafe = input.plan.operations.flatMap((operation) =>
    operation.kind === "addColumn" && !operation.safe ? [operation] : [],
  );
  if (unsafe.length > 0 && !input.allowUnsafe) {
    throw new MigrationPlanningError(unsafe.map((operation) => `UNSAFE_ADD_COLUMN: ${operation.tableName}.${operation.column.name} needs an explicit backfill strategy`));
  }
  const id = `${String(input.sequence).padStart(4, "0")}_${slug(input.name)}`;
  const unsigned = {
    schemaVersion: 1 as const,
    id,
    sequence: input.sequence,
    name: input.name,
    dialect: input.dialect,
    fromFingerprint: input.fromFingerprint,
    toFingerprint: input.plan.targetSchemaFingerprint,
    mode: input.allowUnsafe ? "manual" as const : "automatic" as const,
    intent: input.intent ?? null,
    diagnostics: input.plan.diagnostics,
    operations: input.plan.operations,
    sql: input.sql,
  };
  return migrationArtifactSchema.parse({ ...unsigned, checksum: migrationChecksum(unsigned) });
}

export function parseMigrationArtifact(value: unknown): MigrationArtifact {
  const artifact = migrationArtifactSchema.parse(value);
  const { checksum, ...unsigned } = artifact;
  const actual = migrationChecksum(unsigned);
  if (actual !== checksum) throw new MigrationIntegrityError(`Migration ${artifact.id} checksum mismatch: expected ${checksum}, received ${actual}`);
  return artifact;
}

export function serializeMigrationArtifact(artifact: MigrationArtifact): string {
  return `${JSON.stringify(parseMigrationArtifact(artifact), null, 2)}\n`;
}

export function createMigrationSnapshot(dialect: "postgres" | "sqlite", relational: RelationalIr, fingerprint: string): MigrationSnapshot {
  return migrationSnapshotSchema.parse({ schemaVersion: 1, dialect, fingerprint, relational });
}

export function parseMigrationSnapshot(value: unknown): MigrationSnapshot {
  return migrationSnapshotSchema.parse(value);
}

export function serializeMigrationSnapshot(snapshot: MigrationSnapshot): string {
  return `${JSON.stringify(migrationSnapshotSchema.parse(snapshot), null, 2)}\n`;
}

export function validateMigrationChain(artifacts: readonly MigrationArtifact[]): void {
  const ids = new Set<string>();
  let previous: MigrationArtifact | undefined;
  for (const artifact of [...artifacts].sort((a, b) => a.sequence - b.sequence)) {
    parseMigrationArtifact(artifact);
    if (ids.has(artifact.id)) throw new MigrationIntegrityError(`Duplicate migration id ${artifact.id}`);
    ids.add(artifact.id);
    if (previous && artifact.sequence <= previous.sequence) throw new MigrationIntegrityError(`Migration sequence is not increasing at ${artifact.id}`);
    if (previous && artifact.fromFingerprint !== previous.toFingerprint) {
      throw new MigrationIntegrityError(`Migration ${artifact.id} starts at ${String(artifact.fromFingerprint)} but ${previous.id} ends at ${previous.toFingerprint}`);
    }
    previous = artifact;
  }
}

export function migrationStatus(artifacts: readonly MigrationArtifact[], applied: readonly AppliedMigration[]): MigrationStatusEntry[] {
  validateMigrationChain(artifacts);
  const byId = new Map(applied.map((entry) => [entry.id, entry]));
  const statuses = [...artifacts].sort((a, b) => a.sequence - b.sequence).map((artifact) => {
    const record = byId.get(artifact.id);
    if (!record) return { id: artifact.id, state: "pending" as const, expectedChecksum: artifact.checksum };
    return record.checksum === artifact.checksum
      ? { id: artifact.id, state: "applied" as const, expectedChecksum: artifact.checksum, appliedChecksum: record.checksum }
      : { id: artifact.id, state: "drifted" as const, expectedChecksum: artifact.checksum, appliedChecksum: record.checksum };
  });
  const artifactIds = new Set(artifacts.map((artifact) => artifact.id));
  for (const record of applied) {
    if (!artifactIds.has(record.id)) statuses.push({ id: record.id, state: "drifted", expectedChecksum: "missing-artifact", appliedChecksum: record.checksum });
  }
  return statuses;
}

function slug(value: string): string {
  const result = value.trim().replace(/([a-z0-9])([A-Z])/g, "$1_$2").replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").toLowerCase();
  if (!result) throw new TypeError("Migration name must contain a letter or number");
  return result;
}

export class MigrationPlanningError extends Error {
  constructor(public readonly diagnostics: readonly string[]) {
    super(`Migration cannot be generated:\n${diagnostics.map((value) => `- ${value}`).join("\n")}`);
    this.name = "MigrationPlanningError";
  }
}

export class MigrationIntegrityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MigrationIntegrityError";
  }
}

export class MigrationDriftError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MigrationDriftError";
  }
}
