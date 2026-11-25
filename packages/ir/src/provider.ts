import { principalValueType } from "./principal.js";
import { builtinFunctionResultType } from "./time.js";
import { z } from "zod";
import type { ApplicationIr, Node } from "./index.js";
import type { Expression, ReferenceTarget } from "./expression.js";
import { typeExpressionSchema, type TypeExpression } from "./layers/domain.js";

export const providerRequirementSchema = z.enum([
  "scalarArithmetic",
  "collectionProjection",
  "relationCollection",
  "elementWiseArithmetic",
  "scalarBroadcast",
  "aggregation",
  "conditionals",
  "objects",
  "lists",
  "nativeCalls",
  "externCalls",
  "recursion",
  "nullableProjection",
]);
export type ProviderRequirement = z.infer<typeof providerRequirementSchema>;

const providerValueTypeSchema = z.union([typeExpressionSchema, z.null()]);
type ProviderValueType = TypeExpression | null;

const providerReferenceTargetSchema: z.ZodType<ReferenceTarget> = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("parameter"), name: z.string().min(1), ownerId: z.string().min(1) }),
  z.object({ kind: z.literal("local"), name: z.string().min(1), ownerId: z.string().min(1) }),
  z.object({
    kind: z.literal("queryAlias"), name: z.string().min(1), queryId: z.string().min(1), entityId: z.string().min(1),
  }),
  z.object({ kind: z.literal("state"), name: z.string().min(1), stateId: z.string().min(1) }),
  z.object({ kind: z.literal("prop"), name: z.string().min(1), componentId: z.string().min(1) }),
  z.object({ kind: z.literal("session"), name: z.string().min(1), sessionStateId: z.string().min(1).optional() }),
  z.object({ kind: z.literal("builtin"), name: z.string().min(1) }),
]);

export type ProviderExpression =
  | { kind: "literal"; value: string | number | boolean | null; valueType: ProviderValueType }
  | {
      kind: "reference";
      target: ReferenceTarget;
      path: string[];
      valueType: ProviderValueType;
      origin: "parameter" | "local" | "queryAlias" | "state" | "prop" | "session" | "builtin";
    }
  | { kind: "member"; object: ProviderExpression; member: string; valueType: ProviderValueType }
  | {
      kind: "relation";
      source: ProviderExpression;
      relationId: string;
      property: string;
      cardinality: "one" | "many";
      valueType: ProviderValueType;
    }
  | {
      kind: "project";
      collection: ProviderExpression;
      member: string;
      nulls: "preserve";
      valueType: ProviderValueType;
    }
  | {
      kind: "binary";
      operator: Extract<Expression, { kind: "binary" }>["operator"];
      left: ProviderExpression;
      right: ProviderExpression;
      valueType: ProviderValueType;
    }
  | {
      kind: "elementWise";
      operator: "+" | "-" | "*" | "/";
      left: ProviderExpression;
      right: ProviderExpression;
      broadcasting: "none" | "leftScalar" | "rightScalar";
      lengthPolicy: "equal";
      valueType: ProviderValueType;
    }
  | {
      kind: "unary";
      operator: "not" | "-";
      operand: ProviderExpression;
      mode: "scalar" | "elementWise";
      valueType: ProviderValueType;
    }
  | {
      kind: "aggregate";
      function: "count" | "sum" | "average" | "minimum" | "maximum";
      operand: ProviderExpression;
      empty: "zero";
      valueType: ProviderValueType;
    }
  | {
      kind: "call";
      target:
        | { kind: "function"; id: string; name: string; purity: "pure"; determinism: "deterministic" }
        | {
            kind: "externFunction";
            id: string;
            name: string;
            purity: "pure" | "readonly";
            determinism: "deterministic" | "nondeterministic";
          }
        | { kind: "builtinFunction"; name: string };
      arguments: ProviderExpression[];
      valueType: ProviderValueType;
    }
  | {
      kind: "conditional";
      condition: ProviderExpression;
      whenTrue: ProviderExpression;
      whenFalse: ProviderExpression;
      valueType: ProviderValueType;
    }
  | {
      kind: "object";
      fields: Array<{ name: string; value: ProviderExpression }>;
      valueType: ProviderValueType;
    }
  | { kind: "list"; items: ProviderExpression[]; valueType: ProviderValueType };

