import type {
  ApplicationIr,
  Edge,
  Node,
  Expression,
  TypeExpression,
} from "@slopmissle/ir";
import { callableName } from "@slopmissle/ir";
import type {
  RuntimeAssemblyManifest,
  RuntimeCodecDocument,
  RuntimeEntrypointCodec,
  RuntimeJsonSchema,
} from "@slopmissle/runtime";
import { lowerToUi } from "@slopmissle/ui";

type FieldNode = Extract<Node, { kind: "field" }>;
type MutationNode = Extract<Node, { kind: "mutation" }>;
type IdentityNode = Extract<Node, { kind: "identity" }>;
type EventNode = Extract<Node, { kind: "event" }>;

function resolveNamedType(
  valueType: TypeExpression,
  byId: ReadonlyMap<string, Node>,
  seen: ReadonlySet<string> = new Set(),
): TypeExpression | undefined {
  if (valueType.kind !== "named") return valueType;
  if (seen.has(valueType.typeId)) return undefined;
  const target = byId.get(valueType.typeId);
  if (target?.kind !== "type") return undefined;
  return resolveNamedType(
    target.value,
    byId,
    new Set(seen).add(valueType.typeId),
  );
}

function queryRelationTarget(
  entityId: string,
  property: string,
  ir: ApplicationIr,
  byId: ReadonlyMap<string, Node>,
): { entityId: string; required: boolean; many: boolean } | undefined {
  for (const relation of ir.nodes) {
    if (relation.kind !== "relation") continue;
    const source = ir.edges.find(
      (edge) => edge.kind === "relatesFrom" && edge.from === relation.id,
    );
    const target = ir.edges.find(
      (edge) => edge.kind === "relatesTo" && edge.from === relation.id,
    );
    if (source?.to === entityId && target && relation.property === property && byId.get(target.to)?.kind === "entity") {
      return { entityId: target.to, required: relation.required, many: relation.relationType === "oneToMany" || relation.relationType === "manyToMany" };
    }
    if (target?.to === entityId && source && relation.inverse === property && byId.get(source.to)?.kind === "entity") {
      return { entityId: source.to, required: relation.required, many: relation.relationType === "manyToOne" || relation.relationType === "manyToMany" };
    }
  }
  return undefined;
}

function queryFieldType(
  entityId: string,
  fieldName: string,
  ir: ApplicationIr,
  byId: ReadonlyMap<string, Node>,
): TypeExpression | undefined {
  if (fieldName === "id") return { kind: "primitive", name: "string" };
  return ir.edges
    .filter((edge) => edge.kind === "contains" && edge.from === entityId)
    .map((edge) => byId.get(edge.to))
    .find(
      (node): node is FieldNode =>
        node?.kind === "field" && node.name === fieldName,
    )?.valueType;
}

function queryPathType(
  expression: Extract<Expression, { kind: "path" }>,
  query: Extract<Node, { kind: "query" }>,
  ir: ApplicationIr,
  byId: ReadonlyMap<string, Node>,
): TypeExpression | undefined {
  const parameter = query.parameters.find(
    (candidate) => candidate.name === expression.root,
  );
  let current: TypeExpression | undefined = parameter?.valueType;
  if (!current) {
    const source = ir.edges.find(
      (edge) => edge.kind === "reads" && edge.from === query.id,
    );
    if (!source) return undefined;
    const aliases = new Map<string, { entityId: string; optional: boolean }>([
      [query.sourceAlias, { entityId: source.to, optional: false }],
    ]);
    for (const traversal of query.traversals) {
      const sourceAlias = aliases.get(traversal.path.root);
      const property = traversal.path.segments[0];
      if (!sourceAlias || traversal.path.segments.length !== 1 || !property) continue;
      const target = queryRelationTarget(
        sourceAlias.entityId,
        property,
        ir,
        byId,
      );
      if (!target) continue;
      aliases.set(traversal.alias, {
        entityId: target.entityId,
        optional: sourceAlias.optional || traversal.optional || !target.required,
      });
    }
    const alias = aliases.get(expression.root);
    if (!alias) return undefined;
    const reference: TypeExpression = {
      kind: "reference",
      entityId: alias.entityId,
    };
    current = alias.optional
      ? { kind: "optional", value: reference }
      : reference;
  }

  for (const segment of expression.segments) {
    let resolved = resolveNamedType(current, byId);
    if (!resolved) return undefined;
    let inheritedOptional = false;
    if (resolved.kind === "optional") {
      inheritedOptional = true;
      resolved = resolveNamedType(resolved.value, byId);
    }
    if (!resolved) return undefined;

    let next: TypeExpression | undefined;
    if (resolved.kind === "reference") {
      next = queryFieldType(resolved.entityId, segment, ir, byId);
      if (!next) {
        const target = queryRelationTarget(resolved.entityId, segment, ir, byId);
        if (target) {
          const reference: TypeExpression = { kind: "reference", entityId: target.entityId };
          next = target.many ? { kind: "list", item: reference } : reference;
          inheritedOptional = !target.many && (inheritedOptional || !target.required);
        }
      }
    } else if (resolved.kind === "object") {
      next = resolved.fields.find((field) => field.name === segment)?.valueType;
    }
    if (!next) return undefined;
    current = inheritedOptional && resolveNamedType(next, byId)?.kind !== "optional"
      ? { kind: "optional", value: next }
      : next;
  }
  return current;
}

function typeScriptType(
  valueType: TypeExpression,
  byId: ReadonlyMap<string, Node>,
): string {
  switch (valueType.kind) {
    case "primitive":
      switch (valueType.name) {
        case "string":
        case "text":
        case "date":
        case "timestamp":
          return "string";
        case "integer":
        case "decimal":
          return "number";
        case "boolean":
          return "boolean";
      }
    case "literal":
      return JSON.stringify(valueType.value);
    case "named": {
      const target = byId.get(valueType.typeId);
      return target?.kind === "type" ? target.name : "unknown";
    }
    case "optional":
      return `${typeScriptType(valueType.value, byId)} | null`;
    case "list":
      return `Array<${typeScriptType(valueType.item, byId)}>`;
    case "reference": {
      const entity = byId.get(valueType.entityId);
      return entity?.kind === "entity" ? entity.name : "unknown";
    }
    case "object":
      return `{ ${valueType.fields
        .map(
          (field) =>
            `${field.name}: ${typeScriptType(field.valueType, byId)};`,
        )
        .join(" ")} }`;
    case "union":
      return valueType.members
        .map((member) => typeScriptType(member, byId))
        .join(" | ");
  }
}

function runtimeSchemaRef(name: string): RuntimeJsonSchema {
  return { $ref: `#/$defs/${encodeURIComponent(name)}` };
}

function runtimeObjectSchema(
  properties: Record<string, RuntimeJsonSchema>,
  required: string[],
  additionalProperties = false,
): RuntimeJsonSchema {
  return { type: "object", properties, required, additionalProperties };
}

function runtimeSchemaForType(
  valueType: TypeExpression,
  byId: ReadonlyMap<string, Node>,
): RuntimeJsonSchema {
  switch (valueType.kind) {
    case "primitive":
      if (valueType.name === "date") return { type: "string", format: "date" };
      if (valueType.name === "timestamp") return { type: "string", format: "date-time" };
      if (valueType.name === "decimal") return { type: "number" };
      if (valueType.name === "string") return { type: "string" };
      if (valueType.name === "integer") return { type: "integer" };
      return { type: "boolean" };
    case "literal":
      if (valueType.value === null) return { type: "null" };
      if (typeof valueType.value === "string") {
        return { type: "string", enum: [valueType.value] };
      }
      if (typeof valueType.value === "boolean") {
        return { type: "boolean", enum: [valueType.value] };
      }
      return {
        type: Number.isInteger(valueType.value) ? "integer" : "number",
        enum: [valueType.value],
      };
    case "named": {
      const target = byId.get(valueType.typeId);
      return target?.kind === "type"
        ? runtimeSchemaRef(target.name)
        : { type: "unknown" };
    }
    case "optional":
      return { anyOf: [
        runtimeSchemaForType(valueType.value, byId),
        { type: "null" },
      ] };
    case "list":
      return { type: "array", items: runtimeSchemaForType(valueType.item, byId) };
    case "reference": {
      const entity = byId.get(valueType.entityId);
      return entity?.kind === "entity"
        ? runtimeSchemaRef(entity.name)
        : { type: "unknown" };
    }
    case "object":
      return runtimeObjectSchema(
        Object.fromEntries(
          valueType.fields.map((field) => [
            field.name,
            runtimeSchemaForType(field.valueType, byId),
          ]),
        ),
        valueType.fields.map((field) => field.name),
      );
    case "union":
      return {
        anyOf: valueType.members.map((member) =>
          runtimeSchemaForType(member, byId)
        ),
      };
  }
}

function runtimeSchemaForQueryExpression(
  expression: Expression,
  query: Extract<Node, { kind: "query" }>,
  ir: ApplicationIr,
  byId: ReadonlyMap<string, Node>,
): RuntimeJsonSchema {
  if (expression.kind === "literal") {
    if (expression.value === null) return { type: "null" };
    if (typeof expression.value === "number") {
      return { type: Number.isInteger(expression.value) ? "integer" : "number" };
    }
    if (typeof expression.value === "string") return { type: "string" };
    if (typeof expression.value === "boolean") return { type: "boolean" };
    return { type: "unknown" };
  }
  if (expression.kind === "aggregate") {
    return { type: expression.function === "count" ? "integer" : "number" };
  }
  if (expression.kind === "unary") {
    return { type: expression.operator === "not" ? "boolean" : "number" };
  }
  if (expression.kind === "binary") {
    if (expression.operator === "append") {
      return runtimeSchemaForQueryExpression(expression.left, query, ir, byId);
    }
    return {
      type: ["+", "-", "*", "/"].includes(expression.operator)
        ? "number"
        : "boolean",
    };
  }
  if (expression.kind === "call") return { type: "unknown" };
  if (expression.kind === "conditional") {
    return {
      anyOf: [
        runtimeSchemaForQueryExpression(expression.whenTrue, query, ir, byId),
        runtimeSchemaForQueryExpression(expression.whenFalse, query, ir, byId),
      ],
    };
  }
  if (expression.kind === "object") {
    return runtimeObjectSchema(
      Object.fromEntries(
        expression.fields.map((field) => [
          field.name,
          runtimeSchemaForQueryExpression(field.value, query, ir, byId),
        ]),
      ),
      expression.fields.map((field) => field.name),
    );
  }
  if (expression.kind === "list") {
    return {
      type: "array",
      items: expression.items[0]
        ? runtimeSchemaForQueryExpression(expression.items[0], query, ir, byId)
        : { type: "unknown" },
    };
  }
  const valueType = queryPathType(expression, query, ir, byId);
  return valueType
    ? runtimeSchemaForType(valueType, byId)
    : { type: "unknown" };
}

export function createRuntimeCodecDocument(
  ir: ApplicationIr,
  manifest: RuntimeAssemblyManifest,
): RuntimeCodecDocument {
  const byId = new Map(ir.nodes.map((node) => [node.id, node]));
  const definitions: Record<string, RuntimeJsonSchema> = {
    Principal: runtimeObjectSchema(
      {
        id: { type: "string" },
        roles: { type: "array", items: { type: "string" } },
        memberships: {
          type: "array",
          items: runtimeObjectSchema(
            { role: { type: "string" }, resourceId: { type: "string" } },
            ["role", "resourceId"],
          ),
        },
      },
      ["id", "roles"],
      true,
    ),
  };
  const fieldsFor = (entityId: string): FieldNode[] =>
    ir.edges
      .filter((edge) => edge.kind === "contains" && edge.from === entityId)
      .map((edge) => byId.get(edge.to))
      .filter((node): node is FieldNode => node?.kind === "field");

  for (const type of ir.nodes.filter((node) => node.kind === "type")) {
    definitions[type.name] = runtimeSchemaForType(type.value, byId);
  }
  for (const entity of ir.nodes.filter((node) => node.kind === "entity")) {
    const fields = fieldsFor(entity.id);
    const properties: Record<string, RuntimeJsonSchema> = { id: { type: "string" }, createdAt: { type: "string", format: "date-time" }, updatedAt: { type: "string", format: "date-time" } };
    const required = ["id", "createdAt", "updatedAt"];
    for (const field of fields) {
      properties[field.name] = runtimeSchemaForType(field.valueType, byId);
      if (field.required) required.push(field.name);
    }
    for (const relation of ir.nodes.filter((node) => node.kind === "relation")) {
      const source = ir.edges.find(
        (edge) => edge.kind === "relatesFrom" && edge.from === relation.id,
      );
      const targetEdge = ir.edges.find(
        (edge) => edge.kind === "relatesTo" && edge.from === relation.id,
      );
      const target = targetEdge ? byId.get(targetEdge.to) : undefined;
      if (source?.to === entity.id) {
        const schema = target?.kind === "entity" ? runtimeSchemaRef(target.name) : { type: "unknown" as const };
        properties[relation.property] = relation.relationType === "oneToMany" || relation.relationType === "manyToMany" ? { type: "array", items: schema } : schema;
        if (relation.required) required.push(relation.property);
      } else if (targetEdge?.to === entity.id) {
        const sourceEntity = source ? byId.get(source.to) : undefined;
        const schema = sourceEntity?.kind === "entity" ? runtimeSchemaRef(sourceEntity.name) : { type: "unknown" as const };
        properties[relation.inverse] = relation.relationType === "manyToOne" || relation.relationType === "manyToMany" ? { type: "array", items: schema } : schema;
      }
    }
    definitions[entity.name] = runtimeObjectSchema(properties, required);
  }
  for (const event of ir.nodes.filter((node) => node.kind === "event")) {
    definitions[`${event.name}Event`] = runtimeObjectSchema(
      Object.fromEntries(
        event.fields.map((field) => [
          field.name,
          runtimeSchemaForType(field.valueType, byId),
        ]),
      ),
      event.fields.filter((field) => field.required).map((field) => field.name),
    );
  }

  for (const query of ir.nodes.filter((node) => node.kind === "query")) {
    const parametersName = `${query.name}Parameters`;
    definitions[parametersName] = runtimeObjectSchema(
      Object.fromEntries(
        query.parameters.map((parameter) => [
          parameter.name,
          runtimeSchemaForType(parameter.valueType, byId),
        ]),
      ),
      query.parameters
        .filter((parameter) => parameter.defaultValue === undefined)
        .map((parameter) => parameter.name),
    );
    const itemName = `${query.name}Item`;
    const itemSchema = query.resultType
      ? runtimeSchemaForType(query.resultType, byId)
      : runtimeObjectSchema(
          Object.fromEntries(
            query.selections.map((selection) => [
              selection.name,
              runtimeSchemaForQueryExpression(
                selection.expression,
                query,
                ir,
                byId,
              ),
            ]),
          ),
          query.selections.map((selection) => selection.name),
        );
    if (!query.resultType) definitions[itemName] = itemSchema;
    const item = query.resultType ? itemSchema : runtimeSchemaRef(itemName);
    definitions[`${query.name}Result`] = query.cardinality === "one"
      ? item
      : query.cardinality === "optionalOne"
        ? { anyOf: [item, { type: "null" }] }
        : query.cardinality === "many"
          ? { type: "array", items: item }
          : runtimeObjectSchema(
              {
                items: { type: "array", items: item },
                pageInfo: runtimeObjectSchema(
                  {
                    limit: { type: "integer" },
                    offset: { type: "integer" },
                    hasMore: { type: "boolean" },
                  },
                  ["limit", "offset", "hasMore"],
                ),
              },
              ["items", "pageInfo"],
            );
  }

  for (const mutation of ir.nodes.filter((node) => node.kind === "mutation")) {
    definitions[`${mutation.name}Input`] = runtimeObjectSchema(
      Object.fromEntries(
        mutation.inputs.map((input) => [
          input.name,
          runtimeSchemaForType(input.valueType, byId),
        ]),
      ),
      mutation.inputs.filter((input) => input.required).map((input) => input.name),
    );
    if (mutation.resultType) {
      definitions[`${mutation.name}Result`] = runtimeSchemaForType(
        mutation.resultType,
        byId,
      );
    }
  }

  const protectedNode = (id: string): boolean =>
    ir.edges.some((edge) => edge.kind === "requires" && edge.from === id) ||
    ir.authorization.operations.some((operation) => operation.operationId === id);
  const entrypoints = ir.nodes.flatMap<RuntimeEntrypointCodec>(
    (node): RuntimeEntrypointCodec[] => {
    if (node.kind === "query") {
      const authenticated = protectedNode(node.id);
      return [{
        kind: "query" as const,
        name: node.name,
        authenticated,
        input: runtimeSchemaRef(`${node.name}Parameters`),
        ...(authenticated ? { principal: runtimeSchemaRef("Principal") } : {}),
        result: runtimeSchemaRef(`${node.name}Result`),
      }];
    }
    if (node.kind === "action") {
      const invocation = ir.edges.find(
        (edge) => edge.kind === "invokes" && edge.from === node.id,
      );
      const mutation = invocation ? byId.get(invocation.to) : undefined;
      if (mutation?.kind !== "mutation") return [];
      const authenticated = protectedNode(mutation.id);
      return [{
        kind: "action" as const,
        name: node.name,
        authenticated,
        input: runtimeSchemaRef(`${mutation.name}Input`),
        ...(authenticated ? { principal: runtimeSchemaRef("Principal") } : {}),
        ...(mutation.resultType
          ? { result: runtimeSchemaRef(`${mutation.name}Result`) }
          : {}),
      }];
    }
    if (node.kind === "job") {
      const workflowIds = ir.edges
        .filter((edge) => edge.kind === "schedules" && edge.to === node.id)
        .map((edge) => edge.from);
      const eventSchemas = ir.edges
        .filter(
          (edge) => edge.kind === "triggeredBy" && workflowIds.includes(edge.from),
        )
        .map((edge) => byId.get(edge.to))
        .filter((event): event is EventNode => event?.kind === "event")
        .map((event) => runtimeSchemaRef(`${event.name}Event`));
      const unique = eventSchemas.filter(
        (schema, index, all) =>
          all.findIndex((candidate) => JSON.stringify(candidate) === JSON.stringify(schema)) === index,
      );
      return [{
        kind: "job" as const,
        name: node.name,
        authenticated: false,
        input: unique.length === 0
          ? { type: "unknown" as const }
          : unique.length === 1
            ? unique[0]!
            : { anyOf: unique },
      }];
    }
      return [];
    },
  );
  return {
    schemaVersion: 1,
    target: manifest.target.name,
    definitions,
    entrypoints,
  };
}

function queryExpressionTypeScript(
  expression: Expression,
  query: Extract<Node, { kind: "query" }>,
  ir: ApplicationIr,
  byId: ReadonlyMap<string, Node>,
): string {
  if (expression.kind === "literal") {
    if (expression.value === null) return "null";
    return typeof expression.value === "number"
      ? "number"
      : typeof expression.value;
  }
  if (expression.kind === "aggregate") return "number";
  if (expression.kind === "unary") {
    return expression.operator === "not" ? "boolean" : "number";
  }
  if (expression.kind === "binary") {
    if (expression.operator === "append") {
      return queryExpressionTypeScript(expression.left, query, ir, byId);
    }
    return ["+", "-", "*", "/"].includes(expression.operator)
      ? "number"
      : "boolean";
  }
  if (expression.kind === "call") return "unknown";
  if (expression.kind === "conditional") {
    const whenTrue = queryExpressionTypeScript(expression.whenTrue, query, ir, byId);
    const whenFalse = queryExpressionTypeScript(expression.whenFalse, query, ir, byId);
    return whenTrue === whenFalse ? whenTrue : `${whenTrue} | ${whenFalse}`;
  }
  if (expression.kind === "object") {
    return `{ ${expression.fields
      .map(
        (field) =>
          `${field.name}: ${queryExpressionTypeScript(field.value, query, ir, byId)};`,
      )
      .join(" ")} }`;
  }
  if (expression.kind === "list") {
    const item = expression.items[0];
    return `Array<${item ? queryExpressionTypeScript(item, query, ir, byId) : "unknown"}>`;
  }
  const valueType = queryPathType(expression, query, ir, byId);
  return valueType
    ? typeScriptType(valueType, byId)
    : "unknown";
}

function expressionIsVector(
  expression: Expression,
  vectorRoots: ReadonlySet<string>,
): boolean {
  switch (expression.kind) {
    case "path":
      return vectorRoots.has(expression.root) && expression.segments[0] !== "count";
    case "binary":
      return ["+", "-", "*", "/"].includes(expression.operator) &&
        (expressionIsVector(expression.left, vectorRoots) ||
          expressionIsVector(expression.right, vectorRoots));
    case "unary":
      return expressionIsVector(expression.operand, vectorRoots);
    case "conditional":
      return expressionIsVector(expression.whenTrue, vectorRoots) ||
        expressionIsVector(expression.whenFalse, vectorRoots);
    case "list":
      return true;
    case "aggregate":
    case "call":
    case "literal":
    case "object":
      return false;
  }
}

