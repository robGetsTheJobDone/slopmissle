import { z } from "zod";
import { providerIrSchema } from "./provider.js";
import { irIdSchema } from "./base.js";
import { validateScheduleTiming } from "./schedule.js";
import type { TypeExpression } from "./layers/domain.js";
import type { RenderNode } from "./layers/interface.js";
import {
  callableName,
  expressionSchema,
  type Expression as QueryExpression,
} from "./expression.js";
import {
  actionNodeSchema,
  auditNodeSchema,
  assetNodeSchema,
  authorizationManifestSchema,
  authenticationManifestSchema,
  capabilityNodeSchema,
  blobStoreNodeSchema,
  blobAdapterNodeSchema,
  cacheAdapterNodeSchema,
  keyValueAdapterNodeSchema,
  keyValueStoreNodeSchema,
  schedulerAdapterNodeSchema,
  searchAdapterNodeSchema,
  embeddingProviderNodeSchema,
  vectorAdapterNodeSchema,
  componentNodeSchema,
  configurationNodeSchema,
  featureFlagNodeSchema,
  localizationNodeSchema,
  translationNodeSchema,
  mcpServerNodeSchema,
  outboxNodeSchema,
  derivedStateNodeSchema,
  designTokenNodeSchema,
  designAssetNodeSchema,
  designSystemNodeSchema,
  designStyleNodeSchema,
  designStylePropertyKinds,
  designStyleTokenCategories,
  designStyleValueProblem,
  designStyleGradientProblem,
  resolveDesignStyle,
  type DesignStyleDeclaration,
  type DesignStyleValueKind,
  deploymentNodeSchema,
  effectNodeSchema,
  eventNodeSchema,
  identityNodeSchema,
  idempotencyPolicyNodeSchema,
  invariantNodeSchema,
  integrationNodeSchema,
  externHandlerNodeSchema,
  externFunctionNodeSchema,
  functionNodeSchema,
  scheduleNodeSchema,
  jobNodeSchema,
  layoutNodeSchema,
  localStateNodeSchema,
  layerStubNodeSchemas,
  mutationNodeSchema,
  navigationNodeSchema,
  persistenceNodeSchema,
  policyNodeSchema,
  queryNodeSchema,
  queryCacheNodeSchema,
  rateLimitNodeSchema,
  roleNodeSchema,
  searchIndexNodeSchema,
  vectorIndexNodeSchema,
  renderNodeSchema,
  relationNodeSchema,
  serverStateNodeSchema,
  sessionStateNodeSchema,
  subscriptionNodeSchema,
  transactionNodeSchema,
  typeExpressionSchema,
  typeNodeSchema,
  workflowNodeSchema,
  webhookNodeSchema,
  agentNodeSchema,
  handoffNodeSchema,
  processNodeSchema,
  consistencyNodeSchema,
  sagaNodeSchema,
  migrationNodeSchema,
  deprecationNodeSchema,
  syncNodeSchema,
  collaborationNodeSchema,
  specNodeSchema,
  semanticTestNodeSchema,
  propertyNodeSchema,
  observeNodeSchema,
  performanceBudgetNodeSchema,
  classificationNodeSchema,
  consentNodeSchema,
  stubNodeKinds,
} from "./layers/index.js";

export * from "./base.js";
export * from "./localization.js";
export * from "./expression.js";
export * from "./provider.js";
export * from "./retrieval.js";
export * from "./layers/index.js";
export * from "./schedule.js";
export * from "./vocabulary.js";
export * from "./node-catalog.js";
export * from "./principal.js";
export * from "./time.js";
import { builtinFunctionResultType, builtinFunctions, isBuiltinFunction } from "./time.js";
import { operationHasCaller, principalValueType } from "./principal.js";

const id = irIdSchema;

const applicationNodeSchema = z.object({
  id,
  kind: z.literal("application"),
  name: z.string().min(1),
});

const entityNodeSchema = z.object({
  id,
  kind: z.literal("entity"),
  name: z.string().min(1),
});

const fieldNodeSchema = z.object({
  id,
  kind: z.literal("field"),
  name: z.string().min(1),
  valueType: typeExpressionSchema,
  required: z.boolean(),
});

const viewNodeSchema = z.object({
  id,
  kind: z.literal("view"),
  name: z.string().min(1),
  title: z.string().min(1),
  /** Further lists the view reads, each readable under its own name. */
  additionalData: z.array(z.object({ name: z.string().min(1), sourceId: id })).optional(),
  renderTree: z.array(renderNodeSchema).default([]),
});

const nodeSchemaOptions = [
  applicationNodeSchema,
  typeNodeSchema,
  functionNodeSchema,
  entityNodeSchema,
  fieldNodeSchema,
  queryNodeSchema,
  searchIndexNodeSchema,
  vectorIndexNodeSchema,
  viewNodeSchema,
  designTokenNodeSchema,
  designAssetNodeSchema,
  designSystemNodeSchema,
  designStyleNodeSchema,
  mutationNodeSchema,
  actionNodeSchema,
  assetNodeSchema,
  blobStoreNodeSchema,
  blobAdapterNodeSchema,
  queryCacheNodeSchema,
  cacheAdapterNodeSchema,
  keyValueStoreNodeSchema,
  keyValueAdapterNodeSchema,
  schedulerAdapterNodeSchema,
  searchAdapterNodeSchema,
  embeddingProviderNodeSchema,
  vectorAdapterNodeSchema,
  configurationNodeSchema,
  featureFlagNodeSchema,
  localizationNodeSchema,
  translationNodeSchema,
  mcpServerNodeSchema,
  outboxNodeSchema,
  rateLimitNodeSchema,
  idempotencyPolicyNodeSchema,
  webhookNodeSchema,
  auditNodeSchema,
  componentNodeSchema,
  transactionNodeSchema,
  subscriptionNodeSchema,
  serverStateNodeSchema,
  eventNodeSchema,
  effectNodeSchema,
  persistenceNodeSchema,
  identityNodeSchema,
  roleNodeSchema,
  capabilityNodeSchema,
  policyNodeSchema,
  relationNodeSchema,
  invariantNodeSchema,
  localStateNodeSchema,
  derivedStateNodeSchema,
  sessionStateNodeSchema,
  integrationNodeSchema,
  externHandlerNodeSchema,
  externFunctionNodeSchema,
  scheduleNodeSchema,
  deploymentNodeSchema,
  layoutNodeSchema,
  navigationNodeSchema,
  workflowNodeSchema,
  jobNodeSchema,
  agentNodeSchema,
  handoffNodeSchema,
  processNodeSchema,
  consistencyNodeSchema,
  sagaNodeSchema,
  migrationNodeSchema,
  deprecationNodeSchema,
  syncNodeSchema,
  collaborationNodeSchema,
  specNodeSchema,
  semanticTestNodeSchema,
  propertyNodeSchema,
  observeNodeSchema,
  performanceBudgetNodeSchema,
  classificationNodeSchema,
  consentNodeSchema,
  ...layerStubNodeSchemas,
] as const;

export const nodeSchema = z.union(
  nodeSchemaOptions.map((schema) => schema.strict()) as unknown as typeof nodeSchemaOptions,
);

export type Node = z.infer<typeof nodeSchema>;
export type NodeKind = Node["kind"];

const simpleEdgeSchema = z.object({
  kind: z.enum([
    "contains",
    "reads",
    "selects",
    "binds",
    "writes",
    "invokes",
    "dispatches",
    "renders",
    "grants",
    "requires",
    "appliesTo",
    "requiresRole",
    "authorizes",
    "includes",
    "handles",
    "stores",
    "uses",
    "subscribes",
    "refreshes",
    "triggeredBy",
    "traverses",
    "relatesFrom",
    "relatesTo",
    "constrains",
    "usesLayout",
    "ownedBy",
    "exposesTo",
    "represents",
    "holdsRole",
    "provides",
    "queries",
    "storesAsset",
    "adaptsBlobStore",
    "bindsBlobAdapter",
    "cachesQuery",
    "invalidatedBy",
    "adaptsQueryCache",
    "bindsCacheAdapter",
    "limits",
    "governsIdempotency",
    "webhookEvent",
    "audits",
    "indexesEntity",
    "refreshesSearchIndex",
    "usesKeyValueStore",
    "adaptsKeyValueStore",
    "bindsKeyValueAdapter",
    "bindsSchedulerAdapter",
    "adaptsSearchIndex",
    "bindsSearchAdapter",
    "indexesVectorEntity",
    "refreshesVectorIndex",
    "embedsVectorIndex",
    "adaptsVectorIndex",
    "bindsEmbeddingProvider",
    "bindsVectorAdapter",
    "fires",
    "usesHandler",
  ]),
  from: id,
  to: id,
});

export const valueExpressionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("input"), name: z.string().min(1) }).strict(),
  z.object({
    kind: z.literal("literal"),
    value: z.union([z.string(), z.number(), z.boolean(), z.null()]),
  }).strict(),
  z.object({ kind: z.literal("expression"), value: expressionSchema }).strict(),
]);

const assignmentEdgeSchema = z.object({
  kind: z.literal("assigns"),
  from: id,
  to: id,
  value: valueExpressionSchema,
});

type AssignmentEdge = z.infer<typeof assignmentEdgeSchema>;

const emissionEdgeSchema = z.object({
  kind: z.literal("emits"),
  from: id,
  to: id,
  payload: z.record(z.string().min(1), valueExpressionSchema),
});

type EmissionEdge = z.infer<typeof emissionEdgeSchema>;

const scheduleEdgeSchema = z.object({
  kind: z.literal("schedules"),
  from: id,
  to: id,
  order: z.number().int().nonnegative(),
});

type ScheduleEdge = z.infer<typeof scheduleEdgeSchema>;

const placementEdgeSchema = z.object({
  kind: z.literal("places"),
  from: id,
  to: id,
  region: z.string().min(1),
});

type PlacementEdge = z.infer<typeof placementEdgeSchema>;

const routeEdgeSchema = z.object({
  kind: z.literal("routes"),
  from: id,
  to: id,
  name: z.string().min(1),
  path: z.string().regex(/^\/[^\s]*$/),
  label: z.string().min(1).optional(),
  order: z.number().int().nonnegative(),
  requiredCapabilityId: id.optional(),
  /** Reachable without signing in. */
  public: z.literal(true).optional(),
  tab: z.boolean().default(false),
  tabRoleIds: z.array(id).optional(),
});

type RouteEdge = z.infer<typeof routeEdgeSchema>;

const derivationEdgeSchema = z.object({
  kind: z.literal("derivesFrom"),
  from: id,
  to: id,
  field: z.string().min(1),
});

type DerivationEdge = z.infer<typeof derivationEdgeSchema>;

const integrationCallEdgeSchema = z.object({
  kind: z.literal("calls"),
  from: id,
  to: id,
  operation: z.string().min(1),
  arguments: z.array(z.object({ name: z.string().min(1), value: expressionSchema }).strict()).optional(),
});

type IntegrationCallEdge = z.infer<typeof integrationCallEdgeSchema>;

const integrationBindingEdgeSchema = z.object({
  kind: z.literal("bindsIntegration"),
  from: id,
  to: id,
  configurationKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/),
});

type IntegrationBindingEdge = z.infer<typeof integrationBindingEdgeSchema>;

export const edgeSchema = z.union([
  simpleEdgeSchema.strict(),
  assignmentEdgeSchema.strict(),
  emissionEdgeSchema.strict(),
  scheduleEdgeSchema.strict(),
  placementEdgeSchema.strict(),
  routeEdgeSchema.strict(),
  derivationEdgeSchema.strict(),
  integrationCallEdgeSchema.strict(),
  integrationBindingEdgeSchema.strict(),
]);

export type Edge = z.infer<typeof edgeSchema>;

export const applicationIrSchema = z.object({
  schemaVersion: z.literal(1),
  root: id,
  nodes: z.array(nodeSchema),
  edges: z.array(edgeSchema),
  authorization: authorizationManifestSchema.default({
    schemaVersion: 1,
    defaultEffect: "deny",
    relationships: [],
    permissions: [],
    operations: [],
    visibilityPredicates: [],
  }),
  authentication: authenticationManifestSchema.nullable().default(null),
  provider: providerIrSchema.optional(),
}).strict();

export type ApplicationIr = z.infer<typeof applicationIrSchema>;

export interface Diagnostic {
  code: string;
  message: string;
  targetId?: string;
}

export const applicationIrEdgeRules: Record<Edge["kind"], ReadonlyArray<readonly [NodeKind, NodeKind]>> = {
  contains: [
    ["application", "entity"],
    ["application", "type"],
    ["application", "query"],
    ["application", "mutation"],
    ["application", "action"],
    ["application", "component"],
    ["application", "identity"],
    ["application", "role"],
    ["application", "capability"],
    ["application", "policy"],
    ["application", "transaction"],
    ["application", "event"],
    ["application", "effect"],
    ["application", "persistence"],
    ["application", "subscription"],
    ["application", "serverState"],
    ["application", "workflow"],
    ["application", "job"],
    ["application", "relation"],
    ["application", "invariant"],
    ["application", "layout"],
    ["application", "navigation"],
    ["application", "localState"],
    ["application", "derivedState"],
    ["application", "sessionState"],
    ["application", "integration"],
    ["application", "externHandler"],
    ["application", "externFunction"],
    ["application", "function"],
    ["application", "schedule"],
    ["application", "deployment"],
    ["application", "view"],
    ["application", "designToken"],
    ["application", "designAsset"],
    ["application", "designSystem"],
    ["application", "designStyle"],
    ["application", "asset"],
    ["application", "blobStore"],
    ["application", "blobAdapter"],
    ["application", "queryCache"],
    ["application", "cacheAdapter"],
    ["application", "keyValueStore"],
    ["application", "keyValueAdapter"],
    ["application", "schedulerAdapter"],
    ["application", "rateLimit"],
    ["application", "idempotencyPolicy"],
    ["application", "webhook"],
    ["application", "audit"],
    ["application", "searchIndex"],
    ["application", "searchAdapter"],
    ["application", "configuration"],
    ["application", "outbox"],
    ["application", "mcpServer"],
    ["application", "localization"],
    ["application", "translation"],
    ["application", "featureFlag"],
    ["application", "agent"],
    ["application", "handoff"],
    ["application", "process"],
    ["application", "consistency"],
    ["application", "saga"],
    ["application", "migration"],
    ["application", "deprecation"],
    ["application", "sync"],
    ["application", "collaboration"],
    ["application", "spec"],
    ["application", "semanticTest"],
    ["application", "property"],
    ["application", "observe"],
    ["application", "performanceBudget"],
    ["application", "classification"],
    ["application", "consent"],
    ["application", "vectorIndex"],
    ["application", "embeddingProvider"],
    ["application", "vectorAdapter"],
    ["entity", "field"],
    ...stubNodeKinds.map((kind) => ["application", kind] as const),
  ],
  reads: [["query", "entity"]],
  selects: [["query", "field"]],
  binds: [
    ["view", "query"],
    ["view", "serverState"],
    ["serverState", "query"],
  ],
  writes: [["mutation", "entity"]],
  queries: [["mutation", "query"]],
  storesAsset: [["blobStore", "asset"]],
  adaptsBlobStore: [["blobAdapter", "blobStore"]],
  bindsBlobAdapter: [["deployment", "blobAdapter"]],
  cachesQuery: [["queryCache", "query"]],
  invalidatedBy: [["queryCache", "event"]],
  adaptsQueryCache: [["cacheAdapter", "queryCache"]],
  bindsCacheAdapter: [["deployment", "cacheAdapter"]],
  limits: [
    ["rateLimit", "query"],
    ["rateLimit", "action"],
    ["rateLimit", "job"],
  ],
  governsIdempotency: [
    ["idempotencyPolicy", "query"],
    ["idempotencyPolicy", "action"],
    ["idempotencyPolicy", "job"],
  ],
  webhookEvent: [["webhook", "event"]],
  audits: [["audit", "mutation"]],
  indexesEntity: [["searchIndex", "entity"]],
  refreshesSearchIndex: [["searchIndex", "event"]],
  adaptsSearchIndex: [["searchAdapter", "searchIndex"]],
  bindsSearchAdapter: [["deployment", "searchAdapter"]],
  indexesVectorEntity: [["vectorIndex", "entity"]],
  refreshesVectorIndex: [["vectorIndex", "event"]],
  embedsVectorIndex: [["embeddingProvider", "vectorIndex"]],
  adaptsVectorIndex: [["vectorAdapter", "vectorIndex"]],
  bindsEmbeddingProvider: [["deployment", "embeddingProvider"]],
  bindsVectorAdapter: [["deployment", "vectorAdapter"]],
  usesKeyValueStore: [
    ["rateLimit", "keyValueStore"],
    ["idempotencyPolicy", "keyValueStore"],
    ["webhook", "keyValueStore"],
  ],
  adaptsKeyValueStore: [["keyValueAdapter", "keyValueStore"]],
  bindsKeyValueAdapter: [["deployment", "keyValueAdapter"]],
  bindsSchedulerAdapter: [["deployment", "schedulerAdapter"]],
  assigns: [["mutation", "field"]],
  invokes: [["action", "mutation"]],
  dispatches: [["component", "action"]],
  renders: [
    ["view", "component"],
    ["component", "component"],
  ],
  grants: [["role", "capability"]],
  requires: [
    ["mutation", "capability"],
    ["query", "capability"],
  ],
  appliesTo: [["policy", "identity"]],
  requiresRole: [["policy", "role"]],
  authorizes: [
    ["policy", "mutation"],
    ["policy", "query"],
  ],
  includes: [["transaction", "mutation"]],
  handles: [["effect", "event"]],
  emits: [["mutation", "event"]],
  stores: [["persistence", "entity"]],
  uses: [["transaction", "persistence"]],
  subscribes: [["subscription", "event"]],
  refreshes: [["subscription", "serverState"]],
  triggeredBy: [["workflow", "event"]],
  fires: [["schedule", "workflow"]],
  usesHandler: [["effect", "externHandler"], ["job", "externHandler"]],
  traverses: [["query", "relation"]],
  schedules: [["workflow", "job"]],
  relatesFrom: [["relation", "entity"]],
  relatesTo: [["relation", "entity"]],
  constrains: [["invariant", "entity"], ["invariant", "field"]],
  usesLayout: [["navigation", "layout"]],
  places: [["layout", "view"]],
  routes: [["navigation", "view"]],
  ownedBy: [["localState", "component"]],
  exposesTo: [["derivedState", "component"]],
  derivesFrom: [["derivedState", "localState"]],
  represents: [["sessionState", "identity"]],
  holdsRole: [["sessionState", "role"]],
  provides: [["sessionState", "capability"]],
  calls: [
    ["job", "integration"],
    ["mutation", "integration"],
  ],
  bindsIntegration: [["deployment", "integration"]],
};

export function isApplicationIrEdgeAllowed(
  kind: Edge["kind"],
  fromKind: NodeKind,
  toKind: NodeKind,
): boolean {
  return applicationIrEdgeRules[kind].some(
    ([allowedFrom, allowedTo]) => allowedFrom === fromKind && allowedTo === toKind,
  );
}

function resolveNamedType(
  expression: TypeExpression,
  nodes: ReadonlyMap<string, Node>,
  seen: ReadonlySet<string> = new Set(),
): TypeExpression | undefined {
  if (expression.kind !== "named") return expression;
  if (seen.has(expression.typeId)) return undefined;
  const target = nodes.get(expression.typeId);
  if (!target || target.kind !== "type") return undefined;
  const nextSeen = new Set(seen);
  nextSeen.add(expression.typeId);
  return resolveNamedType(target.value, nodes, nextSeen);
}

function normalizedType(
  expression: TypeExpression,
  nodes: ReadonlyMap<string, Node>,
  seen: ReadonlySet<string> = new Set(),
): unknown {
  switch (expression.kind) {
    case "named": {
      // Stryker disable next-line StringLiteral: The cycle sentinel is internal and equality-relevant through its id; no schema-valid type can collide with a sentinel discriminator.
      if (seen.has(expression.typeId)) return { kind: "cycle", id: expression.typeId };
      const target = nodes.get(expression.typeId);
      if (!target || target.kind !== "type") return expression;
      const nextSeen = new Set(seen);
      nextSeen.add(expression.typeId);
      return normalizedType(target.value, nodes, nextSeen);
    }
  }
  switch (expression.kind) {
    case "primitive":
    case "literal":
    case "reference":
      return expression;
    case "optional":
      // Stryker disable next-line StringLiteral: Internal normalized discriminators are compared symmetrically, and an empty discriminator cannot occur in a schema-valid TypeExpression.
      return { kind: "optional", value: normalizedType(expression.value, nodes, seen) };
    case "list":
      // Stryker disable next-line StringLiteral: Internal normalized discriminators are compared symmetrically, and an empty discriminator cannot occur in a schema-valid TypeExpression.
      return { kind: "list", item: normalizedType(expression.item, nodes, seen) };
    case "object":
      return {
        // Stryker disable next-line StringLiteral: Internal normalized discriminators are compared symmetrically, and an empty discriminator cannot occur in a schema-valid TypeExpression.
        kind: "object",
        fields: expression.fields.map((field) => ({
          name: field.name,
          valueType: normalizedType(field.valueType, nodes, seen),
        })),
      };
    case "union":
      return {
        // Stryker disable next-line StringLiteral: Internal normalized discriminators are compared symmetrically, and an empty discriminator cannot occur in a schema-valid TypeExpression.
        kind: "union",
        members: expression.members.map((member) => normalizedType(member, nodes, seen)),
      };
  }
}

function typesEqual(
  left: TypeExpression,
  right: TypeExpression,
  nodes: ReadonlyMap<string, Node>,
): boolean {
  return JSON.stringify(normalizedType(left, nodes)) === JSON.stringify(normalizedType(right, nodes));
}

function describeType(expression: TypeExpression): string {
  switch (expression.kind) {
    case "primitive":
      return expression.name;
    case "literal":
      return JSON.stringify(expression.value);
    case "named":
      return expression.typeId;
    case "optional":
      return `optional<${describeType(expression.value)}>`;
    case "list":
      return `list<${describeType(expression.item)}>`;
    case "reference":
      return `reference<${expression.entityId}>`;
    case "object":
      return "object";
    case "union":
      return `union<${expression.members.map(describeType).join(", ")}>`;
  }
}

function primitiveName(
  expression: TypeExpression,
  nodes: ReadonlyMap<string, Node>,
  allowOptional = false,
): "string" | "integer" | "decimal" | "boolean" | "date" | "timestamp" | undefined {
  const resolved = resolveNamedType(expression, nodes);
  if (!resolved) return undefined;
  if (resolved.kind === "primitive") return resolved.name === "text" ? "string" : resolved.name;
  if (allowOptional && resolved.kind === "optional") {
    return primitiveName(resolved.value, nodes, false);
  }
  return undefined;
}

function directReferenceEntity(
  expression: TypeExpression,
  nodes: ReadonlyMap<string, Node>,
): string | undefined {
  const resolved = resolveNamedType(expression, nodes);
  if (!resolved) return undefined;
  if (resolved.kind === "optional") {
    return directReferenceEntity(resolved.value, nodes);
  }
  return resolved.kind === "reference" ? resolved.entityId : undefined;
}

function validateTypeExpression(
  expression: TypeExpression,
  ownerId: string,
  nodes: ReadonlyMap<string, Node>,
  diagnostics: Diagnostic[],
  typeTrail: ReadonlySet<string> = new Set(),
): void {
  switch (expression.kind) {
    case "primitive":
    case "literal":
      return;
    case "named": { 
      const target = nodes.get(expression.typeId);
      if (!target || target.kind !== "type") {
        diagnostics.push({
          code: "UNKNOWN_NAMED_TYPE",
          message: `Type expression on ${ownerId} references unknown type ${expression.typeId}`,
          targetId: ownerId,
        });
        return;
      }
      if (typeTrail.has(expression.typeId)) {
        diagnostics.push({
          code: "CYCLIC_NAMED_TYPE",
          message: `Type expression on ${ownerId} contains a named type cycle through ${expression.typeId}`,
          targetId: ownerId,
        });
        return;
      }
      const nextTrail = new Set(typeTrail);
      nextTrail.add(expression.typeId);
      validateTypeExpression(target.value, ownerId, nodes, diagnostics, nextTrail);
      return;
    }
    case "reference": {
      const entity = nodes.get(expression.entityId);
      if (!entity || entity.kind !== "entity") {
        diagnostics.push({
          code: "UNKNOWN_REFERENCE_ENTITY",
          message: `Type expression on ${ownerId} references unknown entity ${expression.entityId}`,
          targetId: ownerId,
        });
      }
      return;
    }
    case "optional":
      validateTypeExpression(expression.value, ownerId, nodes, diagnostics, typeTrail);
      return;
    case "list":
      validateTypeExpression(expression.item, ownerId, nodes, diagnostics, typeTrail);
      return;
    case "object": {
      const names = new Set<string>();
      for (const field of expression.fields) {
        if (names.has(field.name)) {
          diagnostics.push({
            code: "DUPLICATE_OBJECT_TYPE_FIELD",
            message: `Object type on ${ownerId} has duplicate field ${field.name}`,
            targetId: ownerId,
          });
        }
        names.add(field.name);
        validateTypeExpression(field.valueType, ownerId, nodes, diagnostics, typeTrail);
      }
      return;
    }
    case "union": {
      const members = new Set<string>();
      for (const member of expression.members) {
        const signature = JSON.stringify(normalizedType(member, nodes));
        if (members.has(signature)) {
          diagnostics.push({
            code: "DUPLICATE_UNION_MEMBER",
            message: `Union type on ${ownerId} contains a duplicate member`,
            targetId: ownerId,
          });
        }
        members.add(signature);
        validateTypeExpression(member, ownerId, nodes, diagnostics, typeTrail);
      }
    }
  }
}

function walkRenderTree(
  tree: readonly RenderNode[],
  visit: (node: RenderNode) => void,
): void {
  for (const node of tree) {
    visit(node);
    switch (node.kind) {
      case "stack":
      case "grid":
      case "split":
      case "overlay":
      case "scroll":
      case "gesture":
        walkRenderTree(node.children, visit);
        break;
      case "repeat":
        walkRenderTree(node.children, visit);
        walkRenderTree(node.loading, visit);
        walkRenderTree(node.empty, visit);
        walkRenderTree(node.error, visit);
        break;
      case "slot":
        walkRenderTree(node.fallback, visit);
        break;
      case "componentInstance":
        walkRenderTree(node.children, visit);
        for (const slot of node.slots) walkRenderTree(slot.children, visit);
        break;
      case "conditional":
        walkRenderTree(node.children, visit);
        walkRenderTree(node.alternate, visit);
        break;
      case "text":
      case "asset":
      case "image":
      case "button":
      case "form":
        break;
    }
  }
}

function validateRenderTree(
  tree: readonly RenderNode[],
  owner: Extract<Node, { kind: "component" | "view" }>,
  nodes: ReadonlyMap<string, Node>,
  ir: ApplicationIr,
  diagnostics: Diagnostic[],
): void {
  const instanceIds = new Set<string>();
  const routes = new Set(
    ir.edges
      .filter((edge): edge is RouteEdge => edge.kind === "routes")
      .map((edge) => edge.name),
  );

  walkRenderTree(tree, (renderNode) => {
    if (renderNode.kind === "asset") {
      if (nodes.get(renderNode.assetId)?.kind !== "designAsset") diagnostics.push({
        code: "UNKNOWN_RENDER_DESIGN_ASSET",
        message: `${owner.kind} ${owner.id} references unknown design asset ${renderNode.assetId}`,
        targetId: owner.id,
      });
    } else if (renderNode.kind === "image") {
      if (renderNode.width === undefined && renderNode.height === undefined && renderNode.aspectRatio === undefined) {
        diagnostics.push({
          code: "IMAGE_LAYOUT_UNBOUNDED",
          message: `${owner.kind} ${owner.id} image must declare width, height, or aspect ratio`,
          targetId: owner.id,
        });
      }
    } else if (renderNode.kind === "componentInstance") {
      if (instanceIds.has(renderNode.id)) {
        diagnostics.push({
          code: "DUPLICATE_COMPONENT_INSTANCE_ID",
          message: `${owner.kind} ${owner.id} contains duplicate component instance ${renderNode.id}`,
          targetId: owner.id,
        });
      }
      instanceIds.add(renderNode.id);

      const definition = nodes.get(renderNode.componentId);
      if (!definition || definition.kind !== "component") {
        diagnostics.push({
          code: "UNKNOWN_COMPONENT_DEFINITION",
          message: `Instance ${renderNode.id} references unknown component ${renderNode.componentId}`,
          targetId: owner.id,
        });
        return;
      }

      const propNames = new Set(definition.props.map((prop) => prop.name));
      const boundProps = new Set<string>();
      for (const binding of renderNode.bindings) {
        if (!propNames.has(binding.prop)) {
          diagnostics.push({
            code: "UNKNOWN_COMPONENT_PROP",
            message: `Instance ${renderNode.id} binds unknown prop ${binding.prop}`,
            targetId: owner.id,
          });
        }
        if (boundProps.has(binding.prop)) {
          diagnostics.push({
            code: "DUPLICATE_COMPONENT_BINDING",
            message: `Instance ${renderNode.id} binds prop ${binding.prop} more than once`,
            targetId: owner.id,
          });
        }
        boundProps.add(binding.prop);
      }
      for (const prop of definition.props) {
        if (
          resolveNamedType(prop.valueType, nodes)?.kind !== "optional" &&
          !boundProps.has(prop.name)
        ) {
          diagnostics.push({
            code: "MISSING_COMPONENT_BINDING",
            message: `Instance ${renderNode.id} does not bind required prop ${prop.name}`,
            targetId: owner.id,
          });
        }
      }

      const slotNames = new Set(definition.slots);
      const filledSlots = new Set<string>();
      for (const fill of renderNode.slots) {
        if (!slotNames.has(fill.slot)) {
          diagnostics.push({
            code: "UNKNOWN_COMPONENT_SLOT",
            message: `Instance ${renderNode.id} fills unknown slot ${fill.slot}`,
            targetId: owner.id,
          });
        }
        if (filledSlots.has(fill.slot)) {
          diagnostics.push({
            code: "DUPLICATE_SLOT_FILL",
            message: `Instance ${renderNode.id} fills slot ${fill.slot} more than once`,
            targetId: owner.id,
          });
        }
        filledSlots.add(fill.slot);
      }
      for (const variant of renderNode.variants) {
        if (!definition.variants.includes(variant)) {
          diagnostics.push({
            code: "UNKNOWN_COMPONENT_VARIANT",
            message: `Instance ${renderNode.id} selects unknown variant ${variant}`,
            targetId: owner.id,
          });
        }
      }
    } else if (renderNode.kind === "form") {
      if (instanceIds.has(renderNode.id)) {
        diagnostics.push({
          code: "DUPLICATE_FORM_ID",
          message: `${owner.kind} ${owner.id} contains duplicate form ${renderNode.id}`,
          targetId: owner.id,
        });
      }
      instanceIds.add(renderNode.id);
      const action = nodes.get(renderNode.actionId);
      const invocation = action?.kind === "action"
        ? ir.edges.find((edge) => edge.kind === "invokes" && edge.from === action.id)
        : undefined;
      const mutation = invocation ? nodes.get(invocation.to) : undefined;
      if (action?.kind !== "action" || mutation?.kind !== "mutation") {
        diagnostics.push({
          code: "UNKNOWN_FORM_ACTION",
          message: `Form ${renderNode.id} references an unknown action`,
          targetId: owner.id,
        });
      } else {
        const inputs = new Map(mutation.inputs.map((input) => [input.name, input]));
        // Fixed arguments supply their inputs; their own checks live with the render tree's.
        const supplied = new Set<string>((renderNode.arguments ?? []).map((argument) => argument.name));
        for (const field of renderNode.fields) {
          if (field.input === "enum" && field.options.length === 0) diagnostics.push({
            code: "ENUM_FORM_OPTIONS_REQUIRED",
            message: `Form ${renderNode.id} enum field ${field.name} must declare at least one option`,
            targetId: owner.id,
          });
          if (field.input !== "enum" && field.options.length > 0) diagnostics.push({
            code: "FORM_OPTIONS_REQUIRE_ENUM",
            message: `Form ${renderNode.id} field ${field.name} declares options but is not an enum`,
            targetId: owner.id,
          });
          if (new Set(field.options).size !== field.options.length) diagnostics.push({
            code: "DUPLICATE_FORM_OPTION",
            message: `Form ${renderNode.id} enum field ${field.name} contains duplicate options`,
            targetId: owner.id,
          });
          if (supplied.has(field.name) && !(renderNode.arguments ?? []).some((argument) => argument.name === field.name)) diagnostics.push({
            code: "DUPLICATE_FORM_FIELD",
            message: `Form ${renderNode.id} declares ${field.name} more than once`,
            targetId: owner.id,
          });
          supplied.add(field.name);
          if (!inputs.has(field.name)) diagnostics.push({
            code: "UNKNOWN_FORM_FIELD",
            message: `Form ${renderNode.id} declares unknown ${action.name} input ${field.name}`,
            targetId: owner.id,
          });
        }
        for (const input of mutation.inputs) if (input.required && !supplied.has(input.name)) {
          diagnostics.push({
            code: "MISSING_FORM_FIELD",
            message: `Form ${renderNode.id} is missing required ${action.name} input ${input.name}`,
            targetId: owner.id,
          });
        }
      }
    } else if (
      renderNode.kind === "button" &&
      renderNode.handler.kind === "navigate" &&
      !routes.has(renderNode.handler.route)
    ) {
      diagnostics.push({
        code: "UNKNOWN_NAVIGATION_ROUTE",
        message: `${owner.kind} ${owner.id} navigates to unknown route ${renderNode.handler.route}`,
        targetId: owner.id,
      });
    }
  });

  validateInterfaceRenderTree(tree, owner, nodes, ir, diagnostics);
}

type QueryPath = Extract<QueryExpression, { kind: "path" }>;
type QueryValueType = TypeExpression | null | undefined;
type QueryAlias = { entityId: string; optional: boolean };

function queryRelationTarget(
  entityId: string,
  property: string,
  nodes: ReadonlyMap<string, Node>,
  ir: ApplicationIr,
): { relation: Extract<Node, { kind: "relation" }>; entityId: string; many: boolean } | undefined {
  for (const node of nodes.values()) {
    if (node.kind !== "relation") continue;
    const source = ir.edges.find(
      (edge) => edge.kind === "relatesFrom" && edge.from === node.id,
    );
    const target = ir.edges.find(
      (edge) => edge.kind === "relatesTo" && edge.from === node.id,
    );
    if (source?.to === entityId && target && node.property === property) {
      return { relation: node, entityId: target.to, many: node.relationType === "oneToMany" || node.relationType === "manyToMany" };
    }
    if (target?.to === entityId && source && node.inverse === property) {
      return { relation: node, entityId: source.to, many: node.relationType === "manyToOne" || node.relationType === "manyToMany" };
    }
  }
  return undefined;
}

function queryFieldType(
  entityId: string,
  fieldName: string,
  nodes: ReadonlyMap<string, Node>,
  ir: ApplicationIr,
): TypeExpression | undefined {
  if (fieldName === "id") return { kind: "primitive", name: "string" };
  return ir.edges
    .filter((edge) => edge.kind === "contains" && edge.from === entityId)
    .map((edge) => nodes.get(edge.to))
    .find(
      (node): node is Extract<Node, { kind: "field" }> =>
        node?.kind === "field" && node.name === fieldName,
    )?.valueType;
}

