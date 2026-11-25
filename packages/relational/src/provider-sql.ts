import {
  inlineProviderFunctions,
  type ApplicationIr,
  type ProviderExpression,
  type ProviderIr,
  type TypeExpression,
} from "@slopmissle/ir";
import type { RelationalIr, RelationalTable } from "./index.js";

export interface ProviderSqlDialect {
  name: "postgres" | "sqlite";
  boolean(value: boolean): string;
  parameter(index: number): string;
}

export interface ProviderSqlContext {
  application: ApplicationIr;
  relational: RelationalIr;
  provider?: ProviderIr;
  aliases?: ReadonlyMap<string, string>;
  parameters?: readonly string[];
  externFunctions?: ReadonlyMap<string, ProviderSqlExternBinding>;
  pageLookahead?: boolean;
  bindRuntimeValue?: (
    reference: Extract<ProviderExpression, { kind: "reference" }>,
    path: readonly string[],
  ) => string;
  strictReferences?: boolean;
}

export interface ProviderSqlExternBinding {
  sqlName: string;
  purity: "pure" | "readonly";
  determinism: "deterministic" | "nondeterministic";
}

export class ProviderSqlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProviderSqlError";
  }
}

const sqlName = (value: string) => value.replace(/([a-z0-9])([A-Z])/g, "$1_$2").replace(/[^A-Za-z0-9_]/g, "_").toLowerCase();
const quote = (value: string) => `"${value.replaceAll('"', '""')}"`;
const qualifiedName = (value: string) => value.split(".").map((part) => {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(part)) throw new ProviderSqlError(`Invalid SQL function name ${value}`);
  return quote(part);
}).join(".");

function entityId(valueType: TypeExpression | null): string | undefined {
  if (!valueType) return undefined;
  if (valueType.kind === "reference") return valueType.entityId;
  if (valueType.kind === "optional") return entityId(valueType.value);
  if (valueType.kind === "list") return entityId(valueType.item);
  return undefined;
}

function allTables(ir: RelationalIr): RelationalTable[] {
  return ir.databases.flatMap((database) => database.tables);
}

interface CollectionPlan {
  relationId: string;
  key: string;
  from: string;
  predicate: string;
  rowAlias: string;
  value: string;
}

