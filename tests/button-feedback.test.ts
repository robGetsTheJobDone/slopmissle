import { describe, expect, it, vi } from "vitest";
import { compile, CompileError } from "@slopmissle/dsl";
import { lowerToUi, parseUiIr } from "@slopmissle/ui";
import { createRuntimeActionStateStore, createRuntimeReactiveViewModel } from "@slopmissle/runtime";
import { createReactDomRendererHost } from "@slopmissle/react-dom";
import { createPreactDomRendererHost } from "@slopmissle/preact-dom";
import { createExpoRendererHost, type ExpoNativePrimitives } from "@slopmissle/expo";

const app = (button: string) => `app Feedback
entity Card { title: string required }
persistence Store { stores Card consistency transactional }
outbox Events { using Store retries 4 backoff exponential }
event Saved { id: string required }
subscription SavedFeed { on Saved }
query Cards: many<object { id: string }> {
  from Card as card
  select { id: card.id }
}
serverState CardList { query Cards refreshOn SavedFeed }
mutation Save(id: string): string {
  transaction {
    emit Saved { id: id }
    return id
  }
}
action SaveCard { invokes Save }
component Panel (cardId: string, locked: boolean) {
  stack vertical {
    ${button}
  }
}
localState Picked { owner Panel field chosen: boolean }
derivedState HasPicked { from Picked compute state.chosen == true exposeTo Panel }
`;

const codes = (source: string): string[] => {
  try { compile(source); } catch (error) {
    if (error instanceof CompileError) return error.diagnostics.map((diagnostic) => diagnostic.code);
    throw error;
  }
  return [];
};

const panel = (button: string) => lowerToUi(compile(app(button))).surfaces.find((surface) => surface.name === "Panel")!;
const control = (button: string) => (panel(button).nodes[0] as { children: unknown[] }).children[0] as any;

describe("disabled buttons in the language", () => {
  it("lowers disabled when to the UI IR control", () => {
    const node = control(`button "Save" disabled when locked { dispatch SaveCard(id: cardId) }`);
    expect(node.disabled.value).toMatchObject({ kind: "path", root: "locked" });
    expect(control(`button "Save" { dispatch SaveCard(id: cardId) }`)).not.toHaveProperty("disabled");
    expect(parseUiIr(JSON.parse(JSON.stringify(lowerToUi(compile(app(`button "Go" disabled when locked { set Picked.chosen = true }`))))))).toBeTruthy();
  });

  it("requires a boolean condition", () => {
    expect(codes(app(`button "Save" disabled when cardId { dispatch SaveCard(id: cardId) }`))).toEqual(["INTERFACE_CONDITION_NOT_BOOLEAN"]);
  });
});

describe("disabled buttons at runtime", () => {
  it("makes the button inoperable while its condition holds", () => {
    const read = (locked: boolean) => (createRuntimeReactiveViewModel(
      panel(`button "Save" disabled when locked { dispatch SaveCard(id: cardId) }`).nodes,
      { roots: { cardId: "a", locked }, actionState: createRuntimeActionStateStore() },
    ).snapshot.tree[0] as any).children[0];
    expect(read(true).interaction.operable).toBe(false);
    expect(read(false).interaction.operable).toBe(true);
  });
});

describe("disabled buttons in hosts", () => {
  const semantics = (operable: boolean) => ({
    nodeId: "node",
    presentation: { recipe: "control", variant: "primary", tone: "accent", emphasis: "high", density: "comfortable", tokenRoles: [] },
    accessibility: { role: "button", label: "Save", live: "off", focus: "automatic", hidden: false },
    interaction: { focusable: true, operable },
    style: { templateId: "template", component: "control", variant: "primary", tokenBindings: {}, tokenValues: {}, properties: {} },
  });
  const binding = (operable: boolean, command: any = { kind: "action", actionId: "action.save", action: "SaveCard", input: {} }) => ({
    label: "Save", command, semantics: semantics(operable), invoke: vi.fn(async () => undefined),
  });

  it.each([
    ["react", () => createReactDomRendererHost() as any],
    ["preact", () => createPreactDomRendererHost() as any],
  ])("disables an inoperable %s control and ignores its presses", (_name, host) => {
    const disabled = binding(false);
    const element = host().createControl(disabled);
    expect(element.props).toMatchObject({ disabled: true, "aria-disabled": "true" });
    const preventDefault = vi.fn();
    element.props.onClick({ preventDefault });
    expect(preventDefault).toHaveBeenCalled();
    expect(disabled.invoke).not.toHaveBeenCalled();
    const link = host().createControl(binding(false, { kind: "navigation", route: "home", arguments: {} }));
    expect(link.props["aria-disabled"]).toBe("true");
    expect(link.props).not.toHaveProperty("disabled");
    const enabled = binding(true);
    const live = host().createControl(enabled);
    expect(live.props).not.toHaveProperty("disabled");
    live.props.onClick({ preventDefault: vi.fn(), button: 0 });
    expect(enabled.invoke).toHaveBeenCalled();
  });

  it("disables an inoperable native control", () => {
    const primitives = { View: "View", Text: "Text", Pressable: "Pressable" } as unknown as ExpoNativePrimitives;
    const host = createExpoRendererHost({ primitives }) as any;
    expect(host.createControl(binding(false)).props.disabled).toBe(true);
    expect(host.createControl(binding(true)).props.disabled).toBe(false);
  });
});
