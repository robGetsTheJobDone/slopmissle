import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildWorkspaceModel, type WorkspaceDeclaration, type WorkspaceModel } from "@slopmissle/dsl";
import {
  columnOf,
  declarationKinds,
  decompose,
  families,
  familyOf,
  flowColumns,
  flowContractVersion,
  suggestFlows,
  tierOf,
  type Flow,
  type FlowColumn,
} from "../apps/grammar-graph/src/flow-model.js";

const exampleNames = [
  "private-club",
  "tinder",
  "restaurant",
  "restaurant-sqlite",
  "feature-flags",
  "outbox-worker",
  "scheduled-worker",
] as const;

type ExampleName = (typeof exampleNames)[number];

const sources = new Map<ExampleName, string>(
  exampleNames.map((name) => [name, readFileSync(new URL(`../examples/${name}/app.slop`, import.meta.url), "utf8")]),
);

const models = new Map<ExampleName, WorkspaceModel>(
  exampleNames.map((name) => [name, buildWorkspaceModel(sources.get(name)!)]),
);

function modelOf(name: ExampleName): WorkspaceModel {
  return models.get(name)!;
}

/**
 * Independent oracle for the kind vocabulary: the leading keyword of every rule
 * in the grammar's `Declaration` union, plus `target` (build targets are
 * surfaced as declarations by the workspace model). Derived from the grammar so
 * a new declaration cannot be added without this module classifying it.
 */
function grammarDeclarationKinds(): Set<string> {
  const grammar = readFileSync(new URL("../packages/dsl/src/slopmissle.langium", import.meta.url), "utf8");
  const union = /^type Declaration = ([^;]+);/m.exec(grammar);
  expect(union).not.toBeNull();
  const kinds = new Set<string>(["target"]);
  for (const type of union![1]!.split("|").map((entry) => entry.trim())) {
    const rule = new RegExp(`^${type} returns [^:]+:([\\s\\S]*?);\\s*$`, "m").exec(grammar);
    expect(rule, `no parser rule for ${type}`).not.toBeNull();
    const body = rule![1]!;
    const head = body.slice(0, body.indexOf("name="));
    for (const keyword of head.matchAll(/'([^']+)'/g)) {
      if (keyword[1] !== "extern") kinds.add(keyword[1]!);
    }
  }
  return kinds;
}

function declarationOfKind(kind: string): WorkspaceDeclaration {
  const span = { start: 0, end: 0, line: 1, column: 1 };
  return {
    id: `${kind}:Probe`,
    stableId: `${kind}.probe`,
    hasAuthoredIdentity: false,
    name: "Probe",
    kind,
    category: "runtime",
    extern: false,
    span,
    nameSpan: span,
    source: "",
    properties: {},
    ui: [],
  };
}

function median(values: number[]): number {
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.floor(sorted.length / 2)]!;
}

function memberIds(flow: Flow): Set<string> {
  return new Set(flow.members.map((member) => member.id));
}

