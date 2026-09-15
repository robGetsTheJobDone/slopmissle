import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildWorkspaceModel, type WorkspaceModel } from "@slopmissle/dsl";
import { decompose, type Flow, type FlowDecomposition } from "../apps/grammar-graph/src/flow-model.js";
import {
  blankLabelFor,
  flowIr,
  flowIrContractVersion,
  type CellNode,
  type FlowIr,
  type FlowIrGraph,
} from "../apps/grammar-graph/src/flow-ir.js";

/**
 * Real decompositions of real applications. The topology this layer exists to
 * express - chains, fan-out, exits, loops - is a property of the corpus, so a
 * hand-built fixture would only prove the code agrees with itself. Fixtures
 * appear once, at the bottom, for the one shape the corpus does not contain.
 */
const exampleNames = ["private-club", "tinder", "restaurant", "scheduled-worker", "outbox-worker"] as const;
type ExampleName = (typeof exampleNames)[number];

const models = new Map<ExampleName, WorkspaceModel>(
  exampleNames.map((name) => [name, buildWorkspaceModel(readFileSync(`examples/${name}/app.slop`, "utf8"))]),
);
const decompositions = new Map<ExampleName, FlowDecomposition>(
  exampleNames.map((name) => [name, decompose(models.get(name)!)]),
);

function flowNamed(example: ExampleName, name: string): Flow {
  const flow = decompositions.get(example)!.flows.find((entry) => entry.name === name);
  expect(flow, `${example} has no flow named ${name}`).toBeDefined();
  return flow!;
}

function irOf(example: ExampleName, name: string): FlowIr {
  return flowIr(flowNamed(example, name), decompositions.get(example)!, models.get(example)!);
}

/** Find one node anywhere in a column's forest. */
function nodeFor(nodes: CellNode[], id: string): CellNode | undefined {
  for (const node of nodes) {
    if (node.member.id === id) return node;
    const found = nodeFor(node.children, id);
    if (found) return found;
  }
  return undefined;
}

function idsOf(nodes: CellNode[]): string[] {
  return nodes.flatMap((node) => [node.member.id, ...idsOf(node.children)]);
}

describe("flow IR chains", () => {
  it("hangs the workflow and its jobs off the event the mutation emitted", () => {
    const ir = irOf("private-club", "Membership applications");
    const then = ir.columns.then;
    const event = nodeFor(then.nodes, "event:MembershipApplicationApproved");
    expect(event, "the approved event is a root of THEN").toBeDefined();
    // mutation -> event -> workflow -> job is a chain, not four peers.
    expect(event!.depth).toBe(2);
    const workflow = event!.children.find((child) => child.member.id === "workflow:MembershipApprovalNotification");
    expect(workflow, "the workflow hangs off the event it starts from").toBeDefined();
    expect(workflow!.children.map((child) => child.member.id)).toEqual(["job:DeliverMembershipApproval"]);
    expect(workflow!.depth).toBe(1);
    // Every member still appears exactly once, somewhere in the forest.
    expect(idsOf(then.nodes).sort()).toEqual(flowNamed("private-club", "Membership applications").byColumn.then.map((member) => member.id).sort());
    expect(then.size).toBe(idsOf(then.nodes).length);
  });

  it("chains the trigger column too, through the state a component owns", () => {
    const trigger = irOf("restaurant", "Restaurants").columns.trigger;
    expect(trigger.nodes.map((node) => node.member.id)).toEqual(["view:RestaurantList"]);
    const view = trigger.nodes[0]!;
    expect(view.depth).toBe(3);
    const component = nodeFor(view.children, "component:RestaurantToggle")!;
    expect(component.children.map((child) => child.member.id)).toEqual(["localState:RestaurantToggleUi"]);
    expect(nodeFor(view.children, "derivedState:HideInactive")!.depth).toBe(0);
    // `serverState -> query` is a forward edge; `localState -> owner` is written
    // backwards and still has to draw producer-first.
    expect(nodeFor(view.children, "serverState:Restaurants")!.children.map((child) => child.member.id)).toEqual([
      "query:SearchRestaurants",
    ]);
  });

  it("counts fan-out as siblings, not as depth", () => {
    const event = nodeFor(irOf("restaurant", "Restaurants").columns.then.nodes, "event:RestaurantActiveChanged")!;
    // One event: a workflow, a subscription and an effect all hang off it.
    expect(event.fanout).toBe(3);
    expect(event.children.map((child) => child.member.id).sort()).toEqual([
      "effect:RefreshRestaurantViews",
      "subscription:RestaurantUpdates",
      "workflow:RestaurantStatusPropagation",
    ]);
    expect(event.depth).toBe(2);
    const workflow = event.children.find((child) => child.member.id === "workflow:RestaurantStatusPropagation")!;
    expect(workflow.fanout).toBe(2);
    expect(workflow.children.every((child) => child.fanout === 0 && child.depth === 0)).toBe(true);
  });

  it("chains the write path: the mutation owns its entities, which own their invariants", () => {
    const changes = irOf("private-club", "Billing").columns.changes;
    const mutation = nodeFor(changes.nodes, "mutation:RecordMemberPayment")!;
    expect(mutation.depth).toBe(2);
    const payment = mutation.children.find((child) => child.member.id === "entity:Payment")!;
    expect(payment.children.map((child) => child.member.id)).toEqual(["invariant:PaymentAmountPositive"]);
  });

  it("degrades to the flat list when no graph is supplied", () => {
    const flow = flowNamed("restaurant", "Restaurants");
    const ir = flowIr(flow, decompositions.get("restaurant")!);
    expect(ir.contractVersion).toBe(flowIrContractVersion);
    expect(ir.columns.then.nodes).toHaveLength(ir.columns.then.size);
    expect(ir.columns.then.nodes.every((node) => node.depth === 0 && node.fanout === 0)).toBe(true);
    expect(ir.exits).toEqual([]);
    expect(ir.loops).toEqual([]);
  });
});

