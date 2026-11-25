import { describe, expect, it, vi } from "vitest";
import { compile, CompileError } from "@slopmissle/dsl";
import { analyze, type ApplicationIr, type Node } from "@slopmissle/ir";
import { lowerToUi, parseUiIr, UiLoweringError, type UiIr } from "@slopmissle/ui";
import {
  cssCustomPropertyName,
  DesignStyleEmissionError,
  emitDesignStyleCss,
  emitDesignStyleNative,
  emitDomHostMechanicsCss,
} from "@slopmissle/renderer-template";
import { shadcnApplicationTemplateTarget } from "@slopmissle/template-shadcn";
import { expoApplicationTemplateTarget } from "@slopmissle/template-expo";
import { createExpoRendererHost, type ExpoNativePrimitives } from "@slopmissle/expo";

const tokens = `
designToken Ink { role "content.foreground" category color light "#111111" dark "#eeeeee" }
designToken Brand { role "control.background" category color light "#ff4d2e" dark "#ff6a3d" }
designToken OnBrand { role "control.foreground" category color light "#ffffff" dark "#000000" }
designToken Round { role "control.radius" category radius light 999 dark 999 }
designToken Gap { role "control.spacing" category spacing light 10 dark 12 }
designToken Face { role "content.typography" category typography light "Inter" dark "Inter" }
designToken Small { role "type.size.small" category number light 13 dark 13 }
designToken Heavy { role "type.weight.heavy" category number light 800 dark 700 }
designToken Faded { role "state.faded" category number light 40 dark 50 }
designToken Space { role "layout.spacing" category spacing light 16 dark 16 }
designToken ListSpace { role "collection.spacing" category spacing light 12 dark 12 }
designToken Panel { role "component.background" category color light "#ffffff" dark "#222222" }
designToken PanelInk { role "component.foreground" category color light "#111111" dark "#eeeeee" }
designToken PanelRound { role "component.radius" category radius light 18 dark 18 }
designToken Accent { role "accent.background" category color light "#ff4d2e" dark "#ff6a3d" }
designToken Quick { role "motion.quick" category duration light 150 dark 150 }
designToken Tablet { role "viewport.breakpoint.tablet" category number light 768 dark 768 }
designToken Desktop { role "viewport.breakpoint.desktop" category number light 1200 dark 1200 }
`;

const view = `
component Chips {
  stack vertical style "panel" {
    text "Hello" style "chip"
    button "Go" style "chip" { set Picked.chosen = true }
  }
}
localState Picked {
  owner Chips
  field chosen: boolean
}
derivedState HasPicked {
  from Picked compute state.chosen == true
  exposeTo Chips
}
`;

const app = (styles: string) => `app Styled\n${tokens}\n${styles}\n${view}`;

const chip = `
designStyle Chip identity "design-style.styled.chip" {
  variant "chip"
  paddingX Gap
  padding 4
  background Brand
  foreground OnBrand
  radius Round
  fontFamily Face
  fontSize Small
  fontWeight Heavy
  elevation 2
  on pressed { opacity Faded background "#000000" }
  on hover { opacity 90 }
  on disabled { opacity 40 }
  on focused { borderWidth 2 borderColor Ink }
  at Desktop { paddingX 20 }
  at Tablet { paddingX 16 fontSize 15 }
}
designStyle PanelLook {
  variant "panel"
  width "fill"
  height 40
  minHeight 20
  maxWidth 480
  gap Gap
  paddingY 8
  lineHeight 20
  textAlign "center"
  fontFamily "Georgia"
  fontWeight 300
  borderWidth 1
  opacity 100
  elevation 0
}
`;

function styleNode(ir: ApplicationIr, name: string): Extract<Node, { kind: "designStyle" }> {
  const node = ir.nodes.find((candidate) => candidate.kind === "designStyle" && candidate.name === name);
  if (node?.kind !== "designStyle") throw new Error(`missing design style ${name}`);
  return node;
}

function codes(mutate: (ir: ApplicationIr) => void): string[] {
  const ir = structuredClone(compile(app(chip)));
  mutate(ir);
  return [...new Set(analyze(ir).map((diagnostic) => diagnostic.code))].sort();
}

function compileCodes(source: string): string[] {
  try {
    compile(source);
  } catch (error) {
    if (error instanceof CompileError) return error.diagnostics.map((diagnostic) => diagnostic.code);
    throw error;
  }
  return [];
}

describe("designStyle language and canonical IR", () => {
  it("lowers a declared look to a canonical node contained by the application", () => {
    const ir = compile(app(chip));
    const node = styleNode(ir, "Chip");
    expect(node.id).toBe("design-style.styled.chip");
    expect(node.variant).toBe("chip");
    expect(node.declarations[0]).toEqual({
      property: "paddingX",
      value: { kind: "token", tokenId: "design-token.gap" },
    });
    expect(node.declarations[1]).toEqual({ property: "padding", value: { kind: "literal", value: 4 } });
    expect(node.states.map((state) => state.state)).toEqual(["pressed", "hover", "disabled", "focused"]);
    expect(node.breakpoints.map((breakpoint) => breakpoint.tokenId)).toEqual([
      "design-token.desktop",
      "design-token.tablet",
    ]);
    expect(styleNode(ir, "PanelLook").id).toBe("design-style.panel-look");
    expect(ir.edges).toContainEqual({ kind: "contains", from: ir.root, to: node.id });
  });

  it("reports unknown properties and states at their source position", () => {
    const source = app(`designStyle Bad {\n  variant "bad"\n  colour "#fff"\n  on squeezed { blur 2 }\n  at Tablet { glow 1 }\n}`);
    let caught: CompileError | undefined;
    try { compile(source); } catch (error) { caught = error as CompileError; }
    expect(caught).toBeInstanceOf(CompileError);
    expect(caught!.diagnostics.map((diagnostic) => diagnostic.code)).toEqual([
      "UNKNOWN_DESIGN_STYLE_PROPERTY",
      "UNKNOWN_DESIGN_STYLE_STATE",
      "UNKNOWN_DESIGN_STYLE_PROPERTY",
      "UNKNOWN_DESIGN_STYLE_PROPERTY",
    ]);
    const line = source.split("\n").findIndex((text) => text.includes("colour")) + 1;
    expect(caught!.diagnostics[0]).toMatchObject({ line, column: 3 });
    expect(caught!.diagnostics[0]!.message).toContain("expected one of background, gradientTo");
  });

  it("does not reserve style property names as keywords", () => {
    expect(compileCodes(`app Words
entity Swatch { background: string required opacity: integer required elevation: integer required hover: boolean required }
`)).toEqual([]);
  });

  it("rejects values that do not fit the property's closed kind", () => {
    const invalid = (declarations: string) =>
      [...new Set(compileCodes(app(`designStyle Bad { variant "bad" ${declarations} }`)))];
    for (const declarations of [
      `background "red"`,
      `background "#12345"`,
      `padding "fill"`,
      `width "wide"`,
      `fontFamily "x; y"`,
      `fontWeight 450`,
      `opacity 101`,
      `textAlign "justify"`,
      `elevation 6`,
      // A number token is checked in every mode: Heavy is not a percentage.
      `opacity Heavy`,
    ]) expect(invalid(declarations), declarations).toEqual(["INVALID_DESIGN_STYLE_VALUE"]);
    for (const declarations of [
      `background Gap`,
      `padding Brand`,
      `fontFamily Small`,
      `fontWeight Gap`,
      `textAlign Face`,
      `elevation Small`,
      `width Round`,
    ]) expect(invalid(declarations), declarations).toEqual(["INVALID_DESIGN_STYLE_TOKEN"]);
    expect(invalid(`background "transparent" foreground "#abc" borderColor "#aabbccdd" width 0`)).toEqual([]);
  });

  it("rejects duplicate variants, properties, states and breakpoints", () => {
    expect(compileCodes(app(`${chip}\ndesignStyle Again { variant "chip" padding 1 }`)))
      .toEqual(["DUPLICATE_DESIGN_STYLE_VARIANT", "DUPLICATE_DESIGN_STYLE_VARIANT"]);
    expect(compileCodes(app(`designStyle Bad { variant "bad" padding 1 padding 2 }`)))
      .toEqual(["DUPLICATE_DESIGN_STYLE_PROPERTY"]);
    expect(compileCodes(app(`designStyle Bad { variant "bad" on hover { gap 1 } on hover { gap 2 } }`)))
      .toEqual(["DUPLICATE_DESIGN_STYLE_STATE"]);
    expect(compileCodes(app(`designStyle Bad { variant "bad" at Tablet { gap 1 } at Tablet { gap 2 } }`)))
      .toEqual(["DUPLICATE_DESIGN_STYLE_BREAKPOINT"]);
    expect(compileCodes(app(`designStyle Bad { variant "bad" at Small { gap 1 } }`)))
      .toEqual(["INVALID_DESIGN_STYLE_BREAKPOINT"]);
  });

  it("diagnoses dangling token references in a hand-built graph", () => {
    expect(codes((ir) => {
      styleNode(ir, "Chip").declarations[0]!.value = { kind: "token", tokenId: "design-token.missing" };
    })).toEqual(["INVALID_DESIGN_STYLE_TOKEN"]);
    expect(codes((ir) => {
      styleNode(ir, "Chip").breakpoints[0]!.tokenId = "design-token.missing";
    })).toEqual(["INVALID_DESIGN_STYLE_BREAKPOINT"]);
  });
});