describe("flow-model kind vocabulary", () => {
  const kinds = grammarDeclarationKinds();

  it("classifies exactly the grammar's declaration keywords", () => {
    expect(kinds.size).toBe(78);
    expect([...kinds].sort()).toEqual([...declarationKinds].sort());
  });

  it("maps every grammar declaration kind to a family and a tier", () => {
    for (const kind of kinds) {
      expect(families, kind).toContain(familyOf(kind));
      expect(["app", "flow"], kind).toContain(tierOf(declarationOfKind(kind)));
      const column = columnOf(kind);
      if (column !== undefined) expect(flowColumns, kind).toContain(column);
    }
  });

  it("puts a kind in the flow tier exactly when it has a strip column", () => {
    for (const kind of kinds) {
      expect(tierOf(declarationOfKind(kind)), kind).toBe(columnOf(kind) === undefined ? "app" : "flow");
    }
  });

  it("uses the contract's column table", () => {
    const table: Record<FlowColumn, string[]> = { trigger: [], actions: [], changes: [], then: [] };
    for (const kind of kinds) {
      const column = columnOf(kind);
      if (column) table[column].push(kind);
    }
    expect(table.trigger.sort()).toEqual(["component", "derivedState", "localState", "query", "schedule", "serverState", "view", "webhook"]);
    expect(table.actions.sort()).toEqual(["action"]);
    expect(table.changes.sort()).toEqual(["entity", "invariant", "mutation"]);
    expect(table.then.sort()).toEqual(["effect", "event", "job", "outbox", "subscription", "workflow"]);
  });

  it("keeps roles, capabilities, session state and design furniture out of the flow tier", () => {
    for (const kind of ["role", "capability", "policy", "permission", "authorization", "designToken", "designSystem", "target", "deployment", "persistence", "authentication", "identity", "navigation", "shellLayout", "relation", "sessionState"]) {
      expect(tierOf(declarationOfKind(kind)), kind).toBe("app");
    }
    expect(familyOf("role")).toBe("rules");
    expect(familyOf("capability")).toBe("rules");
    expect(familyOf("designToken")).toBe("look");
    expect(familyOf("target")).toBe("plumbing");
  });

  it("keeps everything an action can hang off inside the flow tier", () => {
    // Regression: excluding `component` severed `view -> component -> action`
    // and drew an empty ACTIONS column for flows that had actions.
    for (const kind of ["view", "component", "localState", "derivedState", "serverState", "query", "action", "mutation", "entity"]) {
      expect(tierOf(declarationOfKind(kind)), kind).toBe("flow");
    }
  });

  it("demotes an outbound webhook to the app tier even though its kind has a column", () => {
    const outbound = { ...declarationOfKind("webhook"), properties: { direction: "sends" } };
    const inbound = { ...declarationOfKind("webhook"), properties: { direction: "receives" } };
    expect(columnOf("webhook")).toBe("trigger");
    expect(tierOf(outbound)).toBe("app");
    expect(tierOf(inbound)).toBe("flow");

    const decomposition = decompose(modelOf("restaurant"));
    const ids = new Set(decomposition.flows.flatMap((flow) => flow.members.map((member) => member.id)));
    expect(ids.has("webhook:RestaurantStatusOutbound")).toBe(false);
    expect(decomposition.appTier.moves.some((entry) => entry.id === "webhook:RestaurantStatusOutbound")).toBe(true);
  });
});

describe("flow-model decomposition over every example", () => {
  it.each(exampleNames)("parses %s without diagnostics", (name) => {
    expect(modelOf(name).diagnostics).toEqual([]);
  });

  it.each(exampleNames)("places every declaration of %s in a flow or the app tier", (name) => {
    const decomposition = decompose(modelOf(name));
    expect(decomposition.contractVersion).toBe(flowContractVersion);
    expect(decomposition.unplaced).toEqual([]);

    const seen = new Set<string>();
    for (const flow of decomposition.flows) for (const member of flow.members) seen.add(member.id);
    for (const family of families) {
      for (const entry of decomposition.appTier[family]) {
        expect(entry.family).toBe(family);
        expect(familyOf(entry.id.slice(0, entry.id.indexOf(":")))).toBe(family);
        expect(seen.has(entry.id), `${entry.id} is both a flow member and app tier`).toBe(false);
        seen.add(entry.id);
      }
    }
    expect(seen.size).toBe(modelOf(name).declarations.length);
  });

  it.each(exampleNames)("reports honest duplication and coverage for %s", (name) => {
    const decomposition = decompose(modelOf(name));
    const total = decomposition.flows.reduce((sum, flow) => sum + flow.members.length, 0);
    const distinct = new Set(decomposition.flows.flatMap((flow) => flow.members.map((member) => member.id)));
    expect(decomposition.duplication).toBeCloseTo(total / distinct.size, 2);
    expect(decomposition.duplication).toBeGreaterThanOrEqual(1);
    expect(decomposition.duplication).toBeLessThan(2);
    expect(decomposition.coverage).toBeCloseTo(distinct.size / modelOf(name).declarations.length, 2);
    expect(decomposition.coverage).toBeGreaterThan(0);
    expect(decomposition.coverage).toBeLessThanOrEqual(1);
  });

  it.each(exampleNames)("keeps %s members in their own column, in document order", (name) => {
    const model = modelOf(name);
    const order = new Map(model.declarations.map((declaration, index) => [declaration.id, index]));
    const decomposition = decompose(model);
    for (const flow of decomposition.flows) {
      expect(flow.members.length).toBeGreaterThan(0);
      const fromColumns = flowColumns.flatMap((column) => flow.byColumn[column]);
      expect(new Set(fromColumns.map((member) => member.id))).toEqual(memberIds(flow));
      for (const column of flowColumns) {
        const bucket = flow.byColumn[column];
        for (const member of bucket) {
          expect(member.column).toBe(column);
          expect(columnOf(model.declarations[order.get(member.id)!]!.kind)).toBe(column);
        }
        expect(bucket.map((member) => order.get(member.id)!)).toEqual([...bucket.map((member) => order.get(member.id)!)].sort((a, b) => a - b));
        expect(flow.emptyColumns.includes(column)).toBe(bucket.length === 0);
      }
      const root = flow.members.find((member) => member.id === flow.rootId);
      expect(root?.depth).toBe(0);
    }
  });

  it.each(exampleNames)("records mutual membership in sharedWith for %s", (name) => {
    const decomposition = decompose(modelOf(name));
    const owners = new Map<string, string[]>();
    for (const flow of decomposition.flows) {
      for (const member of flow.members) owners.set(member.id, [...(owners.get(member.id) ?? []), flow.id]);
    }
    for (const flow of decomposition.flows) {
      for (const member of flow.members) {
        expect([...member.sharedWith].sort()).toEqual((owners.get(member.id) ?? []).filter((id) => id !== flow.id).sort());
        expect(member.sharedWith).not.toContain(flow.id);
      }
    }
  });
});

