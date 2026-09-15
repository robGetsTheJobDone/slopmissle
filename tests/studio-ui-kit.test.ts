/**
 * @vitest-environment jsdom
 *
 * The studio ui-kit is the only place spacing, colour and control shape are
 * decided. These tests hold that line: they assert the primitives return real
 * elements, that layout is gap-based, that the spacing scale is one ordered
 * scale, that buttons are actually shaped controls rather than bare rectangles,
 * and - the guard at the end - that nothing in the kit's own output reintroduces
 * a margin, a hex colour or a second palette.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

import {
  button,
  chip,
  emptyState,
  heading,
  panel,
  stack,
  text,
  uiKitContractVersion,
  type Size,
  type Space,
  type Tone,
} from "../apps/grammar-graph/src/ui-kit.js";

const SPACES: Space[] = [0, 1, 2, 3, 4, 6, 8];
const TONES: Tone[] = ["default", "muted", "accent", "positive", "warning", "critical"];
const SIZES: Size[] = ["xs", "sm", "md", "lg"];
const VARIANTS = ["primary", "secondary", "ghost", "danger"] as const;

const classList = (element: Element): string[] => Array.from(element.classList);

/** Every class the kit can emit, for the guard test at the end. */
function everyEmittedClass(): string[] {
  const elements: Element[] = [];
  for (const space of SPACES) {
    elements.push(stack({ gap: space, pad: space }));
    elements.push(panel({ pad: space }));
  }
  for (const tone of TONES) {
    elements.push(text("value", { tone }));
    elements.push(chip("7", { tone }));
  }
  for (const size of SIZES) {
    elements.push(text("value", { size, weight: "strong", mono: true, breakAnywhere: true }));
    for (const variant of VARIANTS) elements.push(button("Go", { variant, size }));
  }
  elements.push(
    stack({ direction: "column", align: "baseline", justify: "between", wrap: true }),
    panel({ raised: true }),
    heading("Entities", { count: 3, blurb: "Everything the app stores." }),
    emptyState("This application declares no jobs.", "Add one from the rail."),
  );

  const classNames = new Set<string>();
  for (const element of elements) {
    for (const node of [element, ...Array.from(element.querySelectorAll("*"))]) {
      for (const name of classList(node)) classNames.add(name);
    }
  }
  return [...classNames];
}