function memberType(
  valueType: TypeExpression,
  member: string,
  nodes: ReadonlyMap<string, Node>,
  ir: ApplicationIr,
): TypeExpression | undefined {
  let resolved = resolveNamedType(valueType, nodes);
  if (!resolved) return undefined;
  let optional = false;
  if (resolved.kind === "optional") {
    optional = true;
    resolved = resolveNamedType(resolved.value, nodes);
  }
  if (!resolved) return undefined;
  if (resolved.kind === "reference") {
    const field = queryFieldType(resolved.entityId, member, nodes, ir);
    if (field) {
      return optional && resolveNamedType(field, nodes)?.kind !== "optional"
        ? { kind: "optional", value: field }
        : field;
    }
    const relation = queryRelationTarget(resolved.entityId, member, nodes, ir);
    if (relation) {
      const reference: TypeExpression = {
        kind: "reference",
        entityId: relation.entityId,
      };
      const related = relation.many
        ? { kind: "list" as const, item: reference }
        : relation.relation.required
          ? reference
          : { kind: "optional" as const, value: reference };
      return optional && related.kind !== "optional"
        ? { kind: "optional", value: related }
        : related;
    }
  }
  if (resolved.kind === "object") {
    const field = resolved.fields.find((candidate) => candidate.name === member);
    if (field) {
      return optional && resolveNamedType(field.valueType, nodes)?.kind !== "optional"
        ? { kind: "optional", value: field.valueType }
        : field.valueType;
    }
  }
  return undefined;
}

function numericExpressionShape(
  valueType: TypeExpression,
  nodes: ReadonlyMap<string, Node>,
): { vector: boolean; primitive?: "integer" | "decimal" } {
  const resolved = resolveNamedType(valueType, nodes);
  if (!resolved) return { vector: false };
  if (resolved.kind === "list") {
    const primitive = primitiveName(resolved.item, nodes, true);
    return {
      vector: true,
      ...(primitive === "integer" || primitive === "decimal"
        ? { primitive }
        : {}),
    };
  }
  const primitive = primitiveName(resolved, nodes, true);
  return {
    vector: false,
    ...(primitive === "integer" || primitive === "decimal"
      ? { primitive }
      : {}),
  };
}

function resolveQueryPathType(
  path: QueryPath,
  aliases: ReadonlyMap<string, QueryAlias>,
  parameters: ReadonlyMap<string, TypeExpression>,
  ownerId: string,
  nodes: ReadonlyMap<string, Node>,
  ir: ApplicationIr,
  diagnostics: Diagnostic[],
): QueryValueType {
  let current: TypeExpression | undefined;
  if (path.target.kind === "parameter") {
    current = parameters.get(path.target.name);
    if (!current || path.target.ownerId !== ownerId) {
      diagnostics.push({
        code: "UNKNOWN_QUERY_SYMBOL",
        message: `Query ${ownerId} references unknown parameter ${path.target.name}`,
        targetId: ownerId,
      });
      return undefined;
    }
  } else if (path.target.kind === "queryAlias") {
    const alias = aliases.get(path.target.name);
    if (!alias || alias.entityId !== path.target.entityId) {
      diagnostics.push({
        code: "UNKNOWN_QUERY_SYMBOL",
        message: `Query ${ownerId} references unknown parameter or alias ${path.target.name}`,
        targetId: ownerId,
      });
      return undefined;
    }
    const reference: TypeExpression = {
      kind: "reference",
      entityId: alias.entityId,
    };
    current = alias.optional
      ? { kind: "optional", value: reference }
      : reference;
  } else {
    diagnostics.push({
      code: "UNKNOWN_QUERY_SYMBOL",
      message: `Query ${ownerId} references invalid ${path.target.kind} symbol ${path.root}`,
      targetId: ownerId,
    });
    return undefined;
  }

  for (const segment of path.segments) {
    let resolved = resolveNamedType(current, nodes);
    if (!resolved) return undefined;
    let inheritedOptional = false;
    if (resolved.kind === "optional") {
      inheritedOptional = true;
      resolved = resolveNamedType(resolved.value, nodes);
    }
    if (!resolved) return undefined;

    if (resolved.kind === "list" && segment === "count") {
      const count: TypeExpression = { kind: "primitive", name: "integer" };
      current = inheritedOptional ? { kind: "optional", value: count } : count;
      continue;
    }
    if (resolved.kind === "list") {
      const projected = memberType(resolved.item, segment, nodes, ir);
      if (projected) {
        const projection: TypeExpression = { kind: "list", item: projected };
        current = inheritedOptional
          ? { kind: "optional", value: projection }
          : projection;
        continue;
      }
    }

    if (resolved.kind === "reference") {
      const fieldType = queryFieldType(resolved.entityId, segment, nodes, ir);
      if (fieldType) {
        current =
          inheritedOptional && resolveNamedType(fieldType, nodes)?.kind !== "optional"
            ? { kind: "optional", value: fieldType }
            : fieldType;
        continue;
      }
      const relation = queryRelationTarget(
        resolved.entityId,
        segment,
        nodes,
        ir,
      );
      if (relation) {
        const reference: TypeExpression = {
          kind: "reference",
          entityId: relation.entityId,
        };
        current = relation.many
          ? { kind: "list", item: reference }
          : relation.relation.required && !inheritedOptional
            ? reference
            : { kind: "optional", value: reference };
        continue;
      }
    } else if (resolved.kind === "object") {
      const field = resolved.fields.find((candidate) => candidate.name === segment);
      if (field) {
        current =
          inheritedOptional &&
          resolveNamedType(field.valueType, nodes)?.kind !== "optional"
            ? { kind: "optional", value: field.valueType }
            : field.valueType;
        continue;
      }
    }

    diagnostics.push({
      code: "UNKNOWN_QUERY_PATH",
      message: `Query ${ownerId} cannot resolve ${path.root}.${path.segments.join(".")}`,
      targetId: ownerId,
    });
    return undefined;
  }
  return current;
}

/** Reports a built-in call with the wrong number or kind of arguments. */
function checkBuiltinCall(
  name: string,
  argumentTypes: ReadonlyArray<TypeExpression | "unknown" | null | undefined>,
  ownerId: string,
  nodes: ReadonlyMap<string, Node>,
  diagnostics: Diagnostic[],
): void {
  if (!isBuiltinFunction(name)) return;
  const expected = builtinFunctions[name].parameters;
  const wrong = argumentTypes.length !== expected.length || argumentTypes.some((type, index) => {
    if (type === "unknown" || type === null || type === undefined) return false;
    const primitive = primitiveName(type, nodes, true);
    return primitive !== undefined && primitive !== expected[index];
  });
  if (wrong) diagnostics.push({
    code: "INVALID_BUILTIN_CALL",
    message: `${name} in ${ownerId} expects (${expected.join(", ")})`,
    targetId: ownerId,
  });
}

function inferQueryExpressionType(
  expression: QueryExpression,
  aliases: ReadonlyMap<string, QueryAlias>,
  parameters: ReadonlyMap<string, TypeExpression>,
  ownerId: string,
  nodes: ReadonlyMap<string, Node>,
  ir: ApplicationIr,
  diagnostics: Diagnostic[],
): QueryValueType {
  const infer = (value: QueryExpression) =>
    inferQueryExpressionType(
      value,
      aliases,
      parameters,
      ownerId,
      nodes,
      ir,
      diagnostics,
    );
  if (expression.kind === "path") {
    return resolveQueryPathType(
      expression,
      aliases,
      parameters,
      ownerId,
      nodes,
      ir,
      diagnostics,
    );
  }
  if (expression.kind === "literal") {
    if (expression.value === null) return null;
    if (typeof expression.value === "string") {
      return { kind: "primitive", name: "string" };
    }
    if (typeof expression.value === "number") {
      return { kind: "primitive", name: Number.isInteger(expression.value) ? "integer" : "decimal" };
    }
    return { kind: "primitive", name: "boolean" };
  }
  if (expression.kind === "unary") {
    const operand = infer(expression.operand);
    const expected = expression.operator === "not" ? "boolean" : "integer";
    if (operand && primitiveName(operand, nodes, true) !== expected) {
      diagnostics.push({
        code: "INVALID_QUERY_UNARY_OPERAND",
        message: `Query ${ownerId} operator ${expression.operator} requires ${expected}`,
        targetId: ownerId,
      });
    }
    return { kind: "primitive", name: expected };
  }
  if (expression.kind === "aggregate") {
    const operand = infer(expression.operand);
    const shape = operand ? numericExpressionShape(operand, nodes) : undefined;
    if (
      expression.function !== "count" &&
      operand &&
      !shape?.primitive
    ) {
      diagnostics.push({
        code: "INVALID_QUERY_AGGREGATE_OPERAND",
        message: `Query ${ownerId} aggregate ${expression.function} requires a numeric scalar or list`,
        targetId: ownerId,
      });
    }
    return {
      kind: "primitive",
      name: expression.function === "count" ? "integer" : shape?.primitive ?? "integer",
    };
  }

  if (expression.kind === "call") {
    const argumentTypes = expression.arguments.map(infer);
    if (expression.callee.kind === "builtinFunction") {
      checkBuiltinCall(expression.callee.name, argumentTypes, ownerId, nodes, diagnostics);
      return builtinFunctionResultType(expression.callee.name, expression.arguments.length);
    }
    const callable = nodes.get(expression.callee.id);
    if (!callable || (callable.kind !== "function" && callable.kind !== "externFunction")) {
      diagnostics.push({
        code: "UNKNOWN_CALLABLE_TARGET",
        message: `Expression in ${ownerId} references unknown callable ${expression.callee.name}`,
        targetId: ownerId,
      });
      return undefined;
    }
    if (argumentTypes.length !== callable.parameters.length) {
      diagnostics.push({
        code: "CALL_ARGUMENT_COUNT_MISMATCH",
        message: `Call to ${callable.name} expects ${callable.parameters.length} arguments but received ${argumentTypes.length}`,
        targetId: ownerId,
      });
    }
    callable.parameters.forEach((parameter, index) => {
      const actual = argumentTypes[index];
      if (actual && !typesEqual(actual, parameter.valueType, nodes)) {
        diagnostics.push({
          code: "CALL_ARGUMENT_TYPE_MISMATCH",
          message: `Argument ${parameter.name} of ${callable.name} has an incompatible type`,
          targetId: ownerId,
        });
      }
    });
    return callable.resultType;
  }
  if (expression.kind === "conditional") {
    const condition = infer(expression.condition);
    const whenTrue = infer(expression.whenTrue);
    const whenFalse = infer(expression.whenFalse);
    if (condition && primitiveName(condition, nodes, true) !== "boolean") {
      diagnostics.push({
        code: "INVALID_CONDITIONAL_EXPRESSION",
        message: `Query ${ownerId} conditional requires a boolean condition`,
        targetId: ownerId,
      });
    }
    if (whenTrue && whenFalse && !typesEqual(whenTrue, whenFalse, nodes)) {
      diagnostics.push({
        code: "CONDITIONAL_BRANCH_TYPE_MISMATCH",
        message: `Query ${ownerId} conditional branches have incompatible types`,
        targetId: ownerId,
      });
    }
    return whenTrue ?? whenFalse;
  }
  if (expression.kind === "object") {
    const fields: Array<{ name: string; valueType: TypeExpression }> = [];
    for (const field of expression.fields) {
      const valueType = infer(field.value);
      if (valueType) fields.push({ name: field.name, valueType });
    }
    return { kind: "object", fields };
  }
  if (expression.kind === "list") {
    const itemTypes = expression.items.map(infer).filter(Boolean) as TypeExpression[];
    const item = itemTypes[0];
    if (!item) return undefined;
    if (itemTypes.some((candidate) => !typesEqual(candidate, item, nodes))) {
      diagnostics.push({
        code: "LIST_EXPRESSION_TYPE_MISMATCH",
        message: `Query ${ownerId} list items have incompatible types`,
        targetId: ownerId,
      });
    }
    return { kind: "list", item };
  }

  const left = infer(expression.left);
  const right = infer(expression.right);
  if (expression.operator === "or" || expression.operator === "and") {
    if (
      (left && primitiveName(left, nodes, true) !== "boolean") ||
      (right && primitiveName(right, nodes, true) !== "boolean")
    ) {
      diagnostics.push({
        code: "INVALID_QUERY_LOGICAL_OPERAND",
        message: `Query ${ownerId} operator ${expression.operator} requires boolean operands`,
        targetId: ownerId,
      });
    }
    return { kind: "primitive", name: "boolean" };
  }
  if (["+", "-", "*", "/"].includes(expression.operator)) {
    const leftShape = left ? numericExpressionShape(left, nodes) : undefined;
    const rightShape = right ? numericExpressionShape(right, nodes) : undefined;
    if (
      (left && !leftShape?.primitive) ||
      (right && !rightShape?.primitive)
    ) {
      diagnostics.push({
        code: "INVALID_QUERY_ARITHMETIC_OPERAND",
        message: `Query ${ownerId} operator ${expression.operator} requires numeric scalar or list operands`,
        targetId: ownerId,
      });
    }
    const item: TypeExpression = {
      kind: "primitive",
      name: leftShape?.primitive === "decimal" || rightShape?.primitive === "decimal"
        ? "decimal"
        : "integer",
    };
    return leftShape?.vector || rightShape?.vector
      ? { kind: "list", item }
      : item;
  }
  if (expression.operator === "contains") {
    if (
      (left && primitiveName(left, nodes, true) !== "string") ||
      (right && primitiveName(right, nodes, true) !== "string")
    ) {
      diagnostics.push({
        code: "INVALID_QUERY_CONTAINS_OPERAND",
        message: `Query ${ownerId} contains requires string operands`,
        targetId: ownerId,
      });
    }
    return { kind: "primitive", name: "boolean" };
  }

  const nullComparison = left === null || right === null;
  const nonNull = left === null ? right : left;
  if (
    nullComparison &&
    nonNull &&
    resolveNamedType(nonNull, nodes)?.kind !== "optional"
  ) {
    diagnostics.push({
      code: "INVALID_QUERY_NULL_COMPARISON",
      message: `Query ${ownerId} compares null with a non-optional expression`,
      targetId: ownerId,
    });
  } else if (left && right && !typesEqual(left, right, nodes)) {
    diagnostics.push({
      code: "QUERY_COMPARISON_TYPE_MISMATCH",
      message: `Query ${ownerId} compares incompatible expression types`,
      targetId: ownerId,
    });
  }
  return { kind: "primitive", name: "boolean" };
}

type InterfaceValueType = TypeExpression | null | "unknown" | undefined;
type InterfaceScope = ReadonlyMap<string, TypeExpression>;

function lowerInitial(value: string): string {
  if (value.length === 0) return value;
  return `${value[0]!.toLowerCase()}${value.slice(1)}`;
}

function queryResultType(
  query: Extract<Node, { kind: "query" }>,
  nodes: ReadonlyMap<string, Node>,
  ir: ApplicationIr,
): TypeExpression | undefined {
  let item = query.resultType;
  if (!item) {
    const source = ir.edges.find(
      (edge) => edge.kind === "reads" && edge.from === query.id,
    );
    if (!source) return undefined;
    const aliases = new Map<string, QueryAlias>([
      [query.sourceAlias, { entityId: source.to, optional: false }],
    ]);
    for (const traversal of query.traversals) {
      const parent = aliases.get(traversal.path.root);
      if (!parent) continue;
      const property = traversal.path.segments[0]!;
      const relation = queryRelationTarget(parent.entityId, property, nodes, ir);
      if (!relation) continue;
      aliases.set(traversal.alias, {
        entityId: relation.entityId,
        optional: parent.optional || traversal.optional || !relation.relation.required,
      });
    }
    const parameters = new Map(
      query.parameters.map((parameter) => [parameter.name, parameter.valueType]),
    );
    const fields: Array<{ name: string; valueType: TypeExpression }> = [];
    for (const selection of query.selections) {
      const inferred = inferQueryExpressionType(
        selection.expression,
        aliases,
        parameters,
        query.id,
        nodes,
        ir,
        [],
      );
      if (inferred) fields.push({ name: selection.name, valueType: inferred });
    }
    item = { kind: "object", fields };
  }

  if (query.cardinality === "one") return item;
  if (query.cardinality === "optionalOne") {
    return { kind: "optional", value: item };
  }
  if (query.cardinality === "many") return { kind: "list", item };
  return {
    kind: "object",
    fields: [
      { name: "items", valueType: { kind: "list", item } },
      {
        name: "pageInfo",
        valueType: {
          kind: "object",
          fields: [
            { name: "limit", valueType: { kind: "primitive", name: "integer" } },
            { name: "offset", valueType: { kind: "primitive", name: "integer" } },
            { name: "hasMore", valueType: { kind: "primitive", name: "boolean" } },
          ],
        },
      },
    ],
  };
}

function sessionType(
  nodes: ReadonlyMap<string, Node>,
  ir: ApplicationIr,
): TypeExpression | undefined {
  const session = [...nodes.values()].find((node) => node.kind === "sessionState");
  if (!session || session.kind !== "sessionState") return undefined;
  const identityEdge = ir.edges.find(
    (edge) => edge.kind === "represents" && edge.from === session.id,
  );
  const identity = identityEdge ? nodes.get(identityEdge.to) : undefined;
  if (!identity || identity.kind !== "identity") return undefined;
  const principal: TypeExpression = {
    kind: "object",
    fields: [
      { name: "id", valueType: { kind: "primitive", name: "string" } },
      ...identity.claims.map((claim) => ({
        name: claim.name,
        valueType: claim.many
          ? ({ kind: "list", item: claim.valueType } as TypeExpression)
          : claim.valueType,
      })),
    ],
  };
  return {
    kind: "object",
    fields: [
      { name: "principal", valueType: principal },
      { name: lowerInitial(identity.name), valueType: principal },
      {
        name: "roles",
        valueType: { kind: "list", item: { kind: "primitive", name: "string" } },
      },
      {
        name: "capabilities",
        valueType: { kind: "list", item: { kind: "primitive", name: "string" } },
      },
    ],
  };
}

/** The query behind a view's data source, through a server state if need be. */
function viewDataQuery(
  sourceId: string,
  nodes: ReadonlyMap<string, Node>,
  ir: ApplicationIr,
): Extract<Node, { kind: "query" }> | undefined {
  let source = nodes.get(sourceId);
  if (source?.kind === "serverState") {
    const binding = ir.edges.find((edge) => edge.kind === "binds" && edge.from === source!.id);
    source = binding ? nodes.get(binding.to) : undefined;
  }
  return source?.kind === "query" ? source : undefined;
}

function interfaceScopeForOwner(
  owner: Extract<Node, { kind: "component" | "view" }>,
  nodes: ReadonlyMap<string, Node>,
  ir: ApplicationIr,
  diagnostics: Diagnostic[],
): Map<string, TypeExpression> {
  const scope = new Map<string, TypeExpression>();
  if (owner.kind === "component") {
    for (const prop of owner.props) scope.set(prop.name, prop.valueType);
    const stateFields: Array<{ name: string; valueType: TypeExpression }> = [];
    for (const state of nodes.values()) {
      if (state.kind !== "localState") continue;
      const owned = ir.edges.some(
        (edge) => edge.kind === "ownedBy" && edge.from === state.id && edge.to === owner.id,
      );
      if (owned) stateFields.push(...state.fields);
    }
    for (const derived of nodes.values()) {
      if (derived.kind !== "derivedState") continue;
      const exposed = ir.edges.some(
        (edge) => edge.kind === "exposesTo" && edge.from === derived.id && edge.to === owner.id,
      );
      if (exposed) {
        stateFields.push({ name: lowerInitial(derived.name), valueType: derived.valueType });
      }
    }
    const names = new Set<string>();
    for (const field of stateFields) {
      if (names.has(field.name)) {
        diagnostics.push({
          code: "DUPLICATE_INTERFACE_STATE_SYMBOL",
          message: `Component ${owner.id} exposes state symbol ${field.name} more than once`,
          targetId: owner.id,
        });
      }
      names.add(field.name);
    }
    if (stateFields.length > 0) scope.set("state", { kind: "object", fields: stateFields });
  } else {
    const binding = ir.edges.find(
      (edge) => edge.kind === "binds" && edge.from === owner.id,
    );
    let source = binding ? nodes.get(binding.to) : undefined;
    if (source?.kind === "serverState") {
      const queryBinding = ir.edges.find(
        (edge) => edge.kind === "binds" && edge.from === source!.id,
      );
      source = queryBinding ? nodes.get(queryBinding.to) : undefined;
    }
    if (source?.kind === "query") {
      const result = queryResultType(source, nodes, ir);
      if (result) scope.set("data", result);
    }
    const reserved = new Set(["data", "state", "session", "route", "principal", "resource", "actionState"]);
    const seen = new Set<string>();
    for (const more of owner.additionalData ?? []) {
      const query = viewDataQuery(more.sourceId, nodes, ir);
      if (!query) diagnostics.push({
        code: "INVALID_VIEW_DATA_SOURCE",
        message: `View ${owner.id} data ${more.name} must name a query or server state`,
        targetId: owner.id,
      });
      if (reserved.has(more.name) || seen.has(more.name)) {
        diagnostics.push({
          code: "INVALID_VIEW_DATA_NAME",
          message: `View ${owner.id} data name ${more.name} is ${seen.has(more.name) ? "used twice" : "reserved"}`,
          targetId: owner.id,
        });
        continue;
      }
      seen.add(more.name);
      const result = query ? queryResultType(query, nodes, ir) : undefined;
      if (result) scope.set(more.name, result);
    }
    const parameters = viewRouteParameters(owner.id, ir);
    if (parameters.length > 0) scope.set("route", {
      kind: "object",
      fields: parameters.map((name) => ({ name, valueType: { kind: "primitive", name: "string" } })),
    });
  }
  const authenticatedSession = sessionType(nodes, ir);
  if (authenticatedSession) scope.set("session", authenticatedSession);
  return scope;
}

function resolveInterfacePathType(
  path: QueryPath,
  scope: InterfaceScope,
  ownerId: string,
  nodes: ReadonlyMap<string, Node>,
  ir: ApplicationIr,
  diagnostics: Diagnostic[],
): InterfaceValueType {
  let current = scope.get(path.root);
  if (!current) {
    diagnostics.push({
      code: "UNKNOWN_INTERFACE_SYMBOL",
      message: `Interface ${ownerId} references unknown symbol ${path.root}`,
      targetId: ownerId,
    });
    return undefined;
  }
  for (const segment of path.segments) {
    let resolved = resolveNamedType(current, nodes);
    if (!resolved) return undefined;
    let inheritedOptional = false;
    if (resolved.kind === "optional") {
      inheritedOptional = true;
      resolved = resolveNamedType(resolved.value, nodes);
    }
    if (!resolved) return undefined;
    let next: TypeExpression | undefined;
    if (resolved.kind === "reference") {
      next = queryFieldType(resolved.entityId, segment, nodes, ir);
      if (!next) {
        const relation = queryRelationTarget(resolved.entityId, segment, nodes, ir);
        if (relation) {
          next = { kind: "reference", entityId: relation.entityId };
          if (!relation.relation.required) next = { kind: "optional", value: next };
        }
      }
    } else if (resolved.kind === "object") {
      next = resolved.fields.find((field) => field.name === segment)?.valueType;
    } else if (resolved.kind === "list" && segment === "count") {
      next = { kind: "primitive", name: "integer" };
    }
    if (!next) {
      diagnostics.push({
        code: "UNKNOWN_INTERFACE_PATH",
        message: `Interface ${ownerId} cannot resolve ${path.root}.${path.segments.join(".")}`,
        targetId: ownerId,
      });
      return undefined;
    }
    current =
      inheritedOptional && resolveNamedType(next, nodes)?.kind !== "optional"
        ? { kind: "optional", value: next }
        : next;
  }
  return current;
}

function inferInterfaceExpressionType(
  expression: QueryExpression,
  scope: InterfaceScope,
  ownerId: string,
  nodes: ReadonlyMap<string, Node>,
  ir: ApplicationIr,
  diagnostics: Diagnostic[],
): InterfaceValueType {
  const infer = (value: QueryExpression) =>
    inferInterfaceExpressionType(value, scope, ownerId, nodes, ir, diagnostics);
  switch (expression.kind) {
    case "path":
      return resolveInterfacePathType(expression, scope, ownerId, nodes, ir, diagnostics);
    case "literal":
      if (expression.value === null) return null;
      return {
        kind: "primitive",
        name:
          typeof expression.value === "string"
            ? "string"
            : typeof expression.value === "number"
              ? Number.isInteger(expression.value) ? "integer" : "decimal"
              : "boolean",
      };
    case "call":
      if (callableName(expression.callee).startsWith("actionState.")) {
        const [, actionName, member, ...extra] = callableName(expression.callee).split(".");
        const action = [...nodes.values()].find(
          (node) => node.kind === "action" && node.name === actionName,
        );
        if (
          !action ||
          extra.length > 0 ||
          !["status", "pending", "error", "pendingCount"].includes(member ?? "")
        ) {
          diagnostics.push({
            code: "INVALID_ACTION_STATE_REFERENCE",
            message: `Interface ${ownerId} references invalid action state ${callableName(expression.callee)}`,
            targetId: ownerId,
          });
          expression.arguments.forEach(infer);
          return "unknown";
        }
        if (
          !ir.edges.some(
            (edge) =>
              edge.kind === "dispatches" &&
              edge.from === ownerId &&
              edge.to === action.id,
          )
        ) {
          diagnostics.push({
            code: "ACTION_STATE_NOT_DISPATCHED",
            message: `Interface ${ownerId} reads state for action ${action.name} without dispatching it`,
            targetId: ownerId,
          });
        }
        const invocation = ir.edges.find(
          (edge) => edge.kind === "invokes" && edge.from === action.id,
        );
        const mutation = invocation ? nodes.get(invocation.to) : undefined;
        const input = expression.arguments[0];
        if (
          expression.arguments.length !== 1 ||
          input?.kind !== "object" ||
          mutation?.kind !== "mutation"
        ) {
          diagnostics.push({
            code: "INVALID_ACTION_STATE_INPUT",
            message: `Action state ${action.name} requires one object input matching its mutation`,
            targetId: ownerId,
          });
          expression.arguments.forEach(infer);
        } else {
          const expected = new Map(
            mutation.inputs.map((field) => [field.name, field]),
          );
          const supplied = new Set<string>();
          for (const field of input.fields) {
            const actual = infer(field.value);
            if (supplied.has(field.name)) {
              diagnostics.push({
                code: "DUPLICATE_ACTION_STATE_ARGUMENT",
                message: `Action state ${action.name} supplies ${field.name} more than once`,
                targetId: ownerId,
              });
            }
            supplied.add(field.name);
            const expectedField = expected.get(field.name);
            if (!expectedField) {
              diagnostics.push({
                code: "UNKNOWN_ACTION_STATE_ARGUMENT",
                message: `Action ${action.name} has no input ${field.name}`,
                targetId: ownerId,
              });
            } else if (!interfaceTypeAssignable(actual, expectedField.valueType, nodes)) {
              diagnostics.push({
                code: "ACTION_STATE_ARGUMENT_TYPE_MISMATCH",
                message: `Action state ${action.name} input ${field.name} has an incompatible type`,
                targetId: ownerId,
              });
            }
          }
          for (const field of mutation.inputs) {
            if (field.required && !supplied.has(field.name)) {
              diagnostics.push({
                code: "MISSING_ACTION_STATE_ARGUMENT",
                message: `Action state ${action.name} is missing required input ${field.name}`,
                targetId: ownerId,
              });
            }
          }
        }
        if (member === "pending") {
          return { kind: "primitive", name: "boolean" };
        }
        if (member === "pendingCount") {
          return { kind: "primitive", name: "integer" };
        }
        if (member === "error") {
          return {
            kind: "optional",
            value: { kind: "primitive", name: "string" },
          };
        }
        return { kind: "primitive", name: "string" };
      }
      {
        const argumentTypes = expression.arguments.map(infer);
        if (expression.callee.kind === "builtinFunction") {
          checkBuiltinCall(expression.callee.name, argumentTypes, ownerId, nodes, diagnostics);
          return builtinFunctionResultType(expression.callee.name, expression.arguments.length) ?? "unknown";
        }
        const callable = nodes.get(expression.callee.id);
        if (!callable || (callable.kind !== "function" && callable.kind !== "externFunction")) {
          diagnostics.push({
            code: "UNKNOWN_CALLABLE_TARGET",
            message: `Interface ${ownerId} references unknown callable ${expression.callee.name}`,
            targetId: ownerId,
          });
          return "unknown";
        }
        if (argumentTypes.length !== callable.parameters.length) {
          diagnostics.push({
            code: "CALL_ARGUMENT_COUNT_MISMATCH",
            message: `Call to ${callable.name} expects ${callable.parameters.length} arguments but received ${argumentTypes.length}`,
            targetId: ownerId,
          });
        }
        callable.parameters.forEach((parameter, index) => {
          if (!interfaceTypeAssignable(argumentTypes[index], parameter.valueType, nodes)) {
            diagnostics.push({
              code: "CALL_ARGUMENT_TYPE_MISMATCH",
              message: `Argument ${parameter.name} of ${callable.name} has an incompatible type`,
              targetId: ownerId,
            });
          }
        });
        return callable.resultType;
      }
    case "conditional": {
      const condition = infer(expression.condition);
      const whenTrue = infer(expression.whenTrue);
      const whenFalse = infer(expression.whenFalse);
      if (
        condition !== "unknown" &&
        condition &&
        primitiveName(condition, nodes) !== "boolean"
      ) {
        diagnostics.push({
          code: "INVALID_INTERFACE_CONDITION",
          message: `Interface ${ownerId} conditional expression requires a boolean condition`,
          targetId: ownerId,
        });
      }
      if (
        whenTrue !== "unknown" &&
        whenFalse !== "unknown" &&
        whenTrue &&
        whenFalse &&
        !typesEqual(whenTrue, whenFalse, nodes)
      ) {
        diagnostics.push({
          code: "INTERFACE_CONDITIONAL_TYPE_MISMATCH",
          message: `Interface ${ownerId} conditional branches have incompatible types`,
          targetId: ownerId,
        });
      }
      return whenTrue ?? whenFalse;
    }
    case "object": {
      const fields: Array<{ name: string; valueType: TypeExpression }> = [];
      for (const field of expression.fields) {
        const value = infer(field.value);
        if (value && value !== "unknown") fields.push({ name: field.name, valueType: value });
      }
      return { kind: "object", fields };
    }
    case "list": {
      const values = expression.items.map(infer);
      const item = values.find(
        (value): value is TypeExpression => Boolean(value && value !== "unknown"),
      );
      if (
        item &&
        values.some(
          (value) => value && value !== "unknown" && !typesEqual(value, item, nodes),
        )
      ) {
        diagnostics.push({
          code: "INTERFACE_LIST_TYPE_MISMATCH",
          message: `Interface ${ownerId} list items have incompatible types`,
          targetId: ownerId,
        });
      }
      return item ? { kind: "list", item } : "unknown";
    }
    case "aggregate": {
      const operand = infer(expression.operand);
      const shape = operand !== "unknown" && operand
        ? numericExpressionShape(operand, nodes)
        : undefined;
      if (
        expression.function !== "count" &&
        operand !== "unknown" &&
        operand &&
        !shape?.primitive
      ) {
        diagnostics.push({
          code: "INVALID_INTERFACE_AGGREGATE",
          message: `Interface ${ownerId} aggregate ${expression.function} requires an integer`,
          targetId: ownerId,
        });
      }
      return { kind: "primitive", name: "integer" };
    }
    case "unary": {
      const operand = infer(expression.operand);
      const expected = expression.operator === "not" ? "boolean" : "integer";
      if (
        operand !== "unknown" &&
        operand &&
        primitiveName(operand, nodes) !== expected
      ) {
        diagnostics.push({
          code: "INVALID_INTERFACE_UNARY_OPERAND",
          message: `Interface ${ownerId} operator ${expression.operator} requires ${expected}`,
          targetId: ownerId,
        });
      }
      return { kind: "primitive", name: expected };
    }
    case "binary": {
      const left = infer(expression.left);
      const right = infer(expression.right);
      if (expression.operator === "or" || expression.operator === "and") {
        for (const value of [left, right]) {
          if (
            value !== "unknown" &&
            value &&
            primitiveName(value, nodes) !== "boolean"
          ) {
            diagnostics.push({
              code: "INVALID_INTERFACE_LOGICAL_OPERAND",
              message: `Interface ${ownerId} operator ${expression.operator} requires booleans`,
              targetId: ownerId,
            });
          }
        }
        return { kind: "primitive", name: "boolean" };
      }
      if (["+", "-", "*", "/"].includes(expression.operator)) {
        const leftPrimitive =
          left !== "unknown" && left ? primitiveName(left, nodes, true) : undefined;
        const rightPrimitive =
          right !== "unknown" && right ? primitiveName(right, nodes, true) : undefined;
        if (
          expression.operator === "+" &&
          leftPrimitive === "string" &&
          rightPrimitive === "string"
        ) {
          return { kind: "primitive", name: "string" };
        }
        if (
          (leftPrimitive && leftPrimitive !== "integer" && leftPrimitive !== "decimal") ||
          (rightPrimitive && rightPrimitive !== "integer" && rightPrimitive !== "decimal")
        ) {
          diagnostics.push({
            code: "INVALID_INTERFACE_ARITHMETIC_OPERAND",
            message: `Interface ${ownerId} operator ${expression.operator} requires two integers or two strings for +`,
            targetId: ownerId,
          });
        }
        return { kind: "primitive", name: leftPrimitive === "decimal" || rightPrimitive === "decimal" ? "decimal" : "integer" };
      }
      if (expression.operator === "contains") {
        if (left !== "unknown" && right !== "unknown" && left && right) {
          const resolvedLeft = resolveNamedType(left, nodes);
          const leftPrimitive = primitiveName(left, nodes, true);
          const rightPrimitive = primitiveName(right, nodes, true);
          const validStrings = leftPrimitive === "string" && rightPrimitive === "string";
          const validList = resolvedLeft?.kind === "list" &&
            primitiveName(resolvedLeft.item, nodes, true) === rightPrimitive;
          if (!validStrings && !validList) diagnostics.push({
            code: "INVALID_INTERFACE_CONTAINS_OPERAND",
            message: `Interface ${ownerId} contains requires strings or a list and compatible item`,
            targetId: ownerId,
          });
        }
        return { kind: "primitive", name: "boolean" };
      }
      const nullComparison = left === null || right === null;
      const nonNull = left === null ? right : left;
      if (
        nullComparison &&
        nonNull !== "unknown" &&
        nonNull &&
        resolveNamedType(nonNull, nodes)?.kind !== "optional"
      ) {
        diagnostics.push({
          code: "INVALID_INTERFACE_NULL_COMPARISON",
          message: `Interface ${ownerId} compares null with a non-optional expression`,
          targetId: ownerId,
        });
      } else if (
        left !== "unknown" &&
        right !== "unknown" &&
        left &&
        right &&
        !typesEqual(left, right, nodes)
      ) {
        diagnostics.push({
          code: "INTERFACE_COMPARISON_TYPE_MISMATCH",
          message: `Interface ${ownerId} compares incompatible expression types`,
          targetId: ownerId,
        });
      }
      return { kind: "primitive", name: "boolean" };
    }
  }
}