describe("flow roots are entry points, not screens", () => {
  it("decomposes private-club into one flow per routed view", () => {
    const model = modelOf("private-club");
    const decomposition = decompose(model);
    const sizes = decomposition.flows.map((flow) => flow.members.length);

    expect(decomposition.flows).toHaveLength(11);
    expect(decomposition.flows.every((flow) => flow.rootKind === "route")).toBe(true);
    expect(decomposition.flows.map((flow) => flow.name)).toEqual([
      "Membership application",
      "Membership applications",
      "Members",
      "Families",
      "Billing",
      "Events",
      "My bills",
      "Event planning",
      "Ticket sales",
      "Club feed",
      "Administration",
    ]);
    expect(Math.max(...sizes)).toBe(25);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(30);
    expect(median(sizes)).toBe(16);
    expect(decomposition.duplication).toBeCloseTo(1.68, 2);
    expect(decomposition.coverage).toBeCloseTo(0.56, 2);
  });

  it.each([
    ["tinder", 4],
    ["restaurant-sqlite", 2],
  ] as const)("decomposes %s into %i view-rooted flows", (name, count) => {
    const decomposition = decompose(modelOf(name));
    expect(decomposition.flows).toHaveLength(count);
    expect(decomposition.flows.every((flow) => flow.rootKind === "route")).toBe(true);
  });

  it("roots restaurant at its view and its INBOUND webhook only", () => {
    const decomposition = decompose(modelOf("restaurant"));
    expect(decomposition.flows.map((flow) => [flow.rootId, flow.rootKind])).toEqual([
      ["webhook:PartnerStatusInbound", "webhook"],
      ["view:RestaurantList", "route"],
    ]);
  });

  it("reaches restaurant's action and mutation through the component that owns them", () => {
    // `RestaurantList` renders `RestaurantToggle`, and every action hangs off
    // that component. A component-less walk drew both columns blank.
    const flow = decompose(modelOf("restaurant")).flows.find((candidate) => candidate.rootId === "view:RestaurantList")!;
    expect(flow.emptyColumns).toEqual([]);
    expect(flow.byColumn.actions.map((member) => member.id)).toEqual(["action:ToggleRestaurantActive"]);
    expect(flow.byColumn.changes.map((member) => member.id)).toEqual([
      "entity:Restaurant",
      "invariant:RestaurantCapacityPositive",
      "mutation:SetRestaurantActive",
    ]);
    const trigger = flow.byColumn.trigger.map((member) => member.id);
    expect(trigger).toContain("component:RestaurantToggle");
    expect(trigger).toContain("localState:RestaurantToggleUi");
    expect(trigger).toContain("derivedState:HideInactive");
    expect(flow.members).toHaveLength(16);
  });

  it.each([
    ["feature-flags", 1],
    ["outbox-worker", 3],
    ["scheduled-worker", 1],
  ] as const)("still yields %i flow(s) for the view-less example %s", (name, count) => {
    const model = modelOf(name);
    expect(model.declarations.some((declaration) => declaration.kind === "view")).toBe(false);
    const decomposition = decompose(model);
    expect(decomposition.flows).toHaveLength(count);
    expect(decomposition.flows.every((flow) => flow.members.length > 0)).toBe(true);
  });

  it("roots the scheduled worker at its schedule and reaches the job it fires", () => {
    const decomposition = decompose(modelOf("scheduled-worker"));
    const flow = decomposition.flows[0]!;
    expect([flow.rootId, flow.rootKind, flow.name]).toEqual(["schedule:EveryHour", "schedule", "Every Hour"]);
    expect([...memberIds(flow)].sort()).toEqual(["job:SweepExpired", "schedule:EveryHour", "workflow:ExpirySweep"]);
  });

  it("roots the outbox worker at its queue consumers and its command", () => {
    const decomposition = decompose(modelOf("outbox-worker"));
    expect(decomposition.flows.map((flow) => [flow.rootId, flow.rootKind])).toEqual([
      ["workflow:ProjectChanges", "queue"],
      ["mutation:UpdateRecord", "unknown"],
      ["outbox:DurableEvents", "queue"],
    ]);
  });
});

