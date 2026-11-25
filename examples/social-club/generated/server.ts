import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer as createViteServer } from "vite";
import { createAuthorizationEngineFromManifest, type AuthenticationRuntime } from "@slopmissle/runtime";
import { createHttpJsonAssetRequestHandler, createHttpJsonAuthenticationRequestHandler } from "@slopmissle/http-json";
import { manifest, ui } from "./src/generated.js";
import { createGeneratedPersistence } from "./src/persistence.generated.js";
import { createGeneratedAssetRuntime } from "./src/assets.generated.js";
import { createLangGraphAgents } from "@slopmissle/agents-langgraph";
import { createGeneratedAgentCheckpointer } from "./src/agents.generated.js";

const directory = dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT ?? 4173);
const hostname = process.env.HOST ?? "127.0.0.1";
const runtime = await createGeneratedPersistence(directory);
const { persistence } = runtime;
const authentication: { runtime: AuthenticationRuntime } | undefined =
  "authentication" in runtime ? runtime.authentication as { runtime: AuthenticationRuntime } : undefined;
const authenticationHandler = authentication ? createHttpJsonAuthenticationRequestHandler({ runtime: authentication.runtime }) : undefined;
const events = "events" in runtime ? runtime.events : undefined;
const assets = await createGeneratedAssetRuntime(directory);
const assetHandler = createHttpJsonAssetRequestHandler({ runtime: assets, authentication: authentication?.runtime });
const authorizationEngine = createAuthorizationEngineFromManifest(manifest.security.authorization);
// Agents act with the roles that grant their capability, through the same
// query and action rules as a person.
const agentRuntime = createLangGraphAgents({
  agents: manifest.agents,
  checkpointer: await createGeneratedAgentCheckpointer(directory),
  prices: JSON.parse(process.env.SLOPMISSLE_AGENT_PRICES ?? "{}"),
  runTool: (agent, tool, input) => {
    const caller = { as: { id: `agent:${agent.name}`, roles: [...agent.roles], claims: {} } };
    return tool.kind === "query" ? runQuery(caller, tool.target, { ...input }) : runAction(caller, tool.target, { ...input });
  },
  loadAttachment: async (asset, id) => {
    const file = await assets.readAsServer(asset, id);
    return { contentType: file.metadata.contentType, bytes: file.bytes };
  },
});
const eventClients = new Set<ServerResponse>();
let eventRevision = 0;
const eventRegistration = events
  ? await events.register(Object.keys(manifest.eventRoutes), async (event) => {
      const route = manifest.eventRoutes[event.event as keyof typeof manifest.eventRoutes];
      const envelope = { revision: ++eventRevision, event: event.event, payload: event.payload, invalidates: route?.queries ?? [] };
      const frame = `id: ${eventRevision}\ndata: ${JSON.stringify(envelope)}\n\n`;
      for (const client of eventClients) client.write(frame);
      void agentRuntime.handle(event.event, event.payload as Record<string, unknown>).then((outcomes) => {
        for (const outcome of outcomes) console.log(`agent ${outcome.agent} ${outcome.thread}: ${outcome.status}${"reason" in outcome ? ` (${outcome.reason})` : ""}${"error" in outcome ? ` (${outcome.error})` : ""}`);
      });
    })
  : undefined;
if (events) await events.start();