function interfaceTypeAssignable(
  actual: InterfaceValueType,
  expected: TypeExpression,
  nodes: ReadonlyMap<string, Node>,
): boolean {
  if (actual === undefined || actual === "unknown") return true;
  const resolvedExpected = resolveNamedType(expected, nodes);
  if (actual === null) return resolvedExpected?.kind === "optional";
  // `text` takes text or a string (data shown as given). The reverse is not
  // allowed: translated words must never become data.
  const expectedBase = resolvedExpected?.kind === "optional" ? resolveNamedType(resolvedExpected.value, nodes) : resolvedExpected;
  if (expectedBase?.kind === "primitive" && expectedBase.name === "text") {
    const resolvedActual = resolveNamedType(actual, nodes);
    const actualBase = resolvedActual?.kind === "optional" ? resolveNamedType(resolvedActual.value, nodes) : resolvedActual;
    if (actualBase?.kind === "primitive" && (actualBase.name === "string" || actualBase.name === "text")) {
      return resolvedActual?.kind !== "optional" || resolvedExpected?.kind === "optional";
    }
  }
  if (resolvedExpected?.kind === "optional") {
    const resolvedActual = resolveNamedType(actual, nodes);
    return (
      typesEqual(actual, expected, nodes) ||
      (resolvedActual?.kind !== "optional" && typesEqual(actual, resolvedExpected.value, nodes))
    );
  }
  return typesEqual(actual, expected, nodes);
}

function isRenderableInterfaceType(
  value: InterfaceValueType,
  nodes: ReadonlyMap<string, Node>,
): boolean {
  if (!value || value === "unknown" || value === null) return true;
  const resolved = resolveNamedType(value, nodes);
  if (!resolved) return true;
  if (resolved.kind === "optional") return isRenderableInterfaceType(resolved.value, nodes);
  if (resolved.kind === "union") {
    return resolved.members.every((member) => isRenderableInterfaceType(member, nodes));
  }
  return resolved.kind === "primitive";
}

function routeParameters(path: string): string[] {
  return [...path.matchAll(/:([A-Za-z][A-Za-z0-9_]*)/g)].map((match) => match[1]!);
}

/**
 * The path parameters a view can read as `route.<name>`: those every route
 * reaching the view declares, so the value is there however it was opened.
 */
export function viewRouteParameters(viewId: string, ir: Pick<ApplicationIr, "edges">): string[] {
  const paths = ir.edges
    .filter((edge): edge is RouteEdge => edge.kind === "routes" && edge.to === viewId)
    .map((edge) => routeParameters(edge.path));
  if (paths.length === 0) return [];
  return paths[0]!.filter((name) => paths.every((parameters) => parameters.includes(name)));
}

function validateInterfaceRenderTree(
  tree: readonly RenderNode[],
  owner: Extract<Node, { kind: "component" | "view" }>,
  nodes: ReadonlyMap<string, Node>,
  ir: ApplicationIr,
  diagnostics: Diagnostic[],
): void {
  const initialScope = interfaceScopeForOwner(owner, nodes, ir, diagnostics);
  const routes = new Map(
    ir.edges
      .filter((edge): edge is RouteEdge => edge.kind === "routes")
      .map((edge) => [edge.name, edge]),
  );
  const infer = (expression: QueryExpression, scope: InterfaceScope) =>
    inferInterfaceExpressionType(expression, scope, owner.id, nodes, ir, diagnostics);

  const visit = (renderTree: readonly RenderNode[], scope: InterfaceScope): void => {
    for (const renderNode of renderTree) {
      if (renderNode.kind === "componentInstance") {
        const definition = nodes.get(renderNode.componentId);
        if (definition?.kind === "component") {
          const props = new Map(definition.props.map((prop) => [prop.name, prop]));
          for (const binding of renderNode.bindings) {
            const actual = infer(binding.value, scope);
            const expected = props.get(binding.prop)?.valueType;
            if (expected && !interfaceTypeAssignable(actual, expected, nodes)) {
              diagnostics.push({
                code: "COMPONENT_BINDING_TYPE_MISMATCH",
                message: `Instance ${renderNode.id} binding ${binding.prop} has type ${
                  actual && actual !== "unknown" && actual !== null ? describeType(actual) : String(actual)
                }, expected ${describeType(expected)}`,
                targetId: owner.id,
              });
            }
          }
        } else {
          for (const binding of renderNode.bindings) infer(binding.value, scope);
        }
        visit(renderNode.children, scope);
        for (const slot of renderNode.slots) visit(slot.children, scope);
        continue;
      }
      if (renderNode.kind === "conditional") {
        const condition = infer(renderNode.condition, scope);
        if (
          condition !== "unknown" &&
          condition &&
          primitiveName(condition, nodes) !== "boolean"
        ) {
          diagnostics.push({
            code: "INTERFACE_CONDITION_NOT_BOOLEAN",
            message: `${owner.kind} ${owner.id} render condition must be boolean`,
            targetId: owner.id,
          });
        }
        visit(renderNode.children, scope);
        visit(renderNode.alternate, scope);
        continue;
      }
      if (renderNode.kind === "repeat") {
        const collection = infer(renderNode.collection, scope);
        const resolved =
          collection && collection !== "unknown" ? resolveNamedType(collection, nodes) : undefined;
        if (resolved && resolved.kind !== "list") {
          diagnostics.push({
            code: "INTERFACE_REPEAT_NOT_LIST",
            message: `${owner.kind} ${owner.id} repeat source must be a list`,
            targetId: owner.id,
          });
          visit(renderNode.children, scope);
        } else {
          const childScope = new Map(scope);
          if (resolved?.kind === "list") childScope.set(renderNode.item, resolved.item);
          visit(renderNode.children, childScope);
        }
        visit(renderNode.loading, scope);
        visit(renderNode.empty, scope);
        visit(renderNode.error, scope);
        continue;
      }
      if (renderNode.kind === "gesture") {
        const gestureScope = new Map(scope);
        for (const name of ["offsetX", "offsetY", "velocityX", "velocityY"] as const) {
          gestureScope.set(name, { kind: "primitive", name: "decimal" });
        }
        for (const assignment of renderNode.assignments) {
          const state = nodes.get(assignment.stateId);
          const field = state?.kind === "localState"
            ? state.fields.find((candidate) => candidate.name === assignment.field)
            : undefined;
          const owned = state?.kind === "localState" && ir.edges.some(
            (edge) => edge.kind === "ownedBy" && edge.from === state.id && edge.to === owner.id,
          );
          if (!field || !owned || !["integer", "decimal"].includes(primitiveName(field.valueType, nodes, true) ?? "")) {
            diagnostics.push({
              code: "UNKNOWN_INTERFACE_PATH",
              message: `${owner.kind} ${owner.id} gesture cannot bind ${assignment.stateId}.${assignment.field}`,
              targetId: owner.id,
            });
          }
        }
        if (renderNode.threshold !== undefined && renderNode.threshold < 0) diagnostics.push({
          code: "UNKNOWN_INTERFACE_PATH",
          message: `${owner.kind} ${owner.id} gesture threshold must be non-negative`,
          targetId: owner.id,
        });
        const spring = renderNode.springTokenId ? nodes.get(renderNode.springTokenId) : undefined;
        if (renderNode.springTokenId && (spring?.kind !== "designToken" || spring.category !== "number")) diagnostics.push({
          code: "UNKNOWN_INTERFACE_PATH",
          message: `${owner.kind} ${owner.id} gesture spring must reference a number design token`,
          targetId: owner.id,
        });
        const duration = renderNode.durationTokenId ? nodes.get(renderNode.durationTokenId) : undefined;
        if (renderNode.durationTokenId && (duration?.kind !== "designToken" || duration.category !== "duration")) diagnostics.push({
          code: "UNKNOWN_INTERFACE_PATH",
          message: `${owner.kind} ${owner.id} gesture duration must reference a duration design token`,
          targetId: owner.id,
        });
        for (const release of renderNode.releases ?? []) {
          const action = nodes.get(release.actionId);
          const invocation = action?.kind === "action"
            ? ir.edges.find((edge) => edge.kind === "invokes" && edge.from === action.id)
            : undefined;
          const mutation = invocation ? nodes.get(invocation.to) : undefined;
          if (action?.kind !== "action" || mutation?.kind !== "mutation") diagnostics.push({
            code: "UNKNOWN_ACTION_ARGUMENT",
            message: `${owner.kind} ${owner.id} gesture release references an invalid action`,
            targetId: owner.id,
          });
          else {
            const expected = new Map(mutation.inputs.map((input) => [input.name, input]));
            const supplied = new Set<string>();
            for (const argument of release.arguments) {
              const actual = infer(argument.value, gestureScope);
              if (supplied.has(argument.name)) diagnostics.push({ code: "DUPLICATE_ACTION_ARGUMENT", message: `Dispatch ${action.name} supplies ${argument.name} more than once`, targetId: owner.id });
              supplied.add(argument.name);
              const input = expected.get(argument.name);
              if (!input) diagnostics.push({ code: "UNKNOWN_ACTION_ARGUMENT", message: `Action ${action.name} has no input ${argument.name}`, targetId: owner.id });
              else if (!interfaceTypeAssignable(actual, input.valueType, nodes)) diagnostics.push({ code: "ACTION_ARGUMENT_TYPE_MISMATCH", message: `Action ${action.name} input ${argument.name} has an incompatible type`, targetId: owner.id });
            }
            for (const input of mutation.inputs) if (input.required && !supplied.has(input.name)) diagnostics.push({ code: "MISSING_ACTION_ARGUMENT", message: `Dispatch ${action.name} is missing required input ${input.name}`, targetId: owner.id });
          }
        }
        visit(renderNode.children, gestureScope);
        continue;
      }
      if (renderNode.kind === "text") {
        const value = infer(renderNode.value, scope);
        if (!isRenderableInterfaceType(value, nodes)) {
          diagnostics.push({
            code: "NON_RENDERABLE_TEXT_EXPRESSION",
            message: `${owner.kind} ${owner.id} text expression must produce a primitive value`,
            targetId: owner.id,
          });
        }
        if (renderNode.format && value && value !== "unknown" && value !== null) {
          const primitive = primitiveName(value, nodes, true);
          const compatible = renderNode.format.kind === "money"
            ? primitive === "integer" || primitive === "decimal"
            : renderNode.format.kind === "date"
              ? primitive === "date"
              : primitive === "timestamp";
          if (!compatible) diagnostics.push({
            code: "INTERFACE_TEXT_FORMAT_TYPE_MISMATCH",
            message: `${owner.kind} ${owner.id} ${renderNode.format.kind} formatter cannot format ${primitive ?? describeType(value)}`,
            targetId: owner.id,
          });
        }
        continue;
      }
      if (renderNode.kind === "image") {
        const source = infer(renderNode.source, scope);
        const alt = infer(renderNode.alt, scope);
        for (const [member, value] of [["source", source], ["alt", alt]] as const) {
          if (value !== undefined && value !== "unknown" && value !== null && primitiveName(value, nodes, true) !== "string") {
            diagnostics.push({
              code: "INTERFACE_IMAGE_EXPRESSION_TYPE_MISMATCH",
              message: `${owner.kind} ${owner.id} image ${member} must produce a string`,
              targetId: owner.id,
            });
          }
        }
        continue;
      }
      if (renderNode.kind === "form") {
        const action = nodes.get(renderNode.actionId);
        const invocation = action?.kind === "action"
          ? ir.edges.find((edge) => edge.kind === "invokes" && edge.from === action.id)
          : undefined;
        const mutation = invocation ? nodes.get(invocation.to) : undefined;
        if (action?.kind === "action" && mutation?.kind === "mutation") {
          const expected = new Map(mutation.inputs.map((input) => [input.name, input]));
          const supplied = new Set<string>();
          // Fixed arguments are checked like a button's dispatch arguments.
          for (const argument of renderNode.arguments ?? []) {
            const input = expected.get(argument.name);
            const actual = infer(argument.value, scope);
            if (!input) diagnostics.push({ code: "UNKNOWN_ACTION_ARGUMENT", message: `Action ${action.name} has no input ${argument.name}`, targetId: owner.id });
            else if (!interfaceTypeAssignable(actual, input.valueType, nodes)) diagnostics.push({ code: "ACTION_ARGUMENT_TYPE_MISMATCH", message: `Action ${action.name} input ${argument.name} has an incompatible type`, targetId: owner.id });
            if (renderNode.fields.some((field) => field.name === argument.name) || supplied.has(argument.name)) diagnostics.push({
              code: "DUPLICATE_FORM_INPUT",
              message: `Form ${renderNode.id} supplies ${argument.name} more than once`,
              targetId: owner.id,
            });
            supplied.add(argument.name);
          }
          for (const field of renderNode.fields) {
            const input = expected.get(field.name);
            if (!input) {
              diagnostics.push({
                code: "UNKNOWN_FORM_ACTION_INPUT",
                message: `Form ${renderNode.id} field ${field.name} is not an input of action ${action.name}`,
                targetId: owner.id,
              });
              continue;
            }
            supplied.add(field.name);
            // An empty optional field sends null, which only an optional input accepts.
            if (!field.required && input.required && field.input !== "boolean") diagnostics.push({
              code: "FORM_OPTIONAL_FIELD_REQUIRED_INPUT",
              message: `Form ${renderNode.id} field ${field.name} may be left empty, but action ${action.name} input ${field.name} is required; mark the field required or make the input optional<…>`,
              targetId: owner.id,
            });
            const primitive = primitiveName(input.valueType, nodes, true);
            const compatibleInput = primitive === "string"
              ? ["text", "enum", "lookup", "upload"].includes(field.input)
              : primitive === "integer"
                ? field.input === "integer" || field.input === "money"
                : primitive === "boolean"
                  ? field.input === "boolean"
                  : primitive === "date"
                    ? field.input === "date"
                    : primitive === "timestamp"
                      ? field.input === "datetime"
                      : false;
            if (field.initial !== undefined) {
              const initial = infer(field.initial, scope);
              const initialPrimitive = initial === "unknown" || initial === null || initial === undefined
                ? undefined
                : primitiveName(initial, nodes, true);
              if (initialPrimitive !== undefined && primitive !== undefined && initialPrimitive !== primitive) diagnostics.push({
                code: "FORM_INITIAL_TYPE_MISMATCH",
                message: `Form ${renderNode.id} field ${field.name} starts with a ${initialPrimitive}, but action ${action.name} input ${field.name} is ${primitive}`,
                targetId: owner.id,
              });
            }
            if (!compatibleInput) diagnostics.push({
              code: "FORM_INPUT_TYPE_MISMATCH",
              message: `Form ${renderNode.id} field ${field.name} uses ${field.input}, incompatible with action ${action.name} input ${primitive ?? describeType(input.valueType)}`,
              targetId: owner.id,
            });
            if (field.input === "upload") {
              const asset = field.assetId ? nodes.get(field.assetId) : undefined;
              if (asset?.kind !== "asset") diagnostics.push({
                code: "UNKNOWN_FORM_UPLOAD_ASSET",
                message: `Form ${renderNode.id} upload field ${field.name} must reference an asset declaration`,
                targetId: owner.id,
              });
              else if (asset.content !== "image") diagnostics.push({
                code: "FORM_UPLOAD_ASSET_NOT_IMAGE",
                message: `Form ${renderNode.id} upload field ${field.name} references non-image asset ${asset.name}`,
                targetId: owner.id,
              });
            }
            if (field.input === "money" && !field.currency) diagnostics.push({
              code: "MISSING_FORM_CURRENCY",
              message: `Form ${renderNode.id} money field ${field.name} must declare an ISO currency`,
              targetId: owner.id,
            });
            if (field.input === "money" && field.currency) {
              try { new Intl.NumberFormat("en", { style: "currency", currency: field.currency }); }
              catch {
                diagnostics.push({
                  code: "INVALID_FORM_CURRENCY",
                  message: `Form ${renderNode.id} money field ${field.name} declares unknown currency ${field.currency}`,
                  targetId: owner.id,
                });
              }
            }
          }
          for (const input of mutation.inputs) {
            if (input.required && !supplied.has(input.name)) diagnostics.push({
              code: "MISSING_FORM_ACTION_INPUT",
              message: `Form ${renderNode.id} is missing required action input ${input.name}`,
              targetId: owner.id,
            });
          }
        }
        continue;
      }
      if (renderNode.kind === "input") {
        const state = nodes.get(renderNode.stateId);
        const field = state?.kind === "localState"
          ? state.fields.find((candidate) => candidate.name === renderNode.field)
          : undefined;
        const owned = state?.kind === "localState" && ir.edges.some(
          (edge) => edge.kind === "ownedBy" && edge.from === state.id && edge.to === owner.id,
        );
        if (!field || !owned) diagnostics.push({
          code: "UNKNOWN_INTERFACE_PATH",
          message: `${owner.kind} ${owner.id} cannot type into local state ${renderNode.stateId}.${renderNode.field}`,
          targetId: owner.id,
        });
        else if (!["string", "integer", "decimal", "boolean"].includes(primitiveName(field.valueType, nodes, true) ?? "")) diagnostics.push({
          code: "INPUT_FIELD_NOT_TYPEABLE",
          message: `${owner.kind} ${owner.id} input ${renderNode.stateId}.${renderNode.field} must be a string, integer, decimal or boolean field`,
          targetId: owner.id,
        });
        continue;
      }
      if (renderNode.kind === "button") {
        if (renderNode.disabledWhen !== undefined) {
          const condition = infer(renderNode.disabledWhen, scope);
          if (condition !== "unknown" && condition && primitiveName(condition, nodes) !== "boolean") diagnostics.push({
            code: "INTERFACE_CONDITION_NOT_BOOLEAN",
            message: `${owner.kind} ${owner.id} button disabled condition must be boolean`,
            targetId: owner.id,
          });
        }
        if (renderNode.handler.kind === "dispatch") {
          const arguments_ = renderNode.handler.arguments ?? [];
          const action = nodes.get(renderNode.handler.actionId);
          const invocation = action?.kind === "action"
            ? ir.edges.find(
                (edge) => edge.kind === "invokes" && edge.from === action.id,
              )
            : undefined;
          const mutation = invocation ? nodes.get(invocation.to) : undefined;
          if (
            action?.kind === "action" &&
            mutation?.kind === "mutation" &&
            (mutation.operation === "statements" || arguments_.length > 0)
          ) {
              const expected = new Map(
                mutation.inputs.map((field) => [field.name, field]),
              );
              const supplied = new Set<string>();
              for (const argument of arguments_) {
                const actual = infer(argument.value, scope);
                if (supplied.has(argument.name)) {
                  diagnostics.push({
                    code: "DUPLICATE_ACTION_ARGUMENT",
                    message: `Dispatch ${action.name} supplies ${argument.name} more than once`,
                    targetId: owner.id,
                  });
                }
                supplied.add(argument.name);
                const expectedInput = expected.get(argument.name);
                if (!expectedInput) {
                  diagnostics.push({
                    code: "UNKNOWN_ACTION_ARGUMENT",
                    message: `Action ${action.name} has no input ${argument.name}`,
                    targetId: owner.id,
                  });
                } else if (
                  !interfaceTypeAssignable(actual, expectedInput.valueType, nodes)
                ) {
                  diagnostics.push({
                    code: "ACTION_ARGUMENT_TYPE_MISMATCH",
                    message: `Action ${action.name} input ${argument.name} has an incompatible type`,
                    targetId: owner.id,
                  });
                }
              }
              for (const input of mutation.inputs) {
                if (input.required && !supplied.has(input.name)) {
                  diagnostics.push({
                    code: "MISSING_ACTION_ARGUMENT",
                    message: `Dispatch ${action.name} is missing required input ${input.name}`,
                    targetId: owner.id,
                  });
                }
              }
          }
        } else if (renderNode.handler.kind === "navigate") {
          const route = routes.get(renderNode.handler.route);
          const expected = new Set(route ? routeParameters(route.path) : []);
          const supplied = new Set<string>();
          for (const argument of renderNode.handler.arguments) {
            if (supplied.has(argument.name)) {
              diagnostics.push({
                code: "DUPLICATE_NAVIGATION_ARGUMENT",
                message: `Navigation to ${renderNode.handler.route} supplies ${argument.name} more than once`,
                targetId: owner.id,
              });
            }
            supplied.add(argument.name);
            if (route && !expected.has(argument.name)) {
              diagnostics.push({
                code: "UNKNOWN_NAVIGATION_ARGUMENT",
                message: `Route ${renderNode.handler.route} has no parameter ${argument.name}`,
                targetId: owner.id,
              });
            }
            const value = infer(argument.value, scope);
            if (
              route &&
              value !== "unknown" &&
              value &&
              primitiveName(value, nodes) !== "string"
            ) {
              diagnostics.push({
                code: "NAVIGATION_ARGUMENT_TYPE_MISMATCH",
                message: `Route parameter ${argument.name} requires a string`,
                targetId: owner.id,
              });
            }
          }
          if (route) {
            for (const parameter of expected) {
              if (!supplied.has(parameter)) {
                diagnostics.push({
                  code: "MISSING_NAVIGATION_ARGUMENT",
                  message: `Navigation to ${renderNode.handler.route} is missing parameter ${parameter}`,
                  targetId: owner.id,
                });
              }
            }
          }
        } else if (renderNode.handler.kind === "set") {
          const handler = renderNode.handler;
          const state = nodes.get(handler.stateId);
          const field = state?.kind === "localState"
            ? state.fields.find((candidate) => candidate.name === handler.field)
            : undefined;
          const owned = state?.kind === "localState" && ir.edges.some(
            (edge) => edge.kind === "ownedBy" && edge.from === state.id && edge.to === owner.id,
          );
          const actual = infer(handler.value, scope);
          if (!field || !owned) {
            diagnostics.push({
              code: "UNKNOWN_INTERFACE_PATH",
              message: `${owner.kind} ${owner.id} cannot set local state ${handler.stateId}.${handler.field}`,
              targetId: owner.id,
            });
          } else if (!interfaceTypeAssignable(actual, field.valueType, nodes)) {
            diagnostics.push({
              code: "COMPONENT_BINDING_TYPE_MISMATCH",
              message: `${owner.kind} ${owner.id} assigns an incompatible value to local state ${state.name}.${field.name}`,
              targetId: owner.id,
            });
          }
        }
        continue;
      }
      switch (renderNode.kind) {
        case "stack":
        case "grid":
        case "split":
        case "overlay":
        case "scroll":
          visit(renderNode.children, scope);
          break;
        case "slot":
          visit(renderNode.fallback, scope);
          break;
      }
    }
  };
  visit(tree, initialScope);
}

function queryLiteralMatchesType(
  value: string | number | boolean | null,
  valueType: TypeExpression,
  nodes: ReadonlyMap<string, Node>,
): boolean {
  const resolved = resolveNamedType(valueType, nodes);
  if (!resolved) return false;
  if (value === null) return resolved.kind === "optional";
  const primitive =
    resolved.kind === "optional"
      ? primitiveName(resolved.value, nodes)
      : primitiveName(resolved, nodes);
  return (
    (typeof value === "string" && primitive === "string") ||
    (typeof value === "number" && (
      (primitive === "integer" && Number.isInteger(value)) || primitive === "decimal"
    )) ||
    (typeof value === "boolean" && primitive === "boolean")
  );
}

type MutationValueType = TypeExpression | null | "unknown" | undefined;

/** Whether any expression in a mutation reads the caller. */
function mutationReadsPrincipal(node: Extract<Node, { kind: "mutation" }>): boolean {
  const visit = (value: unknown): boolean => {
    if (Array.isArray(value)) return value.some(visit);
    if (value === null || typeof value !== "object") return false;
    const record = value as { kind?: unknown; target?: { kind?: unknown; name?: unknown } };
    if (record.kind === "path" && record.target?.kind === "builtin" && record.target.name === "principal") return true;
    return Object.values(value).some(visit);
  };
  return visit(node.statements);
}

function resolveMutationPathType(
  path: QueryPath,
  scope: ReadonlyMap<string, TypeExpression | "unknown">,
  ownerId: string,
  nodes: ReadonlyMap<string, Node>,
  ir: ApplicationIr,
  diagnostics: Diagnostic[],
  scopedBuiltins = false,
): MutationValueType {
  let current: TypeExpression | "unknown" | undefined;
  if (path.target.kind === "parameter" || path.target.kind === "local") {
    current = scope.get(path.target.name);
    if (!current || path.target.ownerId !== ownerId) {
      diagnostics.push({
        code: "UNKNOWN_MUTATION_SYMBOL",
        message: `Mutation ${ownerId} references unknown value ${path.root}`,
        targetId: ownerId,
      });
      return undefined;
    }
  } else if (path.target.kind === "builtin" && path.target.name === "principal" && scope.has("$principal")) {
    // Set only for a mutation that always has a signed-in caller.
    current = scope.get("$principal");
  } else if (scopedBuiltins && path.target.kind === "builtin") {
    current = scope.get(path.target.name);
  } else if (path.target.kind === "session") {
    current = "unknown";
  }
  if (!current) {
    diagnostics.push({
      code: "UNKNOWN_MUTATION_SYMBOL",
      message: `Mutation ${ownerId} references unknown value ${path.root}`,
      targetId: ownerId,
    });
    return undefined;
  }
  for (const segment of path.segments) {
    if (current === "unknown") return "unknown";
    let resolved = resolveNamedType(current, nodes);
    if (!resolved) return undefined;
    let inheritedOptional = false;
    if (resolved.kind === "optional") {
      inheritedOptional = true;
      resolved = resolveNamedType(resolved.value, nodes);
    }
    if (!resolved) return undefined;
    if (resolved.kind === "list" && segment === "count") {
      const count: TypeExpression = { kind: "primitive", name: "integer" };
      current = inheritedOptional ? { kind: "optional", value: count } : count;
      continue;
    }
    if (resolved.kind === "list") {
      const projected = memberType(resolved.item, segment, nodes, ir);
      if (projected) {
        const projection: TypeExpression = { kind: "list", item: projected };
        current = inheritedOptional
          ? { kind: "optional", value: projection }
          : projection;
        continue;
      }
    }
    if (resolved.kind === "reference") {
      const field = queryFieldType(resolved.entityId, segment, nodes, ir);
      if (field) {
        current =
          inheritedOptional && resolveNamedType(field, nodes)?.kind !== "optional"
            ? { kind: "optional", value: field }
            : field;
        continue;
      }
      const relation = queryRelationTarget(resolved.entityId, segment, nodes, ir);
      if (relation) {
        const reference: TypeExpression = {
          kind: "reference",
          entityId: relation.entityId,
        };
        current =
          inheritedOptional || !relation.relation.required
            ? { kind: "optional", value: reference }
            : reference;
        continue;
      }
    } else if (resolved.kind === "object") {
      const field = resolved.fields.find((candidate) => candidate.name === segment);
      if (field) {
        current =
          inheritedOptional && resolveNamedType(field.valueType, nodes)?.kind !== "optional"
            ? { kind: "optional", value: field.valueType }
            : field.valueType;
        continue;
      }
    }
    diagnostics.push({
      code: "UNKNOWN_MUTATION_PATH",
      message: `Mutation ${ownerId} cannot resolve ${path.root}.${path.segments.join(".")}`,
      targetId: ownerId,
    });
    return undefined;
  }
  return current;
}

function inferMutationExpressionType(
  expression: QueryExpression,
  scope: ReadonlyMap<string, TypeExpression | "unknown">,
  ownerId: string,
  nodes: ReadonlyMap<string, Node>,
  ir: ApplicationIr,
  diagnostics: Diagnostic[],
  scopedBuiltins = false,
): MutationValueType {
  const infer = (value: QueryExpression) =>
    inferMutationExpressionType(value, scope, ownerId, nodes, ir, diagnostics, scopedBuiltins);
  switch (expression.kind) {
    case "path":
      return resolveMutationPathType(expression, scope, ownerId, nodes, ir, diagnostics, scopedBuiltins);
    case "literal":
      if (expression.value === null) return null;
      return {
        kind: "primitive",
        name:
          typeof expression.value === "string"
            ? "string"
            : typeof expression.value === "number"
              ? Number.isInteger(expression.value) ? "integer" : "decimal"
              : "boolean",
      };
    case "call":
      {
        const argumentTypes = expression.arguments.map(infer);
        if (expression.callee.kind === "builtinFunction") {
          checkBuiltinCall(expression.callee.name, argumentTypes, ownerId, nodes, diagnostics);
          return builtinFunctionResultType(expression.callee.name, expression.arguments.length) ?? "unknown";
        }
        const callable = nodes.get(expression.callee.id);
        if (!callable || (callable.kind !== "function" && callable.kind !== "externFunction")) {
          diagnostics.push({
            code: "UNKNOWN_CALLABLE_TARGET",
            message: `Expression in ${ownerId} references unknown callable ${expression.callee.name}`,
            targetId: ownerId,
          });
          return undefined;
        }
        if (argumentTypes.length !== callable.parameters.length) {
          diagnostics.push({
            code: "CALL_ARGUMENT_COUNT_MISMATCH",
            message: `Call to ${callable.name} expects ${callable.parameters.length} arguments but received ${argumentTypes.length}`,
            targetId: ownerId,
          });
        }
        callable.parameters.forEach((parameter, index) => {
          const actual = argumentTypes[index];
          if (actual && actual !== "unknown" && !typesEqual(actual, parameter.valueType, nodes)) {
            diagnostics.push({
              code: "CALL_ARGUMENT_TYPE_MISMATCH",
              message: `Argument ${parameter.name} of ${callable.name} has an incompatible type`,
              targetId: ownerId,
            });
          }
        });
        return callable.resultType;
      }
    case "conditional": {
      const condition = infer(expression.condition);
      const whenTrue = infer(expression.whenTrue);
      const whenFalse = infer(expression.whenFalse);
      if (
        condition !== "unknown" &&
        condition &&
        primitiveName(condition, nodes, true) !== "boolean"
      ) {
        diagnostics.push({
          code: "INVALID_MUTATION_CONDITION",
          message: `Mutation ${ownerId} conditional requires a boolean condition`,
          targetId: ownerId,
        });
      }
      if (
        whenTrue !== "unknown" &&
        whenFalse !== "unknown" &&
        whenTrue &&
        whenFalse &&
        !typesEqual(whenTrue, whenFalse, nodes)
      ) {
        diagnostics.push({
          code: "MUTATION_CONDITIONAL_TYPE_MISMATCH",
          message: `Mutation ${ownerId} conditional branches have incompatible types`,
          targetId: ownerId,
        });
      }
      return whenTrue ?? whenFalse;
    }
    case "object": {
      const fields: Array<{ name: string; valueType: TypeExpression }> = [];
      for (const field of expression.fields) {
        const value = infer(field.value);
        if (value && value !== "unknown") fields.push({ name: field.name, valueType: value });
      }
      return { kind: "object", fields };
    }
    case "list": {
      const values = expression.items.map(infer);
      const item = values.find(
        (value): value is TypeExpression => Boolean(value && value !== "unknown"),
      );
      return item ? { kind: "list", item } : "unknown";
    }
    case "aggregate": {
      const operand = infer(expression.operand);
      const shape = operand !== "unknown" && operand
        ? numericExpressionShape(operand, nodes)
        : undefined;
      if (
        expression.function !== "count" &&
        operand !== "unknown" &&
        operand &&
        !shape?.primitive
      ) {
        diagnostics.push({
          code: "INVALID_MUTATION_AGGREGATE",
          message: `Mutation ${ownerId} aggregate ${expression.function} requires a numeric scalar or list`,
          targetId: ownerId,
        });
      }
      return {
        kind: "primitive",
        name: expression.function === "count" ? "integer" : shape?.primitive ?? "integer",
      };
    }
    case "unary": {
      const operand = infer(expression.operand);
      const expected = expression.operator === "not" ? "boolean" : "integer";
      if (
        operand !== "unknown" &&
        operand &&
        primitiveName(operand, nodes, true) !== expected
      ) {
        diagnostics.push({
          code: "INVALID_MUTATION_UNARY_OPERAND",
          message: `Mutation ${ownerId} operator ${expression.operator} requires ${expected}`,
          targetId: ownerId,
        });
      }
      return { kind: "primitive", name: expected };
    }
    case "binary": {
      const left = infer(expression.left);
      const right = infer(expression.right);
      if (expression.operator === "or" || expression.operator === "and") {
        for (const value of [left, right]) {
          if (
            value !== "unknown" &&
            value &&
            primitiveName(value, nodes, true) !== "boolean"
          ) {
            diagnostics.push({
              code: "INVALID_MUTATION_LOGICAL_OPERAND",
              message: `Mutation ${ownerId} operator ${expression.operator} requires booleans`,
              targetId: ownerId,
            });
          }
        }
        return { kind: "primitive", name: "boolean" };
      }
      if (["+", "-", "*", "/"].includes(expression.operator)) {
        const leftPrimitive =
          left !== "unknown" && left ? primitiveName(left, nodes, true) : undefined;
        const rightPrimitive =
          right !== "unknown" && right ? primitiveName(right, nodes, true) : undefined;
        if (
          expression.operator === "+" &&
          leftPrimitive === "string" &&
          rightPrimitive === "string"
        ) {
          return { kind: "primitive", name: "string" };
        }
        const leftShape = left !== "unknown" && left
          ? numericExpressionShape(left, nodes)
          : undefined;
        const rightShape = right !== "unknown" && right
          ? numericExpressionShape(right, nodes)
          : undefined;
        if (
          (left !== "unknown" && left && !leftShape?.primitive) ||
          (right !== "unknown" && right && !rightShape?.primitive)
        ) {
          diagnostics.push({
            code: "INVALID_MUTATION_ARITHMETIC_OPERAND",
            message: `Mutation ${ownerId} operator ${expression.operator} requires numeric scalar or list operands`,
            targetId: ownerId,
          });
        }
        const item: TypeExpression = {
          kind: "primitive",
          name: leftShape?.primitive === "decimal" || rightShape?.primitive === "decimal"
            ? "decimal"
            : "integer",
        };
        return leftShape?.vector || rightShape?.vector
          ? { kind: "list", item }
          : item;
      }
      if (expression.operator === "contains") {
        return { kind: "primitive", name: "boolean" };
      }
      return { kind: "primitive", name: "boolean" };
    }
  }
}

function walkExpression(
  expression: QueryExpression,
  visit: (expression: QueryExpression) => void,
): void {
  visit(expression);
  switch (expression.kind) {
    case "binary":
      walkExpression(expression.left, visit);
      walkExpression(expression.right, visit);
      break;
    case "unary":
    case "aggregate":
      walkExpression(expression.operand, visit);
      break;
    case "call":
      expression.arguments.forEach((argument) => walkExpression(argument, visit));
      break;
    case "conditional":
      walkExpression(expression.condition, visit);
      walkExpression(expression.whenTrue, visit);
      walkExpression(expression.whenFalse, visit);
      break;
    case "object":
      expression.fields.forEach((field) => walkExpression(field.value, visit));
      break;
    case "list":
      expression.items.forEach((item) => walkExpression(item, visit));
      break;
    case "literal":
    case "path":
      break;
  }
}

function authorizationExpressionRoots(expression: QueryExpression): string[] {
  switch (expression.kind) {
    case "path": return [expression.root];
    case "binary": return [...authorizationExpressionRoots(expression.left), ...authorizationExpressionRoots(expression.right)];
    case "unary":
    case "aggregate": return authorizationExpressionRoots(expression.operand);
    case "call": return expression.arguments.flatMap(authorizationExpressionRoots);
    case "conditional": return [...authorizationExpressionRoots(expression.condition), ...authorizationExpressionRoots(expression.whenTrue), ...authorizationExpressionRoots(expression.whenFalse)];
    case "object": return expression.fields.flatMap((field) => authorizationExpressionRoots(field.value));
    case "list": return expression.items.flatMap(authorizationExpressionRoots);
    case "literal": return [];
  }
}

