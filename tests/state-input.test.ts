import { describe, expect, it, vi } from "vitest";
import { compile, CompileError } from "@slopmissle/dsl";
import { lowerToUi, parseUiIr } from "@slopmissle/ui";
import { createRuntimeReactiveViewModel } from "@slopmissle/runtime";
import { createInMemoryRendererTarget, inMemoryRendererHost, mountReactiveRenderer, snapshotInMemoryRenderer } from "@slopmissle/renderer";
import { createReactDomRendererHost } from "@slopmissle/react-dom";
import { createPreactDomRendererHost } from "@slopmissle/preact-dom";
import { createExpoRendererHost, type ExpoNativePrimitives } from "@slopmissle/expo";

const app = (inputs: string, fields = "field query: string\n  field count: integer\n  field score: decimal\n  field urgent: boolean\n  field tags: list<string>") => `app Filters
component Finder {
  stack vertical {
    ${inputs}
  }
}
localState Search {
  owner Finder
  ${fields}
}
derivedState Searching { from Search compute state.query != "" exposeTo Finder }
`;

const codes = (source: string): string[] => {
  try { compile(source); } catch (error) {
    if (error instanceof CompileError) return error.diagnostics.map((diagnostic) => diagnostic.code);
    throw error;
  }
  return [];
};
const inputs = (source: string) => (lowerToUi(compile(source)).surfaces[0]!.nodes[0] as { children: any[] }).children;

describe("local state inputs in the language", () => {
  it("lowers each field type to its input kind", () => {
    const lowered = inputs(app(`input Search.query label "Search" placeholder "Name"
    input Search.count
    input Search.score
    input Search.urgent label "Urgent only"`));
    expect(lowered.map((node) => [node.kind, node.inputType])).toEqual([
      ["input", "text"], ["input", "integer"], ["input", "decimal"], ["input", "boolean"],
    ]);
    expect(lowered[0]).toMatchObject({
      stateId: "local-state.search", field: "query", label: "Search", placeholder: "Name",
      value: { value: { kind: "path", root: "state", segments: ["query"] } },
      accessibility: { label: "Search" },
    });
    expect(lowered[1]).not.toHaveProperty("label");
    const ui = lowerToUi(compile(app(`input Search.query`)));
    expect(ui.capabilities).toContain("forms");
    expect(parseUiIr(JSON.parse(JSON.stringify(ui)))).toEqual(ui);
  });

  it("only types into a typeable field the component owns", () => {
    expect(codes(app(`input Search.missing`))).toEqual(["UNKNOWN_INTERFACE_PATH"]);
    expect(codes(app(`input Search.tags`))).toEqual(["INPUT_FIELD_NOT_TYPEABLE"]);
    expect(codes(`app Filters
component Finder { stack vertical { text "x" } }
component Other { stack vertical { input Search.query } }
localState Search { owner Finder field query: string }
derivedState Searching { from Search compute state.query != "" exposeTo Finder }
`)).toContain("UNKNOWN_INTERFACE_PATH");
  });
});

describe("local state inputs at runtime", () => {
  it("shows the field's value and writes typed values back", async () => {
    const ui = lowerToUi(compile(app(`input Search.query label "Search"
    input Search.count`)));
    const model = createRuntimeReactiveViewModel(ui.surfaces[0]!.nodes, { roots: { state: { query: "mara" } } });
    const target = createInMemoryRendererTarget();
    const setState = vi.fn();
    mountReactiveRenderer(model, { surfaceId: "surface", surfaceName: "Finder", capabilities: ui.capabilities }, target, inMemoryRendererHost, { dispatch: vi.fn(), navigate: vi.fn(), setState });
    const [query, count] = (target.nodes[0] as any).children;
    expect(query.binding).toMatchObject({ inputType: "text", value: "mara", label: "Search" });
    // A field not yet typed into is empty.
    expect(count.binding).toMatchObject({ inputType: "integer", value: null });
    await query.binding.change("theo");
    expect(setState).toHaveBeenCalledWith({ kind: "state", stateId: "local-state.search", field: "query", value: "theo" });
    expect(JSON.stringify(snapshotInMemoryRenderer(target))).toContain('"kind":"input"');
    expect(JSON.stringify(snapshotInMemoryRenderer(target))).not.toContain("change");
    model.dispose();
  });

  it("rejects a host that cannot draw inputs, and a dispatcher without local state", async () => {
    const ui = lowerToUi(compile(app(`input Search.query`)));
    const model = createRuntimeReactiveViewModel(ui.surfaces[0]!.nodes, { roots: { state: {} } });
    const { createInput: _drop, ...hostWithoutInputs } = inMemoryRendererHost;
    expect(() => mountReactiveRenderer(model, { surfaceId: "s", surfaceName: "Finder", capabilities: ui.capabilities }, createInMemoryRendererTarget(), hostWithoutInputs as never, { dispatch: vi.fn(), navigate: vi.fn() }))
      .toThrow(/cannot draw text inputs/);
    const target = createInMemoryRendererTarget();
    mountReactiveRenderer(model, { surfaceId: "s", surfaceName: "Finder", capabilities: ui.capabilities }, target, inMemoryRendererHost, { dispatch: vi.fn(), navigate: vi.fn() });
    await expect((target.nodes[0] as any).children[0].binding.change("x")).rejects.toThrow(/No local state command handler/);
    model.dispose();
  });
});