export function emitProviderSqlExpression(
  expression: ProviderExpression,
  context: ProviderSqlContext,
  dialect: ProviderSqlDialect,
): string {
  const provider = context.provider ?? context.application.provider;
  const normalized = provider ? inlineProviderFunctions(provider, expression) : expression;
  const tables = allTables(context.relational);
  const tableForEntity = (id: string) => tables.find((table) => table.sourceNodeId === id);
  const columnName = (table: RelationalTable, id: string) => table.columns.find((column) => column.id === id)?.name;
  const sourceSql = (expression_: ProviderExpression): string => scalar(expression_);

  const relationPlan = (relation: Extract<ProviderExpression, { kind: "relation" }>): CollectionPlan => {
    const sourceEntity = entityId(relation.source.valueType);
    const targetEntity = entityId(relation.valueType);
    if (!sourceEntity || !targetEntity) throw new ProviderSqlError(`Relation ${relation.relationId} has no typed endpoints`);
    const sourceTable = tableForEntity(sourceEntity);
    const targetTable = tableForEntity(targetEntity);
    if (!sourceTable || !targetTable) throw new ProviderSqlError(`Relation ${relation.relationId} is outside the selected persistence boundary`);
    const rowAlias = sqlName(`r_${relation.relationId}`);
    const joinAlias = sqlName(`j_${relation.relationId}`);
    const sourceColumnSql = (column: string): string => {
      if (relation.source.kind === "relation") {
        const sourcePlan = relationPlan(relation.source);
        return `(select ${quote(sourcePlan.rowAlias)}.${quote(column)} from ${sourcePlan.from} where ${sourcePlan.predicate} limit 1)`;
      }
      return `${sourceSql(relation.source)}.${quote(column)}`;
    };
    const sourceKey = sourceColumnSql("id");

    const sourceOwned = sourceTable.foreignKeys.find((foreignKey) =>
      foreignKey.sourceNodeId === relation.relationId && foreignKey.targetTableId === targetTable.id,
    );
    if (sourceOwned) {
      const foreignColumn = columnName(sourceTable, sourceOwned.columns[0]!);
      if (!foreignColumn) throw new ProviderSqlError(`Relation ${relation.relationId} has no source foreign-key column`);
      return {
        relationId: relation.relationId,
        key: `${relation.relationId}:${sourceKey}`,
        from: `${quote(targetTable.name)} as ${quote(rowAlias)}`,
        predicate: `${quote(rowAlias)}.${quote("id")} = ${sourceColumnSql(foreignColumn)}`,
        rowAlias,
        value: `${quote(rowAlias)}.${quote("id")}`,
      };
    }

    const targetOwned = targetTable.foreignKeys.find((foreignKey) =>
      foreignKey.sourceNodeId === relation.relationId && foreignKey.targetTableId === sourceTable.id,
    );
    if (targetOwned) {
      const foreignColumn = columnName(targetTable, targetOwned.columns[0]!);
      if (!foreignColumn) throw new ProviderSqlError(`Relation ${relation.relationId} has no target foreign-key column`);
      return {
        relationId: relation.relationId,
        key: `${relation.relationId}:${sourceKey}`,
        from: `${quote(targetTable.name)} as ${quote(rowAlias)}`,
        predicate: `${quote(rowAlias)}.${quote(foreignColumn)} = ${sourceKey}`,
        rowAlias,
        value: `${quote(rowAlias)}.${quote("id")}`,
      };
    }

    const joinTable = tables.find((table) => {
      const relationForeignKeys = table.foreignKeys.filter((foreignKey) => foreignKey.sourceNodeId === relation.relationId);
      return relationForeignKeys.some((foreignKey) => foreignKey.targetTableId === sourceTable.id)
        && relationForeignKeys.some((foreignKey) => foreignKey.targetTableId === targetTable.id);
    });
    if (!joinTable) throw new ProviderSqlError(`Relation ${relation.relationId} has no relational foreign-key plan`);
    const sourceForeignKey = joinTable.foreignKeys.find((foreignKey) => foreignKey.sourceNodeId === relation.relationId && foreignKey.targetTableId === sourceTable.id)!;
    const targetForeignKey = joinTable.foreignKeys.find((foreignKey) => foreignKey.sourceNodeId === relation.relationId && foreignKey.targetTableId === targetTable.id)!;
    const sourceColumn = columnName(joinTable, sourceForeignKey.columns[0]!);
    const targetColumn = columnName(joinTable, targetForeignKey.columns[0]!);
    if (!sourceColumn || !targetColumn) throw new ProviderSqlError(`Relation ${relation.relationId} has incomplete join columns`);
    return {
      relationId: relation.relationId,
      key: `${relation.relationId}:${sourceKey}`,
      from: `${quote(joinTable.name)} as ${quote(joinAlias)} join ${quote(targetTable.name)} as ${quote(rowAlias)} on ${quote(rowAlias)}.${quote("id")} = ${quote(joinAlias)}.${quote(targetColumn)}`,
      predicate: `${quote(joinAlias)}.${quote(sourceColumn)} = ${sourceKey}`,
      rowAlias,
      value: `${quote(rowAlias)}.${quote("id")}`,
    };
  };

  const collection = (value: ProviderExpression): CollectionPlan => {
    if (value.kind === "relation") return relationPlan(value);
    if (value.kind === "project") {
      const plan = collection(value.collection);
      return { ...plan, value: `${quote(plan.rowAlias)}.${quote(sqlName(value.member))}` };
    }
    if (value.kind === "elementWise") {
      const leftCollection = value.left.valueType?.kind === "list";
      const rightCollection = value.right.valueType?.kind === "list";
      const left = leftCollection ? collection(value.left) : undefined;
      const right = rightCollection ? collection(value.right) : undefined;
      const plan = left ?? right;
      if (!plan) throw new ProviderSqlError("Element-wise arithmetic requires a relational collection");
      if (left && right && left.key !== right.key) throw new ProviderSqlError("Element-wise operands must use the same relational collection");
      return {
        ...plan,
        value: `(${left?.value ?? scalar(value.left)} ${value.operator} ${right?.value ?? scalar(value.right)})`,
      };
    }
    if (value.kind === "unary" && value.mode === "elementWise") {
      const plan = collection(value.operand);
      return { ...plan, value: value.operator === "not" ? `(not ${plan.value})` : `(-${plan.value})` };
    }
    throw new ProviderSqlError(`Provider expression ${value.kind} is not a relational collection`);
  };

  // The signed-in caller is a runtime value, bound like an input.
  const isCaller = (value: Extract<ProviderExpression, { kind: "reference" }>): boolean =>
    value.target.kind === "builtin" && value.target.name === "principal";

  // Time built-ins, in UTC, matching evaluateBuiltinFunction in @slopmissle/ir.
  // SQLite keeps instants as ISO text; PostgreSQL as timestamptz.
  function builtinSql(name: string, args: readonly string[]): string {
    const [a, b] = args;
    const sqlite = dialect.name === "sqlite";
    const instant = (value: string) => `(${value})::timestamptz`;
    const milliseconds = (from: string, to: string) => sqlite
      ? `cast(round((julianday(${to}) - julianday(${from})) * 86400000) as integer)`
      : `cast(round(extract(epoch from (${instant(to)} - ${instant(from)})) * 1000) as bigint)`;
    // Whole units, truncated toward zero, like the reference implementation.
    const whole = (span: string, unit: number) => sqlite
      ? `(${span} / ${unit})`
      : `cast(trunc(${span}::numeric / ${unit}) as integer)`;
    switch (name) {
      case "now":
        if (args.length === 0) return sqlite ? "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')" : "current_timestamp";
        break;
      case "minutesBetween":
        if (args.length === 2) return whole(milliseconds(a!, b!), 60000);
        break;
      case "daysBetween":
        if (args.length === 2) return whole(milliseconds(a!, b!), 86400000);
        break;
      case "startOfDay":
        if (args.length === 1) return sqlite
          ? `strftime('%Y-%m-%dT00:00:00.000Z', ${a})`
          : `(date_trunc('day', ${instant(a!)} at time zone 'UTC') at time zone 'UTC')`;
        break;
      case "addDays":
        if (args.length === 2) return sqlite
          ? `strftime('%Y-%m-%dT%H:%M:%fZ', ${a}, (${b}) || ' days')`
          : `(${instant(a!)} + make_interval(days => cast(${b} as integer)))`;
        break;
      case "addMinutes":
        if (args.length === 2) return sqlite
          ? `strftime('%Y-%m-%dT%H:%M:%fZ', ${a}, (${b}) || ' minutes')`
          : `(${instant(a!)} + make_interval(mins => cast(${b} as integer)))`;
        break;
    }
    throw new ProviderSqlError(`SQL provider cannot execute unresolved builtinFunction call ${name} with ${args.length} arguments`);
  }

  function scalar(value: ProviderExpression): string {
    switch (value.kind) {
      case "literal":
        if (value.value === null) return "null";
        if (typeof value.value === "string") return `'${value.value.replaceAll("'", "''")}'`;
        if (typeof value.value === "boolean") return dialect.boolean(value.value);
        return String(value.value);
      case "reference": {
        if (context.bindRuntimeValue && (value.target.kind === "parameter" || value.target.kind === "local" || isCaller(value))) {
          return context.bindRuntimeValue(value, []);
        }
        if (value.target.kind === "parameter") {
          const index = context.parameters?.indexOf(value.target.name) ?? -1;
          if (index < 0) throw new ProviderSqlError(`SQL parameter ${value.target.name} has no binding`);
          return dialect.parameter(index + 1);
        }
        if (context.strictReferences && !context.aliases?.has(value.target.name)) {
          throw new ProviderSqlError(`SQL provider has no binding for ${value.target.kind} reference ${value.target.name}`);
        }
        const alias = context.aliases?.get(value.target.name) ?? sqlName(value.target.name);
        return quote(alias);
      }
      case "member": {
        if (context.bindRuntimeValue) {
          const path: string[] = [value.member];
          let root: ProviderExpression = value.object;
          while (root.kind === "member") {
            path.unshift(root.member);
            root = root.object;
          }
          if (root.kind === "reference" && (root.target.kind === "parameter" || root.target.kind === "local" || isCaller(root))) {
            return context.bindRuntimeValue(root, path);
          }
        }
        if (value.object.kind === "relation") {
          const plan = relationPlan(value.object);
          return `(select ${quote(plan.rowAlias)}.${quote(sqlName(value.member))} from ${plan.from} where ${plan.predicate} limit 1)`;
        }
        return `${scalar(value.object)}.${quote(sqlName(value.member))}`;
      }
      case "relation": {
        const plan = relationPlan(value);
        return `(select ${plan.value} from ${plan.from} where ${plan.predicate}${value.cardinality === "one" ? " limit 1" : ""})`;
      }
      case "binary": {
        const left = scalar(value.left);
        const right = scalar(value.right);
        if ((value.operator === "==" || value.operator === "!=") && (value.left.kind === "literal" && value.left.value === null || value.right.kind === "literal" && value.right.value === null)) {
          const operand = value.left.kind === "literal" && value.left.value === null ? right : left;
          return `(${operand} is${value.operator === "!=" ? " not" : ""} null)`;
        }
        if (value.operator === "contains") return `(${left} like ('%' || ${right} || '%'))`;
        if (value.operator === "has" || value.operator === "append") throw new ProviderSqlError(`SQL provider does not support ${value.operator} in scalar expressions`);
        const operator = { and: "and", or: "or", "==": "=", "!=": "<>", "+": "+", "-": "-", "*": "*", "/": "/", "<": "<", "<=": "<=", ">": ">", ">=": ">=" }[value.operator];
        return `(${left} ${operator} ${right})`;
      }
      case "unary": return value.operator === "not" ? `(not ${scalar(value.operand)})` : `(-${scalar(value.operand)})`;
      case "aggregate": {
        const fn = value.function === "average" ? "avg" : value.function === "minimum" ? "min" : value.function === "maximum" ? "max" : value.function;
        const collectionOperand = value.operand.kind === "relation" || value.operand.kind === "project" || value.operand.kind === "elementWise"
          || value.operand.kind === "unary" && value.operand.mode === "elementWise";
        if (collectionOperand) {
          const plan = collection(value.operand);
          const operand = value.function === "count" ? "*" : plan.value;
          return `(select coalesce(${fn}(${operand}), 0) from ${plan.from} where ${plan.predicate})`;
        }
        // A list held in a mutation local or input is one bound value, not a row
        // set: SQL count() over it is always 1. Its length is resolved by the
        // runtime instead, as the reserved "count" path member.
        if (
          value.function === "count" && context.bindRuntimeValue && value.operand.kind === "reference"
          && (value.operand.target.kind === "parameter" || value.operand.target.kind === "local")
        ) {
          return context.bindRuntimeValue(value.operand, ["count"]);
        }
        return `coalesce(${fn}(${scalar(value.operand)}), 0)`;
      }
      case "conditional": return `(case when ${scalar(value.condition)} then ${scalar(value.whenTrue)} else ${scalar(value.whenFalse)} end)`;
      case "call": {
        if (value.target.kind === "builtinFunction") {
          return builtinSql(value.target.name, value.arguments.map(scalar));
        }
        if (value.target.kind !== "externFunction") {
          throw new ProviderSqlError(`SQL provider cannot execute unresolved ${value.target.kind} call ${value.target.name}`);
        }
        const binding = context.externFunctions?.get(value.target.id);
        if (!binding) throw new ProviderSqlError(`SQL provider cannot execute unresolved externFunction call ${value.target.name}`);
        if (binding.purity !== value.target.purity || binding.determinism !== value.target.determinism) {
          throw new ProviderSqlError(`SQL binding effects for ${value.target.name} do not match its declaration`);
        }
        return `${qualifiedName(binding.sqlName)}(${value.arguments.map(scalar).join(", ")})`;
      }
      case "project":
      case "elementWise": throw new ProviderSqlError(`Collection expression ${value.kind} must be consumed by an aggregate`);
      case "object":
      case "list": throw new ProviderSqlError(`SQL scalar expressions do not support ${value.kind} values`);
    }
  }

  return scalar(normalized);
}