describe("designStyle UI IR", () => {
  it("resolves tokens into a variant-sorted styles table", () => {
    const ui = lowerToUi(compile(app(chip)));
    expect(ui.styles!.map((style) => style.variant)).toEqual(["chip", "panel"]);
    const [chipStyle] = ui.styles!;
    expect(chipStyle!.declarations[0]).toEqual({
      property: "paddingX",
      value: { kind: "token", tokenId: "design-token.gap", role: "control.spacing", category: "spacing" },
    });
    expect(chipStyle!.breakpoints.map((breakpoint) => breakpoint.breakpoint)).toEqual(["desktop", "tablet"]);
    expect(parseUiIr(JSON.parse(JSON.stringify(ui)))).toEqual(ui);
  });

  it("omits the table entirely when nothing is declared", () => {
    expect("styles" in lowerToUi(compile(app("")))).toBe(false);
  });

  it("refuses unresolved tokens rather than emitting a partial look", () => {
    const dangling = (mutate: (node: Extract<Node, { kind: "designStyle" }>) => void) => {
      const ir = structuredClone(compile(app(chip)));
      mutate(styleNode(ir, "Chip"));
      try { lowerToUi(ir); } catch (error) {
        return (error as UiLoweringError).diagnostics.map((diagnostic) => diagnostic.code);
      }
      return [];
    };
    expect(dangling((node) => {
      node.declarations[0]!.value = { kind: "token", tokenId: "design-token.missing" };
    })).toEqual(["UI_STYLE_TOKEN_MISSING"]);
    expect(dangling((node) => { node.breakpoints[0]!.tokenId = "design-token.small"; }))
      .toEqual(["UI_STYLE_BREAKPOINT_MISSING"]);
  });

  it("rejects forged documents whose values would be spliced into styles unchecked", () => {
    const forged = (mutate: (ui: UiIr) => void) => {
      const ui = structuredClone(lowerToUi(compile(app(chip))));
      mutate(ui);
      return () => parseUiIr(ui);
    };
    expect(forged((ui) => {
      ui.styles![0]!.declarations.push({ property: "background", value: { kind: "literal", value: "red;} body{display:none" } });
    })).toThrow(/expects a hex colour/);
    expect(forged((ui) => {
      ui.styles![0]!.declarations.push({
        property: "background",
        value: { kind: "token", tokenId: "design-token.gap", role: "control.spacing", category: "spacing" },
      });
    })).toThrow(/cannot take a spacing design token/);
    expect(forged((ui) => { ui.styles!.push(structuredClone(ui.styles![0]!)); })).toThrow(/Duplicate UI style/);
    expect(forged((ui) => { ui.styles = []; })).toThrow();
  });
});

describe("designStyle emission", () => {
  const ui = lowerToUi(compile(app(chip)));
  const chipSelector = '[data-slopmissle-variant="chip"][data-slopmissle-recipe][data-slopmissle-tone]';

  it("emits CSS that follows theme modes through custom properties", () => {
    const css = emitDesignStyleCss(ui, "light");
    expect(css).toContain(`${chipSelector} {
  background: var(--slopmissle-control-background);
  color: var(--slopmissle-control-foreground);
  border-radius: var(--slopmissle-control-radius);
  padding: 4px;
  padding-inline: var(--slopmissle-control-spacing);
  font-family: var(--slopmissle-content-typography), ui-sans-serif, system-ui, sans-serif;
  font-size: calc(var(--slopmissle-type-size-small) * 1px);
  font-weight: var(--slopmissle-type-weight-heavy);
  box-shadow: 0 2px 6px rgb(0 0 0 / 0.1);
}`);
    expect(css).toContain(`@media (hover: hover) {\n  ${chipSelector}:hover {\n    opacity: 0.9;\n  }\n}`);
    expect(css).toContain(`${chipSelector}:active {\n  background: #000000;\n  opacity: calc(var(--slopmissle-state-faded) / 100);\n}`);
    expect(css).toContain(`${chipSelector}:focus-visible {\n  border-color: var(--slopmissle-content-foreground);\n  border-width: 2px;\n  border-style: solid;\n}`);
    expect(css).toContain(`${chipSelector}:disabled,\n${chipSelector}[aria-disabled="true"] {\n  opacity: 0.4;\n}`);
    expect(css).toContain(`@media (min-width: 768px) {\n  ${chipSelector} {\n    padding-inline: 16px;\n    font-size: 15px;\n  }\n}`);
    // Hover yields to focus, press and disabled; narrow breakpoints precede wide ones.
    const order = [":hover", ":focus-visible", ":active", ":disabled", "min-width: 768px", "min-width: 1200px"]
      .map((marker) => css.indexOf(marker));
    expect(order).toEqual([...order].sort((left, right) => left - right));
    expect(css).toContain(`  width: 100%;
  height: 40px;
  min-height: 20px;
  max-width: 480px;
  font-family: "Georgia", ui-sans-serif, system-ui, sans-serif;
  font-weight: 300;
  line-height: 20px;
  text-align: center;
  opacity: 1;
  box-shadow: none;`);
    expect(css.endsWith("\n")).toBe(true);
  });

  it("emits React Native styles resolved for one mode", () => {
    const light = emitDesignStyleNative(ui, "light");
    expect(light.variants.chip).toEqual({
      backgroundColor: "#ff4d2e",
      color: "#ffffff",
      borderRadius: 999,
      paddingHorizontal: 10,
      paddingVertical: 4,
      fontFamily: "Inter",
      fontSize: 13,
      fontWeight: "800",
      elevation: 4,
      shadowColor: "#000000",
      shadowOpacity: 0.1,
      shadowRadius: 3,
      shadowOffset: { width: 0, height: 2 },
    });
    expect(light.variants.panel).toMatchObject({
      width: "100%", height: 40, minHeight: 20, maxWidth: 480, gap: 10,
      paddingVertical: 8, lineHeight: 20, textAlign: "center", fontFamily: "Georgia",
      fontWeight: "300", borderWidth: 1, opacity: 1, elevation: 0, shadowOpacity: 0,
    });
    expect(light.states.pressed!.variants.chip).toEqual({ backgroundColor: "#000000", opacity: 0.4 });
    expect(light.states.focused!.variants.chip).toEqual({ borderColor: "#111111", borderWidth: 2 });
    const dark = emitDesignStyleNative(ui, "dark");
    expect(dark.variants.chip).toMatchObject({ backgroundColor: "#ff6a3d", paddingHorizontal: 12, fontWeight: "700" });
    expect(dark.states.pressed!.variants.chip!.opacity).toBe(0.5);
  });

  it("makes native breakpoints cumulative, like min-width media queries", () => {
    const { responsive } = emitDesignStyleNative(ui, "light");
    expect(Object.keys(responsive)).toEqual(["tablet", "desktop"]);
    expect(responsive.tablet!.variants).toEqual({ chip: { paddingHorizontal: 16, fontSize: 15 } });
    expect(responsive.desktop!.variants).toEqual({ chip: { paddingHorizontal: 20, fontSize: 15 } });
  });

  it("maps text alignment and fill sizes for native", () => {
    const aligned = (alignment: string) => emitDesignStyleNative(
      lowerToUi(compile(app(`designStyle A { variant "a" textAlign "${alignment}" height "fill" width 12 }`))),
      "light",
    ).variants.a;
    expect(aligned("start")).toEqual({ width: 12, height: "100%", textAlign: "left" });
    expect(aligned("end")).toMatchObject({ textAlign: "right" });
  });

  it("emits nothing for an application without design styles", () => {
    const plain = lowerToUi(compile(app("")));
    expect(emitDesignStyleCss(plain, "light")).toBe("");
    expect(emitDesignStyleNative(plain, "light")).toEqual({ variants: {}, states: {}, responsive: {}, parts: {} });
  });

  it("fails loudly on unusable themes, modes, tokens and selectors", () => {
    const broken = (mutate: (ui: UiIr) => void) => {
      const copy = structuredClone(ui);
      mutate(copy);
      return copy;
    };
    expect(() => emitDesignStyleCss(ui, "sepia")).toThrow(DesignStyleEmissionError);
    expect(() => emitDesignStyleNative(broken((copy) => { copy.themes = []; }), "light"))
      .toThrow(/require an application design-token theme/);
    expect(() => emitDesignStyleNative(broken((copy) => {
      copy.themes[0]!.tokens = copy.themes[0]!.tokens.filter((token) => token.role !== "control.background");
    }), "light")).toThrow(/has no value in light mode/);
    expect(() => emitDesignStyleCss(broken((copy) => {
      copy.themes[0]!.tokens.find((token) => token.role === "viewport.breakpoint.tablet")!.values
        .forEach((value) => { value.value = -1; });
    }), "light")).toThrow(/must be a non-negative number/);
    expect(() => emitDesignStyleCss(broken((copy) => { copy.styles![0]!.variant = "a\nb"; }), "light"))
      .toThrow(/cannot be used in a CSS selector/);
    expect(emitDesignStyleCss(broken((copy) => { copy.styles![0]!.variant = 'a"b\\c'; }), "light"))
      .toContain('[data-slopmissle-variant="a\\"b\\\\c"]');
    expect(cssCustomPropertyName("type.size_small")).toBe("--slopmissle-type-size-small");
  });
});