function emitExpression(
  expression: Expression,
  inputNames: ReadonlySet<string>,
  directParameters = false,
  vectorRoots: ReadonlySet<string> = new Set(),
): string {
  switch (expression.kind) {
    case "literal":
      return JSON.stringify(expression.value);
    case "path": {
      if (expression.root === "session" && expression.segments[0] === "user") {
        return ["principal", ...expression.segments.slice(1)].join(".");
      }
      const root = inputNames.has(expression.root) && !directParameters
        ? `input.${expression.root}`
        : expression.root;
      if (vectorRoots.has(expression.root)) {
        if (expression.segments[0] === "count") return `${root}.length`;
        if (expression.segments.length === 0) return root;
        return `${root}.map(($item) => ${["$item", ...expression.segments].join(".")})`;
      }
      const segments = expression.segments.map((segment) =>
        segment === "count" ? "length" : segment,
      );
      return [root, ...segments].join(".");
    }
    case "binary": {
      const left = emitExpression(expression.left, inputNames, directParameters, vectorRoots);
      const right = emitExpression(expression.right, inputNames, directParameters, vectorRoots);
      if (expression.operator === "contains") return `${left}.includes(${right})`;
      if (expression.operator === "has") return `Object.hasOwn(${left}, ${right})`;
      if (expression.operator === "append") {
        return `(($left: any, $right: any) => Array.isArray($left) ? [...$left, ...(Array.isArray($right) ? $right : [$right])] : String($left) + String($right))(${left}, ${right})`;
      }
      const operator =
        expression.operator === "or"
          ? "||"
          : expression.operator === "and"
            ? "&&"
            : expression.operator === "=="
              ? "==="
              : expression.operator === "!="
                ? "!=="
                : expression.operator;
      if (
        ["+", "-", "*", "/"].includes(expression.operator) &&
        expressionIsVector(expression, vectorRoots)
      ) {
        return `slopmissleAppVectorBinary(${left}, ${right}, ($left, $right) => $left ${operator} $right)`;
      }
      return `(${left} ${operator} ${right})`;
    }
    case "unary": {
      const operand = emitExpression(expression.operand, inputNames, directParameters, vectorRoots);
      if (expressionIsVector(expression.operand, vectorRoots)) {
        return `${operand}.map(($value) => ${expression.operator === "not" ? "!" : "-"}$value)`;
      }
      return `${expression.operator === "not" ? "!" : "-"}${operand}`;
    }
    case "aggregate": {
      const operand = emitExpression(expression.operand, inputNames, directParameters, vectorRoots);
      if (expression.function === "count") return `${operand}.length`;
      if (expressionIsVector(expression.operand, vectorRoots)) {
        return `slopmissleAppVectorAggregate(${JSON.stringify(expression.function)}, ${operand})`;
      }
      return `runtime.aggregate(${JSON.stringify(expression.function)}, ${operand})`;
    }
    case "call":
      if (expression.callee.kind === "builtinFunction" && expression.callee.name === "now" && expression.arguments.length === 0) {
        return "new Date().toISOString()";
      }
      if (expression.callee.kind === "builtinFunction") {
        // Same rules as evaluateBuiltinFunction: UTC, whole units, null in null out.
        const args = expression.arguments.map((argument) => emitExpression(argument, inputNames, directParameters, vectorRoots));
        const at = (value: string) => `Date.parse(String(${value}))`;
        const guard = (body: string) => `(${args.map((arg) => `${arg} == null`).join(" || ")} ? null : ${body})`;
        switch (expression.callee.name) {
          case "minutesBetween": return guard(`Math.trunc((${at(args[1]!)} - ${at(args[0]!)}) / 60000)`);
          case "daysBetween": return guard(`Math.trunc((${at(args[1]!)} - ${at(args[0]!)}) / 86400000)`);
          case "startOfDay": return guard(`new Date(Math.floor(${at(args[0]!)} / 86400000) * 86400000).toISOString()`);
          case "addDays": return guard(`new Date(${at(args[0]!)} + Number(${args[1]}) * 86400000).toISOString()`);
          case "addMinutes": return guard(`new Date(${at(args[0]!)} + Number(${args[1]}) * 60000).toISOString()`);
        }
      }
      return `${callableName(expression.callee)}(${expression.arguments
        .map((argument) => emitExpression(argument, inputNames, directParameters, vectorRoots))
        .join(", ")})`;
    case "conditional":
      return `(${emitExpression(expression.condition, inputNames, directParameters, vectorRoots)} ? ${emitExpression(expression.whenTrue, inputNames, directParameters, vectorRoots)} : ${emitExpression(expression.whenFalse, inputNames, directParameters, vectorRoots)})`;
    case "object":
      return `{ ${expression.fields
        .map(
          (field) =>
            `${JSON.stringify(field.name)}: ${emitExpression(field.value, inputNames, directParameters, vectorRoots)}`,
        )
        .join(", ")} }`;
    case "list":
      return `[${expression.items
        .map((item) => emitExpression(item, inputNames, directParameters, vectorRoots))
        .join(", ")}]`;
  }
}

function camelCase(value: string): string {
  return value.charAt(0).toLowerCase() + value.slice(1);
}

function descriptorName(value: string, suffix: string): string {
  return camelCase(
    value.toLowerCase().endsWith(suffix.toLowerCase())
      ? value
      : `${value}${suffix}`,
  );
}

function indent(value: string, spaces: number): string {
  const prefix = " ".repeat(spaces);
  return value
    .split("\n")
    .map((line) => (line.length > 0 ? `${prefix}${line}` : ""))
    .join("\n");
}

function assignmentEdges(ir: ApplicationIr, mutation: MutationNode) {
  return ir.edges.filter(
    (edge): edge is Extract<Edge, { kind: "assigns" }> =>
      edge.kind === "assigns" && edge.from === mutation.id,
  );
}

function emissionEdges(ir: ApplicationIr, mutation: MutationNode) {
  return ir.edges.filter(
    (edge): edge is Extract<Edge, { kind: "emits" }> =>
      edge.kind === "emits" && edge.from === mutation.id,
  );
}