describe("local state inputs in hosts", () => {
  const semantics = (operable = true) => ({
    nodeId: "node",
    presentation: { recipe: "control", variant: "input", tone: "neutral", emphasis: "regular", density: "comfortable", tokenRoles: [] },
    accessibility: { role: "none", live: "off", focus: "automatic", hidden: false },
    interaction: { focusable: true, operable },
    style: { templateId: "template", component: "control", variant: "input", tokenBindings: {}, tokenValues: {}, properties: {} },
  });
  const binding = (inputType: string, value: unknown, extra: Record<string, unknown> = {}) => ({
    stateId: "local-state.search", field: "query", inputType, value, semantics: semantics(), change: vi.fn(async () => undefined), ...extra,
  });

  it.each([
    ["react", () => createReactDomRendererHost() as any, "onChange"],
    ["preact", () => createPreactDomRendererHost() as any, "onInput"],
  ])("draws %s inputs and parses what is typed", (_name, host, event) => {
    const text = binding("text", "mara", { label: "Search", placeholder: "Name" });
    const labelled = host().createInput(text);
    expect(labelled.type).toBe("label");
    const [, field] = labelled.props.children;
    expect(field.props).toMatchObject({ type: "text", value: "mara", placeholder: "Name", "aria-label": "Search", disabled: false });
    field.props[event]({ currentTarget: { value: "theo", checked: false } });
    expect(text.change).toHaveBeenCalledWith("theo");

    const integer = binding("integer", null);
    const number = host().createInput(integer);
    expect(number.props).toMatchObject({ type: "number", step: 1, value: "" });
    for (const raw of ["", "-", "1.5"]) number.props[event]({ currentTarget: { value: raw, checked: false } });
    expect(integer.change).not.toHaveBeenCalled();
    number.props[event]({ currentTarget: { value: "42", checked: false } });
    expect(integer.change).toHaveBeenCalledWith(42);

    const decimal = binding("decimal", 0.5);
    const ratio = host().createInput(decimal);
    expect(ratio.props).toMatchObject({ step: "any", value: "0.5" });
    ratio.props[event]({ currentTarget: { value: "1.25", checked: false } });
    expect(decimal.change).toHaveBeenCalledWith(1.25);

    const flag = binding("boolean", true);
    const box = host().createInput(flag);
    expect(box.props).toMatchObject({ type: "checkbox", checked: true });
    box.props[event]({ currentTarget: { value: "on", checked: false } });
    expect(flag.change).toHaveBeenCalledWith(false);
  });

  it("draws native inputs with the platform keyboard", () => {
    const primitives = { View: "View", Text: "Text", Pressable: "Pressable", TextInput: "TextInput", Switch: "Switch" } as unknown as ExpoNativePrimitives;
    const host = createExpoRendererHost({ primitives }) as any;
    const text = binding("text", "mara", { label: "Search" });
    const [label, field] = host.createInput(text).props.children;
    expect(label.props.children).toBe("Search");
    expect(field.props).toMatchObject({ value: "mara", editable: true, keyboardType: "default", accessibilityLabel: "Search" });
    field.props.onChangeText("theo");
    expect(text.change).toHaveBeenCalledWith("theo");
    const integer = binding("integer", 3);
    const number = host.createInput(integer);
    expect(number.props.keyboardType).toBe("number-pad");
    number.props.onChangeText("x");
    expect(integer.change).not.toHaveBeenCalled();
    expect(host.createInput(binding("decimal", null)).props).toMatchObject({ keyboardType: "decimal-pad", value: "" });
    const flag = binding("boolean", false);
    const toggle = host.createInput(flag);
    toggle.props.onValueChange(true);
    expect(flag.change).toHaveBeenCalledWith(true);
    const bare = createExpoRendererHost({ primitives: { View: "View", Text: "Text", Pressable: "Pressable" } as unknown as ExpoNativePrimitives }) as any;
    expect(() => bare.createInput(binding("text", ""))).toThrow(/TextInput primitive/);
    expect(() => bare.createInput(binding("boolean", false))).toThrow(/Switch primitive/);
  });
});