export function emitProviderSqlQuery(
  queryId: string,
  context: ProviderSqlContext,
  dialect: ProviderSqlDialect,
): string {
  const provider = context.provider ?? context.application.provider;
  if (!provider) throw new ProviderSqlError("Application has no provider expression IR");
  const query = context.application.nodes.find((node) => node.id === queryId);
  if (!query || query.kind !== "query") throw new ProviderSqlError(`Unknown query ${queryId}`);
  const source = context.application.edges.find((edge) => edge.kind === "reads" && edge.from === query.id);
  const tables = allTables(context.relational);
  const table = source ? tables.find((candidate) => candidate.sourceNodeId === source.to) : undefined;
  if (!source || !table) throw new ProviderSqlError(`Query ${query.name} source is outside the selected persistence boundary`);
  const alias = sqlName(query.sourceAlias);
  const aliases = new Map(context.aliases ?? []);
  aliases.set(query.sourceAlias, alias);
  const aliasEntities = new Map<string, string>([[query.sourceAlias, source.to]]);
  const joins: string[] = [];
  const columnName = (owner: RelationalTable, id: string) => owner.columns.find((column) => column.id === id)?.name;
  for (const [index, traversal] of query.traversals.entries()) {
    const parentEntityId = aliasEntities.get(traversal.path.root);
    const property = traversal.path.segments[0];
    const parentAlias = aliases.get(traversal.path.root);
    if (!parentEntityId || !property || !parentAlias) throw new ProviderSqlError(`Query ${query.name} has an invalid traversal root ${traversal.path.root}`);
    const relation = context.application.nodes.find((node) => {
      if (node.kind !== "relation") return false;
      const from = context.application.edges.find((edge) => edge.kind === "relatesFrom" && edge.from === node.id);
      const to = context.application.edges.find((edge) => edge.kind === "relatesTo" && edge.from === node.id);
      return from?.to === parentEntityId && node.property === property || to?.to === parentEntityId && node.inverse === property;
    });
    if (!relation || relation.kind !== "relation") throw new ProviderSqlError(`Query ${query.name} traversal ${traversal.path.root}.${property} has no relation`);
    const from = context.application.edges.find((edge) => edge.kind === "relatesFrom" && edge.from === relation.id)!;
    const to = context.application.edges.find((edge) => edge.kind === "relatesTo" && edge.from === relation.id)!;
    const targetEntityId = from.to === parentEntityId ? to.to : from.to;
    const parentTable = tables.find((candidate) => candidate.sourceNodeId === parentEntityId);
    const targetTable = tables.find((candidate) => candidate.sourceNodeId === targetEntityId);
    if (!parentTable || !targetTable) throw new ProviderSqlError(`Query ${query.name} traversal ${relation.id} is outside the selected persistence boundary`);
    const targetAlias = sqlName(traversal.alias);
    const join = traversal.optional ? "left join" : "join";
    const sourceOwned = parentTable.foreignKeys.find((foreignKey) => foreignKey.sourceNodeId === relation.id && foreignKey.targetTableId === targetTable.id);
    const targetOwned = targetTable.foreignKeys.find((foreignKey) => foreignKey.sourceNodeId === relation.id && foreignKey.targetTableId === parentTable.id);
    if (sourceOwned) {
      const foreignColumn = columnName(parentTable, sourceOwned.columns[0]!);
      if (!foreignColumn) throw new ProviderSqlError(`Traversal ${relation.id} has no source foreign-key column`);
      joins.push(`${join} ${quote(targetTable.name)} as ${quote(targetAlias)} on ${quote(targetAlias)}.${quote("id")} = ${quote(parentAlias)}.${quote(foreignColumn)}`);
    } else if (targetOwned) {
      const foreignColumn = columnName(targetTable, targetOwned.columns[0]!);
      if (!foreignColumn) throw new ProviderSqlError(`Traversal ${relation.id} has no target foreign-key column`);
      joins.push(`${join} ${quote(targetTable.name)} as ${quote(targetAlias)} on ${quote(targetAlias)}.${quote(foreignColumn)} = ${quote(parentAlias)}.${quote("id")}`);
    } else {
      const joinTable = tables.find((candidate) => {
        const keys = candidate.foreignKeys.filter((foreignKey) => foreignKey.sourceNodeId === relation.id);
        return keys.some((foreignKey) => foreignKey.targetTableId === parentTable.id) && keys.some((foreignKey) => foreignKey.targetTableId === targetTable.id);
      });
      if (!joinTable) throw new ProviderSqlError(`Traversal ${relation.id} has no relational join plan`);
      const parentKey = joinTable.foreignKeys.find((foreignKey) => foreignKey.sourceNodeId === relation.id && foreignKey.targetTableId === parentTable.id)!;
      const targetKey = joinTable.foreignKeys.find((foreignKey) => foreignKey.sourceNodeId === relation.id && foreignKey.targetTableId === targetTable.id)!;
      const parentColumn = columnName(joinTable, parentKey.columns[0]!);
      const targetColumn = columnName(joinTable, targetKey.columns[0]!);
      if (!parentColumn || !targetColumn) throw new ProviderSqlError(`Traversal ${relation.id} has incomplete join columns`);
      const joinAlias = sqlName(`traversal_${index}_${relation.id}`);
      joins.push(`${join} ${quote(joinTable.name)} as ${quote(joinAlias)} on ${quote(joinAlias)}.${quote(parentColumn)} = ${quote(parentAlias)}.${quote("id")}`);
      joins.push(`${join} ${quote(targetTable.name)} as ${quote(targetAlias)} on ${quote(targetAlias)}.${quote("id")} = ${quote(joinAlias)}.${quote(targetColumn)}`);
    }
    aliases.set(traversal.alias, targetAlias);
    aliasEntities.set(traversal.alias, targetEntityId);
  }
  const queryContext: ProviderSqlContext = {
    ...context,
    provider,
    aliases,
    parameters: query.parameters.map((parameter) => parameter.name),
  };
  const bindings = provider.expressions.filter((binding) => binding.ownerId === query.id);
  const binding = (location: string) => {
    const found = bindings.find((candidate) => candidate.location === location);
    if (!found) throw new ProviderSqlError(`Query ${query.name} has no provider expression for ${location}`);
    return emitProviderSqlExpression(found.expression, queryContext, dialect);
  };
  const selections = query.selections.length > 0
    ? query.selections.map((selection) => `${binding(`selection.${selection.name}`)} as ${quote(sqlName(selection.name))}`)
    : [`${quote(alias)}.*`];
  const clauses = [
    `select ${selections.join(", ")}`,
    `from ${quote(table.name)} as ${quote(alias)}`,
    ...joins,
  ];
  if (query.predicate) clauses.push(`where ${binding("predicate")}`);
  if (query.groupBy.length > 0) clauses.push(`group by ${query.groupBy.map((_, index) => binding(`groupBy.${index}`)).join(", ")}`);
  if (query.orderBy.length > 0) {
    clauses.push(`order by ${query.orderBy.map((order, index) => `${binding(`orderBy.${index}`)} ${order.direction === "ascending" ? "asc" : "desc"}`).join(", ")}`);
  }
  if (query.cardinality === "one" || query.cardinality === "optionalOne") {
    if (query.pagination.limit) {
      const limit = binding("pagination.limit");
      clauses.push(`limit ${dialect.name === "sqlite"
        ? `max(min(${limit}, 1), 0)`
        : `greatest(least(${limit}, 1), 0)`}`);
    } else {
      clauses.push("limit 1");
    }
  } else if (query.pagination.limit) {
    const limit = binding("pagination.limit");
    clauses.push(`limit ${query.cardinality === "page" && context.pageLookahead ? `(${limit} + 1)` : limit}`);
  }
  else if (query.pagination.offset && dialect.name === "sqlite") clauses.push("limit -1");
  if (query.pagination.offset) clauses.push(`offset ${binding("pagination.offset")}`);
  return `${clauses.join("\n")};`;
}
