import { viewRouteParameters, type ApplicationIr, type Node, type TypeExpression } from "@slopmissle/ir";
import { lowerToUi, type UiCapability } from "@slopmissle/ui";
import { createHash } from "node:crypto";
import { extname, posix } from "node:path";
import ts from "typescript";

export interface GeneratedApplicationFile {
  path: string;
  contents: string;
  writeMode?: "overwrite" | "preserve";
  encoding?: "utf8" | "base64";
}

export function assertPreservedScaffoldCompatibility(path: string, current: string, scaffold: string): void {
  const extension = extname(path).toLowerCase();
  if (![".ts", ".tsx", ".js", ".jsx", ".mts", ".cts", ".mjs", ".cjs"].includes(extension)) return;
  const exportedConstants = (source: string): Set<string> => {
    const sourceFile = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true,
      path.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const parseDiagnostics = (sourceFile as ts.SourceFile & {
      readonly parseDiagnostics: readonly ts.Diagnostic[];
    }).parseDiagnostics;
    if (parseDiagnostics.length > 0) {
      throw new Error(`Preserved project file ${path} is not valid TypeScript`);
    }
    const names = new Set<string>();
    for (const statement of sourceFile.statements) {
      if (!ts.isVariableStatement(statement) ||
        !statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword) ||
        statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.DeclareKeyword) ||
        (statement.declarationList.flags & ts.NodeFlags.Const) === 0) continue;
      for (const declaration of statement.declarationList.declarations) {
        if (declaration.initializer && ts.isIdentifier(declaration.name)) names.add(declaration.name.text);
      }
    }
    return names;
  };
  const requiredExports = exportedConstants(scaffold);
  const currentExports = exportedConstants(current);
  const missing = [...requiredExports].filter((name) => !currentExports.has(name));
  if (missing.length > 0) {
    throw new Error(`Preserved project file ${path} is missing required exports: ${missing.join(", ")}. Merge the current generated scaffold contract into the project-owned file.`);
  }
}

function validateOutputPath(path: string): string {
  if (!path || path.includes("\\") || path.includes("\0") || path.startsWith("/") || /^[A-Za-z]:/.test(path) ||
    path.split("/").some((segment) => segment === "" || segment === "." || segment === "..") || posix.normalize(path) !== path) {
    throw new ApplicationTargetCompatibilityError([`Generated output path must be a normalized relative path: ${path || "<empty>"}`]);
  }
  return path;
}

const identifier = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