export const providerExpressionSchema: z.ZodType<ProviderExpression> = z.lazy(() =>
  z.discriminatedUnion("kind", [
    z.object({
      kind: z.literal("literal"),
      value: z.union([z.string(), z.number(), z.boolean(), z.null()]),
      valueType: providerValueTypeSchema,
    }),
    z.object({
      kind: z.literal("reference"),
      target: providerReferenceTargetSchema,
      path: z.array(z.string()),
      valueType: providerValueTypeSchema,
      origin: z.enum(["parameter", "local", "queryAlias", "state", "prop", "session", "builtin"]),
    }).refine((value) => value.origin === value.target.kind, {
      path: ["origin"],
      message: "Provider reference origin must match its target kind",
    }),
    z.object({ kind: z.literal("member"), object: providerExpressionSchema, member: z.string().min(1), valueType: providerValueTypeSchema }),
    z.object({
      kind: z.literal("relation"),
      source: providerExpressionSchema,
      relationId: z.string().min(1),
      property: z.string().min(1),
      cardinality: z.enum(["one", "many"]),
      valueType: providerValueTypeSchema,
    }),
    z.object({
      kind: z.literal("project"),
      collection: providerExpressionSchema,
      member: z.string().min(1),
      nulls: z.literal("preserve"),
      valueType: providerValueTypeSchema,
    }),
    z.object({
      kind: z.literal("binary"),
      operator: z.enum(["or", "and", "==", "!=", "<", "<=", ">", ">=", "contains", "has", "append", "+", "-", "*", "/"]),
      left: providerExpressionSchema,
      right: providerExpressionSchema,
      valueType: providerValueTypeSchema,
    }),
    z.object({
      kind: z.literal("elementWise"),
      operator: z.enum(["+", "-", "*", "/"]),
      left: providerExpressionSchema,
      right: providerExpressionSchema,
      broadcasting: z.enum(["none", "leftScalar", "rightScalar"]),
      lengthPolicy: z.literal("equal"),
      valueType: providerValueTypeSchema,
    }),
    z.object({
      kind: z.literal("unary"),
      operator: z.enum(["not", "-"]),
      operand: providerExpressionSchema,
      mode: z.enum(["scalar", "elementWise"]),
      valueType: providerValueTypeSchema,
    }),
    z.object({
      kind: z.literal("aggregate"),
      function: z.enum(["count", "sum", "average", "minimum", "maximum"]),
      operand: providerExpressionSchema,
      empty: z.literal("zero"),
      valueType: providerValueTypeSchema,
    }),
    z.object({
      kind: z.literal("call"),
      target: z.discriminatedUnion("kind", [
        z.object({ kind: z.literal("function"), id: z.string(), name: z.string(), purity: z.literal("pure"), determinism: z.literal("deterministic") }),
        z.object({ kind: z.literal("externFunction"), id: z.string(), name: z.string(), purity: z.enum(["pure", "readonly"]), determinism: z.enum(["deterministic", "nondeterministic"]) }),
        z.object({ kind: z.literal("builtinFunction"), name: z.string() }),
      ]),
      arguments: z.array(providerExpressionSchema),
      valueType: providerValueTypeSchema,
    }),
    z.object({
      kind: z.literal("conditional"),
      condition: providerExpressionSchema,
      whenTrue: providerExpressionSchema,
      whenFalse: providerExpressionSchema,
      valueType: providerValueTypeSchema,
    }),
    z.object({
      kind: z.literal("object"),
      fields: z.array(z.object({ name: z.string(), value: providerExpressionSchema })),
      valueType: providerValueTypeSchema,
    }),
    z.object({ kind: z.literal("list"), items: z.array(providerExpressionSchema), valueType: providerValueTypeSchema }),
  ]),
);

const providerParameterSchema = z.object({ name: z.string().min(1), valueType: typeExpressionSchema });

export const providerFunctionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  parameters: z.array(providerParameterSchema),
  resultType: typeExpressionSchema,
  body: providerExpressionSchema,
  purity: z.literal("pure"),
  determinism: z.literal("deterministic"),
  dependencies: z.array(z.string().min(1)),
  recursiveGroup: z.array(z.string().min(1)),
  requirements: z.array(providerRequirementSchema),
});
export type ProviderFunction = z.infer<typeof providerFunctionSchema>;

export const providerExternFunctionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  parameters: z.array(providerParameterSchema),
  resultType: typeExpressionSchema,
  purity: z.enum(["pure", "readonly"]),
  determinism: z.enum(["deterministic", "nondeterministic"]),
});

export const providerExpressionBindingSchema = z.object({
  ownerId: z.string().min(1),
  ownerKind: z.enum(["query", "invariant", "mutation"]),
  location: z.string().min(1),
  expression: providerExpressionSchema,
  dependencies: z.array(z.string().min(1)),
  requirements: z.array(providerRequirementSchema),
});
export type ProviderExpressionBinding = z.infer<typeof providerExpressionBindingSchema>;

export const providerIrSchema = z.object({
  schemaVersion: z.literal(1),
  applicationId: z.string().min(1),
  functions: z.array(providerFunctionSchema),
  externFunctions: z.array(providerExternFunctionSchema),
  expressions: z.array(providerExpressionBindingSchema),
  requirements: z.array(providerRequirementSchema),
}).superRefine((provider, context) => {
  const functionIds = new Set<string>();
  const functionNames = new Set<string>();
  provider.functions.forEach((declaration, index) => {
    if (functionIds.has(declaration.id)) {
      context.addIssue({ code: "custom", path: ["functions", index, "id"], message: `Duplicate provider function id ${declaration.id}` });
    }
    if (functionNames.has(declaration.name)) {
      context.addIssue({ code: "custom", path: ["functions", index, "name"], message: `Duplicate provider function name ${declaration.name}` });
    }
    functionIds.add(declaration.id);
    functionNames.add(declaration.name);
  });
  const validateCalls = (expression: ProviderExpression, path: PropertyKey[]): void => {
    if (expression.kind === "call" && expression.target.kind === "function" && !functionIds.has(expression.target.id)) {
      context.addIssue({
        code: "custom", path,
        message: `Provider expression references unknown function ${expression.target.id}`,
      });
    }
    const visit = (child: ProviderExpression, segment: PropertyKey) => validateCalls(child, [...path, segment]);
    switch (expression.kind) {
      case "member": visit(expression.object, "object"); break;
      case "relation": visit(expression.source, "source"); break;
      case "project": visit(expression.collection, "collection"); break;
      case "binary":
      case "elementWise": visit(expression.left, "left"); visit(expression.right, "right"); break;
      case "unary":
      case "aggregate": visit(expression.operand, "operand"); break;
      case "call": expression.arguments.forEach((argument, index) => visit(argument, index)); break;
      case "conditional": visit(expression.condition, "condition"); visit(expression.whenTrue, "whenTrue"); visit(expression.whenFalse, "whenFalse"); break;
      case "object": expression.fields.forEach((field, index) => validateCalls(field.value, [...path, "fields", index, "value"])); break;
      case "list": expression.items.forEach((item, index) => validateCalls(item, [...path, "items", index])); break;
      case "literal":
      case "reference": break;
    }
  };
  provider.functions.forEach((declaration, index) => validateCalls(declaration.body, ["functions", index, "body"]));
  provider.expressions.forEach((binding, index) => validateCalls(binding.expression, ["expressions", index, "expression"]));
});
export type ProviderIr = z.infer<typeof providerIrSchema>;