describe("designStyle template packages", () => {
  const context = (styles: string) => ({
    ui: lowerToUi(compile(app(styles))),
    application: {},
    applicationName: "Styled",
  }) as never;
  const file = (target: { emit(context: never): { files?: Array<{ path: string; contents: string }> } }, styles: string, path: string) =>
    target.emit(context(styles)).files!.find((candidate) => candidate.path === path)!.contents;

  it("ships declared styles in the regenerated DOM theme sheet", () => {
    const themed = file(shadcnApplicationTemplateTarget(), chip, "src/theme.generated.css");
    expect(themed.startsWith(":root { --slopmissle-accent-background:#ff4d2e;")).toBe(true);
    expect(themed).toContain('[data-slopmissle-variant="chip"]');
    const plain = file(shadcnApplicationTemplateTarget(), "", "src/theme.generated.css");
    expect(plain.startsWith(":root { ")).toBe(true);
    expect(plain).not.toContain("data-slopmissle-variant");
    expect(plain).not.toContain("designStyle");
  });

  it("layers project-owned native styles over the generated ones", () => {
    const module = file(expoApplicationTemplateTarget(), chip, "src/shell-styles.generated.ts");
    expect(module).toContain(`import { projectStyles as authoredStyles } from "./styles.js";`);
    expect(module).toContain("export const designStyles: StyleSheet = {");
    expect(module).toContain("...layer(designStyles, authored),");
    const generated = JSON.parse(module.slice(
      module.indexOf("designStyles: StyleSheet = ") + "designStyles: StyleSheet = ".length,
      module.indexOf(";\nconst authored"),
    ));
    // The control recipe's default height sits under the declared look.
    expect(generated.variants.chip).toMatchObject({ minHeight: 48, paddingHorizontal: 10, backgroundColor: "#ff4d2e" });
    expect(generated.states.pressed.variants.chip).toEqual({ backgroundColor: "#000000", opacity: 0.4 });
    // The once-written scaffold no longer shadows a declared variant.
    const scaffold = file(expoApplicationTemplateTarget(), chip, "src/styles.ts");
    expect(JSON.parse(scaffold.slice(scaffold.indexOf("{"), scaffold.lastIndexOf("}") + 1)).variants.chip).toEqual({});
    expect(file(expoApplicationTemplateTarget(), "", "src/shell-styles.generated.ts"))
      .toContain(`export { projectStyles } from "./styles.js";`);
  });
});

describe("designStyle states in the Expo host", () => {
  const primitives = { View: "View", Text: "Text", Pressable: "Pressable" } as unknown as ExpoNativePrimitives;
  const binding = (operable: boolean, variant = "chip") => ({
    label: "Go",
    command: { kind: "action", actionId: "action.go" },
    invoke: async () => undefined,
    semantics: {
      nodeId: "node",
      presentation: { recipe: "control", variant, tone: "accent", emphasis: "high", density: "comfortable", tokenRoles: [] },
      accessibility: { role: "button", label: "Go", live: "off", focus: "automatic", hidden: false },
      interaction: { focusable: true, operable },
      style: { templateId: "template", component: "control", variant, tokenBindings: {}, tokenValues: {}, properties: {} },
    },
  });
  const host = createExpoRendererHost({
    primitives,
    styles: {
      variants: { chip: { backgroundColor: "#ff4d2e", color: "#ffffff", fontSize: 13 }, plain: { opacity: 1 } },
      states: {
        pressed: { variants: { chip: { opacity: 0.4 } } },
        disabled: { variants: { chip: { backgroundColor: "#cccccc", color: "#666666" } } },
      },
    },
  }) as any;

  it("layers the pressed look only while pressed", () => {
    const control = host.createControl(binding(true));
    expect(control.props.style({ pressed: false })).toEqual({ backgroundColor: "#ff4d2e", color: "#ffffff", fontSize: 13 });
    expect(control.props.style({ pressed: true })).toMatchObject({ backgroundColor: "#ff4d2e", opacity: 0.4 });
    // Native text does not inherit, so the label carries the text properties itself.
    expect(control.props.children.props.style).toEqual({ color: "#ffffff", fontSize: 13 });
  });

  it("applies the disabled look and ignores presses when inoperable", () => {
    const control = host.createControl(binding(false));
    expect(control.props.disabled).toBe(true);
    expect(control.props.style).toEqual({ backgroundColor: "#cccccc", color: "#666666", fontSize: 13 });
    expect(control.props.children.props.style).toEqual({ color: "#666666", fontSize: 13 });
  });

  it("keeps a plain object style when no state is declared", () => {
    expect(host.createControl(binding(true, "plain")).props.style).toEqual({ opacity: 1 });
    expect(host.createControl(binding(false, "plain")).props.style).toEqual({ opacity: 1 });
    expect(createExpoRendererHost({ primitives }).createControl(binding(true) as never)).toBeTruthy();
  });
});