function authorizationExpressionIsPortable(expression: QueryExpression): boolean {
  switch (expression.kind) {
    case "call":
    case "aggregate": return false;
    case "binary": return authorizationExpressionIsPortable(expression.left) && authorizationExpressionIsPortable(expression.right);
    case "unary": return authorizationExpressionIsPortable(expression.operand);
    case "conditional": return authorizationExpressionIsPortable(expression.condition) && authorizationExpressionIsPortable(expression.whenTrue) && authorizationExpressionIsPortable(expression.whenFalse);
    case "object": return expression.fields.every((field) => authorizationExpressionIsPortable(field.value));
    case "list": return expression.items.every(authorizationExpressionIsPortable);
    case "literal":
    case "path": return true;
  }
}

function validateAuthorizationManifest(
  ir: ApplicationIr,
  nodes: ReadonlyMap<string, Node>,
  diagnostics: Diagnostic[],
): void {
  const manifest = ir.authorization;
  const allIds = [
    ...manifest.relationships.map((item) => item.id),
    ...manifest.permissions.map((item) => item.id),
    ...manifest.operations.map((item) => item.id),
    ...manifest.visibilityPredicates.map((item) => item.id),
  ];
  const seenIds = new Set<string>();
  for (const id of allIds) {
    if (seenIds.has(id)) diagnostics.push({ code: "DUPLICATE_AUTHORIZATION_ID", message: `Duplicate authorization id: ${id}`, targetId: id });
    seenIds.add(id);
  }

  const relationships = new Map(manifest.relationships.map((item) => [item.id, item]));
  const permissions = new Map(manifest.permissions.map((item) => [item.id, item]));
  const fieldOwners = new Map(
    ir.edges.filter((edge) => edge.kind === "contains").map((edge) => [edge.to, edge.from]),
  );
  const allowedRoots = new Set(["resource", "principal", "context"]);
  const validateExpression = (expression: QueryExpression, ownerId: string): void => {
    if (!authorizationExpressionIsPortable(expression)) diagnostics.push({
      code: "NON_PORTABLE_AUTHORIZATION_EXPRESSION",
      message: `Authorization ${ownerId} uses calls or aggregates that cannot be lowered consistently across storage targets`,
      targetId: ownerId,
    });
    for (const root of authorizationExpressionRoots(expression)) {
      if (!allowedRoots.has(root)) diagnostics.push({
        code: "INVALID_AUTHORIZATION_EXPRESSION_ROOT",
        message: `Authorization ${ownerId} uses unsupported expression root ${root}`,
        targetId: ownerId,
      });
    }
  };

  for (const relationship of manifest.relationships) {
    if (nodes.get(relationship.resourceEntityId)?.kind !== "entity") diagnostics.push({
      code: "UNKNOWN_AUTHORIZATION_RESOURCE",
      message: `Relationship ${relationship.id} references unknown resource entity ${relationship.resourceEntityId}`,
      targetId: relationship.id,
    });
    const field = nodes.get(relationship.fieldId);
    if (field?.kind !== "field" || fieldOwners.get(relationship.fieldId) !== relationship.resourceEntityId) diagnostics.push({
      code: "INVALID_RELATIONSHIP_FIELD",
      message: `Relationship ${relationship.id} field must belong to ${relationship.resourceEntityId}`,
      targetId: relationship.id,
    });
    if (field?.kind === "field") {
      const resolved = resolveNamedType(field.valueType, nodes);
      const scalarType = resolved?.kind === "optional" ? resolveNamedType(resolved.value, nodes) : resolved;
      const validPrincipalField = relationship.subject.kind === "principal" && (
        relationship.cardinality === "many"
          ? scalarType?.kind === "list" && primitiveName(scalarType.item, nodes) === "string"
          : primitiveName(field.valueType, nodes, true) === "string"
      );
      const referenceTarget = directReferenceEntity(field.valueType, nodes);
      const validResourceField = relationship.subject.kind === "resource" && (
        relationship.cardinality === "many"
          ? scalarType?.kind === "list" && (
              directReferenceEntity(scalarType.item, nodes) === relationship.subject.entityId ||
              primitiveName(scalarType.item, nodes) === "string"
            )
          : referenceTarget === relationship.subject.entityId ||
            primitiveName(field.valueType, nodes, true) === "string"
      );
      if (!validPrincipalField && !validResourceField) diagnostics.push({
        code: "RELATIONSHIP_FIELD_TYPE_MISMATCH",
        message: `Relationship ${relationship.id} field type does not match its ${relationship.cardinality} ${relationship.subject.kind} subject`,
        targetId: relationship.id,
      });
    }
    const subject = relationship.subject.kind === "principal"
      ? nodes.get(relationship.subject.identityId)
      : nodes.get(relationship.subject.entityId);
    if (!subject || (relationship.subject.kind === "principal" ? subject.kind !== "identity" : subject.kind !== "entity")) diagnostics.push({
      code: "UNKNOWN_RELATIONSHIP_SUBJECT",
      message: `Relationship ${relationship.id} references an unknown ${relationship.subject.kind} subject`,
      targetId: relationship.id,
    });
    if (relationship.onCreate === "principal" && relationship.subject.kind !== "principal") diagnostics.push({
      code: "INVALID_PRINCIPAL_ASSIGNMENT",
      message: `Relationship ${relationship.id} can be assigned from principal only for a principal subject`,
      targetId: relationship.id,
    });
  }

  const validateRule = (
    rule: (typeof manifest.permissions)[number]["allows"][number],
    permission: (typeof manifest.permissions)[number],
  ): void => {
    if ((rule.kind === "role" || rule.kind === "scopedRole") && nodes.get(rule.roleId)?.kind !== "role") diagnostics.push({
      code: "UNKNOWN_PERMISSION_ROLE", message: `Permission ${permission.id} references unknown role ${rule.roleId}`, targetId: permission.id,
    });
    if (rule.kind === "relationship") {
      const relationship = relationships.get(rule.relationshipId);
      if (
        !relationship ||
        relationship.resourceEntityId !== permission.resourceEntityId ||
        relationship.subject.kind !== "principal"
      ) diagnostics.push({
        code: "INVALID_PERMISSION_RELATIONSHIP", message: `Permission ${permission.id} relationship ${rule.relationshipId} must belong to its resource entity`, targetId: permission.id,
      });
    }
    if (rule.kind === "permission") {
      const included = permissions.get(rule.permissionId);
      if (!included || included.resourceEntityId !== permission.resourceEntityId) diagnostics.push({
        code: "INVALID_INCLUDED_PERMISSION", message: `Permission ${permission.id} may include only a permission on the same resource entity`, targetId: permission.id,
      });
    }
    if (rule.kind === "condition") validateExpression(rule.expression, permission.id);
    if (rule.kind === "relatedPermission") {
      const relationship = relationships.get(rule.relationshipId);
      const relatedPermission = permissions.get(rule.permissionId);
      if (
        !relationship ||
        relationship.resourceEntityId !== permission.resourceEntityId ||
        relationship.subject.kind !== "resource" ||
        !relatedPermission ||
        relatedPermission.resourceEntityId !== relationship.subject.entityId
      ) diagnostics.push({
        code: "INVALID_RELATED_PERMISSION",
        message: `Permission ${permission.id} related rule must follow a resource relationship to a permission on its subject entity`,
        targetId: permission.id,
      });
    }
    if (rule.kind === "scopedRole") {
      const relationship = relationships.get(rule.relationshipId);
      if (
        !relationship ||
        relationship.resourceEntityId !== permission.resourceEntityId ||
        relationship.subject.kind !== "resource"
      ) diagnostics.push({
        code: "INVALID_SCOPED_ROLE_RELATIONSHIP",
        message: `Permission ${permission.id} scoped role must use a resource relationship on the permission resource`,
        targetId: permission.id,
      });
    }
  };

  for (const permission of manifest.permissions) {
    if (nodes.get(permission.resourceEntityId)?.kind !== "entity") diagnostics.push({
      code: "UNKNOWN_PERMISSION_RESOURCE", message: `Permission ${permission.id} references unknown entity ${permission.resourceEntityId}`, targetId: permission.id,
    });
    if (permission.allows.length === 0) diagnostics.push({
      code: "PERMISSION_WITHOUT_GRANT", message: `Permission ${permission.id} must have at least one allow rule`, targetId: permission.id,
    });
    for (const rule of [...permission.allows, ...permission.denies]) validateRule(rule, permission);
    for (const restriction of permission.restrictions) validateExpression(restriction, permission.id);
    const resourceFields = new Set(
      ir.edges
        .filter((edge) => edge.kind === "contains" && edge.from === permission.resourceEntityId)
        .map((edge) => nodes.get(edge.to))
        .filter((field): field is Extract<Node, { kind: "field" }> => field?.kind === "field")
        .map((field) => field.name),
    );
    for (const [mode, fields] of Object.entries(permission.fields) as Array<
      ["read" | "write", string[] | null]
    >) {
      if (fields && new Set(fields).size !== fields.length) diagnostics.push({
        code: "DUPLICATE_PERMISSION_FIELD",
        message: `Permission ${permission.id} repeats a ${mode} field`,
        targetId: permission.id,
      });
      for (const field of fields ?? []) {
        if (!resourceFields.has(field)) diagnostics.push({
          code: "UNKNOWN_PERMISSION_FIELD",
          message: `Permission ${permission.id} ${mode} mask references unknown resource field ${field}`,
          targetId: permission.id,
        });
      }
    }
  }

  const visitPermission = (permissionId: string, trail: ReadonlySet<string>): void => {
    if (trail.has(permissionId)) {
      diagnostics.push({ code: "CYCLIC_PERMISSION", message: `Permission inclusion cycle reaches ${permissionId}`, targetId: permissionId });
      return;
    }
    const permission = permissions.get(permissionId);
    if (!permission) return;
    const next = new Set(trail);
    next.add(permissionId);
    for (const rule of [...permission.allows, ...permission.denies]) {
      if (rule.kind === "permission" || rule.kind === "relatedPermission") {
        visitPermission(rule.permissionId, next);
      }
    }
  };
  for (const permission of manifest.permissions) visitPermission(permission.id, new Set());

  for (const operation of manifest.operations) {
    const operationNode = nodes.get(operation.operationId);
    if (!operationNode || operationNode.kind !== operation.operationKind) diagnostics.push({
      code: "INVALID_AUTHORIZATION_OPERATION", message: `Authorization operation ${operation.id} does not reference a ${operation.operationKind}`, targetId: operation.id,
    });
    const permission = permissions.get(operation.permissionId);
    if (!permission || permission.resourceEntityId !== operation.resource.entityId) diagnostics.push({
      code: "AUTHORIZATION_RESOURCE_MISMATCH", message: `Authorization operation ${operation.id} permission and resource entity must match`, targetId: operation.id,
    });
    if (operation.resource.kind === "collection" && operation.operationKind !== "query") diagnostics.push({
      code: "COLLECTION_AUTHORIZATION_REQUIRES_QUERY", message: `Collection authorization ${operation.id} must bind a query`, targetId: operation.id,
    });
    if (operationNode?.kind === "query") {
      const read = ir.edges.find((edge) => edge.kind === "reads" && edge.from === operationNode.id);
      if (read?.to !== operation.resource.entityId) diagnostics.push({
        code: "AUTHORIZATION_QUERY_RESOURCE_MISMATCH", message: `Authorization operation ${operation.id} resource must be the query source`, targetId: operation.id,
      });
      const selectedFields = ir.edges
        .filter((edge) => edge.kind === "selects" && edge.from === operationNode.id)
        .map((edge) => ({ edge, field: nodes.get(edge.to), owner: fieldOwners.get(edge.to) }));
      for (const selection of selectedFields) {
        if (selection.owner !== operation.resource.entityId) diagnostics.push({
          code: "UNAUTHORIZED_RELATED_FIELD_SELECTION",
          message: `Authorized query ${operationNode.id} selects a related resource field without a separate field policy`,
          targetId: operation.id,
        });
        if (
          permission?.fields.read &&
          selection.field?.kind === "field" &&
          !permission.fields.read.includes(selection.field.name)
        ) diagnostics.push({
          code: "UNREADABLE_QUERY_FIELD",
          message: `Query ${operationNode.id} selects field ${selection.field.name} excluded by permission ${permission.id}`,
          targetId: operation.id,
        });
      }
    }
    if (operationNode?.kind === "mutation" && permission?.fields.write) {
      const written = new Set<string>();
      for (const edge of ir.edges) {
        if (edge.kind !== "assigns" || edge.from !== operationNode.id) continue;
        const field = nodes.get(edge.to);
        if (field?.kind === "field" && fieldOwners.get(field.id) === permission.resourceEntityId) written.add(field.name);
      }
      const collectStatementFields = (
        statement: (typeof operationNode.statements)[number],
      ): void => {
        if (
          (statement.kind === "update" || statement.kind === "create") &&
          statement.entityId === permission.resourceEntityId
        ) {
          for (const field of statement.fields) written.add(field.name);
        }
        if (
          statement.kind === "let" &&
          statement.value.kind === "create" &&
          statement.value.entityId === permission.resourceEntityId
        ) {
          for (const field of statement.value.fields) written.add(field.name);
        }
      };
      for (const statement of operationNode.statements) collectStatementFields(statement);
      for (const field of written) {
        if (!permission.fields.write.includes(field)) diagnostics.push({
          code: "UNWRITABLE_MUTATION_FIELD",
          message: `Mutation ${operationNode.id} writes field ${field} excluded by permission ${permission.id}`,
          targetId: operation.id,
        });
      }
    }
    if (operation.resource.kind === "create") {
      const creates = operationNode?.kind === "mutation" && JSON.stringify(operationNode.statements)
        .includes(`"kind":"create","entityId":${JSON.stringify(operation.resource.entityId)}`);
      if (!creates) diagnostics.push({
        code: "CREATE_AUTHORIZATION_WITHOUT_CREATE",
        message: `Authorization operation ${operation.id} authorizes creating ${operation.resource.entityId}, but its operation is not a mutation that creates one`,
        targetId: operation.id,
      });
    }
    if (operation.resource.kind !== "collection" && operation.resource.kind !== "create") {
      const inputs = operationNode?.kind === "query"
        ? operationNode.parameters.map((parameter) => parameter.name)
        : operationNode?.kind === "mutation"
          ? operationNode.inputs.map((input) => input.name)
          : [];
      if (!inputs.includes(operation.resource.keyInput)) diagnostics.push({
        code: "UNKNOWN_AUTHORIZATION_KEY_INPUT", message: `Authorization operation ${operation.id} references unknown key input ${operation.resource.keyInput}`, targetId: operation.id,
      });
    }
    for (const assignment of operation.serverAssignments) {
      const relationship = relationships.get(assignment.relationshipId);
      if (
        !relationship ||
        relationship.subject.kind !== "principal" ||
        relationship.onCreate !== "principal"
      ) diagnostics.push({
        code: "INVALID_SERVER_RELATIONSHIP_ASSIGNMENT", message: `Authorization operation ${operation.id} assignment must reference a principal relationship`, targetId: operation.id,
      });
      if (relationship && operationNode?.kind === "mutation") {
        const createsRelationshipResource = operationNode.statements.some(
          (statement) =>
            (statement.kind === "create" &&
              statement.entityId === relationship.resourceEntityId) ||
            (statement.kind === "let" &&
              statement.value.kind === "create" &&
              statement.value.entityId === relationship.resourceEntityId),
        );
        if (!createsRelationshipResource) diagnostics.push({
          code: "SERVER_ASSIGNMENT_WITHOUT_CREATE",
          message: `Authorization operation ${operation.id} assigns ${relationship.name} but does not create its resource entity`,
          targetId: operation.id,
        });
      }
    }
    for (const change of operation.relationshipChanges) {
      const relationship = relationships.get(change.relationshipId);
      if (
        !relationship ||
        relationship.mutability !== "transferable" ||
        relationship.resourceEntityId !== operation.resource.entityId
      ) diagnostics.push({
        code: "INVALID_RELATIONSHIP_TRANSFER",
        message: `Authorization operation ${operation.id} transfer must target a transferable relationship on its authorization resource`,
        targetId: operation.id,
      });
      if (operationNode?.kind !== "mutation" || !operationNode.inputs.some((input) => input.name === change.input)) diagnostics.push({
        code: "UNKNOWN_RELATIONSHIP_TRANSFER_INPUT",
        message: `Authorization operation ${operation.id} transfer references unknown mutation input ${change.input}`,
        targetId: operation.id,
      });
      if (relationship && operationNode?.kind === "mutation") {
        const directWrite = ir.edges.some(
          (edge) =>
            edge.kind === "assigns" &&
            edge.from === operationNode.id &&
            edge.to === relationship.fieldId &&
            edge.value.kind === "input" &&
            edge.value.name === change.input,
        );
        const fieldName = relationship.fieldName;
        const containsTransferWrite = (statements: typeof operationNode.statements): boolean => statements.some((statement) =>
          statement.kind === "if"
            ? containsTransferWrite(statement.then) || containsTransferWrite(statement.otherwise)
            :
          statement.kind === "update" &&
          statement.entityId === relationship.resourceEntityId &&
          statement.fields.some(
            (field) =>
              field.name === fieldName &&
              field.value.kind === "path" &&
              field.value.root === change.input &&
              field.value.segments.length === 0,
          ),
        );
        const statementWrite = containsTransferWrite(operationNode.statements);
        if (!directWrite && !statementWrite) diagnostics.push({
          code: "RELATIONSHIP_TRANSFER_NOT_APPLIED",
          message: `Authorization operation ${operation.id} declares transfer ${relationship.name} but its mutation does not assign input ${change.input}`,
          targetId: operation.id,
        });
      }
    }
  }

  for (const mutation of ir.nodes.filter(
    (node): node is Extract<Node, { kind: "mutation" }> => node.kind === "mutation",
  )) {
    const binding = manifest.operations.find((operation) => operation.operationId === mutation.id);
    const transferred = new Set(
      binding?.relationshipChanges.map((change) => change.relationshipId) ?? [],
    );
    const updatedFieldIds = new Set(
      ir.edges
        .filter((edge) => edge.kind === "assigns" && edge.from === mutation.id)
        .map((edge) => edge.to),
    );
    const visitMutationWrites = (statements: typeof mutation.statements): void => {
    for (const statement of statements) {
      if (statement.kind === "if") {
        visitMutationWrites(statement.then);
        visitMutationWrites(statement.otherwise);
        continue;
      }
      if (statement.kind !== "update") continue;
      for (const field of statement.fields) {
        const fieldNode = ir.edges
          .filter((edge) => edge.kind === "contains" && edge.from === statement.entityId)
          .map((edge) => nodes.get(edge.to))
          .find((candidate) => candidate?.kind === "field" && candidate.name === field.name);
        if (fieldNode?.kind === "field") updatedFieldIds.add(fieldNode.id);
      }
    }
    };
    visitMutationWrites(mutation.statements);
    for (const relationship of manifest.relationships) {
      if (
        updatedFieldIds.has(relationship.fieldId) &&
        relationship.mutability !== "mutable" &&
        !transferred.has(relationship.id)
      ) diagnostics.push({
        code: "PROTECTED_RELATIONSHIP_MUTATION",
        message: `Mutation ${mutation.id} changes protected relationship ${relationship.name} without an explicit transfer`,
        targetId: mutation.id,
      });
    }
  }

  const operationBindings = new Map<string, number>();
  for (const operation of manifest.operations) {
    operationBindings.set(operation.operationId, (operationBindings.get(operation.operationId) ?? 0) + 1);
  }
  for (const [operationId, count] of operationBindings) {
    if (count > 1) diagnostics.push({
      code: "MULTIPLE_AUTHORIZATION_BINDINGS",
      message: `Operation ${operationId} has ${count} authorization bindings; multi-resource authorization must be one explicit composite operation`,
      targetId: operationId,
    });
  }

  for (const operation of manifest.operations.filter((item) => item.resource.kind === "collection")) {
    const matching = manifest.visibilityPredicates.filter((predicate) => predicate.queryId === operation.operationId && predicate.permissionId === operation.permissionId);
    if (matching.length !== 1) diagnostics.push({
      code: "INVALID_VISIBILITY_PREDICATE_COUNT", message: `Collection authorization ${operation.id} must compile to exactly one visibility predicate`, targetId: operation.id,
    });
  }
  for (const predicate of manifest.visibilityPredicates) {
    if (nodes.get(predicate.queryId)?.kind !== "query" || !permissions.has(predicate.permissionId) || nodes.get(predicate.entityId)?.kind !== "entity") diagnostics.push({
      code: "INVALID_VISIBILITY_PREDICATE", message: `Visibility predicate ${predicate.id} has invalid query, permission, or entity references`, targetId: predicate.id,
    });
    const validatePredicate = (
      value: typeof predicate.predicate,
    ): void => {
      switch (value.kind) {
        case "expression": validateExpression(value.expression, predicate.id); return;
        case "all":
        case "any": for (const child of value.predicates) validatePredicate(child); return;
        case "not": validatePredicate(value.predicate); return;
        case "related": {
          const relationship = relationships.get(value.relationshipId);
          if (!relationship || relationship.subject.kind !== "resource") diagnostics.push({
            code: "INVALID_VISIBILITY_RELATIONSHIP",
            message: `Visibility predicate ${predicate.id} traverses invalid relationship ${value.relationshipId}`,
            targetId: predicate.id,
          });
          validatePredicate(value.predicate);
          return;
        }
        case "scopedRole": {
          const relationship = relationships.get(value.relationshipId);
          if (!relationship || relationship.subject.kind !== "resource") diagnostics.push({
            code: "INVALID_VISIBILITY_RELATIONSHIP",
            message: `Visibility predicate ${predicate.id} scopes a role through invalid relationship ${value.relationshipId}`,
            targetId: predicate.id,
          });
          return;
        }
        case "constant": return;
      }
    };
    validatePredicate(predicate.predicate);
  }
}

function validateAuthenticationManifest(
  ir: ApplicationIr,
  nodes: ReadonlyMap<string, Node>,
  diagnostics: Diagnostic[],
): void {
  const manifest = ir.authentication;
  if (!manifest) return;
  const identity = nodes.get(manifest.identityId);
  if (!identity || identity.kind !== "identity") {
    diagnostics.push({
      code: "UNKNOWN_AUTHENTICATION_IDENTITY",
      message: `Authentication ${manifest.id} references unknown identity ${manifest.identityId}`,
      targetId: manifest.id,
    });
    return;
  }
  const providerIds = new Set<string>();
  const providerNames = new Set<string>();
  for (const provider of manifest.providers) {
    if (providerIds.has(provider.id) || providerNames.has(provider.name)) {
      diagnostics.push({
        code: "DUPLICATE_AUTHENTICATION_PROVIDER",
        message: `Authentication ${manifest.id} repeats provider ${provider.name}`,
        targetId: manifest.id,
      });
    }
    providerIds.add(provider.id);
    providerNames.add(provider.name);
    if (provider.kind === "password") {
      const claim = identity.claims.find(
        (candidate) => candidate.name === provider.identifierClaim,
      );
      if (
        !claim ||
        claim.many ||
        primitiveName(claim.valueType, nodes) !== "string"
      ) diagnostics.push({
        code: "INVALID_PASSWORD_IDENTIFIER_CLAIM",
        message: `Password provider ${provider.id} identifier must be a singular string claim on ${identity.name}`,
        targetId: provider.id,
      });
      if (provider.minimumLength > provider.maximumLength) diagnostics.push({
        code: "INVALID_PASSWORD_LENGTH_RANGE",
        message: `Password provider ${provider.id} minimum length exceeds its maximum length`,
        targetId: provider.id,
      });
    } else {
      const issuer = new URL(provider.issuer);
      if (issuer?.protocol !== "https:") diagnostics.push({
        code: "INSECURE_OIDC_ISSUER",
        message: `OIDC provider ${provider.id} issuer must use HTTPS`,
        targetId: provider.id,
      });
      if (!provider.scopes.includes("openid")) diagnostics.push({
        code: "OIDC_SCOPE_MISSING_OPENID",
        message: `OIDC provider ${provider.id} must request the openid scope`,
        targetId: provider.id,
      });
      if (new Set(provider.scopes).size !== provider.scopes.length) diagnostics.push({
        code: "DUPLICATE_OIDC_SCOPE",
        message: `OIDC provider ${provider.id} repeats a scope`,
        targetId: provider.id,
      });
      if (provider.clientIdConfigurationKey === provider.clientSecretConfigurationKey) diagnostics.push({
        code: "OIDC_CONFIGURATION_KEY_COLLISION",
        message: `OIDC provider ${provider.id} client ID and secret must use different configuration keys`,
        targetId: provider.id,
      });
    }
  }
  const providerById = new Map(manifest.providers.map((provider) => [provider.id, provider]));
  const operationIds = new Set<string>();
  const operationNames = new Set<string>();
  const operationKeys = new Set<string>();
  const providerOperationKinds = new Set([
    "password-sign-up",
    "password-sign-in",
    "password-verify-identifier",
    "password-request-reset",
    "password-reset",
    "oidc-start",
    "oidc-callback",
  ]);
  for (const operation of manifest.operations) {
    if (operationIds.has(operation.id) || operationNames.has(operation.name)) diagnostics.push({
      code: "DUPLICATE_AUTHENTICATION_OPERATION",
      message: `Authentication ${manifest.id} repeats operation ${operation.name}`,
      targetId: operation.id,
    });
    operationIds.add(operation.id);
    operationNames.add(operation.name);
    const providerOperation = providerOperationKinds.has(operation.kind);
    const provider = operation.providerId ? providerById.get(operation.providerId) : undefined;
    if (providerOperation && (!provider || operation.providerName !== provider.name)) diagnostics.push({
      code: "INVALID_AUTHENTICATION_OPERATION_PROVIDER",
      message: `Authentication operation ${operation.id} must reference one declared provider by ID and name`,
      targetId: operation.id,
    });
    if (!providerOperation && (operation.providerId || operation.providerName)) diagnostics.push({
      code: "SESSION_OPERATION_HAS_PROVIDER",
      message: `Session operation ${operation.id} cannot reference an authentication provider`,
      targetId: operation.id,
    });
    if (provider && operation.kind.startsWith("password-") && provider.kind !== "password") diagnostics.push({
      code: "AUTHENTICATION_OPERATION_PROVIDER_KIND_MISMATCH",
      message: `Password operation ${operation.id} references non-password provider ${provider.name}`,
      targetId: operation.id,
    });
    if (provider && operation.kind.startsWith("oidc-") && provider.kind !== "oidc") diagnostics.push({
      code: "AUTHENTICATION_OPERATION_PROVIDER_KIND_MISMATCH",
      message: `OIDC operation ${operation.id} references non-OIDC provider ${provider.name}`,
      targetId: operation.id,
    });
    const key = providerOperation ? `${operation.providerId}:${operation.kind}` : operation.kind;
    if (operationKeys.has(key)) diagnostics.push({
      code: "DUPLICATE_AUTHENTICATION_OPERATION_KIND",
      message: `Authentication ${manifest.id} repeats operation binding ${key}`,
      targetId: operation.id,
    });
    operationKeys.add(key);
  }
  const expectedOperationKeys = new Set<string>([
    "session-resolve",
    "session-sign-out",
    ...manifest.providers.flatMap((provider) => provider.kind === "password"
      ? [
          `${provider.id}:password-sign-up`,
          `${provider.id}:password-sign-in`,
          ...(provider.requireVerifiedIdentifier ? [`${provider.id}:password-verify-identifier`] : []),
          ...(provider.passwordReset
            ? [`${provider.id}:password-request-reset`, `${provider.id}:password-reset`]
            : []),
        ]
      : [`${provider.id}:oidc-start`, `${provider.id}:oidc-callback`]),
  ]);
  for (const key of expectedOperationKeys) if (!operationKeys.has(key)) diagnostics.push({
    code: "MISSING_AUTHENTICATION_OPERATION",
    message: `Authentication ${manifest.id} is missing operation binding ${key}`,
    targetId: manifest.id,
  });
  for (const key of operationKeys) if (!expectedOperationKeys.has(key)) diagnostics.push({
    code: "UNEXPECTED_AUTHENTICATION_OPERATION",
    message: `Authentication ${manifest.id} contains unsupported operation binding ${key}`,
    targetId: manifest.id,
  });
  const session = manifest.session;
  if (session.transport === "cookie" && !session.cookieName) diagnostics.push({
    code: "COOKIE_SESSION_WITHOUT_NAME",
    message: `Cookie session ${session.id} must declare a cookie name`,
    targetId: session.id,
  });
  if (session.transport === "bearer" && session.cookieName) diagnostics.push({
    code: "BEARER_SESSION_WITH_COOKIE",
    message: `Bearer session ${session.id} cannot declare a cookie name`,
    targetId: session.id,
  });
  if (session.idleTimeoutSeconds > session.absoluteTimeoutSeconds) diagnostics.push({
    code: "INVALID_SESSION_TIMEOUTS",
    message: `Session ${session.id} idle timeout cannot exceed absolute timeout`,
    targetId: session.id,
  });
  if (!session.rotateOn.includes("login")) diagnostics.push({
    code: "SESSION_DOES_NOT_ROTATE_ON_LOGIN",
    message: `Session ${session.id} must rotate on login`,
    targetId: session.id,
  });
  if (new Set(session.rotateOn).size !== session.rotateOn.length) diagnostics.push({
    code: "DUPLICATE_SESSION_ROTATION_TRIGGER",
    message: `Session ${session.id} repeats a rotation trigger`,
    targetId: session.id,
  });
}

function validateAssetStorage(ir: ApplicationIr, diagnostics: Diagnostic[]): void {
  for (const asset of ir.nodes.filter((node) => node.kind === "asset")) {
    const bindings = ir.edges.filter(
      (edge) => edge.kind === "storesAsset" && edge.to === asset.id,
    );
    if (bindings.length === 0) diagnostics.push({
      code: "ASSET_WITHOUT_BLOB_STORE",
      message: `Asset ${asset.name} must be stored by exactly one blob store`,
      targetId: asset.id,
    });
    else if (bindings.length > 1) diagnostics.push({
      code: "ASSET_WITH_MULTIPLE_BLOB_STORES",
      message: `Asset ${asset.name} must be stored by exactly one blob store`,
      targetId: asset.id,
    });
    if (asset.access === "owner" && asset.ownership === "none") diagnostics.push({
      code: "OWNER_ACCESS_REQUIRES_OWNERSHIP",
      message: `Asset ${asset.name} uses owner access but does not record ownership`,
      targetId: asset.id,
    });
    if (new Set(asset.mediaTypes).size !== asset.mediaTypes.length) diagnostics.push({
      code: "DUPLICATE_ASSET_MEDIA_TYPE",
      message: `Asset ${asset.name} repeats a media type`,
      targetId: asset.id,
    });
  }
  for (const store of ir.nodes.filter((node) => node.kind === "blobStore")) {
    if (!ir.edges.some(
      (edge) => edge.kind === "storesAsset" && edge.from === store.id,
    )) diagnostics.push({
      code: "EMPTY_BLOB_STORE",
      message: `Blob store ${store.name} must store at least one asset`,
      targetId: store.id,
    });
  }
}

function validateQueryCaches(ir: ApplicationIr, diagnostics: Diagnostic[]): void {
  const cachedQueries = new Set<string>();
  for (const cache of ir.nodes.filter((node) => node.kind === "queryCache")) {
    const queries = ir.edges.filter(
      (edge) => edge.kind === "cachesQuery" && edge.from === cache.id,
    );
    if (queries.length !== 1) diagnostics.push({
      code: "INVALID_QUERY_CACHE_QUERY",
      message: `Query cache ${cache.name} must cache exactly one query`,
      targetId: cache.id,
    });
    const queryId = queries[0]?.to;
    if (queryId && cachedQueries.has(queryId)) diagnostics.push({
      code: "QUERY_WITH_MULTIPLE_CACHES",
      message: `Query ${queryId} may have only one cache policy`,
      targetId: queryId,
    });
    if (queryId) cachedQueries.add(queryId);
    const events = ir.edges
      .filter((edge) => edge.kind === "invalidatedBy" && edge.from === cache.id)
      .map((edge) => edge.to);
    if (new Set(events).size !== events.length) diagnostics.push({
      code: "DUPLICATE_QUERY_CACHE_INVALIDATION_EVENT",
      message: `Query cache ${cache.name} repeats an invalidation event`,
      targetId: cache.id,
    });
  }
}

export interface AnalysisOptions {
  /** Reference instant used by time-sensitive policy checks. Omit to skip expiry policy. */
  referenceTime?: string | number | Date;
}

