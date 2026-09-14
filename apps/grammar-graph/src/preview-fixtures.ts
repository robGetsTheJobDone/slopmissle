/**
 * Derives deterministic, readable preview fixtures from Application IR instead
 * of hardcoded sample data: a principal shaped by the app's `identity` claims,
 * a role picked from the app's `role` declarations, and sample results for every
 * query or serverState a view binds, shaped by the query's declared result type.
 */
import type { ApplicationIr, Node, TypeExpression } from "@slopmissle/ir";

export const anonymousRole = "anonymous";

export interface PreviewPageInfo { limit: number; offset: number; hasMore: boolean }
export interface PreviewPage<TItem = Record<string, unknown>> { items: TItem[]; pageInfo: PreviewPageInfo; total: number }

export interface PreviewPrincipal extends Record<string, unknown> { id: string; roles: string[] }

export interface PreviewFixtures {
  /** Data root for the start view (backward compatible with the original `{ data, session, state }` shape). */
  data: unknown;
  session: { principal?: PreviewPrincipal };
  state: Record<string, unknown>;
  /** Sample result per bound query, keyed by query name and query id. */
  queries: Record<string, unknown>;
  /** Data root per view surface, keyed by surface id and surface name. */
  surfaces: Record<string, unknown>;
  role: string;
  roles: string[];
  seed: number;
}

export interface DeriveFixturesOptions { role: string | typeof anonymousRole; seed?: number | undefined }

type QueryNode = Extract<Node, { kind: "query" }>;

const firstNames = ["Alex", "Priya", "Marcus", "Elena", "Jordan", "Naomi", "Theo", "Ivy", "Samuel", "Lucia", "Omar", "Grace"];
const lastNames = ["Morgan", "Patel", "Okafor", "Rivera", "Lindqvist", "Chen", "Abara", "Novak", "Whitfield", "Duarte", "Haddad", "Kimura"];
const places = ["Northstar", "Garden Room", "Harbor House", "Cedar Hall", "Lantern Court", "Meridian", "Alder Lodge", "Summit Terrace"];
const words = ["Standard", "Premier", "Founding", "Resident", "Seasonal", "Classic", "Signature", "Heritage"];
const statuses = ["active", "pending", "approved", "open", "paid", "scheduled"];
const sentences = [
  "A calm evening of conversation, music, and a seasonal menu.",
  "Reviewed by the committee and ready for the next step.",
  "Shared with every member household earlier this week.",
  "Reserve early; seating is limited to the main room.",
];
const baseTime = Date.UTC(2026, 2, 14, 18, 30, 0);

function hash(value: string): number {
  let result = 2166136261;
  for (const character of value) { result ^= character.codePointAt(0)!; result = Math.imul(result, 16777619) >>> 0; }
  return result >>> 0;
}

