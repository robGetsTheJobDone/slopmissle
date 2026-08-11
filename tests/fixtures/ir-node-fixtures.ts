import { canonicalNodeCatalog, nodeSchema, type Node, type NodeKind } from "@slopmissle/ir";

const omit = Symbol("omit fixture value");

function stringValue(key: string): string {
  if (key === "id" || key.endsWith("Id")) return "fixture.reference";
  if (key.toLowerCase().includes("key")) return "FIXTURE_KEY";
  if (key.toLowerCase().includes("url") || key === "endpoint" || key === "source") return "https://example.com";
  if (key === "cron") return "* * * * *";
  if (key === "path") return "/fixture";
  if (key === "method") return "GET";
  return "fixture";
}

function valueFor(schema: any, key = "", depth = 0): unknown {
  const definition = schema._def ?? schema.def;
  switch (schema.constructor.name) {
    case "ZodOptional":
    case "ZodDefault": return omit;
    case "ZodString": return stringValue(key);
    case "ZodNumber": return 1;
    case "ZodBoolean": return true;
    case "ZodNull": return null;
    case "ZodLiteral": return [...definition.values][0];
    case "ZodEnum": return Object.values(definition.entries)[0];
    case "ZodRecord": return {};
    case "ZodArray": {
      const item = valueFor(definition.element, `${key}Item`, depth + 1);
      return item === omit ? [] : [item];
    }
    case "ZodLazy": return depth > 5 ? { kind: "literal", value: null } : valueFor(definition.getter(), key, depth + 1);
    case "ZodUnion":
    case "ZodDiscriminatedUnion": return valueFor((definition.options ?? schema.options)[0], key, depth + 1);
    case "ZodObject": {
      const value: Record<string, unknown> = {};
      for (const [member, memberSchema] of Object.entries(schema.shape)) {
        const fixture = valueFor(memberSchema, member, depth + 1);
        if (fixture !== omit) value[member] = fixture;
      }
      return value;
    }
    default: throw new Error(`Unsupported fixture schema ${schema.constructor.name}`);
  }
}

export const rawNodeFixtures = Object.fromEntries(nodeSchema.options.map((option) => {
  const kind = option.shape.kind.value as NodeKind;
  const fixture = valueFor(option) as Record<string, unknown>;
  fixture.id = `node.${kind.replace(/[A-Z]/g, (letter: string) => `-${letter.toLowerCase()}`)}`;
  if (kind === "designToken") Object.assign(fixture, { role: "color.primary", values: [{ mode: "light", value: "#fff" }, { mode: "dark", value: "#000" }] });
  if (kind === "asset") fixture.mediaTypes = ["image/png"];
  if (kind === "deprecation") fixture.removeAfter = "2030-01-01";
  return [kind, fixture];
})) as Record<NodeKind, unknown>;

type ParsedNodeFixtures = { [Kind in NodeKind]: Extract<Node, { kind: Kind }> };

export const parsedNodeFixtures = Object.fromEntries(nodeSchema.options.map((option) => {
  const kind = option.shape.kind.value as NodeKind;
  return [kind, option.parse(rawNodeFixtures[kind])];
})) as ParsedNodeFixtures;

if (Object.keys(rawNodeFixtures).length !== Object.keys(canonicalNodeCatalog).length) {
  throw new Error("Node fixture catalog is incomplete");
}