describe("designStyle wider vocabulary", () => {
  const emit = (declarations: string) => {
    const ui = lowerToUi(compile(app(`designStyle Look { variant "look" ${declarations} }`)));
    return { css: emitDesignStyleCss(ui, "light"), native: emitDesignStyleNative(ui, "light") };
  };

  it("places an overlay child side to side on the web", () => {
    const { css, native } = emit(`justifySelf "end" alignSelf "start"`);
    expect(css).toContain("  align-self: flex-start;\n  justify-self: end;\n");
    expect(native.variants.look).toEqual({ alignSelf: "flex-start", flexGrow: 0, marginLeft: "auto" });
    expect(emit(`justifySelf "start"`).native.variants.look).toEqual({ flexGrow: 0, marginRight: "auto" });
    expect(emit(`justifySelf "center"`).native.variants.look).toEqual({ flexGrow: 0, marginHorizontal: "auto" });
    expect(emit(`justifySelf "stretch"`).native.variants.look).toEqual({ flexGrow: 1 });
  });

  it("lowers sides, corners, margins and tracking to both targets", () => {
    const { css, native } = emit(`
      padding 8 paddingTop 72 paddingBottom 2 paddingLeft 3 paddingRight 4
      margin 1 marginX 2 marginY 3 marginTop 6 marginBottom 7
      radius 22 radiusTopLeft 1 radiusTopRight 2 radiusBottomLeft 3 radiusBottomRight 6
      letterSpacing -0.5 borderWidth 2 borderStyle "dashed"`);
    for (const line of [
      "padding: 8px;", "padding-top: 72px;", "padding-bottom: 2px;", "padding-left: 3px;", "padding-right: 4px;",
      "margin: 1px;", "margin-inline: 2px;", "margin-block: 3px;", "margin-top: 6px;", "margin-bottom: 7px;",
      "border-radius: 22px;", "border-top-left-radius: 1px;", "border-bottom-right-radius: 6px;",
      "letter-spacing: -0.5px;",
    ]) expect(css, line).toContain(`  ${line}\n`);
    // The authored style has the last word over the solid default a width implies.
    expect(css.indexOf("border-style: solid;")).toBeLessThan(css.indexOf("border-style: dashed;"));
    expect(css.indexOf("border-radius: 22px;")).toBeLessThan(css.indexOf("border-top-left-radius: 1px;"));
    expect(native.variants.look).toEqual({
      borderWidth: 2, borderStyle: "dashed",
      borderRadius: 22, borderTopLeftRadius: 1, borderTopRightRadius: 2, borderBottomLeftRadius: 3, borderBottomRightRadius: 6,
      paddingHorizontal: 8, paddingVertical: 8, paddingTop: 72, paddingBottom: 2, paddingLeft: 3, paddingRight: 4,
      marginHorizontal: 2, marginVertical: 3, marginTop: 6, marginBottom: 7,
      letterSpacing: -0.5,
    });
  });

  it("lowers placement, distribution, growth and pinning", () => {
    const { css, native } = emit(`alignSelf "end" justify "between" wrap "wrap" grow 1 overflow "hidden" pin "bottom"`);
    for (const line of [
      "align-self: flex-end;", "justify-content: space-between;", "flex-wrap: wrap;", "flex: 1 1 0%;", "min-width: 0;",
      "overflow: hidden;", "position: fixed;", "left: 50%;", "transform: translateX(-50%);", "width: calc(100% - 32px);", "bottom: 0;", "z-index: 30;",
    ]) expect(css, line).toContain(`  ${line}\n`);
    expect(native.variants.look).toEqual({
      alignSelf: "center", flexGrow: 1, flexShrink: 1, flexBasis: 0,
      justifyContent: "space-between", flexWrap: "wrap", overflow: "hidden",
      // `pin` stays in the flow on native, so it only centres and spans.
      width: "100%",
    });
    const still = emit(`grow 0 pin "top" alignSelf "stretch" justify "center"`);
    expect(still.css).toContain("flex: 0 1 auto;");
    expect(still.css).not.toContain("min-width: 0;");
    expect(still.css).toContain("top: 0;");
    expect(still.native.variants.look).toMatchObject({ flexGrow: 0, flexBasis: "auto", alignSelf: "center", justifyContent: "center" });
  });

  it("changes a stack's direction and hides elements at a screen width", () => {
    const flip = emit(`direction "vertical" at Tablet { direction "horizontal" }`);
    // Hosts lay stacks out inline, so the rule has to be important to win.
    expect(flip.css).toContain("  flex-direction: column !important;\n");
    expect(flip.css).toContain("@media (min-width: 768px) {\n  [data-slopmissle-variant=\"look\"]");
    expect(flip.css).toContain("    flex-direction: row !important;\n");
    expect(flip.native.variants.look).toEqual({ flexDirection: "column" });
    expect(flip.native.responsive.tablet!.variants.look).toEqual({ flexDirection: "row" });

    // Hidden on phones, shown from tablet: one ranged rule, nothing to undo.
    const phoneOnly = emit(`display "hidden" at Tablet { display "shown" } at Desktop { display "hidden" }`);
    expect(phoneOnly.css).toContain("@media (max-width: 767.98px) {\n  [data-slopmissle-variant=\"look\"][data-slopmissle-recipe][data-slopmissle-tone] {\n    display: none !important;\n  }\n}");
    expect(phoneOnly.css).toContain("@media (min-width: 1200px) {\n  [data-slopmissle-variant=\"look\"][data-slopmissle-recipe][data-slopmissle-tone] {\n    display: none !important;\n  }\n}");
    expect(phoneOnly.css).not.toContain("display: none !important;\n}\n@media (min-width: 768px)");
    expect(phoneOnly.native.variants.look).toEqual({ display: "none" });
    expect(phoneOnly.native.responsive.tablet!.variants.look).toEqual({ display: "flex" });
    expect(phoneOnly.native.responsive.desktop!.variants.look).toEqual({ display: "none" });

    const wideOnly = emit(`at Tablet { display "hidden" } at Desktop { display "hidden" }`);
    // Consecutive hidden ranges are one rule with no upper bound.
    expect(wideOnly.css.match(/display: none !important;/g)).toHaveLength(1);
    expect(wideOnly.css).toContain("@media (min-width: 768px) {\n  [data-slopmissle-variant");
    expect(emit(`display "hidden"`).css).toContain("[data-slopmissle-variant=\"look\"][data-slopmissle-recipe][data-slopmissle-tone] {\n  display: none !important;\n}");
    // In a state, hidden lasts while the state does.
    expect(emit(`on pressed { display "hidden" }`).css).toContain(":active {\n  display: none !important;\n}");
    expect(emit(`on pressed { display "shown" }`).css).not.toContain(":active");
  });

  it("composes transforms per state and restates the resting ones", () => {
    const { css, native } = emit(`rotate -14 scale 100 translateY 4 transition Quick
      on hover { scale 106 translateY -3 }
      on pressed { scale 94 transition 80 }`);
    expect(css).toContain("  rotate: -14deg;\n  scale: 1;\n");
    expect(css).toContain("  translate: 0px 4px;\n");
    expect(css).toContain("transition: background-color calc(var(--slopmissle-motion-quick) * 1ms) ease, color calc(var(--slopmissle-motion-quick) * 1ms) ease,");
    expect(css).toContain(":hover {\n    scale: 1.06;\n    translate: 0px -3px;\n  }");
    expect(css).toContain(":active {\n  scale: 0.94;\n  transition: background-color 80ms ease,");
    expect(native.variants.look).toEqual({ transform: [{ rotate: "-14deg" }, { scale: 1 }, { translateY: 4 }] });
    // A native layer replaces the whole list, so the lean survives the press.
    expect(native.states.pressed!.variants.look).toEqual({ transform: [{ rotate: "-14deg" }, { scale: 0.94 }, { translateY: 4 }] });
    expect(native.states.hover!.variants.look).toEqual({ transform: [{ rotate: "-14deg" }, { scale: 1.06 }, { translateY: -3 }] });
    expect(emit(`translateX 5`).native.variants.look).toEqual({ transform: [{ translateX: 5 }] });
    expect(emit(`translateX 5`).css).toContain("translate: 5px 0px;");
  });

  it("draws gradients on the web and keeps the solid colour on native", () => {
    const { css, native } = emit(`background Brand gradientTo Accent gradientAngle 135 foreground OnBrand
      on hover { background "#000000" }
      on pressed { opacity 80 }`);
    expect(css).toContain("  background: var(--slopmissle-control-background);\n");
    expect(css).toContain("  background-image: linear-gradient(135deg, var(--slopmissle-control-background), var(--slopmissle-accent-background));\n");
    // Changing one end of the fade restates the whole fade.
    expect(css).toContain(":hover {\n    background: #000000;\n    background-image: linear-gradient(135deg, #000000, var(--slopmissle-accent-background));\n  }");
    // A state that leaves the colours alone leaves the fade alone.
    expect(css).toContain(":active {\n  opacity: 0.8;\n}");
    expect(native.variants.look).toEqual({ backgroundColor: "#ff4d2e", color: "#ffffff" });

    const lettering = emit(`foreground Brand foregroundTo "#ffb347"`);
    expect(lettering.css).toContain(`  color: var(--slopmissle-control-background);
  background-image: linear-gradient(180deg, var(--slopmissle-control-background), #ffb347);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;`);
    expect(lettering.native.variants.look).toEqual({ color: "#ff4d2e" });
  });

  it("rejects fades that have nothing to fade from", () => {
    const invalid = (declarations: string) =>
      [...new Set(compileCodes(app(`designStyle Bad { variant "bad" ${declarations} }`)))];
    for (const declarations of [
      `gradientTo Brand`,
      `foregroundTo Brand`,
      `background Brand gradientAngle 90`,
      `background Brand gradientTo Accent foreground Ink foregroundTo Brand`,
      `background Brand on hover { foregroundTo Accent }`,
      `part submit { gradientTo Brand }`,
    ]) expect(invalid(declarations), declarations).toEqual(["INVALID_DESIGN_STYLE_GRADIENT"]);
    expect(invalid(`background Brand on hover { gradientTo Accent }`)).toEqual([]);
  });

  it("checks the new value kinds", () => {
    const invalid = (declarations: string) =>
      [...new Set(compileCodes(app(`designStyle Bad { variant "bad" ${declarations} }`)))];
    for (const declarations of [
      `rotate 361`, `scale 401`, `translateX 2001`, `grow 13`, `transition 10001`, `letterSpacing 21`,
      `alignSelf "middle"`, `justify "around"`, `wrap "yes"`, `direction "row"`, `display "none"`, `overflow "scroll"`, `borderStyle "wavy"`, `pin "left"`,
      `padding 1.5`,
    ]) expect(invalid(declarations), declarations).toEqual(["INVALID_DESIGN_STYLE_VALUE"]);
    for (const declarations of [`transition Small`, `rotate Small`, `pin Small`, `letterSpacing Small`]) {
      expect(invalid(declarations), declarations).toEqual(["INVALID_DESIGN_STYLE_TOKEN"]);
    }
    expect(invalid(`transition Quick letterSpacing 0.25 rotate -360 scale 0 translateY -2000 grow 12`)).toEqual([]);
  });
});