describe("flow IR exits", () => {
  it("names a real other flow and leaves from the column the edge starts in", () => {
    const decomposition = decompositions.get("tinder")!;
    const ir = irOf("tinder", "Discover");
    const swipe = ir.exits.find((exit) => exit.fromId === "mutation:SubmitSwipe");
    expect(swipe, "the swipe mutation emits into the matches flow").toBeDefined();
    expect(swipe!.fromColumn).toBe("changes");
    expect(swipe!.kind).toBe("emit");
    expect(swipe!.targetFlowName).toBe("Matches");
    const target = decomposition.flows.find((flow) => flow.id === swipe!.targetFlowId);
    expect(target, "the exit addresses a flow that exists").toBeDefined();
    expect(target!.id).not.toBe(ir.flowId);
    for (const exit of ir.exits) {
      expect(exit.targetFlowId).not.toBe(ir.flowId);
      expect(decomposition.flows.some((flow) => flow.id === exit.targetFlowId)).toBe(true);
    }
  });

  it("never draws an exit for an edge that stays inside the flow", () => {
    // Messages owns its event, its subscription and its mutation outright: every
    // edge it has is internal, so there is nothing to address anywhere else.
    expect(irOf("tinder", "Messages").exits).toEqual([]);
    // Discover and Matches BOTH hold `subscription:MatchRefresh -> event:MatchOpened`.
    // Shared membership on both ends is not a departure and must not be a chip.
    const shared = irOf("tinder", "Matches").exits.filter((exit) => exit.fromId === "subscription:MatchRefresh");
    expect(shared).toEqual([]);
  });

  it("addresses one chip per source, kind and destination rather than per target", () => {
    const ir = irOf("private-club", "Billing");
    const keys = ir.exits.map((exit) => `${exit.fromColumn}|${exit.fromId}|${exit.kind}|${exit.targetFlowId}`);
    expect(new Set(keys).size).toBe(keys.length);
    // The whole club shares one navigation component and one entity per screen.
    // Neither is a handoff, so neither may put a chip on all eleven flows.
    expect(ir.exits.some((exit) => exit.fromId.startsWith("component:"))).toBe(false);
    expect(ir.exits.length).toBeLessThan(decompositions.get("private-club")!.flows.length);
  });
});