export interface ProviderCapabilityProfile {
  name: string;
  requirements: ReadonlySet<ProviderRequirement>;
  externFunctions?: ReadonlySet<string>;
  allowApplicationFallback: boolean;
}

export interface ProviderFunctionDecision {
  functionId: string;
  mode: "provider" | "application" | "rejected";
  unsupportedRequirements: ProviderRequirement[];
  unboundExternFunctions: string[];
}

export interface ProviderExpressionDecision {
  ownerId: string;
  location: string;
  mode: "provider" | "application" | "rejected";
  unsupportedRequirements: ProviderRequirement[];
  unboundExternFunctions: string[];
}

export interface ProviderCompatibilityReport {
  provider: string;
  compatible: boolean;
  decisions: ProviderFunctionDecision[];
  expressions: ProviderExpressionDecision[];
}

function resolveType(valueType: TypeExpression, nodes: ReadonlyMap<string, Node>): TypeExpression {
  let current = valueType;
  const seen = new Set<string>();
  while (current.kind === "named" && !seen.has(current.typeId)) {
    seen.add(current.typeId);
    const target = nodes.get(current.typeId);
    if (!target || target.kind !== "type") break;
    current = target.value;
  }
  return current;
}

function fieldType(
  valueType: TypeExpression,
  member: string,
  nodes: ReadonlyMap<string, Node>,
  application: ApplicationIr,
): TypeExpression | undefined {
  let resolved = resolveType(valueType, nodes);
  if (resolved.kind === "optional") resolved = resolveType(resolved.value, nodes);
  if (resolved.kind === "object") return resolved.fields.find((field) => field.name === member)?.valueType;
  if (resolved.kind !== "reference") return undefined;
  if (member === "id") return { kind: "primitive", name: "string" };
  for (const edge of application.edges) {
    if (edge.kind !== "contains" || edge.from !== resolved.entityId) continue;
    const field = nodes.get(edge.to);
    if (field?.kind === "field" && field.name === member) return field.valueType;
  }
  for (const relation of nodes.values()) {
    if (relation.kind !== "relation") continue;
    const source = application.edges.find((edge) => edge.kind === "relatesFrom" && edge.from === relation.id);
    const target = application.edges.find((edge) => edge.kind === "relatesTo" && edge.from === relation.id);
    if (source?.to === resolved.entityId && target && relation.property === member) {
      const reference: TypeExpression = { kind: "reference", entityId: target.to };
      return relation.relationType === "oneToMany" || relation.relationType === "manyToMany"
        ? { kind: "list", item: reference }
        : relation.required ? reference : { kind: "optional", value: reference };
    }
    if (target?.to === resolved.entityId && source && relation.inverse === member) {
      const reference: TypeExpression = { kind: "reference", entityId: source.to };
      return relation.relationType === "manyToOne" || relation.relationType === "manyToMany"
        ? { kind: "list", item: reference }
        : relation.required ? reference : { kind: "optional", value: reference };
    }
  }
  return undefined;
}

function relationMember(
  valueType: TypeExpression,
  member: string,
  nodes: ReadonlyMap<string, Node>,
  application: ApplicationIr,
): { relationId: string; cardinality: "one" | "many"; valueType: TypeExpression } | undefined {
  let resolved = resolveType(valueType, nodes);
  if (resolved.kind === "optional") resolved = resolveType(resolved.value, nodes);
  if (resolved.kind !== "reference") return undefined;
  for (const relation of nodes.values()) {
    if (relation.kind !== "relation") continue;
    const source = application.edges.find((edge) => edge.kind === "relatesFrom" && edge.from === relation.id);
    const target = application.edges.find((edge) => edge.kind === "relatesTo" && edge.from === relation.id);
    if (source?.to === resolved.entityId && target && relation.property === member) {
      const reference: TypeExpression = { kind: "reference", entityId: target.to };
      const many = relation.relationType === "oneToMany" || relation.relationType === "manyToMany";
      return {
        relationId: relation.id,
        cardinality: many ? "many" : "one",
        valueType: many ? { kind: "list", item: reference } : relation.required ? reference : { kind: "optional", value: reference },
      };
    }
    if (target?.to === resolved.entityId && source && relation.inverse === member) {
      const reference: TypeExpression = { kind: "reference", entityId: source.to };
      const many = relation.relationType === "manyToOne" || relation.relationType === "manyToMany";
      return {
        relationId: relation.id,
        cardinality: many ? "many" : "one",
        valueType: many ? { kind: "list", item: reference } : relation.required ? reference : { kind: "optional", value: reference },
      };
    }
  }
  return undefined;
}