function validateAdvancedSemantics(
  ir: ApplicationIr,
  diagnostics: Diagnostic[],
  referenceTime: number | undefined,
): void {
  const nodes = new Map(ir.nodes.map((node) => [node.id, node]));
  const entityFields = new Map<string, Set<string>>();
  for (const entity of ir.nodes.filter((node) => node.kind === "entity")) {
    entityFields.set(entity.id, new Set(ir.edges
      .filter((edge) => edge.kind === "contains" && edge.from === entity.id)
      .map((edge) => nodes.get(edge.to))
      .filter((field): field is Extract<Node, { kind: "field" }> => field?.kind === "field")
      .map((field) => field.name)));
  }
  const requireField = (entityId: string, field: string, targetId: string, context: string): void => {
    if (!entityFields.get(entityId)?.has(field)) diagnostics.push({ code: "UNKNOWN_ADVANCED_FIELD", message: `${context} references unknown field ${field} on ${entityId}`, targetId });
  };
  const duplicates = (values: readonly string[]): boolean => new Set(values).size !== values.length;
  const addEntityScope = (
    scope: Map<string, TypeExpression | "unknown">,
    entityId: string,
    valueType: TypeExpression = { kind: "reference", entityId },
  ): void => {
    const entity = nodes.get(entityId);
    if (entity?.kind !== "entity" || typeof entity.name !== "string") return;
    scope.set(entity.name, valueType);
    scope.set(lowerInitial(entity.name), valueType);
  };
  const advancedExpressionScope = (): Map<string, TypeExpression | "unknown"> => {
    const scope = new Map<string, TypeExpression | "unknown">();
    for (const candidate of ir.nodes) {
      if (!scope.has(candidate.name)) scope.set(candidate.name, "unknown");
      if (candidate.kind === "entity") addEntityScope(scope, candidate.id);
    }
    return scope;
  };
  const inferAdvanced = (
    expression: QueryExpression,
    scope: ReadonlyMap<string, TypeExpression | "unknown">,
    ownerId: string,
    referenceKinds: ReadonlyMap<string, "parameter" | "local" | "builtin"> = new Map(),
  ): MutationValueType => {
    walkExpression(expression, (candidate) => {
      if (candidate.kind !== "path") return;
      const expected = referenceKinds.get(candidate.root);
      if (expected && candidate.target.kind !== expected) diagnostics.push({
        code: "UNKNOWN_MUTATION_SYMBOL",
        message: `Mutation ${ownerId} references unknown value ${candidate.root}`,
        targetId: ownerId,
      });
    });
    return inferMutationExpressionType(
      expression,
      scope,
      ownerId,
      nodes,
      ir,
      diagnostics,
      true,
    );
  };
  const advancedExpressionIsBoolean = (
    expression: QueryExpression,
    scope: ReadonlyMap<string, TypeExpression | "unknown">,
    ownerId: string,
  ): boolean => {
    const valueType = inferAdvanced(expression, scope, ownerId);
    return valueType === "unknown" || !valueType || primitiveName(valueType, nodes, true) === "boolean";
  };

  for (const node of ir.nodes) {
    if (node.kind === "agent") {
      if (duplicates(node.reads)) diagnostics.push({ code: "DUPLICATE_AGENT_RESOURCE", message: `Agent ${node.name} repeats a read resource`, targetId: node.id });
      if (node.reads.some((id) => nodes.get(id)?.kind !== "entity")) diagnostics.push({ code: "INVALID_AGENT_RESOURCE", message: `Agent ${node.name} may read only declared entities`, targetId: node.id });
      if (duplicates(node.tools)) diagnostics.push({ code: "DUPLICATE_AGENT_TOOL", message: `Agent ${node.name} repeats a tool`, targetId: node.id });
      const toolKinds = new Set<Node["kind"]>(["query", "mutation", "action", "job", "integration", "function", "externFunction", "externHandler"]);
      if (node.tools.length !== node.toolIds.length || node.toolIds.some((id, index) => {
        const tool = nodes.get(id);
        return !tool || !toolKinds.has(tool.kind) || tool.name !== node.tools[index];
      })) diagnostics.push({ code: "INVALID_AGENT_TOOL", message: `Agent ${node.name} has an invalid tool name/ID binding`, targetId: node.id });
      if (duplicates(node.emits)) diagnostics.push({ code: "DUPLICATE_AGENT_EVENT", message: `Agent ${node.name} repeats an emitted event`, targetId: node.id });
      if (node.emits.some((id) => nodes.get(id)?.kind !== "event")) diagnostics.push({ code: "INVALID_AGENT_EVENT", message: `Agent ${node.name} may emit only declared events`, targetId: node.id });
      if (nodes.get(node.capabilityId)?.kind !== "capability") diagnostics.push({ code: "INVALID_AGENT_CAPABILITY", message: `Agent ${node.name} requires an unknown capability`, targetId: node.id });
      const scope = advancedExpressionScope();
      for (const guard of node.guards) if (!advancedExpressionIsBoolean(guard.condition, scope, node.id)) diagnostics.push({
        code: "INVALID_AGENT_GUARD_CONDITION",
        message: `Agent ${node.name} guard ${guard.policy} condition must be boolean`,
        targetId: node.id,
      });
      // An agent with triggers runs; everything it needs at run time must resolve.
      if ((node.triggerEventIds ?? []).length > 0) {
        if (!/^[a-z][a-z0-9-]*:[^\s]+$/.test(node.model)) diagnostics.push({
          code: "AGENT_MODEL_PROVIDER_REQUIRED",
          message: `Agent ${node.name} model must name its provider, as provider:model (for example anthropic:claude-opus-5-5)`,
          targetId: node.id,
        });
        for (const eventId of node.triggerEventIds ?? []) {
          const event = nodes.get(eventId);
          if (event?.kind !== "event") {
            diagnostics.push({ code: "INVALID_AGENT_TRIGGER", message: `Agent ${node.name} is triggered by an unknown event`, targetId: node.id });
            continue;
          }
          // Every trigger names the conversation it belongs to.
          if (!event.fields.some((field) => field.name === node.memory.scope)) diagnostics.push({
            code: "AGENT_TRIGGER_FIELD_MISSING",
            message: `Agent ${node.name} needs field ${node.memory.scope} on trigger event ${event.name}`,
            targetId: node.id,
          });
        }
        // An attachment is shown when the triggering event carries it, so at least one must.
        for (const attachment of node.attachments ?? []) {
          const carried = (node.triggerEventIds ?? []).some((id) => {
            const event = nodes.get(id);
            return event?.kind === "event" && event.fields.some((field) => field.name === attachment.field);
          });
          if (!carried) diagnostics.push({
            code: "AGENT_TRIGGER_FIELD_MISSING",
            message: `Agent ${node.name} attaches ${attachment.field}, which no trigger event carries`,
            targetId: node.id,
          });
        }
        if (node.result) {
          // The answer's fields are the action's inputs: same names, same types, all required ones present.
          const action = nodes.get(node.result.actionId);
          const invoked = action?.kind === "action" ? ir.edges.find((edge) => edge.kind === "invokes" && edge.from === action.id) : undefined;
          const mutation = invoked ? nodes.get(invoked.to) : undefined;
          const shape = resolveNamedType(node.result.valueType, nodes);
          const fields = shape?.kind === "object" ? shape.fields : undefined;
          const inputs = mutation?.kind === "mutation" ? mutation.inputs : undefined;
          const fits = fields !== undefined && inputs !== undefined &&
            fields.every((field) => {
              const input = inputs.find((candidate) => candidate.name === field.name);
              return input !== undefined && typesEqual(field.valueType, input.valueType, nodes);
            }) &&
            inputs.every((input) => !input.required || fields.some((field) => field.name === input.name));
          if (!fits) diagnostics.push({
            code: "AGENT_RESULT_ACTION_MISMATCH",
            message: `Agent ${node.name} returns an object whose fields must be exactly the inputs of the action it goes into`,
            targetId: node.id,
          });
        }
        for (const attachment of node.attachments ?? []) if (nodes.get(attachment.assetId)?.kind !== "asset") diagnostics.push({
          code: "INVALID_AGENT_ATTACHMENT", message: `Agent ${node.name} attaches ${attachment.field} as an unknown asset`, targetId: node.id,
        });
        for (const id of node.toolIds) {
          const tool = nodes.get(id);
          const runnable = tool?.kind === "query" || tool?.kind === "action" || (tool?.kind === "mutation" &&
            ir.edges.some((edge) => edge.kind === "invokes" && edge.to === tool.id && nodes.get(edge.from)?.kind === "action"));
          if (!runnable) diagnostics.push({
            code: "AGENT_TOOL_NOT_RUNNABLE",
            message: `Agent ${node.name} tool ${tool?.name ?? id} must be a query, an action, or a mutation an action invokes`,
            targetId: node.id,
          });
        }
      }
    } else if (node.kind === "handoff") {
      if (node.fromAgentId === node.toAgentId) diagnostics.push({ code: "SELF_AGENT_HANDOFF", message: `Handoff ${node.name} must target another agent`, targetId: node.id });
      if (nodes.get(node.fromAgentId)?.kind !== "agent" || nodes.get(node.toAgentId)?.kind !== "agent") diagnostics.push({ code: "INVALID_AGENT_HANDOFF", message: `Handoff ${node.name} must connect two agents`, targetId: node.id });
      if (duplicates(node.transfer)) diagnostics.push({ code: "DUPLICATE_HANDOFF_TRANSFER", message: `Handoff ${node.name} repeats transferred context`, targetId: node.id });
      if (!advancedExpressionIsBoolean(node.condition, advancedExpressionScope(), node.id)) diagnostics.push({ code: "INVALID_HANDOFF_CONDITION", message: `Handoff ${node.name} condition must be boolean`, targetId: node.id });
    } else if (node.kind === "process") {
      const operationKinds = new Set<Node["kind"]>(["mutation", "action", "job", "externHandler"]);
      const validOperation = (id: string, name: string): boolean => {
        const operation = nodes.get(id);
        return Boolean(operation && operationKinds.has(operation.kind) && operation.name === name);
      };
      const states = new Set(node.states);
      if (states.size !== node.states.length) diagnostics.push({ code: "DUPLICATE_PROCESS_STATE", message: `Process ${node.name} repeats a state`, targetId: node.id });
      if (!states.has(node.start)) diagnostics.push({ code: "UNKNOWN_PROCESS_START", message: `Process ${node.name} starts in undeclared state ${node.start}`, targetId: node.id });
      for (const transition of node.transitions) {
        if (!states.has(transition.from) || !states.has(transition.to)) diagnostics.push({ code: "UNKNOWN_PROCESS_TRANSITION_STATE", message: `Process ${node.name} transition ${transition.from} -> ${transition.to} references an undeclared state`, targetId: node.id });
        if (!transition.eventId && !transition.operation) diagnostics.push({ code: "INERT_PROCESS_TRANSITION", message: `Process ${node.name} transition ${transition.from} -> ${transition.to} needs an event or operation`, targetId: node.id });
        if (transition.eventId && nodes.get(transition.eventId)?.kind !== "event") diagnostics.push({ code: "INVALID_PROCESS_EVENT", message: `Process ${node.name} references an invalid transition event`, targetId: node.id });
        if ((transition.operation && !transition.operationId) || (!transition.operation && transition.operationId) ||
          (transition.operationId && transition.operation && !validOperation(transition.operationId, transition.operation))) diagnostics.push({ code: "INVALID_PROCESS_OPERATION", message: `Process ${node.name} has an invalid transition operation name/ID binding`, targetId: node.id });
        if (transition.condition) {
          const scope = new Map<string, TypeExpression | "unknown">(
            node.parameters.map((parameter) => [parameter.name, parameter.valueType]),
          );
          const event = transition.eventId ? nodes.get(transition.eventId) : undefined;
          if (event?.kind === "event") scope.set("event", {
            kind: "object",
            fields: event.fields.map((field) => ({
              name: field.name,
              valueType: field.required ? field.valueType : { kind: "optional", value: field.valueType },
            })),
          });
          const referenceKinds = new Map<string, "parameter" | "builtin">(
            node.parameters.map((parameter) => [parameter.name, "parameter"]),
          );
          if (event?.kind === "event") referenceKinds.set("event", "builtin");
          const conditionType = inferAdvanced(transition.condition, scope, node.id, referenceKinds);
          if (conditionType !== "unknown" && conditionType && primitiveName(conditionType, nodes, true) !== "boolean") diagnostics.push({ code: "INVALID_PROCESS_CONDITION", message: `Process ${node.name} transition condition must be boolean`, targetId: node.id });
        }
      }
      for (const timeout of node.timeouts) {
        if (!states.has(timeout.state) || !states.has(timeout.goto)) diagnostics.push({ code: "UNKNOWN_PROCESS_TIMEOUT_STATE", message: `Process ${node.name} timeout references an undeclared state`, targetId: node.id });
        if (!validOperation(timeout.operationId, timeout.operation)) diagnostics.push({ code: "INVALID_PROCESS_OPERATION", message: `Process ${node.name} has an invalid timeout operation name/ID binding`, targetId: node.id });
      }
      if (duplicates(node.compensations.map((item) => item.operation))) diagnostics.push({ code: "DUPLICATE_PROCESS_COMPENSATION", message: `Process ${node.name} compensates an operation more than once`, targetId: node.id });
      if (node.compensations.some((item) => !validOperation(item.operationId, item.operation) || !validOperation(item.compensatorId, item.compensateWith))) diagnostics.push({ code: "INVALID_PROCESS_COMPENSATION", message: `Process ${node.name} has an invalid compensation name/ID binding`, targetId: node.id });
    } else if (node.kind === "consistency") {
      requireField(node.resourceId, node.partitionBy, node.id, `Consistency ${node.name}`);
      const scope = new Map<string, TypeExpression | "unknown">();
      addEntityScope(scope, node.resourceId);
      if (!advancedExpressionIsBoolean(node.invariant, scope, node.id)) diagnostics.push({ code: "INVALID_CONSISTENCY_INVARIANT", message: `Consistency ${node.name} invariant must be boolean`, targetId: node.id });
    } else if (node.kind === "saga") {
      if (duplicates(node.steps.map((step) => step.operation))) diagnostics.push({ code: "DUPLICATE_SAGA_STEP", message: `Saga ${node.name} repeats an operation`, targetId: node.id });
      const operationKinds = new Set<Node["kind"]>(["mutation", "action", "job", "externHandler"]);
      if (node.steps.some((step) => {
        const operation = nodes.get(step.operationId); const compensator = nodes.get(step.compensatorId);
        return !operation || !operationKinds.has(operation.kind) || operation.name !== step.operation ||
          !compensator || !operationKinds.has(compensator.kind) || compensator.name !== step.compensateWith;
      })) diagnostics.push({ code: "INVALID_SAGA_OPERATION", message: `Saga ${node.name} has an invalid operation name/ID binding`, targetId: node.id });
    } else if (node.kind === "migration") {
      if (node.toVersion !== node.fromVersion + 1) diagnostics.push({ code: "NON_SEQUENTIAL_MIGRATION", message: `Migration ${node.name} must advance exactly one version`, targetId: node.id });
      if ([...node.additions, ...node.backfills].some((item) => nodes.get(item.entityId)?.kind !== "entity")) diagnostics.push({ code: "INVALID_MIGRATION_ENTITY", message: `Migration ${node.name} references an invalid entity`, targetId: node.id });
      const additions = new Set<string>();
      const backfills = node.backfills.map((backfill) => `${backfill.entityId}.${backfill.field}`);
      if (duplicates(backfills)) diagnostics.push({ code: "DUPLICATE_MIGRATION_BACKFILL", message: `Migration ${node.name} backfills a field more than once`, targetId: node.id });
      for (const addition of node.additions) {
        const key = `${addition.entityId}.${addition.field}`;
        if (additions.has(key)) diagnostics.push({ code: "DUPLICATE_MIGRATION_ADDITION", message: `Migration ${node.name} adds ${key} more than once`, targetId: node.id });
        additions.add(key);
        if (entityFields.get(addition.entityId)?.has(addition.field)) diagnostics.push({ code: "MIGRATION_FIELD_ALREADY_EXISTS", message: `Migration ${node.name} adds existing field ${key}`, targetId: node.id });
      }
      for (const backfill of node.backfills) if (!additions.has(`${backfill.entityId}.${backfill.field}`) && !entityFields.get(backfill.entityId)?.has(backfill.field)) diagnostics.push({ code: "UNKNOWN_MIGRATION_BACKFILL_FIELD", message: `Migration ${node.name} backfills an unknown field`, targetId: node.id });
      const scope = advancedExpressionScope();
      for (const entity of ir.nodes.filter((candidate) => candidate.kind === "entity")) {
        const fields: Array<{ name: string; valueType: TypeExpression }> = [{
          name: "id",
          valueType: { kind: "primitive", name: "string" },
        }];
        for (const edge of ir.edges) {
          if (edge.kind !== "contains" || edge.from !== entity.id) continue;
          const field = nodes.get(edge.to);
          if (field?.kind === "field") fields.push({ name: field.name, valueType: field.valueType });
        }
        for (const addition of node.additions.filter((candidate) => candidate.entityId === entity.id)) {
          fields.push({
            name: addition.field,
            valueType: addition.required
              ? addition.valueType
              : { kind: "optional", value: addition.valueType },
          });
        }
        addEntityScope(scope, entity.id, { kind: "object", fields });
      }
      for (const backfill of node.backfills) {
        const actual = inferAdvanced(backfill.value, scope, node.id);
        const addition = node.additions.find((candidate) =>
          candidate.entityId === backfill.entityId && candidate.field === backfill.field
        );
        const expected = addition
          ? addition.required ? addition.valueType : { kind: "optional" as const, value: addition.valueType }
          : queryFieldType(backfill.entityId, backfill.field, nodes, ir);
        if (expected && !interfaceTypeAssignable(actual, expected, nodes)) diagnostics.push({
          code: "INVALID_MIGRATION_BACKFILL_VALUE",
          message: `Migration ${node.name} backfill for ${backfill.entityId}.${backfill.field} has an incompatible value`,
          targetId: node.id,
        });
      }
      for (const validation of node.validations) if (!advancedExpressionIsBoolean(validation, scope, node.id)) diagnostics.push({
        code: "INVALID_MIGRATION_VALIDATION",
        message: `Migration ${node.name} validation must be boolean`,
        targetId: node.id,
      });
    } else if (node.kind === "deprecation") {
      requireField(node.entityId, node.field, node.id, `Deprecation ${node.name}`);
      requireField(node.replacement.entityId, node.replacement.field, node.id, `Deprecation ${node.name} replacement`);
      if (referenceTime !== undefined && Date.parse(node.removeAfter) <= referenceTime) diagnostics.push({ code: "EXPIRED_DEPRECATION", message: `Deprecation ${node.name} removal date must be in the future`, targetId: node.id });
    } else if (node.kind === "sync") {
      if (node.conflict.kind === "lastWriterWins") requireField(node.entityId, node.conflict.by, node.id, `Sync ${node.name} conflict clock`);
      if (node.conflict.kind === "merge") {
        if (duplicates(node.conflict.fields.map((field) => field.field))) diagnostics.push({ code: "DUPLICATE_SYNC_MERGE_FIELD", message: `Sync ${node.name} repeats a merge field`, targetId: node.id });
        for (const field of node.conflict.fields) requireField(node.entityId, field.field, node.id, `Sync ${node.name}`);
      }
      if (nodes.get(node.remotePersistenceId)?.kind !== "persistence") diagnostics.push({ code: "INVALID_SYNC_REMOTE", message: `Sync ${node.name} has an invalid remote persistence`, targetId: node.id });
      const scope = advancedExpressionScope();
      scope.set("principal", "unknown");
      if (!advancedExpressionIsBoolean(node.scope, scope, node.id)) diagnostics.push({ code: "INVALID_SYNC_SCOPE", message: `Sync ${node.name} scope must be boolean`, targetId: node.id });
    } else if (node.kind === "collaboration") {
      requireField(node.resourceId, node.merge.target, node.id, `Collaboration ${node.name}`);
      const permission = ir.authorization.permissions.find((item) => item.id === node.permissionId);
      if (!permission || permission.resourceEntityId !== node.resourceId) diagnostics.push({ code: "INVALID_COLLABORATION_PERMISSION", message: `Collaboration ${node.name} permission must govern its resource`, targetId: node.id });
    } else if (node.kind === "performanceBudget") {
      if (duplicates(node.constraints.map((constraint) => `${constraint.metric}:${constraint.percentile ?? ""}`))) diagnostics.push({ code: "DUPLICATE_BUDGET_CONSTRAINT", message: `Budget ${node.name} repeats a metric constraint`, targetId: node.id });
      for (const constraint of node.constraints) if (constraint.percentile && !/^p(?:9[0-9]|100)$/.test(constraint.percentile)) diagnostics.push({ code: "INVALID_BUDGET_PERCENTILE", message: `Budget ${node.name} has invalid percentile ${constraint.percentile}`, targetId: node.id });
    } else if (node.kind === "classification") {
      requireField(node.entityId, node.field, node.id, `Classification ${node.name}`);
    } else if (node.kind === "consent") {
      if (nodes.get(node.principalId)?.kind !== "identity") diagnostics.push({ code: "INVALID_CONSENT_PRINCIPAL", message: `Consent ${node.name} has an invalid principal`, targetId: node.id });
      const fields = node.fields.map((field) => `${field.entityId}.${field.field}`);
      if (duplicates(fields)) diagnostics.push({ code: "DUPLICATE_CONSENT_FIELD", message: `Consent ${node.name} repeats a field`, targetId: node.id });
      for (const field of node.fields) requireField(field.entityId, field.field, node.id, `Consent ${node.name}`);
    } else if (node.kind === "spec") {
      if (nodes.get(node.entityId)?.kind !== "entity") diagnostics.push({ code: "INVALID_SPEC_ENTITY", message: `Specification ${node.name} references an invalid entity`, targetId: node.id });
      const scope = advancedExpressionScope();
      scope.set(node.variable, { kind: "reference", entityId: node.entityId });
      const assertion = inferAdvanced(node.assertion, scope, node.id, new Map([[node.variable, "local"]]));
      if (assertion !== "unknown" && assertion && primitiveName(assertion, nodes, true) !== "boolean") diagnostics.push({ code: "INVALID_SPEC_ASSERTION", message: `Specification ${node.name} assertion must be boolean`, targetId: node.id });
    } else if (node.kind === "semanticTest") {
      const bindings = node.statements.filter((statement) => statement.kind === "given" || statement.kind === "when").map((statement) => statement.name);
      if (duplicates(bindings)) diagnostics.push({ code: "DUPLICATE_SEMANTIC_TEST_BINDING", message: `Semantic test ${node.name} repeats a local binding`, targetId: node.id });
      const scope = advancedExpressionScope();
      const referenceKinds = new Map<string, "local">();
      const callableKinds = new Set<Node["kind"]>(["query", "mutation", "action", "job", "integration", "function", "externFunction", "externHandler", "saga"]);
      for (const statement of node.statements) {
        if (statement.kind === "given") {
          if (duplicates(statement.arguments.map((argument) => argument.name))) diagnostics.push({ code: "DUPLICATE_SEMANTIC_TEST_ARGUMENT", message: `Semantic test ${node.name} repeats a given argument`, targetId: node.id });
          if (!ir.nodes.some((candidate) => candidate.kind === "entity" && `${candidate.name}Factory` === statement.factory)) diagnostics.push({ code: "INVALID_SEMANTIC_TEST_FACTORY", message: `Semantic test ${node.name} references unknown factory ${statement.factory}`, targetId: node.id });
          statement.arguments.forEach((argument) => inferAdvanced(argument.value, scope, node.id, referenceKinds));
          scope.set(statement.name, "unknown");
          referenceKinds.set(statement.name, "local");
        } else if (statement.kind === "when") {
          if (!ir.nodes.some((candidate) => callableKinds.has(candidate.kind) && candidate.name === statement.call)) diagnostics.push({ code: "INVALID_SEMANTIC_TEST_CALL", message: `Semantic test ${node.name} references unknown call ${statement.call}`, targetId: node.id });
          statement.arguments.forEach((argument) => inferAdvanced(argument, scope, node.id, referenceKinds));
          scope.set(statement.name, "unknown");
          referenceKinds.set(statement.name, "local");
        } else if (statement.kind === "expect") {
          const assertion = inferAdvanced(statement.assertion, scope, node.id, referenceKinds);
          if (assertion !== "unknown" && assertion && primitiveName(assertion, nodes, true) !== "boolean") diagnostics.push({ code: "INVALID_SEMANTIC_TEST_ASSERTION", message: `Semantic test ${node.name} expectation must be boolean`, targetId: node.id });
        } else {
          if (nodes.get(statement.eventId)?.kind !== "event") diagnostics.push({ code: "INVALID_SEMANTIC_TEST_EVENT", message: `Semantic test ${node.name} references an invalid event`, targetId: node.id });
          if (!/^(?:never|once|[1-9][0-9]*-times)$/.test(statement.count)) diagnostics.push({ code: "INVALID_SEMANTIC_TEST_EVENT_COUNT", message: `Semantic test ${node.name} has invalid event count ${statement.count}`, targetId: node.id });
        }
      }
    } else if (node.kind === "property") {
      const assertion = inferAdvanced(node.assertion, advancedExpressionScope(), node.id);
      if (assertion !== "unknown" && assertion && primitiveName(assertion, nodes, true) !== "boolean") diagnostics.push({ code: "INVALID_PROPERTY_ASSERTION", message: `Property ${node.name} assertion must be boolean`, targetId: node.id });
    } else if (node.kind === "observe") {
      const metricNames = node.metrics.map((metric) => metric.name);
      const observableKinds = new Set<Node["kind"]>(["agent", "process", "saga", "query", "mutation", "action", "job", "workflow", "integration"]);
      if (node.target !== node.name || !ir.nodes.some((candidate) =>
        candidate.id !== node.id && observableKinds.has(candidate.kind) && candidate.name === node.target
      )) diagnostics.push({ code: "INVALID_OBSERVE_TARGET", message: `Observation ${node.name} has invalid target ${node.target}`, targetId: node.id });
      if (duplicates(metricNames)) diagnostics.push({ code: "DUPLICATE_OBSERVE_METRIC", message: `Observation ${node.name} repeats a metric`, targetId: node.id });
      if (node.metrics.some((metric) => duplicates(metric.dimensions))) diagnostics.push({ code: "DUPLICATE_OBSERVE_DIMENSION", message: `Observation ${node.name} repeats a metric dimension`, targetId: node.id });
      if (duplicates(node.log.redact)) diagnostics.push({ code: "DUPLICATE_OBSERVE_REDACTION", message: `Observation ${node.name} repeats a redaction field`, targetId: node.id });
      if (node.alert && !metricNames.includes(node.alert.metric)) diagnostics.push({ code: "INVALID_OBSERVE_ALERT_METRIC", message: `Observation ${node.name} alert references undeclared metric ${node.alert.metric}`, targetId: node.id });
    }
  }
}

/**
 * `public` opens an operation or a route to anyone. It cannot also demand a
 * capability or an authorization, and in an application that signs people
 * in, a public route can only show data a public query returns.
 */
function validatePublicAccess(ir: ApplicationIr, nodes: ReadonlyMap<string, Node>, diagnostics: Diagnostic[]): void {
  for (const node of ir.nodes) {
    if ((node.kind !== "query" && node.kind !== "mutation") || !node.public) continue;
    const required = ir.edges.some((edge) => edge.kind === "requires" && edge.from === node.id);
    const authorized = ir.authorization.operations.some((operation) => operation.operationId === node.id);
    if (required || authorized) diagnostics.push({
      code: "PUBLIC_OPERATION_PROTECTED",
      message: `${node.kind === "query" ? "Query" : "Mutation"} ${node.id} is public but also ${required ? "requires a capability" : "has an authorization"}`,
      targetId: node.id,
    });
  }
  const signsIn = ir.authentication !== null && ir.authentication !== undefined;
  for (const edge of ir.edges) {
    if (edge.kind !== "routes" || !edge.public) continue;
    if (edge.requiredCapabilityId !== undefined) diagnostics.push({
      code: "PUBLIC_ROUTE_PROTECTED",
      message: `Route ${edge.name} is public but requires a capability`,
      targetId: edge.from,
    });
    if (!signsIn) continue;
    let source = nodes.get(ir.edges.find((candidate) => candidate.kind === "binds" && candidate.from === edge.to)?.to ?? "");
    if (source?.kind === "serverState") {
      source = nodes.get(ir.edges.find((candidate) => candidate.kind === "binds" && candidate.from === source!.id)?.to ?? "");
    }
    const view = nodes.get(edge.to);
    const queries = [
      ...(source?.kind === "query" ? [source] : []),
      ...(view?.kind === "view" ? (view.additionalData ?? []).flatMap((more) => {
        const query = viewDataQuery(more.sourceId, nodes, ir);
        return query ? [query] : [];
      }) : []),
    ];
    for (const query of queries) if (!query.public) diagnostics.push({
      code: "PUBLIC_ROUTE_DATA_PROTECTED",
      message: `Route ${edge.name} is public but its view reads query ${query.name}, which is not; mark the query public`,
      targetId: edge.from,
    });
  }
}

