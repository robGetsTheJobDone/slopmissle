import { describe, expect, it } from "vitest";
import { compile } from "@slopmissle/dsl";
import { lowerToUi, UiLoweringError } from "@slopmissle/ui";
import { emitDesignStyleCss, emitDesignStyleNative } from "@slopmissle/renderer-template";

const app = (styles: string) => `app Aligned
designToken Ink { role "content.foreground" category color light "#111111" dark "#eeeeee" }
designToken Space { role "layout.spacing" category spacing light 16 dark 16 }
designToken ListSpace { role "collection.spacing" category spacing light 12 dark 12 }
designToken Panel { role "component.background" category color light "#ffffff" dark "#222222" }
designToken PanelInk { role "component.foreground" category color light "#111111" dark "#eeeeee" }
designToken PanelRound { role "component.radius" category radius light 18 dark 18 }
designToken Brand { role "control.background" category color light "#ff4d2e" dark "#ff6a3d" }
designToken OnBrand { role "control.foreground" category color light "#ffffff" dark "#000000" }
designToken Round { role "control.radius" category radius light 999 dark 999 }
designToken Gap { role "control.spacing" category spacing light 10 dark 12 }
${styles}
component Tabs {
  stack horizontal style "bar" {
    text "Hello" style "label"
    button "Go" style "tab" { set Picked.chosen = true }
  }
}
localState Picked {
  owner Tabs
  field chosen: boolean
}
derivedState HasPicked {
  from Picked compute state.chosen == true
  exposeTo Tabs
}
`;

describe("designStyle contentAlign", () => {
  it("centres content vertically on the web without disturbing textAlign", () => {
    const ui = lowerToUi(compile(app(
      `designStyle Tab { variant "tab" minHeight 44 textAlign "center" contentAlign "center" }`,
    )));
    const css = emitDesignStyleCss(ui, "light");
    expect(css).toContain("min-height: 44px;");
    expect(css).toContain("text-align: center;");
    expect(css).toContain("align-content: center;\n  display: grid;");
  });

  it("maps every alignment on native", () => {
    const native = (alignment: string) => emitDesignStyleNative(
      lowerToUi(compile(app(`designStyle Tab { variant "tab" contentAlign "${alignment}" }`))),
      "light",
    ).variants.tab;
    expect(native("start")).toEqual({ justifyContent: "flex-start" });
    expect(native("center")).toEqual({ justifyContent: "center" });
    expect(native("end")).toEqual({ justifyContent: "flex-end" });
  });

  it("rejects values outside start, center and end, and design tokens", () => {
    expect(() => compile(app(`designStyle Tab { variant "tab" contentAlign "middle" }`)))
      .toThrow("INVALID_DESIGN_STYLE_VALUE");
    expect(() => compile(app(`designStyle Tab { variant "tab" contentAlign Ink }`)))
      .toThrow("INVALID_DESIGN_STYLE_TOKEN");
  });

  it("refuses it on a stack, where it would do nothing", () => {
    const lower = () => lowerToUi(compile(app(`designStyle Bar { variant "bar" contentAlign "center" }`)));
    expect(lower).toThrow(UiLoweringError);
    expect(lower).toThrow("Design style Bar sets contentAlign, but \"bar\" styles a stack or grid");
  });

  it("allows it on a text label", () => {
    const ui = lowerToUi(compile(app(`designStyle Label { variant "label" minHeight 40 contentAlign "end" }`)));
    expect(emitDesignStyleCss(ui, "light")).toContain("align-content: end;");
  });
});