function isList(valueType: ProviderValueType, nodes: ReadonlyMap<string, Node>): boolean {
  return valueType !== null && resolveType(valueType, nodes).kind === "list";
}

function primitiveLiteralType(value: string | number | boolean | null): ProviderValueType {
  if (value === null) return null;
  if (typeof value === "string") return { kind: "primitive", name: "string" };
  if (typeof value === "boolean") return { kind: "primitive", name: "boolean" };
  return { kind: "primitive", name: Number.isInteger(value) ? "integer" : "decimal" };
}

function mergeNumericType(
  left: ProviderValueType,
  right: ProviderValueType,
  nodes: ReadonlyMap<string, Node>,
): TypeExpression {
  const item = (value: ProviderValueType): TypeExpression | undefined => {
    if (value === null) return undefined;
    const resolved = resolveType(value, nodes);
    return resolved.kind === "list" ? resolveType(resolved.item, nodes) : resolved;
  };
  const leftItem = item(left);
  const rightItem = item(right);
  const decimal = leftItem?.kind === "primitive" && leftItem.name === "decimal" || rightItem?.kind === "primitive" && rightItem.name === "decimal";
  const scalar: TypeExpression = { kind: "primitive", name: decimal ? "decimal" : "integer" };
  return isList(left, nodes) || isList(right, nodes) ? { kind: "list", item: scalar } : scalar;
}

function lowerProviderExpression(
  expression: Expression,
  scope: ReadonlyMap<string, TypeExpression>,
  nodes: ReadonlyMap<string, Node>,
  application: ApplicationIr,
): ProviderExpression {
  const lower = (value: Expression) => lowerProviderExpression(value, scope, nodes, application);
  if (expression.kind === "literal") {
    return { kind: "literal", value: expression.value, valueType: primitiveLiteralType(expression.value) };
  }
  if (expression.kind === "path") {
    let valueType: ProviderValueType = scope.get(expression.target.name) ?? null;
    let lowered: ProviderExpression = {
      kind: "reference",
      target: expression.target,
      path: [],
      valueType,
      origin: expression.target.kind,
    };
    for (const member of expression.segments) {
      const resolvedValue = valueType === null ? null : resolveType(valueType, nodes);
      if (resolvedValue?.kind === "list") {
        if (member === "count") {
          valueType = { kind: "primitive", name: "integer" };
          lowered = { kind: "aggregate", function: "count", operand: lowered, empty: "zero", valueType };
          continue;
        }
        const projected = fieldType(resolvedValue.item, member, nodes, application);
        valueType = projected ? { kind: "list", item: projected } : null;
        lowered = { kind: "project", collection: lowered, member, nulls: "preserve", valueType };
        continue;
      }
      const relation = valueType === null ? undefined : relationMember(valueType, member, nodes, application);
      if (relation) {
        valueType = relation.valueType;
        lowered = {
          kind: "relation",
          source: lowered,
          relationId: relation.relationId,
          property: member,
          cardinality: relation.cardinality,
          valueType,
        };
      } else {
        valueType = valueType === null ? null : fieldType(valueType, member, nodes, application) ?? null;
        lowered = { kind: "member", object: lowered, member, valueType };
      }
    }
    return lowered;
  }
  if (expression.kind === "binary") {
    const left = lower(expression.left);
    const right = lower(expression.right);
    if (["+", "-", "*", "/"].includes(expression.operator) && (isList(left.valueType, nodes) || isList(right.valueType, nodes))) {
      const leftList = isList(left.valueType, nodes);
      const rightList = isList(right.valueType, nodes);
      return {
        kind: "elementWise",
        operator: expression.operator as "+" | "-" | "*" | "/",
        left,
        right,
        broadcasting: leftList && rightList ? "none" : leftList ? "rightScalar" : "leftScalar",
        lengthPolicy: "equal",
        valueType: mergeNumericType(left.valueType, right.valueType, nodes),
      };
    }
    const boolean = ["or", "and", "==", "!=", "<", "<=", ">", ">=", "contains", "has"].includes(expression.operator);
    return {
      kind: "binary",
      operator: expression.operator,
      left,
      right,
      valueType: boolean ? { kind: "primitive", name: "boolean" } : expression.operator === "append" ? left.valueType : mergeNumericType(left.valueType, right.valueType, nodes),
    };
  }
  if (expression.kind === "unary") {
    const operand = lower(expression.operand);
    return {
      kind: "unary",
      operator: expression.operator,
      operand,
      mode: isList(operand.valueType, nodes) ? "elementWise" : "scalar",
      valueType: expression.operator === "not" ? { kind: "primitive", name: "boolean" } : operand.valueType,
    };
  }
  if (expression.kind === "aggregate") {
    const operand = lower(expression.operand);
    const resolved = operand.valueType === null ? undefined : resolveType(operand.valueType, nodes);
    const item = resolved?.kind === "list" ? resolveType(resolved.item, nodes) : resolved;
    return {
      kind: "aggregate",
      function: expression.function,
      operand,
      empty: "zero",
      valueType: expression.function === "count" ? { kind: "primitive", name: "integer" } : item ?? null,
    };
  }
  if (expression.kind === "call") {
    const target = expression.callee.kind === "externFunction"
      ? nodes.get(expression.callee.id)
      : expression.callee.kind === "function"
        ? nodes.get(expression.callee.id)
        : undefined;
    const callable = target?.kind === "function"
      ? { kind: "function" as const, id: target.id, name: target.name, purity: "pure" as const, determinism: "deterministic" as const }
      : target?.kind === "externFunction"
        ? { kind: "externFunction" as const, id: target.id, name: target.name, purity: target.purity, determinism: target.determinism }
        : { kind: "builtinFunction" as const, name: expression.callee.name };
    return {
      kind: "call",
      target: callable,
      arguments: expression.arguments.map(lower),
      valueType: target?.kind === "function" || target?.kind === "externFunction"
        ? target.resultType
        : builtinFunctionResultType(expression.callee.name, expression.arguments.length) ?? null,
    };
  }
  if (expression.kind === "conditional") {
    const condition = lower(expression.condition);
    const whenTrue = lower(expression.whenTrue);
    const whenFalse = lower(expression.whenFalse);
    return { kind: "conditional", condition, whenTrue, whenFalse, valueType: whenTrue.valueType };
  }
  if (expression.kind === "object") {
    const fields = expression.fields.map((field) => ({ name: field.name, value: lower(field.value) }));
    return {
      kind: "object",
      fields,
      valueType: { kind: "object", fields: fields.flatMap((field) => field.value.valueType === null ? [] : [{ name: field.name, valueType: field.value.valueType }]) },
    };
  }
  const items = expression.items.map(lower);
  const item = items.find((candidate) => candidate.valueType !== null)?.valueType;
  return { kind: "list", items, valueType: item ? { kind: "list", item } : null };
}

