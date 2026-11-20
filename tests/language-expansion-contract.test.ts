import { describe, expect, it, vi } from "vitest";
import { compile, semanticRenameReferenceSpans } from "@slopmissle/dsl";
import {
  createRuntimeMutableReactiveValue,
  createRuntimeReactiveViewModel,
} from "@slopmissle/runtime";
import { databaseMutationPlanSchema, executeDatabaseMutationPlan, type DatabaseMutationPlan } from "@slopmissle/relational";
import { lowerToUi } from "@slopmissle/ui";
import { emitTypeScript } from "@slopmissle/typescript";
import {
  createInMemoryRendererTarget,
  inMemoryRendererHost,
  mountRenderer,
  type RendererPlan,
} from "@slopmissle/renderer";

describe("language expansion contracts", () => {
  it("lowers traits, predicates, escaped symbols, query bindings, and recursive mutation conditions", () => {
    const application = compile(`app Matchmaking
trait Timestamped {
  createdAt: timestamp required
  updatedAt: timestamp required
}
entity User with Timestamped { displayName: string required }
entity Swipe { userId: reference<User> required otherUser: reference<User> required verdict: string required }
entity Match { first: reference<User> required second: reference<User> required }
predicate IsPositive(verdict: string) { return verdict == "like" or verdict == "superLike" }
query Reciprocal(userId: reference<User>, otherUser: reference<User>): many<object { id: string }> {
  from Swipe as \`swipe\`
  where \`swipe\`.userId == otherUser and \`swipe\`.otherUser == userId and IsPositive(\`swipe\`.verdict)
  select { id: \`swipe\`.id }
}
mutation RecordSwipe(userId: reference<User>, otherUser: reference<User>) {
  transaction {
    let reciprocal = query Reciprocal(userId, otherUser)
    if reciprocal.count > 0 {
      create Match { first: userId second: otherUser }
    } else {
      assert reciprocal.count == 0 message "reciprocal query is inconsistent"
    }
  }
}
entity \`order\` { \`select\`: string required }
persistence Main { stores User, Swipe, Match, \`order\` consistency transactional }
schedulerAdapter Jobs {
  protocol postgres
  url \`DATABASE_URL\`
  batchSize 1
  lease 1 minutes
  pollInterval 1 seconds
}
deployment Runtime { environment production bindScheduler Jobs }
component Aligned { stack vertical align \`where\` { text "aligned" } }
target Local { persistence Main dialect sqlite deployment Runtime }
`);

    const user = application.nodes.find((node) => node.kind === "entity" && node.name === "User")!;
    const fields = application.edges
      .filter((edge) => edge.kind === "contains" && edge.from === user.id)
      .map((edge) => application.nodes.find((node) => node.id === edge.to)?.name);
    expect(fields).toEqual(["createdAt", "updatedAt", "displayName"]);
    expect(application.nodes).toContainEqual(expect.objectContaining({ kind: "function", name: "IsPositive", resultType: { kind: "primitive", name: "boolean" } }));
    expect(application.nodes).toContainEqual(expect.objectContaining({ kind: "entity", name: "order" }));
    expect(application.nodes).toContainEqual(expect.objectContaining({ kind: "schedulerAdapter", connectionConfigurationKey: "DATABASE_URL" }));
    expect(application.nodes).toContainEqual(expect.objectContaining({ kind: "component", name: "Aligned", renderTree: [expect.objectContaining({ alignment: "where" })] }));
    const mutation = application.nodes.find((node) => node.kind === "mutation" && node.name === "RecordSwipe");
    expect(mutation).toMatchObject({
      statements: [
        { kind: "let", name: "reciprocal", value: { kind: "query" } },
        { kind: "if", then: [{ kind: "create" }], otherwise: [{ kind: "assert" }] },
      ],
    });
    expect(application.provider?.expressions).toContainEqual(expect.objectContaining({
      ownerId: "mutation.record-swipe",
      location: "statement.1.condition",
      expression: expect.objectContaining({ valueType: { kind: "primitive", name: "boolean" } }),
    }));
    const generated = emitTypeScript(application);
    expect(generated).toContain("if (");
    expect(generated).toContain("reciprocal.length > 0");

    const callSource = `app CallableReferences
predicate Positive(value: integer) { return value > 0 }
function Use(value: integer): boolean { return Positive(value) }
`;
    const spans = semanticRenameReferenceSpans(callSource, {
      name: "Positive",
      declarationOffset: callSource.indexOf("predicate Positive"),
    });
    expect(spans.map((span) => callSource.slice(span.start, span.end))).toEqual(["Positive", "Positive"]);
  });

  it("executes only the selected database mutation branch", async () => {
    const plan = {
      id: "database-mutation:conditional",
      sourceMutationId: "mutation.conditional",
      name: "Conditional",
      transactional: true,
      inputs: [],
      dependencies: [],
      steps: [{
        kind: "if",
        location: "statement.0",
        sql: 'select true as "ok"',
        parameters: [],
        then: [{ kind: "sql", location: "then", sql: "then", parameters: [] }],
        otherwise: [{ kind: "sql", location: "otherwise", sql: "otherwise", parameters: [] }],
      }],
    } satisfies DatabaseMutationPlan;
    const all = vi.fn(async (sql: string) => sql.includes("true") ? [{ ok: true }] : []);
    await executeDatabaseMutationPlan(plan, {}, "sqlite", {
      all,
      executeQuery: vi.fn(),
      generateId: () => "generated",
    });
    expect(all.mock.calls.map(([sql]) => sql)).toEqual(['select true as "ok"', "then"]);

    const returning = {
      ...plan,
      id: "database-mutation:conditional-return",
      sourceMutationId: "mutation.conditional-return",
      resultCodec: { kind: "scalar", type: "string" },
      steps: [{
        kind: "if",
        location: "statement.0",
        sql: 'select true as "ok"',
        parameters: [],
        then: [{ kind: "return", location: "then", sql: "then", parameters: [], resultCodec: { kind: "scalar", type: "string" } }],
        otherwise: [{ kind: "return", location: "otherwise", sql: "otherwise", parameters: [], resultCodec: { kind: "scalar", type: "string" } }],
      }],
    } as const;
    const parsedReturning = databaseMutationPlanSchema.parse(returning);
    await expect(executeDatabaseMutationPlan(parsedReturning, {}, "sqlite", {
      all: vi.fn(async (sql: string) => sql.includes("true") ? [{ ok: true }] : [{ value: "matched" }]),
      executeQuery: vi.fn(),
      generateId: () => "generated",
    })).resolves.toBe("matched");
  });

  it("updates local state synchronously and dispatches a threshold release", async () => {
    const state = createRuntimeMutableReactiveValue({ offsetX: 0 });
    const model = createRuntimeReactiveViewModel([], { roots: { state } });
    model.setLocalState("local-state.deck-drag", "offsetX", 42);
    expect(state.read()).toEqual({ offsetX: 42 });
    model.dispose();

    const application = compile(`app Gestures
designToken MotionSwipe {
  role "motion.swipe.spring"
  category number
  light 220
  dark 220
}
designToken MotionSwipeDuration {
  role "motion.swipe.duration"
  category duration
  light 180
  dark 180
}
mutation RecordSwipe(\`offsetX\`: decimal, \`velocityX\`: decimal) {
  transaction { assert true message "recorded" }
}
action SubmitSwipe { invokes RecordSwipe }
component Deck {
  gesture drag {
    set DeckDrag.\`offsetX\` from offsetX
    set DeckDrag.\`velocityX\` from velocityX
    threshold 120
    spring MotionSwipe
    duration MotionSwipeDuration
    on release when offsetX > 120 {
      dispatch SubmitSwipe(\`offsetX\`: \`offsetX\`, \`velocityX\`: \`velocityX\`)
    }
    render stack vertical { text state.\`offsetX\` }
  }
  button "Reset" { set DeckDrag.\`offsetX\` = 0.5 }
}
localState DeckDrag {
  owner Deck
  field \`offsetX\`: decimal
  field \`velocityX\`: decimal
}
derivedState Dragging {
  from DeckDrag
  compute state.\`offsetX\` != 0.5 or state.\`velocityX\` != 0.5
  exposeTo Deck
}
`);
    const deck = application.nodes.find((node) => node.kind === "component" && node.name === "Deck");
    expect(deck).toMatchObject({
      renderTree: [
        { kind: "gesture", gesture: "drag", threshold: 120, assignments: [{ field: "offsetX", source: "offsetX" }, { field: "velocityX", source: "velocityX" }], releases: [{ actionId: "action.submit-swipe" }] },
        { kind: "button", handler: { kind: "set", field: "offsetX" } },
      ],
    });
    expect(application.edges).toContainEqual({
      kind: "dispatches",
      from: "component.deck",
      to: "action.submit-swipe",
    });
    const surface = lowerToUi(application).surfaces.find((candidate) => candidate.name === "Deck");
    expect(surface?.nodes[0]).toMatchObject({
      kind: "container",
      interaction: { gesture: { kind: "drag", threshold: 120, springTokenId: "design-token.motion-swipe", durationTokenId: "design-token.motion-swipe-duration", assignments: [{ field: "offsetX" }, { field: "velocityX" }], releases: [{ action: "SubmitSwipe" }] } },
    });

    const plan = {
      schemaVersion: 1,
      surfaceId: "surface.deck",
      surfaceName: "Deck",
      revision: 1,
      capabilities: [],
      nodes: [{
        kind: "container",
        nodeId: "gesture.deck",
        layout: { kind: "overlay" },
        children: [],
        presentation: { recipe: "layout", variant: "default", tone: "neutral", emphasis: "regular", density: "comfortable", tokenRoles: [] },
        accessibility: { role: "group", live: "off", focus: "none", hidden: false },
        interaction: {
          focusable: false,
          operable: false,
          gesture: {
            kind: "drag",
            threshold: 120,
            assignments: [
              { stateId: "local-state.deck-drag", field: "offsetX", source: "offsetX" },
              { stateId: "local-state.deck-drag", field: "velocityX", source: "velocityX" },
            ],
            releases: [{
              source: "offsetX", operator: ">", threshold: 120,
              actionId: "action.submit-swipe", action: "SubmitSwipe",
              arguments: [
                { name: "offsetX", source: "offsetX" },
                { name: "velocityX", source: "velocityX" },
              ],
            }],
          },
        },
      }],
    } satisfies RendererPlan;
    const target = createInMemoryRendererTarget();
    const setState = vi.fn();
    const dispatch = vi.fn();
    mountRenderer(plan, target, inMemoryRendererHost, {
      dispatch, navigate: vi.fn(), setState,
    });
    const rendered = target.nodes[0];
    if (rendered?.kind !== "container") throw new Error("gesture container did not mount");
    rendered.semantics.gesture?.update({ offsetX: 24, offsetY: 2, velocityX: 7, velocityY: 1 });
    expect(setState.mock.calls.map(([command]) => command)).toEqual([
      { kind: "state", stateId: "local-state.deck-drag", field: "offsetX", value: 24 },
      { kind: "state", stateId: "local-state.deck-drag", field: "velocityX", value: 7 },
    ]);
    await rendered.semantics.gesture?.release?.({ offsetX: 100, offsetY: 0, velocityX: 5, velocityY: 0 });
    expect(dispatch).not.toHaveBeenCalled();
    await rendered.semantics.gesture?.release?.({ offsetX: 140, offsetY: 0, velocityX: 8, velocityY: 0 });
    expect(dispatch).toHaveBeenCalledWith({
      kind: "action", actionId: "action.submit-swipe", action: "SubmitSwipe",
      input: { offsetX: 140, velocityX: 8 },
    });
  });

  it("derives classified redaction and permits dimensionless optional alerts", () => {
    const application = compile(`app Privacy
entity Message { body: string required }
mutation Send(body: string) { requires SendMessages transaction { create Message { body: body } } }
identity User { claim email: string }
capability SendMessages
role Member { grants SendMessages }
policy Members { principal User role Member authorizes Send }
audit MessageAudit {
  records Send
  actor principal
  subject input.body
  retain 30 days
  capture input
  whenUnavailable deny
}
classification MessageBody {
  field Message.body
  category sensitive
  residency \`global\`
  retention 30 days
  encryption required
  exportable false
  erasable true
}
observe Send {
  trace transaction
  metric \`sends\` counter
  log inputs
}
`);
    expect(application.nodes).toContainEqual(expect.objectContaining({
      kind: "audit",
      name: "MessageAudit",
      redactInputs: ["body"],
    }));
    expect(application.nodes).toContainEqual(expect.objectContaining({
      kind: "observe",
      name: "Send",
      log: { inputs: true, redact: ["body"] },
    }));

    const dimensionless = compile(`app Dimensionless
mutation Attempts { transaction { assert true message "ok" } }
observe Attempts {
  trace transaction
  metric attempts counter
  log inputs
  alert when attempts > 50 for 10 minutes
}
`);
    expect(dimensionless.nodes).toContainEqual(expect.objectContaining({
      kind: "observe",
      alert: expect.objectContaining({ metric: "attempts", value: 50 }),
    }));
    const observed = dimensionless.nodes.find((node) => node.kind === "observe");
    expect(observed?.kind === "observe" ? observed.alert?.unit : "missing").toBeUndefined();

    expect(() => compile(`app UnsafeTelemetry
entity Message { body: string required }
mutation Send(body: string) { transaction { create Message { body: body } } }
classification MessageBody { field Message.body category sensitive residency \`global\` retention 30 days encryption required exportable false erasable true }
observe Send { trace transaction metric body counter log inputs }
`)).toThrow("CLASSIFIED_FIELD_OBSERVED");
  });
});
