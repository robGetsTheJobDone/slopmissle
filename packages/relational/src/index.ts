import { expressionSchema, type ApplicationIr, type Expression, type Node, type TypeExpression } from "@slopmissle/ir";
import { z } from "zod";

export * from "./provider-sql.js";
export * from "./database-plan.js";

export const relationalColumnSchema = z.object({
  id: z.string().min(1),
  sourceNodeId: z.string().min(1).optional(),
  name: z.string().min(1),
  type: z.enum(["uuid", "text", "integer", "decimal", "boolean", "date", "timestamp", "json"]),
  nullable: z.boolean(),
  systemManaged: z.enum(["createdAt", "updatedAt"]).optional(),
});

export type RelationalColumn = z.infer<typeof relationalColumnSchema>;

export const relationalCheckSchema = z.object({
  id: z.string().min(1),
  sourceNodeId: z.string().min(1),
  name: z.string().min(1),
  expression: expressionSchema,
  columnId: z.string().min(1).optional(),
  operator: z.enum(["gt", "gte", "lt", "lte"]).optional(),
  value: z.number().optional(),
});

export const relationalTableSchema = z.object({
  id: z.string().min(1),
  sourceNodeId: z.string().min(1),
  name: z.string().min(1),
  columns: z.array(relationalColumnSchema),
  primaryKey: z.array(z.string().min(1)).min(1),
  indexes: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      columns: z.array(z.string().min(1)).min(1),
      unique: z.boolean(),
    }),
  ),
  foreignKeys: z.array(
    z.object({
      id: z.string().min(1),
      sourceNodeId: z.string().min(1),
      name: z.string().min(1),
      columns: z.array(z.string().min(1)).min(1),
      targetTableId: z.string().min(1),
      targetTableName: z.string().min(1),
      targetColumns: z.array(z.string().min(1)).min(1),
      targetColumnNames: z.array(z.string().min(1)).min(1),
    }),
  ),
  checks: z.array(relationalCheckSchema),
});

export type RelationalTable = z.infer<typeof relationalTableSchema>;

export const relationalDatabaseSchema = z.object({
  id: z.string().min(1),
  sourceNodeId: z.string().min(1),
  name: z.string().min(1),
  tables: z.array(relationalTableSchema),
});