function expressionRequirements(expression: ProviderExpression, into = new Set<ProviderRequirement>()): Set<ProviderRequirement> {
  switch (expression.kind) {
    case "project":
      into.add("collectionProjection");
      expressionRequirements(expression.collection, into);
      break;
    case "relation":
      into.add("relationCollection");
      expressionRequirements(expression.source, into);
      break;
    case "elementWise":
      into.add("elementWiseArithmetic");
      if (expression.broadcasting !== "none") into.add("scalarBroadcast");
      expressionRequirements(expression.left, into);
      expressionRequirements(expression.right, into);
      break;
    case "aggregate":
      into.add("aggregation");
      expressionRequirements(expression.operand, into);
      break;
    case "binary":
      if (["+", "-", "*", "/"].includes(expression.operator)) into.add("scalarArithmetic");
      expressionRequirements(expression.left, into);
      expressionRequirements(expression.right, into);
      break;
    case "unary": expressionRequirements(expression.operand, into); break;
    case "call":
      into.add(expression.target.kind === "externFunction" ? "externCalls" : "nativeCalls");
      expression.arguments.forEach((argument) => expressionRequirements(argument, into));
      break;
    case "conditional":
      into.add("conditionals");
      expressionRequirements(expression.condition, into);
      expressionRequirements(expression.whenTrue, into);
      expressionRequirements(expression.whenFalse, into);
      break;
    case "object":
      into.add("objects");
      expression.fields.forEach((field) => expressionRequirements(field.value, into));
      break;
    case "list":
      into.add("lists");
      expression.items.forEach((item) => expressionRequirements(item, into));
      break;
    case "member": expressionRequirements(expression.object, into); break;
    case "literal":
    case "reference":
      break;
  }
  return into;
}

function callDependencies(expression: ProviderExpression, into = new Set<string>()): Set<string> {
  if (expression.kind === "call") {
    if (expression.target.kind === "function") into.add(expression.target.id);
    expression.arguments.forEach((argument) => callDependencies(argument, into));
  } else if (expression.kind === "binary" || expression.kind === "elementWise") {
    callDependencies(expression.left, into);
    callDependencies(expression.right, into);
  } else if (expression.kind === "unary" || expression.kind === "aggregate") {
    callDependencies(expression.operand, into);
  } else if (expression.kind === "member") {
    callDependencies(expression.object, into);
  } else if (expression.kind === "relation") {
    callDependencies(expression.source, into);
  } else if (expression.kind === "project") {
    callDependencies(expression.collection, into);
  } else if (expression.kind === "conditional") {
    callDependencies(expression.condition, into);
    callDependencies(expression.whenTrue, into);
    callDependencies(expression.whenFalse, into);
  } else if (expression.kind === "object") {
    expression.fields.forEach((field) => callDependencies(field.value, into));
  } else if (expression.kind === "list") {
    expression.items.forEach((item) => callDependencies(item, into));
  }
  return into;
}