describe("designStyle extends", () => {
  const source = app(`
designStyle RoundBase {
  width 64 height 64 padding 0 radius Round background Brand foreground OnBrand
  on hover { scale 106 }
  on pressed { scale 94 }
  at Tablet { width 72 }
  part label { fontWeight 700 }
}
designStyle RoundLike extends RoundBase { variant "round-like" foreground "#00ff00" on hover { background "#00ff00" } part label { fontSize 12 } part input { padding 4 } }
designStyle RoundSmall extends RoundLike { variant "round-small" width 52 height 52 at Tablet { height 60 } at Desktop { width 80 } }
`);

  it("folds the chain base first and emits only styles that have a variant", () => {
    const ir = compile(source);
    expect(styleNode(ir, "RoundBase").variant).toBeUndefined();
    expect(styleNode(ir, "RoundLike").extendsId).toBe("design-style.round-base");
    const ui = lowerToUi(ir);
    expect(ui.styles!.map((style) => style.variant)).toEqual(["round-like", "round-small"]);
    const native = emitDesignStyleNative(ui, "light");
    expect(native.variants["round-like"]).toMatchObject({ width: 64, height: 64, backgroundColor: "#ff4d2e", color: "#00ff00", borderRadius: 999 });
    expect(native.variants["round-small"]).toMatchObject({ width: 52, height: 52, color: "#00ff00" });
    // A state is merged property by property, not replaced wholesale.
    expect(native.states.hover!.variants["round-like"]).toEqual({ backgroundColor: "#00ff00", transform: [{ scale: 1.06 }] });
    expect(native.states.pressed!.variants["round-small"]).toEqual({ transform: [{ scale: 0.94 }] });
    expect(native.responsive.tablet!.variants["round-small"]).toEqual({ width: 72, height: 60 });
    expect(native.responsive.desktop!.variants["round-small"]).toEqual({ width: 80, height: 60 });
    expect(native.parts.label!.variants["round-like"]).toEqual({ fontSize: 12, fontWeight: "700" });
    expect(native.parts.input!.variants["round-small"]).toEqual({ paddingHorizontal: 4, paddingVertical: 4 });
  });

  it("diagnoses unknown bases and cycles without looping", () => {
    const withBase = (name: string, extendsId: string) => codes((ir) => {
      (ir.nodes.find((node) => node.kind === "designStyle" && node.name === name) as { extendsId?: string }).extendsId = extendsId;
    });
    expect(withBase("Chip", "design-style.missing")).toEqual(["INVALID_DESIGN_STYLE_BASE"]);
    expect(withBase("Chip", "design-style.styled.chip")).toEqual(["INVALID_DESIGN_STYLE_BASE"]);
    expect(codes((ir) => {
      styleNode(ir, "Chip").extendsId = "design-style.panel-look";
      styleNode(ir, "PanelLook").extendsId = "design-style.styled.chip";
    })).toEqual(["INVALID_DESIGN_STYLE_BASE"]);
    // Lowering a looping chain still terminates.
    const looping = structuredClone(compile(app(chip)));
    styleNode(looping, "Chip").extendsId = "design-style.styled.chip";
    expect(lowerToUi(looping).styles).toHaveLength(2);
  });
});

describe("designStyle parts and the current state", () => {
  const styles = `
designStyle Composer {
  variant "panel"
  part label { foreground Ink fontWeight 700 }
  part input { paddingX 16 paddingY 13 radius 16 borderColor "transparent" }
  part submit { background Brand gradientTo Accent foreground OnBrand radius Round }
}
designStyle Tab {
  variant "chip"
  foreground Ink
  on current { background Brand foreground OnBrand }
  on hover { opacity 90 }
}`;
  const ui = lowerToUi(compile(app(styles)));
  const panel = '[data-slopmissle-variant="panel"][data-slopmissle-recipe][data-slopmissle-tone]';
  const tab = '[data-slopmissle-variant="chip"][data-slopmissle-recipe][data-slopmissle-tone]';
  const navigating = (routes: string[]) => {
    const copy = structuredClone(ui) as UiIr;
    for (const route of routes) {
      (copy.surfaces[0]!.nodes as unknown[]).push({ kind: "control", handler: { kind: "navigation", route, arguments: [] } });
    }
    return copy;
  };

  it("styles the pieces a host draws inside a form", () => {
    const css = emitDesignStyleCss(ui, "light");
    expect(css).toContain(`${panel} label {\n  color: var(--slopmissle-content-foreground);\n  font-weight: 700;\n}`);
    expect(css).toContain(`${panel} :is(input, select, textarea) {\n  border-color: transparent;\n  border-radius: 16px;\n  padding-inline: 16px;\n  padding-block: 13px;\n}`);
    expect(css).toContain(`${panel} button[type="submit"] {`);
    expect(css).toContain("background-image: linear-gradient(180deg, var(--slopmissle-control-background), var(--slopmissle-accent-background));");
    const native = emitDesignStyleNative(ui, "light");
    expect(native.parts.input!.variants.panel).toEqual({ borderColor: "transparent", borderRadius: 16, paddingHorizontal: 16, paddingVertical: 13 });
    expect(native.parts.submit!.variants.panel).toEqual({ backgroundColor: "#ff4d2e", color: "#ffffff", borderRadius: 999 });
    expect(parseUiIr(JSON.parse(JSON.stringify(ui)))).toEqual(ui);
  });

  it("rejects unknown and repeated parts", () => {
    expect(compileCodes(app(`designStyle Bad { variant "bad" part footer { gap 1 } }`))).toEqual(["UNKNOWN_DESIGN_STYLE_PART"]);
    expect(compileCodes(app(`designStyle Bad { variant "bad" part input { gap 1 } part input { gap 2 } }`)))
      .toEqual(["DUPLICATE_DESIGN_STYLE_PART"]);
    // `part` stays an ordinary word outside a design style.
    expect(compileCodes(`app Words\nentity Spare { part: string required follow: boolean required }\n`)).toEqual([]);
  });

  it("matches the current route with one selector per navigable route", () => {
    const css = emitDesignStyleCss(navigating(["sparks", "deck", "deck"]), "light");
    expect(css).toContain(
      `:root[data-slopmissle-route="deck"] ${tab}[data-slopmissle-route="deck"],\n` +
      `:root[data-slopmissle-route="sparks"] ${tab}[data-slopmissle-route="sparks"] {\n` +
      "  background: var(--slopmissle-control-background);\n  color: var(--slopmissle-control-foreground);\n}",
    );
    // Hover still wins over current, as on any other control.
    expect(css.indexOf("[data-slopmissle-route=")).toBeLessThan(css.indexOf(":hover"));
    // With nowhere to navigate, nothing can be current and no rule is emitted.
    expect(emitDesignStyleCss(ui, "light")).not.toContain("data-slopmissle-route");
    expect(() => emitDesignStyleCss(navigating(["a\nb"]), "light")).toThrow(/cannot be used in a CSS selector/);
    expect(emitDesignStyleNative(ui, "light").states.current!.variants.chip).toEqual({ backgroundColor: "#ff4d2e", color: "#ffffff" });
  });

  it("applies current and part looks in the Expo host", () => {
    const primitives = { View: "View", Text: "Text", Pressable: "Pressable" } as unknown as ExpoNativePrimitives;
    const semantics = (variant: string) => ({
      nodeId: "node",
      presentation: { recipe: "control", variant, tone: "accent", emphasis: "high", density: "comfortable", tokenRoles: [] },
      accessibility: { role: "link", label: "Deck", live: "off", focus: "automatic", hidden: false },
      interaction: { focusable: true, operable: true },
      style: { templateId: "template", component: "control", variant, tokenBindings: {}, tokenValues: {}, properties: {} },
    });
    const control = (currentRoute: string | undefined, route: string) => (createExpoRendererHost({
      primitives,
      currentRoute,
      styles: {
        variants: { tab: { color: "#111111" } },
        states: { current: { variants: { tab: { backgroundColor: "#ff4d2e", color: "#ffffff" } } } },
      },
    }) as any).createControl({
      label: "Deck", invoke: async () => undefined, semantics: semantics("tab"),
      command: { kind: "navigation", route, arguments: [] },
    });
    expect(control("deck", "deck").props.style).toEqual({ backgroundColor: "#ff4d2e", color: "#ffffff" });
    expect(control("deck", "deck").props.children.props.style).toEqual({ color: "#ffffff" });
    expect(control("deck", "sparks").props.style).toEqual({ color: "#111111" });
    expect(control(undefined, "deck").props.style).toEqual({ color: "#111111" });
  });
});