describe("studio ui-kit", () => {
  it("is the frozen contract the surfaces build against", () => {
    expect(uiKitContractVersion).toBe(1);
  });

  describe("element and role", () => {
    it("returns a real element with the expected tag and role for every primitive", () => {
      expect(stack().tagName).toBe("DIV");
      expect(text("x").tagName).toBe("SPAN");
      expect(panel().tagName).toBe("SECTION");
      expect(chip("1").tagName).toBe("SPAN");
      expect(heading("Entities").tagName).toBe("HEADER");
      expect(emptyState("a", "b").tagName).toBe("DIV");

      const control = button("Run");
      expect(control.tagName).toBe("BUTTON");
      // An explicit type: inside a form a default button submits it.
      expect(control.type).toBe("button");
      // An empty state is a live announcement of what is true, not decoration.
      expect(emptyState("a", "b").getAttribute("role")).toBe("status");
    });

    it("tags each primitive so a surface can be inspected and debugged", () => {
      expect((stack() as HTMLElement).dataset["ui"]).toBe("stack");
      expect((text("x") as HTMLElement).dataset["ui"]).toBe("text");
      expect(button("x").dataset["ui"]).toBe("button");
      expect((panel() as HTMLElement).dataset["ui"]).toBe("panel");
      expect((chip("x") as HTMLElement).dataset["ui"]).toBe("chip");
      expect((heading("x") as HTMLElement).dataset["ui"]).toBe("heading");
      expect((emptyState("a", "b") as HTMLElement).dataset["ui"]).toBe("empty-state");
    });

    it("appends the children it is given, in order", () => {
      const first = text("first");
      const second = text("second");
      const container = stack({ gap: 2 }, first, second);
      expect(Array.from(container.children)).toEqual([first, second]);
      expect(Array.from(panel({ pad: 2 }, first).children)).toEqual([first]);
    });
  });

  describe("layout is gap, never margin", () => {
    it("emits flex layout with a gap class and no margin utility", () => {
      const container = stack({ direction: "column", gap: 3 });
      expect(classList(container)).toContain("flex");
      expect(classList(container)).toContain("flex-col");
      expect(classList(container)).toContain("gap-3");
      expect(classList(container).some((name) => /^-?m[trblxyse]?-/.test(name))).toBe(false);
    });

    it("defaults to a row and carries alignment, justification and wrapping", () => {
      expect(classList(stack())).toContain("flex-row");
      expect(classList(stack())).toContain("flex-nowrap");
      expect(classList(stack({ wrap: true }))).toContain("flex-wrap");
      expect(classList(stack({ align: "baseline" }))).toContain("items-baseline");
      expect(classList(stack({ justify: "between" }))).toContain("justify-between");
      expect(classList(stack({ className: "flow-strip-row" }))).toContain("flow-strip-row");
    });
  });

  describe("one spacing scale", () => {
    it("maps each Space value to a distinct, ordered gap and pad class", () => {
      const gaps = SPACES.map((space) => {
        const found = classList(stack({ gap: space })).find((name) => name.startsWith("gap-"));
        expect(found).toBeDefined();
        return found!;
      });
      expect(gaps).toEqual(["gap-0", "gap-1", "gap-2", "gap-3", "gap-4", "gap-6", "gap-8"]);
      expect(new Set(gaps).size).toBe(SPACES.length);

      const pads = SPACES.map((space) => classList(stack({ pad: space })).find((name) => /^p-/.test(name))!);
      expect(pads).toEqual(["p-0", "p-1", "p-2", "p-3", "p-4", "p-6", "p-8"]);

      // Ordered: the numeric index rises with the scale, on both axes.
      const index = (name: string) => Number(name.split("-")[1]);
      expect(gaps.map(index)).toEqual([...gaps.map(index)].sort((a, b) => a - b));
      expect(pads.map(index)).toEqual(gaps.map(index));
    });

    it("gives the same Space value the same distance through gap and pad", () => {
      for (const space of SPACES) {
        const container = stack({ gap: space, pad: space });
        expect(classList(container)).toContain(`gap-${space}`);
        expect(classList(container)).toContain(`p-${space}`);
      }
    });
  });

  describe("button", () => {
    it("carries padding, radius and a focus-visible affordance in every variant", () => {
      for (const variant of VARIANTS) {
        const names = classList(button("Run", { variant }));
        expect(names.some((name) => /^px-[0-9]/.test(name))).toBe(true);
        expect(names.some((name) => /^py-[0-9]/.test(name))).toBe(true);
        expect(names.some((name) => name.startsWith("rounded"))).toBe(true);
        expect(names.some((name) => name.startsWith("focus-visible:outline"))).toBe(true);
        expect(names.some((name) => name.startsWith("hover:"))).toBe(true);
        expect(names.some((name) => name.startsWith("active:"))).toBe(true);
      }
    });

    it("sizes the padding from the one scale", () => {
      for (const size of SIZES) {
        const names = classList(button("Run", { size }));
        const horizontal = Number(names.find((name) => name.startsWith("px-"))!.slice(3));
        const vertical = Number(names.find((name) => name.startsWith("py-"))!.slice(3));
        expect(SPACES).toContain(horizontal as Space);
        expect(SPACES).toContain(vertical as Space);
      }
    });

    it("records label, variant, disabled state and title", () => {
      const control = button("Delete", { variant: "danger", disabled: true, title: "Removes the declaration" });
      expect(control.textContent).toBe("Delete");
      expect(control.dataset["variant"]).toBe("danger");
      expect(control.disabled).toBe(true);
      expect(control.title).toBe("Removes the declaration");
      expect(classList(control).some((name) => name.startsWith("disabled:"))).toBe(true);
      expect(button("Save").dataset["variant"]).toBe("secondary");
      expect(button("Save").disabled).toBe(false);
    });
  });

  describe("text", () => {
    it("renders the value and the default tone, size and weight", () => {
      const element = text("Reservation");
      expect(element.textContent).toBe("Reservation");
      expect(classList(element)).toContain("text-ink");
      expect(classList(element)).toContain("font-normal");
      expect(classList(element)).toContain("font-sans");
    });

    it("switches to the monospace face for identifiers and keywords", () => {
      expect(classList(text("entity.reservation", { mono: true }))).toContain("font-mono");
      expect(classList(text("entity.reservation", { mono: true }))).not.toContain("font-sans");
    });

    it("wraps long stable ids instead of overflowing", () => {
      const names = classList(text("ui.restaurant-dashboard.reservation-table.row", { breakAnywhere: true }));
      expect(names).toContain("wrap-anywhere");
      // A flex child will not shrink below its content without this, so the
      // break never happens and the detail panel scrolls sideways.
      expect(names).toContain("min-w-0");
      expect(classList(text("short"))).not.toContain("wrap-anywhere");
    });

    it("has a distinct class for every tone, size and weight", () => {
      const tones = TONES.map((tone) => classList(text("x", { tone })).find((name) => name.startsWith("text-"))!);
      expect(new Set(tones).size).toBe(TONES.length);
      const sizes = SIZES.map((size) => classList(text("x", { size })).find((name) => name.startsWith("text-") && name !== "text-ink")!);
      expect(new Set(sizes).size).toBe(SIZES.length);
      expect(classList(text("x", { weight: "strong" }))).toContain("font-semibold");
      expect(classList(text("x", { weight: "medium" }))).toContain("font-medium");
    });
  });

  describe("panel", () => {
    it("is a bounded surface with inner padding from the scale", () => {
      const element = panel({ pad: 4 });
      expect(classList(element)).toContain("p-4");
      expect(classList(element)).toContain("rounded-lg");
      expect(classList(element)).toContain("border-rule");
      expect(classList(element)).toContain("bg-surface");
    });

    it("only raises when asked", () => {
      expect(classList(panel({ raised: true })).some((name) => name.startsWith("shadow-") && name !== "shadow-none")).toBe(true);
      expect(classList(panel())).toContain("shadow-none");
    });
  });

  describe("chip and heading render counts", () => {
    it("renders the chip label and a distinct swatch per tone", () => {
      const element = chip("12", { tone: "warning", title: "12 unresolved" });
      expect(element.textContent).toBe("12");
      expect(element.title).toBe("12 unresolved");
      expect(element.dataset["tone"]).toBe("warning");
      // The tone classes only, with the type-size class (`text-xs`) filtered out.
      const swatches = TONES.map((tone) =>
        classList(chip("1", { tone }))
          .filter((name) => /^(bg|border|text)-/.test(name) && !/^text-(xs|sm|base|lg)$/.test(name))
          .join(" "),
      );
      expect(new Set(swatches).size).toBe(TONES.length);
    });

    it("renders the heading title, its count and its blurb", () => {
      const element = heading("Entities", { count: 7, blurb: "Everything the app stores." });
      const title = element.querySelector("h3");
      expect(title?.textContent).toBe("Entities");
      const count = element.querySelector('[data-ui="chip"]');
      expect(count?.textContent).toBe("7");
      expect(element.textContent).toContain("Everything the app stores.");
    });

    it("renders a zero count rather than dropping it, and omits an absent one", () => {
      expect(heading("Jobs", { count: 0 }).querySelector('[data-ui="chip"]')?.textContent).toBe("0");
      expect(heading("Jobs").querySelector('[data-ui="chip"]')).toBeNull();
      expect(heading("Jobs").textContent).toBe("Jobs");
    });
  });

  describe("emptyState", () => {
    it("renders both strings, as given, in hierarchy", () => {
      const element = emptyState("This application declares no background jobs.", "Add one from the rail to see it here.");
      const runs = Array.from(element.querySelectorAll('[data-ui="text"]'));
      expect(runs).toHaveLength(2);
      expect(runs[0]?.textContent).toBe("This application declares no background jobs.");
      expect(runs[1]?.textContent).toBe("Add one from the rail to see it here.");
      // Title above detail: stronger weight and ink, detail muted and smaller.
      expect(classList(runs[0]!)).toContain("font-semibold");
      expect(classList(runs[0]!)).toContain("text-ink");
      expect(classList(runs[1]!)).toContain("text-muted");
      expect(classList(runs[1]!)).toContain("text-xs");
    });

    it("spaces its two runs with a gap, never a margin", () => {
      const names = classList(emptyState("a", "b"));
      expect(names.some((name) => name.startsWith("gap-"))).toBe(true);
      expect(names.some((name) => /^-?m[trblxyse]?-/.test(name))).toBe(false);
    });
  });

  describe("guard: no forbidden literals anywhere in the kit's output", () => {
    const emitted = everyEmittedClass();

    it("emits no margin utility - layout is gap only", () => {
      expect(emitted.filter((name) => /(^|:)-?m[trblxyse]?-/.test(name))).toEqual([]);
    });

    it("emits no hex colour and no arbitrary colour value", () => {
      expect(emitted.filter((name) => /#[0-9a-fA-F]{3}/.test(name))).toEqual([]);
      expect(emitted.filter((name) => /\[(rgb|hsl|oklch|#)/.test(name))).toEqual([]);
    });

    it("emits no Tailwind palette name - colour is studio tokens only", () => {
      const palette = /(slate|gray|grey|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(50|[1-9]00|950)/;
      expect(emitted.filter((name) => palette.test(name))).toEqual([]);
    });

    it("names only colours that exist in the studio theme", () => {
      const allowed = new Set([
        "ground", "surface", "sunk", "ink", "muted", "rule",
        "accent", "accent-soft", "ok", "ok-soft", "warn", "warn-soft", "bad", "bad-soft",
        "transparent", "current", "inherit",
      ]);
      // `outline-offset-2` is a distance, not a colour; it is excluded by name.
      const colourUtility = /^(?:[a-z-]+:)*(?:bg|text|border|outline|ring|fill|stroke|shadow|decoration|divide|from|via|to)-(?!offset-)(.+?)(?:\/\d+)?$/;
      const typography = new Set(["xs", "sm", "base", "lg", "xl", "2xl", "center", "left", "right", "none", "md", "full", "1", "2", "4", "8", "solid"]);
      for (const name of emitted) {
        const match = colourUtility.exec(name);
        const value = match?.[1];
        if (!value || typography.has(value)) continue;
        expect({ name, value, allowed: [...allowed] }).toSatisfy(() => allowed.has(value));
      }
    });
  });

  describe("the generated stylesheet resolves the studio tokens", () => {
    const tailwindEntry = readFileSync("apps/grammar-graph/src/tailwind.css", "utf8");

    it("maps every theme colour through a --studio-* variable", () => {
      const themeBlock = tailwindEntry.slice(tailwindEntry.indexOf("@theme"));
      const declarations = [...themeBlock.matchAll(/(--color-[a-z-]+):\s*([^;]+);/g)];
      expect(declarations.length).toBeGreaterThan(10);
      for (const [, name, value] of declarations) {
        if (name === "--color-*" || value === "transparent" || value === "currentColor") continue;
        expect(value).toMatch(/^var\(--studio-[a-z-]+\)$/);
      }
    });

    it("erases the stock Tailwind palette so there is only one", () => {
      expect(tailwindEntry).toContain("--color-*: initial;");
    });

    it("skips preflight so the hand-written studio sheets keep working", () => {
      expect(tailwindEntry).not.toContain("preflight");
      expect(tailwindEntry).toContain('@import "tailwindcss/utilities.css"');
    });

    it("is pulled into the served page by style.css", () => {
      const studioStyles = readFileSync("apps/grammar-graph/src/style.css", "utf8");
      expect(studioStyles).toContain('@import "./tailwind.css";');
      // An @import must precede every rule in the sheet.
      expect(studioStyles.indexOf('@import "./tailwind.css";')).toBeLessThan(studioStyles.indexOf("{"));
    });
  });
});