function recursiveGroup(id: string, graph: ReadonlyMap<string, ReadonlySet<string>>): string[] {
  const reaches = (from: string, target: string, seen = new Set<string>()): boolean => {
    if (seen.has(from)) return false;
    seen.add(from);
    for (const next of graph.get(from) ?? []) {
      if (next === target || reaches(next, target, seen)) return true;
    }
    return false;
  };
  return [...graph.keys()].filter((candidate) => reaches(id, candidate) && reaches(candidate, id)).sort();
}

function providerExpressionBindings(
  application: ApplicationIr,
  nodes: ReadonlyMap<string, Node>,
): ProviderExpressionBinding[] {
  const bindings: ProviderExpressionBinding[] = [];
  const add = (
    owner: Extract<Node, { kind: "query" | "invariant" | "mutation" }>,
    location: string,
    expression: Expression,
    scope: ReadonlyMap<string, TypeExpression>,
  ) => {
    const lowered = lowerProviderExpression(expression, scope, nodes, application);
    bindings.push({
      ownerId: owner.id,
      ownerKind: owner.kind,
      location,
      expression: lowered,
      dependencies: [...callDependencies(lowered)].sort(),
      requirements: [...expressionRequirements(lowered)].sort(),
    });
    return lowered;
  };

  for (const node of application.nodes) {
    if (node.kind === "query") {
      const scope = new Map(node.parameters.map((parameter) => [parameter.name, parameter.valueType]));
      const source = application.edges.find((edge) => edge.kind === "reads" && edge.from === node.id);
      if (source) scope.set(node.sourceAlias, { kind: "reference", entityId: source.to });
      for (const traversal of node.traversals) {
        const parentType = scope.get(traversal.path.root);
        const member = traversal.path.segments[0];
        if (!parentType || !member) continue;
        const traversed = fieldType(parentType, member, nodes, application);
        if (!traversed) continue;
        const resolved = resolveType(traversed, nodes);
        const aliasType = resolved.kind === "list" ? resolved.item : resolved.kind === "optional" ? resolved.value : resolved;
        scope.set(traversal.alias, traversal.optional ? { kind: "optional", value: aliasType } : aliasType);
      }
      if (node.predicate) add(node, "predicate", node.predicate, scope);
      node.orderBy.forEach((item, index) => add(node, `orderBy.${index}`, item.expression, scope));
      if (node.pagination.limit) add(node, "pagination.limit", node.pagination.limit, scope);
      if (node.pagination.offset) add(node, "pagination.offset", node.pagination.offset, scope);
      node.groupBy.forEach((expression, index) => add(node, `groupBy.${index}`, expression, scope));
      node.selections.forEach((selection) => add(node, `selection.${selection.name}`, selection.expression, scope));
    } else if (node.kind === "invariant") {
      const scope = new Map<string, TypeExpression>();
      for (const edge of application.edges) {
        if (edge.kind !== "contains" || edge.from !== node.entityId) continue;
        const field = nodes.get(edge.to);
        if (field?.kind === "field") scope.set(field.name, field.valueType);
      }
      add(node, "condition", node.condition, scope);
    } else if (node.kind === "mutation") {
      const scope = new Map(node.inputs.map((input) => [input.name, input.valueType]));
      const callerType = principalValueType(application);
      if (callerType) scope.set("principal", callerType);
      const addFields = (prefix: string, fields: Array<{ name: string; value: Expression }>, activeScope: Map<string, TypeExpression>) =>
        fields.forEach((field) => add(node, `${prefix}.${field.name}`, field.value, activeScope));
      const visitStatements = (statements: typeof node.statements, activeScope: Map<string, TypeExpression>, branch = "statement"): void => statements.forEach((statement, index) => {
        const prefix = `${branch}.${index}`;
        if (statement.kind === "let") {
          const value = statement.value;
          if (value.kind === "query") {
            value.arguments.forEach((argument, argumentIndex) => add(node, `${prefix}.queryArgument.${argumentIndex}`, argument, activeScope));
            const query = nodes.get(value.queryId);
            if (query?.kind === "query" && query.resultType) {
              activeScope.set(statement.name, query.cardinality === "many"
                ? { kind: "list", item: query.resultType }
                : query.cardinality === "optionalOne"
                  ? { kind: "optional", value: query.resultType }
                  : query.resultType);
            }
          } else if (value.kind === "create") {
            addFields(`${prefix}.create`, value.fields, activeScope);
            activeScope.set(statement.name, { kind: "reference", entityId: value.entityId });
          } else if (value.kind === "invoke") {
            addFields(`${prefix}.invoke`, value.arguments, activeScope);
          } else {
            const lowered = add(node, `${prefix}.let`, value, activeScope);
            if (lowered.valueType) activeScope.set(statement.name, lowered.valueType);
          }
        } else if (statement.kind === "if") {
          add(node, `${prefix}.condition`, statement.condition, activeScope);
          visitStatements(statement.then, new Map(activeScope), `${prefix}.then`);
          visitStatements(statement.otherwise, new Map(activeScope), `${prefix}.otherwise`);
        } else if (statement.kind === "query") {
          statement.arguments.forEach((argument, argumentIndex) => add(node, `${prefix}.queryArgument.${argumentIndex}`, argument, activeScope));
        } else if (statement.kind === "create") {
          addFields(`${prefix}.create`, statement.fields, activeScope);
        } else if (statement.kind === "update") {
          add(node, `${prefix}.key`, statement.key, activeScope);
          addFields(`${prefix}.update`, statement.fields, activeScope);
        } else if (statement.kind === "delete") {
          add(node, `${prefix}.key`, statement.key, activeScope);
        } else if (statement.kind === "assert") {
          add(node, `${prefix}.condition`, statement.condition, activeScope);
        } else if (statement.kind === "invoke") {
          addFields(`${prefix}.invoke`, statement.arguments, activeScope);
        } else if (statement.kind === "emit") {
          addFields(`${prefix}.emit`, statement.fields, activeScope);
        } else if (statement.kind === "return") {
          add(node, `${prefix}.return`, statement.value, activeScope);
        }
      });
      visitStatements(node.statements, scope);
    }
  }
  return bindings;
}