async function readJson(request: IncomingMessage): Promise<Record<string, unknown>> {
  const mediaType = request.headers["content-type"]?.split(";", 1)[0]?.trim().toLowerCase();
  if (mediaType !== "application/json") {
    throw Object.assign(new Error("JSON requests require application/json"), { status: 415, code: "unsupported_media_type" });
  }
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  const value: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Expected JSON object");
  return value as Record<string, unknown>;
}
function json(response: ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "access-control-allow-origin": "*", "access-control-allow-headers": "content-type, authorization" });
  response.end(JSON.stringify(value));
}
type RequestPrincipal = { id: string; roles: readonly string[]; claims?: Readonly<Record<string, unknown>> };
function bearerToken(request: IncomingMessage): string | undefined {
  const value = request.headers.authorization;
  return value?.startsWith("Bearer ") ? value.slice(7) : undefined;
}
async function requestPrincipal(request: IncomingMessage): Promise<RequestPrincipal | undefined> {
  const token = bearerToken(request);
  return authentication && token ? authentication.runtime.resolveSession(token) : undefined;
}
/** An HTTP request, or server code acting as a known principal (an agent). */
type Caller = IncomingMessage | { as: RequestPrincipal };
async function requireCaller(caller: Caller): Promise<RequestPrincipal> {
  return "as" in caller ? caller.as : requirePrincipal(caller);
}
async function requirePrincipal(request: IncomingMessage): Promise<RequestPrincipal> {
  const principal = await requestPrincipal(request);
  if (!principal) throw Object.assign(new Error("Authentication is required"), { status: 401, code: "authentication_required" });
  return principal;
}
function requireCapabilities(principal: RequestPrincipal, required: readonly string[]): void {
  const capabilities = new Set(principal.roles.flatMap((role) => (manifest.security.roleCapabilities as Record<string, readonly string[]>)[role] ?? []));
  const missing = required.filter((capability) => !capabilities.has(capability));
  if (missing.length) throw Object.assign(new Error(`Missing capabilities: ${missing.join(", ")}`), { status: 403, code: "forbidden" });
}
function applicationPrincipal(principal: RequestPrincipal): { id: string; roles: string[]; [key: string]: unknown } {
  return { ...principal.claims, id: principal.id, roles: [...principal.roles] };
}
function requireOperationRole(principal: RequestPrincipal, allowed: readonly string[]): void {
  if (!allowed.some((role) => principal.roles.includes(role))) {
    throw Object.assign(new Error("Operation is not authorized for this role"), { status: 403, code: "forbidden" });
  }
}
async function runQuery(request: Caller, name: string, parameters: Record<string, unknown>): Promise<unknown> {
  const required = (manifest.security.queryCapabilities as Record<string, readonly string[]>)[name] ?? [];
  const allowedRoles = (manifest.security.queryRoles as Record<string, readonly string[]>)[name] ?? [];
  const authorization = (manifest.security.queryAuthorization as Record<string, { permission: string; predicateId: string }>)[name];
  // A public query runs for anyone; the compiler keeps it free of capabilities.
  const isPublic = ((manifest.security as { publicQueries?: readonly string[] }).publicQueries ?? []).includes(name);
  const principal = !isPublic && (required.length || manifest.security.policyEnforced || authorization)
    ? await requireCaller(request)
    : undefined;
  if (required.length) requireCapabilities(principal!, required);
  if (manifest.security.policyEnforced && !isPublic) requireOperationRole(principal!, allowedRoles);
  return persistence.query({
    query: name,
    descriptor: null,
    parameters,
    ...(authorization ? {
      authorization: {
        principal: applicationPrincipal(principal!),
        permission: authorization.permission,
        predicate: { id: authorization.predicateId },
      },
    } : {}),
  });
}
async function runAction(request: Caller, name: string, input: Record<string, unknown>): Promise<unknown> {
  const mutation = (manifest.actions as Record<string, string>)[name];
  if (!mutation) throw Object.assign(new Error(`Unknown action ${name}`), { status: 404, code: "not_found" });
  const required = (manifest.security.actionCapabilities as Record<string, readonly string[]>)[name] ?? [];
  const allowedRoles = (manifest.security.actionRoles as Record<string, readonly string[]>)[name] ?? [];
  const authorization = (manifest.security.actionAuthorization as Record<string, { permission: string; resource: { kind: "existing" | "parent" | "collection" | "create"; entity: string; keyInput?: string }; assignedFields?: readonly string[] }>)[name];
  const isPublic = ((manifest.security as { publicActions?: readonly string[] }).publicActions ?? []).includes(name);
  const principal = !isPublic && (required.length || manifest.security.policyEnforced || authorization)
    ? await requireCaller(request)
    : undefined;
  if (required.length) requireCapabilities(principal!, required);
  if (manifest.security.policyEnforced && !isPublic) requireOperationRole(principal!, allowedRoles);
  if (authorization?.resource.kind === "create") {
    // Nothing exists yet: check the record as it will be made, with the
    // caller in every field the operation assigns from them.
    const owner = applicationPrincipal(principal!);
    authorizationEngine.assert(authorization.permission, {
      principal: owner,
      resource: { ...input, ...Object.fromEntries((authorization.assignedFields ?? []).map((field) => [field, owner.id])) },
    });
  } else if (authorization) {
    if (authorization.resource.kind === "collection" || !authorization.resource.keyInput) {
      throw Object.assign(new Error("Unsupported action authorization resource selector"), { status: 500, code: "authorization_configuration" });
    }
    const key = input[authorization.resource.keyInput];
    if (key === undefined || key === null) throw Object.assign(new Error(`Missing authorization key ${authorization.resource.keyInput}`), { status: 400, code: "invalid_request" });
    const resource = await persistence.get<Record<string, unknown>>(authorization.resource.entity, key);
    authorizationEngine.assert(authorization.permission, {
      principal: applicationPrincipal(principal!),
      resource,
    });
  }
  return persistence.executeMutation(mutation, input, principal ? { principal: applicationPrincipal(principal) } : {});
}
const vite = await createViteServer({ root: directory, appType: "spa", clearScreen: false, server: { middlewareMode: true } });
const server = createServer((request, response) => { void (async () => {
  try {
    const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
    if (request.method === "OPTIONS") {
      response.writeHead(204, { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, PUT, DELETE, OPTIONS", "access-control-allow-headers": "content-type, authorization, x-content-sha256" });
      response.end();
      return;
    }
    if (authenticationHandler && (url.pathname === "/auth" || url.pathname.startsWith("/auth/"))) {
      const headers = new Headers();
      for (const [name, value] of Object.entries(request.headers)) {
        if (Array.isArray(value)) for (const item of value) headers.append(name, item);
        else if (value !== undefined) headers.set(name, value);
      }
      const method = request.method ?? "GET";
      const body = method === "GET" || method === "HEAD"
        ? undefined
        : Buffer.concat(await (async () => { const chunks: Buffer[] = []; for await (const chunk of request) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)); return chunks; })());
      const authenticationResponse = await authenticationHandler(new Request(url, { method, headers, ...(body ? { body } : {}) }));
      if (authenticationResponse) {
        response.writeHead(authenticationResponse.status, Object.fromEntries(authenticationResponse.headers.entries()));
        response.end(Buffer.from(await authenticationResponse.arrayBuffer()));
        return;
      }
    }
    if (url.pathname === "/assets" || url.pathname.startsWith("/assets/")) {
      const headers = new Headers();
      for (const [name, value] of Object.entries(request.headers)) {
        if (Array.isArray(value)) for (const item of value) headers.append(name, item);
        else if (value !== undefined) headers.set(name, value);
      }
      const method = request.method ?? "GET";
      const body = method === "GET" || method === "HEAD"
        ? undefined
        : Buffer.concat(await (async () => { const chunks: Buffer[] = []; for await (const chunk of request) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)); return chunks; })());
      const assetResponse = await assetHandler(new Request(url, { method, headers, ...(body ? { body } : {}) }));
      if (assetResponse) {
        response.writeHead(assetResponse.status, Object.fromEntries(assetResponse.headers.entries()));
        response.end(Buffer.from(await assetResponse.arrayBuffer()));
        return;
      }
    }
    if (request.method === "GET" && url.pathname === "/health") {
      const persistenceHealth = await persistence.health();
      const eventHealth = events ? await events.health() : { status: "healthy" as const };
      const healthy = persistenceHealth.status === "healthy" && eventHealth.status === "healthy";
      json(response, healthy ? 200 : 503, { ...persistenceHealth, ...("location" in runtime && typeof runtime.location === "string" ? { location: runtime.location } : {}), events: eventHealth });
      return;
    }
    if (request.method === "GET" && url.pathname === "/api/ui") { json(response, 200, ui); return; }
    if (request.method === "GET" && url.pathname === "/api/events") {
      response.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive", "access-control-allow-origin": "*" });
      response.write(": connected\n\n");
      eventClients.add(response);
      request.once("close", () => eventClients.delete(response));
      return;
    }
    const query = /^\/api\/queries\/([^/]+)$/.exec(url.pathname);
    if (request.method === "POST" && query) {
      json(response, 200, await runQuery(request, decodeURIComponent(query[1]!), await readJson(request)));
      return;
    }
    const action = /^\/api\/actions\/([^/]+)$/.exec(url.pathname);
    if (request.method === "POST" && action) {
      json(response, 200, { result: await runAction(request, decodeURIComponent(action[1]!), await readJson(request)) });
      return;
    }
    vite.middlewares(request, response, () => undefined);
  } catch (error) {
    const value = error as { status?: unknown; code?: unknown; message?: unknown };
    const status = typeof value?.status === "number" ? value.status : value?.code === "AUTHORIZATION_DENIED" ? 403 : 400;
    json(response, status, { error: typeof value?.message === "string" ? value.message : String(error), ...(typeof value?.code === "string" ? { code: value.code } : {}) });
  }
})(); });
server.listen(port, hostname, () => console.log(`${manifest.applicationName}: http://${hostname}:${port}`));

async function shutdown(): Promise<void> {
  for (const client of eventClients) client.end();
  if (events) { await events.drain(); await eventRegistration?.unregister(); await events.stop(); }
  server.close(async () => { await vite.close(); await runtime.close(); });
}
process.once("SIGINT", () => { void shutdown(); });
process.once("SIGTERM", () => { void shutdown(); });