export function analyze(ir: ApplicationIr, options: AnalysisOptions = {}): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const nodes = new Map<string, Node>();

  const relationProperties = new Set<string>();

  for (const node of ir.nodes) {
    if (nodes.has(node.id)) {
      diagnostics.push({
        code: "DUPLICATE_NODE_ID",
        message: `Duplicate node id: ${node.id}`,
        targetId: node.id,
      });
    }
    nodes.set(node.id, node);
  }

  validatePublicAccess(ir, nodes, diagnostics);

  const renderIdentities = new Map<string, string>();
  for (const owner of ir.nodes) {
    if (owner.kind !== "component" && owner.kind !== "view") continue;
    walkRenderTree(owner.renderTree, (renderNode) => {
      if (renderNode.identity === undefined) return;
      const previousOwner = renderIdentities.get(renderNode.identity);
      if (previousOwner !== undefined) {
        diagnostics.push({
          code: "DUPLICATE_RENDER_IDENTITY",
          message: `Render identity ${renderNode.identity} is already used by ${previousOwner}`,
          targetId: owner.id,
        });
        return;
      }
      renderIdentities.set(renderNode.identity, owner.id);
    });
  }

  const root = nodes.get(ir.root);
  if (!root || root.kind !== "application") {
    diagnostics.push({
      code: "INVALID_ROOT",
      message: `Root must reference an application node: ${ir.root}`,
      targetId: ir.root,
    });
  }

  validateAuthorizationManifest(ir, nodes, diagnostics);
  validateAuthenticationManifest(ir, nodes, diagnostics);
  const configurationEnvironmentKeys = new Set<string>();
  validateAssetStorage(ir, diagnostics);
  validateQueryCaches(ir, diagnostics);
  const referenceTime = options.referenceTime === undefined
    ? undefined
    : options.referenceTime instanceof Date
      ? options.referenceTime.getTime()
      : typeof options.referenceTime === "string"
        ? Date.parse(options.referenceTime)
        : options.referenceTime;
  if (referenceTime !== undefined && !Number.isFinite(referenceTime)) {
    throw new TypeError("Analysis referenceTime must be a valid finite instant");
  }
  validateAdvancedSemantics(ir, diagnostics, referenceTime);

  for (const edge of ir.edges) {
    const from = nodes.get(edge.from);
    const to = nodes.get(edge.to);

    if (!from) {
      diagnostics.push({
        code: "UNKNOWN_EDGE_SOURCE",
        message: `Unknown edge source: ${edge.from}`,
        targetId: edge.from,
      });
    }
    if (!to) {
      diagnostics.push({
        code: "UNKNOWN_EDGE_TARGET",
        message: `Unknown edge target: ${edge.to}`,
        targetId: edge.to,
      });
    }
    if (!from || !to) continue;

    const allowed = isApplicationIrEdgeAllowed(edge.kind, from.kind, to.kind);
    if (!allowed) {
      diagnostics.push({
        code: "INVALID_EDGE",
        message: `${edge.kind} cannot connect ${from.kind} to ${to.kind}`,
        targetId: edge.from,
      });
    }
  }

  const seenEdges = new Set<string>();
  for (const edge of ir.edges) {
    const key = JSON.stringify(edge);
    if (seenEdges.has(key)) {
      diagnostics.push({
        code: "DUPLICATE_EDGE",
        message: `Duplicate ${edge.kind} edge from ${edge.from} to ${edge.to}`,
        targetId: edge.from,
      });
    }
    seenEdges.add(key);
  }

  const designTokens = ir.nodes.filter((node) => node.kind === "designToken");
  const designTokenRoles = new Map<string, number>();
  for (const token of designTokens) {
    designTokenRoles.set(token.role, (designTokenRoles.get(token.role) ?? 0) + 1);
  }
  const expectedThemeModes = designTokens[0]
    ? [...new Set(designTokens[0].values.map((value) => value.mode))].sort()
    : [];

  const designStyleVariants = new Map<string, number>();
  for (const node of ir.nodes) {
    if (node.kind === "designStyle" && node.variant !== undefined) designStyleVariants.set(node.variant, (designStyleVariants.get(node.variant) ?? 0) + 1);
  }

  for (const node of ir.nodes) {
    if (node.kind === "designStyle") {
      if (node.variant !== undefined && designStyleVariants.get(node.variant)! > 1) diagnostics.push({
        code: "DUPLICATE_DESIGN_STYLE_VARIANT",
        message: `Style variant ${node.variant} is declared by more than one design style`,
        targetId: node.id,
      });
      if (node.extendsId !== undefined) {
        const visited = new Set<string>([node.id]);
        let base = nodes.get(node.extendsId);
        while (base?.kind === "designStyle" && !visited.has(base.id) && base.extendsId !== undefined) {
          visited.add(base.id);
          base = nodes.get(base.extendsId);
        }
        if (base?.kind !== "designStyle" || visited.has(base.id)) diagnostics.push({
          code: "INVALID_DESIGN_STYLE_BASE",
          message: base?.kind === "designStyle"
            ? `Design style ${node.id} extends itself through ${node.extendsId}`
            : `Design style ${node.id} extends unknown design style ${node.extendsId}`,
          targetId: node.id,
        });
      }
      const checkDeclarations = (declarations: readonly DesignStyleDeclaration[], scope: string) => {
        const seen = new Set<string>();
        for (const declaration of declarations) {
          if (seen.has(declaration.property)) diagnostics.push({
            code: "DUPLICATE_DESIGN_STYLE_PROPERTY",
            message: `Design style ${node.id} sets ${declaration.property} more than once ${scope}`,
            targetId: node.id,
          });
          seen.add(declaration.property);
          // Hand-built graphs bypass the schema, so the vocabulary is rechecked here.
          const valueKind = (designStylePropertyKinds as Partial<Record<string, DesignStyleValueKind>>)[declaration.property];
          if (valueKind === undefined) {
            diagnostics.push({
              code: "UNKNOWN_DESIGN_STYLE_PROPERTY",
              message: `Design style ${node.id} sets unknown property ${String(declaration.property)}`,
              targetId: node.id,
            });
            continue;
          }
          if (declaration.value.kind === "literal") {
            const problem = designStyleValueProblem(valueKind, declaration.value.value);
            if (problem !== undefined) diagnostics.push({
              code: "INVALID_DESIGN_STYLE_VALUE",
              message: `Design style ${node.id} ${declaration.property} ${problem}`,
              targetId: node.id,
            });
            continue;
          }
          const token = nodes.get(declaration.value.tokenId);
          const accepted = designStyleTokenCategories[valueKind];
          if (token?.kind !== "designToken" || !accepted.includes(token.category)) {
            diagnostics.push({
              code: "INVALID_DESIGN_STYLE_TOKEN",
              message: accepted.length === 0
                ? `Design style ${node.id} ${declaration.property} takes a literal value, not a design token`
                : `Design style ${node.id} ${declaration.property} requires a ${accepted.join(" or ")} design token`,
              targetId: node.id,
            });
            continue;
          }
          // Spacing and radius tokens are already pixel lengths; a bare number
          // token is only meaningful if every mode holds a value of this kind.
          if (token.category === "number") {
            for (const themed of token.values) {
              const problem = designStyleValueProblem(valueKind, themed.value);
              if (problem !== undefined) diagnostics.push({
                code: "INVALID_DESIGN_STYLE_VALUE",
                message: `Design style ${node.id} ${declaration.property} ${problem}, but token ${token.id} is ${String(themed.value)} in ${themed.mode} mode`,
                targetId: node.id,
              });
            }
          }
        }
      };
      checkDeclarations(node.declarations, "in its base look");
      const states = new Set<string>();
      for (const state of node.states) {
        if (states.has(state.state)) diagnostics.push({
          code: "DUPLICATE_DESIGN_STYLE_STATE",
          message: `Design style ${node.id} declares the ${state.state} state more than once`,
          targetId: node.id,
        });
        states.add(state.state);
        checkDeclarations(state.declarations, `in the ${state.state} state`);
      }
      const breakpoints = new Set<string>();
      for (const breakpoint of node.breakpoints) {
        const token = nodes.get(breakpoint.tokenId);
        if (
          token?.kind !== "designToken" ||
          token.category !== "number" ||
          !token.role.startsWith("viewport.breakpoint.")
        ) diagnostics.push({
          code: "INVALID_DESIGN_STYLE_BREAKPOINT",
          message: `Design style ${node.id} breakpoint ${breakpoint.tokenId} must be a number design token with a viewport.breakpoint.* role`,
          targetId: node.id,
        });
        if (breakpoints.has(breakpoint.tokenId)) diagnostics.push({
          code: "DUPLICATE_DESIGN_STYLE_BREAKPOINT",
          message: `Design style ${node.id} declares breakpoint ${breakpoint.tokenId} more than once`,
          targetId: node.id,
        });
        breakpoints.add(breakpoint.tokenId);
        checkDeclarations(breakpoint.declarations, `at breakpoint ${breakpoint.tokenId}`);
      }
      const parts = new Set<string>();
      for (const part of node.parts ?? []) {
        if (parts.has(part.part)) diagnostics.push({
          code: "DUPLICATE_DESIGN_STYLE_PART",
          message: `Design style ${node.id} styles the ${part.part} part more than once`,
          targetId: node.id,
        });
        parts.add(part.part);
        checkDeclarations(part.declarations, `in the ${part.part} part`);
      }
      // A gradient is judged on the look in force: the whole extends chain,
      // with each state or breakpoint layered over the resting declarations.
      const resolved = resolveDesignStyle(node, (id) => nodes.get(id));
      const inForce = (over: readonly DesignStyleDeclaration[]) => [
        ...resolved.declarations.filter((declaration) => !over.some((candidate) => candidate.property === declaration.property)),
        ...over,
      ];
      for (const [scope, declarations] of [
        ["in its base look", resolved.declarations] as const,
        ...resolved.states.map((state) => [`in the ${state.state} state`, inForce(state.declarations)] as const),
        ...resolved.breakpoints.map((breakpoint) => [`at breakpoint ${breakpoint.tokenId}`, inForce(breakpoint.declarations)] as const),
        ...resolved.parts.map((part) => [`in the ${part.part} part`, part.declarations] as const),
      ]) {
        const problem = designStyleGradientProblem(declarations);
        if (problem !== undefined) diagnostics.push({
          code: "INVALID_DESIGN_STYLE_GRADIENT",
          message: `Design style ${node.id} ${problem} ${scope}`,
          targetId: node.id,
        });
      }
    }
    if (node.kind === "designSystem") {
      if (!node.modes.includes(node.defaultMode)) diagnostics.push({
        code: "UNKNOWN_DESIGN_SYSTEM_DEFAULT_MODE",
        message: `Design system ${node.id} default mode ${node.defaultMode} is not declared`,
        targetId: node.id,
      });
      if (new Set(node.modes).size !== node.modes.length) diagnostics.push({
        code: "DUPLICATE_DESIGN_SYSTEM_MODE",
        message: `Design system ${node.id} declares a mode more than once`,
        targetId: node.id,
      });
      for (const tokenId of node.tokenIds) {
        const token = nodes.get(tokenId);
        if (token?.kind !== "designToken") diagnostics.push({
          code: "INVALID_DESIGN_SYSTEM_TOKEN",
          message: `Design system ${node.id} references unknown token ${tokenId}`,
          targetId: node.id,
        });
        else {
          const tokenModes = new Set(token.values.map((value) => value.mode));
          for (const mode of node.modes) if (!tokenModes.has(mode)) diagnostics.push({
            code: "MISSING_DESIGN_SYSTEM_TOKEN_MODE",
            message: `Design token ${token.id} does not define design-system mode ${mode}`,
            targetId: node.id,
          });
        }
      }
      for (const assetId of node.assetIds) {
        if (nodes.get(assetId)?.kind !== "designAsset") diagnostics.push({
          code: "INVALID_DESIGN_SYSTEM_ASSET",
          message: `Design system ${node.id} references unknown design asset ${assetId}`,
          targetId: node.id,
        });
      }
    }
    if (node.kind === "configuration") {
      if (configurationEnvironmentKeys.has(node.environmentKey)) diagnostics.push({
        code: "DUPLICATE_CONFIGURATION_ENVIRONMENT_KEY",
        message: `Configuration environment key ${node.environmentKey} is declared more than once`,
        targetId: node.id,
      });
      configurationEnvironmentKeys.add(node.environmentKey);
      if (node.secret && node.defaultValue !== undefined) diagnostics.push({
        code: "SECRET_CONFIGURATION_DEFAULT",
        message: `Secret configuration ${node.id} cannot have a default`,
        targetId: node.id,
      });
    }
    if (node.kind === "mutation") {
      // An emitted event leaves through the transactional outbox of the
      // persistence boundary the mutation writes to. Without one the event has
      // nowhere durable to go, and a database-backed target fails on the first
      // emit instead of at compile time.
      const emitted = ir.edges.find((edge) => edge.kind === "emits" && edge.from === node.id);
      if (emitted) {
        const written = new Set(ir.edges.filter((edge) => edge.kind === "writes" && edge.from === node.id).map((edge) => edge.to));
        const persistences = ir.nodes.filter((candidate) => candidate.kind === "persistence");
        const owning = persistences.filter((persistence) =>
          ir.edges.some((edge) => edge.kind === "stores" && edge.from === persistence.id && written.has(edge.to)));
        for (const persistence of owning.length > 0 ? owning : persistences) {
          const hasOutbox = ir.nodes.some((candidate) => candidate.kind === "outbox" && candidate.persistenceId === persistence.id);
          if (!hasOutbox) diagnostics.push({
            code: "MISSING_OUTBOX",
            message: `Mutation ${node.name} emits ${nodes.get(emitted.to)?.name ?? emitted.to}, but persistence ${persistence.name} has no outbox. `
              + `Declare one: outbox <Name> { using ${persistence.name} retries 4 backoff exponential }`,
            targetId: node.id,
          });
        }
      }
    }
    if (node.kind === "outbox") {
      const persistence = nodes.get(node.persistenceId);
      if (persistence?.kind !== "persistence") diagnostics.push({
        code: "INVALID_OUTBOX_PERSISTENCE",
        message: `Outbox ${node.id} must reference a persistence boundary`,
        targetId: node.id,
      });
      if (!ir.edges.some((edge) => edge.kind === "emits")) diagnostics.push({
        code: "EMPTY_OUTBOX",
        message: `Outbox ${node.id} requires at least one emitted event`,
        targetId: node.id,
      });
    }
    if (node.kind === "featureFlag") {
      const matches = (value: string | number | boolean) => node.valueKind === "boolean"
        ? typeof value === "boolean"
        : node.valueKind === "integer" ? typeof value === "number" && Number.isSafeInteger(value) : typeof value === "string";
      if (!matches(node.defaultValue) || Object.values(node.environments).some((value) => !matches(value))) diagnostics.push({
        code: "INVALID_FEATURE_VALUE",
        message: `Feature ${node.id} values must match ${node.valueKind}`,
        targetId: node.id,
      });
      if (node.rolloutPercentage > 0 && node.rolloutPercentage < 100 && node.targeting === "global") diagnostics.push({
        code: "INVALID_FEATURE_TARGETING",
        message: `Feature ${node.id} percentage rollout requires principal or tenant targeting`,
        targetId: node.id,
      });
    }
    const expressions: TypeExpression[] =
      node.kind === "type"
        ? [node.value]
        : node.kind === "field"
          ? [node.valueType]
          : node.kind === "mutation"
            ? [
                ...node.inputs.map((input) => input.valueType),
                ...(node.resultType ? [node.resultType] : []),
              ]
            : node.kind === "event"
              ? node.fields.map((field) => field.valueType)
              : node.kind === "identity"
                ? node.claims.map((claim) => claim.valueType)
                : node.kind === "localState"
                  ? node.fields.map((field) => field.valueType)
                  : node.kind === "component"
                    ? node.props.map((prop) => prop.valueType)
                    : node.kind === "query"
                      ? [
                          ...node.parameters.map((parameter) => parameter.valueType),
                          ...(node.resultType ? [node.resultType] : []),
                        ]
                      : node.kind === "derivedState"
                        ? [node.valueType]
                        : node.kind === "function" || node.kind === "externFunction" || node.kind === "externHandler"
                          ? [...node.parameters.map((parameter) => parameter.valueType), node.resultType]
                          : node.kind === "integration"
                            ? node.operations.flatMap((operation) => [...operation.parameters.map((parameter) => parameter.valueType), operation.resultType])
                        : [];

    if (node.kind === "designToken") {
      const modes = node.values.map((value) => value.mode);
      const uniqueModes = [...new Set(modes)].sort();
      if (uniqueModes.length !== modes.length) {
        diagnostics.push({
          code: "DUPLICATE_DESIGN_TOKEN_MODE",
          message: `Design token ${node.id} defines a theme mode more than once`,
          targetId: node.id,
        });
      }
      for (const required of ["light", "dark"]) {
        if (!uniqueModes.includes(required)) {
          diagnostics.push({
            code: "MISSING_DESIGN_TOKEN_MODE",
            message: `Design token ${node.id} must define ${required} mode`,
            targetId: node.id,
          });
        }
      }
      if (JSON.stringify(uniqueModes) !== JSON.stringify(expectedThemeModes)) {
        diagnostics.push({
          code: "INCONSISTENT_DESIGN_TOKEN_MODES",
          message: `Design token ${node.id} modes must match ${expectedThemeModes.join(", ")}`,
          targetId: node.id,
        });
      }
      if (designTokenRoles.get(node.role)! > 1) {
        diagnostics.push({
          code: "DUPLICATE_DESIGN_TOKEN_ROLE",
          message: `Semantic token role ${node.role} is defined more than once`,
          targetId: node.id,
        });
      }
      const expectsNumber = ["spacing", "radius", "duration", "number"].includes(
        node.category,
      );
      for (const themed of node.values) {
        if (expectsNumber !== (typeof themed.value === "number")) {
          diagnostics.push({
            code: "INVALID_DESIGN_TOKEN_VALUE",
            message: `Design token ${node.id} category ${node.category} requires ${expectsNumber ? "numeric" : "string"} values`,
            targetId: node.id,
          });
        } else if (expectsNumber && (themed.value as number) < 0) {
          diagnostics.push({
            code: "NEGATIVE_DESIGN_TOKEN_VALUE",
            message: `Design token ${node.id} cannot have a negative ${node.category} value`,
            targetId: node.id,
          });
        }
      }
    }
    for (const expression of expressions) {
      validateTypeExpression(
        expression,
        node.id,
        nodes,
        diagnostics,
        node.kind === "type" ? new Set([node.id]) : new Set(),
      );
    }

    if (node.kind === "field") {
      const owners = ir.edges.filter(
        (edge) => edge.kind === "contains" && edge.to === node.id,
      );
      if (owners.length !== 1) {
        diagnostics.push({
          code: "INVALID_FIELD_OWNER",
          message: `Field ${node.id} must belong to exactly one entity`,
          targetId: node.id,
        });
      }
      if (
        node.required &&
        resolveNamedType(node.valueType, nodes)?.kind === "optional"
      ) {
        diagnostics.push({
          code: "CONTRADICTORY_FIELD_OPTIONALITY",
          message: `Field ${node.id} cannot be both required and optional`,
          targetId: node.id,
        });
      }
      const referenceTarget = directReferenceEntity(node.valueType, nodes);
      if (referenceTarget && owners.length === 1) {
        const sourceEntity = owners[0]!.from;
        const sourceStores = ir.edges.filter(
          (edge) => edge.kind === "stores" && edge.to === sourceEntity,
        );
        for (const sourceStore of sourceStores) {
          const storesTarget = ir.edges.some(
            (edge) =>
              edge.kind === "stores" &&
              edge.from === sourceStore.from &&
              edge.to === referenceTarget,
          );
          if (!storesTarget) {
            diagnostics.push({
              code: "REFERENCE_TARGET_NOT_STORED",
              message: `Persistence ${sourceStore.from} stores reference source ${sourceEntity} but not target ${referenceTarget}`,
              targetId: node.id,
            });
          }
        }
      }
    }

    if (node.kind === "relation") {
      const sources = ir.edges.filter(
        (edge) => edge.kind === "relatesFrom" && edge.from === node.id,
      );
      const targets = ir.edges.filter(
        (edge) => edge.kind === "relatesTo" && edge.from === node.id,
      );
      if (sources.length !== 1) {
        diagnostics.push({
          code: "INVALID_RELATION_SOURCE",
          message: `Relation ${node.id} must have exactly one source entity`,
          targetId: node.id,
        });
      }
      if (targets.length !== 1) {
        diagnostics.push({
          code: "INVALID_RELATION_TARGET",
          message: `Relation ${node.id} must have exactly one target entity`,
          targetId: node.id,
        });
      }
      if (sources.length === 1 && targets.length === 1) {
        const propertyKey = `${sources[0]!.to}:${node.property}`;
        if (relationProperties.has(propertyKey)) {
          diagnostics.push({
            code: "DUPLICATE_RELATION_PROPERTY",
            message: `Entity ${sources[0]!.to} has more than one relation named ${node.property}`,
            targetId: node.id,
          });
        }
        relationProperties.add(propertyKey);
        const inverseKey = `${targets[0]!.to}:${node.inverse}`;
        if (relationProperties.has(inverseKey)) diagnostics.push({ code: "DUPLICATE_RELATION_PROPERTY", message: `Entity ${targets[0]!.to} has more than one relation named ${node.inverse}`, targetId: node.id });
        relationProperties.add(inverseKey);

        const collidingField = ir.edges
          .filter(
            (edge) =>
              edge.kind === "contains" && edge.from === sources[0]!.to,
          )
          .map((edge) => nodes.get(edge.to))
          .find(
            (field) =>
              field?.kind === "field" &&
              (field.name.toLowerCase() === node.property.toLowerCase() ||
                field.name.toLowerCase() ===
                  `${node.property}Id`.toLowerCase()),
          );
        if (collidingField) {
          diagnostics.push({
            code: "RELATION_PROPERTY_COLLISION",
            message: `Relation property ${node.property} collides with field ${collidingField.id}`,
            targetId: node.id,
          });
        }

        const sourceStores = ir.edges.filter(
          (edge) => edge.kind === "stores" && edge.to === sources[0]!.to,
        );
        for (const sourceStore of sourceStores) {
          const storesTarget = ir.edges.some(
            (edge) =>
              edge.kind === "stores" &&
              edge.from === sourceStore.from &&
              edge.to === targets[0]!.to,
          );
          if (!storesTarget) {
            diagnostics.push({
              code: "RELATION_TARGET_NOT_STORED",
              message: `Persistence ${sourceStore.from} stores relation source ${sources[0]!.to} but not target ${targets[0]!.to}`,
              targetId: node.id,
            });
          }
          if (node.joinEntityId && node.relationType !== "manyToMany") diagnostics.push({ code: "INVALID_RELATION_JOIN_ENTITY", message: `Relation ${node.id} may use a join entity only with manyToMany cardinality`, targetId: node.id });
          if (node.joinEntityId && !ir.edges.some((edge) => edge.kind === "stores" && edge.from === sourceStore.from && edge.to === node.joinEntityId)) diagnostics.push({ code: "RELATION_JOIN_ENTITY_NOT_STORED", message: `Persistence ${sourceStore.from} does not store join entity ${node.joinEntityId}`, targetId: node.id });
        }
      }
    }

    if (node.kind === "function") {
      const scope = new Map<string, TypeExpression | "unknown">(
        node.parameters.map((parameter) => [parameter.name, parameter.valueType]),
      );
      const bodyType = inferMutationExpressionType(
        node.body,
        scope,
        node.id,
        nodes,
        ir,
        diagnostics,
      );
      if (
        bodyType &&
        bodyType !== "unknown" &&
        !typesEqual(bodyType, node.resultType, nodes)
      ) {
        diagnostics.push({
          code: "FUNCTION_RETURN_TYPE_MISMATCH",
          message: `Function ${node.id} returns ${describeType(bodyType)} but declares ${describeType(node.resultType)}`,
          targetId: node.id,
        });
      }
      walkExpression(node.body, (expression) => {
        if (
          expression.kind === "path" &&
          expression.target.kind !== "parameter" &&
          expression.target.kind !== "local"
        ) {
          diagnostics.push({
            code: "IMPURE_FUNCTION_REFERENCE",
            message: `Function ${node.id} may reference only parameters and local values`,
            targetId: node.id,
          });
        }
        if (expression.kind !== "call") return;
        if (expression.callee.kind === "builtinFunction") {
          diagnostics.push({
            code: "NONPORTABLE_FUNCTION_CALL",
            message: `Function ${node.id} cannot call UI builtin ${expression.callee.name}`,
            targetId: node.id,
          });
        } else if (expression.callee.kind === "externFunction") {
          const externFunction = nodes.get(expression.callee.id);
          if (
            externFunction?.kind !== "externFunction" ||
            externFunction.purity !== "pure" ||
            externFunction.determinism !== "deterministic"
          ) {
          diagnostics.push({
            code: "IMPURE_FUNCTION_CALL",
            message: `Function ${node.id} requires pure deterministic callees`,
            targetId: node.id,
          });
          }
        }
      });
    }

    if (node.kind === "invariant") {
      const targets = ir.edges.filter(
        (edge) => edge.kind === "constrains" && edge.from === node.id,
      );
      const targetNode = targets[0] ? nodes.get(targets[0].to) : undefined;
      const legacyFieldOwnerMatches = targetNode?.kind === "field" && ir.edges.some((edge) => edge.kind === "contains" && edge.from === node.entityId && edge.to === targetNode.id);
      if (targets.length !== 1 || (targets[0]?.to !== node.entityId && !legacyFieldOwnerMatches)) {
        diagnostics.push({
          code: "INVALID_INVARIANT_TARGET",
          message: `Invariant ${node.id} must constrain its declared entity`,
          targetId: node.id,
        });
      }
      const scope = new Map<string, TypeExpression>();
      for (const edge of ir.edges) {
        if (edge.kind !== "contains" || edge.from !== node.entityId) continue;
        const field = nodes.get(edge.to);
        if (field?.kind === "field") scope.set(field.name, field.valueType);
      }
      const conditionType = inferMutationExpressionType(node.condition, scope, node.id, nodes, ir, diagnostics);
      walkExpression(node.condition, (expression) => {
        if (expression.kind !== "call") return;
        if (
          expression.callee.kind === "builtinFunction" ||
          (expression.callee.kind === "externFunction" && (() => {
            const callable = nodes.get(expression.callee.id);
            return callable?.kind !== "externFunction" ||
              callable.purity !== "pure" ||
              callable.determinism !== "deterministic";
          })())
        ) {
          diagnostics.push({
            code: "UNSAFE_INVARIANT_CALL",
            message: `Invariant ${node.id} may call only pure deterministic functions`,
            targetId: node.id,
          });
        }
      });
      if (node.condition.kind === "binary" && [">", ">=", "<", "<="].includes(node.condition.operator) && node.condition.left.kind === "path") {
        const operandType = scope.get(node.condition.left.root);
        const primitive = operandType ? primitiveName(operandType, nodes, true) : undefined;
        if (primitive && primitive !== "integer" && primitive !== "decimal" && primitive !== "date" && primitive !== "timestamp") {
          diagnostics.push({ code: "INVALID_INVARIANT_FIELD_TYPE", message: `Ordered invariant ${node.id} requires an ordered field`, targetId: node.entityId });
        }
      }
      if (conditionType && conditionType !== "unknown" && primitiveName(conditionType, nodes, true) !== "boolean") {
        diagnostics.push({ code: "INVALID_INVARIANT_CONDITION", message: `Invariant ${node.id} condition must be boolean`, targetId: node.id });
      }
    }

    if (node.kind === "query") {
      const reads = ir.edges.filter(
        (edge) => edge.kind === "reads" && edge.from === node.id,
      );
      if (reads.length !== 1) {
        diagnostics.push({
          code: "INVALID_QUERY_SOURCE",
          message: `Query ${node.id} must read exactly one entity`,
          targetId: node.id,
        });
        continue;
      }

      const entityId = reads[0]!.to;
      const parameters = new Map<string, TypeExpression>();
      for (const parameter of node.parameters) {
        if (parameters.has(parameter.name)) {
          diagnostics.push({
            code: "DUPLICATE_QUERY_PARAMETER",
            message: `Query ${node.id} has duplicate parameter ${parameter.name}`,
            targetId: node.id,
          });
        }
        parameters.set(parameter.name, parameter.valueType);
        if (
          parameter.defaultValue !== undefined &&
          !queryLiteralMatchesType(parameter.defaultValue, parameter.valueType, nodes)
        ) {
          diagnostics.push({
            code: "QUERY_PARAMETER_DEFAULT_TYPE_MISMATCH",
            message: `Query ${node.id} default for ${parameter.name} does not match its type`,
            targetId: node.id,
          });
        }
      }

      if (parameters.has(node.sourceAlias)) {
        diagnostics.push({
          code: "QUERY_SYMBOL_COLLISION",
          message: `Query ${node.id} source alias ${node.sourceAlias} collides with a parameter`,
          targetId: node.id,
        });
      }
      const aliases = new Map<string, QueryAlias>([
        [node.sourceAlias, { entityId, optional: false }],
      ]);
      const expectedTraversalRelations = new Set<string>();
      for (const traversal of node.traversals) {
        if (aliases.has(traversal.alias) || parameters.has(traversal.alias)) {
          diagnostics.push({
            code: "DUPLICATE_QUERY_ALIAS",
            message: `Query ${node.id} has duplicate or colliding alias ${traversal.alias}`,
            targetId: node.id,
          });
          continue;
        }
        const sourceAlias = aliases.get(traversal.path.root);
        const property = traversal.path.segments[0];
        if (!sourceAlias || traversal.path.segments.length !== 1 || !property) {
          diagnostics.push({
            code: "INVALID_QUERY_TRAVERSAL",
            message: `Query ${node.id} traversal ${traversal.alias} must follow one relation from an existing alias`,
            targetId: node.id,
          });
          continue;
        }
        const relation = queryRelationTarget(
          sourceAlias.entityId,
          property,
          nodes,
          ir,
        );
        if (!relation) {
          diagnostics.push({
            code: "UNKNOWN_QUERY_TRAVERSAL",
            message: `Query ${node.id} cannot traverse ${traversal.path.root}.${property}`,
            targetId: node.id,
          });
          continue;
        }
        aliases.set(traversal.alias, {
          entityId: relation.entityId,
          optional:
            sourceAlias.optional || traversal.optional || !relation.relation.required,
        });
        expectedTraversalRelations.add(relation.relation.id);
      }
      const traversalEdges = ir.edges.filter(
        (edge) => edge.kind === "traverses" && edge.from === node.id,
      );
      for (const relationId of expectedTraversalRelations) {
        if (!traversalEdges.some((edge) => edge.to === relationId)) {
          diagnostics.push({
            code: "MISSING_QUERY_TRAVERSAL_EDGE",
            message: `Query ${node.id} traverses relation ${relationId} without a dependency edge`,
            targetId: node.id,
          });
        }
      }

      const queryExpressions = [
        ...(node.predicate ? [node.predicate] : []),
        ...node.orderBy.map((ordering) => ordering.expression),
        ...(node.pagination.limit ? [node.pagination.limit] : []),
        ...(node.pagination.offset ? [node.pagination.offset] : []),
        ...node.groupBy,
        ...node.selections.map((selection) => selection.expression),
      ];
      const isCacheable = ir.edges.some(
        (edge) => edge.kind === "cachesQuery" && edge.to === node.id,
      );
      if (isCacheable) {
        for (const queryExpression of queryExpressions) {
          walkExpression(queryExpression, (expression) => {
            if (
              expression.kind === "call" &&
              expression.callee.kind === "externFunction" && (() => {
                const callable = nodes.get(expression.callee.id);
                return callable?.kind !== "externFunction" ||
                  callable.purity !== "pure" ||
                  callable.determinism !== "deterministic";
              })()
            ) {
              diagnostics.push({
                code: "UNSAFE_CACHEABLE_QUERY_CALL",
                message: `Cacheable query ${node.id} may call only pure deterministic extern functions`,
                targetId: node.id,
              });
            }
          });
        }
      }

      if (node.predicate) {
        const predicateType = inferQueryExpressionType(
          node.predicate,
          aliases,
          parameters,
          node.id,
          nodes,
          ir,
          diagnostics,
        );
        if (
          predicateType &&
          primitiveName(predicateType, nodes, true) !== "boolean"
        ) {
          diagnostics.push({
            code: "QUERY_PREDICATE_NOT_BOOLEAN",
            message: `Query ${node.id} predicate must be boolean`,
            targetId: node.id,
          });
        }
      }
      for (const ordering of node.orderBy) {
        inferQueryExpressionType(
          ordering.expression,
          aliases,
          parameters,
          node.id,
          nodes,
          ir,
          diagnostics,
        );
      }
      for (const [name, expression] of [
        ["limit", node.pagination.limit],
        ["offset", node.pagination.offset],
      ] as const) {
        if (!expression) continue;
        const paginationType = inferQueryExpressionType(
          expression,
          aliases,
          parameters,
          node.id,
          nodes,
          ir,
          diagnostics,
        );
        if (
          paginationType &&
          primitiveName(paginationType, nodes, true) !== "integer"
        ) {
          diagnostics.push({
            code: "INVALID_QUERY_PAGINATION_TYPE",
            message: `Query ${node.id} ${name} must be an integer expression`,
            targetId: node.id,
          });
        }
      }
      if (node.cardinality === "page" && !node.pagination.limit) {
        diagnostics.push({
          code: "UNBOUNDED_PAGE_QUERY",
          message: `Page query ${node.id} must declare a limit`,
          targetId: node.id,
        });
      }

      for (const group of node.groupBy) {
        inferQueryExpressionType(
          group,
          aliases,
          parameters,
          node.id,
          nodes,
          ir,
          diagnostics,
        );
      }
      const selectionNames = new Set<string>();
      const selectionTypes = new Map<string, QueryValueType>();
      const containsAggregate = (expression: QueryExpression): boolean =>
        expression.kind === "aggregate" ||
        (expression.kind === "binary" &&
          (containsAggregate(expression.left) || containsAggregate(expression.right))) ||
        (expression.kind === "unary" && containsAggregate(expression.operand));
      const groupSignatures = new Set(
        node.groupBy.map((group) => JSON.stringify(group)),
      );
      for (const selection of node.selections) {
        if (selectionNames.has(selection.name)) {
          diagnostics.push({
            code: "DUPLICATE_QUERY_SELECTION",
            message: `Query ${node.id} has duplicate selection ${selection.name}`,
            targetId: node.id,
          });
        }
        selectionNames.add(selection.name);
        selectionTypes.set(
          selection.name,
          inferQueryExpressionType(
            selection.expression,
            aliases,
            parameters,
            node.id,
            nodes,
            ir,
            diagnostics,
          ),
        );
        if (
          node.groupBy.length > 0 &&
          !containsAggregate(selection.expression) &&
          !groupSignatures.has(JSON.stringify(selection.expression))
        ) {
          diagnostics.push({
            code: "UNGROUPED_QUERY_SELECTION",
            message: `Query ${node.id} selection ${selection.name} is neither grouped nor aggregated`,
            targetId: node.id,
          });
        }
      }
      if (node.selections.length === 0) {
        diagnostics.push({
          code: "EMPTY_QUERY_SELECTION",
          message: `Query ${node.id} must select at least one value`,
          targetId: node.id,
        });
      }

      if (node.resultType) {
        const result = resolveNamedType(node.resultType, nodes);
        if (result?.kind === "object") {
          const expectedNames = new Set(result.fields.map((field) => field.name));
          for (const field of result.fields) {
            const actual = selectionTypes.get(field.name);
            if (!actual || !typesEqual(actual, field.valueType, nodes)) {
              diagnostics.push({
                code: "QUERY_RESULT_TYPE_MISMATCH",
                message: `Query ${node.id} selection ${field.name} does not match its declared result type`,
                targetId: node.id,
              });
            }
          }
          for (const selection of node.selections) {
            if (!expectedNames.has(selection.name)) {
              diagnostics.push({
                code: "QUERY_RESULT_EXTRA_SELECTION",
                message: `Query ${node.id} selection ${selection.name} is absent from its declared result type`,
                targetId: node.id,
              });
            }
          }
        } else if (result?.kind === "reference") {
          const expectedFields = new Map<string, TypeExpression>([
            ["id", { kind: "primitive", name: "string" }],
          ]);
          for (const edge of ir.edges) {
            if (edge.kind !== "contains" || edge.from !== result.entityId) continue;
            const field = nodes.get(edge.to);
            if (field?.kind === "field") {
              expectedFields.set(field.name, field.valueType);
            }
          }
          for (const relation of nodes.values()) {
            if (relation.kind !== "relation") continue;
            const source = ir.edges.find(
              (edge) =>
                edge.kind === "relatesFrom" && edge.from === relation.id,
            );
            const target = ir.edges.find(
              (edge) => edge.kind === "relatesTo" && edge.from === relation.id,
            );
            if (source?.to === result.entityId && target) {
              const reference: TypeExpression = {
                kind: "reference",
                entityId: target.to,
              };
              expectedFields.set(
                relation.property,
                relation.required
                  ? reference
                  : { kind: "optional", value: reference },
              );
            }
          }
          for (const [name, expected] of expectedFields) {
            const actual = selectionTypes.get(name);
            if (!actual || !typesEqual(actual, expected, nodes)) {
              diagnostics.push({
                code: "QUERY_ENTITY_RESULT_INCOMPLETE",
                message: `Query ${node.id} does not fully select entity result field ${name}`,
                targetId: node.id,
              });
            }
          }
          for (const selection of node.selections) {
            if (!expectedFields.has(selection.name)) {
              diagnostics.push({
                code: "QUERY_RESULT_EXTRA_SELECTION",
                message: `Query ${node.id} selection ${selection.name} is absent from entity result ${result.entityId}`,
                targetId: node.id,
              });
            }
          }
        }
      }

      const allowedEntityIds = new Set(
        [...aliases.values()].map((alias) => alias.entityId),
      );
      const allowedFields = new Set(
        ir.edges
          .filter(
            (edge) =>
              edge.kind === "contains" && allowedEntityIds.has(edge.from),
          )
          .map((edge) => edge.to),
      );
      const selections = ir.edges.filter(
        (edge) => edge.kind === "selects" && edge.from === node.id,
      );
      for (const selection of selections) {
        if (!allowedFields.has(selection.to)) {
          diagnostics.push({
            code: "QUERY_FIELD_OUTSIDE_SOURCE",
            message: `Query ${node.id} selects a field outside its source and traversals: ${selection.to}`,
            targetId: selection.to,
          });
        }
      }

      const requirements = ir.edges.filter(
        (edge) => edge.kind === "requires" && edge.from === node.id,
      );
      if (new Set(requirements.map((edge) => edge.to)).size !== requirements.length) {
        diagnostics.push({
          code: "DUPLICATE_QUERY_REQUIREMENT",
          message: `Query ${node.id} requires the same capability more than once`,
          targetId: node.id,
        });
      }
      for (const requirement of requirements) {
        const grantingRoles = new Set(
          ir.edges
            .filter(
              (edge) => edge.kind === "grants" && edge.to === requirement.to,
            )
            .map((edge) => edge.from),
        );
        const policies = ir.edges
          .filter(
            (edge) => edge.kind === "authorizes" && edge.to === node.id,
          )
          .map((edge) => edge.from);
        const authorized = policies.some(
          (policyId) =>
            ir.edges.some(
              (edge) => edge.kind === "appliesTo" && edge.from === policyId,
            ) &&
            ir.edges.some(
              (edge) =>
                edge.kind === "requiresRole" &&
                edge.from === policyId &&
                grantingRoles.has(edge.to),
            ),
        );
        if (!authorized) {
          diagnostics.push({
            code: "UNAUTHORIZED_QUERY",
            message: `Query ${node.id} requires ${requirement.to} but has no policy and role authorization path`,
            targetId: node.id,
          });
        }
      }
    }

    if (node.kind === "mutation") {
      const writes = ir.edges.filter(
        (edge) => edge.kind === "writes" && edge.from === node.id,
      );
      if (node.operation === "update" && writes.length !== 1) {
        diagnostics.push({
          code: "INVALID_MUTATION_TARGET",
          message: `Mutation ${node.id} must write exactly one entity`,
          targetId: node.id,
        });
        continue;
      }

      const inputs = new Map(node.inputs.map((input) => [input.name, input]));
      if (inputs.size !== node.inputs.length) {
        diagnostics.push({
          code: "DUPLICATE_MUTATION_INPUT",
          message: `Mutation ${node.id} has duplicate input names`,
          targetId: node.id,
        });
      }
      if (node.operation === "update" && (!node.keyInput || !inputs.has(node.keyInput))) {
        diagnostics.push({
          code: "UNKNOWN_MUTATION_KEY_INPUT",
          message: `Mutation ${node.id} references unknown key input: ${node.keyInput}`,
          targetId: node.id,
        });
      }

      if (node.operation === "update") {
        const entityId = writes[0]!.to;
        const entityFields = new Set(
          ir.edges
            .filter(
              (edge) => edge.kind === "contains" && edge.from === entityId,
            )
            .map((edge) => edge.to),
        );
        const assignments = ir.edges.filter(
          (edge): edge is AssignmentEdge =>
            edge.kind === "assigns" && edge.from === node.id,
        );
        for (const assignment of assignments) {
          if (!entityFields.has(assignment.to)) {
            diagnostics.push({
              code: "MUTATION_FIELD_OUTSIDE_TARGET",
              message: `Mutation ${node.id} assigns a field outside ${entityId}: ${assignment.to}`,
              targetId: assignment.to,
            });
          }
          if (assignment.value.kind === "input") {
            const input = inputs.get(assignment.value.name);
            if (!input) {
              diagnostics.push({
                code: "UNKNOWN_ASSIGNMENT_INPUT",
                message: `Mutation ${node.id} references unknown input: ${assignment.value.name}`,
                targetId: node.id,
              });
              continue;
            }
            const field = nodes.get(assignment.to);
            if (
              field?.kind === "field" &&
              !typesEqual(field.valueType, input.valueType, nodes)
            ) {
              diagnostics.push({
                code: "ASSIGNMENT_TYPE_MISMATCH",
                message: `Cannot assign ${describeType(input.valueType)} input ${input.name} to ${describeType(field.valueType)} field ${field.id}`,
                targetId: field.id,
              });
            }
          }
        }
      } else {
        if (!node.transactional) {
          diagnostics.push({
            code: "NON_TRANSACTIONAL_STATEMENT_MUTATION",
            message: `Statement mutation ${node.id} must declare a transaction block`,
            targetId: node.id,
          });
        }
        if (node.statements.length === 0) {
          diagnostics.push({
            code: "EMPTY_MUTATION_STATEMENT_TREE",
            message: `Mutation ${node.id} must contain at least one statement`,
            targetId: node.id,
          });
        }

        const expectedWrites = new Set<string>();
        const expectedQueries = new Set<string>();
        const expectedCalls = new Set<string>();
        const expectedEvents = new Set<string>();
        const visitMutationDependencies = (statements: typeof node.statements): void => {
        for (const statement of statements) {
          if (statement.kind === "if") {
            visitMutationDependencies(statement.then);
            visitMutationDependencies(statement.otherwise);
            continue;
          }
          const operation = statement.kind === "let" ? statement.value : statement;
          if (
            operation.kind === "create" ||
            operation.kind === "update" ||
            operation.kind === "delete"
          ) {
            expectedWrites.add(operation.entityId);
          } else if (operation.kind === "query") {
            expectedQueries.add(operation.queryId);
          } else if (operation.kind === "invoke") {
            expectedCalls.add(`${operation.integrationId}:${operation.operation}`);
          }
          if (statement.kind === "emit") expectedEvents.add(statement.eventId);
        }
        };
        visitMutationDependencies(node.statements);
        for (const entityId of expectedWrites) {
          if (!writes.some((edge) => edge.to === entityId)) {
            diagnostics.push({
              code: "MISSING_MUTATION_WRITE_EDGE",
              message: `Mutation ${node.id} writes ${entityId} without a dependency edge`,
              targetId: node.id,
            });
          }
        }
        for (const queryId of expectedQueries) {
          if (
            !ir.edges.some(
              (edge) =>
                edge.kind === "queries" &&
                edge.from === node.id &&
                edge.to === queryId,
            )
          ) {
            diagnostics.push({
              code: "MISSING_MUTATION_QUERY_EDGE",
              message: `Mutation ${node.id} queries ${queryId} without a dependency edge`,
              targetId: node.id,
            });
          }
        }
        for (const call of expectedCalls) {
          const separator = call.indexOf(":");
          const integrationId = call.slice(0, separator);
          const operation = call.slice(separator + 1);
          if (
            !ir.edges.some(
              (edge) =>
                edge.kind === "calls" &&
                edge.from === node.id &&
                edge.to === integrationId &&
                edge.operation === operation,
            )
          ) {
            diagnostics.push({
              code: "MISSING_MUTATION_CALL_EDGE",
              message: `Mutation ${node.id} calls ${call} without a dependency edge`,
              targetId: node.id,
            });
          }
        }
        for (const eventId of expectedEvents) {
          if (
            !ir.edges.some(
              (edge) =>
                edge.kind === "emits" &&
                edge.from === node.id &&
                edge.to === eventId,
            )
          ) {
            diagnostics.push({
              code: "MISSING_MUTATION_EMIT_EDGE",
              message: `Mutation ${node.id} emits ${eventId} without a dependency edge`,
              targetId: node.id,
            });
          }
        }

        let scope = new Map<string, TypeExpression | "unknown">(
          node.inputs.map((input) => [input.name, input.valueType]),
        );
        // The caller is readable as `principal` only where one is guaranteed.
        const callerType = principalValueType(ir);
        if (callerType && operationHasCaller(node.id, ir)) scope.set("$principal", callerType);
        else if (callerType && mutationReadsPrincipal(node)) diagnostics.push({
          code: "MUTATION_PRINCIPAL_UNAVAILABLE",
          message: `Mutation ${node.id} reads principal but does not require a signed-in caller; give it a capability, policy or authorization`,
          targetId: node.id,
        });
        // `nullable` is set for an entity field that is not required: it holds
        // null like an optional<…> does.
        const compatible = (
          actual: MutationValueType,
          expected: TypeExpression,
          nullable = false,
        ): boolean => {
          if (actual === "unknown") return true;
          const resolvedExpected = resolveNamedType(expected, nodes);
          const acceptsNull = nullable || resolvedExpected?.kind === "optional";
          if (actual === null) return acceptsNull;
          if (!actual) return false;
          const inner = resolvedExpected?.kind === "optional" ? resolvedExpected.value : expected;
          const resolvedActual = resolveNamedType(actual, nodes);
          if (resolvedActual?.kind === "optional") return acceptsNull && typesEqual(resolvedActual.value, inner, nodes);
          return typesEqual(actual, inner, nodes);
        };
        const fieldsForEntity = (entityId: string) =>
          ir.edges
            .filter(
              (edge) => edge.kind === "contains" && edge.from === entityId,
            )
            .map((edge) => nodes.get(edge.to))
            .filter(
              (field): field is Extract<Node, { kind: "field" }> =>
                field?.kind === "field",
            );
        const authorizationOperation = ir.authorization.operations.find(
          (operation) => operation.operationId === node.id,
        );
        const serverAssignedFieldIds = new Set(
          authorizationOperation?.serverAssignments
            .map((assignment) =>
              ir.authorization.relationships.find(
                (relationship) => relationship.id === assignment.relationshipId,
              ),
            )
            .filter((relationship) => relationship?.resourceEntityId !== undefined)
            .map((relationship) => relationship!.fieldId) ?? [],
        );
        const validateFields = (
          entityId: string,
          fields: Array<{ name: string; value: QueryExpression }>,
          requireAll: boolean,
        ) => {
          const entity = nodes.get(entityId);
          if (entity?.kind !== "entity") {
            diagnostics.push({
              code: "UNKNOWN_MUTATION_ENTITY",
              message: `Mutation ${node.id} references unknown entity ${entityId}`,
              targetId: node.id,
            });
            return;
          }
          const declared = new Map(
            fieldsForEntity(entityId).map((field) => [field.name, field]),
          );
          const supplied = new Set<string>();
          for (const field of fields) {
            if (supplied.has(field.name)) {
              diagnostics.push({
                code: "DUPLICATE_MUTATION_FIELD",
                message: `Mutation ${node.id} supplies ${field.name} more than once`,
                targetId: node.id,
              });
            }
            supplied.add(field.name);
            const target = declared.get(field.name);
            if (!target) {
              diagnostics.push({
                code: "UNKNOWN_MUTATION_FIELD",
                message: `Mutation ${node.id} writes unknown field ${entity.name}.${field.name}`,
                targetId: node.id,
              });
              continue;
            }
            if (serverAssignedFieldIds.has(target.id)) {
              diagnostics.push({
                code: "CLIENT_ASSIGNMENT_TO_SERVER_FIELD",
                message: `Mutation ${node.id} cannot supply server-assigned field ${entity.name}.${field.name}`,
                targetId: node.id,
              });
              continue;
            }
            const authorityRelationship = ir.authorization.relationships.find(
              (relationship) => relationship.fieldId === target.id,
            );
            if (
              requireAll &&
              (authorityRelationship?.onCreate === "principal" ||
                authorityRelationship?.onCreate === "derived")
            ) {
              diagnostics.push({
                code: "CLIENT_ASSIGNMENT_TO_SERVER_FIELD",
                message: `Mutation ${node.id} cannot supply ${authorityRelationship.onCreate}-assigned field ${entity.name}.${field.name}`,
                targetId: node.id,
              });
              continue;
            }
            if (
              !requireAll &&
              authorityRelationship &&
              authorityRelationship.mutability !== "mutable" &&
              !authorizationOperation?.relationshipChanges.some(
                (change) =>
                  change.kind === "transfer" &&
                  change.relationshipId === authorityRelationship.id,
              )
            ) {
              diagnostics.push({
                code: "PROTECTED_RELATIONSHIP_MUTATION",
                message: `Mutation ${node.id} must use an explicit relationship operation to change ${authorityRelationship.mutability} relationship ${authorityRelationship.name}`,
                targetId: node.id,
              });
              continue;
            }
            const actual = inferMutationExpressionType(
              field.value,
              scope,
              node.id,
              nodes,
              ir,
              diagnostics,
            );
            if (!compatible(actual, target.valueType, !target.required)) {
              diagnostics.push({
                code: "MUTATION_FIELD_TYPE_MISMATCH",
                message: `Mutation ${node.id} value for ${entity.name}.${field.name} has the wrong type`,
                targetId: node.id,
              });
            }
          }
          if (requireAll) {
            for (const field of declared.values()) {
              if (
                field.required &&
                !supplied.has(field.name) &&
                !serverAssignedFieldIds.has(field.id)
              ) {
                diagnostics.push({
                  code: "MISSING_CREATE_FIELD",
                  message: `Mutation ${node.id} create ${entity.name} is missing ${field.name}`,
                  targetId: node.id,
                });
              }
            }
          }
        };
        const inferOperation = (
          operation:
            | QueryExpression
            | Extract<
                Extract<Node, { kind: "mutation" }>["statements"][number],
                { kind: "query" }
              >
            | Extract<
                Extract<Node, { kind: "mutation" }>["statements"][number],
                { kind: "create" }
              >
            | Extract<
                Extract<Node, { kind: "mutation" }>["statements"][number],
                { kind: "invoke" }
              >,
        ): MutationValueType => {
          if (operation.kind === "query") {
            const query = nodes.get(operation.queryId);
            if (!query || query.kind !== "query") {
              diagnostics.push({
                code: "UNKNOWN_MUTATION_QUERY",
                message: `Mutation ${node.id} calls unknown query ${operation.queryId}`,
                targetId: node.id,
              });
              return undefined;
            }
            if (operation.arguments.length !== query.parameters.length) {
              diagnostics.push({
                code: "MUTATION_QUERY_ARGUMENT_COUNT",
                message: `Mutation ${node.id} passes the wrong number of arguments to ${query.name}`,
                targetId: node.id,
              });
            }
            operation.arguments.forEach((argument, index) => {
              const expected = query.parameters[index]?.valueType;
              const actual = inferMutationExpressionType(
                argument,
                scope,
                node.id,
                nodes,
                ir,
                diagnostics,
              );
              if (expected && !compatible(actual, expected)) {
                diagnostics.push({
                  code: "MUTATION_QUERY_ARGUMENT_TYPE_MISMATCH",
                  message: `Mutation ${node.id} passes an invalid argument to ${query.name}`,
                  targetId: node.id,
                });
              }
            });
            if (!query.resultType) return "unknown";
            if (query.cardinality === "optionalOne") {
              return { kind: "optional", value: query.resultType };
            }
            if (query.cardinality === "many") {
              return { kind: "list", item: query.resultType };
            }
            return query.resultType;
          }
          if (operation.kind === "create") {
            validateFields(operation.entityId, operation.fields, true);
            return { kind: "reference", entityId: operation.entityId };
          }
          if (operation.kind === "invoke") {
            const integration = nodes.get(operation.integrationId);
            const signature = integration?.kind === "integration"
              ? integration.operations.find((candidate) => candidate.name === operation.operation)
              : undefined;
            if (
              !integration ||
              integration.kind !== "integration" ||
              !signature
            ) {
              diagnostics.push({
                code: "UNKNOWN_MUTATION_INTEGRATION_OPERATION",
                message: `Mutation ${node.id} invokes unknown integration operation ${operation.operation}`,
                targetId: node.id,
              });
            }
            const supplied = new Set<string>();
            for (const argument of operation.arguments) {
              const actual = inferMutationExpressionType(
                argument.value,
                scope,
                node.id,
                nodes,
                ir,
                diagnostics,
              );
              const expected = signature?.parameters.find((parameter) => parameter.name === argument.name);
              if (!signature?.legacy && (supplied.has(argument.name) || !expected || !compatible(actual, expected.valueType))) {
                diagnostics.push({ code: "INTEGRATION_ARGUMENT_MISMATCH", message: `Mutation ${node.id} supplies invalid argument ${argument.name} to ${operation.operation}`, targetId: node.id });
              }
              supplied.add(argument.name);
            }
            for (const parameter of signature?.legacy ? [] : signature?.parameters ?? []) {
              if (!supplied.has(parameter.name)) diagnostics.push({ code: "MISSING_INTEGRATION_ARGUMENT", message: `Mutation ${node.id} is missing argument ${parameter.name} for ${operation.operation}`, targetId: node.id });
            }
            return signature?.legacy ? "unknown" : signature?.resultType ?? "unknown";
          }
          return inferMutationExpressionType(
            operation,
            scope,
            node.id,
            nodes,
            ir,
            diagnostics,
          );
        };

        let returnType: MutationValueType = undefined;
        let returnCount = 0;
        const validateStatements = (
          statements: Extract<Node, { kind: "mutation" }>["statements"],
          nested = false,
        ): void => {
          const parentScope = scope;
          if (nested) scope = new Map(scope);
          statements.forEach((statement, index) => {
          if (statement.kind === "let") {
            if (scope.has(statement.name)) {
              diagnostics.push({
                code: "DUPLICATE_MUTATION_BINDING",
                message: `Mutation ${node.id} redeclares ${statement.name}`,
                targetId: node.id,
              });
            }
            const valueType = inferOperation(statement.value);
            if (valueType && valueType !== null) scope.set(statement.name, valueType);
          } else if (
            statement.kind === "query" ||
            statement.kind === "create" ||
            statement.kind === "invoke"
          ) {
            inferOperation(statement);
          } else if (statement.kind === "update") {
            const keyType = inferMutationExpressionType(
              statement.key,
              scope,
              node.id,
              nodes,
              ir,
              diagnostics,
            );
            if (
              keyType !== "unknown" &&
              keyType &&
              primitiveName(keyType, nodes, true) !== "string"
            ) {
              diagnostics.push({
                code: "INVALID_MUTATION_KEY_TYPE",
                message: `Mutation ${node.id} update key must be a string`,
                targetId: node.id,
              });
            }
            validateFields(statement.entityId, statement.fields, false);
          } else if (statement.kind === "delete") {
            inferMutationExpressionType(
              statement.key,
              scope,
              node.id,
              nodes,
              ir,
              diagnostics,
            );
          } else if (statement.kind === "assert") {
            const condition = inferMutationExpressionType(
              statement.condition,
              scope,
              node.id,
              nodes,
              ir,
              diagnostics,
            );
            if (
              condition !== "unknown" &&
              condition &&
              primitiveName(condition, nodes, true) !== "boolean"
            ) {
              diagnostics.push({
                code: "MUTATION_ASSERT_NOT_BOOLEAN",
                message: `Mutation ${node.id} assertion must be boolean`,
                targetId: node.id,
              });
            }
          } else if (statement.kind === "if") {
            const condition = inferMutationExpressionType(
              statement.condition,
              scope,
              node.id,
              nodes,
              ir,
              diagnostics,
            );
            if (
              condition !== "unknown" &&
              condition &&
              primitiveName(condition, nodes, true) !== "boolean"
            ) {
              diagnostics.push({
                code: "MUTATION_ASSERT_NOT_BOOLEAN",
                message: `Mutation ${node.id} if condition must be boolean`,
                targetId: node.id,
              });
            }
            validateStatements(statement.then, true);
            validateStatements(statement.otherwise, true);
          } else if (statement.kind === "emit") {
            const event = nodes.get(statement.eventId);
            if (!event || event.kind !== "event") return;
            const supplied = new Map(statement.fields.map((field) => [field.name, field]));
            for (const field of event.fields) {
              const value = supplied.get(field.name);
              if (!value && field.required) {
                diagnostics.push({
                  code: "MISSING_EVENT_PAYLOAD_FIELD",
                  message: `Emission of ${event.id} is missing required field: ${field.name}`,
                  targetId: node.id,
                });
              } else if (value) {
                const actual = inferMutationExpressionType(
                  value.value,
                  scope,
                  node.id,
                  nodes,
                  ir,
                  diagnostics,
                );
                if (!compatible(actual, field.valueType)) {
                  diagnostics.push({
                    code: "EVENT_PAYLOAD_TYPE_MISMATCH",
                    message: `Mutation ${node.id} emits the wrong type for ${field.name}`,
                    targetId: node.id,
                  });
                }
              }
            }
            for (const field of statement.fields) {
              if (!event.fields.some((candidate) => candidate.name === field.name)) {
                diagnostics.push({
                  code: "UNKNOWN_EVENT_PAYLOAD_FIELD",
                  message: `Emission of ${event.id} contains unknown field: ${field.name}`,
                  targetId: node.id,
                });
              }
            }
          } else if (statement.kind === "return") {
            returnCount += 1;
            returnType = inferMutationExpressionType(
              statement.value,
              scope,
              node.id,
              nodes,
              ir,
              diagnostics,
            );
            if (index !== statements.length - 1) {
              diagnostics.push({
                code: "NON_TERMINAL_MUTATION_RETURN",
                message: `Mutation ${node.id} return must be the final statement`,
                targetId: node.id,
              });
            }
          }
          });
          scope = parentScope;
        };
        validateStatements(node.statements);
        if (node.resultType) {
          if (returnCount !== 1) {
            diagnostics.push({
              code: "INVALID_MUTATION_RETURN_COUNT",
              message: `Mutation ${node.id} with a result type must return exactly once`,
              targetId: node.id,
            });
          } else if (!compatible(returnType, node.resultType)) {
            diagnostics.push({
              code: "MUTATION_RETURN_TYPE_MISMATCH",
              message: `Mutation ${node.id} return does not match its declared result type`,
              targetId: node.id,
            });
          }
        } else if (returnCount > 0) {
          diagnostics.push({
            code: "UNDECLARED_MUTATION_RESULT",
            message: `Mutation ${node.id} returns a value without a result type`,
            targetId: node.id,
          });
        }
      }

      const transactionMemberships = ir.edges.filter(
        (edge) => edge.kind === "includes" && edge.to === node.id,
      );
      if (transactionMemberships.length > 1) {
        diagnostics.push({
          code: "MULTIPLE_MUTATION_TRANSACTIONS",
          message: `Mutation ${node.id} cannot belong to more than one transaction`,
          targetId: node.id,
        });
      }
      if (node.operation === "statements" && transactionMemberships.length > 0) {
        diagnostics.push({
          code: "DUPLICATE_MUTATION_TRANSACTION_SCOPE",
          message: `Statement mutation ${node.id} cannot also belong to an external transaction`,
          targetId: node.id,
        });
      }

      const emissions = ir.edges.filter(
        (edge): edge is EmissionEdge =>
          edge.kind === "emits" && edge.from === node.id,
      );
      for (const emission of emissions) {
        const event = nodes.get(emission.to);
        if (!event || event.kind !== "event") continue;
        const eventFields = new Map(
          event.fields.map((field) => [field.name, field]),
        );
        for (const field of event.fields) {
          if (field.required && !(field.name in emission.payload)) {
            diagnostics.push({
              code: "MISSING_EVENT_PAYLOAD_FIELD",
              message: `Emission of ${event.id} is missing required field: ${field.name}`,
              targetId: node.id,
            });
          }
        }
        for (const [fieldName, expression] of Object.entries(
          emission.payload,
        )) {
          const field = eventFields.get(fieldName);
          if (!field) {
            diagnostics.push({
              code: "UNKNOWN_EVENT_PAYLOAD_FIELD",
              message: `Emission of ${event.id} contains unknown field: ${fieldName}`,
              targetId: node.id,
            });
            continue;
          }
          if (expression.kind === "input") {
            const input = inputs.get(expression.name);
            if (!input) {
              diagnostics.push({
                code: "UNKNOWN_EVENT_PAYLOAD_INPUT",
                message: `Emission of ${event.id} references unknown input: ${expression.name}`,
                targetId: node.id,
              });
            } else if (!typesEqual(input.valueType, field.valueType, nodes)) {
              diagnostics.push({
                code: "EVENT_PAYLOAD_TYPE_MISMATCH",
                message: `Cannot map ${describeType(input.valueType)} input ${input.name} to ${describeType(field.valueType)} event field ${field.name}`,
                targetId: node.id,
              });
            }
          }
        }
      }

      const requirements = ir.edges.filter(
        (edge) => edge.kind === "requires" && edge.from === node.id,
      );
      const mutationCapabilities = new Set(requirements.map((edge) => edge.to));
      for (const queryCall of ir.edges.filter(
        (edge) => edge.kind === "queries" && edge.from === node.id,
      )) {
        for (const queryRequirement of ir.edges.filter(
          (edge) => edge.kind === "requires" && edge.from === queryCall.to,
        )) {
          if (!mutationCapabilities.has(queryRequirement.to)) {
            diagnostics.push({
              code: "MUTATION_QUERY_CAPABILITY_LEAK",
              message: `Mutation ${node.id} calls protected query ${queryCall.to} without requiring ${queryRequirement.to}`,
              targetId: node.id,
            });
          }
        }
      }
      for (const requirement of requirements) {
        const grantingRoles = new Set(
          ir.edges
            .filter(
              (edge) =>
                edge.kind === "grants" && edge.to === requirement.to,
            )
            .map((edge) => edge.from),
        );
        const policies = ir.edges
          .filter(
            (edge) => edge.kind === "authorizes" && edge.to === node.id,
          )
          .map((edge) => edge.from);
        const hasAuthorizationPath = policies.some((policyId) => {
          const hasPrincipal = ir.edges.some(
            (edge) => edge.kind === "appliesTo" && edge.from === policyId,
          );
          const hasGrantingRole = ir.edges.some(
            (edge) =>
              edge.kind === "requiresRole" &&
              edge.from === policyId &&
              grantingRoles.has(edge.to),
          );
          return hasPrincipal && hasGrantingRole;
        });
        if (!hasAuthorizationPath) {
          diagnostics.push({
            code: "UNAUTHORIZED_MUTATION",
            message: `Mutation ${node.id} requires ${requirement.to} but has no policy and role authorization path`,
            targetId: node.id,
          });
        }
      }
    }

    if (node.kind === "action") {
      const invocations = ir.edges.filter(
        (edge) => edge.kind === "invokes" && edge.from === node.id,
      );
      if (invocations.length !== 1) {
        diagnostics.push({
          code: "INVALID_ACTION_INVOCATION",
          message: `Action ${node.id} must invoke exactly one mutation`,
          targetId: node.id,
        });
      }
      if (node.optimistic !== undefined) {
        const mutation = invocations.length === 1 ? nodes.get(invocations[0]!.to) : undefined;
        const state = nodes.get(node.optimistic.serverStateId);
        const queryEdge = state?.kind === "serverState"
          ? ir.edges.find((edge) => edge.kind === "binds" && edge.from === state.id)
          : undefined;
        const query = queryEdge ? nodes.get(queryEdge.to) : undefined;
        if (state?.kind !== "serverState" || query?.kind !== "query") diagnostics.push({
          code: "INVALID_OPTIMISTIC_TARGET",
          message: `Action ${node.id} optimistically hides from ${node.optimistic.serverStateId}, which is not a server state bound to a query`,
          targetId: node.id,
        });
        else if (!query.selections.some((selection) => selection.name === node.optimistic!.itemField)) diagnostics.push({
          code: "INVALID_OPTIMISTIC_TARGET",
          message: `Action ${node.id} matches ${state.name} items on ${node.optimistic.itemField}, which query ${query.name} does not select`,
          targetId: node.id,
        });
        if (mutation?.kind === "mutation" && !mutation.inputs.some((input) => input.name === node.optimistic!.inputName)) diagnostics.push({
          code: "INVALID_OPTIMISTIC_TARGET",
          message: `Action ${node.id} matches on input ${node.optimistic.inputName}, which mutation ${mutation.name} does not take`,
          targetId: node.id,
        });
      }
    }

    if (node.kind === "transaction") {
      const mutations = ir.edges.filter(
        (edge) => edge.kind === "includes" && edge.from === node.id,
      );
      if (mutations.length === 0) {
        diagnostics.push({
          code: "EMPTY_TRANSACTION",
          message: `Transaction ${node.id} must include at least one mutation`,
          targetId: node.id,
        });
      }
      const persistence = ir.edges.filter(
        (edge) => edge.kind === "uses" && edge.from === node.id,
      );
      if (persistence.length !== 1) {
        diagnostics.push({
          code: "INVALID_TRANSACTION_PERSISTENCE",
          message: `Transaction ${node.id} must use exactly one persistence boundary`,
          targetId: node.id,
        });
      }
    }

    if (node.kind === "event") {
      const fieldNames = new Set(node.fields.map((field) => field.name));
      if (fieldNames.size !== node.fields.length) {
        diagnostics.push({
          code: "DUPLICATE_EVENT_FIELD",
          message: `Event ${node.id} has duplicate field names`,
          targetId: node.id,
        });
      }
      const emissions = ir.edges.filter(
        (edge) => (edge.kind === "emits" ||
          (edge.kind === "webhookEvent" && nodes.get(edge.from)?.kind === "webhook" &&
            (nodes.get(edge.from) as Extract<Node, { kind: "webhook" }>).direction === "receives")) &&
          edge.to === node.id,
      );
      const agentEmission = ir.nodes.some((candidate) => candidate.kind === "agent" && candidate.emits.includes(node.id));
      if (emissions.length === 0 && !agentEmission) {
        diagnostics.push({
          code: "UNEMITTED_EVENT",
          message: `Event ${node.id} must be emitted by a mutation or inbound webhook`,
          targetId: node.id,
        });
      }
      const consumers = ir.edges.filter(
        (edge) =>
          (edge.kind === "handles" ||
            edge.kind === "subscribes" ||
            edge.kind === "triggeredBy" ||
            edge.kind === "refreshesSearchIndex" ||
            edge.kind === "refreshesVectorIndex" ||
            (edge.kind === "webhookEvent" && nodes.get(edge.from)?.kind === "webhook" &&
              (nodes.get(edge.from) as Extract<Node, { kind: "webhook" }>).direction === "sends")) &&
          edge.to === node.id,
      );
      const processConsumer = ir.nodes.some((candidate) => candidate.kind === "process" && candidate.transitions.some((transition) => transition.eventId === node.id));
      // An agent that runs on the event consumes it too.
      const agentConsumer = ir.nodes.some((candidate) => candidate.kind === "agent" && (candidate.triggerEventIds ?? []).includes(node.id));
      if (consumers.length === 0 && !processConsumer && !agentConsumer) {
        diagnostics.push({
          code: "UNHANDLED_EVENT",
          message: `Event ${node.id} must be consumed by an effect, subscription, workflow, outbound webhook, process, or agent`,
          targetId: node.id,
        });
      }
    }

    if (node.kind === "effect") {
      const events = ir.edges.filter(
        (edge) => edge.kind === "handles" && edge.from === node.id,
      );
      if (events.length !== 1) {
        diagnostics.push({
          code: "INVALID_EFFECT_EVENT",
          message: `Effect ${node.id} must handle exactly one event`,
          targetId: node.id,
        });
      }
    }

    if (node.kind === "workflow") {
      const triggers = ir.edges.filter(
        (edge) => edge.kind === "triggeredBy" && edge.from === node.id,
      );
      const schedulesForWorkflow = ir.edges.filter((edge) => edge.kind === "fires" && edge.to === node.id);
      if (triggers.length + schedulesForWorkflow.length !== 1) {
        diagnostics.push({
          code: "INVALID_WORKFLOW_TRIGGER",
          message: `Workflow ${node.id} must be triggered by exactly one event or schedule`,
          targetId: node.id,
        });
      }
      const steps = ir.edges.filter(
        (edge): edge is ScheduleEdge =>
          edge.kind === "schedules" && edge.from === node.id,
      );
      if (steps.length === 0) {
        diagnostics.push({
          code: "EMPTY_WORKFLOW",
          message: `Workflow ${node.id} must schedule at least one job`,
          targetId: node.id,
        });
      } else {
        const orders = steps.map((step) => step.order).sort((a, b) => a - b);
        const contiguous = orders.every((order, index) => order === index);
        if (!contiguous) {
          diagnostics.push({
            code: "INVALID_WORKFLOW_STEP_ORDER",
            message: `Workflow ${node.id} step order must be unique and contiguous from zero`,
            targetId: node.id,
          });
        }
      }
    }

    if (node.kind === "schedule") {
      const workflows = ir.edges.filter((edge) => edge.kind === "fires" && edge.from === node.id);
      if (workflows.length !== 1) diagnostics.push({ code: "INVALID_SCHEDULE_WORKFLOW", message: `Schedule ${node.id} must fire exactly one workflow`, targetId: node.id });
      try {
        validateScheduleTiming(node);
      } catch (error) {
        const message = (error as Error).message;
        if (message.startsWith("Invalid IANA time zone")) diagnostics.push({
          code: "INVALID_SCHEDULE_TIMEZONE", message: `Schedule ${node.id}: ${message}`, targetId: node.id,
        });
        else if (node.timing === "cron") diagnostics.push({
          code: "INVALID_CRON_EXPRESSION", message: `Schedule ${node.id}: ${message}`, targetId: node.id,
        });
        else diagnostics.push({
          code: "INVALID_INTERVAL_EXPRESSION", message: `Schedule ${node.id}: ${message}`, targetId: node.id,
        });
      }
    }

    if (node.kind === "job") {
      const workflows = ir.edges.filter(
        (edge) => edge.kind === "schedules" && edge.to === node.id,
      );
      if (workflows.length === 0) {
        diagnostics.push({
          code: "UNSCHEDULED_JOB",
          message: `Job ${node.id} must be scheduled by at least one workflow`,
          targetId: node.id,
        });
      }
    }

    if (node.kind === "integration") {
      const operationNames = new Set(node.operations.map((operation) => operation.name));
      if (operationNames.size !== node.operations.length) {
        diagnostics.push({
          code: "DUPLICATE_INTEGRATION_OPERATION",
          message: `Integration ${node.id} has duplicate operation names`,
          targetId: node.id,
        });
      }
      const calls = ir.edges.filter(
        (edge): edge is IntegrationCallEdge =>
          edge.kind === "calls" && edge.to === node.id,
      );
      if (calls.length === 0) {
        diagnostics.push({
          code: "UNUSED_INTEGRATION",
          message: `Integration ${node.id} must be called by at least one job or mutation`,
          targetId: node.id,
        });
      }
      for (const call of calls) {
        if (!operationNames.has(call.operation)) {
          diagnostics.push({
            code: "UNKNOWN_INTEGRATION_OPERATION",
            message: `Caller ${call.from} calls unknown operation ${call.operation} on ${node.id}`,
            targetId: call.from,
          });
        }
        const operation = node.operations.find((candidate) => candidate.name === call.operation);
        if (operation && !operation.legacy && nodes.get(call.from)?.kind === "job") {
          const supplied = new Set<string>();
          for (const argument of call.arguments ?? []) {
            const expected = operation.parameters.find((parameter) => parameter.name === argument.name);
            const actual = inferMutationExpressionType(argument.value, new Map(), call.from, nodes, ir, diagnostics);
            if (supplied.has(argument.name) || !expected || !actual || actual === "unknown" || actual === null || !typesEqual(actual, expected.valueType, nodes)) diagnostics.push({ code: "JOB_INTEGRATION_ARGUMENT_MISMATCH", message: `Job ${call.from} supplies invalid argument ${argument.name} to ${call.operation}`, targetId: call.from });
            supplied.add(argument.name);
          }
          for (const parameter of operation.parameters) if (!supplied.has(parameter.name)) diagnostics.push({ code: "MISSING_JOB_INTEGRATION_ARGUMENT", message: `Job ${call.from} is missing argument ${parameter.name} for ${call.operation}`, targetId: call.from });
        }
      }
      const bindings = ir.edges.filter(
        (edge) => edge.kind === "bindsIntegration" && edge.to === node.id,
      );
      if (bindings.length === 0) {
        diagnostics.push({
          code: "UNBOUND_INTEGRATION",
          message: `Integration ${node.id} must be bound by at least one deployment`,
          targetId: node.id,
        });
      }
    }

    if (node.kind === "deployment") {
      const bindings = ir.edges.filter(
        (edge): edge is IntegrationBindingEdge =>
          edge.kind === "bindsIntegration" && edge.from === node.id,
      );
      const blobBindings = ir.edges.filter(
        (edge) => edge.kind === "bindsBlobAdapter" && edge.from === node.id,
      );
      const cacheBindings = ir.edges.filter(
        (edge) => edge.kind === "bindsCacheAdapter" && edge.from === node.id,
      );
      const keyValueBindings = ir.edges.filter(
        (edge) => edge.kind === "bindsKeyValueAdapter" && edge.from === node.id,
      );
      const schedulerBindings = ir.edges.filter(
        (edge) => edge.kind === "bindsSchedulerAdapter" && edge.from === node.id,
      );
      const searchBindings = ir.edges.filter(
        (edge) => edge.kind === "bindsSearchAdapter" && edge.from === node.id,
      );
      const embeddingBindings = ir.edges.filter(
        (edge) => edge.kind === "bindsEmbeddingProvider" && edge.from === node.id,
      );
      const vectorBindings = ir.edges.filter(
        (edge) => edge.kind === "bindsVectorAdapter" && edge.from === node.id,
      );
      if (bindings.length === 0 && blobBindings.length === 0 && cacheBindings.length === 0 && keyValueBindings.length === 0 && schedulerBindings.length === 0 && searchBindings.length === 0 && embeddingBindings.length === 0 && vectorBindings.length === 0) {
        diagnostics.push({
          code: "EMPTY_DEPLOYMENT",
          message: `Deployment ${node.id} must bind at least one runtime adapter`,
          targetId: node.id,
        });
      }
      const integrations = new Set<string>();
      const configurationKeys = new Set<string>();
      for (const binding of bindings) {
        if (integrations.has(binding.to)) {
          diagnostics.push({
            code: "DUPLICATE_DEPLOYMENT_INTEGRATION",
            message: `Deployment ${node.id} binds integration ${binding.to} more than once`,
            targetId: node.id,
          });
        }
        if (configurationKeys.has(binding.configurationKey)) {
          diagnostics.push({
            code: "DUPLICATE_DEPLOYMENT_CONFIGURATION_KEY",
            message: `Deployment ${node.id} reuses configuration key ${binding.configurationKey}`,
            targetId: node.id,
          });
        }
        integrations.add(binding.to);
        configurationKeys.add(binding.configurationKey);
      }
      if (new Set(blobBindings.map((binding) => binding.to)).size !== blobBindings.length) {
        diagnostics.push({
          code: "DUPLICATE_DEPLOYMENT_BLOB_ADAPTER",
          message: `Deployment ${node.id} binds a blob adapter more than once`,
          targetId: node.id,
        });
      }
      if (new Set(cacheBindings.map((binding) => binding.to)).size !== cacheBindings.length) {
        diagnostics.push({
          code: "DUPLICATE_DEPLOYMENT_CACHE_ADAPTER",
          message: `Deployment ${node.id} binds a cache adapter more than once`,
          targetId: node.id,
        });
      }
      if (new Set(keyValueBindings.map((binding) => binding.to)).size !== keyValueBindings.length) {
        diagnostics.push({
          code: "DUPLICATE_DEPLOYMENT_KEY_VALUE_ADAPTER",
          message: `Deployment ${node.id} binds a key-value adapter more than once`,
          targetId: node.id,
        });
      }
      if (schedulerBindings.length > 1) {
        diagnostics.push({
          code: "MULTIPLE_DEPLOYMENT_SCHEDULER_ADAPTERS",
          message: `Deployment ${node.id} binds more than one scheduler adapter`,
          targetId: node.id,
        });
      }
      if (new Set(searchBindings.map((binding) => binding.to)).size !== searchBindings.length) {
        diagnostics.push({
          code: "DUPLICATE_DEPLOYMENT_SEARCH_ADAPTER",
          message: `Deployment ${node.id} binds a search adapter more than once`,
          targetId: node.id,
        });
      }
    }

    if (node.kind === "blobAdapter") {
      const stores = ir.edges.filter(
        (edge) => edge.kind === "adaptsBlobStore" && edge.from === node.id,
      );
      if (stores.length !== 1) {
        diagnostics.push({
          code: "INVALID_BLOB_ADAPTER_STORE",
          message: `Blob adapter ${node.id} must adapt exactly one blob store`,
          targetId: node.id,
        });
      }
      // Each protocol needs its own configuration and no other's.
      const s3Keys = [node.regionConfigurationKey, node.bucketConfigurationKey, node.accessKeyConfigurationKey, node.secretKeyConfigurationKey];
      const misconfigured = node.protocol === "s3"
        ? s3Keys.some((key) => !key) || node.forcePathStyle === undefined || node.directoryConfigurationKey !== undefined
        : !node.directoryConfigurationKey || s3Keys.some(Boolean) || node.endpointConfigurationKey !== undefined;
      if (misconfigured) diagnostics.push({
        code: "INVALID_BLOB_ADAPTER_CONFIGURATION",
        message: `Blob adapter ${node.id} ${node.protocol === "s3" ? "needs region, bucket, accessKey, secretKey and pathStyle" : "needs a directory and no S3 settings"}`,
        targetId: node.id,
      });
      const keys = [
        node.endpointConfigurationKey,
        node.regionConfigurationKey,
        node.bucketConfigurationKey,
        node.accessKeyConfigurationKey,
        node.secretKeyConfigurationKey,
        node.directoryConfigurationKey,
      ].filter((key): key is string => Boolean(key));
      if (new Set(keys).size !== keys.length) {
        diagnostics.push({
          code: "DUPLICATE_BLOB_ADAPTER_CONFIGURATION_KEY",
          message: `Blob adapter ${node.id} must use distinct configuration keys`,
          targetId: node.id,
        });
      }
      if (!ir.edges.some(
        (edge) => edge.kind === "bindsBlobAdapter" && edge.to === node.id,
      )) {
        diagnostics.push({
          code: "UNBOUND_BLOB_ADAPTER",
          message: `Blob adapter ${node.id} must be bound by at least one deployment`,
          targetId: node.id,
        });
      }
    }

    if (node.kind === "cacheAdapter") {
      const caches = ir.edges.filter(
        (edge) => edge.kind === "adaptsQueryCache" && edge.from === node.id,
      );
      if (caches.length !== 1) diagnostics.push({
        code: "INVALID_CACHE_ADAPTER_CACHE",
        message: `Cache adapter ${node.id} must adapt exactly one query cache`,
        targetId: node.id,
      });
      if (!ir.edges.some(
        (edge) => edge.kind === "bindsCacheAdapter" && edge.to === node.id,
      )) diagnostics.push({
        code: "UNBOUND_CACHE_ADAPTER",
        message: `Cache adapter ${node.id} must be bound by at least one deployment`,
        targetId: node.id,
      });
    }

    if (node.kind === "keyValueAdapter") {
      const stores = ir.edges.filter(
        (edge) => edge.kind === "adaptsKeyValueStore" && edge.from === node.id,
      );
      if (stores.length !== 1) diagnostics.push({
        code: "INVALID_KEY_VALUE_ADAPTER_STORE",
        message: `Key-value adapter ${node.id} must adapt exactly one store`,
        targetId: node.id,
      });
      if (!ir.edges.some(
        (edge) => edge.kind === "bindsKeyValueAdapter" && edge.to === node.id,
      )) diagnostics.push({
        code: "UNBOUND_KEY_VALUE_ADAPTER",
        message: `Key-value adapter ${node.id} must be bound by at least one deployment`,
        targetId: node.id,
      });
    }

    if (node.kind === "schedulerAdapter" && !ir.edges.some(
      (edge) => edge.kind === "bindsSchedulerAdapter" && edge.to === node.id,
    )) diagnostics.push({
      code: "UNBOUND_SCHEDULER_ADAPTER",
      message: `Scheduler adapter ${node.id} must be bound by at least one deployment`,
      targetId: node.id,
    });

    if (node.kind === "searchAdapter") {
      const indexes = ir.edges.filter(
        (edge) => edge.kind === "adaptsSearchIndex" && edge.from === node.id,
      );
      if (indexes.length !== 1) diagnostics.push({
        code: "INVALID_SEARCH_ADAPTER_INDEX",
        message: `Search adapter ${node.id} must adapt exactly one search index`,
        targetId: node.id,
      });
      if (!ir.edges.some(
        (edge) => edge.kind === "bindsSearchAdapter" && edge.to === node.id,
      )) diagnostics.push({
        code: "UNBOUND_SEARCH_ADAPTER",
        message: `Search adapter ${node.id} must be bound by at least one deployment`,
        targetId: node.id,
      });
      const keys = [
        node.urlConfigurationKey,
        node.usernameConfigurationKey,
        node.passwordConfigurationKey,
      ].filter((key): key is string => Boolean(key));
      if (new Set(keys).size !== keys.length) diagnostics.push({
        code: "DUPLICATE_SEARCH_ADAPTER_CONFIGURATION_KEY",
        message: `Search adapter ${node.id} must use distinct configuration keys`,
        targetId: node.id,
      });
      if (node.authentication === "basic" &&
        (!node.usernameConfigurationKey || !node.passwordConfigurationKey)) diagnostics.push({
        code: "INCOMPLETE_SEARCH_ADAPTER_AUTHENTICATION",
        message: `Search adapter ${node.id} requires username and password configuration keys`,
        targetId: node.id,
      });
    }

    if (node.kind === "rateLimit") {
      const targets = ir.edges.filter(
        (edge) => edge.kind === "limits" && edge.from === node.id,
      );
      const stores = ir.edges.filter(
        (edge) => edge.kind === "usesKeyValueStore" && edge.from === node.id,
      );
      if (targets.length !== 1 || stores.length !== 1) diagnostics.push({
        code: "INVALID_RATE_LIMIT_BINDING",
        message: `Rate limit ${node.id} must bind exactly one target and key-value store`,
        targetId: node.id,
      });
      const store = stores[0] ? nodes.get(stores[0].to) : undefined;
      if (store?.kind === "keyValueStore" && !store.namespaces.includes(node.namespace)) {
        diagnostics.push({
          code: "UNKNOWN_RATE_LIMIT_NAMESPACE",
          message: `Rate limit ${node.id} uses undeclared namespace ${node.namespace}`,
          targetId: node.id,
        });
      }
      const target = targets[0] ? nodes.get(targets[0].to) : undefined;
      if (node.key === "principal" && target) {
        const protectedOperation = (operationId: string): boolean =>
          ir.edges.some((edge) => edge.kind === "requires" && edge.from === operationId) ||
          ir.authorization.operations.some((operation) => operation.operationId === operationId);
        const principalAvailable = target.kind === "query"
          ? protectedOperation(target.id)
          : target.kind === "action"
            ? ir.edges.some((edge) =>
                edge.kind === "invokes" && edge.from === target.id && protectedOperation(edge.to)
              )
            : false;
        if (!principalAvailable) diagnostics.push({
          code: "RATE_LIMIT_PRINCIPAL_UNAVAILABLE",
          message: `Rate limit ${node.id} uses a principal key on an unauthenticated target`,
          targetId: node.id,
        });
      }
    }

    if (node.kind === "embeddingProvider") {
      const indexes = ir.edges.filter((edge) => edge.kind === "embedsVectorIndex" && edge.from === node.id);
      if (indexes.length !== 1) diagnostics.push({
        code: "INVALID_EMBEDDING_PROVIDER_INDEX",
        message: `Embedding provider ${node.id} must serve exactly one vector index`, targetId: node.id,
      });
      const index = indexes[0] ? nodes.get(indexes[0].to) : undefined;
      if (index?.kind === "vectorIndex" && index.dimensions !== node.dimensions) diagnostics.push({
        code: "EMBEDDING_DIMENSION_MISMATCH",
        message: `Embedding provider ${node.id} dimensions do not match ${index.id}`, targetId: node.id,
      });
      if (!ir.edges.some((edge) => edge.kind === "bindsEmbeddingProvider" && edge.to === node.id)) diagnostics.push({
        code: "UNBOUND_EMBEDDING_PROVIDER",
        message: `Embedding provider ${node.id} must be bound by at least one deployment`, targetId: node.id,
      });
      if (node.protocol !== "local" && !node.urlConfigurationKey) diagnostics.push({
        code: "MISSING_EMBEDDING_PROVIDER_URL",
        message: `Embedding provider ${node.id} requires a URL`, targetId: node.id,
      });
      if (node.authentication === "apiKey" && !node.apiKeyConfigurationKey) diagnostics.push({
        code: "MISSING_EMBEDDING_PROVIDER_KEY",
        message: `Embedding provider ${node.id} requires an API key`, targetId: node.id,
      });
    }

    if (node.kind === "vectorAdapter") {
      const indexes = ir.edges.filter((edge) => edge.kind === "adaptsVectorIndex" && edge.from === node.id);
      if (indexes.length !== 1) diagnostics.push({
        code: "INVALID_VECTOR_ADAPTER_INDEX",
        message: `Vector adapter ${node.id} must adapt exactly one vector index`, targetId: node.id,
      });
      if (!ir.edges.some((edge) => edge.kind === "bindsVectorAdapter" && edge.to === node.id)) diagnostics.push({
        code: "UNBOUND_VECTOR_ADAPTER",
        message: `Vector adapter ${node.id} must be bound by at least one deployment`, targetId: node.id,
      });
      if (node.authentication === "apiKey" && !node.apiKeyConfigurationKey) diagnostics.push({
        code: "MISSING_VECTOR_ADAPTER_KEY",
        message: `Vector adapter ${node.id} requires an API key`, targetId: node.id,
      });
    }

    if (node.kind === "idempotencyPolicy") {
      const targets = ir.edges.filter(
        (edge) => edge.kind === "governsIdempotency" && edge.from === node.id,
      );
      const stores = ir.edges.filter(
        (edge) => edge.kind === "usesKeyValueStore" && edge.from === node.id,
      );
      if (targets.length !== 1 || stores.length !== 1) diagnostics.push({
        code: "INVALID_IDEMPOTENCY_POLICY_BINDING",
        message: `Idempotency policy ${node.id} must bind exactly one target and key-value store`,
        targetId: node.id,
      });
      const store = stores[0] ? nodes.get(stores[0].to) : undefined;
      if (store?.kind === "keyValueStore" && !store.namespaces.includes(node.namespace)) {
        diagnostics.push({
          code: "UNKNOWN_IDEMPOTENCY_NAMESPACE",
          message: `Idempotency policy ${node.id} uses undeclared namespace ${node.namespace}`,
          targetId: node.id,
        });
      }
      const target = targets[0];
      if (target) {
        const policiesForTarget = ir.edges.filter(
          (edge) => edge.kind === "governsIdempotency" && edge.to === target.to,
        );
        if (policiesForTarget.length > 1 && policiesForTarget[0]?.from === node.id) {
          diagnostics.push({
            code: "MULTIPLE_IDEMPOTENCY_POLICIES",
            message: `Runtime target ${target.to} has multiple idempotency policies`,
            targetId: target.to,
          });
        }
      }
    }

    if (node.kind === "webhook") {
      const events = ir.edges.filter(
        (edge) => edge.kind === "webhookEvent" && edge.from === node.id,
      );
      if (events.length === 0) diagnostics.push({
        code: "WEBHOOK_WITHOUT_EVENTS",
        message: `Webhook ${node.id} must bind at least one event`,
        targetId: node.id,
      });
      const stores = ir.edges.filter(
        (edge) => edge.kind === "usesKeyValueStore" && edge.from === node.id,
      );
      if (node.direction === "sends") {
        if (!node.endpointConfigurationKey || node.retries === undefined ||
          !node.backoff || !node.timeoutSeconds || node.deadLetter === undefined ||
          stores.length !== 0) diagnostics.push({
          code: "INVALID_OUTBOUND_WEBHOOK",
          message: `Outbound webhook ${node.id} has incomplete or invalid delivery policy`,
          targetId: node.id,
        });
      } else {
        if (!node.replayWindowSeconds || !node.replayNamespace || stores.length !== 1) {
          diagnostics.push({
            code: "INVALID_INBOUND_WEBHOOK",
            message: `Inbound webhook ${node.id} must bind replay policy and exactly one key-value store`,
            targetId: node.id,
          });
        }
        const store = stores[0] ? nodes.get(stores[0].to) : undefined;
        if (store?.kind === "keyValueStore" && node.replayNamespace &&
          !store.namespaces.includes(node.replayNamespace)) diagnostics.push({
          code: "UNKNOWN_WEBHOOK_REPLAY_NAMESPACE",
          message: `Webhook ${node.id} uses undeclared namespace ${node.replayNamespace}`,
          targetId: node.id,
        });
      }
    }

    if (node.kind === "audit") {
      const targets = ir.edges.filter(
        (edge) => edge.kind === "audits" && edge.from === node.id,
      );
      if (targets.length === 0) diagnostics.push({
        code: "AUDIT_WITHOUT_MUTATIONS",
        message: `Audit ${node.id} must bind at least one mutation`,
        targetId: node.id,
      });
      for (const target of targets) {
        const mutation = nodes.get(target.to);
        if (mutation?.kind !== "mutation") continue;
        const protectedMutation = ir.edges.some(
          (edge) => edge.kind === "requires" && edge.from === mutation.id,
        ) || ir.authorization.operations.some(
          (operation) => operation.operationId === mutation.id,
        );
        if (!protectedMutation) diagnostics.push({
          code: "AUDIT_PRINCIPAL_UNAVAILABLE",
          message: `Audit ${node.id} requires principal context but mutation ${mutation.id} is not authorized`,
          targetId: mutation.id,
        });
        const transactional = mutation.transactional || ir.edges.some(
          (edge) => edge.kind === "includes" && edge.to === mutation.id,
        );
        if (!transactional) diagnostics.push({
          code: "AUDIT_REQUIRES_TRANSACTION",
          message: `Audited mutation ${mutation.id} must execute in a persistence transaction`,
          targetId: mutation.id,
        });
        const inputNames = new Set(mutation.inputs.map((input) => input.name));
        if (!inputNames.has(node.subjectInput)) diagnostics.push({
          code: "UNKNOWN_AUDIT_SUBJECT_INPUT",
          message: `Audit ${node.id} subject input ${node.subjectInput} is not declared by ${mutation.id}`,
          targetId: node.id,
        });
        for (const input of node.redactInputs) {
          if (!inputNames.has(input)) diagnostics.push({
            code: "UNKNOWN_AUDIT_REDACTION_INPUT",
            message: `Audit ${node.id} redacts undeclared input ${input} on ${mutation.id}`,
            targetId: node.id,
          });
        }
        const policies = ir.edges.filter(
          (edge) => edge.kind === "audits" && edge.to === mutation.id,
        );
        if (policies.length > 1 && policies[0]?.from === node.id) diagnostics.push({
          code: "MULTIPLE_AUDIT_POLICIES",
          message: `Mutation ${mutation.id} has multiple audit policies`,
          targetId: mutation.id,
        });
      }
    }

    if (node.kind === "searchIndex") {
      const sources = ir.edges.filter(
        (edge) => edge.kind === "indexesEntity" && edge.from === node.id,
      );
      if (sources.length !== 1) diagnostics.push({
        code: "INVALID_SEARCH_INDEX_SOURCE",
        message: `Search index ${node.id} must project exactly one entity`,
        targetId: node.id,
      });
      const source = sources[0] ? nodes.get(sources[0].to) : undefined;
      const sourceFields = source?.kind === "entity"
        ? new Map(ir.edges
            .filter((edge) => edge.kind === "contains" && edge.from === source.id)
            .flatMap((edge) => {
              const field = nodes.get(edge.to);
              return field?.kind === "field" ? [[field.name, field] as const] : [];
            }))
        : new Map();
      if (!node.fields.some((field) => field.capabilities.includes("searchable"))) {
        diagnostics.push({
          code: "SEARCH_INDEX_WITHOUT_SEARCHABLE_FIELD",
          message: `Search index ${node.id} must expose at least one searchable field`,
          targetId: node.id,
        });
      }
      for (const projected of node.fields) {
        const field = sourceFields.get(projected.name);
        const primitive = projected.name === "id"
          ? "string"
          : field ? primitiveName(field.valueType, nodes) : undefined;
        if (projected.capabilities.includes("searchable") && primitive !== "string") {
          diagnostics.push({
            code: "NON_STRING_SEARCHABLE_FIELD",
            message: `Searchable field ${projected.name} on ${node.id} must resolve to string`,
            targetId: node.id,
          });
        }
        if ((projected.capabilities.includes("filterable") ||
          projected.capabilities.includes("sortable")) && !primitive) {
          diagnostics.push({
            code: "NON_SCALAR_SEARCH_FIELD",
            message: `Filterable or sortable field ${projected.name} on ${node.id} must be scalar`,
            targetId: node.id,
          });
        }
      }
      for (const refresh of ir.edges.filter(
        (edge) => edge.kind === "refreshesSearchIndex" && edge.from === node.id,
      )) {
        const event = nodes.get(refresh.to);
        if (event?.kind === "event" &&
          !event.fields.some((field) => field.name === node.documentId)) {
          diagnostics.push({
            code: "SEARCH_REFRESH_EVENT_WITHOUT_DOCUMENT_ID",
            message: `Refresh event ${event.id} must carry document ID field ${node.documentId}`,
            targetId: node.id,
          });
        }
      }
    }

    if (node.kind === "vectorIndex") {
      const sources = ir.edges.filter((edge) => edge.kind === "indexesVectorEntity" && edge.from === node.id);
      if (sources.length !== 1) diagnostics.push({
        code: "INVALID_VECTOR_INDEX_SOURCE",
        message: `Vector index ${node.id} must project exactly one entity`, targetId: node.id,
      });
      if (new Set(node.inputFields).size !== node.inputFields.length ||
        new Set(node.metadataFields).size !== node.metadataFields.length) diagnostics.push({
        code: "DUPLICATE_VECTOR_INDEX_FIELD",
        message: `Vector index ${node.id} fields must be distinct`, targetId: node.id,
      });
      for (const refresh of ir.edges.filter(
        (edge) => edge.kind === "refreshesVectorIndex" && edge.from === node.id,
      )) {
        const event = nodes.get(refresh.to);
        if (event?.kind === "event" && !event.fields.some((field) => field.name === node.documentId)) {
          diagnostics.push({
            code: "VECTOR_REFRESH_EVENT_WITHOUT_DOCUMENT_ID",
            message: `Refresh event ${event.id} must carry document ID field ${node.documentId}`,
            targetId: node.id,
          });
        }
      }
    }

    if (node.kind === "subscription") {
      const events = ir.edges.filter(
        (edge) => edge.kind === "subscribes" && edge.from === node.id,
      );
      if (events.length !== 1) {
        diagnostics.push({
          code: "INVALID_SUBSCRIPTION_EVENT",
          message: `Subscription ${node.id} must subscribe to exactly one event`,
          targetId: node.id,
        });
      }
      const states = ir.edges.filter(
        (edge) => edge.kind === "refreshes" && edge.from === node.id,
      );
      if (states.length === 0) {
        diagnostics.push({
          code: "UNUSED_SUBSCRIPTION",
          message: `Subscription ${node.id} must refresh at least one server state`,
          targetId: node.id,
        });
      }
    }

    if (node.kind === "serverState") {
      const queries = ir.edges.filter(
        (edge) => edge.kind === "binds" && edge.from === node.id,
      );
      if (queries.length !== 1) {
        diagnostics.push({
          code: "INVALID_SERVER_STATE_QUERY",
          message: `Server state ${node.id} must bind exactly one query`,
          targetId: node.id,
        });
      }
      const refreshes = ir.edges.filter(
        (edge) => edge.kind === "refreshes" && edge.to === node.id,
      );
      if (refreshes.length === 0) {
        diagnostics.push({
          code: "SERVER_STATE_WITHOUT_REFRESH",
          message: `Server state ${node.id} must be refreshed by at least one subscription`,
          targetId: node.id,
        });
      }
    }

    if (node.kind === "persistence") {
      const entities = ir.edges.filter(
        (edge) => edge.kind === "stores" && edge.from === node.id,
      );
      if (entities.length === 0) {
        diagnostics.push({
          code: "EMPTY_PERSISTENCE",
          message: `Persistence ${node.id} must store at least one entity`,
          targetId: node.id,
        });
      }
    }

    if (node.kind === "component") {
      const propNames = new Set(node.props.map((prop) => prop.name));
      if (propNames.size !== node.props.length) {
        diagnostics.push({
          code: "DUPLICATE_COMPONENT_PROP",
          message: `Component ${node.id} has duplicate prop names`,
          targetId: node.id,
        });
      }
      if (new Set(node.slots).size !== node.slots.length) {
        diagnostics.push({
          code: "DUPLICATE_COMPONENT_SLOT",
          message: `Component ${node.id} has duplicate slot names`,
          targetId: node.id,
        });
      }
      if (new Set(node.variants).size !== node.variants.length) {
        diagnostics.push({
          code: "DUPLICATE_COMPONENT_VARIANT",
          message: `Component ${node.id} has duplicate variant names`,
          targetId: node.id,
        });
      }
      if (node.renderTree.length === 0 && node.componentType !== "button") {
        diagnostics.push({
          code: "EMPTY_COMPONENT_RENDER_TREE",
          message: `Component ${node.id} must define a render tree`,
          targetId: node.id,
        });
      }

      validateRenderTree(node.renderTree, node, nodes, ir, diagnostics);

      const renderedSlots = new Set<string>();
      const renderedComponents = new Set<string>();
      const handledActions = new Set<string>();
      walkRenderTree(node.renderTree, (renderNode) => {
        if (renderNode.kind === "slot") {
          if (!node.slots.includes(renderNode.name)) {
            diagnostics.push({
              code: "UNDECLARED_COMPONENT_SLOT",
              message: `Component ${node.id} renders undeclared slot ${renderNode.name}`,
              targetId: node.id,
            });
          }
          if (renderedSlots.has(renderNode.name)) {
            diagnostics.push({
              code: "DUPLICATE_RENDERED_SLOT",
              message: `Component ${node.id} renders slot ${renderNode.name} more than once`,
              targetId: node.id,
            });
          }
          renderedSlots.add(renderNode.name);
        } else if (renderNode.kind === "componentInstance") {
          renderedComponents.add(renderNode.componentId);
          if (renderNode.componentId === node.id) {
            diagnostics.push({
              code: "RECURSIVE_COMPONENT_RENDER",
              message: `Component ${node.id} cannot directly render itself`,
              targetId: node.id,
            });
          }
        } else if (
          renderNode.kind === "button" &&
          renderNode.handler.kind === "dispatch"
        ) {
          handledActions.add(renderNode.handler.actionId);
        }
      });
      for (const slot of node.slots) {
        if (!renderedSlots.has(slot)) {
          diagnostics.push({
            code: "UNRENDERED_COMPONENT_SLOT",
            message: `Component ${node.id} declares slot ${slot} but does not render it`,
            targetId: node.id,
          });
        }
      }
      for (const eventId of node.emittedEventIds) {
        if (nodes.get(eventId)?.kind !== "event") {
          diagnostics.push({
            code: "UNKNOWN_COMPONENT_EVENT",
            message: `Component ${node.id} declares unknown emitted event ${eventId}`,
            targetId: node.id,
          });
        }
      }

      const dispatches = ir.edges.filter(
        (edge) => edge.kind === "dispatches" && edge.from === node.id,
      );
      if (node.componentType === "button") {
        if (dispatches.length !== 1) {
          diagnostics.push({
            code: "INVALID_COMPONENT_DISPATCH",
            message: `Legacy button component ${node.id} must dispatch exactly one action`,
            targetId: node.id,
          });
        }
      } else {
        for (const actionId of handledActions) {
          if (!dispatches.some((edge) => edge.to === actionId)) {
            diagnostics.push({
              code: "MISSING_COMPONENT_DISPATCH_EDGE",
              message: `Component ${node.id} handles action ${actionId} without a dispatch edge`,
              targetId: node.id,
            });
          }
        }
        const renderEdges = ir.edges.filter(
          (edge) => edge.kind === "renders" && edge.from === node.id,
        );
        for (const componentId of renderedComponents) {
          if (!renderEdges.some((edge) => edge.to === componentId)) {
            diagnostics.push({
              code: "MISSING_COMPONENT_RENDER_EDGE",
              message: `Component ${node.id} instantiates ${componentId} without a render edge`,
              targetId: node.id,
            });
          }
        }
      }
    }

    if (node.kind === "localState") {
      const fieldNames = new Set(node.fields.map((field) => field.name));
      if (fieldNames.size !== node.fields.length) {
        diagnostics.push({
          code: "DUPLICATE_LOCAL_STATE_FIELD",
          message: `Local state ${node.id} has duplicate field names`,
          targetId: node.id,
        });
      }
      const owners = ir.edges.filter(
        (edge) => edge.kind === "ownedBy" && edge.from === node.id,
      );
      if (owners.length !== 1) {
        diagnostics.push({
          code: "INVALID_LOCAL_STATE_OWNER",
          message: `Local state ${node.id} must be owned by exactly one component`,
          targetId: node.id,
        });
      }
      const derivations = ir.edges.filter(
        (edge) => edge.kind === "derivesFrom" && edge.to === node.id,
      );
      if (derivations.length === 0) {
        diagnostics.push({
          code: "UNUSED_LOCAL_STATE",
          message: `Local state ${node.id} must feed at least one derived state`,
          targetId: node.id,
        });
      }
    }

    if (node.kind === "derivedState") {
      const sources = ir.edges.filter(
        (edge): edge is DerivationEdge =>
          edge.kind === "derivesFrom" && edge.from === node.id,
      );
      if (sources.length !== 1) {
        diagnostics.push({
          code: "INVALID_DERIVED_STATE_SOURCE",
          message: `Derived state ${node.id} must have exactly one local-state source`,
          targetId: node.id,
        });
      }
      const consumers = ir.edges.filter(
        (edge) => edge.kind === "exposesTo" && edge.from === node.id,
      );
      if (consumers.length === 0) {
        diagnostics.push({
          code: "UNEXPOSED_DERIVED_STATE",
          message: `Derived state ${node.id} must be exposed to at least one component`,
          targetId: node.id,
        });
      }
      if (sources.length === 1) {
        const source = nodes.get(sources[0]!.to);
        if (source?.kind === "localState") {
          const field = sources[0]!.field === "*" ? undefined : source.fields.find(
            (candidate) => candidate.name === sources[0]!.field,
          );
          if (sources[0]!.field !== "*" && !field) {
            diagnostics.push({
              code: "UNKNOWN_DERIVED_STATE_FIELD",
              message: `Derived state ${node.id} references unknown field ${sources[0]!.field}`,
              targetId: node.id,
            });
          } else if (field && primitiveName(field.valueType, nodes) !== "boolean") {
            diagnostics.push({
              code: "INVALID_DERIVED_STATE_TYPE",
              message: `Operator not requires a boolean field, received ${describeType(field.valueType)}`,
              targetId: node.id,
            });
          }
          if (sources[0]!.field === "*") {
            const scope = new Map<string, TypeExpression>([["state", { kind: "object", fields: source.fields }]]);
            const actual = inferInterfaceExpressionType(node.expression, scope, node.id, nodes, ir, diagnostics);
            if (actual && actual !== "unknown" && !typesEqual(actual, node.valueType, nodes)) diagnostics.push({ code: "INVALID_DERIVED_STATE_RESULT", message: `Derived state ${node.id} expression does not match ${describeType(node.valueType)}`, targetId: node.id });
          }
          const owner = ir.edges.find(
            (edge) => edge.kind === "ownedBy" && edge.from === source.id,
          );
          for (const consumer of consumers) {
            if (!owner || consumer.to !== owner.to) {
              diagnostics.push({
                code: "DERIVED_STATE_SCOPE_LEAK",
                message: `Derived state ${node.id} can only be exposed to its local-state owner`,
                targetId: node.id,
              });
            }
          }
        }
      }
    }

    if (node.kind === "layout") {
      const regionNames = new Set(node.regions);
      if (regionNames.size !== node.regions.length) {
        diagnostics.push({
          code: "DUPLICATE_LAYOUT_REGION",
          message: `Layout ${node.id} has duplicate region names`,
          targetId: node.id,
        });
      }
      const placements = ir.edges.filter(
        (edge): edge is PlacementEdge =>
          edge.kind === "places" && edge.from === node.id,
      );
      if (placements.length === 0) {
        diagnostics.push({
          code: "EMPTY_LAYOUT",
          message: `Layout ${node.id} must place at least one view`,
          targetId: node.id,
        });
      }
      const placedViews = new Set<string>();
      for (const placement of placements) {
        if (!regionNames.has(placement.region)) {
          diagnostics.push({
            code: "UNKNOWN_LAYOUT_REGION",
            message: `Layout ${node.id} places a view in unknown region ${placement.region}`,
            targetId: node.id,
          });
        }
        if (placedViews.has(placement.to)) {
          diagnostics.push({
            code: "DUPLICATE_VIEW_PLACEMENT",
            message: `Layout ${node.id} places view ${placement.to} more than once`,
            targetId: node.id,
          });
        }
        placedViews.add(placement.to);
      }
      const navigations = ir.edges.filter(
        (edge) => edge.kind === "usesLayout" && edge.to === node.id,
      );
      if (navigations.length === 0) {
        diagnostics.push({
          code: "UNUSED_LAYOUT",
          message: `Layout ${node.id} must be used by at least one navigation graph`,
          targetId: node.id,
        });
      }
    }

    if (node.kind === "navigation") {
      const layouts = ir.edges.filter(
        (edge) => edge.kind === "usesLayout" && edge.from === node.id,
      );
      if (layouts.length !== 1) {
        diagnostics.push({
          code: "INVALID_NAVIGATION_LAYOUT",
          message: `Navigation ${node.id} must use exactly one layout`,
          targetId: node.id,
        });
      }
      const routes = ir.edges.filter(
        (edge): edge is RouteEdge =>
          edge.kind === "routes" && edge.from === node.id,
      );
      if (routes.length === 0) {
        diagnostics.push({
          code: "EMPTY_NAVIGATION",
          message: `Navigation ${node.id} must declare at least one route`,
          targetId: node.id,
        });
      }
      const routeNames = new Set<string>();
      const routePaths = new Set<string>();
      for (const route of routes) {
        if (routeNames.has(route.name)) {
          diagnostics.push({
            code: "DUPLICATE_ROUTE_NAME",
            message: `Navigation ${node.id} has duplicate route name ${route.name}`,
            targetId: node.id,
          });
        }
        if (routePaths.has(route.path)) {
          diagnostics.push({
            code: "DUPLICATE_ROUTE_PATH",
            message: `Navigation ${node.id} has duplicate route path ${route.path}`,
            targetId: node.id,
          });
        }
        routeNames.add(route.name);
        routePaths.add(route.path);
      }
      const routeOrder = routes
        .map((route) => route.order)
        .sort((left, right) => left - right);
      if (!routeOrder.every((order, index) => order === index)) {
        diagnostics.push({
          code: "INVALID_ROUTE_ORDER",
          message: `Navigation ${node.id} route order must be unique and contiguous from zero`,
          targetId: node.id,
        });
      }
      if (!routeNames.has(node.startRoute)) {
        diagnostics.push({
          code: "UNKNOWN_START_ROUTE",
          message: `Navigation ${node.id} start route ${node.startRoute} is not declared`,
          targetId: node.id,
        });
      }
      if (layouts.length === 1) {
        const placedViews = new Set(
          ir.edges
            .filter(
              (edge) =>
                edge.kind === "places" && edge.from === layouts[0]!.to,
            )
            .map((edge) => edge.to),
        );
        for (const route of routes) {
          if (!placedViews.has(route.to)) {
            diagnostics.push({
              code: "ROUTE_VIEW_OUTSIDE_LAYOUT",
              message: `Route ${route.name} targets view ${route.to} outside layout ${layouts[0]!.to}`,
              targetId: node.id,
            });
          }
        }
      }
    }

    if (node.kind === "identity") {
      const claimNames = new Set(node.claims.map((claim) => claim.name));
      if (claimNames.size !== node.claims.length) {
        diagnostics.push({
          code: "DUPLICATE_IDENTITY_CLAIM",
          message: `Identity ${node.id} has duplicate claim names`,
          targetId: node.id,
        });
      }
    }

    if (node.kind === "sessionState") {
      const identities = ir.edges.filter(
        (edge) => edge.kind === "represents" && edge.from === node.id,
      );
      if (identities.length !== 1) {
        diagnostics.push({
          code: "INVALID_SESSION_IDENTITY",
          message: `Session state ${node.id} must represent exactly one identity`,
          targetId: node.id,
        });
      }
      const sessionRoles = ir.edges.filter(
        (edge) => edge.kind === "holdsRole" && edge.from === node.id,
      );
      if (sessionRoles.length === 0) {
        diagnostics.push({
          code: "SESSION_WITHOUT_ROLE",
          message: `Authenticated session ${node.id} must hold at least one role`,
          targetId: node.id,
        });
      }
      if (identities.length === 1) {
        const identity = nodes.get(identities[0]!.to);
        const rolesClaim =
          identity?.kind === "identity"
            ? identity.claims.find((claim) => claim.name === "roles")
            : undefined;
        if (
          !rolesClaim ||
          primitiveName(rolesClaim.valueType, nodes) !== "string" ||
          !rolesClaim.many
        ) {
          diagnostics.push({
            code: "INVALID_SESSION_ROLE_CLAIM",
            message: `Session identity ${identities[0]!.to} must declare roles as a many string claim`,
            targetId: node.id,
          });
        }

        for (const sessionRole of sessionRoles) {
          const hasPolicyPath = ir.nodes
            .filter((candidate) => candidate.kind === "policy")
            .some(
              (policy) =>
                ir.edges.some(
                  (edge) =>
                    edge.kind === "appliesTo" &&
                    edge.from === policy.id &&
                    edge.to === identities[0]!.to,
                ) &&
                ir.edges.some(
                  (edge) =>
                    edge.kind === "requiresRole" &&
                    edge.from === policy.id &&
                    edge.to === sessionRole.to,
                ),
            );
          if (!hasPolicyPath) {
            diagnostics.push({
              code: "SESSION_ROLE_WITHOUT_POLICY",
              message: `Session ${node.id} role ${sessionRole.to} has no policy for identity ${identities[0]!.to}`,
              targetId: node.id,
            });
          }
        }
      }

      const expectedCapabilities = new Set(
        sessionRoles.flatMap((sessionRole) =>
          ir.edges
            .filter(
              (edge) =>
                edge.kind === "grants" && edge.from === sessionRole.to,
            )
            .map((edge) => edge.to),
        ),
      );
      const providedCapabilities = new Set(
        ir.edges
          .filter(
            (edge) => edge.kind === "provides" && edge.from === node.id,
          )
          .map((edge) => edge.to),
      );
      const capabilityClosureMatches =
        expectedCapabilities.size === providedCapabilities.size &&
        [...expectedCapabilities].every((capability) =>
          providedCapabilities.has(capability),
        );
      if (!capabilityClosureMatches) {
        diagnostics.push({
          code: "INVALID_SESSION_CAPABILITY_CLOSURE",
          message: `Session ${node.id} capabilities must exactly match the grants of its roles`,
          targetId: node.id,
        });
      }
    }

    if (node.kind === "role") {
      const grants = ir.edges.filter(
        (edge) => edge.kind === "grants" && edge.from === node.id,
      );
      const usedByResourceAuthorization = ir.authorization.permissions.some(
        (permission) => [...permission.allows, ...permission.denies].some(
          (rule) => (rule.kind === "role" || rule.kind === "scopedRole") &&
            rule.roleId === node.id,
        ),
      );
      if (grants.length === 0 && !usedByResourceAuthorization) {
        diagnostics.push({
          code: "UNUSED_ROLE",
          message: `Role ${node.id} must grant a capability or participate in resource authorization`,
          targetId: node.id,
        });
      }
    }

    if (node.kind === "capability") {
      const grants = ir.edges.filter(
        (edge) => edge.kind === "grants" && edge.to === node.id,
      );
      if (grants.length === 0) {
        diagnostics.push({
          code: "UNGRANTED_CAPABILITY",
          message: `Capability ${node.id} must be granted by at least one role`,
          targetId: node.id,
        });
      }
    }

    if (node.kind === "policy") {
      const principals = ir.edges.filter(
        (edge) => edge.kind === "appliesTo" && edge.from === node.id,
      );
      const roles = ir.edges.filter(
        (edge) => edge.kind === "requiresRole" && edge.from === node.id,
      );
      const resources = ir.edges.filter(
        (edge) => edge.kind === "authorizes" && edge.from === node.id,
      );
      if (principals.length !== 1) {
        diagnostics.push({
          code: "INVALID_POLICY_PRINCIPAL",
          message: `Policy ${node.id} must apply to exactly one identity`,
          targetId: node.id,
        });
      }
      if (roles.length !== 1) {
        diagnostics.push({
          code: "INVALID_POLICY_ROLE",
          message: `Policy ${node.id} must require exactly one role`,
          targetId: node.id,
        });
      }
      if (resources.length === 0) {
        diagnostics.push({
          code: "POLICY_WITHOUT_RESOURCE",
          message: `Policy ${node.id} must authorize at least one query or mutation`,
          targetId: node.id,
        });
      }
    }

    if (node.kind === "view") {
      validateRenderTree(node.renderTree, node, nodes, ir, diagnostics);
      const bindings = ir.edges.filter(
        (edge) => edge.kind === "binds" && edge.from === node.id,
      );
      if (bindings.length !== 1) {
        diagnostics.push({
          code: "INVALID_VIEW_BINDING",
          message: `View ${node.id} must bind exactly one query or server state`,
          targetId: node.id,
        });
      }
    }
  }

  return diagnostics;
}

export function parseIr(input: unknown): ApplicationIr {
  return applicationIrSchema.parse(input);
}

export function serializeIr(ir: ApplicationIr): string {
  const normalized = parseIr({
    ...ir,
    nodes: [...ir.nodes].sort((left, right) => left.id.localeCompare(right.id)),
    edges: [...ir.edges].sort((left, right) =>
      JSON.stringify(left).localeCompare(JSON.stringify(right)),
    ),
  });
  return `${JSON.stringify(normalized, null, 2)}\n`;
}

export function parseSerializedIr(source: string): ApplicationIr {
  return parseIr(JSON.parse(source) as unknown);
}