export function emitTypeScript(ir: ApplicationIr): string {
  const byId = new Map(ir.nodes.map((node) => [node.id, node]));
  const fieldsFor = (entityId: string): FieldNode[] =>
    ir.edges
      .filter((edge) => edge.kind === "contains" && edge.from === entityId)
      .map((edge) => byId.get(edge.to))
      .filter((node): node is FieldNode => node?.kind === "field");
  const requiredCapabilities = (mutationId: string) =>
    ir.edges
      .filter(
        (edge) => edge.kind === "requires" && edge.from === mutationId,
      )
      .map((edge) => byId.get(edge.to))
      .filter((node) => node?.kind === "capability");
  const resourceAuthorizationFor = (operationId: string) =>
    ir.authorization.operations.find((operation) => operation.operationId === operationId);
  const permissionNameFor = (permissionId: string) =>
    ir.authorization.permissions.find((permission) => permission.id === permissionId)?.name ?? permissionId;
  const relationshipFieldFor = (relationshipId: string) => {
    const relationship = ir.authorization.relationships.find((candidate) => candidate.id === relationshipId);
    const field = relationship ? byId.get(relationship.fieldId) : undefined;
    return field?.kind === "field" ? field.name : undefined;
  };
  const relatedAuthorizationLoads = (permissionId: string, root: string) => {
    const loads: Array<{
      relationshipId: string;
      variable: string;
      entity: string;
      key: string;
    }> = [];
    const visit = (currentPermissionId: string, currentRoot: string, trail: ReadonlySet<string>) => {
      if (trail.has(currentPermissionId)) return;
      const permission = ir.authorization.permissions.find(
        (candidate) => candidate.id === currentPermissionId,
      );
      if (!permission) return;
      const nextTrail = new Set(trail);
      nextTrail.add(currentPermissionId);
      for (const rule of [...permission.allows, ...permission.denies]) {
        if (rule.kind === "permission") {
          visit(rule.permissionId, currentRoot, nextTrail);
        }
        if (rule.kind !== "relatedPermission") continue;
        const relationship = ir.authorization.relationships.find(
          (candidate) => candidate.id === rule.relationshipId,
        );
        if (!relationship || relationship.subject.kind !== "resource") continue;
        const existing = loads.find(
          (load) => load.relationshipId === relationship.id && load.key === `${currentRoot}[${JSON.stringify(relationship.fieldName)}]`,
        );
        const variable = existing?.variable ?? `authorizationRelatedResource${loads.length}`;
        if (!existing) {
          loads.push({
            relationshipId: relationship.id,
            variable,
            entity: byId.get(relationship.subject.entityId)?.name ?? relationship.subject.entityId,
            key: `${currentRoot}[${JSON.stringify(relationship.fieldName)}]`,
          });
        }
        visit(rule.permissionId, variable, nextTrail);
      }
    };
    visit(permissionId, root, new Set());
    return loads;
  };
  const emitResourceAuthorizationGuard = (
    authorization: NonNullable<ReturnType<typeof resourceAuthorizationFor>>,
    entityName: string,
    keyExpression: string,
  ): string => {
    const loads = relatedAuthorizationLoads(
      authorization.permissionId,
      "authorizationResource",
    );
    const loadCode = loads.map((load) =>
      `const ${load.variable} = await runtime.loadAuthorizationResource(${JSON.stringify(load.entity)}, ${load.key});`
    );
    const relatedResources = loads.length
      ? `{ relatedResources: { ${loads.map((load) => `${JSON.stringify(load.relationshipId)}: ${load.variable}`).join(", ")} } }`
      : "undefined";
    return [
      `const authorizationResource = await runtime.loadAuthorizationResource(${JSON.stringify(entityName)}, ${keyExpression});`,
      ...loadCode,
      `await runtime.authorizeResource(principal, ${JSON.stringify(permissionNameFor(authorization.permissionId))}, authorizationResource, ${relatedResources});`,
    ].join("\n");
  };
  const auditPolicyFor = (mutationId: string) => {
    const edge = ir.edges.find(
      (candidate) => candidate.kind === "audits" && candidate.to === mutationId,
    );
    const policy = edge ? byId.get(edge.from) : undefined;
    return policy?.kind === "audit" ? policy : undefined;
  };
  const emitAuditedMutation = (
    policy: Extract<Node, { kind: "audit" }>,
    mutationName: string,
    subjectType: string,
    authorizationCode: string,
    mutationCode: string,
    transactionScope: string,
  ): string => `  return runtime.transaction(${JSON.stringify(transactionScope)}, async () => runtime.audit(
    {
      policy: ${JSON.stringify(policy.name)},
      action: ${JSON.stringify(mutationName)},
      actorId: principal.id,
      subjectType: ${JSON.stringify(subjectType)},
      subjectId: String(input.${policy.subjectInput}),
      input: input as unknown as Readonly<Record<string, unknown>>,
    },
    async () => {
${indent(authorizationCode, 6)}
    },
    async () => {
${indent(mutationCode, 6)}
    },
  ));`;

  const typeBlocks = ir.nodes
    .filter((node) => node.kind === "type")
    .map(
      (type) =>
        `export type ${type.name} = ${typeScriptType(type.value, byId)};`,
    );
  const featureFlags = ir.nodes.filter((node) => node.kind === "featureFlag");
  const featureFlagBlocks = featureFlags.length === 0 ? [] : [
    `export interface ApplicationFeatureFlags {\n${featureFlags.map((flag) => `  ${JSON.stringify(flag.name)}: ${flag.valueKind === "boolean" ? "boolean" : flag.valueKind === "integer" ? "number" : "string"};`).join("\n")}\n}`,
    `export const applicationFeatureFlags = ${JSON.stringify(featureFlags.map((flag) => ({
      id: flag.id, name: flag.name, valueKind: flag.valueKind, defaultValue: flag.defaultValue,
      environments: flag.environments, rolloutPercentage: flag.rolloutPercentage,
      targeting: flag.targeting, whenUnavailable: flag.whenUnavailable,
    })), null, 2)} as const;`,
  ];

  const identityBlocks = ir.nodes
    .filter((node): node is IdentityNode => node.kind === "identity")
    .map((identity) => {
      const claims = identity.claims
        .filter((claim) => claim.name !== "roles")
        .map(
          (claim) =>
            `  ${claim.name}: ${typeScriptType(claim.valueType, byId)}${claim.many ? "[]" : ""};`,
        )
        .join("\n");
      return claims
        ? `export interface ${identity.name}Principal extends Principal {\n${claims}\n}`
        : `export interface ${identity.name}Principal extends Principal {}`;
    });

  const capabilityBlocks = ir.nodes
    .filter((node) => node.kind === "capability")
    .map(
      (capability) =>
        `export const ${camelCase(capability.name)}Capability = ${JSON.stringify(capability.name)} as const;`,
    );

  const roleBlocks = ir.nodes
    .filter((node) => node.kind === "role")
    .map((role) => {
      const capabilities = ir.edges
        .filter((edge) => edge.kind === "grants" && edge.from === role.id)
        .map((edge) => byId.get(edge.to)?.name)
        .filter((name): name is string => Boolean(name));
      return `export const ${camelCase(role.name)}Role = {\n  name: ${JSON.stringify(role.name)},\n  capabilities: ${JSON.stringify(capabilities)},\n} as const;`;
    });

  const policyBlocks = ir.nodes
    .filter((node) => node.kind === "policy")
    .map((policy) => {
      const principalEdge = ir.edges.find(
        (edge) => edge.kind === "appliesTo" && edge.from === policy.id,
      );
      const roleEdge = ir.edges.find(
        (edge) => edge.kind === "requiresRole" && edge.from === policy.id,
      );
      const principal = principalEdge ? byId.get(principalEdge.to) : undefined;
      const role = roleEdge ? byId.get(roleEdge.to) : undefined;
      if (!principal || principal.kind !== "identity" || !role || role.kind !== "role") {
        return "";
      }
      return `export function can${policy.name}(\n  principal: ${principal.name}Principal,\n): boolean {\n  return principal.roles.includes(${JSON.stringify(role.name)});\n}`;
    })
    .filter(Boolean);

  const authorizationManifestBlock = `export const applicationAuthorization = ${JSON.stringify(ir.authorization, null, 2)} as const;`;
  const authenticationManifestBlock = ir.authentication === null
    ? "export const applicationAuthentication = null;"
    : `export const applicationAuthentication = ${JSON.stringify(ir.authentication, null, 2)} as const;`;
  const assetDefinitions = ir.nodes.filter((node) => node.kind === "asset");
  const assetStores = ir.nodes.filter((node) => node.kind === "blobStore");
  const assetBindings = ir.edges.flatMap((edge) => edge.kind === "storesAsset"
    ? [{ storeId: edge.from, assetId: edge.to }]
    : []);
  const assetManifestBlock = `export const applicationAssets = ${JSON.stringify(assetDefinitions, null, 2)} as const;\nexport const applicationBlobStores = ${JSON.stringify(assetStores, null, 2)} as const;\nexport const applicationAssetManifest = ${JSON.stringify({ definitions: assetDefinitions, stores: assetStores, bindings: assetBindings }, null, 2)} as const;`;
  const assetContractBlock = `export type ApplicationAssetName = ${ir.nodes.filter((node) => node.kind === "asset").map((node) => JSON.stringify(node.name)).join(" | ") || "never"};`;
  const queryCaches = ir.nodes
    .filter((node) => node.kind === "queryCache")
    .map((cache) => {
      const queryEdge = ir.edges.find(
        (edge) => edge.kind === "cachesQuery" && edge.from === cache.id,
      );
      const query = queryEdge ? byId.get(queryEdge.to) : undefined;
      return {
        ...cache,
        queryId: query?.id ?? "",
        queryName: query?.name ?? "",
        invalidationEvents: ir.edges
          .filter((edge) => edge.kind === "invalidatedBy" && edge.from === cache.id)
          .map((edge) => byId.get(edge.to)?.name)
          .filter((name): name is string => Boolean(name)),
      };
    });
  const queryCacheManifestBlock = `export const applicationQueryCacheManifest = ${JSON.stringify({ caches: queryCaches }, null, 2)} as const;`;
  const keyValueStores = ir.nodes.filter((node) => node.kind === "keyValueStore");
  const rateLimits = ir.nodes
    .filter((node) => node.kind === "rateLimit")
    .map((limit) => {
      const targetEdge = ir.edges.find(
        (edge) => edge.kind === "limits" && edge.from === limit.id,
      );
      return {
        ...limit,
        targetId: targetEdge?.to ?? "",
        targetName: targetEdge ? byId.get(targetEdge.to)?.name ?? "" : "",
      };
    });
  const idempotencyPolicies = ir.nodes
    .filter((node) => node.kind === "idempotencyPolicy")
    .map((policy) => {
      const targetEdge = ir.edges.find(
        (edge) => edge.kind === "governsIdempotency" && edge.from === policy.id,
      );
      return {
        ...policy,
        targetId: targetEdge?.to ?? "",
        targetName: targetEdge ? byId.get(targetEdge.to)?.name ?? "" : "",
      };
    });
  const webhooks = ir.nodes
    .filter((node) => node.kind === "webhook")
    .map((webhook) => ({
      ...webhook,
      events: ir.edges
        .filter((edge) => edge.kind === "webhookEvent" && edge.from === webhook.id)
        .map((edge) => byId.get(edge.to)?.name)
        .filter((name): name is string => Boolean(name)),
    }));
  const audits = ir.nodes
    .filter((node) => node.kind === "audit")
    .map((audit) => ({
      ...audit,
      mutations: ir.edges
        .filter((edge) => edge.kind === "audits" && edge.from === audit.id)
        .map((edge) => byId.get(edge.to)?.name)
        .filter((name): name is string => Boolean(name)),
    }));
  const searchIndexes = ir.nodes
    .filter((node) => node.kind === "searchIndex")
    .map((index) => {
      const sourceEdge = ir.edges.find(
        (edge) => edge.kind === "indexesEntity" && edge.from === index.id,
      );
      return {
        ...index,
        source: sourceEdge ? byId.get(sourceEdge.to)?.name ?? "" : "",
        refreshEvents: ir.edges
          .filter((edge) => edge.kind === "refreshesSearchIndex" && edge.from === index.id)
          .map((edge) => byId.get(edge.to)?.name)
          .filter((name): name is string => Boolean(name)),
      };
    });
  const vectorIndexes = ir.nodes
    .filter((node) => node.kind === "vectorIndex")
    .map((index) => {
      const sourceEdge = ir.edges.find(
        (edge) => edge.kind === "indexesVectorEntity" && edge.from === index.id,
      );
      return {
        ...index,
        source: sourceEdge ? byId.get(sourceEdge.to)?.name ?? "" : "",
        refreshEvents: ir.edges
          .filter((edge) => edge.kind === "refreshesVectorIndex" && edge.from === index.id)
          .map((edge) => byId.get(edge.to)?.name)
          .filter((name): name is string => Boolean(name)),
      };
    });
  const keyValueManifestBlock = `export const applicationKeyValueStores = ${JSON.stringify(keyValueStores, null, 2)} as const;\nexport const applicationRateLimits = ${JSON.stringify(rateLimits, null, 2)} as const;\nexport const applicationIdempotencyPolicies = ${JSON.stringify(idempotencyPolicies, null, 2)} as const;\nexport const applicationWebhooks = ${JSON.stringify(webhooks, null, 2)} as const;\nexport const applicationAudits = ${JSON.stringify(audits, null, 2)} as const;\nexport const applicationSearchIndexes = ${JSON.stringify(searchIndexes, null, 2)} as const;\nexport const applicationVectorIndexes = ${JSON.stringify(vectorIndexes, null, 2)} as const;`;
  const advancedNodes = <TKind extends Node["kind"]>(...kinds: TKind[]) =>
    ir.nodes.filter((node): node is Extract<Node, { kind: TKind }> => kinds.includes(node.kind as TKind));
  const agents = advancedNodes("agent");
  const advancedManifestBlock = [
    `export type ApplicationAgentName = ${agents.map((agent) => JSON.stringify(agent.name)).join(" | ") || "never"};`,
    `export const applicationAgents = ${JSON.stringify(agents, null, 2)} as const;`,
    `export const applicationAgentHandoffs = ${JSON.stringify(advancedNodes("handoff"), null, 2)} as const;`,
    `export const applicationProcesses = ${JSON.stringify(advancedNodes("process"), null, 2)} as const;`,
    `export const applicationConsistencyPolicies = ${JSON.stringify(advancedNodes("consistency"), null, 2)} as const;`,
    `export const applicationSagas = ${JSON.stringify(advancedNodes("saga"), null, 2)} as const;`,
    `export const applicationEvolution = ${JSON.stringify([...advancedNodes("migration"), ...advancedNodes("deprecation")], null, 2)} as const;`,
    `export const applicationSyncPolicies = ${JSON.stringify(advancedNodes("sync"), null, 2)} as const;`,
    `export const applicationCollaborationPolicies = ${JSON.stringify(advancedNodes("collaboration"), null, 2)} as const;`,
    `export const applicationSpecifications = ${JSON.stringify([...advancedNodes("spec"), ...advancedNodes("semanticTest"), ...advancedNodes("property")], null, 2)} as const;`,
    `export const applicationObservability = ${JSON.stringify(advancedNodes("observe"), null, 2)} as const;`,
    `export const applicationPerformanceBudgets = ${JSON.stringify(advancedNodes("performanceBudget"), null, 2)} as const;`,
    `export const applicationDataGovernance = ${JSON.stringify([...advancedNodes("classification"), ...advancedNodes("consent")], null, 2)} as const;`,
  ].join("\n");
  const authenticationContractBlock = ir.authentication
    ? `export type AuthenticationProviderName = ${ir.authentication.providers.map((provider) => JSON.stringify(provider.name)).join(" | ")};\nexport type PasswordAuthenticationProviderName = ${ir.authentication.providers.filter((provider) => provider.kind === "password").map((provider) => JSON.stringify(provider.name)).join(" | ") || "never"};\nexport type OidcAuthenticationProviderName = ${ir.authentication.providers.filter((provider) => provider.kind === "oidc").map((provider) => JSON.stringify(provider.name)).join(" | ") || "never"};\nexport interface AuthenticationSession {\n  principal: Principal;\n  token?: string;\n}`
    : "export type AuthenticationProviderName = never;\nexport type PasswordAuthenticationProviderName = never;\nexport type OidcAuthenticationProviderName = never;";
  const principalMembershipBlock = `export interface Principal {\n  memberships?: Array<{ role: string; resourceId: string }>;\n}`;

  const sessionStateBlocks = ir.nodes
    .filter((node) => node.kind === "sessionState")
    .map((session) => {
      const identityEdge = ir.edges.find(
        (edge) => edge.kind === "represents" && edge.from === session.id,
      );
      const identity = identityEdge ? byId.get(identityEdge.to) : undefined;
      const roles = ir.edges
        .filter(
          (edge) => edge.kind === "holdsRole" && edge.from === session.id,
        )
        .map((edge) => byId.get(edge.to)?.name)
        .filter((name): name is string => Boolean(name));
      const capabilities = ir.edges
        .filter(
          (edge) => edge.kind === "provides" && edge.from === session.id,
        )
        .map((edge) => byId.get(edge.to)?.name)
        .filter((name): name is string => Boolean(name));
      const roleType =
        roles.map((role) => JSON.stringify(role)).join(" | ") || "never";
      const capabilityType =
        capabilities
          .map((capability) => JSON.stringify(capability))
          .join(" | ") || "never";
      const principalType =
        identity?.kind === "identity"
          ? `${identity.name}Principal`
          : "Principal";
      return `export type ${session.name}Role = ${roleType};\nexport type ${session.name}Capability = ${capabilityType};\n\nexport interface ${session.name}State {\n  principal: ${principalType};\n  roles: ${session.name}Role[];\n  capabilities: ${session.name}Capability[];\n}\n\nexport const ${descriptorName(session.name, "State")} = {\n  mode: ${JSON.stringify(session.mode)},\n  identity: ${JSON.stringify(identity?.name ?? "")},\n  roles: ${JSON.stringify(roles)},\n  capabilities: ${JSON.stringify(capabilities)},\n} as const;`;
    });

  const eventBlocks = ir.nodes
    .filter((node): node is EventNode => node.kind === "event")
    .map((event) => {
      const fields = event.fields
        .map(
          (field) =>
            `  ${field.name}${field.required ? "" : "?"}: ${typeScriptType(field.valueType, byId)};`,
        )
        .join("\n");
      return `export interface ${event.name}Event {\n${fields}\n}`;
    });

  const effectBlocks = ir.nodes
    .filter((node) => node.kind === "effect")
    .map((effect) => {
      const handles = ir.edges.find(
        (edge) => edge.kind === "handles" && edge.from === effect.id,
      );
      const event = handles ? byId.get(handles.to) : undefined;
      return `export const ${camelCase(effect.name)}Effect = {\n  event: ${JSON.stringify(event?.name ?? "")},\n  handler: ${JSON.stringify(effect.handlerId ? (byId.get(effect.handlerId)?.name ?? effect.handlerId) : effect.handler ?? "")},\n} as const;`;
    });

  const jobBlocks = ir.nodes
    .filter((node) => node.kind === "job")
    .map((job) => {
      const calls = ir.edges
        .filter(
          (edge): edge is Extract<Edge, { kind: "calls" }> =>
            edge.kind === "calls" && edge.from === job.id,
        )
        .map((edge) => ({
          integration: byId.get(edge.to)?.name ?? "",
          operation: edge.operation,
          ...(edge.arguments ? { arguments: edge.arguments } : {}),
        }));
      return `export const ${camelCase(job.name)}Job = {\n  execution: ${JSON.stringify(job.execution)},\n  handler: ${JSON.stringify(job.handlerId ? (byId.get(job.handlerId)?.name ?? job.handlerId) : job.handler ?? "")},\n  calls: ${JSON.stringify(calls)},\n  retry: { retries: ${job.retry.retries}, backoff: ${JSON.stringify(job.retry.backoff)} },\n} as const;`;
    });

  const externHandlerBlocks = ir.nodes
    .filter((node) => node.kind === "externHandler")
    .map((handler) => `export type ${handler.name}Handler = (${handler.parameters.map((parameter) => `${parameter.name}: ${typeScriptType(parameter.valueType, byId)}`).join(", ")}) => Promise<${typeScriptType(handler.resultType, byId)}>;\nexport interface ExternHandlers { ${handler.name}(${handler.parameters.map((parameter) => `${parameter.name}: ${typeScriptType(parameter.valueType, byId)}`).join(", ")}): Promise<${typeScriptType(handler.resultType, byId)}>; }`);

  const externFunctionBlocks = ir.nodes
    .filter((node) => node.kind === "externFunction")
    .map((declaration) => `export type ${declaration.name}Function = (${declaration.parameters.map((parameter) => `${parameter.name}: ${typeScriptType(parameter.valueType, byId)}`).join(", ")}) => ${typeScriptType(declaration.resultType, byId)};\ndeclare const ${declaration.name}: ${declaration.name}Function;\nexport const ${camelCase(declaration.name)}ExternFunction = { purity: ${JSON.stringify(declaration.purity)}, determinism: ${JSON.stringify(declaration.determinism)} } as const;`);

  const functionBlocks = ir.nodes
    .filter((node) => node.kind === "function")
    .map((declaration) => {
      const parameterNames = new Set(declaration.parameters.map((parameter) => parameter.name));
      const vectorRoots = new Set(
        declaration.parameters
          .filter((parameter) => resolveNamedType(parameter.valueType, byId)?.kind === "list")
          .map((parameter) => parameter.name),
      );
      return `export function ${declaration.name}(${declaration.parameters.map((parameter) => `${parameter.name}: ${typeScriptType(parameter.valueType, byId)}`).join(", ")}): ${typeScriptType(declaration.resultType, byId)} {\n  return ${emitExpression(declaration.body, parameterNames, true, vectorRoots)};\n}`;
    });
  const functionRuntimeBlocks = functionBlocks.length === 0
    ? []
    : [`type SlopmissleNumeric = number | readonly number[];

function slopmissleAppVectorBinary(
  left: SlopmissleNumeric,
  right: SlopmissleNumeric,
  operation: (left: number, right: number) => number,
): number[] {
  const leftValues = Array.isArray(left) ? left : undefined;
  const rightValues = Array.isArray(right) ? right : undefined;
  const length = leftValues?.length ?? rightValues?.length ?? 0;
  if (leftValues && rightValues && leftValues.length !== rightValues.length) {
    throw new Error("Element-wise arithmetic requires lists of equal length");
  }
  return Array.from({ length }, (_, index) => operation(
    leftValues ? leftValues[index]! : left as number,
    rightValues ? rightValues[index]! : right as number,
  ));
}

function slopmissleAppVectorAggregate(
  aggregate: "sum" | "average" | "minimum" | "maximum",
  values: readonly number[],
): number {
  if (values.length === 0) return 0;
  if (aggregate === "sum") return values.reduce((total, value) => total + value, 0);
  if (aggregate === "average") return values.reduce((total, value) => total + value, 0) / values.length;
  return aggregate === "minimum" ? Math.min(...values) : Math.max(...values);
}`];

  const integrationBlocks = ir.nodes
    .filter((node) => node.kind === "integration")
    .map((integration) => {
      const operations = integration.operations
        .map(
          (operation) =>
            operation.legacy
              ? `  ${operation.name}(input: unknown): Promise<unknown>;`
              : `  ${operation.name}(${operation.parameters.map((parameter) => `${parameter.name}: ${typeScriptType(parameter.valueType, byId)}`).join(", ")}): Promise<${typeScriptType(operation.resultType, byId)}>;`,
        )
        .join("\n");
      return `export interface ${integration.name}Port {\n${operations}\n}\n\nexport const ${descriptorName(integration.name, "Integration")} = {\n  operations: ${JSON.stringify(integration.operations)},\n} as const;`;
    });

  const deploymentBlocks = ir.nodes
    .filter((node) => node.kind === "deployment")
    .map((deployment) => {
      const bindings = ir.edges
        .filter(
          (edge): edge is Extract<Edge, { kind: "bindsIntegration" }> =>
            edge.kind === "bindsIntegration" && edge.from === deployment.id,
        )
        .map((edge) => ({
          integration: byId.get(edge.to)?.name ?? "",
          configurationKey: edge.configurationKey,
        }));
      return `export const ${descriptorName(deployment.name, "Deployment")} = {\n  environment: ${JSON.stringify(deployment.environment)},\n  bindings: ${JSON.stringify(bindings)},\n} as const;`;
    });

  const workflowBlocks = ir.nodes
    .filter((node) => node.kind === "workflow")
    .map((workflow) => {
      const triggerEdge = ir.edges.find(
        (edge) =>
          edge.kind === "triggeredBy" && edge.from === workflow.id,
      );
      const trigger = triggerEdge ? byId.get(triggerEdge.to) : undefined;
      const scheduleEdge = ir.edges.find((edge) => edge.kind === "fires" && edge.to === workflow.id);
      const schedule = scheduleEdge ? byId.get(scheduleEdge.from) : undefined;
      const steps = ir.edges
        .filter(
          (edge): edge is Extract<Edge, { kind: "schedules" }> =>
            edge.kind === "schedules" && edge.from === workflow.id,
        )
        .sort((left, right) => left.order - right.order)
        .map((edge) => byId.get(edge.to)?.name)
        .filter((name): name is string => Boolean(name));
      return `export const ${camelCase(workflow.name)}Workflow = {\n  trigger: ${JSON.stringify(trigger?.name ?? schedule?.name ?? "")},\n  steps: ${JSON.stringify(steps)},\n  failurePolicy: ${JSON.stringify(workflow.failurePolicy)},\n} as const;`;
    });

  const scheduleBlocks = ir.nodes
    .filter((node) => node.kind === "schedule")
    .map((schedule) => {
      const edge = ir.edges.find((candidate) => candidate.kind === "fires" && candidate.from === schedule.id);
      return `export const ${camelCase(schedule.name)}Schedule = {\n  timing: ${JSON.stringify(schedule.timing)},\n  expression: ${JSON.stringify(schedule.expression)},\n  timezone: ${JSON.stringify(schedule.timezone)},\n  missedRuns: ${JSON.stringify(schedule.missedRuns)},\n  overlap: ${JSON.stringify(schedule.overlap)},\n  workflow: ${JSON.stringify(edge ? byId.get(edge.to)?.name ?? "" : "")},\n} as const;`;
    });

  const subscriptionBlocks = ir.nodes
    .filter((node) => node.kind === "subscription")
    .map((subscription) => {
      const eventEdge = ir.edges.find(
        (edge) =>
          edge.kind === "subscribes" && edge.from === subscription.id,
      );
      const event = eventEdge ? byId.get(eventEdge.to) : undefined;
      const states = ir.edges
        .filter(
          (edge) =>
            edge.kind === "refreshes" && edge.from === subscription.id,
        )
        .map((edge) => byId.get(edge.to)?.name)
        .filter((name): name is string => Boolean(name));
      return `export const ${camelCase(subscription.name)}Subscription = {\n  event: ${JSON.stringify(event?.name ?? "")},\n  refreshes: ${JSON.stringify(states)},\n} as const;`;
    });

  const serverStateBlocks = ir.nodes
    .filter((node) => node.kind === "serverState")
    .map((state) => {
      const queryEdge = ir.edges.find(
        (edge) => edge.kind === "binds" && edge.from === state.id,
      );
      const query = queryEdge ? byId.get(queryEdge.to) : undefined;
      const subscriptions = ir.edges
        .filter(
          (edge) => edge.kind === "refreshes" && edge.to === state.id,
        )
        .map((edge) => byId.get(edge.from)?.name)
        .filter((name): name is string => Boolean(name));
      return `export const ${camelCase(state.name)}ServerState = {\n  query: ${JSON.stringify(query?.name ?? "")},\n  refreshOn: ${JSON.stringify(subscriptions)},\n} as const;`;
    });

  const localStateBlocks = ir.nodes
    .filter((node) => node.kind === "localState")
    .map((state) => {
      const ownerEdge = ir.edges.find(
        (edge) => edge.kind === "ownedBy" && edge.from === state.id,
      );
      const owner = ownerEdge ? byId.get(ownerEdge.to) : undefined;
      const fields = state.fields
        .map(
          (field) =>
            `  ${field.name}: ${typeScriptType(field.valueType, byId)};`,
        )
        .join("\n");
      return `export interface ${state.name}State {\n${fields}\n}\n\nexport const ${descriptorName(state.name, "LocalState")} = {\n  owner: ${JSON.stringify(owner?.name ?? "")},\n  fields: ${JSON.stringify(state.fields)},\n} as const;`;
    });

  const derivedStateBlocks = ir.nodes
    .filter((node) => node.kind === "derivedState")
    .map((state) => {
      const sourceEdge = ir.edges.find(
        (edge): edge is Extract<Edge, { kind: "derivesFrom" }> =>
          edge.kind === "derivesFrom" && edge.from === state.id,
      );
      const source = sourceEdge ? byId.get(sourceEdge.to) : undefined;
      const consumers = ir.edges
        .filter(
          (edge) => edge.kind === "exposesTo" && edge.from === state.id,
        )
        .map((edge) => byId.get(edge.to)?.name)
        .filter((name): name is string => Boolean(name));
      const sourceName = source?.kind === "localState" ? source.name : "Unknown";
      const legacyField = sourceEdge?.field && sourceEdge.field !== "*" ? `, field: ${JSON.stringify(sourceEdge.field)}` : "";
      return `export const ${descriptorName(state.name, "DerivedState")} = {\n  source: { state: ${JSON.stringify(sourceName)}${legacyField} },\n  expression: ${JSON.stringify(state.expression)},\n  exposeTo: ${JSON.stringify(consumers)},\n} as const;\n\nexport function derive${state.name}(state: ${sourceName}State): ${typeScriptType(state.valueType, byId)} {\n  return ${emitExpression(state.expression, new Set())};\n}`;
    });

  const entityBlocks = ir.nodes
    .filter((node) => node.kind === "entity")
    .map((entity) => {
      const scalarFields = fieldsFor(entity.id)
        .map(
          (field) =>
            `  ${field.name}${field.required ? "" : "?"}: ${typeScriptType(field.valueType, byId)};`,
        )
        .join("\n");
      const relationFields = ir.nodes
        .filter(
          (node): node is Extract<Node, { kind: "relation" }> =>
            node.kind === "relation" &&
            ir.edges.some((edge) => (edge.kind === "relatesFrom" || edge.kind === "relatesTo") && edge.from === node.id && edge.to === entity.id),
        )
        .map((relation) => {
          const sourceEdge = ir.edges.find((edge) => edge.kind === "relatesFrom" && edge.from === relation.id);
          const targetEdge = ir.edges.find(
            (edge) =>
              edge.kind === "relatesTo" && edge.from === relation.id,
          );
          const fromSource = sourceEdge?.to === entity.id;
          const otherEdge = fromSource ? targetEdge : sourceEdge;
          const target = otherEdge ? byId.get(otherEdge.to) : undefined;
          const property = fromSource ? relation.property : relation.inverse;
          const many = fromSource ? relation.relationType === "oneToMany" || relation.relationType === "manyToMany" : relation.relationType === "manyToOne" || relation.relationType === "manyToMany";
          return target?.kind === "entity"
            ? `  ${property}${many || relation.required ? "" : "?"}: ${many ? `Array<${target.name}>` : target.name};`
            : "";
        })
        .filter(Boolean)
        .join("\n");
      const fields = [scalarFields, relationFields].filter(Boolean).join("\n");
      return `export interface ${entity.name} {\n  id: string;\n  readonly createdAt: string;\n  readonly updatedAt: string;${fields ? `\n${fields}` : ""}\n}`;
    });

  const relationBlocks = ir.nodes
    .filter((node) => node.kind === "relation")
    .map((relation) => {
      const sourceEdge = ir.edges.find(
        (edge) =>
          edge.kind === "relatesFrom" && edge.from === relation.id,
      );
      const targetEdge = ir.edges.find(
        (edge) => edge.kind === "relatesTo" && edge.from === relation.id,
      );
      const source = sourceEdge ? byId.get(sourceEdge.to) : undefined;
      const target = targetEdge ? byId.get(targetEdge.to) : undefined;
      return `export const ${camelCase(relation.name)}Relation = {\n  from: ${JSON.stringify(source?.name ?? "")},\n  to: ${JSON.stringify(target?.name ?? "")},\n  property: ${JSON.stringify(relation.property)},\n  inverse: ${JSON.stringify(relation.inverse)},\n  cardinality: ${JSON.stringify(relation.relationType)},\n  joinEntity: ${JSON.stringify(relation.joinEntityId ? byId.get(relation.joinEntityId)?.name ?? relation.joinEntityId : null)},\n  required: ${relation.required},\n} as const;`;
    });

  const queryBlocks = ir.nodes
    .filter((node) => node.kind === "query")
    .map((query) => {
      const sourceEdge = ir.edges.find(
        (edge) => edge.kind === "reads" && edge.from === query.id,
      );
      const source = sourceEdge ? byId.get(sourceEdge.to) : undefined;
      const parameters = query.parameters
        .map(
          (parameter) =>
            `  ${parameter.name}${parameter.defaultValue === undefined ? "" : "?"}: ${typeScriptType(parameter.valueType, byId)};`,
        )
        .join("\n");
      const parameterType = `${query.name}Parameters`;
      const parameterBlock = `export interface ${parameterType} {${parameters ? `\n${parameters}\n` : ""}}`;

      const inferredFields = query.selections
        .map(
          (selection) =>
            `  ${selection.name}: ${queryExpressionTypeScript(selection.expression, query, ir, byId)};`,
        )
        .join("\n");
      const inferredItemName = `${query.name}Item`;
      const itemType = query.resultType
        ? typeScriptType(query.resultType, byId)
        : inferredItemName;
      const itemBlock = query.resultType
        ? ""
        : `\n\nexport interface ${inferredItemName} {\n${inferredFields}\n}`;
      const resultType =
        query.cardinality === "one"
          ? itemType
          : query.cardinality === "optionalOne"
            ? `${itemType} | null`
            : query.cardinality === "many"
              ? `Array<${itemType}>`
              : `{ items: Array<${itemType}>; pageInfo: { limit: number; offset: number; hasMore: boolean } }`;
      const resultName = `${query.name}Result`;
      const requirements = ir.edges
        .filter(
          (edge) => edge.kind === "requires" && edge.from === query.id,
        )
        .map((edge) => byId.get(edge.to)?.name)
        .filter((name): name is string => Boolean(name));
      const traversalRelations = ir.edges
        .filter(
          (edge) => edge.kind === "traverses" && edge.from === query.id,
        )
        .map((edge) => byId.get(edge.to)?.name)
        .filter((name): name is string => Boolean(name));
      const descriptor = `${camelCase(query.name)}Query`;
      const resourceAuthorization = resourceAuthorizationFor(query.id);
      const visibility = ir.authorization.visibilityPredicates.find(
        (predicate) => predicate.queryId === query.id,
      );
      const principalParameter = requirements.length || resourceAuthorization
        ? "  principal: Principal,\n"
        : "";
      const authorization = requirements
        .map(
          (capability) =>
            `  await runtime.authorize(principal, ${JSON.stringify(capability)});`,
        )
        .join("\n");
      const queryCall = `runtime.query<${resultName}>(\n    ${JSON.stringify(query.name)},\n    ${descriptor},\n    parameters as unknown as Record<string, unknown>,\n    ${visibility ? `{ principal, permission: ${JSON.stringify(permissionNameFor(visibility.permissionId))}, predicate: applicationAuthorization.visibilityPredicates.find((candidate) => candidate.id === ${JSON.stringify(visibility.id)})! }` : "undefined"},\n  )`;
      const execution = resourceAuthorization?.resource.kind === "collection"
        ? `return ${queryCall};`
        : resourceAuthorization
          ? (() => {
              const loads = relatedAuthorizationLoads(
                resourceAuthorization.permissionId,
                "authorizationResource",
              );
              const loadCode = loads.map((load) =>
                `    const ${load.variable} = await runtime.loadAuthorizationResource(${JSON.stringify(load.entity)}, ${load.key});`
              ).join("\n");
              const context = loads.length
                ? `{ relatedResources: { ${loads.map((load) => `${JSON.stringify(load.relationshipId)}: ${load.variable}`).join(", ")} } }`
                : "undefined";
              return `const result = await ${queryCall};\n  if (result !== null) {\n    const authorizationResource = result as unknown as Record<string, unknown>;${loadCode ? `\n${loadCode}` : ""}\n    await runtime.authorizeResource(principal, ${JSON.stringify(permissionNameFor(resourceAuthorization.permissionId))}, authorizationResource, ${context});\n  }\n  return result;`;
            })()
          : `return ${queryCall};`;
      return `${parameterBlock}${itemBlock}\n\nexport type ${resultName} = ${resultType};\n\nexport const ${descriptor} = {\n  source: ${JSON.stringify(source?.name ?? "")},\n  alias: ${JSON.stringify(query.sourceAlias)},\n  parameters: ${JSON.stringify(query.parameters)},\n  traversals: ${JSON.stringify(query.traversals)},\n  traversalRelations: ${JSON.stringify(traversalRelations)},\n  where: ${JSON.stringify(query.predicate ?? null)},\n  orderBy: ${JSON.stringify(query.orderBy)},\n  pagination: ${JSON.stringify(query.pagination)},\n  groupBy: ${JSON.stringify(query.groupBy)},\n  select: ${JSON.stringify(query.selections)},\n  cardinality: ${JSON.stringify(query.cardinality)},\n  requires: ${JSON.stringify(requirements)},\n} as const;\n\nexport async function ${camelCase(query.name)}(\n  runtime: ApplicationRuntime,\n${principalParameter}  parameters: ${parameterType},\n): Promise<${resultName}> {\n${authorization ? `${authorization}\n` : ""}  ${execution}\n}`;
    });

  const invariantBlocks = ir.nodes
    .filter((node) => node.kind === "invariant")
    .map((invariant) => {
      const targetEdge = ir.edges.find((edge) => edge.kind === "constrains" && edge.from === invariant.id);
      const legacyField = targetEdge ? byId.get(targetEdge.to) : undefined;
      if (legacyField?.kind === "field" && invariant.condition.kind === "binary" && invariant.condition.right.kind === "literal") {
        const fieldType = typeScriptType(legacyField.valueType, byId);
        const operator = invariant.condition.operator === "==" ? "===" : invariant.condition.operator === "!=" ? "!==" : invariant.condition.operator;
        return `export const ${camelCase(invariant.name)}Invariant = {\n  field: ${JSON.stringify(legacyField.name)},\n  condition: ${JSON.stringify(invariant.condition)},\n  message: ${JSON.stringify(invariant.message)},\n} as const;\n\nexport function validate${invariant.name}(value: ${fieldType}): boolean {\n  return value ${operator} ${JSON.stringify(invariant.condition.right.value)};\n}`;
      }
      const owner = byId.get(invariant.entityId);
      const ownerName = owner?.kind === "entity" ? owner.name : "Record<string, unknown>";
      const fields = owner?.kind === "entity" ? ir.edges.filter((edge) => edge.kind === "contains" && edge.from === owner.id).map((edge) => byId.get(edge.to)?.name).filter((name): name is string => Boolean(name)) : [];
      return `export const ${camelCase(invariant.name)}Invariant = {\n  entity: ${JSON.stringify(owner?.name ?? "")},\n  condition: ${JSON.stringify(invariant.condition)},\n  message: ${JSON.stringify(invariant.message)},\n} as const;\n\nexport function validate${invariant.name}(input: ${ownerName}): boolean {\n  return ${emitExpression(invariant.condition, new Set(fields))};\n}`;
    });

  const mutationBlocks = ir.nodes
    .filter((node): node is MutationNode => node.kind === "mutation")
    .map((mutation) => {
      const writes = ir.edges.find(
        (edge) => edge.kind === "writes" && edge.from === mutation.id,
      );
      const entity = writes ? byId.get(writes.to) : undefined;
      if (mutation.operation === "statements") {
        const inputType = `${mutation.name}Input`;
        const capabilities = requiredCapabilities(mutation.id);
        const resourceAuthorization = resourceAuthorizationFor(mutation.id);
        const inputs = mutation.inputs
          .map(
            (input) =>
              `  ${input.name}${input.required ? "" : "?"}: ${typeScriptType(input.valueType, byId)};`,
          )
          .join("\n");
        const inputNames = new Set(mutation.inputs.map((input) => input.name));
        const operationCode = (
          operation:
            | Extract<(typeof mutation.statements)[number], { kind: "query" }>
            | Extract<(typeof mutation.statements)[number], { kind: "create" }>
            | Extract<(typeof mutation.statements)[number], { kind: "invoke" }>,
        ): string => {
          if (operation.kind === "query") {
            const query = byId.get(operation.queryId);
            if (!query || query.kind !== "query") return "undefined";
            const parameters = operation.arguments
              .map(
                (argument, index) =>
                  `${JSON.stringify(query.parameters[index]?.name ?? `arg${index}`)}: ${emitExpression(argument, inputNames)}`,
              )
              .join(", ");
            return `await runtime.query<${query.name}Result>(${JSON.stringify(query.name)}, ${camelCase(query.name)}Query, { ${parameters} })`;
          }
          if (operation.kind === "create") {
            const target = byId.get(operation.entityId);
            const name = target?.kind === "entity" ? target.name : "Unknown";
            const declaredFields = operation.fields
              .map(
                (field) =>
                  `${JSON.stringify(field.name)}: ${emitExpression(field.value, inputNames)}`,
              )
              .join(", ");
            const assignedFields = resourceAuthorization?.serverAssignments
              .map((assignment) => relationshipFieldFor(assignment.relationshipId))
              .filter((field): field is string => Boolean(field))
              .map((field) => `${JSON.stringify(field)}: principal.id`)
              .join(", ") ?? "";
            const fields = [declaredFields, assignedFields].filter(Boolean).join(", ");
            return `await runtime.create<${name}>(${JSON.stringify(name)}, { ${fields} })`;
          }
          const integration = byId.get(operation.integrationId);
          const name = integration?.kind === "integration" ? integration.name : "Unknown";
          const argumentsObject = operation.arguments
            .map(
              (argument) =>
                `${JSON.stringify(argument.name)}: ${emitExpression(argument.value, inputNames)}`,
            )
            .join(", ");
          return `await runtime.invoke<any>(${JSON.stringify(name)}, ${JSON.stringify(operation.operation)}, { ${argumentsObject} })`;
        };
        const emitStatements = (
          statements: MutationNode["statements"],
        ): string => statements
          .map((statement) => {
            if (statement.kind === "let") {
              const value =
                statement.value.kind === "query" ||
                statement.value.kind === "create" ||
                statement.value.kind === "invoke"
                  ? operationCode(statement.value)
                  : emitExpression(statement.value, inputNames);
              return `const ${statement.name} = ${value};`;
            }
            if (
              statement.kind === "query" ||
              statement.kind === "create" ||
              statement.kind === "invoke"
            ) {
              return `${operationCode(statement)};`;
            }
            if (statement.kind === "update") {
              const target = byId.get(statement.entityId);
              const name = target?.kind === "entity" ? target.name : "Unknown";
              const fields = statement.fields
                .map(
                  (field) =>
                    `${JSON.stringify(field.name)}: ${emitExpression(field.value, inputNames)}`,
                )
                .join(", ");
              return `await runtime.update<${name}>(${JSON.stringify(name)}, ${emitExpression(statement.key, inputNames)}, { ${fields} });`;
            }
            if (statement.kind === "delete") {
              const target = byId.get(statement.entityId);
              const name = target?.kind === "entity" ? target.name : "Unknown";
              return `await runtime.delete(${JSON.stringify(name)}, ${emitExpression(statement.key, inputNames)});`;
            }
            if (statement.kind === "assert") {
              return `if (!(${emitExpression(statement.condition, inputNames)})) {\n  throw new Error(${JSON.stringify(statement.message)});\n}`;
            }
            if (statement.kind === "if") {
              const thenCode = emitStatements(statement.then);
              const otherwiseCode = emitStatements(statement.otherwise);
              return `if (${emitExpression(statement.condition, inputNames)}) {\n${indent(thenCode, 2)}\n}${otherwiseCode ? ` else {\n${indent(otherwiseCode, 2)}\n}` : ""}`;
            }
            if (statement.kind === "emit") {
              const event = byId.get(statement.eventId);
              const name = event?.kind === "event" ? event.name : "Unknown";
              const fields = statement.fields
                .map(
                  (field) =>
                    `${JSON.stringify(field.name)}: ${emitExpression(field.value, inputNames)}`,
                )
                .join(", ");
              return `await runtime.emit<${name}Event>(${JSON.stringify(name)}, { ${fields} });`;
            }
            return `return ${emitExpression(statement.value, inputNames)};`;
          })
          .join("\n\n");
        const statementCode = emitStatements(mutation.statements);
        const resourceGuard = resourceAuthorization?.resource.kind === "create"
          // Nothing exists yet: check the record as it will be made.
          ? `await runtime.authorizeResource(principal, ${JSON.stringify(permissionNameFor(resourceAuthorization.permissionId))}, { ...input, ${resourceAuthorization.serverAssignments
              .map((assignment) => relationshipFieldFor(assignment.relationshipId))
              .filter((field): field is string => Boolean(field))
              .map((field) => `${JSON.stringify(field)}: principal.id`)
              .join(", ")} } as unknown as Record<string, unknown>, undefined);`
          : resourceAuthorization && resourceAuthorization.resource.kind !== "collection"
          ? emitResourceAuthorizationGuard(
              resourceAuthorization,
              byId.get(resourceAuthorization.resource.entityId)?.name ?? resourceAuthorization.resource.entityId,
              `input.${resourceAuthorization.resource.keyInput}`,
            )
          : "";
        const guardedStatementCode = [resourceGuard, statementCode].filter(Boolean).join("\n\n");
        const principalParameter =
          capabilities.length > 0 || resourceAuthorization ? "  principal: Principal,\n" : "";
        const authorization = capabilities
          .map(
            (capability) =>
              `  await runtime.authorize(principal, ${JSON.stringify(capability.name)});`,
          )
          .join("\n");
        const resultType = mutation.resultType
          ? typeScriptType(mutation.resultType, byId)
          : "void";
        const audit = auditPolicyFor(mutation.id);
        const mutationCode = statementCode;
        const audited = audit
          ? emitAuditedMutation(
              audit,
              mutation.name,
              (() => {
                const write = ir.edges.find(
                  (edge) => edge.kind === "writes" && edge.from === mutation.id,
                );
                return write ? byId.get(write.to)?.name ?? mutation.name : mutation.name;
              })(),
              [authorization, resourceGuard].filter(Boolean).join("\n\n"),
              mutationCode,
              mutation.name,
            )
          : undefined;
        return `export interface ${inputType} {${inputs ? `\n${inputs}\n` : ""}}\n\nexport async function ${camelCase(mutation.name)}(\n  runtime: ApplicationRuntime,\n${principalParameter}  input: ${inputType},\n): Promise<${resultType}> {\n${audited ?? `${authorization ? `${authorization}\n\n` : ""}  return runtime.transaction(${JSON.stringify(mutation.name)}, async () => {\n${indent(guardedStatementCode, 4)}\n  });`}\n}`;
      }
      if (!entity || entity.kind !== "entity") return "";

      const inputType = `${mutation.name}Input`;
      const capabilities = requiredCapabilities(mutation.id);
      const resourceAuthorization = resourceAuthorizationFor(mutation.id);
      const inputs = mutation.inputs
        .map(
          (input) =>
            `  ${input.name}${input.required ? "" : "?"}: ${typeScriptType(input.valueType, byId)};`,
        )
        .join("\n");
      const changes = assignmentEdges(ir, mutation)
        .map((edge) => {
          const field = byId.get(edge.to);
          if (!field || field.kind !== "field") return undefined;
          const value =
            edge.value.kind === "input"
              ? `input.${edge.value.name}`
              : JSON.stringify(edge.value.value);
          return `    ${field.name}: ${value},`;
        })
        .filter((line): line is string => Boolean(line))
        .join("\n");

      const principalParameter = capabilities.length > 0 || resourceAuthorization ? "  principal: Principal,\n" : "";
      const authorization = capabilities
        .map(
          (capability) =>
            `  await runtime.authorize(principal, ${JSON.stringify(capability.name)});`,
        )
        .join("\n");
      const resourceGuard = resourceAuthorization && resourceAuthorization.resource.kind !== "collection" && resourceAuthorization.resource.kind !== "create"
        ? emitResourceAuthorizationGuard(
            resourceAuthorization,
            entity.name,
            `input.${resourceAuthorization.resource.keyInput}`,
          )
        : "";
      const updateCore = `const result = await runtime.update<${entity.name}>(\n  "${entity.name}",\n  input.${mutation.keyInput},\n  {\n${changes}\n  },\n);`;
      const update = `${resourceGuard ? `${resourceGuard}\n\n` : ""}${updateCore}`;
      const emissions = emissionEdges(ir, mutation)
        .map((emission) => {
          const event = byId.get(emission.to);
          if (!event || event.kind !== "event") return "";
          const payload = Object.entries(emission.payload)
            .map(([field, expression]) => {
              const value =
                expression.kind === "input"
                  ? `input.${expression.name}`
                  : JSON.stringify(expression.value);
              return `    ${field}: ${value},`;
            })
            .join("\n");
          return `await runtime.emit<${event.name}Event>(\n  ${JSON.stringify(event.name)},\n  {\n${payload}\n  },\n);`;
        })
        .filter(Boolean)
        .join("\n\n");
      const operation = [update, emissions, "return result;"].filter(Boolean).join("\n\n");
      const auditedOperation = [updateCore, emissions, "return result;"].filter(Boolean).join("\n\n");
      const transaction = ir.edges.find(
        (edge) => edge.kind === "includes" && edge.to === mutation.id,
      );
      const persistenceEdge = transaction
        ? ir.edges.find(
            (edge) =>
              edge.kind === "uses" && edge.from === transaction.from,
          )
        : undefined;
      const persistence = persistenceEdge
        ? byId.get(persistenceEdge.to)
        : undefined;
      const execution = transaction
        ? `  return runtime.transaction(${JSON.stringify(persistence?.name ?? "")}, async () => {\n${indent(operation, 4)}\n  });`
        : indent(operation, 2);
      const audit = auditPolicyFor(mutation.id);
      const mutationCode = transaction
        ? auditedOperation
        : auditedOperation;
      const audited = audit
        ? emitAuditedMutation(
            audit,
            mutation.name,
            entity.name,
            [authorization, resourceGuard].filter(Boolean).join("\n\n"),
            mutationCode,
            persistence?.name ?? "",
          )
        : undefined;
      return `export interface ${inputType} {\n${inputs}\n}\n\nexport async function ${camelCase(mutation.name)}(\n  runtime: ApplicationRuntime,\n${principalParameter}  input: ${inputType},\n): Promise<${entity.name}> {\n${audited ?? `${authorization ? `${authorization}\n\n` : ""}${execution}`}\n}`;
    })
    .filter(Boolean);

  const actionBlocks = ir.nodes
    .filter((node) => node.kind === "action")
    .map((action) => {
      const invocation = ir.edges.find(
        (edge) => edge.kind === "invokes" && edge.from === action.id,
      );
      const mutation = invocation ? byId.get(invocation.to) : undefined;
      if (!mutation || mutation.kind !== "mutation") return "";
      const protectedMutation = requiredCapabilities(mutation.id).length > 0 || Boolean(resourceAuthorizationFor(mutation.id));
      const principalParameter = protectedMutation ? "  principal: Principal,\n" : "";
      const principalArgument = protectedMutation ? "principal, " : "";
      return `export function ${camelCase(action.name)}(\n  runtime: ApplicationRuntime,\n${principalParameter}  input: ${mutation.name}Input,\n): ReturnType<typeof ${camelCase(mutation.name)}> {\n  return ${camelCase(mutation.name)}(runtime, ${principalArgument}input);\n}`;
    })
    .filter(Boolean);

  const componentBlocks = ir.nodes
    .filter((node) => node.kind === "component")
    .map((component) => {
      const props = component.props
        .map(
          (prop) =>
            `  ${prop.name}: ${typeScriptType(prop.valueType, byId)};`,
        )
        .join("\n");
      const propsType = `export interface ${component.name}Props {${props ? `\n${props}\n` : ""}}`;
      const soleButton =
        component.renderTree.length === 1 &&
        component.renderTree[0]?.kind === "button"
          ? component.renderTree[0]
          : undefined;
      const legacyFields = soleButton
        ? `\n  label: ${JSON.stringify(soleButton.label)},\n  action: ${JSON.stringify(
            soleButton.handler.kind === "dispatch"
              ? byId.get(soleButton.handler.actionId)?.name ?? ""
              : "",
          )},`
        : "";
      const emittedEvents = component.emittedEventIds
        .map((eventId) => byId.get(eventId)?.name)
        .filter((name): name is string => Boolean(name));
      const localState = ir.edges
        .filter((edge) => edge.kind === "ownedBy" && edge.to === component.id)
        .map((edge) => byId.get(edge.from)?.name)
        .filter((name): name is string => Boolean(name));
      return `${propsType}\n\nexport const ${camelCase(component.name)}Component = {\n  id: ${JSON.stringify(component.id)},\n  props: ${JSON.stringify(component.props.map((prop) => prop.name))},\n  slots: ${JSON.stringify(component.slots)},\n  variants: ${JSON.stringify(component.variants)},\n  localState: ${JSON.stringify(localState)},\n  emittedEvents: ${JSON.stringify(emittedEvents)},${legacyFields}\n  render: ${JSON.stringify(component.renderTree, null, 2)},\n} as const;`;
    });

  const viewBlocks = ir.nodes
    .filter((node) => node.kind === "view")
    .map((view) => {
      const binding = ir.edges.find(
        (edge) => edge.kind === "binds" && edge.from === view.id,
      );
      const data = binding ? byId.get(binding.to) : undefined;
      const components = ir.edges
        .filter((edge) => edge.kind === "renders" && edge.from === view.id)
        .map((edge) => byId.get(edge.to)?.name)
        .filter((name): name is string => Boolean(name));
      return `export const ${camelCase(view.name)}View = {\n  title: ${JSON.stringify(view.title)},\n  data: ${JSON.stringify(data?.name ?? "")},\n  renders: ${JSON.stringify(components)},\n  render: ${JSON.stringify(view.renderTree, null, 2)},\n} as const;`;
    });

  const layoutBlocks = ir.nodes
    .filter((node) => node.kind === "layout")
    .map((layout) => {
      const placements = ir.edges
        .filter(
          (edge): edge is Extract<Edge, { kind: "places" }> =>
            edge.kind === "places" && edge.from === layout.id,
        )
        .map((edge) => ({
          region: edge.region,
          view: byId.get(edge.to)?.name ?? "",
        }));
      return `export const ${descriptorName(layout.name, "Layout")} = {\n  type: "shell",\n  regions: ${JSON.stringify(layout.regions)},\n  placements: ${JSON.stringify(placements)},\n} as const;`;
    });

  const navigationBlocks = ir.nodes
    .filter((node) => node.kind === "navigation")
    .map((navigation) => {
      const layoutEdge = ir.edges.find(
        (edge) =>
          edge.kind === "usesLayout" && edge.from === navigation.id,
      );
      const layout = layoutEdge ? byId.get(layoutEdge.to) : undefined;
      const routes = ir.edges
        .filter(
          (edge): edge is Extract<Edge, { kind: "routes" }> =>
            edge.kind === "routes" && edge.from === navigation.id,
        )
        .sort((left, right) => left.order - right.order)
        .map((edge) => ({
          name: edge.name,
          path: edge.path,
          view: byId.get(edge.to)?.name ?? "",
          requiredCapability: edge.requiredCapabilityId === undefined
            ? null
            : byId.get(edge.requiredCapabilityId)?.name ?? null,
          tab: edge.tab,
        }));
      return `export const ${descriptorName(navigation.name, "Navigation")} = {\n  layout: ${JSON.stringify(layout?.name ?? "")},\n  startRoute: ${JSON.stringify(navigation.startRoute)},\n  presentation: ${JSON.stringify(navigation.presentation)},\n  placement: ${JSON.stringify(navigation.placement)},\n  routes: ${JSON.stringify(routes)},\n} as const;`;
    });

  const designTokens = ir.nodes.filter((node) => node.kind === "designToken");
  const designTokenBlocks = designTokens.map((token) =>
    `export const ${camelCase(token.name)}DesignToken = ${JSON.stringify({
      id: token.id,
      role: token.role,
      category: token.category,
      values: token.values,
    }, null, 2)} as const;`
  );
  const themeModes = [...new Set(designTokens.flatMap(
    (token) => token.values.map((value) => value.mode),
  ))].sort();
  const themeBlock = designTokens.length === 0
    ? []
    : [`export type ApplicationThemeMode = ${themeModes.map((mode) =>
        JSON.stringify(mode)
      ).join(" | ")};\n\nexport const applicationTheme = ${JSON.stringify({
        modes: themeModes,
        tokens: designTokens.map((token) => ({
          id: token.id,
          name: token.name,
          role: token.role,
          category: token.category,
          values: token.values,
        })),
      }, null, 2)} as const;`];

  const generated = [
    "// Generated from the semantic application IR. Do not edit.",
    `export interface Principal {\n  id: string;\n  roles: string[];\n}\n\nexport interface AuthorizationContext {\n  relatedResources?: Record<string, Record<string, unknown>>;\n  [key: string]: unknown;\n}\n\nexport interface QueryAuthorization {\n  principal: Principal;\n  permission: string;\n  predicate: unknown;\n}\n\nexport interface ApplicationAuditInvocation {\n  policy: string;\n  action: string;\n  actorId: string;\n  subjectType: string;\n  subjectId: string;\n  input: Readonly<Record<string, unknown>>;\n}\n\nexport interface ApplicationRuntime {\n  authorize(principal: Principal, capability: string): Promise<void>;\n  authorizeResource(principal: Principal, permission: string, resource: Record<string, unknown>, context?: AuthorizationContext): Promise<void>;\n  loadAuthorizationResource(entity: string, key: unknown): Promise<Record<string, unknown>>;\n  audit<TResult>(invocation: ApplicationAuditInvocation, authorize: () => void | Promise<void>, mutate: () => TResult | Promise<TResult>): Promise<TResult>;\n  query<TResult>(\n    query: string,\n    descriptor: unknown,\n    parameters: Record<string, unknown>,\n    authorization?: QueryAuthorization,\n  ): Promise<TResult>;\n  transaction<TResult>(\n    persistence: string,\n    work: () => Promise<TResult>,\n  ): Promise<TResult>;\n  create<TEntity>(entity: string, values: Record<string, unknown>): Promise<TEntity>;\n  update<TEntity>(\n    entity: string,\n    key: unknown,\n    changes: Record<string, unknown>,\n  ): Promise<TEntity>;\n  delete(entity: string, key: unknown): Promise<void>;\n  invoke<TResult>(\n    integration: string,\n    operation: string,\n    input: Record<string, unknown>,\n  ): Promise<TResult>;\n  aggregate(operation: string, value: unknown): unknown;\n  emit<TEvent extends object>(\n    event: string,\n    payload: TEvent,\n  ): Promise<void>;\n}`,
    principalMembershipBlock,
    ...typeBlocks,
    ...featureFlagBlocks,
    ...identityBlocks,
    ...capabilityBlocks,
    ...roleBlocks,
    ...policyBlocks,
    authorizationManifestBlock,
    authenticationManifestBlock,
    authenticationContractBlock,
    assetManifestBlock,
    assetContractBlock,
    queryCacheManifestBlock,
    keyValueManifestBlock,
    advancedManifestBlock,
    ...sessionStateBlocks,
    ...eventBlocks,
    ...entityBlocks,
    ...queryBlocks,
    ...relationBlocks,
    ...invariantBlocks,
    ...mutationBlocks,
    ...actionBlocks,
    ...designTokenBlocks,
    ...themeBlock,
    ...componentBlocks,
    ...effectBlocks,
    ...integrationBlocks,
    ...externHandlerBlocks,
    ...externFunctionBlocks,
    ...functionRuntimeBlocks,
    ...functionBlocks,
    ...jobBlocks,
    ...workflowBlocks,
    ...scheduleBlocks,
    ...subscriptionBlocks,
    ...serverStateBlocks,
    ...localStateBlocks,
    ...derivedStateBlocks,
    ...viewBlocks,
    ...layoutBlocks,
    ...navigationBlocks,
    ...deploymentBlocks,
    "",
  ].join("\n\n");
  return generated.replace(/\bRecord</g, "globalThis.Record<");
}