export const relationalIrSchema = z.object({
  schemaVersion: z.literal(1),
  databases: z.array(relationalDatabaseSchema),
}).superRefine((relational, context) => {
  const duplicateIssue = (
    values: readonly string[],
    label: string,
    path: (string | number)[],
  ): void => {
    const seen = new Set<string>();
    values.forEach((value, index) => {
      if (seen.has(value)) {
        context.addIssue({
          code: "custom",
          message: `Duplicate ${label} ${value}`,
          path: [...path, index],
        });
      }
      seen.add(value);
    });
  };

  duplicateIssue(relational.databases.map((database) => database.id), "database ID", ["databases"]);
  duplicateIssue(relational.databases.map((database) => database.name), "database name", ["databases"]);
  const allTableIds = relational.databases.flatMap((database) =>
    database.tables.map((table) => table.id)
  );
  duplicateIssue(allTableIds, "table ID", ["databases"]);
  duplicateIssue(
    relational.databases.flatMap((database) =>
      database.tables.flatMap((table) => table.columns.map((column) => column.id))
    ),
    "column ID",
    ["databases"],
  );
  duplicateIssue(
    relational.databases.flatMap((database) =>
      database.tables.flatMap((table) =>
        [...table.indexes, ...table.foreignKeys, ...table.checks].map((constraint) => constraint.id)
      )
    ),
    "constraint ID",
    ["databases"],
  );

  relational.databases.forEach((database, databaseIndex) => {
    duplicateIssue(
      database.tables.map((table) => table.name),
      "table name",
      ["databases", databaseIndex, "tables"],
    );
    duplicateIssue(
      database.tables.flatMap((table) =>
        [...table.indexes, ...table.foreignKeys, ...table.checks].map((constraint) => constraint.name)
      ),
      "constraint name",
      ["databases", databaseIndex, "constraints"],
    );
    const tables = new Map(database.tables.map((table) => [table.id, table]));

    database.tables.forEach((table, tableIndex) => {
      const tablePath = ["databases", databaseIndex, "tables", tableIndex] as const;
      duplicateIssue(table.columns.map((column) => column.id), "column ID", [...tablePath, "columns"]);
      duplicateIssue(table.columns.map((column) => column.name), "column name", [...tablePath, "columns"]);
      const columns = new Set(table.columns.map((column) => column.id));
      const constraints = [...table.indexes, ...table.foreignKeys, ...table.checks];
      duplicateIssue(constraints.map((constraint) => constraint.id), "constraint ID", [...tablePath, "constraints"]);
      duplicateIssue(constraints.map((constraint) => constraint.name), "constraint name", [...tablePath, "constraints"]);

      duplicateIssue(table.primaryKey, `primary key ${table.id} duplicate column`, [...tablePath, "primaryKey"]);
      table.primaryKey.forEach((columnId, columnIndex) => {
        if (!columns.has(columnId)) context.addIssue({
          code: "custom",
          message: `Primary key ${table.id} references unknown column ${columnId}`,
          path: [...tablePath, "primaryKey", columnIndex],
        });
      });

      table.indexes.forEach((index, indexIndex) => {
        duplicateIssue(index.columns, `index ${index.id} duplicate column`, [...tablePath, "indexes", indexIndex, "columns"]);
        index.columns.forEach((columnId, columnIndex) => {
          if (!columns.has(columnId)) context.addIssue({
            code: "custom",
            message: `Index ${index.id} references unknown column ${columnId}`,
            path: [...tablePath, "indexes", indexIndex, "columns", columnIndex],
          });
        });
      });

      table.foreignKeys.forEach((foreignKey, foreignKeyIndex) => {
        const foreignKeyPath = [...tablePath, "foreignKeys", foreignKeyIndex] as const;
        duplicateIssue(
          foreignKey.columns,
          `foreign key ${foreignKey.id} duplicate local column`,
          [...foreignKeyPath, "columns"],
        );
        duplicateIssue(
          foreignKey.targetColumns,
          `foreign key ${foreignKey.id} duplicate target column`,
          [...foreignKeyPath, "targetColumns"],
        );
        foreignKey.columns.forEach((columnId, columnIndex) => {
          if (!columns.has(columnId)) context.addIssue({
            code: "custom",
            message: `Foreign key ${foreignKey.id} references unknown local column ${columnId}`,
            path: [...foreignKeyPath, "columns", columnIndex],
          });
        });
        if (foreignKey.columns.length !== foreignKey.targetColumns.length ||
          foreignKey.targetColumns.length !== foreignKey.targetColumnNames.length) {
          context.addIssue({
            code: "custom",
            message: `Foreign key ${foreignKey.id} has mismatched local and target column arity`,
            path: [...foreignKeyPath],
          });
        }
        const target = tables.get(foreignKey.targetTableId);
        if (!target) {
          context.addIssue({
            code: "custom",
            message: `Foreign key ${foreignKey.id} references unknown target table ${foreignKey.targetTableId}`,
            path: [...foreignKeyPath, "targetTableId"],
          });
          return;
        }
        if (target.name !== foreignKey.targetTableName) context.addIssue({
          code: "custom",
          message: `Foreign key ${foreignKey.id} target table name ${foreignKey.targetTableName} does not match ${target.name}`,
          path: [...foreignKeyPath, "targetTableName"],
        });
        const targetColumns = new Map(target.columns.map((column) => [column.id, column]));
        foreignKey.targetColumns.forEach((columnId, columnIndex) => {
          const targetColumn = targetColumns.get(columnId);
          if (!targetColumn) {
            context.addIssue({
              code: "custom",
              message: `Foreign key ${foreignKey.id} references unknown target column ${columnId}`,
              path: [...foreignKeyPath, "targetColumns", columnIndex],
            });
          } else if (foreignKey.targetColumnNames[columnIndex] !== targetColumn.name) {
            context.addIssue({
              code: "custom",
              message: `Foreign key ${foreignKey.id} target column name ${foreignKey.targetColumnNames[columnIndex] ?? "<missing>"} does not match ${targetColumn.name}`,
              path: [...foreignKeyPath, "targetColumnNames", columnIndex],
            });
          }
        });
      });

      table.checks.forEach((check, checkIndex) => {
        if (check.columnId && !columns.has(check.columnId)) context.addIssue({
          code: "custom",
          message: `Check ${check.id} references unknown column ${check.columnId}`,
          path: [...tablePath, "checks", checkIndex, "columnId"],
        });
      });
    });
  });
});