function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(values: readonly T[], next: () => number): T { return values[Math.floor(next() * values.length)]!; }
function slug(value: string): string { return value.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); }
function title(value: string): string { return value.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").replace(/^./, (character) => character.toUpperCase()); }

interface Synthesis { next: () => number; index: number; nodes: ReadonlyMap<string, Node>; depth: number }

function stringValue(field: string, context: Synthesis): string {
  const lower = field.toLowerCase();
  const first = pick(firstNames, context.next);
  const last = pick(lastNames, context.next);
  if (lower === "id" || lower.endsWith("id")) return `${slug(field.replace(/id$/i, "") || "record")}-${context.index + 1}`;
  if (lower.includes("email")) return `${first.toLowerCase()}.${last.toLowerCase()}@example.com`;
  if (lower.includes("phone")) return `+1 555 01${String(context.index + 10).padStart(2, "0")}`;
  if (lower.includes("url") || lower.includes("link")) return `https://example.com/${slug(field)}/${context.index + 1}`;
  if (lower.includes("status")) return statuses[context.index % statuses.length]!;
  if (lower.includes("plan") || lower.includes("category") || lower.includes("tier") || lower.includes("kind") || lower.includes("relationship") || lower.includes("period")) return `${pick(words, context.next)} ${title(field.replace(/name$/i, ""))}`.trim();
  if (lower.includes("description") || lower.includes("copy") || lower.includes("body") || lower.includes("note") || lower.includes("summary") || lower.includes("message")) return pick(sentences, context.next);
  if (lower.includes("headline") || lower.includes("title") || lower.includes("subject")) return `${pick(places, context.next)} ${title(field)}`;
  if (lower.includes("household") || lower.includes("venue") || lower.includes("group") || lower.includes("event") || lower.includes("place") || lower.includes("club")) return `${pick(places, context.next)}${lower.includes("name") ? "" : ` ${title(field)}`}`;
  if (lower.includes("name") || lower.includes("author") || lower.includes("applicant") || lower.includes("member") || lower.includes("owner")) return `${first} ${last}`;
  if (lower.includes("city")) return pick(["São Paulo", "Lisbon", "Nairobi", "Oslo", "Kyoto", "Toronto"], context.next);
  return `${title(field)} ${context.index + 1}`;
}

function integerValue(field: string, context: Synthesis): number {
  const lower = field.toLowerCase();
  const base = Math.floor(context.next() * 9) + 1;
  if (lower.includes("cents")) return (base * 25 + context.index * 10) * 100;
  if (lower.includes("capacity") || lower.includes("limit")) return 40 + base * 20;
  if (lower.includes("count") || lower.includes("seats") || lower.includes("booked") || lower.includes("quantity")) return base + context.index;
  if (lower.includes("year")) return 2020 + base;
  if (lower.includes("age")) return 20 + base * 4;
  return base * 10 + context.index;
}

function dateValue(field: string, context: Synthesis, kind: "date" | "timestamp"): string {
  const lower = field.toLowerCase();
  const direction = lower.includes("due") || lower.includes("starts") || lower.includes("ends") || lower.includes("expires") || lower.includes("upcoming") ? 1 : -1;
  const days = direction * (context.index * 7 + Math.floor(context.next() * 5) + 1);
  const value = new Date(baseTime + days * 86_400_000 + (lower.includes("ends") ? 3 * 3_600_000 : 0));
  return kind === "date" ? value.toISOString().slice(0, 10) : value.toISOString();
}

export function synthesizeValue(type: TypeExpression, field: string, context: Synthesis): unknown {
  if (context.depth > 6) return null;
  switch (type.kind) {
    case "primitive":
      switch (type.name) {
        case "string": return stringValue(field, context);
        case "integer": return integerValue(field, context);
        case "decimal": return Math.round((integerValue(field, context) + context.next()) * 100) / 100;
        case "boolean": return (context.index + Math.floor(context.next() * 2)) % 3 !== 1;
        case "date": return dateValue(field, context, "date");
        case "timestamp": return dateValue(field, context, "timestamp");
      }
      return null;
    case "literal": return type.value;
    case "named": {
      const node = context.nodes.get(type.typeId);
      return node?.kind === "type" ? synthesizeValue(node.value, field, { ...context, depth: context.depth + 1 }) : `${title(field)} ${context.index + 1}`;
    }
    case "optional": return context.index % 3 === 2 ? null : synthesizeValue(type.value, field, { ...context, depth: context.depth + 1 });
    case "list": return [0, 1].map((offset) => synthesizeValue(type.item, field, { ...context, index: context.index + offset, depth: context.depth + 1 }));
    case "reference": {
      const entity = context.nodes.get(type.entityId);
      return `${slug(entity?.kind === "entity" ? entity.name : type.entityId)}-${context.index + 1}`;
    }
    case "object": return Object.fromEntries(type.fields.map((member) => [member.name, synthesizeValue(member.valueType, member.name, { ...context, depth: context.depth + 1 })]));
    case "union": return synthesizeValue(type.members[0]!, field, { ...context, depth: context.depth + 1 });
  }
  return null;
}

function queryItemType(query: QueryNode, application: ApplicationIr, nodes: ReadonlyMap<string, Node>): TypeExpression {
  if (query.resultType) return query.resultType;
  const source = application.edges.find((edge) => edge.kind === "reads" && edge.from === query.id);
  const entity = source ? nodes.get(source.to) : undefined;
  const fields: Array<{ name: string; valueType: TypeExpression }> = [{ name: "id", valueType: { kind: "primitive", name: "string" } }];
  if (query.selections.length > 0) {
    for (const selection of query.selections) fields.push({ name: selection.name, valueType: { kind: "primitive", name: "string" } });
  } else if (entity) {
    for (const edge of application.edges) {
      if (edge.kind !== "contains" || edge.from !== entity.id) continue;
      const field = nodes.get(edge.to);
      if (field?.kind === "field") fields.push({ name: field.name, valueType: field.valueType });
    }
  }
  return { kind: "object", fields };
}

function pageLimit(query: QueryNode): number {
  const limit = query.parameters.find((parameter) => parameter.name === "limit")?.defaultValue;
  return typeof limit === "number" && Number.isInteger(limit) && limit > 0 ? limit : 50;
}

export function synthesizeQueryResult(query: QueryNode, application: ApplicationIr, seed: number): unknown {
  const nodes = new Map(application.nodes.map((node) => [node.id, node]));
  const item = queryItemType(query, application, nodes);
  const next = random(hash(`${seed}:${query.id}`));
  const one = (index: number) => synthesizeValue(item, query.name, { next, index, nodes, depth: 0 });
  if (query.cardinality === "one") return one(0);
  if (query.cardinality === "optionalOne") return one(0);
  const count = Math.min(3, pageLimit(query));
  const items = Array.from({ length: count }, (_, index) => one(index));
  if (query.cardinality === "many") return items;
  const page: PreviewPage<unknown> = { items, pageInfo: { limit: pageLimit(query), offset: 0, hasMore: false }, total: items.length };
  return page;
}

/** Role names declared by the application, in declaration order. */
export function availableRoles(application: ApplicationIr | undefined): string[] {
  const nodes = Array.isArray(application?.nodes) ? application.nodes : [];
  return nodes.flatMap((node) => node.kind === "role" ? [node.name] : []);
}

function boundQuery(surfaceId: string, application: ApplicationIr, nodes: ReadonlyMap<string, Node>): QueryNode | undefined {
  let current = application.edges.find((edge) => edge.kind === "binds" && edge.from === surfaceId)?.to;
  for (let hops = 0; current && hops < 4; hops += 1) {
    const node = nodes.get(current);
    if (node?.kind === "query") return node;
    if (node?.kind !== "serverState") return undefined;
    current = application.edges.find((edge) => edge.kind === "binds" && edge.from === node.id)?.to;
  }
  return undefined;
}

function principalFor(application: ApplicationIr, nodes: ReadonlyMap<string, Node>, role: string, seed: number): PreviewPrincipal {
  const session = application.nodes.find((node) => node.kind === "sessionState");
  const represented = session ? application.edges.find((edge) => edge.kind === "represents" && edge.from === session.id)?.to : undefined;
  const identity = (represented ? nodes.get(represented) : undefined) ?? application.nodes.find((node) => node.kind === "identity");
  const next = random(hash(`${seed}:principal:${role}`));
  const principal: PreviewPrincipal = { id: `preview-${slug(role)}`, roles: [role] };
  if (identity?.kind === "identity") {
    for (const claim of identity.claims) {
      if (claim.name === "roles" || claim.name === "id") continue;
      const context: Synthesis = { next, index: 0, nodes, depth: 0 };
      principal[claim.name] = claim.name.toLowerCase().includes("email")
        ? `${slug(role)}@example.com`
        : claim.many ? [synthesizeValue(claim.valueType, claim.name, context)] : synthesizeValue(claim.valueType, claim.name, context);
    }
  }
  return principal;
}

export function deriveFixtures(application: ApplicationIr, options: DeriveFixturesOptions): PreviewFixtures {
  const seed = options.seed ?? 1;
  const nodes = new Map(application.nodes.map((node) => [node.id, node]));
  const roles = availableRoles(application);
  const queries: Record<string, unknown> = {};
  const surfaces: Record<string, unknown> = {};
  let data: unknown;
  for (const view of application.nodes) {
    if (view.kind !== "view") continue;
    const query = boundQuery(view.id, application, nodes);
    if (!query) continue;
    queries[query.name] ??= synthesizeQueryResult(query, application, seed);
    queries[query.id] = queries[query.name];
    surfaces[view.id] = queries[query.name];
    surfaces[view.name] = queries[query.name];
    data ??= queries[query.name];
  }
  const session: PreviewFixtures["session"] = options.role === anonymousRole ? {} : { principal: principalFor(application, nodes, options.role, seed) };
  return { data: data ?? { items: [], pageInfo: { limit: 50, offset: 0, hasMore: false }, total: 0 }, session, state: {}, queries, surfaces, role: options.role, roles, seed };
}