describe("the THEN column is reached by walking event references backwards", () => {
  it.each([
    ["private-club", 9],
    ["tinder", 3],
    ["restaurant", 1],
    ["restaurant-sqlite", 1],
    ["feature-flags", 0],
    ["outbox-worker", 1],
    ["scheduled-worker", 0],
  ] as const)("fills THEN for each of the %i %s flows whose mutations emit events", (name, expected) => {
    const model = modelOf(name);
    const emitters = new Set(
      model.references
        .filter((reference) => reference.kind === "event" && reference.from.startsWith("mutation:"))
        .map((reference) => reference.from),
    );
    const decomposition = decompose(model);
    let checked = 0;
    for (const flow of decomposition.flows) {
      if (!flow.members.some((member) => emitters.has(member.id))) continue;
      checked += 1;
      expect(flow.byColumn.then.length, `${flow.id} has an empty THEN column`).toBeGreaterThan(0);
      expect(flow.emptyColumns).not.toContain("then");
    }
    expect(checked).toBe(expected);
  });

  it("pulls subscriptions, workflows and jobs into a private-club flow through its event", () => {
    const decomposition = decompose(modelOf("private-club"));
    const flow = decomposition.flows.find((candidate) => candidate.rootId === "view:MembershipApplicationReview")!;
    const kinds = new Set(flow.byColumn.then.map((member) => member.id.slice(0, member.id.indexOf(":"))));
    expect(kinds.has("event")).toBe(true);
    expect(kinds.has("subscription")).toBe(true);
    expect(kinds.has("workflow")).toBe(true);
    expect(kinds.has("job")).toBe(true);
  });

  it("finds no flow whose THEN column is unreachable by forward edges alone", () => {
    // Regression guard: workflows only ever point AT their event.
    const model = modelOf("private-club");
    const workflowMembers = decompose(model)
      .flows.flatMap((flow) => flow.byColumn.then)
      .filter((member) => member.id.startsWith("workflow:"));
    expect(workflowMembers.length).toBeGreaterThan(0);
  });
});

describe("app tier holds the furniture, not the flow content", () => {
  it("keeps every private-club role and capability in the app tier, referenced by every flow", () => {
    const decomposition = decompose(modelOf("private-club"));
    const memberIdsEverywhere = new Set(decomposition.flows.flatMap((flow) => flow.members.map((member) => member.id)));
    const rules = decomposition.appTier.rules;
    const roles = rules.filter((entry) => entry.id.startsWith("role:"));
    const capabilities = rules.filter((entry) => entry.id.startsWith("capability:"));

    expect(roles).toHaveLength(6);
    expect(capabilities).toHaveLength(8);
    for (const entry of [...roles, ...capabilities]) {
      expect(memberIdsEverywhere.has(entry.id), `${entry.id} leaked into a flow`).toBe(false);
    }
    expect(roles.every((entry) => entry.flowCount === decomposition.flows.length)).toBe(true);
    expect(capabilities.filter((entry) => entry.flowCount === decomposition.flows.length)).toHaveLength(7);
  });

  it("files design tokens under look without attaching them to flows", () => {
    const decomposition = decompose(modelOf("private-club"));
    const look = decomposition.appTier.look;
    const tokens = look.filter((entry) => entry.id.startsWith("designToken:"));
    expect(tokens).toHaveLength(22);
    // Tokens only reach a flow through designSystem -> target -> persistence,
    // which is three hops away and deliberately not counted.
    expect(tokens.every((entry) => entry.flowCount === 0)).toBe(true);
    // The brand mark, by contrast, is one hop from the shell component.
    expect(look.find((entry) => entry.id === "designAsset:AlderMark")?.flowCount).toBe(11);
    expect(look.find((entry) => entry.id === "designSystem:AlderWeb")?.flowCount).toBe(11);
  });
});