function persistenceAdapterMethod(operation: string): string {
  switch (operation) {
    case "query":
      return "  query<TResult>(request: { query: string; descriptor: unknown; parameters: Record<string, unknown>; authorization?: { principal: { id: string; roles: string[]; memberships?: Array<{ role: string; resourceId: string }> }; permission: string; predicate: unknown } }): Promise<TResult>;";
    case "transaction":
      return "  transaction<TResult>(work: () => Promise<TResult>): Promise<TResult>;";
    case "create":
      return "  create<TEntity>(entity: string, values: Record<string, unknown>): Promise<TEntity>;";
    case "update":
      return "  update<TEntity>(entity: string, key: unknown, changes: Record<string, unknown>): Promise<TEntity>;";
    case "delete":
      return "  delete(entity: string, key: unknown): Promise<void>;";
    default:
      return "";
  }
}

export function emitRuntimeBootstrap(
  manifest: RuntimeAssemblyManifest,
): string {
  const persistenceMethods = [
    ...manifest.persistence.operations.map(persistenceAdapterMethod).filter(Boolean),
    ...(manifest.outbox ? ["  enqueueOutbox(event: string, payload: unknown, options?: { id?: string; maxAttempts?: number; occurredAt?: Date }): Promise<string>;"] : []),
  ]
    .join("\n");
  const integrationProperties = manifest.integrations
    .map((integration) => {
      const operations = integration.operations
        .map(
          (operation) =>
            `      ${JSON.stringify(operation)}(input: unknown): Promise<unknown>;`,
        )
        .join("\n");
      return `    ${JSON.stringify(integration.name)}: {\n${operations}\n    };`;
    })
    .join("\n");
  const blobProperties = manifest.blobAdapters
    .map((adapter) => `    ${JSON.stringify(adapter.storeName)}: RuntimeBlobAdapter;`)
    .join("\n");
  const cacheProperties = manifest.cacheAdapters
    .map((adapter) => `    ${JSON.stringify(adapter.cacheName)}: RuntimeQueryCacheAdapter;`)
    .join("\n");
  const keyValueProperties = manifest.keyValueAdapters
    .map((adapter) => `    ${JSON.stringify(adapter.storeName)}: RuntimeKeyValueAdapter;`)
    .join("\n");
  const configurationByKey = new Map(manifest.configurations.map((configuration) => [configuration.environmentKey, configuration]));
  const configurationProperties = manifest.configurationKeys
    .map((key) => {
      const kind = configurationByKey.get(key)?.valueKind ?? "string";
      const type = kind === "boolean" ? "boolean" : kind === "integer" || kind === "duration" ? "number" : "string";
      return `  ${JSON.stringify(key)}: ${type};`;
    })
    .join("\n");
  const persistenceChecks = manifest.persistence.operations
    .map(
      (operation) =>
        `  requireMethod(input.adapters.persistence, ${JSON.stringify(operation)}, "adapters.persistence");`,
    )
    .join("\n");
  const outboxPersistenceCheck = manifest.outbox
    ? '  requireMethod(input.adapters.persistence, "enqueueOutbox", "adapters.persistence");'
    : "";
  const integrationChecks = manifest.integrations
    .flatMap((integration) => [
      `  requireRecord(input.adapters.integrations[${JSON.stringify(integration.name)}], ${JSON.stringify(`adapters.integrations.${integration.name}`)});`,
      ...integration.operations.map(
        (operation) =>
          `  requireMethod(input.adapters.integrations[${JSON.stringify(integration.name)}], ${JSON.stringify(operation)}, ${JSON.stringify(`adapters.integrations.${integration.name}`)});`,
      ),
    ])
    .join("\n");
  const blobChecks = manifest.blobAdapters
    .flatMap((adapter) => [
      `  requireRecord(input.adapters.blobs[${JSON.stringify(adapter.storeName)}], ${JSON.stringify(`adapters.blobs.${adapter.storeName}`)});`,
      ...["beginUpload", "completeUpload", "abortUpload", "getMetadata", "createDownloadGrant", "recordScan", "delete"].map(
        (operation) => `  requireMethod(input.adapters.blobs[${JSON.stringify(adapter.storeName)}], ${JSON.stringify(operation)}, ${JSON.stringify(`adapters.blobs.${adapter.storeName}`)});`,
      ),
    ])
    .join("\n");
  const hasBlobAdapters = manifest.blobAdapters.length > 0;
  const cacheChecks = manifest.cacheAdapters
    .flatMap((adapter) => [
      `  requireRecord(input.adapters.caches[${JSON.stringify(adapter.cacheName)}], ${JSON.stringify(`adapters.caches.${adapter.cacheName}`)});`,
      ...["read", "write", "invalidate"].map(
        (operation) => `  requireMethod(input.adapters.caches[${JSON.stringify(adapter.cacheName)}], ${JSON.stringify(operation)}, ${JSON.stringify(`adapters.caches.${adapter.cacheName}`)});`,
      ),
    ])
    .join("\n");
  const hasCacheAdapters = manifest.cacheAdapters.length > 0;
  const keyValueChecks = manifest.keyValueAdapters
    .flatMap((adapter) => [
      `  requireRecord(input.adapters.keyValues[${JSON.stringify(adapter.storeName)}], ${JSON.stringify(`adapters.keyValues.${adapter.storeName}`)});`,
      ...["get", "set", "delete", "setIfAbsent", "compareAndSet", "increment", "ttl"].map(
        (operation) => `  requireMethod(input.adapters.keyValues[${JSON.stringify(adapter.storeName)}], ${JSON.stringify(operation)}, ${JSON.stringify(`adapters.keyValues.${adapter.storeName}`)});`,
      ),
    ])
    .join("\n");
  const hasKeyValueAdapters = manifest.keyValueAdapters.length > 0;
  const hasSchedules = (manifest.schedules?.length ?? 0) > 0;
  const schedulerAdapter = manifest.schedulerAdapter;
  const schedulerImport = schedulerAdapter?.protocol === "postgres"
    ? 'import { createPostgresSchedulerAdapter as createConfiguredSchedulerAdapter } from "@slopmissle/scheduler-postgres";'
    : schedulerAdapter?.protocol === "sqlite"
      ? 'import { createSqliteSchedulerAdapter as createConfiguredSchedulerAdapter } from "@slopmissle/scheduler-sqlite";'
      : "";
  const schedulerConnectionOption = schedulerAdapter?.protocol === "postgres" ? "connectionString" : "path";
  const configurationChecks = manifest.configurationKeys
    .map(
      (key) => {
        const kind = configurationByKey.get(key)?.valueKind ?? "string";
        const type = kind === "boolean" ? "boolean" : kind === "integer" || kind === "duration" ? "number" : "string";
        return `  requireConfiguration(input.configuration, ${JSON.stringify(key)}, ${JSON.stringify(type)});`;
      },
    )
    .join("\n");
  const featureFlagProperties = manifest.featureFlags
    .map((flag) => `  ${JSON.stringify(flag.name)}: ${flag.valueKind === "boolean" ? "boolean" : flag.valueKind === "integer" ? "number" : "string"};`)
    .join("\n");

  return `// Generated from a target-specific runtime assembly. Do not edit.
import { createRuntimeFeatureFlagSnapshot, resolveEnvironmentConfiguration } from "@slopmissle/runtime";
import type { AssetStorageAdapter, KeyValueAdapter as RuntimeKeyValueAdapter, QueryCacheAdapter as RuntimeQueryCacheAdapter, RuntimeFeatureFlagContext, RuntimeFeatureFlagProvider, RuntimeSchedulerAdapter } from "@slopmissle/runtime";
${schedulerImport}

export const runtimeAssemblyManifest = ${JSON.stringify(manifest, null, 2)} as const;

export interface RuntimePersistenceAdapter {
${persistenceMethods}
}

export interface RuntimeIntegrationAdapters {
${integrationProperties}
}

export type RuntimeBlobAdapter = AssetStorageAdapter;

export interface RuntimeBlobAdapters {
${blobProperties}
}

export interface RuntimeCacheAdapters {
${cacheProperties}
}

export interface RuntimeKeyValueAdapters {
${keyValueProperties}
}

export interface RuntimeConfiguration {
${configurationProperties}
}

export interface RuntimeFeatureFlags {
${featureFlagProperties}
}

export async function resolveRuntimeFeatureFlags(
  provider: RuntimeFeatureFlagProvider,
  context: RuntimeFeatureFlagContext,
): Promise<RuntimeFeatureFlags> {
  const snapshot = await createRuntimeFeatureFlagSnapshot(runtimeAssemblyManifest.featureFlags, provider, context);
  return snapshot.values as unknown as RuntimeFeatureFlags;
}

export interface RuntimeBootstrapInput {
  adapters: {
    persistence: RuntimePersistenceAdapter;
    integrations: RuntimeIntegrationAdapters;
${hasBlobAdapters ? "    blobs: RuntimeBlobAdapters;" : ""}
${hasCacheAdapters ? "    caches: RuntimeCacheAdapters;" : ""}
${hasKeyValueAdapters ? "    keyValues: RuntimeKeyValueAdapters;" : ""}
${hasSchedules ? "    scheduler: RuntimeSchedulerAdapter;" : ""}
  };
  configuration: RuntimeConfiguration;
}

${schedulerAdapter ? `export interface RuntimeSchedulerFactoryOptions {
  instanceId?: string;
  initializeSchema?: boolean;
  onError?: (error: Error) => void;
}

export interface RuntimeBootstrapFactoryInput {
  adapters: Omit<RuntimeBootstrapInput["adapters"], "scheduler">;
  configuration: RuntimeConfiguration;
  scheduler?: RuntimeSchedulerFactoryOptions;
}
` : ""}

function requireRecord(
  value: unknown,
  path: string,
): asserts value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(\`Missing runtime object: \${path}\`);
  }
}

function requireMethod(
  value: Record<string, unknown>,
  method: string,
  path: string,
): void {
  if (typeof value[method] !== "function") {
    throw new Error(\`Missing runtime adapter method: \${path}.\${method}\`);
  }
}

function requireConfiguration(
  configuration: Record<string, unknown>,
  key: string,
  expectedType: "string" | "number" | "boolean",
): void {
  if (typeof configuration[key] !== expectedType || (expectedType === "string" && configuration[key] === "")) {
    throw new Error(\`Missing runtime configuration value: \${key}\`);
  }
}

export function resolveRuntimeEnvironment(
  environment: Readonly<Record<string, string | undefined>>,
): RuntimeConfiguration {
  return resolveEnvironmentConfiguration(runtimeAssemblyManifest.configurations, environment) as unknown as RuntimeConfiguration;
}

export function validateRuntimeBootstrap(
  candidate: unknown,
): asserts candidate is RuntimeBootstrapInput {
  requireRecord(candidate, "runtime");
  requireRecord(candidate.adapters, "adapters");
  requireRecord(candidate.adapters.persistence, "adapters.persistence");
  requireRecord(candidate.adapters.integrations, "adapters.integrations");
${hasBlobAdapters ? "  requireRecord(candidate.adapters.blobs, \"adapters.blobs\");" : ""}
${hasCacheAdapters ? "  requireRecord(candidate.adapters.caches, \"adapters.caches\");" : ""}
${hasKeyValueAdapters ? "  requireRecord(candidate.adapters.keyValues, \"adapters.keyValues\");" : ""}
${hasSchedules ? "  requireRecord(candidate.adapters.scheduler, \"adapters.scheduler\");" : ""}
  requireRecord(candidate.configuration, "configuration");
  const input = candidate as unknown as {
    adapters: {
      persistence: Record<string, unknown>;
      integrations: Record<string, Record<string, unknown>>;
${hasBlobAdapters ? "      blobs: Record<string, Record<string, unknown>>;" : ""}
${hasCacheAdapters ? "      caches: Record<string, Record<string, unknown>>;" : ""}
${hasKeyValueAdapters ? "      keyValues: Record<string, Record<string, unknown>>;" : ""}
${hasSchedules ? "      scheduler: Record<string, unknown>;" : ""}
    };
    configuration: Record<string, unknown>;
  };
${persistenceChecks}
${outboxPersistenceCheck}
${integrationChecks}
${blobChecks}
${cacheChecks}
${keyValueChecks}
${hasSchedules ? `["register", "start", "health", "drain", "stop"].forEach((method) => requireMethod(input.adapters.scheduler, method, "adapters.scheduler"));` : ""}
${configurationChecks}
}

export function bootstrapRuntime(candidate: unknown): RuntimeBootstrapInput {
  validateRuntimeBootstrap(candidate);
  return candidate;
}
${schedulerAdapter ? `
export async function createRuntimeBootstrap(
  input: RuntimeBootstrapFactoryInput,
): Promise<RuntimeBootstrapInput> {
  const schedulerOptions = input.scheduler;
  const scheduler = await createConfiguredSchedulerAdapter({
    ${schedulerConnectionOption}: input.configuration[${JSON.stringify(schedulerAdapter.connectionConfigurationKey)}],
    pollIntervalMs: ${schedulerAdapter.pollIntervalMs},
    leaseMs: ${schedulerAdapter.leaseMs},
    batchSize: ${schedulerAdapter.batchSize},
    ...(schedulerOptions?.instanceId === undefined ? {} : { instanceId: schedulerOptions.instanceId }),
    ...(schedulerOptions?.initializeSchema === undefined ? {} : { initializeSchema: schedulerOptions.initializeSchema }),
    ...(schedulerOptions?.onError === undefined ? {} : { onError: schedulerOptions.onError }),
  });
  const runtime: RuntimeBootstrapInput = {
    adapters: { ...input.adapters, scheduler },
    configuration: input.configuration,
  };
  validateRuntimeBootstrap(runtime);
  return runtime;
}
` : ""}
`;
}