export type RelationalIr = z.infer<typeof relationalIrSchema>;

function compareById(left: { id: string }, right: { id: string }): number {
  return left.id.localeCompare(right.id);
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableJson(item)).join(",")}]`;
  }
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([left], [right]) => left.localeCompare(right));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function canonicalRelationalSchema(relational: RelationalIr): RelationalIr {
  const parsed = relationalIrSchema.parse(relational);
  return {
    schemaVersion: 1,
    databases: [...parsed.databases]
      .sort(compareById)
      .map((database) => ({
        ...database,
        tables: [...database.tables]
          .sort(compareById)
          .map((table) => ({
            ...table,
            columns: [...table.columns].sort(compareById),
            indexes: [...table.indexes].sort(compareById),
            foreignKeys: [...table.foreignKeys].sort(compareById),
            checks: [...table.checks].sort(compareById),
          })),
      })),
  };
}

export function relationalSchemaFingerprint(relational: RelationalIr): string {
  const document = stableJson(canonicalRelationalSchema(relational));
  let first = 0x811c9dc5;
  let second = 0x9e3779b9;
  for (let index = 0; index < document.length; index += 1) {
    const code = document.charCodeAt(index);
    first = Math.imul(first ^ code, 0x01000193) >>> 0;
    second = Math.imul(second ^ code, 0x85ebca6b) >>> 0;
  }
  return `${first.toString(16).padStart(8, "0")}${second.toString(16).padStart(8, "0")}`;
}

function sqlName(value: string): string {
  return value.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
}

function resolveType(
  expression: TypeExpression,
  byId: ReadonlyMap<string, Node>,
  seen: ReadonlySet<string> = new Set(),
): TypeExpression {
  if (expression.kind !== "named") return expression;
  if (seen.has(expression.typeId)) throw new Error(`Cyclic type ${expression.typeId}`);
  const target = byId.get(expression.typeId);
  if (!target || target.kind !== "type") {
    throw new Error(`Unknown type ${expression.typeId}`);
  }
  const nextSeen = new Set(seen);
  nextSeen.add(expression.typeId);
  return resolveType(target.value, byId, nextSeen);
}

function relationalType(
  expression: TypeExpression,
  byId: ReadonlyMap<string, Node>,
): RelationalColumn["type"] {
  const resolved = resolveType(expression, byId);
  if (resolved.kind === "optional") return relationalType(resolved.value, byId);
  if (resolved.kind === "reference") return "uuid";
  if (resolved.kind === "literal") return "text";
  if (resolved.kind !== "primitive") return "json";
  switch (resolved.name) {
    case "string":
    case "text":
      return "text";
    case "integer":
      return "integer";
    case "decimal":
      return "decimal";
    case "boolean":
      return "boolean";
    case "date":
      return "date";
    case "timestamp":
      return "timestamp";
  }
}

function typeAllowsNull(
  expression: TypeExpression,
  byId: ReadonlyMap<string, Node>,
): boolean {
  return resolveType(expression, byId).kind === "optional";
}

function referenceEntity(
  expression: TypeExpression,
  byId: ReadonlyMap<string, Node>,
): string | undefined {
  const resolved = resolveType(expression, byId);
  if (resolved.kind === "optional") return referenceEntity(resolved.value, byId);
  if (resolved.kind === "reference") return resolved.entityId;
  return undefined;
}

export interface RelationalLoweringOptions {
  persistenceId?: string;
}

export function lowerToRelational(
  application: ApplicationIr,
  options: RelationalLoweringOptions = {},
): RelationalIr {
  const byId = new Map(application.nodes.map((node) => [node.id, node]));
  const databases = application.nodes
    .filter(
      (node) =>
        node.kind === "persistence" &&
        (!options.persistenceId || node.id === options.persistenceId),
    )
    .map((persistence) => {
      const storedEntities = application.edges
        .filter(
          (edge) => edge.kind === "stores" && edge.from === persistence.id,
        )
        .map((edge) => byId.get(edge.to))
        .filter((node) => node?.kind === "entity");
      const storedEntityIds = new Set(storedEntities.map((entity) => entity.id));
      const relations = application.nodes.filter(
        (node): node is Extract<Node, { kind: "relation" }> =>
          node.kind === "relation" &&
          application.edges.filter((edge) =>
            (edge.kind === "relatesFrom" || edge.kind === "relatesTo") && edge.from === node.id && storedEntityIds.has(edge.to)
          ).length === 2,
      );
      const entityTables = storedEntities
        .map((entity): RelationalTable => {
          const fields = application.edges
            .filter(
              (edge) =>
                edge.kind === "contains" && edge.from === entity.id,
            )
            .map((edge) => byId.get(edge.to))
            .filter((node) => node?.kind === "field");
          const entityRelations = relations.filter((relation) =>
            relation.relationType !== "manyToMany" && application.edges.some(
              (edge) => edge.from === relation.id && edge.to === entity.id &&
                ((relation.relationType === "oneToMany" && edge.kind === "relatesTo") ||
                 (relation.relationType !== "oneToMany" && edge.kind === "relatesFrom")),
            ),
          );
          const referenceFields = fields
            .map((field) => ({
              field,
              entityId: referenceEntity(field.valueType, byId),
            }))
            .filter(
              (entry): entry is { field: typeof fields[number]; entityId: string } =>
                Boolean(entry.entityId),
            );
          const relationProperty = (relation: typeof entityRelations[number]) => relation.relationType === "oneToMany" ? relation.inverse : relation.property;
          const relationColumns = entityRelations.map((relation) => ({
            id: `column:${relation.id}`,
            sourceNodeId: relation.id,
            name: `${sqlName(relationProperty(relation))}_id`,
            type: "uuid" as const,
            nullable: !relation.required,
          }));
          const invariants = application.nodes.filter(
            (node): node is Extract<Node, { kind: "invariant" }> =>
              node.kind === "invariant" &&
              node.entityId === entity.id,
          );
          return {
            id: `table:${entity.id}`,
            sourceNodeId: entity.id,
            name: sqlName(entity.name),
            columns: [
              {
                id: `column:${entity.id}:id`,
                name: "id",
                type: "uuid",
                nullable: false,
              },
              ...fields.map((field) => ({
                id: `column:${field.id}`,
                sourceNodeId: field.id,
                name: sqlName(field.name),
                type: relationalType(field.valueType, byId),
                nullable:
                  !field.required || typeAllowsNull(field.valueType, byId),
              })),
              { id: `column:${entity.id}:created-at`, sourceNodeId: entity.id, name: "created_at", type: "timestamp", nullable: false, systemManaged: "createdAt" },
              { id: `column:${entity.id}:updated-at`, sourceNodeId: entity.id, name: "updated_at", type: "timestamp", nullable: false, systemManaged: "updatedAt" },
              ...relationColumns,
            ],
            primaryKey: [`column:${entity.id}:id`],
            indexes: [
              ...entityRelations.map((relation) => ({
              id: `index:${relation.id}`,
                name: `${sqlName(entity.name)}_${sqlName(relationProperty(relation))}_idx`,
              columns: [`column:${relation.id}`],
              unique: relation.relationType === "oneToOne",
              })),
              ...referenceFields.map(({ field }) => ({
                id: `index:${field.id}:reference`,
                name: `${sqlName(entity.name)}_${sqlName(field.name)}_idx`,
                columns: [`column:${field.id}`],
                unique: false,
              })),
            ],
            foreignKeys: [
              ...entityRelations.map((relation) => {
              const targetEdge = application.edges.find(
                (edge) =>
                  edge.kind === (relation.relationType === "oneToMany" ? "relatesFrom" : "relatesTo") && edge.from === relation.id,
              );
              // `relations` contains only relations with both endpoints in
              // `storedEntityIds`, which itself is built exclusively from entities.
              const target = byId.get(targetEdge!.to) as Extract<Node, { kind: "entity" }>;
              return {
                id: `foreign-key:${relation.id}`,
                sourceNodeId: relation.id,
                name: `${sqlName(entity.name)}_${sqlName(relationProperty(relation))}_fk`,
                columns: [`column:${relation.id}`],
                targetTableId: `table:${target.id}`,
                targetTableName: sqlName(target.name),
                targetColumns: [`column:${target.id}:id`],
                targetColumnNames: ["id"],
              };
              }),
              ...referenceFields.map(({ field, entityId }) => {
                const target = byId.get(entityId);
                if (!target || target.kind !== "entity") {
                  throw new Error(`Reference field ${field.id} has no target entity`);
                }
                return {
                  id: `foreign-key:${field.id}`,
                  sourceNodeId: field.id,
                  name: `${sqlName(entity.name)}_${sqlName(field.name)}_fk`,
                  columns: [`column:${field.id}`],
                  targetTableId: `table:${target.id}`,
                  targetTableName: sqlName(target.name),
                  targetColumns: [`column:${target.id}:id`],
                  targetColumnNames: ["id"],
                };
              }),
            ],
            checks: invariants.map((invariant) => {
              const constrainedFieldName = invariant.condition.kind === "binary" &&
                  invariant.condition.left.kind === "path"
                ? invariant.condition.left.root
                : undefined;
              const constrainedField = constrainedFieldName
                ? fields.find((field) => field.name === constrainedFieldName)
                : undefined;
              const operator = invariant.condition.kind === "binary"
                ? ({ ">": "gt", ">=": "gte", "<": "lt", "<=": "lte" } as const)[
                    invariant.condition.operator as ">" | ">=" | "<" | "<="
                  ]
                : undefined;
              return {
                id: `check:${invariant.id}`,
                sourceNodeId: invariant.id,
                name: `${sqlName(entity.name)}_${sqlName(invariant.name)}_check`,
                expression: invariant.condition,
                ...(constrainedField && operator && invariant.condition.kind === "binary" && invariant.condition.right.kind === "literal" && typeof invariant.condition.right.value === "number"
                  ? {
                      columnId: `column:${constrainedField.id}`,
                      operator,
                      value: invariant.condition.right.value,
                    }
                  : {}),
              };
            }),
          };
        });
      const joinTables: RelationalTable[] = relations
        .filter((relation) => relation.relationType === "manyToMany")
        .map((relation) => {
          const sourceEdge = application.edges.find((edge) => edge.kind === "relatesFrom" && edge.from === relation.id);
          const targetEdge = application.edges.find((edge) => edge.kind === "relatesTo" && edge.from === relation.id);
          // Inclusion in `relations` proves that both endpoint edges exist and
          // target stored entities; avoid an unreachable second validation path.
          const source = byId.get(sourceEdge!.to) as Extract<Node, { kind: "entity" }>;
          const target = byId.get(targetEdge!.to) as Extract<Node, { kind: "entity" }>;
          const sourceColumn = `column:${relation.id}:source`;
          const targetColumn = `column:${relation.id}:target`;
          const declaredJoinEntity = relation.joinEntityId ? byId.get(relation.joinEntityId) : undefined;
          const tableName = sqlName(declaredJoinEntity?.name ?? relation.name);
          const declaredJoinTable = relation.joinEntityId
            ? entityTables.find((table) => table.sourceNodeId === relation.joinEntityId)
            : undefined;
          if (declaredJoinTable) {
            return {
              ...declaredJoinTable,
              columns: [
                ...declaredJoinTable.columns,
                { id: sourceColumn, sourceNodeId: relation.id, name: `${sqlName(source.name)}_id`, type: "uuid", nullable: false },
                { id: targetColumn, sourceNodeId: relation.id, name: `${sqlName(target.name)}_id`, type: "uuid", nullable: false },
              ],
              indexes: [
                ...declaredJoinTable.indexes,
                { id: `index:${relation.id}:pair`, name: `${tableName}_${sqlName(source.name)}_${sqlName(target.name)}_uidx`, columns: [sourceColumn, targetColumn], unique: true },
                { id: `index:${relation.id}:target`, name: `${tableName}_${sqlName(target.name)}_idx`, columns: [targetColumn], unique: false },
              ],
              foreignKeys: [
                ...declaredJoinTable.foreignKeys,
                { id: `foreign-key:${relation.id}:source`, sourceNodeId: relation.id, name: `${tableName}_${sqlName(source.name)}_fk`, columns: [sourceColumn], targetTableId: `table:${source.id}`, targetTableName: sqlName(source.name), targetColumns: [`column:${source.id}:id`], targetColumnNames: ["id"] },
                { id: `foreign-key:${relation.id}:target`, sourceNodeId: relation.id, name: `${tableName}_${sqlName(target.name)}_fk`, columns: [targetColumn], targetTableId: `table:${target.id}`, targetTableName: sqlName(target.name), targetColumns: [`column:${target.id}:id`], targetColumnNames: ["id"] },
              ],
            };
          }
          return {
            id: `table:${relation.id}`,
            sourceNodeId: relation.joinEntityId ?? relation.id,
            name: tableName,
            columns: [
              { id: sourceColumn, sourceNodeId: relation.id, name: `${sqlName(source.name)}_id`, type: "uuid", nullable: false },
              { id: targetColumn, sourceNodeId: relation.id, name: `${sqlName(target.name)}_id`, type: "uuid", nullable: false },
              { id: `column:${relation.id}:created-at`, sourceNodeId: relation.id, name: "created_at", type: "timestamp", nullable: false, systemManaged: "createdAt" },
              { id: `column:${relation.id}:updated-at`, sourceNodeId: relation.id, name: "updated_at", type: "timestamp", nullable: false, systemManaged: "updatedAt" },
            ],
            primaryKey: [sourceColumn, targetColumn],
            indexes: [{ id: `index:${relation.id}:target`, name: `${tableName}_${sqlName(target.name)}_idx`, columns: [targetColumn], unique: false }],
            foreignKeys: [
              { id: `foreign-key:${relation.id}:source`, sourceNodeId: relation.id, name: `${tableName}_${sqlName(source.name)}_fk`, columns: [sourceColumn], targetTableId: `table:${source.id}`, targetTableName: sqlName(source.name), targetColumns: [`column:${source.id}:id`], targetColumnNames: ["id"] },
              { id: `foreign-key:${relation.id}:target`, sourceNodeId: relation.id, name: `${tableName}_${sqlName(target.name)}_fk`, columns: [targetColumn], targetTableId: `table:${target.id}`, targetTableName: sqlName(target.name), targetColumns: [`column:${target.id}:id`], targetColumnNames: ["id"] },
            ],
            checks: [],
          };
        });
      const declaredJoinEntityIds = new Set(relations.filter((relation) => relation.relationType === "manyToMany" && relation.joinEntityId).map((relation) => relation.joinEntityId));
      const tables = [...entityTables.filter((table) => !declaredJoinEntityIds.has(table.sourceNodeId)), ...joinTables];
      return {
        id: `database:${persistence.id}`,
        sourceNodeId: persistence.id,
        name: sqlName(persistence.name),
        tables,
      };
    });

  return relationalIrSchema.parse({ schemaVersion: 1, databases });
}

const createTableOperationSchema = z.object({
  kind: z.literal("createTable"),
  databaseId: z.string(),
  table: relationalTableSchema,
});

const addColumnOperationSchema = z.object({
  kind: z.literal("addColumn"),
  databaseId: z.string(),
  tableId: z.string(),
  tableName: z.string(),
  column: relationalColumnSchema,
  safe: z.boolean(),
});

const renameColumnOperationSchema = z.object({
  kind: z.literal("renameColumn"),
  databaseId: z.string(),
  tableId: z.string(),
  tableName: z.string(),
  columnId: z.string(),
  from: z.string(),
  to: z.string(),
});

export const migrationOperationSchema = z.discriminatedUnion("kind", [
  createTableOperationSchema,
  addColumnOperationSchema,
  renameColumnOperationSchema,
]);

export type MigrationOperation = z.infer<typeof migrationOperationSchema>;

export interface MigrationPlan {
  operations: MigrationOperation[];
  targetSchemaFingerprint: string;
  diagnostics: Array<{
    code: string;
    message: string;
    targetId: string;
  }>;
}

export function planRelationalMigration(
  previous: RelationalIr,
  next: RelationalIr,
): MigrationPlan {
  const validatedPrevious = relationalIrSchema.parse(previous);
  const validatedNext = relationalIrSchema.parse(next);
  const operations: MigrationOperation[] = [];
  const diagnostics: MigrationPlan["diagnostics"] = [];
  const previousDatabases = new Map(validatedPrevious.databases.map((db) => [db.id, db]));
  const nextDatabaseIds = new Set(validatedNext.databases.map((database) => database.id));

  for (const database of validatedNext.databases) {
    const previousDatabase = previousDatabases.get(database.id);
    if (previousDatabase && previousDatabase.name !== database.name) {
      diagnostics.push({
        code: "MANUAL_DATABASE_RENAME",
        message: `Database ${database.id} was renamed from ${previousDatabase.name} to ${database.name} and requires an explicit migration strategy`,
        targetId: database.id,
      });
    }
    const previousTables = new Map(
      previousDatabase?.tables.map((table) => [table.id, table]) ?? [],
    );
    for (const table of database.tables) {
      const previousTable = previousTables.get(table.id);
      if (!previousTable) {
        operations.push({ kind: "createTable", databaseId: database.id, table });
        continue;
      }
      if (previousTable.name !== table.name) {
        diagnostics.push({
          code: "MANUAL_TABLE_RENAME",
          message: `Table ${table.id} was renamed from ${previousTable.name} to ${table.name} and requires an explicit migration strategy`,
          targetId: table.id,
        });
      }
      const previousColumns = new Map(
        previousTable.columns.map((column) => [column.id, column]),
      );
      for (const column of table.columns) {
        const previousColumn = previousColumns.get(column.id);
        if (!previousColumn) {
          operations.push({
            kind: "addColumn",
            databaseId: database.id,
            tableId: table.id,
            tableName: table.name,
            column,
            safe: column.nullable || Boolean(column.systemManaged),
          });
          continue;
        }
        if (previousColumn.name !== column.name) {
          operations.push({
            kind: "renameColumn",
            databaseId: database.id,
            tableId: table.id,
            tableName: table.name,
            columnId: column.id,
            from: previousColumn.name,
            to: column.name,
          });
        }
        if (
          previousColumn.type !== column.type ||
          previousColumn.nullable !== column.nullable ||
          previousColumn.systemManaged !== column.systemManaged
        ) {
          diagnostics.push({
            code: "MANUAL_COLUMN_CHANGE",
            message: `Column ${column.id} changed type, nullability, or system-managed behavior and requires an explicit migration strategy`,
            targetId: column.id,
          });
        }
      }
      const nextColumnIds = new Set(table.columns.map((column) => column.id));
      for (const column of previousTable.columns) {
        if (!nextColumnIds.has(column.id)) {
          diagnostics.push({
            code: "MANUAL_COLUMN_REMOVAL",
            message: `Column ${column.id} was removed; destructive migrations are never planned automatically`,
            targetId: column.id,
          });
        }
      }
      const constraintSignature = (table: RelationalTable) => stableJson({
        primaryKey: table.primaryKey,
        indexes: [...table.indexes].sort(compareById),
        foreignKeys: [...table.foreignKeys].sort(compareById),
        checks: [...table.checks].sort(compareById),
      });
      if (constraintSignature(previousTable) !== constraintSignature(table)) {
        diagnostics.push({
          code: "MANUAL_CONSTRAINT_CHANGE",
          message: `Table ${table.id} changed primary keys, indexes, foreign keys, or checks and requires an explicit migration strategy`,
          targetId: table.id,
        });
      }
    }
    if (previousDatabase) {
      const nextTableIds = new Set(database.tables.map((table) => table.id));
      for (const table of previousDatabase.tables) {
        if (!nextTableIds.has(table.id)) {
          diagnostics.push({
            code: "MANUAL_TABLE_REMOVAL",
            message: `Table ${table.id} was removed; destructive migrations are never planned automatically`,
            targetId: table.id,
          });
        }
      }
    }
  }

  for (const database of validatedPrevious.databases) {
    if (!nextDatabaseIds.has(database.id)) {
      diagnostics.push({
        code: "MANUAL_DATABASE_REMOVAL",
        message: `Database ${database.id} was removed; destructive migrations are never planned automatically`,
        targetId: database.id,
      });
    }
  }

  return { operations, diagnostics, targetSchemaFingerprint: relationalSchemaFingerprint(validatedNext) };
}