describe("gesture follow", () => {
  const gesture = (clauses: string) => `app Follow
designToken Settle { role "motion.settle" category duration light 220 dark 220 }
designToken Spring { role "motion.spring" category number light 200 dark 200 }
component Deck {
  gesture swipe {
    set Drag.\`offsetX\` from offsetX
    duration Settle
    ${clauses}
    render stack vertical { text "Card" }
  }
}
localState Drag { owner Deck field \`offsetX\`: decimal }
derivedState Leaning { from Drag compute state.\`offsetX\` > 100.5 exposeTo Deck }
`;
  const followOf = (clauses: string) => {
    const ui = lowerToUi(compile(gesture(clauses)));
    return (ui.surfaces[0]!.nodes[0] as { interaction: { gesture?: { follow?: unknown } } }).interaction.gesture?.follow;
  };

  it("carries the followed axes, the lean and the settle timing to the UI IR", () => {
    expect(followOf("follow offsetX, offsetY, offsetX")).toEqual({ axes: ["offsetX", "offsetY"], settleRole: "motion.settle" });
    expect(followOf("follow offsetY")).toEqual({ axes: ["offsetY"], settleRole: "motion.settle" });
    // A lean implies following the drag it leans with.
    expect(followOf("")).toBeUndefined();
  });

  it("publishes the follow inputs from the React DOM host", async () => {
    const { createReactDomRendererHost } = await import("@slopmissle/react-dom");
    const host = createReactDomRendererHost() as any;
    const semantics = (follow?: unknown) => ({
      nodeId: "node",
      presentation: { recipe: "layout", variant: "swipe", tone: "neutral", emphasis: "regular", density: "comfortable", tokenRoles: [] },
      accessibility: { role: "group", live: "off", focus: "none", hidden: false },
      interaction: { focusable: false, operable: true, gesture: { kind: "swipe", assignments: [], ...(follow === undefined ? {} : { follow }) } },
      style: { templateId: "template", component: "container", variant: "swipe", tokenBindings: {}, tokenValues: {}, properties: {} },
      gesture: { kind: "swipe", update() {}, release: undefined },
    });
    const followed = host.createContainer({ kind: "overlay" }, [], semantics({ axes: ["offsetX"], settleRole: "motion.settle" }));
    expect(followed.props["data-slopmissle-gesture-follow"]).toBe("offsetX");
    expect(followed.props["data-slopmissle-layout"]).toBe("overlay");
    expect(followed.props.style).toMatchObject({
      "--slopmissle-gesture-follow-x": 1,
      "--slopmissle-gesture-follow-y": 0,
      "--slopmissle-gesture-settle": "calc(var(--slopmissle-motion-settle) * 1ms)",
    });
    const vertical = host.createContainer({ kind: "overlay" }, [], semantics({ axes: ["offsetY"] }));
    expect(vertical.props.style).toMatchObject({ "--slopmissle-gesture-follow-x": 0, "--slopmissle-gesture-follow-y": 1 });
    expect(vertical.props.style).not.toHaveProperty("--slopmissle-gesture-settle");
    const plain = host.createContainer({ kind: "flex", direction: "vertical" }, [], semantics());
    expect(plain.props).not.toHaveProperty("data-slopmissle-gesture-follow");
    expect(plain.props["data-slopmissle-layout"]).toBe("flex");

    // The live sample is published unitless too, so the lean needs no length division.
    const properties = new Map<string, string>();
    const attributes = new Map<string, string>();
    const element = {
      style: { setProperty: (name: string, value: string) => { properties.set(name, value); }, removeProperty: (name: string) => { properties.delete(name); } },
      setAttribute: (name: string, value: string) => { attributes.set(name, value); },
      removeAttribute: (name: string) => { attributes.delete(name); },
    };
    followed.props.onPointerDown({ clientX: 10, clientY: 10, timeStamp: 0, currentTarget: element });
    followed.props.onPointerMove({ clientX: 50, clientY: 15, timeStamp: 100, currentTarget: element });
    expect(Object.fromEntries(properties)).toEqual({
      "--slopmissle-gesture-x": "40px", "--slopmissle-gesture-y": "5px", "--slopmissle-gesture-dx": "40",
    });
    followed.props.onPointerUp({ currentTarget: element });
    expect(properties.size).toBe(0);
    expect(attributes.size).toBe(0);
  });
});