export function createProviderIr(application: ApplicationIr): ProviderIr {
  const nodes = new Map(application.nodes.map((node) => [node.id, node]));
  const lowered = application.nodes
    .filter((node): node is Extract<Node, { kind: "function" }> => node.kind === "function")
    .map((node) => {
      const scope = new Map(node.parameters.map((parameter) => [parameter.name, parameter.valueType]));
      const body = lowerProviderExpression(node.body, scope, nodes, application);
      return { node, body, dependencies: callDependencies(body) };
    });
  const graph = new Map(lowered.map(({ node, dependencies }) => [node.id, dependencies]));
  const functions: ProviderFunction[] = lowered.map(({ node, body, dependencies }) => {
    const group = recursiveGroup(node.id, graph);
    const requirements = expressionRequirements(body);
    if (group.length > 0) requirements.add("recursion");
    return {
      id: node.id,
      name: node.name,
      parameters: node.parameters,
      resultType: node.resultType,
      body,
      purity: "pure",
      determinism: "deterministic",
      dependencies: [...dependencies].sort(),
      recursiveGroup: group,
      requirements: [...requirements].sort(),
    };
  });
  const externFunctions = application.nodes
    .filter((node): node is Extract<Node, { kind: "externFunction" }> => node.kind === "externFunction")
    .map((node) => ({
      id: node.id,
      name: node.name,
      parameters: node.parameters,
      resultType: node.resultType,
      purity: node.purity,
      determinism: node.determinism,
    }));
  const expressions = providerExpressionBindings(application, nodes);
  return providerIrSchema.parse({
    schemaVersion: 1,
    applicationId: application.root,
    functions,
    externFunctions,
    expressions,
    requirements: [...new Set([
      ...functions.flatMap((declaration) => declaration.requirements),
      ...expressions.flatMap((binding) => binding.requirements),
    ])].sort(),
  });
}

export function parseProviderIr(input: unknown): ProviderIr {
  return providerIrSchema.parse(input);
}

export function serializeProviderIr(ir: ProviderIr): string {
  return `${JSON.stringify(parseProviderIr(ir), null, 2)}\n`;
}

export class ProviderInliningError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProviderInliningError";
  }
}

function rewriteProviderExpression(
  expression: ProviderExpression,
  rewriteReference: (expression: Extract<ProviderExpression, { kind: "reference" }>) => ProviderExpression,
  rewriteCall: (expression: Extract<ProviderExpression, { kind: "call" }>, arguments_: ProviderExpression[]) => ProviderExpression,
): ProviderExpression {
  const visit = (value: ProviderExpression): ProviderExpression => rewriteProviderExpression(value, rewriteReference, rewriteCall);
  switch (expression.kind) {
    case "reference": return rewriteReference(expression);
    case "member": return { ...expression, object: visit(expression.object) };
    case "relation": return { ...expression, source: visit(expression.source) };
    case "project": return { ...expression, collection: visit(expression.collection) };
    case "binary":
    case "elementWise": return { ...expression, left: visit(expression.left), right: visit(expression.right) };
    case "unary":
    case "aggregate": return { ...expression, operand: visit(expression.operand) };
    case "call": return rewriteCall(expression, expression.arguments.map(visit));
    case "conditional": return {
      ...expression,
      condition: visit(expression.condition),
      whenTrue: visit(expression.whenTrue),
      whenFalse: visit(expression.whenFalse),
    };
    case "object": return { ...expression, fields: expression.fields.map((field) => ({ ...field, value: visit(field.value) })) };
    case "list": return { ...expression, items: expression.items.map(visit) };
    case "literal": return expression;
  }
}

/** Expands native Slopmissle calls for providers which translate expressions directly. */
export function inlineProviderFunctions(providerIr: ProviderIr, expression: ProviderExpression): ProviderExpression {
  const functions = new Map(providerIr.functions.map((declaration) => [declaration.id, declaration]));
  const expand = (value: ProviderExpression, stack: string[]): ProviderExpression => rewriteProviderExpression(
    value,
    (reference) => reference,
    (call, arguments_) => {
      if (call.target.kind !== "function") return { ...call, arguments: arguments_ };
      const declaration = functions.get(call.target.id);
      if (!declaration) throw new ProviderInliningError(`Unknown provider function ${call.target.id}`);
      if (stack.includes(declaration.id)) {
        throw new ProviderInliningError(`Cannot inline recursive provider function ${[...stack, declaration.id].join(" -> ")}`);
      }
      if (arguments_.length !== declaration.parameters.length) {
        throw new ProviderInliningError(`Function ${declaration.name} expects ${declaration.parameters.length} arguments, received ${arguments_.length}`);
      }
      const substitutions = new Map(declaration.parameters.map((parameter, index) => [parameter.name, arguments_[index]!]));
      const substituted = rewriteProviderExpression(
        declaration.body,
        (reference) => reference.target.kind === "parameter" && reference.target.ownerId === declaration.id
          ? providerExpressionSchema.parse(substitutions.get(reference.target.name) ?? reference)
          : reference,
        (nested, nestedArguments) => ({ ...nested, arguments: nestedArguments }),
      );
      return expand(substituted, [...stack, declaration.id]);
    },
  );
  return expand(expression, []);
}