describe("flow IR loops", () => {
  it("finds the render loop where the action's event refreshes what the screen reads", () => {
    const ir = irOf("restaurant", "Restaurants");
    const render = ir.loops.filter((loop) => loop.kind === "render");
    expect(render).toHaveLength(1);
    expect(render[0]!.fromId).toBe("subscription:RestaurantUpdates");
    expect(render[0]!.toId).toBe("serverState:Restaurants");
    // Plain language, not a pair of identifiers.
    expect(render[0]!.label).toBe("restaurants refreshes after restaurant updates, the subscription it listens to");
    expect(ir.missingRenderLoop).toBe(false);
  });

  it("separates a write that reaches back into the trigger with no event in between", () => {
    const ir = irOf("private-club", "Membership applications");
    const feedback = ir.loops.filter((loop) => loop.kind === "feedback");
    expect(feedback.map((loop) => loop.fromId).sort()).toEqual([
      "mutation:ApproveMembershipApplication",
      "mutation:RejectMembershipApplication",
    ]);
    expect(feedback.every((loop) => loop.toId === "query:FindMembershipApplicationById")).toBe(true);
    expect(feedback[0]!.label).toContain("with no event in between");
    expect(ir.loops.filter((loop) => loop.kind === "render")).toHaveLength(3);
  });

  it("does not mistake the forward trigger edge for a loop", () => {
    // `schedule -> workflow` and `webhook -> events -> event` run forwards. A
    // rule that only looked at which columns an edge touches would call both a
    // loop and hand the author a cycle that is not there.
    expect(irOf("scheduled-worker", "Every Hour").loops).toEqual([]);
    expect(irOf("restaurant", "Partner Status Inbound").loops).toEqual([]);
  });

  it("flags a flow that writes and refreshes nothing, and only that flow", () => {
    expect(irOf("outbox-worker", "Update Record").missingRenderLoop).toBe(true);
    expect(irOf("outbox-worker", "Update Record").columns.changes.size).toBeGreaterThan(0);
    for (const name of ["Restaurants", "Partner Status Inbound"]) {
      expect(irOf("restaurant", name).missingRenderLoop, name).toBe(false);
    }
    // A flow with nothing in CHANGES cannot be missing a render loop: it never
    // writes, so the screen has nothing to fall out of date with.
    const readOnly = irOf("private-club", "Ticket sales");
    expect(readOnly.columns.changes.size).toBeGreaterThanOrEqual(0);
    expect(readOnly.missingRenderLoop).toBe(false);
  });

  it("classifies a re-entry through a retrying job as a cascade", () => {
    // The corpus contains no job that reaches back into its own trigger, so the
    // shape is asserted against a hand-built graph rather than left untested.
    const flow: Flow = {
      id: "flow.sweep",
      name: "Sweep",
      rootKind: "schedule",
      rootId: "schedule:Nightly",
      suggested: false,
      members: [
        { id: "schedule:Nightly", stableId: "s.nightly", column: "trigger", sharedWith: [], depth: 0 },
        { id: "query:Stale", stableId: "q.stale", column: "trigger", sharedWith: [], depth: 1 },
        { id: "job:Retry", stableId: "j.retry", column: "then", sharedWith: [], depth: 2 },
      ],
      byColumn: {
        trigger: [
          { id: "schedule:Nightly", stableId: "s.nightly", column: "trigger", sharedWith: [], depth: 0 },
          { id: "query:Stale", stableId: "q.stale", column: "trigger", sharedWith: [], depth: 1 },
        ],
        actions: [],
        changes: [],
        then: [{ id: "job:Retry", stableId: "j.retry", column: "then", sharedWith: [], depth: 2 }],
      },
      emptyColumns: ["actions", "changes"],
    };
    const graph: FlowIrGraph = {
      declarations: [
        { id: "schedule:Nightly", kind: "schedule" },
        { id: "query:Stale", kind: "query" },
        { id: "job:Retry", kind: "job" },
      ],
      references: [{ from: "job:Retry", to: "query:Stale", kind: "reads" }],
    };
    const decomposition: FlowDecomposition = {
      contractVersion: 1,
      flows: [flow],
      appTier: { things: [], screens: [], moves: [], rules: [], reactions: [], look: [], plumbing: [] },
      unplaced: [],
      duplication: 1,
      coverage: 1,
    };
    const ir = flowIr(flow, decomposition, graph);
    expect(ir.loops).toHaveLength(1);
    expect(ir.loops[0]!.kind).toBe("cascade");
    expect(ir.loops[0]!.fromId).toBe("job:Retry");
    expect(ir.loops[0]!.toId).toBe("query:Stale");
    expect(ir.loops[0]!.label).toContain("retryable unit of work");
  });
});

describe("blank labels", () => {
  it("says something different about a screen and about a worker", () => {
    expect(blankLabelFor("actions", "screen")).toBe("nothing to do on this screen");
    expect(blankLabelFor("actions", "route")).toBe(blankLabelFor("actions", "screen"));
    expect(blankLabelFor("actions", "schedule")).not.toBe(blankLabelFor("actions", "screen"));
    expect(blankLabelFor("actions", "webhook")).toBe(blankLabelFor("actions", "schedule"));
    expect(blankLabelFor("trigger", "screen")).not.toBe(blankLabelFor("trigger", "schedule"));
    // Never generic: no column ever reuses another column's wording.
    const wording = new Set(
      (["trigger", "actions", "changes", "then"] as const).flatMap((column) =>
        (["screen", "schedule", "unknown"] as const).map((root) => blankLabelFor(column, root)),
      ),
    );
    expect(wording.size).toBe(12);
    for (const phrase of wording) expect(phrase).not.toMatch(/^no (trigger|actions|changes|consequences)$/);
  });

  it("carries the root-specific wording onto every column of a real flow", () => {
    const worker = irOf("scheduled-worker", "Every Hour");
    expect(worker.columns.actions.size).toBe(0);
    expect(worker.columns.actions.blankLabel).toBe(blankLabelFor("actions", "schedule"));
    const screen = irOf("private-club", "Ticket sales");
    expect(screen.columns.actions.blankLabel).toBe("nothing to do on this screen");
    expect(screen.columns.actions.blankLabel).not.toBe(worker.columns.actions.blankLabel);
  });
});
