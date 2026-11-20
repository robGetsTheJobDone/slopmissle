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

describe("button feedback in the language", () => {
  it("lowers disabled, pending and inline errors to the UI IR control", () => {
    const node = control(`button "Save" disabled when locked pending "Saving…" errors inline { dispatch SaveCard(id: cardId) }`);
    expect(node.pendingLabel).toBe("Saving…");
    expect(node.showErrors).toBe(true);
    expect(node.disabled.value).toMatchObject({ kind: "path", root: "locked" });
    expect(parseUiIr(JSON.parse(JSON.stringify(lowerToUi(compile(app(`button "Save" pending "Saving…" { dispatch SaveCard(id: cardId) }`))))))).toBeTruthy();
    const plain = control(`button "Save" { dispatch SaveCard(id: cardId) }`);
    expect(plain).not.toHaveProperty("disabled");
    expect(plain).not.toHaveProperty("pendingLabel");
    expect(plain).not.toHaveProperty("showErrors");
  });

  it("checks the condition type and refuses feedback without a dispatch", () => {
    expect(codes(app(`button "Save" disabled when cardId { dispatch SaveCard(id: cardId) }`))).toEqual(["INTERFACE_CONDITION_NOT_BOOLEAN"]);
    expect(codes(app(`button "Go" pending "Going…" { set Picked.chosen = true }`))).toContain("BUTTON_FEEDBACK_WITHOUT_DISPATCH");
    expect(codes(app(`button "Go" errors inline { set Picked.chosen = true }`))).toContain("BUTTON_FEEDBACK_WITHOUT_DISPATCH");
    expect(codes(app(`button "Go" disabled when locked { set Picked.chosen = true }`))).not.toContain("BUTTON_FEEDBACK_WITHOUT_DISPATCH");
    // The new words stay usable as field names.
    expect(codes(`app Words\nentity Job { pending: boolean required errors: integer required inline: string required }\n`)).toEqual([]);
  });

  it("rejects a forged UI IR that puts feedback on a navigation control", () => {
    const ui = lowerToUi(compile(app(`button "Go" disabled when locked { set Picked.chosen = true }`)));
    const forged = JSON.parse(JSON.stringify(ui));
    forged.surfaces.find((surface: any) => surface.name === "Panel").nodes[0].children[0].pendingLabel = "Going…";
    expect(() => parseUiIr(forged)).toThrow(/Pending and error feedback require an action control/);
  });
});

describe("button feedback at runtime", () => {
  const button = `button "Save" disabled when locked pending "Saving…" errors inline { dispatch SaveCard(id: cardId) }`;
  const model = (roots: Record<string, unknown>) => {
    const actionState = createRuntimeActionStateStore();
    const view = createRuntimeReactiveViewModel(panel(button).nodes, { roots, actionState });
    const read = () => (view.snapshot.tree[0] as any).children[0];
    return { actionState, view, read };
  };

  it("disables the button while its condition holds", () => {
    expect(model({ cardId: "a", locked: true }).read().interaction.operable).toBe(false);
    expect(model({ cardId: "a", locked: false }).read().interaction.operable).toBe(true);
  });

  it("swaps the label while its own dispatch runs and shows its failure", async () => {
    const { actionState, view, read } = model({ cardId: "a", locked: false });
    expect(read().label).toBe("Save");
    const invocation = actionState.begin("SaveCard", { id: "a" });
    expect(read()).toMatchObject({ label: "Saving…", accessibility: { label: "Saving…" }, interaction: { operable: false } });
    // Another card's dispatch is not this button's.
    actionState.begin("SaveCard", { id: "b" });
    invocation.fail(new Error("Card is locked elsewhere"));
    expect(read()).toMatchObject({ label: "Save", error: "Card is locked elsewhere", interaction: { operable: true } });
    const retry = actionState.begin("SaveCard", { id: "a" });
    retry.succeed("a");
    expect(read()).not.toHaveProperty("error");
    view.dispose();
  });
});

describe("button feedback in hosts", () => {
  const semantics = (operable: boolean) => ({
    nodeId: "node",
    presentation: { recipe: "control", variant: "primary", tone: "accent", emphasis: "high", density: "comfortable", tokenRoles: [] },
    accessibility: { role: "button", label: "Save", live: "off", focus: "automatic", hidden: false },
    interaction: { focusable: true, operable },
    style: { templateId: "template", component: "control", variant: "primary", tokenBindings: {}, tokenValues: {}, properties: {} },
  });
  const binding = (operable: boolean, error?: string, command: any = { kind: "action", actionId: "action.save", action: "SaveCard", input: {} }) => ({
    label: "Save", command, semantics: semantics(operable), invoke: vi.fn(async () => undefined), ...(error === undefined ? {} : { error }),
  });

  it.each([
    ["react", () => createReactDomRendererHost() as any],
    ["preact", () => createPreactDomRendererHost() as any],
  ])("disables an inoperable %s control and shows its error", (_name, host) => {
    const disabled = binding(false);
    const element = host().createControl(disabled);
    expect(element.props).toMatchObject({ disabled: true, "aria-disabled": "true" });
    const preventDefault = vi.fn();
    element.props.onClick({ preventDefault });
    expect(preventDefault).toHaveBeenCalled();
    expect(disabled.invoke).not.toHaveBeenCalled();
    const link = host().createControl(binding(false, undefined, { kind: "navigation", route: "home", arguments: {} }));
    expect(link.props["aria-disabled"]).toBe("true");
    expect(link.props).not.toHaveProperty("disabled");
    const failed = host().createControl(binding(true, "It broke"));
    const [control, message] = failed.props.children;
    expect(control.props).not.toHaveProperty("disabled");
    expect(message.props).toMatchObject({ role: "alert", "data-slopmissle-control-error": "", children: "It broke" });
    const enabled = binding(true);
    host().createControl(enabled).props.onClick({ preventDefault: vi.fn(), button: 0 });
    expect(enabled.invoke).toHaveBeenCalled();
  });

  it("shows a native control's error beneath it", () => {
    const primitives = { View: "View", Text: "Text", Pressable: "Pressable" } as unknown as ExpoNativePrimitives;
    const host = createExpoRendererHost({ primitives }) as any;
    const [control, message] = host.createControl(binding(true, "It broke")).props.children;
    expect(control.props.disabled).toBe(false);
    expect(message.props).toMatchObject({ accessibilityRole: "alert", children: "It broke" });
    expect(host.createControl(binding(false)).props.disabled).toBe(true);
  });
});