export function analyzeProviderCompatibility(
  providerIr: ProviderIr,
  profile: ProviderCapabilityProfile,
): ProviderCompatibilityReport {
  const byId = new Map(providerIr.functions.map((declaration) => [declaration.id, declaration]));
  const externCalls = (expression: ProviderExpression, into = new Set<string>()): Set<string> => {
    if (expression.kind === "call") {
      if (expression.target.kind === "externFunction") into.add(expression.target.id);
      expression.arguments.forEach((argument) => externCalls(argument, into));
    } else if (expression.kind === "binary" || expression.kind === "elementWise") {
      externCalls(expression.left, into);
      externCalls(expression.right, into);
    } else if (expression.kind === "unary" || expression.kind === "aggregate") {
      externCalls(expression.operand, into);
    } else if (expression.kind === "member") {
      externCalls(expression.object, into);
    } else if (expression.kind === "relation") {
      externCalls(expression.source, into);
    } else if (expression.kind === "project") {
      externCalls(expression.collection, into);
    } else if (expression.kind === "conditional") {
      externCalls(expression.condition, into);
      externCalls(expression.whenTrue, into);
      externCalls(expression.whenFalse, into);
    } else if (expression.kind === "object") {
      expression.fields.forEach((field) => externCalls(field.value, into));
    } else if (expression.kind === "list") {
      expression.items.forEach((item) => externCalls(item, into));
    }
    return into;
  };
  const dependencyGraph = new Map(providerIr.functions.map((declaration) => [
    declaration.id,
    callDependencies(declaration.body),
  ]));
  const transitiveRequirements = (
    declaration: ProviderFunction,
    seen = new Set<string>(),
  ): Set<ProviderRequirement> => {
    if (seen.has(declaration.id)) return new Set();
    seen.add(declaration.id);
    const requirements = expressionRequirements(declaration.body);
    if (recursiveGroup(declaration.id, dependencyGraph).length > 0) requirements.add("recursion");
    for (const dependency of callDependencies(declaration.body)) {
      const target = byId.get(dependency);
      if (target) {
        for (const requirement of transitiveRequirements(target, seen)) requirements.add(requirement);
      }
    }
    return requirements;
  };
  const transitiveExternCalls = (
    expression: ProviderExpression,
    seen = new Set<string>(),
  ): Set<string> => {
    const calls = externCalls(expression);
    for (const dependency of callDependencies(expression)) {
      if (seen.has(dependency)) continue;
      seen.add(dependency);
      const target = byId.get(dependency);
      if (!target) continue;
      for (const id of transitiveExternCalls(target.body, seen)) calls.add(id);
    }
    return calls;
  };
  const modeFor = (unsupported: ProviderRequirement[], unbound: string[]) =>
    unsupported.length === 0 && unbound.length === 0
      ? "provider" as const
      : profile.allowApplicationFallback ? "application" as const : "rejected" as const;
  const decisions = providerIr.functions.map((declaration): ProviderFunctionDecision => {
    const unsupportedRequirements = [...transitiveRequirements(declaration)]
      .filter((requirement) => !profile.requirements.has(requirement))
      .sort();
    const unboundExternFunctions = [...transitiveExternCalls(declaration.body)]
      .filter((id) => !profile.externFunctions?.has(id))
      .sort();
    return {
      functionId: declaration.id,
      mode: modeFor(unsupportedRequirements, unboundExternFunctions),
      unsupportedRequirements,
      unboundExternFunctions,
    };
  });
  const expressions = providerIr.expressions.map((binding): ProviderExpressionDecision => {
    const requirements = expressionRequirements(binding.expression);
    for (const dependency of callDependencies(binding.expression)) {
      const declaration = byId.get(dependency);
      if (!declaration) continue;
      for (const requirement of transitiveRequirements(declaration)) requirements.add(requirement);
    }
    const unsupportedRequirements = [...requirements]
      .filter((requirement) => !profile.requirements.has(requirement))
      .sort();
    const unboundExternFunctions = [...transitiveExternCalls(binding.expression)]
      .filter((id) => !profile.externFunctions?.has(id))
      .sort();
    return {
      ownerId: binding.ownerId,
      location: binding.location,
      mode: modeFor(unsupportedRequirements, unboundExternFunctions),
      unsupportedRequirements,
      unboundExternFunctions,
    };
  });
  return {
    provider: profile.name,
    compatible: [...decisions, ...expressions].every((decision) => decision.mode !== "rejected"),
    decisions,
    expressions,
  };
}