describe("suggestFlows", () => {
  it.each(exampleNames)("proposes a named, scored root for every %s flow", (name) => {
    const suggestions = suggestFlows(modelOf(name));
    expect(suggestions.length).toBeGreaterThan(0);
    for (const suggestion of suggestions) {
      expect(suggestion.proposedName.length).toBeGreaterThan(0);
      expect(suggestion.proposedName).not.toMatch(/[A-Z][a-z]+[A-Z]/);
      expect(suggestion.memberCount).toBeGreaterThan(0);
      expect(suggestion.confidence).toBeGreaterThan(0);
      expect(suggestion.confidence).toBeLessThanOrEqual(1);
    }
    expect(suggestions.map((suggestion) => suggestion.rootId)).toEqual(decompose(modelOf(name)).flows.map((flow) => flow.rootId));
  });

  it("takes the proposed name from the root's title, falling back to its name", () => {
    const club = suggestFlows(modelOf("private-club"));
    expect(club.find((suggestion) => suggestion.rootId === "view:MemberBills")?.proposedName).toBe("My bills");
    const worker = suggestFlows(modelOf("scheduled-worker"));
    expect(worker[0]?.proposedName).toBe("Every Hour");
  });

  it("lowers confidence when the name would need a conjunction", () => {
    const plain = suggestFlows(buildWorkspaceModel(sources.get("tinder")!));
    const conjoined = suggestFlows(buildWorkspaceModel(sources.get("tinder")!.replace('title "Discover"', 'title "Discover and settings"')));
    const before = plain.find((suggestion) => suggestion.rootId === "view:Discover")!;
    const after = conjoined.find((suggestion) => suggestion.rootId === "view:Discover")!;
    expect(after.proposedName).toBe("Discover and settings");
    expect(after.confidence).toBeLessThan(before.confidence);
    expect(after.memberCount).toBe(before.memberCount);
  });

  it("lowers confidence when one root spans too many entities to name", () => {
    const club = suggestFlows(modelOf("private-club"));
    const billing = club.find((suggestion) => suggestion.rootId === "view:BillingCenter")!;
    const families = club.find((suggestion) => suggestion.rootId === "view:FamilyDirectory")!;
    expect(billing.confidence).toBeLessThan(families.confidence);
  });

  it("is least confident about a fallback root with nothing attached", () => {
    const flags = suggestFlows(modelOf("feature-flags"));
    expect(flags).toHaveLength(1);
    expect(flags[0]!.rootKind).toBe("unknown");
    expect(flags[0]!.confidence).toBeLessThan(0.5);
  });
});

describe("authored flows override the suggestions", () => {
  it("keeps the author's id, name and root, and marks the flow as kept", () => {
    const model = modelOf("private-club");
    const decomposition = decompose(model, [
      { id: "authored.billing", name: "Money in and out", rootId: "view:BillingCenter" },
      { id: "authored.events", name: "Evenings", rootId: "view:EventProgram" },
    ]);
    expect(decomposition.flows.map((flow) => [flow.id, flow.name, flow.rootKind, flow.suggested])).toEqual([
      ["authored.billing", "Money in and out", "route", false],
      ["authored.events", "Evenings", "route", false],
    ]);
    expect(decomposition.unplaced).toEqual([]);
    expect(decomposition.coverage).toBeLessThan(decompose(model).coverage);
  });

  it("ignores authored roots that no longer exist and never deletes declarations", () => {
    const model = modelOf("private-club");
    const decomposition = decompose(model, [
      { id: "authored.gone", name: "Removed", rootId: "view:NoSuchView" },
      { id: "authored.members", name: "Members", rootId: "view:MemberDirectory" },
    ]);
    expect(decomposition.flows.map((flow) => flow.id)).toEqual(["authored.members"]);
    expect(decomposition.unplaced).toEqual([]);
    const placed = new Set([
      ...decomposition.flows.flatMap((flow) => flow.members.map((member) => member.id)),
      ...families.flatMap((family) => decomposition.appTier[family].map((entry) => entry.id)),
    ]);
    expect(placed.size).toBe(model.declarations.length);
  });

  it("falls back to every suggestion when no flow is kept", () => {
    const model = modelOf("tinder");
    expect(decompose(model, []).flows.map((flow) => flow.rootId)).toEqual(decompose(model).flows.map((flow) => flow.rootId));
    expect(decompose(model).flows.every((flow) => flow.suggested)).toBe(true);
  });
});