describe("DOM host mechanics", () => {
  it("ships layout and gesture behaviour in the regenerated theme sheet", () => {
    const sheet = shadcnApplicationTemplateTarget().emit({
      ui: lowerToUi(compile(app(""))), application: {}, applicationName: "Styled",
    } as never).files!.find((candidate) => candidate.path === "src/theme.generated.css")!.contents;
    for (const rule of [
      '[data-slopmissle-layout="overlay"] { display: grid; }',
      '[data-slopmissle-layout="overlay"] > * { grid-area: 1 / 1; min-width: 0; }',
      '[data-slopmissle-recipe="collection"] { display: contents; }',
      '[data-slopmissle-recipe="collection"][data-slopmissle-collection-boundary] { display: block; grid-column: 1 / -1; }',
      'a[data-slopmissle-recipe="control"] { text-decoration: none; }',
      '[data-slopmissle-gesture="swipe"] { touch-action: pan-y;',
      "[data-slopmissle-gesture-follow][data-slopmissle-gesture-active] { cursor: grabbing; transition: none; }",
    ]) expect(sheet, rule).toContain(rule);
    expect(sheet).toContain("transform: translate(calc(var(--slopmissle-gesture-x, 0px) * var(--slopmissle-gesture-follow-x, 0)), calc(var(--slopmissle-gesture-y, 0px) * var(--slopmissle-gesture-follow-y, 0)))");
    expect(sheet).not.toContain("rotate(");
    // Every mechanics selector is weaker than a design style, which carries three attributes.
    expect(emitDomHostMechanicsCss().split("\n").filter((line) => line.startsWith("[") || line.startsWith("a[") || line.startsWith("img["))
      .every((line) => (line.split(" {")[0]!.match(/\[/g) ?? []).length <= 2)).toBe(true);
  });

  it("marks a collection that is showing a boundary", async () => {
    const { createReactDomRendererHost } = await import("@slopmissle/react-dom");
    const host = createReactDomRendererHost() as any;
    const semantics = {
      nodeId: "node",
      presentation: { recipe: "collection", variant: "list", tone: "neutral", emphasis: "regular", density: "comfortable", tokenRoles: [] },
      accessibility: { role: "list", live: "off", focus: "none", hidden: false },
      interaction: { focusable: false, operable: false },
      style: { templateId: "template", component: "collection", variant: "list", tokenBindings: {}, tokenValues: {}, properties: {} },
    };
    const collection = (boundary?: unknown) => host.createCollection({
      identity: "items", items: [], renderItem: () => [], semantics, ...(boundary === undefined ? {} : { boundary }),
    });
    expect(collection({ kind: "empty", children: [] }).props["data-slopmissle-collection-boundary"]).toBe("empty");
    expect(collection().props).not.toHaveProperty("data-slopmissle-collection-boundary");
  });

  it("no longer scaffolds defaults that authors had to undo", async () => {
    const { emitShadcnProjectStyles } = await import("@slopmissle/template-shadcn");
    const scaffold = emitShadcnProjectStyles({ ui: lowerToUi(compile(app(""))), applicationName: "Styled" } as never);
    expect(scaffold).not.toContain("button:hover");
    expect(scaffold).not.toContain("opacity: .72");
    expect(scaffold).not.toContain('[data-slopmissle-recipe="component"]');
    expect(scaffold).not.toContain('[data-slopmissle-recipe="text"] {');
    expect(scaffold).toContain('[data-slopmissle-recipe="text"][data-slopmissle-emphasis="low"] {\n  color: var(--slopmissle-content-muted, inherit);');
    expect(scaffold).toContain("width: min(calc(var(--slopmissle-layout-content-width, 1120) * 1px), calc(100% - 32px));");
  });
});

describe("designStyle grammar coverage", () => {
  it("parses every property, state and part name in the vocabulary", async () => {
    const { designStyleProperties, designStyleStates, designStyleParts } = await import("@slopmissle/ir");
    const parses = (body: string) => !compileCodes(app(`designStyle Probe { variant "probe" ${body} }`)).includes("PARSER_ERROR");
    for (const property of designStyleProperties) expect(parses(`${property} 1`), property).toBe(true);
    for (const state of designStyleStates) expect(parses(`on ${state} { gap 1 }`), state).toBe(true);
    for (const part of designStyleParts) expect(parses(`part ${part} { gap 1 }`), part).toBe(true);
  });
});

describe("designStyle edge paths", () => {
  it("analyzes a hand-built style that omits its parts list", () => {
    expect(codes((ir) => { delete (styleNode(ir, "Chip") as { parts?: unknown }).parts; })).toEqual([]);
  });

  it("emits a native look for a declared variant no node uses yet", () => {
    const module = expoApplicationTemplateTarget().emit({
      ui: lowerToUi(compile(app(`designStyle Spare { variant "spare" padding 4 }`))),
      application: {},
      applicationName: "Styled",
    } as never).files!.find((candidate) => candidate.path === "src/shell-styles.generated.ts")!.contents;
    expect(module).toContain(`"spare": {\n      "paddingHorizontal": 4,\n      "paddingVertical": 4\n    }`);
    expect(module).toContain("parts: layerGroups(designStyles.parts, authored.parts),");
  });

  it("follows a drag that names no settle duration", () => {
    const ui = lowerToUi(compile(`app Follow
component Deck {
  gesture drag {
    set Drag.\`offsetX\` from offsetX
    follow offsetX, offsetY
    render stack vertical { text "Card" }
  }
}
localState Drag { owner Deck field \`offsetX\`: decimal }
derivedState Leaning { from Drag compute state.\`offsetX\` > 100.5 exposeTo Deck }
`));
    expect((ui.surfaces[0]!.nodes[0] as { interaction: { gesture?: { follow?: unknown } } }).interaction.gesture?.follow)
      .toEqual({ axes: ["offsetX", "offsetY"] });
  });
});

describe("gesture release rules", () => {
  const source = `app Swipes
entity Card { title: string required }
persistence Store { stores Card consistency transactional }
outbox Events { using Store retries 4 backoff exponential }
event Decided { id: string required }
mutation Decide(id: string, verdict: string): string {
  transaction {
    emit Decided { id: id }
    return id
  }
}
action Choose { invokes Decide }
subscription DecidedFeed { on Decided }
query Cards: many<object { id: string }> {
  from Card as card
  select { id: card.id }
}
serverState CardList { query Cards refreshOn DecidedFeed }
component Deck (cardId: string) {
  gesture swipe {
    set Drag.\`offsetX\` from offsetX
    on release when offsetX > 100 { dispatch Choose(id: cardId, verdict: "like") }
    on release when offsetX < -100 { dispatch Choose(id: cardId, verdict: "pass") }
    on release when offsetX > 50 { dispatch Choose(id: cardId, verdict: "maybe") }
    render stack vertical { text "Card" }
  }
}
localState Drag { owner Deck field \`offsetX\`: decimal }
derivedState Leaning { from Drag compute state.\`offsetX\` > 100.5 exposeTo Deck }
`;

  it("lowers every rule in authored order", () => {
    const ir = compile(source);
    const deck = ir.nodes.find((node) => node.kind === "component" && node.name === "Deck") as { renderTree: Array<{ releases?: Array<{ operator: string; threshold: number }> }> };
    expect(deck.renderTree[0]!.releases!.map((release) => `${release.operator}${release.threshold}`)).toEqual([">100", "<-100", ">50"]);
    const ui = lowerToUi(ir);
    const gesture = (ui.surfaces.find((surface) => surface.name === "Deck")!.nodes[0] as { interaction: { gesture?: { releases?: Array<{ action: string }> } } }).interaction.gesture!;
    expect(gesture.releases!.map((release) => release.action)).toEqual(["Choose", "Choose", "Choose"]);
  });

  it("dispatches only the first rule that matches, in either direction", async () => {
    const { createInMemoryRendererTarget, inMemoryRendererHost, mountRenderer } = await import("@slopmissle/renderer");
    const ui = lowerToUi(compile(source));
    const container = ui.surfaces.find((surface) => surface.name === "Deck")!.nodes[0] as any;
    // Literal arguments only: binding the prop is the runtime's job, covered elsewhere.
    const releases = container.interaction.gesture.releases.map((release: any) => ({
      ...release,
      arguments: release.arguments.filter((argument: any) => argument.expression === undefined),
    }));
    const plan = {
      schemaVersion: 1, surfaceId: "surface.deck", surfaceName: "Deck", revision: 1, capabilities: [],
      nodes: [{
        kind: "container", nodeId: "gesture.deck", layout: { kind: "overlay" }, children: [],
        presentation: container.presentation, accessibility: container.accessibility,
        interaction: { ...container.interaction, gesture: { ...container.interaction.gesture, releases } },
      }],
    };
    const target = createInMemoryRendererTarget();
    const dispatch = vi.fn();
    mountRenderer(plan as never, target, inMemoryRendererHost, { dispatch, navigate: vi.fn(), setState: vi.fn() });
    const gesture = (target.nodes[0] as any).semantics.gesture;
    const release = async (offsetX: number) => {
      dispatch.mockClear();
      await gesture.release({ offsetX, offsetY: 0, velocityX: 0, velocityY: 0 });
      return dispatch.mock.calls.map(([command]) => command.input.verdict);
    };
    expect(await release(150)).toEqual(["like"]);
    expect(await release(-150)).toEqual(["pass"]);
    expect(await release(75)).toEqual(["maybe"]);
    expect(await release(10)).toEqual([]);
  });

  it("checks each rule's action and arguments", () => {
    const broken = source.replace(`on release when offsetX < -100 { dispatch Choose(id: cardId, verdict: "pass") }`, `on release when offsetX < -100 { dispatch Choose(verdict: "pass") }`);
    expect(compileCodes(broken)).toEqual(["MISSING_ACTION_ARGUMENT"]);
  });
});

describe("native parity", () => {
  it("draws every fade as its start colour on native", () => {
    const native = (declarations: string) => emitDesignStyleNative(
      lowerToUi(compile(app(`designStyle Look { variant "look" ${declarations} }`))), "light",
    );
    expect(native(`background "transparent" gradientTo "#12080bf2"`).variants.look).toEqual({ backgroundColor: "transparent" });
    expect(native(`background Brand gradientTo Accent`).variants.look).toEqual({ backgroundColor: "#ff4d2e" });
  });

  it("lays out native overlay layers like grid cells", () => {
    const primitives = { View: "View", Text: "Text", Pressable: "Pressable" } as unknown as ExpoNativePrimitives;
    const host = createExpoRendererHost({ primitives }) as any;
    const semantics = {
      nodeId: "node",
      presentation: { recipe: "layout", variant: "stack", tone: "neutral", emphasis: "regular", density: "comfortable", tokenRoles: [] },
      accessibility: { role: "group", live: "off", focus: "none", hidden: false },
      interaction: { focusable: false, operable: false },
      style: { templateId: "template", component: "container", variant: "stack", tokenBindings: {}, tokenValues: {}, properties: {} },
    };
    const caption = { $$typeof: Symbol.for("react.transitional.element"), type: "View", key: null, ref: null, props: { style: { alignSelf: "flex-end" } } };
    const pressable = { ...caption, props: { style: () => ({}) } };
    const overlay = host.createContainer({ kind: "overlay" }, ["photo", caption, pressable, "text"], semantics);
    const layers = overlay.props.children;
    expect(layers[0].props.style).toBeUndefined();
    expect(layers[1].props.style).toMatchObject({ position: "absolute", flexDirection: "row" });
    expect(layers[1].props.children.props.style).toEqual([{ flexGrow: 1, flexShrink: 1 }, { alignSelf: "flex-end" }]);
    expect(typeof layers[2].props.children.props.style).toBe("function");
    expect(layers[3].props.children).toBe("text");
  });

  it("keeps native component instances layout only", () => {
    const primitives = { View: "View", Text: "Text", Pressable: "Pressable" } as unknown as ExpoNativePrimitives;
    const component = (createExpoRendererHost({ primitives }) as any).createComponent({
      componentId: "component.bar", instanceId: "bar", component: "Bar", props: {}, slots: [], children: [], variants: [],
      semantics: {
        nodeId: "node",
        presentation: { recipe: "component", variant: "bar", tone: "neutral", emphasis: "regular", density: "comfortable", tokenRoles: ["component.background"] },
        accessibility: { role: "region", live: "off", focus: "none", hidden: false },
        interaction: { focusable: false, operable: false },
        style: { templateId: "template", component: "component", variant: "bar", tokenBindings: {}, tokenValues: { "component.background": "#ffffff", "component.radius": 18 }, properties: {} },
      },
    });
    expect(component.props.style).toEqual({});
  });

  it("caps the native screen column by the content width token", () => {
    const module = (styles: string) => expoApplicationTemplateTarget().emit({
      ui: lowerToUi(compile(app(styles))), application: {}, applicationName: "Styled",
    } as never).files!.find((candidate) => candidate.path === "src/shell-styles.generated.ts")!.contents;
    expect(module(`designToken Width { role "layout.content-width" category number light 440 dark 440 }`))
      .toContain(`"content": {\n    "flex": 1,\n    "width": "100%",\n    "maxWidth": 440,\n    "alignSelf": "center"\n  }`);
    expect(module("")).toContain(`"content": {\n    "flex": 1\n  }`);
  });
});

describe("gesture follow on Preact and Expo", () => {
  const semantics = (follow: unknown, nodeId = "gesture.node") => ({
    nodeId,
    presentation: { recipe: "layout", variant: "swipe", tone: "neutral", emphasis: "regular", density: "comfortable", tokenRoles: [] },
    accessibility: { role: "group", live: "off", focus: "none", hidden: false },
    interaction: { focusable: false, operable: true, gesture: { kind: "swipe", assignments: [], ...(follow === undefined ? {} : { follow }) } },
    style: { templateId: "template", component: "container", variant: "swipe", tokenBindings: {}, tokenValues: {}, properties: {} },
    gesture: { kind: "swipe", update: vi.fn(), release: vi.fn() },
  });

  it("publishes the drag and follow inputs from the Preact host", async () => {
    const { createPreactDomRendererHost } = await import("@slopmissle/preact-dom") as any;
    const host = createPreactDomRendererHost();
    const node = semantics({ axes: ["offsetX"], settleRole: "motion.settle" });
    const container = host.createContainer({ kind: "overlay" }, [], node);
    expect(container.props["data-slopmissle-gesture-follow"]).toBe("offsetX");
    expect(container.props["data-slopmissle-layout"]).toBe("overlay");
    expect(container.props.style).toMatchObject({
      "--slopmissle-gesture-follow-x": 1,
      "--slopmissle-gesture-settle": "calc(var(--slopmissle-motion-settle) * 1ms)",
    });
    const properties = new Map<string, string>();
    const element = {
      style: { setProperty: (name: string, value: string) => { properties.set(name, value); }, removeProperty: (name: string) => { properties.delete(name); } },
      setAttribute: vi.fn(), removeAttribute: vi.fn(), setPointerCapture: vi.fn(),
    };
    container.props.onPointerDown({ clientX: 0, clientY: 0, timeStamp: 0, pointerId: 3, currentTarget: element });
    // A re-render between moves must not lose the drag.
    const rerendered = host.createContainer({ kind: "overlay" }, [], node);
    rerendered.props.onPointerMove({ clientX: 30, clientY: 4, timeStamp: 50, currentTarget: element });
    expect(Object.fromEntries(properties)).toEqual({ "--slopmissle-gesture-x": "30px", "--slopmissle-gesture-y": "4px", "--slopmissle-gesture-dx": "30" });
    expect(element.setPointerCapture).toHaveBeenCalledWith(3);
    rerendered.props.onPointerUp({ currentTarget: element });
    expect(node.gesture.release).toHaveBeenCalledWith(expect.objectContaining({ offsetX: 30, offsetY: 4 }));
    expect(properties.size).toBe(0);
    rerendered.props.onPointerCancel({ currentTarget: element });
    rerendered.props.onPointerMove({ clientX: 1, clientY: 1, timeStamp: 1 });
    expect(host.createContainer({ kind: "overlay" }, [], semantics(undefined)).props).not.toHaveProperty("data-slopmissle-gesture-follow");
  });

  it("keeps a native drag alive across re-renders and moves following content", async () => {
    const { nativeFollowTransform } = await import("@slopmissle/expo");
    const primitives = { View: "View", Text: "Text", Pressable: "Pressable" } as unknown as ExpoNativePrimitives;
    const host = createExpoRendererHost({ primitives }) as any;
    const node = semantics({ axes: ["offsetX"] }, "gesture.native");
    const first = host.createContainer({ kind: "overlay" }, [], node);
    // Following content is wrapped; its real view props travel inside.
    expect(first.props.semantics).toBe(node);
    const handlers = first.props.props;
    handlers.onResponderGrant({ nativeEvent: { pageX: 10, pageY: 10, timestamp: 0 } });
    const second = host.createContainer({ kind: "overlay" }, [], node).props.props;
    second.onResponderMove({ nativeEvent: { pageX: 50, pageY: 12, timestamp: 100 } });
    expect(node.gesture.update).toHaveBeenLastCalledWith(expect.objectContaining({ offsetX: 40, offsetY: 2 }));
    second.onResponderRelease();
    expect(node.gesture.release).toHaveBeenCalledWith(expect.objectContaining({ offsetX: 40 }));
    second.onResponderTerminate();
    expect(nativeFollowTransform({ axes: ["offsetX"] }, { x: 40, y: 2 }))
      .toEqual([{ translateX: 40 }, { translateY: 0 }]);
    expect(nativeFollowTransform({ axes: ["offsetY"] }, { x: 40, y: 2 }))
      .toEqual([{ translateX: 0 }, { translateY: 2 }]);
    // Without follow, the container is the plain view.
    expect(host.createContainer({ kind: "overlay" }, [], semantics(undefined, "gesture.plain")).props).toHaveProperty("onResponderMove");
  });
});