export interface RuntimeConformanceEmitterOptions {
  bootstrapModuleSpecifier?: string;
}

export function emitAdapterConformanceHarness(
  manifest: RuntimeAssemblyManifest,
  options: RuntimeConformanceEmitterOptions = {},
): string {
  const schedules = manifest.schedules ?? [];
  const hasSchedules = schedules.length > 0;
  const bootstrapModuleSpecifier =
    options.bootstrapModuleSpecifier ?? "./runtime.bootstrap.js";
  const persistenceProbes = manifest.persistence.operations
    .map(
      (operation) =>
        `    ${JSON.stringify(operation)}(adapter: RuntimePersistenceAdapter): void | Promise<void>;`,
    )
    .join("\n");
  const integrationProbes = manifest.integrations
    .map((integration) => {
      const operations = integration.operations
        .map(
          (operation) =>
            `      ${JSON.stringify(operation)}(\n        adapter: RuntimeIntegrationAdapters[${JSON.stringify(integration.name)}],\n        configuration: string,\n      ): void | Promise<void>;`,
        )
        .join("\n");
      return `    ${JSON.stringify(integration.name)}: {\n${operations}\n    };`;
    })
    .join("\n");
  const persistenceChecks = manifest.persistence.operations.map(
    (operation) => `    {
      kind: "persistence" as const,
      adapter: ${JSON.stringify(manifest.persistence.name)},
      operation: ${JSON.stringify(operation)},
      run: () => probes.persistence[${JSON.stringify(operation)}](runtime.adapters.persistence),
    },`,
  );
  const integrationChecks = manifest.integrations.flatMap((integration) =>
    integration.operations.map(
      (operation) => `    {
      kind: "integration" as const,
      adapter: ${JSON.stringify(integration.name)},
      operation: ${JSON.stringify(operation)},
      run: () => probes.integrations[${JSON.stringify(integration.name)}][${JSON.stringify(operation)}](
        runtime.adapters.integrations[${JSON.stringify(integration.name)}],
        runtime.configuration[${JSON.stringify(integration.configurationKey)}],
      ),
    },`,
    ),
  );
  const schedulerChecks = hasSchedules
    ? [`    {
      kind: "scheduler" as const,
      adapter: "scheduler",
      operation: "register-lifecycle",
      run: () => probes.scheduler(
        runtime.adapters.scheduler,
        ${JSON.stringify(schedules, null, 2)},
      ),
    },`]
    : [];

  return `// Generated from a target-specific runtime assembly. Do not edit.
import {
  runAdapterConformanceChecks,
  type AdapterConformanceReport,
  type RuntimeDiagnosticObserver,
${hasSchedules ? "  type RuntimeScheduleDefinition,\n  type RuntimeSchedulerAdapter," : ""}
} from "@slopmissle/runtime";
import {
  bootstrapRuntime,
  type RuntimeBootstrapInput,
  type RuntimeIntegrationAdapters,
  type RuntimePersistenceAdapter,
} from ${JSON.stringify(bootstrapModuleSpecifier)};

export interface AdapterConformanceProbes {
  persistence: {
${persistenceProbes}
  };
  integrations: {
${integrationProbes}
  };
${hasSchedules ? "  scheduler(adapter: RuntimeSchedulerAdapter, schedules: readonly RuntimeScheduleDefinition[]): void | Promise<void>;" : ""}
}

export async function runAdapterConformance(
  candidate: unknown,
  probes: AdapterConformanceProbes,
  diagnostics?: RuntimeDiagnosticObserver,
): Promise<AdapterConformanceReport> {
  const runtime: RuntimeBootstrapInput = bootstrapRuntime(candidate);
  return runAdapterConformanceChecks(${JSON.stringify(manifest.target.name)}, [
${[...persistenceChecks, ...integrationChecks, ...schedulerChecks].join("\n")}
  ], diagnostics);
}
`;
}

export interface ApplicationRuntimeCompositionEmitterOptions {
  applicationModuleSpecifier?: string;
  bootstrapModuleSpecifier?: string;
}

export function emitApplicationRuntimeComposition(
  manifest: RuntimeAssemblyManifest,
  options: ApplicationRuntimeCompositionEmitterOptions = {},
): string {
  const applicationModuleSpecifier =
    options.applicationModuleSpecifier ?? "./application.js";
  const bootstrapModuleSpecifier =
    options.bootstrapModuleSpecifier ?? "./runtime.bootstrap.js";
  const persistenceOperations = new Set(manifest.persistence.operations);
  const hasQueryCaches = manifest.cacheAdapters.length > 0;
  const hasAudits = manifest.audits.length > 0;
  const hasOutbox = manifest.outbox !== undefined;
  const queryCacheManifest = {
    caches: manifest.cacheAdapters.map((adapter) => ({
      id: adapter.cacheId,
      kind: "queryCache" as const,
      name: adapter.cacheName,
      queryId: adapter.queryId,
      queryName: adapter.queryName,
      keyFields: adapter.keyFields,
      ttlSeconds: adapter.ttlSeconds,
      ...(adapter.staleWhileRevalidateSeconds === undefined
        ? {}
        : { staleWhileRevalidateSeconds: adapter.staleWhileRevalidateSeconds }),
      stampede: adapter.stampede,
      invalidationEvents: adapter.invalidationEvents,
    })),
  };
  const unsupported = (operation: string) =>
    `return observeSync("persistence.${operation}", { adapter: ${JSON.stringify(manifest.persistence.name)}, operation: ${JSON.stringify(operation)} }, () => {
        throw new Error(${JSON.stringify(`Runtime target ${manifest.target.name} does not require persistence operation ${operation}`)});
      });`;

  const queryBody = persistenceOperations.has("query")
    ? `return observeAsync("persistence.query", { adapter: ${JSON.stringify(manifest.persistence.name)}, operation: "query", query }, () =>
        ${hasQueryCaches ? "queryCache.read<TResult>(query, parameters, () => " : ""}runtime.adapters.persistence.query<TResult>({ query, descriptor, parameters, ...(authorization ? { authorization } : {}) })${hasQueryCaches ? ", authorization ? { principal: authorization.principal, permission: authorization.permission } : null)" : ""},
      );`
    : unsupported("query");
  const transactionBody = persistenceOperations.has("transaction")
    ? `return observeAsync("persistence.transaction", { adapter: ${JSON.stringify(manifest.persistence.name)}, operation: "transaction", scope: _scope }, async () => {
        const result = await runtime.adapters.persistence.transaction(work);
        ${hasQueryCaches ? "await queryCache.invalidateAll();" : ""}
        return result;
      });`
    : unsupported("transaction");
  const createBody = persistenceOperations.has("create")
    ? `return observeAsync("persistence.create", { adapter: ${JSON.stringify(manifest.persistence.name)}, operation: "create", entity }, async () => {
        const result = await runtime.adapters.persistence.create<TEntity>(entity, values);
        ${hasQueryCaches ? "await queryCache.invalidateAll();" : ""}
        return result;
      });`
    : unsupported("create");
  const updateBody = persistenceOperations.has("update")
    ? `return observeAsync("persistence.update", { adapter: ${JSON.stringify(manifest.persistence.name)}, operation: "update", entity }, async () => {
        const result = await runtime.adapters.persistence.update<TEntity>(entity, key, changes);
        ${hasQueryCaches ? "await queryCache.invalidateAll();" : ""}
        return result;
      });`
    : unsupported("update");
  const deleteBody = persistenceOperations.has("delete")
    ? `return observeAsync("persistence.delete", { adapter: ${JSON.stringify(manifest.persistence.name)}, operation: "delete", entity }, async () => {
        await runtime.adapters.persistence.delete(entity, key);
        ${hasQueryCaches ? "await queryCache.invalidateAll();" : ""}
      });`
    : unsupported("delete");

  return `// Generated from a target-specific runtime assembly. Do not edit.
import { applicationAuthorization, type ApplicationRuntime, type AuthorizationContext, type Principal } from ${JSON.stringify(applicationModuleSpecifier)};
import { createAuthorizationEngineFromManifest, createQueryResultCacheRuntime, createRuntimeAudit, type AuditDefinition, type AuthorizationManifest, type QueryCacheAdapter, type QueryCacheManifest, type RuntimeAuditSink, type RuntimeDiagnosticObserver } from "@slopmissle/runtime";
import {
  bootstrapRuntime,
  type RuntimeIntegrationAdapters,
} from ${JSON.stringify(bootstrapModuleSpecifier)};

export interface RuntimePlatformServices {
  authorize(principal: Principal, capability: string): Promise<void>;
  authorizeResource?(principal: Principal, permission: string, resource: Record<string, unknown>, context?: AuthorizationContext): Promise<void>;
  loadAuthorizationResource?(entity: string, key: unknown): Promise<Record<string, unknown>>;
  emit<TEvent extends object>(event: string, payload: TEvent): Promise<void>;
  aggregate(operation: string, value: unknown): unknown;
  audit?: RuntimeAuditSink;
  auditContext?(): { correlationId?: string } | undefined;
}

function requireService(
  services: RuntimePlatformServices,
  name: keyof RuntimePlatformServices,
): void {
  if (typeof services?.[name] !== "function") {
    throw new Error(\`Missing runtime platform service: \${String(name)}\`);
  }
}

export function composeApplicationRuntime(
  candidate: unknown,
  services: RuntimePlatformServices,
  diagnostics?: RuntimeDiagnosticObserver,
): ApplicationRuntime {
  const runtime = bootstrapRuntime(candidate);
  const authorizationEngine = createAuthorizationEngineFromManifest(
    applicationAuthorization as unknown as AuthorizationManifest,
  );
  requireService(services, "authorize");
${hasOutbox ? "" : '  requireService(services, "emit");'}
  requireService(services, "aggregate");
${hasAudits ? `  if (!services.audit || services.audit.atomicity !== "transactional" || typeof services.audit.append !== "function") {
    throw new Error("Missing runtime platform service: audit.append");
  }` : ""}
  const integrations = runtime.adapters.integrations as unknown as Record<
    string,
    Record<string, (input: unknown) => Promise<unknown>>
  >;
${hasQueryCaches ? `  const cacheAdapters = ${JSON.stringify(Object.fromEntries(manifest.cacheAdapters.map((adapter) => [adapter.cacheId, adapter.cacheName])))} as Record<string, string>;
  const selectedCacheAdapters = runtime.adapters.caches as unknown as Record<string, QueryCacheAdapter>;
  const cacheAdapter: QueryCacheAdapter = {
    read: (cacheId, key, now) => selectedCacheAdapters[cacheAdapters[cacheId]!]!.read(cacheId, key, now),
    write: (input) => selectedCacheAdapters[cacheAdapters[input.cacheId]!]!.write(input),
    invalidate: (cacheId) => selectedCacheAdapters[cacheAdapters[cacheId]!]!.invalidate(cacheId),
  };
  const queryCache = createQueryResultCacheRuntime(
    ${JSON.stringify(queryCacheManifest, null, 2)} as QueryCacheManifest,
    cacheAdapter,
  );` : ""}
  const audit = createRuntimeAudit({
    definitions: ${JSON.stringify(manifest.audits, null, 2)} as AuditDefinition[],
    sink: services.audit ?? { atomicity: "transactional", append: () => { throw new Error("Audit sink is unavailable"); } },
    ...(services.auditContext ? { context: services.auditContext } : {}),
  });
  const observeAsync = <TResult>(
    subject: string,
    attributes: Record<string, string | number | boolean>,
    work: () => Promise<TResult>,
  ): Promise<TResult> =>
    diagnostics
      ? diagnostics.asyncSpan({ kind: "operation", subject, attributes }, work)
      : work();
  const observeSync = <TResult>(
    subject: string,
    attributes: Record<string, string | number | boolean>,
    work: () => TResult,
  ): TResult =>
    diagnostics
      ? diagnostics.syncSpan({ kind: "operation", subject, attributes }, work)
      : work();

  const composed: ApplicationRuntime = {
    audit(invocation, authorize, mutate) {
      return observeAsync(
        "platform.audit",
        { operation: "audit", policy: invocation.policy, action: invocation.action },
        () => audit.execute(invocation, authorize, mutate),
      );
    },
    authorize(principal, capability) {
      return observeAsync(
        "platform.authorize",
        { operation: "authorize", capability },
        () => services.authorize(principal, capability),
      );
    },
    authorizeResource(principal, permission, resource, context) {
      return observeAsync(
        "platform.authorizeResource",
        { operation: "authorizeResource", permission },
        async () => {
          if (services.authorizeResource) {
            await services.authorizeResource(principal, permission, resource, context);
            return;
          }
          authorizationEngine.assert(permission, { principal, resource, ...(context ? { context } : {}) });
        },
      );
    },
    loadAuthorizationResource(entity, key) {
      return observeAsync(
        "platform.loadAuthorizationResource",
        { operation: "loadAuthorizationResource", entity },
        async () => {
          if (!services.loadAuthorizationResource) {
            throw new Error("Missing runtime platform service: loadAuthorizationResource");
          }
          return services.loadAuthorizationResource(entity, key);
        },
      );
    },
    query<TResult>(
      query: string,
      descriptor: unknown,
      parameters: Record<string, unknown>,
      authorization?: { principal: Principal; permission: string; predicate: unknown },
    ) {
      ${queryBody}
    },
    transaction<TResult>(_scope: string, work: () => Promise<TResult>) {
      ${transactionBody}
    },
    create<TEntity>(entity: string, values: Record<string, unknown>) {
      ${createBody}
    },
    update<TEntity>(
      entity: string,
      key: unknown,
      changes: Record<string, unknown>,
    ) {
      ${updateBody}
    },
    delete(entity, key) {
      ${deleteBody}
    },
    invoke<TResult>(
      integration: string,
      operation: string,
      input: Record<string, unknown>,
    ) {
      return observeAsync(
        "integration.invoke",
        { adapter: integration, operation },
        async () => {
          const adapter = integrations[integration];
          const handler = adapter?.[operation];
          if (!adapter || typeof handler !== "function") {
            throw new Error(\`Unknown runtime integration operation: \${integration}.\${operation}\`);
          }
          return handler.call(adapter, input) as Promise<TResult>;
        },
      );
    },
    aggregate(operation, value) {
      return observeSync(
        "platform.aggregate",
        { operation },
        () => services.aggregate(operation, value),
      );
    },
    emit<TEvent extends object>(event: string, payload: TEvent) {
      return observeAsync(
        "platform.emit",
        { operation: "emit", event },
        async () => {
          ${hasOutbox
            ? `await runtime.adapters.persistence.enqueueOutbox(event, payload, { maxAttempts: ${Math.max(1, (manifest.outbox?.retries ?? 0) + 1)} });`
            : "await services.emit(event, payload);"}
          ${hasQueryCaches ? "await queryCache.invalidateEvent(event);" : ""}
        },
      );
    },
  };
  return composed;
}

export type ComposedIntegrationAdapters = RuntimeIntegrationAdapters;
`;
}