function escapeHtmlAttribute(value: string): string {
  return value.replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function serializeStructuredJson(path: string, value: unknown): string {
  try {
    const seen = new Set<object>();
    const snapshot = (candidate: unknown): unknown => {
      if (candidate === null || typeof candidate === "string" || typeof candidate === "boolean") return candidate;
      if (typeof candidate === "number") {
        if (!Number.isFinite(candidate)) throw new TypeError("non-finite number");
        return candidate;
      }
      if (typeof candidate !== "object") {
        throw new TypeError(`unsupported ${candidate === undefined ? "undefined" : typeof candidate} value`);
      }
      if (seen.has(candidate)) throw new TypeError("cyclic value");
      seen.add(candidate);
      try {
        const prototype = Object.getPrototypeOf(candidate);
        const keys = Reflect.ownKeys(candidate);
        if (Array.isArray(candidate)) {
          if (prototype !== Array.prototype) throw new TypeError("non-plain array");
          const lengthDescriptor = Object.getOwnPropertyDescriptor(candidate, "length");
          const length = lengthDescriptor && "value" in lengthDescriptor ? lengthDescriptor.value as unknown : undefined;
          if (!Number.isSafeInteger(length) || (length as number) < 0 || keys.length !== (length as number) + 1) {
            throw new TypeError("sparse or extended array");
          }
          return Array.from({ length: length as number }, (_, index) => {
            const descriptor = Object.getOwnPropertyDescriptor(candidate, String(index));
            if (!descriptor || !("value" in descriptor) || !descriptor.enumerable) {
              throw new TypeError("array entries must be own enumerable data properties");
            }
            return snapshot(descriptor.value);
          });
        }
        if (prototype !== Object.prototype && prototype !== null) throw new TypeError("non-plain object");
        const result = Object.create(null) as Record<string, unknown>;
        for (const key of keys) {
          if (typeof key !== "string") throw new TypeError("symbol-keyed property");
          const descriptor = Object.getOwnPropertyDescriptor(candidate, key);
          if (!descriptor || !("value" in descriptor) || !descriptor.enumerable) {
            throw new TypeError("object entries must be own enumerable data properties");
          }
          result[key] = snapshot(descriptor.value);
        }
        return result;
      } finally {
        seen.delete(candidate);
      }
    };
    const serialized = JSON.stringify(snapshot(value), null, 2);
    return `${serialized}\n`;
  } catch (error) {
    throw new ApplicationTargetCompatibilityError([
      `Structured JSON artifact ${path} is not JSON-compatible: ${error instanceof Error ? error.message : String(error)}`,
    ]);
  }
}

function sortedRecord(values: Readonly<Record<string, string>>): Record<string, string> {
  return Object.fromEntries(Object.entries(values).sort(([left], [right]) => left.localeCompare(right)));
}

export type ApplicationTargetRole = "renderer" | "persistence" | "host" | "template" | "asset" | "agents" | "verification";

export interface ApplicationPackageContribution {
  files?: GeneratedApplicationFile[];
  structuredFiles?: Array<
    | { kind: "json"; path: string; value: unknown }
    | { kind: "import"; path: string; module: string }
    | { kind: "commonjs-proxy"; path: string; module: string }
    | { kind: "document"; path: string; rootId: string; module: string }
    | { kind: "module-reexport"; path: string; module: string; exportName: string }
  >;
  bootstrap?: {
    applicationHost?: {
      module: string;
      exportName: string;
      style:
        | { kind: "module"; module: string }
        | { kind: "side-effect"; modules: readonly string[] };
      /**
       * A build-time environment variable naming the API server. Bundlers such
       * as Metro inline only a literal `process.env.NAME`, so the entry point
       * reads it by name and hands it to the client.
       */
      apiUrlEnvironment?: string | undefined;
    };
    applicationClient?: { module: string; exportName: string };
  };
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

export interface ApplicationPackageContext {
  application: ApplicationIr;
  applicationName: string;
  targetName: string;
  ui: ReturnType<typeof lowerToUi>;
  manifest: {
    applicationName: string;
    target: string;
    startRoute: string;
    startSurface: string;
    navigation: {
      presentation: "embedded" | "tabs";
      placement: "top" | "bottom";
    };
    routes: Array<{
      name: string;
      path: string;
      surface: string;
      label: string;
      requiredCapability: string | null;
      /** Reachable without signing in. */
      public?: true;
      tab: boolean;
      tabRoles: string[];
    }>;
    designSystem: {
      id: string;
      name: string;
      template: string;
      modes: string[];
      defaultMode: string;
      tokenRoles: string[];
      assets: Array<{ id: string; name: string; kind: string; source: string; alt: string }>;
    } | null;
    surfaceQueries: Record<string, {
      query: string;
      defaults: Record<string, string | number | boolean | null>;
      pageSize: number;
      /** Query parameters filled from the path parameter of the same name, with the type to read it as. */
      routeArguments?: Record<string, "string" | "integer" | "decimal" | "boolean">;
      /** Further lists the view reads, by the name expressions use. */
      additional?: Record<string, {
        query: string;
        defaults: Record<string, string | number | boolean | null>;
        pageSize: number;
        routeArguments?: Record<string, "string" | "integer" | "decimal" | "boolean">;
      }>;
    }>;
    actions: Record<string, string>;
    /** Actions that hide an item from a list before the server answers. */
    optimisticActions: Record<string, { query: string; itemField: string; inputName: string }>;
    eventRoutes: Record<string, { queries: string[] }>;
    /** The MCP tools this application offers, or null when nothing opted in. */
    mcp: ApplicationMcpManifest | null;
    /** Agents that run on events; absent when none declares a trigger. */
    agents?: ApplicationAgentManifest[];
    authentication: ApplicationIr["authentication"];
    security: {
      roleCapabilities: Record<string, string[]>;
      queryCapabilities: Record<string, string[]>;
      actionCapabilities: Record<string, string[]>;
      policyEnforced: boolean;
      /** Queries and actions anyone may run, signed in or not. */
      publicQueries?: string[];
      publicActions?: string[];
      queryRoles: Record<string, string[]>;
      actionRoles: Record<string, string[]>;
      queryAuthorization: Record<string, { permission: string; predicateId: string }>;
      actionAuthorization: Record<string, {
        permission: string;
        resource: { kind: "existing" | "parent" | "collection" | "create"; entity: string; keyInput?: string };
        /** Fields a create fills with the caller's id. */
        assignedFields?: string[];
      }>;
      authorization: ApplicationIr["authorization"];
    };
  };
}

export type McpJsonSchema = Record<string, unknown>;

export interface ApplicationMcpTool {
  name: string;
  title?: string;
  description: string;
  /** What the tool runs: a query by name, or an action by name. */
  kind: "query" | "action";
  target: string;
  readOnly: boolean;
  destructive: boolean;
  idempotent: boolean;
  /** Capabilities an MCP caller needs on top of the target's own rules. */
  capabilities: string[];
  inputSchema: McpJsonSchema;
}

export interface ApplicationMcpManifest {
  name: string;
  title: string;
  instructions?: string;
  tools: ApplicationMcpTool[];
}

export interface ApplicationTargetContributor {
  id: string;
  role: ApplicationTargetRole;
  provides: readonly string[];
  requires?: readonly string[];
  uiCapabilities?: readonly UiCapability[];
  /** Operations the application host can execute from canonical Application IR. */
  applicationHostCapabilities?: readonly ("identity")[];
  emit(context: ApplicationPackageContext): ApplicationPackageContribution;
}

export interface GenerateApplicationPackageOptions {
  application: ApplicationIr;
  targetName: string;
  targets: readonly ApplicationTargetContributor[];
  designSystemId?: string;
  designAssetFiles?: Readonly<Record<string, { fileName: string; contentsBase64: string }>>;
}

export class ApplicationTargetCompatibilityError extends Error {
  constructor(readonly issues: readonly string[]) {
    super(issues.join("\n"));
    this.name = "ApplicationTargetCompatibilityError";
  }
}

type IrTypeExpression = NonNullable<Extract<Node, { kind: "mutation" }>["resultType"]>;

/** JSON Schema for one declared parameter type, as an MCP client expects it. */
function mcpJsonSchemaForType(
  valueType: IrTypeExpression,
  nodes: ReadonlyMap<string, Node>,
  seen: ReadonlySet<string> = new Set(),
): McpJsonSchema {
  switch (valueType.kind) {
    case "primitive":
      switch (valueType.name) {
        case "integer": return { type: "integer" };
        case "decimal": return { type: "number" };
        case "boolean": return { type: "boolean" };
        case "date": return { type: "string", format: "date" };
        case "timestamp": return { type: "string", format: "date-time" };
        default: return { type: "string" };
      }
    case "literal":
      return valueType.value === null ? { type: "null" } : { const: valueType.value };
    case "optional": {
      const inner = mcpJsonSchemaForType(valueType.value, nodes, seen);
      return { anyOf: [inner, { type: "null" }] };
    }
    case "list":
      return { type: "array", items: mcpJsonSchemaForType(valueType.item, nodes, seen) };
    case "reference": {
      const entity = nodes.get(valueType.entityId);
      return { type: "string", description: `The id of a ${entity?.name ?? "record"}` };
    }
    case "object":
      return {
        type: "object",
        properties: Object.fromEntries(valueType.fields.map((field) => [
          field.name,
          mcpJsonSchemaForType(field.valueType, nodes, seen),
        ])),
        required: valueType.fields.filter((field) => field.valueType.kind !== "optional").map((field) => field.name),
        additionalProperties: false,
      };
    case "union":
      return { anyOf: valueType.members.map((member) => mcpJsonSchemaForType(member, nodes, seen)) };
    case "named": {
      const named = nodes.get(valueType.typeId);
      // A type that refers back to itself stays open rather than recursing forever.
      if (named?.kind !== "type" || seen.has(named.id)) return {};
      return mcpJsonSchemaForType(named.value, nodes, new Set([...seen, named.id]));
    }
  }
}

/** The MCP tools an application offers: its queries and actions marked `mcp`. */
export interface ApplicationAgentManifest {
  name: string;
  model: string;
  instructions: string;
  triggers: string[];
  scopeField: string;
  attachments: Array<{ field: string; asset: string }>;
  budget: { amount: number; currency: string; per: string };
  roles: string[];
  /** The structured answer the agent ends with and the action it goes into. */
  result?: { schema: Record<string, unknown>; action: string };
  tools: Array<{
    name: string;
    kind: "query" | "action";
    target: string;
    description: string;
    input: { type: "object"; properties: Record<string, unknown>; required: string[] };
  }>;
}

/** JSON Schema a model is shown for a value of this type. */
function jsonSchemaForType(type: TypeExpression, nodes: ReadonlyMap<string, Node>, depth = 0): Record<string, unknown> {
  if (depth > 8) return {};
  switch (type.kind) {
    case "primitive":
      return type.name === "integer" ? { type: "integer" }
        : type.name === "decimal" ? { type: "number" }
        : type.name === "boolean" ? { type: "boolean" }
        : type.name === "date" ? { type: "string", format: "date" }
        : type.name === "timestamp" ? { type: "string", format: "date-time" }
        : { type: "string" };
    case "optional": return jsonSchemaForType(type.value, nodes, depth + 1);
    case "list": return { type: "array", items: jsonSchemaForType(type.item, nodes, depth + 1) };
    case "object": return {
      type: "object",
      properties: Object.fromEntries(type.fields.map((field) => [field.name, jsonSchemaForType(field.valueType, nodes, depth + 1)])),
      required: type.fields.filter((field) => field.valueType.kind !== "optional").map((field) => field.name),
    };
    case "reference": return { type: "string" };
    case "named": {
      const named = nodes.get(type.typeId);
      return named?.kind === "type" ? jsonSchemaForType(named.value, nodes, depth + 1) : {};
    }
    default: return {};
  }
}

/** The agents that run on events, with their tools resolved to queries and actions. */
export function createApplicationAgentManifest(application: ApplicationIr): ApplicationAgentManifest[] {
  const nodes = new Map(application.nodes.map((node) => [node.id, node]));
  const actionFor = (mutationId: string) => {
    const edge = application.edges.find((candidate) => candidate.kind === "invokes" && candidate.to === mutationId && nodes.get(candidate.from)?.kind === "action");
    const action = edge ? nodes.get(edge.from) : undefined;
    return action?.kind === "action" ? action : undefined;
  };
  return application.nodes
    .filter((node): node is Extract<Node, { kind: "agent" }> => node.kind === "agent" && (node.triggerEventIds ?? []).length > 0)
    .map((agent) => ({
      name: agent.name,
      model: agent.model,
      instructions: agent.instructions,
      triggers: (agent.triggerEventIds ?? []).flatMap((id) => {
        const event = nodes.get(id);
        return event?.kind === "event" ? [event.name] : [];
      }),
      scopeField: agent.memory.scope,
      attachments: (agent.attachments ?? []).flatMap((attachment) => {
        const asset = nodes.get(attachment.assetId);
        return asset?.kind === "asset" ? [{ field: attachment.field, asset: asset.name }] : [];
      }),
      budget: { ...agent.budget },
      ...(() => {
        const action = agent.result ? nodes.get(agent.result.actionId) : undefined;
        return agent.result && action?.kind === "action"
          ? { result: { schema: { ...jsonSchemaForType(agent.result.valueType, nodes), title: `${agent.name}Result` }, action: action.name } }
          : {};
      })(),
      roles: application.nodes
        .filter((node) => node.kind === "role" && application.edges.some((edge) => edge.kind === "grants" && edge.from === node.id && edge.to === agent.capabilityId))
        .map((role) => role.name)
        .sort(),
      tools: agent.toolIds.flatMap((id): ApplicationAgentManifest["tools"] => {
        const tool = nodes.get(id);
        const object = (fields: Array<{ name: string; valueType: TypeExpression }>, optional: (name: string) => boolean) => ({
          type: "object" as const,
          properties: Object.fromEntries(fields.map((field) => [field.name, jsonSchemaForType(field.valueType, nodes)])),
          required: fields.filter((field) => !optional(field.name)).map((field) => field.name),
        });
        if (tool?.kind === "query") return [{
          name: tool.name, kind: "query" as const, target: tool.name,
          description: tool.mcp?.description ?? `Query ${tool.name}`,
          input: object(tool.parameters, (name) => tool.parameters.some((parameter) => parameter.name === name && (parameter.defaultValue !== undefined || parameter.valueType.kind === "optional"))),
        }];
        const action = tool?.kind === "action" ? tool : tool?.kind === "mutation" ? actionFor(tool.id) : undefined;
        const invoked = action ? application.edges.find((edge) => edge.kind === "invokes" && edge.from === action.id) : undefined;
        const mutation = invoked ? nodes.get(invoked.to) : undefined;
        if (!action || mutation?.kind !== "mutation") return [];
        return [{
          name: tool!.name, kind: "action" as const, target: action.name,
          description: action.mcp?.description ?? `Run ${mutation.name}`,
          input: object(mutation.inputs, (name) => mutation.inputs.some((input) => input.name === name && !input.required)),
        }];
      }),
    }));
}

export function createApplicationMcpManifest(application: ApplicationIr): ApplicationMcpManifest | null {
  const names = new Map(application.nodes.map((node) => [node.id, node]));
  const root = names.get(application.root);
  return mcpManifest(application, root?.name ?? "Application", (id) => {
    const node = names.get(id);
    return node?.kind === "capability" ? node.name : undefined;
  });
}

function mcpManifest(
  application: ApplicationIr,
  applicationName: string,
  capabilityName: (id: string) => string | undefined,
): ApplicationMcpManifest | null {
  const nodes = new Map(application.nodes.map((node) => [node.id, node]));
  const capabilities = (ids: readonly string[]): string[] => ids
    .map(capabilityName)
    .filter((name): name is string => name !== undefined)
    .sort();
  const inputSchema = (
    parameters: ReadonlyArray<{ name: string; valueType: IrTypeExpression; required: boolean; defaultValue?: unknown }>,
  ): McpJsonSchema => ({
    type: "object",
    properties: Object.fromEntries(parameters.map((parameter) => [
      parameter.name,
      {
        ...mcpJsonSchemaForType(parameter.valueType, nodes),
        ...(parameter.defaultValue === undefined ? {} : { default: parameter.defaultValue }),
      },
    ])),
    required: parameters.filter((parameter) => parameter.required).map((parameter) => parameter.name),
    additionalProperties: false,
  });
  const tools: ApplicationMcpTool[] = [];
  for (const node of application.nodes) {
    if (node.kind === "query" && node.mcp) {
      tools.push({
        name: node.mcp.tool,
        ...(node.mcp.title === undefined ? {} : { title: node.mcp.title }),
        description: node.mcp.description,
        kind: "query",
        target: node.name,
        readOnly: node.mcp.readOnly,
        destructive: node.mcp.destructive,
        idempotent: node.mcp.idempotent,
        capabilities: capabilities(node.mcp.capabilityIds),
        inputSchema: inputSchema(node.parameters.map((parameter) => ({
          name: parameter.name,
          valueType: parameter.valueType,
          required: parameter.defaultValue === undefined && parameter.valueType.kind !== "optional",
          ...(parameter.defaultValue === undefined ? {} : { defaultValue: parameter.defaultValue }),
        }))),
      });
    }
    if (node.kind === "action" && node.mcp) {
      const invocation = application.edges.find((edge) => edge.kind === "invokes" && edge.from === node.id);
      const mutation = invocation ? nodes.get(invocation.to) : undefined;
      tools.push({
        name: node.mcp.tool,
        ...(node.mcp.title === undefined ? {} : { title: node.mcp.title }),
        description: node.mcp.description,
        kind: "action",
        target: node.name,
        readOnly: node.mcp.readOnly,
        destructive: node.mcp.destructive,
        idempotent: node.mcp.idempotent,
        capabilities: capabilities(node.mcp.capabilityIds),
        inputSchema: inputSchema(mutation?.kind === "mutation"
          ? mutation.inputs.map((input) => ({
              name: input.name,
              valueType: input.valueType,
              required: input.required && input.valueType.kind !== "optional",
            }))
          : []),
      });
    }
  }
  if (tools.length === 0) return null;
  const server = application.nodes.find(
    (node): node is Extract<Node, { kind: "mcpServer" }> => node.kind === "mcpServer",
  );
  return {
    name: server?.name ?? applicationName,
    title: server?.title ?? applicationName,
    ...(server?.instructions === undefined ? {} : { instructions: server.instructions }),
    tools: tools.sort((left, right) => left.name.localeCompare(right.name)),
  };
}

function createContext(
  application: ApplicationIr,
  targetName: string,
  selectedDesignSystemId?: string,
  designAssetSources: Readonly<Record<string, string>> = {},
): ApplicationPackageContext {
  const resolvedApplication: ApplicationIr = {
    ...application,
    nodes: application.nodes.map((node) =>
      node.kind === "designAsset" && designAssetSources[node.id]
        ? { ...node, source: designAssetSources[node.id]! }
        : node
    ),
  };
  const ui = lowerToUi(resolvedApplication);
  const nodes = new Map(resolvedApplication.nodes.map((node) => [node.id, node]));
  const root = application.nodes.find((node) => node.kind === "application");
  const applicationName = root?.name ?? "SlopmissleApplication";
  const actions = Object.fromEntries(application.nodes
    .filter((node): node is Extract<Node, { kind: "action" }> => node.kind === "action")
    .map((action) => {
      const invocation = application.edges.find((edge) =>
        edge.kind === "invokes" && edge.from === action.id
      );
      const mutation = invocation ? nodes.get(invocation.to) : undefined;
      if (mutation?.kind !== "mutation") {
        throw new ApplicationTargetCompatibilityError([
          `Action ${action.name} does not resolve to a mutation`,
        ]);
      }
      return [action.name, mutation.name];
    }));
  const optimisticActions = Object.fromEntries(application.nodes
    .filter((node): node is Extract<Node, { kind: "action" }> => node.kind === "action")
    .flatMap((action) => {
      if (action.optimistic === undefined) return [];
      const queryEdge = application.edges.find((edge) =>
        edge.kind === "binds" && edge.from === action.optimistic!.serverStateId
      );
      const query = queryEdge ? nodes.get(queryEdge.to) : undefined;
      return query?.kind === "query"
        ? [[action.name, { query: query.name, itemField: action.optimistic.itemField, inputName: action.optimistic.inputName }] as const]
        : [];
    }));
  const queryBehind = (sourceId: string | undefined) => {
    const state = sourceId ? nodes.get(sourceId) : undefined;
    if (state?.kind === "query") return state;
    if (state?.kind !== "serverState") return undefined;
    const edge = application.edges.find((candidate) => candidate.kind === "binds" && candidate.from === state.id);
    const value = edge ? nodes.get(edge.to) : undefined;
    return value?.kind === "query" ? value : undefined;
  };
  const surfaceQueryFor = (query: Extract<Node, { kind: "query" }>, surfaceId: string) => ({
    query: query.name,
    defaults: Object.fromEntries(query.parameters
      .filter((parameter) => parameter.defaultValue !== undefined)
      .map((parameter) => [parameter.name, parameter.defaultValue!])),
    pageSize: Number(query.parameters.find((parameter) => parameter.name === "limit")?.defaultValue ?? 50),
    ...(() => {
      const fromRoute = new Set(viewRouteParameters(surfaceId, application));
      const routeArguments = Object.fromEntries(query.parameters
        .filter((parameter) => fromRoute.has(parameter.name))
        .map((parameter) => {
          let valueType = parameter.valueType;
          while (valueType.kind === "optional") valueType = valueType.value;
          const primitive = valueType.kind === "primitive" ? valueType.name : "string";
          return [parameter.name, primitive === "integer" || primitive === "decimal" || primitive === "boolean" ? primitive : "string"] as const;
        }));
      return Object.keys(routeArguments).length === 0 ? {} : { routeArguments };
    })(),
  });
  const agents = createApplicationAgentManifest(application);
  const surfaceQueries = Object.fromEntries(ui.surfaces
    .filter((surface) => surface.kind === "view")
    .flatMap((surface) => {
      const binding = application.edges.find((edge) =>
        edge.kind === "binds" && edge.from === surface.id
      );
      const query = queryBehind(binding?.to);
      if (!query) return [];
      const view = nodes.get(surface.id);
      // Further lists the view reads, loaded beside its own data.
      const additional = Object.fromEntries((view?.kind === "view" ? view.additionalData ?? [] : []).flatMap((more) => {
        const extra = queryBehind(more.sourceId);
        return extra ? [[more.name, surfaceQueryFor(extra, surface.id)]] : [];
      }));
      return [[surface.name, {
        ...surfaceQueryFor(query, surface.id),
        ...(Object.keys(additional).length === 0 ? {} : { additional }),
      }]];
    }));
  const eventRoutes = Object.fromEntries(application.nodes
    .filter((node): node is Extract<Node, { kind: "event" }> => node.kind === "event")
    .map((event) => {
      const subscriptions = application.edges
        .filter((edge) => edge.kind === "subscribes" && edge.to === event.id)
        .map((edge) => edge.from);
      const states = application.edges
        .filter((edge) => edge.kind === "refreshes" && subscriptions.includes(edge.from))
        .map((edge) => edge.to);
      const queries = application.edges
        .filter((edge) => edge.kind === "binds" && states.includes(edge.from))
        .map((edge) => nodes.get(edge.to))
        .filter((node): node is Extract<Node, { kind: "query" }> => node?.kind === "query")
        .map((query) => query.name);
      return [event.name, { queries: [...new Set(queries)].sort() }];
    }));
  const capabilityName = (id: string): string | undefined => {
    const node = nodes.get(id);
    return node?.kind === "capability" ? node.name : undefined;
  };
  const requiredCapabilities = (id: string): string[] => application.edges
    .filter((edge) => edge.kind === "requires" && edge.from === id)
    .map((edge) => capabilityName(edge.to))
    .filter((name): name is string => name !== undefined)
    .sort();
  const roleCapabilities = Object.fromEntries(application.nodes
    .filter((node): node is Extract<Node, { kind: "role" }> => node.kind === "role")
    .map((role) => [role.name, application.edges
      .filter((edge) => edge.kind === "grants" && edge.from === role.id)
      .map((edge) => capabilityName(edge.to))
      .filter((name): name is string => name !== undefined)
      .sort()]));
  const queryCapabilities = Object.fromEntries(application.nodes
    .filter((node): node is Extract<Node, { kind: "query" }> => node.kind === "query")
    .map((query) => [query.name, requiredCapabilities(query.id)]));
  const actionCapabilities = Object.fromEntries(application.nodes
    .filter((node): node is Extract<Node, { kind: "action" }> => node.kind === "action")
    .map((action) => {
      const invocation = application.edges.find((edge) => edge.kind === "invokes" && edge.from === action.id);
      return [action.name, invocation ? requiredCapabilities(invocation.to) : []];
    }));
  const mcp = mcpManifest(application, applicationName, capabilityName);
  const policies = application.nodes.filter(
    (node): node is Extract<Node, { kind: "policy" }> => node.kind === "policy",
  );
  const authorizedRoles = (operationId: string): string[] => [...new Set(
    application.edges
      .filter((edge) => edge.kind === "authorizes" && edge.to === operationId)
      .flatMap((edge) => application.edges
        .filter((candidate) => candidate.kind === "requiresRole" && candidate.from === edge.from)
        .map((candidate) => nodes.get(candidate.to)?.name)
        .filter((name): name is string => name !== undefined)),
  )].sort();
  const queryRoles = Object.fromEntries(application.nodes
    .filter((node): node is Extract<Node, { kind: "query" }> => node.kind === "query")
    .map((query) => [query.name, authorizedRoles(query.id)]));
  const actionRoles = Object.fromEntries(application.nodes
    .filter((node): node is Extract<Node, { kind: "action" }> => node.kind === "action")
    .map((action) => {
      const invocation = application.edges.find((edge) => edge.kind === "invokes" && edge.from === action.id);
      return [action.name, invocation ? authorizedRoles(invocation.to) : []];
    }));
  const permissionName = (permissionId: string): string =>
    application.authorization.permissions.find((permission) => permission.id === permissionId)?.name ?? permissionId;
  const queryAuthorization = Object.fromEntries(application.authorization.visibilityPredicates.map((predicate) => {
    const query = nodes.get(predicate.queryId);
    return [query?.name ?? predicate.queryId, {
      permission: permissionName(predicate.permissionId),
      predicateId: predicate.id,
    }];
  }));
  const actionAuthorization = Object.fromEntries(application.nodes
    .filter((node): node is Extract<Node, { kind: "action" }> => node.kind === "action")
    .flatMap((action) => {
      const invocation = application.edges.find((edge) => edge.kind === "invokes" && edge.from === action.id);
      const authorization = invocation && application.authorization.operations.find((operation) =>
        operation.operationKind === "mutation" && operation.operationId === invocation.to
      );
      if (!authorization) return [];
      const entity = nodes.get(authorization.resource.entityId);
      return [[action.name, {
        permission: permissionName(authorization.permissionId),
        resource: {
          kind: authorization.resource.kind,
          entity: entity?.name ?? authorization.resource.entityId,
          ...(authorization.resource.kind === "collection" || authorization.resource.kind === "create" ? {} : { keyInput: authorization.resource.keyInput }),
        },
        ...(authorization.resource.kind === "create" ? {
          assignedFields: authorization.serverAssignments.flatMap((assignment) => {
            const relationship = application.authorization.relationships.find((candidate) => candidate.id === assignment.relationshipId);
            return relationship ? [relationship.fieldName] : [];
          }),
        } : {}),
      }]];
    }));
  const navigation = application.nodes.find(
    (node): node is Extract<Node, { kind: "navigation" }> => node.kind === "navigation",
  );
  const route = navigation && application.edges.find((edge) =>
    edge.kind === "routes" && edge.from === navigation.id && edge.name === navigation.startRoute
  );
  const startView = route ? nodes.get(route.to) : undefined;
  const startSurface = startView?.kind === "view"
    ? startView.name
    : ui.surfaces.find((surface) => surface.kind === "view")?.name;
  if (!startSurface) {
    throw new ApplicationTargetCompatibilityError([
      "Runnable generation requires at least one view surface",
    ]);
  }
  const designSystems = application.nodes.filter(
    (node): node is Extract<Node, { kind: "designSystem" }> => node.kind === "designSystem",
  );
  const designSystem = selectedDesignSystemId
    ? designSystems.find((candidate) => candidate.id === selectedDesignSystemId)
    : designSystems.length === 1 ? designSystems[0] : undefined;
  const designSystemManifest = designSystem
    ? {
        id: designSystem.id,
        name: designSystem.name,
        template: designSystem.template,
        modes: [...designSystem.modes],
        defaultMode: designSystem.defaultMode,
        tokenRoles: designSystem.tokenIds.flatMap((id) => {
          const token = nodes.get(id);
          return token?.kind === "designToken" ? [token.role] : [];
        }),
        assets: designSystem.assetIds.flatMap((id) => {
          const asset = nodes.get(id);
          return asset?.kind === "designAsset"
            ? [{ id: asset.id, name: asset.name, kind: asset.assetKind, source: asset.source, alt: asset.alt }]
            : [];
        }),
      }
    : null;
  const routes = navigation
    ? application.edges
        .filter((edge): edge is Extract<typeof edge, { kind: "routes" }> =>
          edge.kind === "routes" && edge.from === navigation.id
        )
        .sort((left, right) => left.order - right.order)
        .flatMap((edge) => {
          const view = nodes.get(edge.to);
          const requiredCapability = edge.requiredCapabilityId === undefined
            ? undefined
            : nodes.get(edge.requiredCapabilityId);
          return view?.kind === "view"
            ? [{
                name: edge.name,
                path: edge.path,
                surface: view.name,
                label: edge.label ?? view.title,
                requiredCapability: requiredCapability?.kind === "capability"
                  ? requiredCapability.name
                  : null,
                ...(edge.public ? { public: true as const } : {}),
                tab: edge.tab,
                tabRoles: (edge.tabRoleIds ?? []).flatMap((id) => {
                  const role = nodes.get(id);
                  return role?.kind === "role" ? [role.name] : [];
                }),
              }]
            : [];
        })
    : [{
        name: "index",
        path: "/",
        surface: startSurface,
        label: startView?.kind === "view" ? startView.title : startSurface,
        requiredCapability: null,
        tab: false,
        tabRoles: [],
      }];
  return {
    application: resolvedApplication,
    applicationName,
    targetName,
    ui,
    manifest: {
      applicationName,
      target: targetName,
      startRoute: navigation?.startRoute ?? routes[0]!.name,
      startSurface,
      navigation: {
        presentation: navigation?.presentation ?? "embedded",
        placement: navigation?.placement ?? "top",
      },
      routes,
      designSystem: designSystemManifest,
      surfaceQueries,
      actions,
      optimisticActions,
      eventRoutes,
      mcp,
      ...(agents.length === 0 ? {} : { agents }),
      authentication: resolvedApplication.authentication,
      security: {
        roleCapabilities,
        queryCapabilities,
        actionCapabilities,
        policyEnforced: policies.length > 0,
        ...(() => {
          const publicQueries = application.nodes
            .filter((node): node is Extract<Node, { kind: "query" }> => node.kind === "query" && node.public === true)
            .map((query) => query.name)
            .sort();
          const publicActions = application.nodes
            .filter((node): node is Extract<Node, { kind: "action" }> => node.kind === "action")
            .filter((action) => {
              const invocation = application.edges.find((edge) => edge.kind === "invokes" && edge.from === action.id);
              const mutation = invocation ? nodes.get(invocation.to) : undefined;
              return mutation?.kind === "mutation" && mutation.public === true;
            })
            .map((action) => action.name)
            .sort();
          return {
            ...(publicQueries.length > 0 ? { publicQueries } : {}),
            ...(publicActions.length > 0 ? { publicActions } : {}),
          };
        })(),
        queryRoles,
        actionRoles,
        queryAuthorization,
        actionAuthorization,
        authorization: application.authorization,
      },
    },
  };
}

export function generateApplicationPackage(
  options: GenerateApplicationPackageOptions,
): GeneratedApplicationFile[] {
  const roles = new Map<ApplicationTargetRole, string[]>();
  const issues: string[] = [];
  if (!options.targetName) throw new ApplicationTargetCompatibilityError(["Application target name is required"]);
  for (const target of options.targets) {
    if (!target.id) issues.push("Application target id must be non-empty");
    roles.set(target.role, [...(roles.get(target.role) ?? []), target.id]);
  }
  for (const role of ["renderer", "persistence", "host"] as const) {
    const selected = roles.get(role) ?? [];
    if (selected.length !== 1) issues.push(
      `Application generation requires exactly one ${role} target; selected ${selected.join(", ") || "none"}`,
    );
  }
  const templates = roles.get("template") ?? [];
  if (templates.length > 1) issues.push(
    `Application generation accepts at most one template target; selected ${templates.join(", ")}`,
  );
  const capabilities = new Set(options.targets.flatMap((target) => [...target.provides]));
  if (
    options.application.nodes.some((node) => node.kind === "asset") &&
    !capabilities.has("assets:runtime")
  ) issues.push("Application declares assets but the selected target has no asset runtime adapter");
  if (
    createApplicationAgentManifest(options.application).length > 0 &&
    !capabilities.has("agents:runtime")
  ) issues.push("Application declares triggered agents but the selected targets have no agent runtime");
  for (const target of options.targets) for (const requirement of target.requires ?? []) {
    if (!capabilities.has(requirement)) issues.push(
      `Target ${target.id} requires unavailable capability ${requirement}`,
    );
  }
  const packagedDesignAssets = Object.entries(options.designAssetFiles ?? {}).map(
    ([assetId, file]) => {
      const declared = options.application.nodes.some((node) => node.kind === "designAsset" && node.id === assetId);
      if (!declared) issues.push(`Packaged design asset ${assetId} is not declared by the application`);
      if (!file.fileName || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(file.contentsBase64)) {
        issues.push(`Packaged design asset ${assetId} has invalid filename or base64 contents`);
      }
      const bytes = Buffer.from(file.contentsBase64, "base64");
      const fingerprint = createHash("sha256").update(bytes).digest("hex").slice(0, 12);
      const extension = extname(file.fileName).toLowerCase();
      const stem = file.fileName.slice(0, extension ? -extension.length : undefined)
        .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "asset";
      const outputName = `${stem}.${fingerprint}${extension}`;
      return {
        assetId,
        source: `/assets/${outputName}`,
        file: {
          path: `public/assets/${outputName}`,
          contents: file.contentsBase64,
          encoding: "base64" as const,
        },
      };
    },
  );
  const context = createContext(
    options.application,
    options.targetName,
    options.designSystemId,
    Object.fromEntries(packagedDesignAssets.map((asset) => [asset.assetId, asset.source])),
  );
  if (options.designSystemId && context.manifest.designSystem?.id !== options.designSystemId) {
    issues.push(`Unknown design system ${options.designSystemId}`);
  }
  const renderer = options.targets.find((target) => target.role === "renderer");
  if (renderer) {
    const supported = new Set(renderer.uiCapabilities ?? []);
    for (const capability of context.ui.capabilities) if (!supported.has(capability)) {
      issues.push(`Renderer target ${renderer.id} does not support UI capability ${capability}`);
    }
  }
  if (
    context.application.authentication &&
    !renderer?.applicationHostCapabilities?.includes("identity")
  ) {
    issues.push(
      `Renderer target ${renderer?.id ?? "<missing>"} cannot generate an authenticated application because it does not implement canonical identity operations`,
    );
  }
  if (issues.length > 0) throw new ApplicationTargetCompatibilityError(issues);
  const contributions = options.targets.map((target) => {
    try {
      return target.emit(structuredClone(context));
    } catch (error) {
      throw new ApplicationTargetCompatibilityError([
        `Target ${target.id} failed to emit: ${error instanceof Error ? error.message : String(error)}`,
      ]);
    }
  });
  const structuredFiles: GeneratedApplicationFile[] = contributions.flatMap(
    (contribution) => (contribution.structuredFiles ?? []).map((artifact) => {
      if (artifact.kind === "json") {
        return { path: artifact.path, contents: serializeStructuredJson(artifact.path, artifact.value) };
      }
      if (artifact.kind === "import") {
        return { path: artifact.path, contents: `import ${JSON.stringify(artifact.module)};\n` };
      }
      if (artifact.kind === "commonjs-proxy") {
        return { path: artifact.path, contents: `module.exports = require(${JSON.stringify(artifact.module)});\n` };
      }
      if (artifact.kind === "module-reexport") {
        if (!identifier.test(artifact.exportName)) throw new ApplicationTargetCompatibilityError([`Invalid module re-export name ${artifact.exportName}`]);
        return { path: artifact.path, contents: `export { ${artifact.exportName} } from ${JSON.stringify(artifact.module)};\n` };
      }
      if (!identifier.test(artifact.rootId)) throw new ApplicationTargetCompatibilityError([`Invalid document root id ${artifact.rootId}`]);
      return {
        path: artifact.path,
        contents: "<!doctype html>\n" +
          `<html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>` +
          `<body><div id="${artifact.rootId}"></div><script type="module" src="${escapeHtmlAttribute(artifact.module)}"></script></body></html>\n`,
      };
    }),
  );
  const applicationHosts = contributions.flatMap((contribution) =>
    contribution.bootstrap?.applicationHost ? [contribution.bootstrap.applicationHost] : []
  );
  const applicationClients = contributions.flatMap((contribution) =>
    contribution.bootstrap?.applicationClient ? [contribution.bootstrap.applicationClient] : []
  );
  if (applicationHosts.length > 1) issues.push("Application targets selected multiple bootstrap hosts");
  if (applicationClients.length > 1) issues.push("Application targets selected multiple application clients");
  if (applicationHosts.length === 1 && applicationClients.length !== 1) {
    issues.push("Application bootstrap requires exactly one application client");
  }
  if (issues.length > 0) throw new ApplicationTargetCompatibilityError(issues);
  const bootstrapFiles: GeneratedApplicationFile[] = applicationHosts.length === 1
    ? (() => {
        const applicationHost = applicationHosts[0]!;
        const applicationClient = applicationClients[0]!;
        if (!identifier.test(applicationHost.exportName) || !identifier.test(applicationClient.exportName)) {
          throw new ApplicationTargetCompatibilityError(["Application bootstrap export names must be valid identifiers"]);
        }
        const styleImports = applicationHost.style.kind === "module"
          ? `import * as styleModule from ${JSON.stringify(applicationHost.style.module)};\n` +
            `const styles = styleModule as Record<string, unknown>;\n` +
            `const shellStyles = styles.shellStyles ?? styles.accountStyles;\n` +
            `const breakpoints = styles.breakpoints as Record<string, number> | undefined;\n` +
            `if (!styles.projectStyles || !shellStyles) throw new Error("Generated application styles are incomplete");\n`
          : applicationHost.style.modules.map((module) => `import ${JSON.stringify(module)};\n`).join("");
        const styleArguments = applicationHost.style.kind === "module"
          ? ", projectStyles: styles.projectStyles, shellStyles, breakpoints"
          : "";
        const apiUrlEnvironment = applicationHost.apiUrlEnvironment;
        if (apiUrlEnvironment !== undefined && !/^[A-Z][A-Z0-9_]*$/.test(apiUrlEnvironment)) {
          throw new ApplicationTargetCompatibilityError(["Application API URL environment variable must be an upper-case identifier"]);
        }
        const clientFactory = apiUrlEnvironment === undefined
          ? ""
          : `declare const process: { env: Record<string, string | undefined> };\n` +
            `const apiUrl = process.env.${apiUrlEnvironment};\n` +
            `const createClient = () => createApplicationClient(apiUrl === undefined ? {} : { baseUrl: apiUrl });\n`;
        return [{
        path: "src/application.generated.ts",
        contents: `// Generated by Slopmissle. Do not edit.\n` +
          `import { ${applicationHost.exportName} as startApplication } from ${JSON.stringify(applicationHost.module)};\n` +
          `import { ${applicationClient.exportName} as createApplicationClient } from ${JSON.stringify(applicationClient.module)};\n` +
          `import { manifest, ui } from "./generated.js";\n` +
          `import { componentCatalog, rendererTemplatePackage, templateMode } from "./renderer-template.generated.js";\n` +
          styleImports +
          clientFactory +
          `startApplication({ manifest, ui, componentCatalog, rendererTemplatePackage, templateMode, createApplicationClient${apiUrlEnvironment === undefined ? "" : ": createClient"}${styleArguments} });\n`,
      }];
      })()
    : [];
  const files = [
    ...contributions.flatMap((contribution) => contribution.files ?? []),
    ...structuredFiles,
    ...bootstrapFiles,
  ];
  const merge = (key: "scripts" | "dependencies" | "devDependencies") => {
    const merged: Record<string, string> = {};
    for (const contribution of contributions) for (const [name, value] of Object.entries(contribution[key] ?? {})) {
      if (Object.hasOwn(merged, name) && merged[name] !== value) issues.push(`Application targets disagree on ${key}.${name}: ${merged[name]} versus ${value}`);
      else merged[name] = value;
    }
    return sortedRecord(merged);
  };
  const scripts = merge("scripts");
  const dependencies = merge("dependencies");
  const devDependencies = merge("devDependencies");
  const packageName = context.applicationName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const generated = [
    {
      path: "src/generated.ts",
      contents: `// Generated by Slopmissle. Do not edit.\nexport const ui = ${JSON.stringify(context.ui, null, 2)} as const;\nexport const manifest = ${JSON.stringify(context.manifest, null, 2)} as const;\n`,
    },
    ...packagedDesignAssets.map((asset) => asset.file),
    ...files,
    {
      path: "tsconfig.json",
      contents: `${JSON.stringify({
        compilerOptions: {
          target: "ES2022",
          module: "NodeNext",
          moduleResolution: "NodeNext",
          strict: true,
          noEmit: true,
          skipLibCheck: true,
          exactOptionalPropertyTypes: true,
          jsx: "react-jsx",
          allowJs: true,
          resolveJsonModule: true,
        },
        include: ["src/**/*", "server.ts", "vite.config.ts"],
      }, null, 2)}\n`,
    },
    {
      path: "package.json",
      contents: `${JSON.stringify({
        name: `generated-${packageName}`,
        private: true,
        type: "module",
        scripts,
        dependencies,
        devDependencies,
      }, null, 2)}\n`,
    },
  ];
  const seenPaths = new Set<string>();
  for (const file of generated) {
    validateOutputPath(file.path);
    if (seenPaths.has(file.path)) issues.push(`Application targets both emit ${file.path}`);
    seenPaths.add(file.path);
    if (file.encoding !== undefined && file.encoding !== "utf8" && file.encoding !== "base64") issues.push(`Generated file ${file.path} has invalid encoding`);
  }
  if (issues.length > 0) throw new ApplicationTargetCompatibilityError([...new Set(issues)]);
  return generated.sort((left, right) => left.path.localeCompare(right.path));
}