export interface RuntimeLifecycleEmitterOptions {
  compositionModuleSpecifier?: string;
  bootstrapModuleSpecifier?: string;
}

export function emitRuntimeLifecycleHost(
  manifest: RuntimeAssemblyManifest,
  options: RuntimeLifecycleEmitterOptions = {},
): string {
  const compositionModuleSpecifier =
    options.compositionModuleSpecifier ?? "./runtime.composition.js";
  const bootstrapModuleSpecifier = options.bootstrapModuleSpecifier ?? "./runtime.bootstrap.js";
  const schedules = manifest.schedules ?? [];
  const hasSchedules = schedules.length > 0;
  const scheduledJobs = [...new Set(schedules.flatMap((schedule) => schedule.jobs))].sort();
  const scheduledIdempotency = manifest.idempotencyPolicies.flatMap((policy) => {
    if (policy.targetKind !== "job" || !scheduledJobs.includes(policy.targetName)) return [];
    const adapter = manifest.keyValueAdapters.find((candidate) => candidate.storeId === policy.storeId);
    return adapter ? [{ policy, adapter }] : [];
  });
  const scheduledIdempotencyInitializers = scheduledIdempotency
    .map(({ policy, adapter }, index) => `  const scheduledIdempotency${index} = createKeyValueRuntimeIdempotencyCoordinator(
    createKeyValueRuntime(
      ${JSON.stringify({
        id: adapter.storeId,
        kind: "keyValueStore",
        name: adapter.storeName,
        namespaces: adapter.namespaces,
        durability: adapter.durability,
        operations: adapter.operations,
      }, null, 2)},
      bootstrapped.adapters.keyValues[${JSON.stringify(adapter.storeName)}],
    ),
    { namespace: ${JSON.stringify(policy.namespace)}, retentionMs: ${policy.retentionSeconds * 1_000} },
  );`)
    .join("\n");
  const scheduledIdempotencyCases = scheduledIdempotency
    .map(({ policy }, index) => `          if (job === ${JSON.stringify(policy.targetName)}) return scheduledIdempotency${index}.execute(
            { kind: "job", name: job },
            input.idempotencyKey,
            execute,
            { retentionMs: ${policy.retentionSeconds * 1_000} },
          );`)
    .join("\n");
  const integrationHooks = manifest.integrations
    .map(
      (integration) =>
        `    ${JSON.stringify(integration.name)}: RuntimeLifecycleAdapter;`,
    )
    .join("\n");
  const integrationParticipants = manifest.integrations
    .map(
      (integration) => `    {
      name: ${JSON.stringify(`integration:${integration.name}`)},
      start: () => lifecycle.integrations[${JSON.stringify(integration.name)}].start(),
      health: () => lifecycle.integrations[${JSON.stringify(integration.name)}].health(),
      drain: () => lifecycle.integrations[${JSON.stringify(integration.name)}].drain(),
      stop: () => lifecycle.integrations[${JSON.stringify(integration.name)}].stop(),
    },`,
    )
    .join("\n");

  return `// Generated from a target-specific runtime assembly. Do not edit.
import {
${scheduledIdempotency.length > 0 ? "  createKeyValueRuntime,\n  createKeyValueRuntimeIdempotencyCoordinator," : ""}
  createRuntimeLifecycleController,
  createRuntimeSchedulerParticipant,
  type RuntimeDiagnosticObserver,
  type RuntimeLifecycleAdapter,
  type RuntimeLifecycleController,
  type RuntimeLifecycleParticipant,
  type RuntimeScheduledJobInput,
} from "@slopmissle/runtime";
${hasSchedules ? `import { bootstrapRuntime } from ${JSON.stringify(bootstrapModuleSpecifier)};` : ""}
import {
  composeApplicationRuntime,
  type RuntimePlatformServices,
} from ${JSON.stringify(compositionModuleSpecifier)};

export interface ApplicationLifecycleAdapters {
  persistence: RuntimeLifecycleAdapter;
  integrations: {
${integrationHooks}
  };
  platform: RuntimeLifecycleAdapter;
  workers?: readonly RuntimeLifecycleParticipant[];
}

export interface ApplicationRuntimeHost {
  runtime: ReturnType<typeof composeApplicationRuntime>;
  lifecycle: RuntimeLifecycleController;
}

export type ApplicationScheduledJobName = ${scheduledJobs.map((job) => JSON.stringify(job)).join(" | ") || "never"};
export type ApplicationScheduledJobHandlers = {
  [TJob in ApplicationScheduledJobName]: (input: RuntimeScheduledJobInput) => void | Promise<void>;
};

export function createApplicationRuntimeHost(
  candidate: unknown,
  services: RuntimePlatformServices,
  lifecycle: ApplicationLifecycleAdapters,
${hasSchedules ? "  scheduledJobs: ApplicationScheduledJobHandlers,\n" : ""}  diagnostics?: RuntimeDiagnosticObserver,
): ApplicationRuntimeHost {
  const runtime = composeApplicationRuntime(candidate, services, diagnostics);
${hasSchedules ? "  const bootstrapped = bootstrapRuntime(candidate);" : ""}
${scheduledIdempotencyInitializers}
  const controller = createRuntimeLifecycleController(${JSON.stringify(manifest.target.name)}, [
    {
      name: ${JSON.stringify(`persistence:${manifest.persistence.name}`)},
      start: () => lifecycle.persistence.start(),
      health: () => lifecycle.persistence.health(),
      drain: () => lifecycle.persistence.drain(),
      stop: () => lifecycle.persistence.stop(),
    },
${integrationParticipants}
    {
      name: "platform",
      start: () => lifecycle.platform.start(),
      health: () => lifecycle.platform.health(),
      drain: () => lifecycle.platform.drain(),
      stop: () => lifecycle.platform.stop(),
    },
    ...(lifecycle.workers ?? []),
${hasSchedules ? `    createRuntimeSchedulerParticipant(
      ${JSON.stringify(schedules, null, 2)},
      bootstrapped.adapters.scheduler,
      {
        dispatch: (job, input) => {
          const handler = scheduledJobs[job as ApplicationScheduledJobName];
          if (!handler) throw new Error(\`Missing scheduled job handler: \${job}\`);
          const execute = () => Promise.resolve(handler(input));
${scheduledIdempotencyCases}
          return execute();
        },
      },
      diagnostics,
    ),` : ""}
  ], diagnostics);
  return { runtime, lifecycle: controller };
}
`;
}

export function emitRuntimeDiagnostics(
  manifest: RuntimeAssemblyManifest,
): string {
  return `// Generated from a target-specific runtime assembly. Do not edit.
import {
  createRuntimeDiagnosticObserver,
  runtimeDiagnosticEventSchema,
  type RuntimeDiagnosticObserver,
  type RuntimeDiagnosticObserverOptions,
  type RuntimeDiagnosticSink,
} from "@slopmissle/runtime";

export { runtimeDiagnosticEventSchema };

export function createApplicationDiagnostics(
  sink: RuntimeDiagnosticSink,
  options: RuntimeDiagnosticObserverOptions = {},
): RuntimeDiagnosticObserver {
  return createRuntimeDiagnosticObserver(${JSON.stringify(manifest.target.name)}, sink, options);
}
`;
}

export function emitRuntimeCodecs(
  ir: ApplicationIr,
  manifest: RuntimeAssemblyManifest,
): string {
  const document = createRuntimeCodecDocument(ir, manifest);
  return `// Generated runtime JSON codecs. Do not edit.
import type { RuntimeCodecDocument } from "@slopmissle/runtime";

export const runtimeCodecDocument = ${JSON.stringify(document, null, 2)} as const satisfies RuntimeCodecDocument;
`;
}

function openApiSchema(schema: RuntimeJsonSchema): Record<string, unknown> {
  if ("$ref" in schema) {
    return { $ref: schema.$ref.replace("#/$defs/", "#/components/schemas/") };
  }
  if ("anyOf" in schema) {
    return { anyOf: schema.anyOf.map(openApiSchema) };
  }
  if (schema.type === "unknown") return {};
  if (schema.type === "array") {
    return { type: "array", items: openApiSchema(schema.items) };
  }
  if (schema.type === "object") {
    return {
      type: "object",
      properties: Object.fromEntries(
        Object.entries(schema.properties).map(([name, property]) => [
          name,
          openApiSchema(property),
        ]),
      ),
      required: [...schema.required],
      additionalProperties: schema.additionalProperties,
    };
  }
  return { ...schema };
}

export interface OpenApiEmitterOptions {
  basePath?: string;
}

export function emitOpenApi(
  ir: ApplicationIr,
  manifest: RuntimeAssemblyManifest,
  options: OpenApiEmitterOptions = {},
): string {
  const codecs = createRuntimeCodecDocument(ir, manifest);
  const application = ir.nodes.find((node) => node.kind === "application");
  const basePath = (options.basePath ?? "/runtime").replace(/\/+$/, "");
  const errorSchema = {
    type: "object",
    properties: {
      ok: { type: "boolean", const: false },
      error: {
        type: "object",
        properties: {
          code: { type: "string" },
          message: { type: "string" },
          issues: {
            type: "array",
            items: {
              type: "object",
              properties: {
                path: { type: "string" },
                code: { type: "string" },
                expected: { type: "string" },
              },
              required: ["path", "code", "expected"],
              additionalProperties: false,
            },
          },
        },
        required: ["code", "message"],
        additionalProperties: false,
      },
    },
    required: ["ok", "error"],
    additionalProperties: false,
  };
  const response = (description: string) => ({
    description,
    content: { "application/json": { schema: errorSchema } },
  });
  const paths: Record<string, unknown> = {};
  for (const codec of codecs.entrypoints) {
    const plural = codec.kind === "query"
      ? "queries"
      : codec.kind === "action"
        ? "actions"
        : "jobs";
    const path = `${basePath}/${plural}/${encodeURIComponent(codec.name)}`;
    const idempotencyRequired = manifest.idempotencyPolicies.some((policy) =>
      policy.targetName === codec.name && policy.requirement === "required"
    );
    const successProperties: Record<string, unknown> = {
      ok: { type: "boolean", const: true },
    };
    const successRequired = ["ok"];
    if ("result" in codec && codec.result) {
      successProperties.result = openApiSchema(codec.result);
      successRequired.push("result");
    }
    paths[path] = {
      post: {
        operationId: `${codec.kind}_${codec.name}`,
        tags: [codec.kind],
        summary: `${codec.kind} ${codec.name}`,
        "x-entrypoint-kind": codec.kind,
        "x-authenticated": codec.authenticated,
        ...(codec.authenticated && ir.authentication
          ? { security: [{ applicationSession: [] }] }
          : {}),
        parameters: [
          {
            name: "x-correlation-id",
            in: "header",
            required: false,
            schema: { type: "string" },
          },
          {
            name: "x-parent-span-id",
            in: "header",
            required: false,
            schema: { type: "string" },
          },
          {
            name: "x-deadline-at",
            in: "header",
            required: false,
            schema: { type: "integer", minimum: 0 },
          },
          {
            name: "idempotency-key",
            in: "header",
            required: idempotencyRequired,
            schema: { type: "string" },
          },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: { input: openApiSchema(codec.input) },
                required: ["input"],
                additionalProperties: false,
              },
            },
          },
        },
        responses: {
          "200": {
            description: "Entrypoint completed",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: successProperties,
                  required: successRequired,
                  additionalProperties: false,
                },
              },
            },
          },
          "400": response("Invalid request or invocation control"),
          ...(codec.authenticated ? { "401": response("Authentication required") } : {}),
          "404": response("Route or entrypoint not found"),
          "415": response("Unsupported media type"),
          "429": response("Entrypoint concurrency limit exceeded"),
          "499": response("Invocation cancelled"),
          "500": response("Internal or result-validation failure"),
          "504": response("Invocation deadline exceeded"),
        },
      },
    };
  }
  if (ir.authentication) {
    const authPath = "/auth";
    const authenticationRequest = (
      operationId: string,
      properties: Record<string, unknown>,
      required: string[],
      successStatus = "200",
    ) => ({
      post: {
        operationId,
        tags: ["authentication"],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  input: {
                    type: "object",
                    properties,
                    required,
                    additionalProperties: false,
                  },
                },
                required: ["input"],
                additionalProperties: false,
              },
            },
          },
        },
        responses: {
          [successStatus]: { description: "Authentication operation completed" },
          "400": response("Invalid authentication request"),
          "401": response("Authentication failed"),
          "403": response("Authentication is not permitted"),
          "404": response("Authentication provider or route not found"),
        },
      },
    });
    for (const provider of ir.authentication.providers) {
      const encoded = encodeURIComponent(provider.name);
      if (provider.kind === "password") {
        const credentials = {
          identifier: { type: "string" },
          password: { type: "string", minLength: provider.minimumLength, maxLength: provider.maximumLength },
        };
        paths[`${authPath}/password/${encoded}/sign-up`] = authenticationRequest(
          `authentication_${provider.name}_signUp`, credentials, ["identifier", "password"],
          provider.requireVerifiedIdentifier ? "202" : "200",
        );
        paths[`${authPath}/password/${encoded}/sign-in`] = authenticationRequest(
          `authentication_${provider.name}_signIn`, credentials, ["identifier", "password"],
        );
        paths[`${authPath}/password/${encoded}/verify`] = authenticationRequest(
          `authentication_${provider.name}_verify`, { token: { type: "string" } }, ["token"],
        );
        paths[`${authPath}/password/${encoded}/request-reset`] = authenticationRequest(
          `authentication_${provider.name}_requestReset`, { identifier: { type: "string" } }, ["identifier"],
        );
        paths[`${authPath}/password/${encoded}/reset`] = authenticationRequest(
          `authentication_${provider.name}_reset`, {
            token: { type: "string" },
            password: { type: "string", minLength: provider.minimumLength, maxLength: provider.maximumLength },
          }, ["token", "password"],
        );
      } else {
        paths[`${authPath}/oidc/${encoded}/start`] = authenticationRequest(
          `authentication_${provider.name}_start`, { redirectUri: { type: "string", format: "uri" } }, ["redirectUri"],
        );
        paths[`${authPath}/oidc/${encoded}/callback`] = authenticationRequest(
          `authentication_${provider.name}_callback`, {
            redirectUri: { type: "string", format: "uri" },
            transaction: { type: "string" },
            parameters: { type: "object", additionalProperties: { type: "string" } },
          }, ["redirectUri", "transaction", "parameters"],
        );
      }
    }
    paths[`${authPath}/session`] = {
      get: {
        operationId: "authentication_session",
        tags: ["authentication"],
        ...(ir.authentication ? { security: [{ applicationSession: [] }] } : {}),
        responses: { "200": { description: "Current principal or null" } },
      },
    };
    paths[`${authPath}/sign-out`] = {
      post: {
        operationId: "authentication_signOut",
        tags: ["authentication"],
        ...(ir.authentication ? { security: [{ applicationSession: [] }] } : {}),
        responses: { "200": { description: "Session revoked" } },
      },
    };
  }
  const assets = ir.nodes.filter((node) => node.kind === "asset");
  const protectedAssets = assets.some((asset) => asset.access !== "public");
  for (const asset of assets) {
    paths[`/assets/${encodeURIComponent(asset.name)}/uploads`] = {
      post: {
        operationId: `asset_${asset.name}_beginUpload`,
        tags: ["assets"],
        ...(ir.authentication ? { security: [{ applicationSession: [] }] } : {}),
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  input: {
                    type: "object",
                    properties: {
                      filename: { type: "string" },
                      contentType: { type: "string", enum: asset.mediaTypes },
                      size: { type: "integer", minimum: 0, maximum: asset.maximumBytes },
                      checksum: { type: "string" },
                    },
                    required: ["filename", "contentType", "size"],
                    additionalProperties: false,
                  },
                },
                required: ["input"],
                additionalProperties: false,
              },
            },
          },
        },
        responses: {
          "201": { description: "Asset metadata and a time-limited upload grant" },
          "400": response("Asset constraints were not satisfied"),
          "401": response("Authentication required"),
          "403": response("Asset upload denied"),
        },
      },
    };
  }
  if (assets.length > 0) {
    paths["/assets/{assetId}"] = {
      get: {
        operationId: "asset_metadata",
        tags: ["assets"],
        ...(ir.authentication && protectedAssets ? { security: [{ applicationSession: [] }] } : {}),
        parameters: [{ name: "assetId", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Authorized asset metadata" }, "404": response("Asset not found") },
      },
      delete: {
        operationId: "asset_delete",
        tags: ["assets"],
        ...(ir.authentication ? { security: [{ applicationSession: [] }] } : {}),
        parameters: [{ name: "assetId", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Asset deleted" }, "403": response("Asset deletion denied") },
      },
    };
    paths["/assets/{assetId}/download"] = {
      post: {
        operationId: "asset_beginDownload",
        tags: ["assets"],
        ...(ir.authentication && protectedAssets ? { security: [{ applicationSession: [] }] } : {}),
        parameters: [{ name: "assetId", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Time-limited authorized download grant" }, "409": response("Asset is not ready") },
      },
    };
    paths["/assets/{assetId}/complete"] = {
      post: {
        operationId: "asset_completeUpload",
        tags: ["assets"],
        ...(ir.authentication ? { security: [{ applicationSession: [] }] } : {}),
        parameters: [{ name: "assetId", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Direct upload verified and completed" }, "409": response("Asset bytes are not available") },
      },
    };
    paths["/assets/uploads/{grant}"] = {
      put: {
        operationId: "asset_proxyUpload",
        tags: ["asset-transfer"],
        parameters: [{ name: "grant", in: "path", required: true, schema: { type: "string" } }],
        requestBody: { required: true, content: { "application/octet-stream": { schema: { type: "string", format: "binary" } } } },
        responses: { "200": { description: "Upload completed" }, "401": response("Upload grant invalid or expired") },
      },
    };
    paths["/assets/downloads/{grant}"] = {
      get: {
        operationId: "asset_proxyDownload",
        tags: ["asset-transfer"],
        parameters: [{ name: "grant", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Asset bytes" }, "401": response("Download grant invalid or expired") },
      },
    };
  }
  const document = {
    openapi: "3.1.0",
    info: {
      title: `${application?.name ?? "Application"} Runtime API`,
      version: "1.0.0",
    },
    paths,
    components: {
      schemas: Object.fromEntries(
        Object.entries(codecs.definitions).map(([name, schema]) => [
          name,
          openApiSchema(schema),
        ]),
      ),
      ...(ir.authentication
        ? {
            securitySchemes: {
              applicationSession: ir.authentication.session.transport === "cookie"
                ? { type: "apiKey", in: "cookie", name: ir.authentication.session.cookieName }
                : { type: "http", scheme: "bearer" },
            },
          }
        : {}),
    },
  };
  return `${JSON.stringify(document, null, 2)}\n`;
}

export interface HttpJsonClientEmitterOptions {
  applicationModuleSpecifier?: string;
  codecsModuleSpecifier?: string;
}

export function emitHttpJsonClient(
  ir: ApplicationIr,
  options: HttpJsonClientEmitterOptions = {},
): string {
  const applicationModuleSpecifier =
    options.applicationModuleSpecifier ?? "./application.js";
  const codecsModuleSpecifier =
    options.codecsModuleSpecifier ?? "./runtime.codecs.js";
  const byId = new Map(ir.nodes.map((node) => [node.id, node]));
  const ui = lowerToUi(ir);
  const uiById = new Map(ui.surfaces.map((surface) => [surface.id, surface]));
  const queries = ir.nodes.filter((node) => node.kind === "query");
  const actions = ir.nodes.filter((node) => node.kind === "action");
  const jobs = ir.nodes.filter((node) => node.kind === "job");
  const serverStates = ir.nodes.filter((node) => node.kind === "serverState");
  const subscriptions = ir.nodes.filter((node) => node.kind === "subscription");
  const actionDetails = actions.map((action) => {
    const invocation = ir.edges.find(
      (edge) => edge.kind === "invokes" && edge.from === action.id,
    );
    const mutation = invocation ? byId.get(invocation.to) : undefined;
    return {
      action,
      mutation: mutation?.kind === "mutation" ? mutation : undefined,
    };
  });
  const jobPayloadType = (jobId: string): string => {
    const workflowIds = ir.edges
      .filter((edge) => edge.kind === "schedules" && edge.to === jobId)
      .map((edge) => edge.from);
    const eventNames = new Set<string>();
    for (const workflowId of workflowIds) {
      for (const edge of ir.edges) {
        if (edge.kind !== "triggeredBy" || edge.from !== workflowId) continue;
        const event = byId.get(edge.to);
        if (event?.kind === "event") eventNames.add(event.name);
      }
    }
    return [...eventNames]
      .sort()
      .map((name) => `application.${name}Event`)
      .join(" | ") || "unknown";
  };
  const queryContracts = queries.map((query) => `    ${JSON.stringify(query.name)}(
      input: application.${query.name}Parameters,
      options?: ApplicationClientCallOptions,
    ): Promise<application.${query.name}Result>;`).join("\n");
  const actionContracts = actionDetails.map(({ action, mutation }) => {
    const mutationName = mutation?.name ?? "UnknownMutation";
    return `    ${JSON.stringify(action.name)}(
      input: application.${mutationName}Input,
      options?: ApplicationClientCallOptions,
    ): Promise<Awaited<ReturnType<typeof application.${camelCase(action.name)}>>>;`;
  }).join("\n");
  const jobContracts = jobs.map((job) => `    ${JSON.stringify(job.name)}(
      input: ${jobPayloadType(job.id)},
      options?: ApplicationClientCallOptions,
    ): Promise<void>;`).join("\n");
  const queryMethods = queries.map((query) => `      ${JSON.stringify(query.name)}: (input, options) =>
        invoke<application.${query.name}Result>("query", ${JSON.stringify(query.name)}, input, options),`).join("\n");
  const actionMethods = actionDetails.map(({ action, mutation }) => {
    const result = `Awaited<ReturnType<typeof application.${camelCase(action.name)}>>`;
    return `      ${JSON.stringify(action.name)}: (input, options) =>
        invoke<${result}>("action", ${JSON.stringify(action.name)}, input, options),`;
  }).join("\n");
  const jobMethods = jobs.map((job) => `      ${JSON.stringify(job.name)}: (input, options) =>
        invoke<void>("job", ${JSON.stringify(job.name)}, input, options),`).join("\n");
  const queryResources = queries.map((query) => `    ${JSON.stringify(query.name)}: {
      fetch: (
        input: application.${query.name}Parameters,
        options?: ApplicationCachedQueryOptions,
      ) => cache.read<application.${query.name}Result>(
        ${JSON.stringify(query.name)},
        input,
        () => client.queries[${JSON.stringify(query.name)}](input, options?.request),
        options?.cache,
      ),
      peek: (input: application.${query.name}Parameters) =>
        cache.peek<application.${query.name}Result>(${JSON.stringify(query.name)}, input),
      subscribe: (
        input: application.${query.name}Parameters,
        listener: RuntimeQueryCacheListener<application.${query.name}Result>,
      ) => cache.subscribe(${JSON.stringify(query.name)}, input, listener),
      invalidate: (
        input?: application.${query.name}Parameters,
        options?: RuntimeQueryCacheInvalidationOptions,
      ) => input === undefined
        ? cache.invalidateQuery(${JSON.stringify(query.name)}, options)
        : cache.invalidateKey(${JSON.stringify(query.name)}, input, options),
    },`).join("\n");
  const queryResourceContracts = queries.map((query) => `    ${JSON.stringify(query.name)}: ApplicationQueryResource<
      application.${query.name}Parameters,
      application.${query.name}Result
    >;`).join("\n");
  const optimisticQueryContracts = queries.map((query) => `    ${JSON.stringify(query.name)}(
      input: application.${query.name}Parameters,
      updater: (
        current: application.${query.name}Result | undefined,
      ) => application.${query.name}Result,
    ): void;`).join("\n");
  const optimisticQueryMethods = queries.map((query) => `      ${JSON.stringify(query.name)}: (input, updater) =>
        transaction.update<application.${query.name}Result>(
          ${JSON.stringify(query.name)},
          input,
          updater,
        ),`).join("\n");
  const stateDetails = serverStates.flatMap((state) => {
    const binding = ir.edges.find(
      (edge) => edge.kind === "binds" && edge.from === state.id,
    );
    const query = binding ? byId.get(binding.to) : undefined;
    return query?.kind === "query" ? [{ state, query }] : [];
  });
  const serverStateContracts = stateDetails.map(({ state }) => `    ${JSON.stringify(state.name)}: {
      invalidate(options?: RuntimeQueryCacheInvalidationOptions): Promise<void>;
    };`).join("\n");
  const serverStateMethods = stateDetails.map(({ state, query }) => `    ${JSON.stringify(state.name)}: {
      invalidate: (options) => cache.invalidateQuery(${JSON.stringify(query.name)}, options),
    },`).join("\n");
  const eventDetails = subscriptions.flatMap((subscription) => {
    const eventEdge = ir.edges.find(
      (edge) => edge.kind === "subscribes" && edge.from === subscription.id,
    );
    const event = eventEdge ? byId.get(eventEdge.to) : undefined;
    if (event?.kind !== "event") return [];
    const queryNames = new Set<string>();
    for (const refreshEdge of ir.edges) {
      if (refreshEdge.kind !== "refreshes" || refreshEdge.from !== subscription.id) continue;
      const stateBinding = ir.edges.find(
        (edge) => edge.kind === "binds" && edge.from === refreshEdge.to,
      );
      const query = stateBinding ? byId.get(stateBinding.to) : undefined;
      if (query?.kind === "query") queryNames.add(query.name);
    }
    return [{ event, queryNames: [...queryNames].sort() }];
  });
  const eventQueries = new Map<string, Set<string>>();
  for (const detail of eventDetails) {
    const names = eventQueries.get(detail.event.name) ?? new Set<string>();
    for (const queryName of detail.queryNames) names.add(queryName);
    eventQueries.set(detail.event.name, names);
  }
  const cachedActionDetails = actionDetails.map(({ action, mutation }) => {
    const queryNames = new Set<string>();
    if (mutation) {
      for (const emission of ir.edges) {
        if (emission.kind !== "emits" || emission.from !== mutation.id) continue;
        const event = byId.get(emission.to);
        if (event?.kind !== "event") continue;
        for (const queryName of eventQueries.get(event.name) ?? []) {
          queryNames.add(queryName);
        }
      }
    }
    return { action, mutation, queryNames: [...queryNames].sort() };
  });
  const cachedActionContracts = cachedActionDetails.map(({ action, mutation }) => {
    const mutationName = mutation?.name ?? "UnknownMutation";
    return `    ${JSON.stringify(action.name)}(
      input: application.${mutationName}Input,
      options?: ApplicationCachedActionOptions,
    ): Promise<Awaited<ReturnType<typeof application.${camelCase(action.name)}>>>;`;
  }).join("\n");
  const actionStateContracts = cachedActionDetails.map(({ action, mutation }) => {
    const mutationName = mutation?.name ?? "UnknownMutation";
    return `    ${JSON.stringify(action.name)}: ApplicationActionStateResource<
      application.${mutationName}Input,
      Awaited<ReturnType<typeof application.${camelCase(action.name)}>>
    >;`;
  }).join("\n");
  const actionStateMethods = cachedActionDetails.map(({ action }) => {
    const result = `Awaited<ReturnType<typeof application.${camelCase(action.name)}>>`;
    return `    ${JSON.stringify(action.name)}: {
      peek: (input) => actionStateStore.peek<${result}>(
        ${JSON.stringify(action.name)},
        input,
      ),
      subscribe: (input, listener) => actionStateStore.subscribe<${result}>(
        ${JSON.stringify(action.name)},
        input,
        listener,
      ),
      reset: (input) => actionStateStore.reset(${JSON.stringify(action.name)}, input),
    },`;
  }).join("\n");
  const cachedActionMethods = cachedActionDetails.map(({ action, queryNames }) => {
    const result = `Awaited<ReturnType<typeof application.${camelCase(action.name)}>>`;
    return `    ${JSON.stringify(action.name)}: async (input, options) => {
      const invocation = actionStateStore.begin<${result}>(
        ${JSON.stringify(action.name)},
        input,
      );
      const transaction = options?.optimistic
        ? cache.beginOptimisticTransaction()
        : undefined;
      try {
        if (transaction && options?.optimistic) {
          options.optimistic(createApplicationOptimisticCacheTransaction(transaction));
        }
        const result = await client.actions[${JSON.stringify(action.name)}](
          input,
          options?.request,
        );
        transaction?.commit();
        invocation.succeed(result);
        const invalidation = {
          refetchActive: options?.invalidation?.refetchActive ?? true,
        };
        await Promise.allSettled(${JSON.stringify(queryNames)}.map(
          (query) => cache.invalidateQuery(query, invalidation),
        ));
        return result;
      } catch (error) {
        transaction?.rollback();
        invocation.fail(error);
        throw error;
      }
    },`;
  }).join("\n");
  const eventContracts = [...eventQueries].map(([eventName]) => `    ${JSON.stringify(eventName)}(
      event: application.${eventName}Event,
      options?: RuntimeQueryCacheInvalidationOptions,
    ): Promise<void>;`).join("\n");
  const eventMethods = [...eventQueries].map(([eventName, queryNames]) => `    ${JSON.stringify(eventName)}: async (_event, options) => {
      const resolved = { refetchActive: options?.refetchActive ?? true };
      await Promise.all(${JSON.stringify([...queryNames].sort())}.map(
        (query) => cache.invalidateQuery(query, resolved),
      ));
    },`).join("\n");
  const eventDispatchCases = [...eventQueries].map(([eventName]) => `      case ${JSON.stringify(eventName)}: {
        const schema = runtimeCodecDocument.definitions[${JSON.stringify(`${eventName}Event`)}];
        if (!schema) {
          throw new RuntimeSubscriptionError(
            "invalid_payload",
            ${JSON.stringify(`Missing generated event codec for ${eventName}`)},
            event.name,
          );
        }
        const issues = validateRuntimeJsonValue(
          schema,
          event.payload,
          runtimeCodecDocument.definitions,
        );
        if (issues.length > 0) {
          throw new RuntimeSubscriptionError(
            "invalid_payload",
            "Subscription event " + event.name + " failed payload validation",
            event.name,
            issues,
          );
        }
        await client.events[${JSON.stringify(eventName)}](
          event.payload as application.${eventName}Event,
        );
        return;
      }`).join("\n");
  const sessionState = ir.nodes.find((node) => node.kind === "sessionState");
  const reactiveComponentFactories = ir.nodes
    .filter((node) => node.kind === "component")
    .map((component) => {
      const surface = uiById.get(component.id);
      if (!surface) throw new Error(`Missing UI surface for component ${component.name}`);
      const stateFields = [
        ...ir.nodes
          .filter((node) => node.kind === "localState")
          .filter((state) => ir.edges.some(
            (edge) =>
              edge.kind === "ownedBy" &&
              edge.from === state.id &&
              edge.to === component.id,
          ))
          .flatMap((state) => state.fields),
        ...ir.nodes
          .filter((node) => node.kind === "derivedState")
          .filter((state) => ir.edges.some(
            (edge) =>
              edge.kind === "exposesTo" &&
              edge.from === state.id &&
              edge.to === component.id,
          ))
          .map((state) => ({ name: camelCase(state.name), valueType: state.valueType })),
      ];
      const rootFields = [
        ...component.props.map((prop) =>
          `  ${JSON.stringify(prop.name)}: RuntimeReactiveRoot<application.${component.name}Props[${JSON.stringify(prop.name)}]>;`
        ),
        ...(stateFields.length > 0
          ? [`  state: RuntimeReactiveRoot<{ ${stateFields.map((field) =>
              `${JSON.stringify(field.name)}: ${typeScriptType(field.valueType, byId)};`
            ).join(" ")} }>;`]
          : []),
        ...(sessionState?.kind === "sessionState"
          ? [`  session?: RuntimeReactiveRoot<application.${sessionState.name}State>;`]
          : []),
      ].join("\n");
      const rootValues = [
        ...component.props.map((prop) =>
          `      ${JSON.stringify(prop.name)}: roots[${JSON.stringify(prop.name)}],`
        ),
        ...(stateFields.length > 0 ? ["      state: roots.state,"] : []),
        ...(sessionState?.kind === "sessionState"
          ? ["      ...(roots.session === undefined ? {} : { session: roots.session }),"]
          : []),
      ].join("\n");
      return `export interface ${component.name}ReactiveRoots {
${rootFields}
}

export function create${component.name}ViewModel(
  client: ApplicationCachedClient,
  roots: ${component.name}ReactiveRoots,
  options: ApplicationViewModelOptions = {},
): RuntimeReactiveViewModel {
  return createRuntimeReactiveViewModel(
    ${JSON.stringify(surface.nodes, null, 2)} as unknown as Parameters<
      typeof createRuntimeReactiveViewModel
    >[0],
    {
      ...options,
      roots: {
${rootValues}
      },
      actionState: client.actionStateStore,
    },
  );
}`;
    })
    .join("\n\n");
  const authenticationClientBlock = ir.authentication
    ? `export function createApplicationAuthenticationClient(
  options: HttpJsonAuthenticationClientOptions,
) {
  const client = createHttpJsonAuthenticationClient(options);
  return {
    password: {
${ir.authentication.providers.filter((provider) => provider.kind === "password").map((provider) => `      ${JSON.stringify(provider.name)}: {
        signUp: (input: { identifier: string; password: string }) => client.password.signUp(${JSON.stringify(provider.name)}, input),
        signIn: (input: { identifier: string; password: string }) => client.password.signIn(${JSON.stringify(provider.name)}, input),
        verify: (token: string) => client.password.verify(${JSON.stringify(provider.name)}, token),
        requestReset: (identifier: string) => client.password.requestReset(${JSON.stringify(provider.name)}, identifier),
        reset: (input: { token: string; password: string }) => client.password.reset(${JSON.stringify(provider.name)}, input),
      },`).join("\n")}
    },
    oidc: {
${ir.authentication.providers.filter((provider) => provider.kind === "oidc").map((provider) => `      ${JSON.stringify(provider.name)}: {
        start: (redirectUri: string) => client.oidc.start(${JSON.stringify(provider.name)}, redirectUri),
        callback: (input: { redirectUri: string; transaction: string; parameters: Readonly<Record<string, string>> }) => client.oidc.callback(${JSON.stringify(provider.name)}, input),
      },`).join("\n")}
    },
    session: client.session,
    signOut: client.signOut,
  };
}`
    : "";
  const assetClientBlock = ir.nodes.some((node) => node.kind === "asset")
    ? `export function createApplicationAssetClient(
  options: HttpJsonAssetClientOptions,
) {
  const client = createHttpJsonAssetClient(options);
  return {
${ir.nodes.filter((node) => node.kind === "asset").map((asset) => `    ${JSON.stringify(asset.name)}: {
      beginUpload: (input: Parameters<typeof client.beginUpload>[1]) => client.beginUpload(${JSON.stringify(asset.name)}, input),
    },`).join("\n")}
    metadata: client.metadata,
    beginDownload: client.beginDownload,
    download: client.download,
    delete: client.delete,
    upload: client.upload,
    completeUpload: client.completeUpload,
  };
}`
    : "";

  return `// Generated typed HTTP/JSON application client. Do not edit.
import * as application from ${JSON.stringify(applicationModuleSpecifier)};
import {
  assertRuntimeJsonValue,
  createRuntimeActionStateStore,
  createRuntimeEventPump,
  createRuntimeQueryCache,
  createRuntimeReactiveViewModel,
  RuntimeSubscriptionError,
  validateRuntimeJsonValue,
  type RuntimeActionStateListener,
  type RuntimeActionStateSnapshot,
  type RuntimeActionStateStore,
  type RuntimeEventPump,
  type RuntimeEventPumpOptions,
  type RuntimeInvocationKind,
  type RuntimeOptimisticCacheTransaction,
  type RuntimeQueryCache,
  type RuntimeQueryCacheInvalidationOptions,
  type RuntimeQueryCacheListener,
  type RuntimeQueryCacheReadOptions,
  type RuntimeQueryCacheSnapshot,
  type RuntimeReactiveRoot,
  type RuntimeReactiveViewModel,
  type RuntimeReactiveViewModelOptions,
  type RuntimeSubscriptionSource,
} from "@slopmissle/runtime";
import {
  createHttpJsonAuthenticationClient,
  createHttpJsonAssetClient,
  createHttpJsonClientTransport,
  type HttpJsonAuthenticationClientOptions,
  type HttpJsonAssetClientOptions,
  type HttpJsonClientCallOptions,
  type HttpJsonClientTransportOptions,
} from "@slopmissle/http-json";
import { runtimeCodecDocument } from ${JSON.stringify(codecsModuleSpecifier)};

export type ApplicationClientCallOptions = HttpJsonClientCallOptions;
export type ApplicationClientOptions = HttpJsonClientTransportOptions;
export type ApplicationViewModelOptions = Omit<
  RuntimeReactiveViewModelOptions,
  "roots" | "actionState"
>;

export interface ApplicationClient {
  queries: {
${queryContracts}
  };
  actions: {
${actionContracts}
  };
  jobs: {
${jobContracts}
  };
}

${authenticationClientBlock}
${assetClientBlock}

export interface ApplicationCachedQueryOptions {
  request?: ApplicationClientCallOptions;
  cache?: RuntimeQueryCacheReadOptions;
}

export interface ApplicationCachedActionOptions {
  request?: ApplicationClientCallOptions;
  invalidation?: RuntimeQueryCacheInvalidationOptions;
  optimistic?: (transaction: ApplicationOptimisticCacheTransaction) => void;
}

export interface ApplicationOptimisticCacheTransaction {
  queries: {
${optimisticQueryContracts}
  };
}

export interface ApplicationQueryResource<TInput, TResult> {
  fetch(input: TInput, options?: ApplicationCachedQueryOptions): Promise<TResult>;
  peek(input: TInput): RuntimeQueryCacheSnapshot<TResult>;
  subscribe(input: TInput, listener: RuntimeQueryCacheListener<TResult>): () => void;
  invalidate(input?: TInput, options?: RuntimeQueryCacheInvalidationOptions): Promise<void>;
}

export interface ApplicationActionStateResource<TInput, TResult> {
  peek(input: TInput): RuntimeActionStateSnapshot<TResult>;
  subscribe(input: TInput, listener: RuntimeActionStateListener<TResult>): () => void;
  reset(input: TInput): void;
}

export interface ApplicationCachedClient {
  cache: RuntimeQueryCache;
  actionStateStore: RuntimeActionStateStore;
  queries: {
${queryResourceContracts}
  };
  actions: {
${cachedActionContracts}
  };
  actionState: {
${actionStateContracts}
  };
  serverState: {
${serverStateContracts}
  };
  events: {
${eventContracts}
  };
}

export function createApplicationClient(
  options: ApplicationClientOptions,
): ApplicationClient {
  const transport = createHttpJsonClientTransport(options);
  const invoke = async <TResult>(
    kind: RuntimeInvocationKind,
    name: string,
    input: unknown,
    callOptions?: ApplicationClientCallOptions,
  ): Promise<TResult> => {
    const codec = runtimeCodecDocument.entrypoints.find(
      (candidate) => candidate.kind === kind && candidate.name === name,
    );
    if (!codec) throw new Error(\`Missing generated client codec for \${kind}.\${name}\`);
    assertRuntimeJsonValue(codec.input, input, runtimeCodecDocument, {
      code: "invalid_input",
      kind,
      entrypoint: name,
    });
    const result = await transport.invoke<TResult>(kind, name, input, callOptions);
    if ("result" in codec && codec.result) {
      assertRuntimeJsonValue(codec.result, result, runtimeCodecDocument, {
        code: "invalid_result",
        kind,
        entrypoint: name,
      });
    }
    return result;
  };

  return {
    queries: {
${queryMethods}
    },
    actions: {
${actionMethods}
    },
    jobs: {
${jobMethods}
    },
  };
}

export function createApplicationOptimisticCacheTransaction(
  transaction: RuntimeOptimisticCacheTransaction,
): ApplicationOptimisticCacheTransaction {
  return {
    queries: {
${optimisticQueryMethods}
    },
  };
}

export function createApplicationCachedClient(
  client: ApplicationClient,
  cache: RuntimeQueryCache = createRuntimeQueryCache(),
  actionStateStore: RuntimeActionStateStore = createRuntimeActionStateStore(),
): ApplicationCachedClient {
  return {
    cache,
    actionStateStore,
    queries: {
${queryResources}
    },
    actions: {
${cachedActionMethods}
    },
    actionState: {
${actionStateMethods}
    },
    serverState: {
${serverStateMethods}
    },
    events: {
${eventMethods}
    },
  };
}

export function createApplicationEventPump(
  client: ApplicationCachedClient,
  source: RuntimeSubscriptionSource,
  options: RuntimeEventPumpOptions = {},
): RuntimeEventPump {
  return createRuntimeEventPump(
    source,
    ${JSON.stringify([...eventQueries.keys()].sort())},
    async (event) => {
      switch (event.name) {
${eventDispatchCases}
        default:
          throw new RuntimeSubscriptionError(
            "unknown_event",
            "Unknown application subscription event: " + event.name,
            event.name,
          );
      }
    },
    options,
  );
}

${reactiveComponentFactories}
`;
}

export interface RuntimeEntrypointsEmitterOptions {
  applicationModuleSpecifier?: string;
  lifecycleModuleSpecifier?: string;
}

export function emitRuntimeEntrypoints(
  ir: ApplicationIr,
  manifest: RuntimeAssemblyManifest,
  options: RuntimeEntrypointsEmitterOptions = {},
): string {
  const applicationModuleSpecifier =
    options.applicationModuleSpecifier ?? "./application.js";
  const lifecycleModuleSpecifier =
    options.lifecycleModuleSpecifier ?? "./runtime.lifecycle.js";
  const byId = new Map(ir.nodes.map((node) => [node.id, node]));
  const queries = ir.nodes.filter((node) => node.kind === "query");
  const actions = ir.nodes.filter((node) => node.kind === "action");
  const jobs = ir.nodes.filter((node) => node.kind === "job");
  const rateLimits = manifest.rateLimits.map((limit) => ({
    id: limit.id,
    kind: "rateLimit" as const,
    name: limit.name,
    namespace: limit.namespace,
    key: limit.key,
    permits: limit.permits,
    windowSeconds: limit.windowSeconds,
    burst: limit.burst,
    unavailable: limit.unavailable,
    targetKind: limit.targetKind,
    targetName: limit.targetName,
  }));
  const idempotencyPolicies = manifest.idempotencyPolicies.map((policy) => ({
    id: policy.id,
    kind: "idempotencyPolicy" as const,
    name: policy.name,
    namespace: policy.namespace,
    requirement: policy.requirement,
    retentionSeconds: policy.retentionSeconds,
    targetKind: policy.targetKind,
    targetName: policy.targetName,
  }));
  const protectedNode = (id: string): boolean =>
    ir.edges.some((edge) => edge.kind === "requires" && edge.from === id) ||
    ir.authorization.operations.some((operation) => operation.operationId === id);

  const queryContracts = queries
    .map((query) => {
      const request = protectedNode(query.id)
        ? `AuthenticatedRuntimeEntrypointRequest<application.${query.name}Parameters>`
        : `RuntimeEntrypointRequest<application.${query.name}Parameters>`;
      return `    ${JSON.stringify(query.name)}: (
      request: ${request},
    ) => Promise<application.${query.name}Result>;`;
    })
    .join("\n");
  const queryHandlers = queries
    .map((query) => {
      const principal = protectedNode(query.id) ? "request.principal, " : "";
      return `      ${JSON.stringify(query.name)}: (request) =>
        execute(request, "query", ${JSON.stringify(query.name)}, () =>
          application.${camelCase(query.name)}(
            host.runtime,
            ${principal}request.input,
          ),
        ),`;
    })
    .join("\n");

  const actionDetails = actions.map((action) => {
    const invocation = ir.edges.find(
      (edge) => edge.kind === "invokes" && edge.from === action.id,
    );
    const mutation = invocation ? byId.get(invocation.to) : undefined;
    return {
      action,
      mutation: mutation?.kind === "mutation" ? mutation : undefined,
    };
  });
  const actionContracts = actionDetails
    .map(({ action, mutation }) => {
      const mutationName = mutation?.name ?? "UnknownMutation";
      const request = mutation && protectedNode(mutation.id)
        ? `AuthenticatedRuntimeEntrypointRequest<application.${mutationName}Input>`
        : `RuntimeEntrypointRequest<application.${mutationName}Input>`;
      return `    ${JSON.stringify(action.name)}: (
      request: ${request},
    ) => Promise<Awaited<ReturnType<typeof application.${camelCase(action.name)}>>>;`;
    })
    .join("\n");
  const actionHandlers = actionDetails
    .map(({ action, mutation }) => {
      const principal = mutation && protectedNode(mutation.id)
        ? "request.principal, "
        : "";
      return `      ${JSON.stringify(action.name)}: (request) =>
        execute(request, "action", ${JSON.stringify(action.name)}, () =>
          application.${camelCase(action.name)}(
            host.runtime,
            ${principal}request.input,
          ),
        ),`;
    })
    .join("\n");

  const jobPayloadType = (jobId: string): string => {
    const workflowIds = ir.edges
      .filter((edge) => edge.kind === "schedules" && edge.to === jobId)
      .map((edge) => edge.from);
    const eventNames = new Set<string>();
    for (const workflowId of workflowIds) {
      for (const edge of ir.edges) {
        if (edge.kind !== "triggeredBy" || edge.from !== workflowId) continue;
        const event = byId.get(edge.to);
        if (event?.kind === "event") eventNames.add(event.name);
      }
    }
    return [...eventNames]
      .sort()
      .map((name) => `application.${name}Event`)
      .join(" | ") || "unknown";
  };
  const jobContracts = jobs
    .map(
      (job) => `    ${JSON.stringify(job.name)}: (
      request: RuntimeEntrypointRequest<${jobPayloadType(job.id)}>,
    ) => Promise<void>;`,
    )
    .join("\n");
  const jobHandlerContracts = jobs
    .map(
      (job) => `  ${JSON.stringify(job.name)}: (
    request: RuntimeEntrypointRequest<${jobPayloadType(job.id)}>,
  ) => void | Promise<void>;`,
    )
    .join("\n");
  const jobHandlers = jobs
    .map(
      (job) => `      ${JSON.stringify(job.name)}: (request) =>
        execute(request, "job", ${JSON.stringify(job.name)}, async () =>
          jobs[${JSON.stringify(job.name)}](request),
        ),`,
    )
    .join("\n");

  return `// Generated from the semantic application IR and target runtime assembly. Do not edit.
import * as application from ${JSON.stringify(applicationModuleSpecifier)};
import {
  createRuntimeInvocationPolicyExecutor,
  directRuntimeEntrypointContextRunner,
  type RuntimeDiagnosticContext,
  type RuntimeDiagnosticObserver,
  type RuntimeEntrypointContextRunner,
  type RuntimeInvocationControl,
  type RuntimeInvocationPolicy,
  type RuntimeInvocationPolicyExecutor,
  type RuntimeIdempotencyCoordinator,
  type RateLimitDefinition,
  type RuntimeRateLimiter,
} from "@slopmissle/runtime";
import type { ApplicationRuntimeHost } from ${JSON.stringify(lifecycleModuleSpecifier)};

export interface RuntimeEntrypointRequest<TInput> {
  input: TInput;
  context?: RuntimeDiagnosticContext;
  control?: RuntimeInvocationControl;
}

export interface AuthenticatedRuntimeEntrypointRequest<TInput>
  extends RuntimeEntrypointRequest<TInput> {
  principal: application.Principal;
}

export interface RuntimeJobHandlers {
${jobHandlerContracts}
}

export interface ApplicationEntrypoints {
  queries: {
${queryContracts}
  };
  actions: {
${actionContracts}
  };
  jobs: {
${jobContracts}
  };
}

export type RuntimeQueryEntrypointName = ${queries.map((query) => JSON.stringify(query.name)).join(" | ") || "never"};
export type RuntimeActionEntrypointName = ${actions.map((action) => JSON.stringify(action.name)).join(" | ") || "never"};
export type RuntimeJobEntrypointName = ${jobs.map((job) => JSON.stringify(job.name)).join(" | ") || "never"};

export interface RuntimeEntrypointPolicyMap {
  queries?: Partial<Record<RuntimeQueryEntrypointName, RuntimeInvocationPolicy>>;
  actions?: Partial<Record<RuntimeActionEntrypointName, RuntimeInvocationPolicy>>;
  jobs?: Partial<Record<RuntimeJobEntrypointName, RuntimeInvocationPolicy>>;
}

export interface RuntimeEntrypointOptions {
  contextRunner?: RuntimeEntrypointContextRunner;
  diagnostics?: RuntimeDiagnosticObserver;
  policies?: RuntimeEntrypointPolicyMap;
  policyExecutor?: RuntimeInvocationPolicyExecutor;
  idempotency?: RuntimeIdempotencyCoordinator;
  rateLimiter?: RuntimeRateLimiter;
}

export const runtimeEntrypointManifest = {
  target: ${JSON.stringify(manifest.target.name)},
  queries: ${JSON.stringify(queries.map((query) => query.name))},
  actions: ${JSON.stringify(actions.map((action) => action.name))},
  jobs: ${JSON.stringify(jobs.map((job) => job.name))},
  rateLimits: ${JSON.stringify(rateLimits)},
  idempotencyPolicies: ${JSON.stringify(idempotencyPolicies)},
} as const;

export function createApplicationEntrypoints(
  host: ApplicationRuntimeHost,
  jobs: RuntimeJobHandlers,
  options: RuntimeEntrypointOptions = {},
): ApplicationEntrypoints {
  const contextRunner =
    options.contextRunner ?? directRuntimeEntrypointContextRunner;
  const policyExecutor =
    options.policyExecutor ?? createRuntimeInvocationPolicyExecutor({
      ...(options.idempotency ? { idempotency: options.idempotency } : {}),
    });
  const policyFor = (
    kind: "query" | "action" | "job",
    name: string,
  ): RuntimeInvocationPolicy | undefined => {
    const authored = runtimeEntrypointManifest.idempotencyPolicies.find(
      (candidate) => candidate.targetKind === kind && candidate.targetName === name,
    );
    let configured: RuntimeInvocationPolicy | undefined;
    if (kind === "query") {
      configured = options.policies?.queries?.[name as RuntimeQueryEntrypointName];
    } else if (kind === "action") {
      configured = options.policies?.actions?.[name as RuntimeActionEntrypointName];
    } else {
      configured = options.policies?.jobs?.[name as RuntimeJobEntrypointName];
    }
    if (!authored && !configured) return undefined;
    return {
      ...(authored ? {
        idempotency: authored.requirement,
        idempotencyRetentionMs: authored.retentionSeconds * 1_000,
      } : {}),
      ...configured,
    };
  };
  const execute = <TResult>(
    request: RuntimeEntrypointRequest<unknown>,
    kind: "query" | "action" | "job",
    name: string,
    work: () => Promise<TResult>,
  ): Promise<TResult> =>
    contextRunner.run(request.context, async () => {
      const guarded = async (): Promise<TResult> => {
        if (host.lifecycle.phase !== "running") {
          throw new Error(
            \`Runtime entrypoint \${kind}.\${name} is unavailable while lifecycle phase is \${host.lifecycle.phase}\`,
          );
        }
        const rateLimit = runtimeEntrypointManifest.rateLimits.find(
          (candidate) => candidate.targetKind === kind && candidate.targetName === name,
        );
        if (rateLimit) {
          if (!options.rateLimiter) {
            throw new Error(\`Missing runtime rate limiter for \${kind}.\${name}\`);
          }
          const principal = (request as RuntimeEntrypointRequest<unknown> & {
            principal?: application.Principal;
          }).principal;
          const subject = (rateLimit as RateLimitDefinition).key === "global"
            ? "global"
            : principal?.id ?? "anonymous";
          await options.rateLimiter.enforce(rateLimit as RateLimitDefinition, subject);
        }
        return policyExecutor.execute(
          { kind, name },
          policyFor(kind, name),
          request.control,
          work,
        );
      };
      return options.diagnostics
        ? options.diagnostics.asyncSpan(
            {
              kind: "operation",
              subject: \`entrypoint.\${kind}\`,
              attributes: { kind, name },
            },
            guarded,
          )
        : guarded();
    });

  return {
    queries: {
${queryHandlers}
    },
    actions: {
${actionHandlers}
    },
    jobs: {
${jobHandlers}
    },
  };
}
`;
}

export interface RuntimeTransportEmitterOptions {
  entrypointsModuleSpecifier?: string;
  codecsModuleSpecifier?: string;
}

export function emitRuntimeTransport(
  ir: ApplicationIr,
  manifest: RuntimeAssemblyManifest,
  options: RuntimeTransportEmitterOptions = {},
): string {
  const entrypointsModuleSpecifier =
    options.entrypointsModuleSpecifier ?? "./runtime.entrypoints.js";
  const codecsModuleSpecifier =
    options.codecsModuleSpecifier ?? "./runtime.codecs.js";
  const byId = new Map(ir.nodes.map((node) => [node.id, node]));
  const protectedNode = (id: string): boolean =>
    ir.edges.some((edge) => edge.kind === "requires" && edge.from === id) ||
    ir.authorization.operations.some((operation) => operation.operationId === id);
  const entries = ir.nodes.flatMap((node) => {
    if (node.kind === "query") {
      return [{ kind: "query", name: node.name, authenticated: protectedNode(node.id) }];
    }
    if (node.kind === "action") {
      const invocation = ir.edges.find(
        (edge) => edge.kind === "invokes" && edge.from === node.id,
      );
      const mutation = invocation ? byId.get(invocation.to) : undefined;
      return [{
        kind: "action",
        name: node.name,
        authenticated: mutation?.kind === "mutation" && protectedNode(mutation.id),
      }];
    }
    if (node.kind === "job") {
      return [{ kind: "job", name: node.name, authenticated: false }];
    }
    return [];
  });

  return `// Generated from typed application entrypoints. Do not edit.
import {
  assertRuntimeJsonValue,
  parseRuntimeTransportManifest,
  RuntimeTransportDispatchError,
  type RuntimeCodecDocument,
  type RuntimeTransportManifest,
} from "@slopmissle/runtime";
import type { ApplicationEntrypoints } from ${JSON.stringify(entrypointsModuleSpecifier)};
import { runtimeCodecDocument } from ${JSON.stringify(codecsModuleSpecifier)};

type InvocationFor<
  TKind extends "query" | "action" | "job",
  THandlers extends object,
> = {
  [TName in keyof THandlers]: THandlers[TName] extends (
    request: infer TRequest,
  ) => unknown
    ? { kind: TKind; name: TName; request: TRequest }
    : never;
}[keyof THandlers];

export type ApplicationTransportInvocation =
  | InvocationFor<"query", ApplicationEntrypoints["queries"]>
  | InvocationFor<"action", ApplicationEntrypoints["actions"]>
  | InvocationFor<"job", ApplicationEntrypoints["jobs"]>;

export type ApplicationTransportResult<
  TInvocation extends ApplicationTransportInvocation,
> = TInvocation extends {
  kind: "query";
  name: infer TName extends keyof ApplicationEntrypoints["queries"];
}
  ? ApplicationEntrypoints["queries"][TName] extends (...args: never[]) => infer TResult
    ? Awaited<TResult>
    : never
  : TInvocation extends {
    kind: "action";
    name: infer TName extends keyof ApplicationEntrypoints["actions"];
  }
    ? ApplicationEntrypoints["actions"][TName] extends (...args: never[]) => infer TResult
      ? Awaited<TResult>
      : never
    : TInvocation extends {
      kind: "job";
      name: infer TName extends keyof ApplicationEntrypoints["jobs"];
    }
      ? ApplicationEntrypoints["jobs"][TName] extends (...args: never[]) => infer TResult
        ? Awaited<TResult>
        : never
      : never;

export interface ApplicationTransportDispatcher {
  dispatch<TInvocation extends ApplicationTransportInvocation>(
    invocation: TInvocation,
  ): Promise<ApplicationTransportResult<TInvocation>>;
}

export interface ApplicationTransportDispatcherOptions {
  codecs?: RuntimeCodecDocument;
  validate?: boolean;
}

export interface ApplicationTransportBindingInput {
  manifest: RuntimeTransportManifest;
  dispatcher: ApplicationTransportDispatcher;
}

export interface ApplicationTransportAdapter<TBinding> {
  readonly name: string;
  bind(input: ApplicationTransportBindingInput): TBinding | Promise<TBinding>;
  unbind?(binding: TBinding): void | Promise<void>;
}

export const runtimeTransportManifest = parseRuntimeTransportManifest(${JSON.stringify({
    schemaVersion: 1,
    target: manifest.target.name,
    entrypoints: entries,
  }, null, 2)});

export function createApplicationTransportDispatcher(
  entrypoints: ApplicationEntrypoints,
  options: ApplicationTransportDispatcherOptions = {},
): ApplicationTransportDispatcher {
  const codecs: RuntimeCodecDocument = options.codecs ?? runtimeCodecDocument;
  const validate = options.validate ?? true;
  return {
    async dispatch<TInvocation extends ApplicationTransportInvocation>(
      invocation: TInvocation,
    ): Promise<ApplicationTransportResult<TInvocation>> {
      const handlers = entrypoints[
        invocation.kind === "query"
          ? "queries"
          : invocation.kind === "action"
            ? "actions"
            : "jobs"
      ] as Record<string, ((request: unknown) => Promise<unknown>) | undefined>;
      const handler = handlers[String(invocation.name)];
      if (!handler) {
        throw new RuntimeTransportDispatchError(
          invocation.kind,
          String(invocation.name),
        );
      }
      const codec = codecs.entrypoints.find(
        (candidate) =>
          candidate.kind === invocation.kind &&
          candidate.name === String(invocation.name),
      );
      if (validate && codec) {
        const request = invocation.request as { input: unknown; principal?: unknown };
        assertRuntimeJsonValue(codec.input, request.input, codecs, {
          code: "invalid_input",
          kind: invocation.kind,
          entrypoint: String(invocation.name),
        });
        if (codec.authenticated && codec.principal) {
          assertRuntimeJsonValue(codec.principal, request.principal, codecs, {
            code: "invalid_principal",
            kind: invocation.kind,
            entrypoint: String(invocation.name),
          });
        }
      }
      const result = await handler(invocation.request);
      if (validate && codec?.result) {
        assertRuntimeJsonValue(codec.result, result, codecs, {
          code: "invalid_result",
          kind: invocation.kind,
          entrypoint: String(invocation.name),
        });
      }
      return result as ApplicationTransportResult<TInvocation>;
    },
  };
}
`;
}

export interface RuntimeTransportConformanceEmitterOptions {
  entrypointsModuleSpecifier?: string;
  transportModuleSpecifier?: string;
}

export function emitRuntimeTransportConformanceHarness(
  ir: ApplicationIr,
  manifest: RuntimeAssemblyManifest,
  options: RuntimeTransportConformanceEmitterOptions = {},
): string {
  const entrypointsModuleSpecifier =
    options.entrypointsModuleSpecifier ?? "./runtime.entrypoints.js";
  const transportModuleSpecifier =
    options.transportModuleSpecifier ?? "./runtime.transport.js";
  const groups = ["query", "action", "job"] as const;
  const nodesByGroup = {
    query: ir.nodes.filter((node) => node.kind === "query"),
    action: ir.nodes.filter((node) => node.kind === "action"),
    job: ir.nodes.filter((node) => node.kind === "job"),
  };
  const handlers = groups.map((kind) => {
    const plural = kind === "query" ? "queries" : kind === "action" ? "actions" : "jobs";
    const properties = nodesByGroup[kind].map((node) => {
      const result = kind === "job"
        ? "undefined"
        : `{ transportProbe: ${JSON.stringify(`${kind}.${node.name}`)} }`;
      return `      ${JSON.stringify(node.name)}: async (request: unknown) => {
        const input = (request as { input?: Record<string, unknown> }).input;
        if (input?.transportProbeFailure === true) {
          throw new Error("transport-probe-failure");
        }
        received.push({ kind: ${JSON.stringify(kind)}, name: ${JSON.stringify(node.name)}, request });
        return ${result};
      },`;
    }).join("\n");
    return `    ${plural}: {\n${properties}\n    },`;
  }).join("\n");
  const dispatchChecks = groups.flatMap((kind) =>
    nodesByGroup[kind].map((node) => {
      const identity = `${kind}.${node.name}`;
      const expectedResult = kind === "job"
        ? "undefined"
        : JSON.stringify({ transportProbe: identity });
      return `    {
      kind: "transport" as const,
      adapter: target.adapter.name,
      operation: ${JSON.stringify(identity)},
      run: async () => {
        const request = {
          input: { transportProbe: ${JSON.stringify(identity)} },
          principal: { id: "transport-conformance", roles: [] },
          context: { correlationId: ${JSON.stringify(`transport:${identity}`)} },
          control: { idempotencyKey: ${JSON.stringify(`transport:${identity}`)} },
        };
        const before = received.length;
        const result = await target.driver.invoke(requireBinding(), {
          kind: ${JSON.stringify(kind)},
          name: ${JSON.stringify(node.name)},
          request,
        } as unknown as ApplicationTransportInvocation);
        const call = received[before];
        if (!call || call.kind !== ${JSON.stringify(kind)} || call.name !== ${JSON.stringify(node.name)}) {
          throw new Error(${JSON.stringify(`Transport adapter did not dispatch ${identity}`)});
        }
        if (!containsValue(call.request, request)) {
          throw new Error(${JSON.stringify(`Transport adapter changed request envelope for ${identity}`)});
        }
        if (JSON.stringify(result) !== JSON.stringify(${expectedResult})) {
          throw new Error(${JSON.stringify(`Transport adapter changed result for ${identity}`)});
        }
      },
    },`;
    }),
  ).join("\n");
  const first = groups
    .flatMap((kind) => nodesByGroup[kind].map((node) => ({ kind, node })))
    .at(0);
  const rejectionChecks = first
    ? `    {
      kind: "transport" as const,
      adapter: target.adapter.name,
      operation: "failure",
      run: async () => {
        await expectRejection(() => target.driver.invoke(requireBinding(), {
          kind: ${JSON.stringify(first.kind)},
          name: ${JSON.stringify(first.node.name)},
          request: { input: { transportProbeFailure: true } },
        } as unknown as ApplicationTransportInvocation));
      },
    },
    {
      kind: "transport" as const,
      adapter: target.adapter.name,
      operation: "unknown-entrypoint",
      run: async () => {
        await expectRejection(() => target.driver.invoke(requireBinding(), {
          kind: ${JSON.stringify(first.kind)},
          name: "MissingEntrypoint",
          request: { input: {} },
        } as unknown as ApplicationTransportInvocation));
      },
    },`
    : "";

  return `// Generated transport adapter conformance harness. Do not edit.
import {
  runAdapterConformanceChecks,
  type AdapterConformanceReport,
  type RuntimeDiagnosticObserver,
} from "@slopmissle/runtime";
import type { ApplicationEntrypoints } from ${JSON.stringify(entrypointsModuleSpecifier)};
import {
  createApplicationTransportDispatcher,
  runtimeTransportManifest,
  type ApplicationTransportAdapter,
  type ApplicationTransportInvocation,
} from ${JSON.stringify(transportModuleSpecifier)};

export interface ApplicationTransportConformanceDriver<TBinding> {
  invoke(
    binding: TBinding,
    invocation: ApplicationTransportInvocation,
  ): Promise<unknown>;
}

export interface ApplicationTransportConformanceTarget<TBinding> {
  adapter: ApplicationTransportAdapter<TBinding>;
  driver: ApplicationTransportConformanceDriver<TBinding>;
}

interface ReceivedInvocation {
  kind: "query" | "action" | "job";
  name: string;
  request: unknown;
}

function containsValue(actual: unknown, expected: unknown): boolean {
  if (typeof expected !== "object" || expected === null) {
    return Object.is(actual, expected);
  }
  if (Array.isArray(expected)) {
    return Array.isArray(actual) &&
      actual.length === expected.length &&
      expected.every((value, index) => containsValue(actual[index], value));
  }
  if (typeof actual !== "object" || actual === null || Array.isArray(actual)) {
    return false;
  }
  const actualRecord = actual as Record<string, unknown>;
  return Object.entries(expected).every(
    ([key, value]) => containsValue(actualRecord[key], value),
  );
}

async function expectRejection(work: () => Promise<unknown>): Promise<void> {
  let rejected = false;
  try {
    await work();
  } catch {
    rejected = true;
  }
  if (!rejected) throw new Error("Transport adapter did not propagate dispatch failure");
}

export async function runApplicationTransportConformance<TBinding>(
  target: ApplicationTransportConformanceTarget<TBinding>,
  diagnostics?: RuntimeDiagnosticObserver,
): Promise<AdapterConformanceReport> {
  const received: ReceivedInvocation[] = [];
  const entrypoints = {
${handlers}
  } as unknown as ApplicationEntrypoints;
  const dispatcher = createApplicationTransportDispatcher(entrypoints, {
    validate: false,
  });
  let binding: TBinding | undefined;
  const requireBinding = (): TBinding => {
    if (binding === undefined) throw new Error("Transport adapter is not bound");
    return binding;
  };
  return runAdapterConformanceChecks(runtimeTransportManifest.target, [
    {
      kind: "transport" as const,
      adapter: target.adapter.name,
      operation: "bind",
      run: async () => {
        binding = await target.adapter.bind({
          manifest: runtimeTransportManifest,
          dispatcher,
        });
      },
    },
${dispatchChecks}
${rejectionChecks}
    {
      kind: "transport" as const,
      adapter: target.adapter.name,
      operation: "unbind",
      run: async () => {
        if (target.adapter.unbind) await target.adapter.unbind(requireBinding());
      },
    },
  ], diagnostics);
}
`;
}
