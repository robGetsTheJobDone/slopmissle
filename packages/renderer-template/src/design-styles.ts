import {
  designStyleProperties,
  type DesignStylePart,
  type DesignStyleProperty,
  type DesignStyleState,
} from "@slopmissle/ir";
import type { UiIr, UiStyle, UiStyleDeclaration, UiTheme } from "@slopmissle/ui";

/**
 * Lowers the UI IR style table to each platform's styling. Both emitters read
 * the same declarations and the same elevation scale, which is what keeps a
 * declared look identical on the web and on native.
 */

export class DesignStyleEmissionError extends Error {
  constructor(readonly problems: readonly string[]) {
    super(problems.join("\n"));
    this.name = "DesignStyleEmissionError";
  }
}

/** The CSS custom property a design-token role is published under. */
export function cssCustomPropertyName(role: string): string {
  return `--slopmissle-${role.replaceAll(".", "-").replaceAll(/[^a-zA-Z0-9-]/g, "-")}`;
}

interface ElevationLevel {
  offsetY: number;
  blur: number;
  opacity: number;
}

/** One shared shadow scale: index is the authored `elevation` level. */
const elevationLevels: readonly ElevationLevel[] = [
  { offsetY: 0, blur: 0, opacity: 0 },
  { offsetY: 1, blur: 2, opacity: 0.08 },
  { offsetY: 2, blur: 6, opacity: 0.1 },
  { offsetY: 6, blur: 16, opacity: 0.12 },
  { offsetY: 12, blur: 28, opacity: 0.16 },
  { offsetY: 24, blur: 56, opacity: 0.2 },
];

const propertyOrder = new Map(designStyleProperties.map((property, index) => [property, index]));

/** Shorthands first (`padding` before `paddingX`) regardless of authored order. */
function ordered(declarations: readonly UiStyleDeclaration[]): UiStyleDeclaration[] {
  return [...declarations].sort(
    (left, right) => propertyOrder.get(left.property)! - propertyOrder.get(right.property)!,
  );
}

function selectedTheme(ui: UiIr, mode: string): UiTheme {
  const theme = ui.themes[0];
  if (!theme) throw new DesignStyleEmissionError(["Design styles require an application design-token theme"]);
  if (!theme.modes.includes(mode)) {
    throw new DesignStyleEmissionError([`Design styles cannot resolve unknown theme mode ${mode}`]);
  }
  return theme;
}

function tokenValue(theme: UiTheme, tokenId: string, mode: string): string | number {
  const value = theme.tokens.find((token) => token.id === tokenId)?.values
    .find((candidate) => candidate.mode === mode)?.value;
  if (value === undefined) {
    throw new DesignStyleEmissionError([`Design token ${tokenId} has no value in ${mode} mode`]);
  }
  return value;
}

function breakpointWidth(theme: UiTheme, tokenId: string, mode: string): number {
  const value = tokenValue(theme, tokenId, mode);
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new DesignStyleEmissionError([`Breakpoint token ${tokenId} must be a non-negative number`]);
  }
  return value;
}

// ── Shared ───────────────────────────────────────────────────────────────────

type Declarations = readonly UiStyleDeclaration[];

/** The look in force when `over` applies on top of the resting declarations. */
function inForce(base: Declarations, over: Declarations): UiStyleDeclaration[] {
  const overridden = new Set(over.map((declaration) => declaration.property));
  return [...base.filter((declaration) => !overridden.has(declaration.property)), ...over];
}

function find(declarations: Declarations, property: DesignStyleProperty): UiStyleDeclaration | undefined {
  return declarations.find((declaration) => declaration.property === property);
}

function touches(declarations: Declarations, properties: readonly DesignStyleProperty[]): boolean {
  return declarations.some((declaration) => properties.includes(declaration.property));
}

function literalNumber(declarations: Declarations, property: DesignStyleProperty, fallback: number): number {
  const value = find(declarations, property)?.value;
  return value?.kind === "literal" ? Number(value.value) : fallback;
}

const backgroundGradient: readonly DesignStyleProperty[] = ["background", "gradientTo", "gradientAngle"];
const foregroundGradient: readonly DesignStyleProperty[] = ["foreground", "foregroundTo", "gradientAngle"];
const translation: readonly DesignStyleProperty[] = ["translateX", "translateY"];
const transformation: readonly DesignStyleProperty[] = ["rotate", "scale", "translateX", "translateY"];

/** Properties that only mean something together with others, emitted as one line. */
const composed = new Set<DesignStyleProperty>(["gradientTo", "foregroundTo", "gradientAngle", "translateX", "translateY"]);

// ── CSS ──────────────────────────────────────────────────────────────────────

const cssProperties: Record<DesignStyleProperty, string> = {
  background: "background",
  gradientTo: "background-image",
  foreground: "color",
  foregroundTo: "background-image",
  gradientAngle: "background-image",
  borderColor: "border-color",
  borderWidth: "border-width",
  borderStyle: "border-style",
  radius: "border-radius",
  radiusTopLeft: "border-top-left-radius",
  radiusTopRight: "border-top-right-radius",
  radiusBottomLeft: "border-bottom-left-radius",
  radiusBottomRight: "border-bottom-right-radius",
  padding: "padding",
  paddingX: "padding-inline",
  paddingY: "padding-block",
  paddingTop: "padding-top",
  paddingBottom: "padding-bottom",
  paddingLeft: "padding-left",
  paddingRight: "padding-right",
  margin: "margin",
  marginX: "margin-inline",
  marginY: "margin-block",
  marginTop: "margin-top",
  marginBottom: "margin-bottom",
  gap: "gap",
  width: "width",
  height: "height",
  minHeight: "min-height",
  maxWidth: "max-width",
  alignSelf: "align-self",
  justifySelf: "justify-self",
  grow: "flex",
  justify: "justify-content",
  wrap: "flex-wrap",
  direction: "flex-direction",
  display: "display",
  overflow: "overflow",
  fontFamily: "font-family",
  fontSize: "font-size",
  fontWeight: "font-weight",
  lineHeight: "line-height",
  letterSpacing: "letter-spacing",
  textAlign: "text-align",
  contentAlign: "align-content",
  opacity: "opacity",
  elevation: "box-shadow",
  rotate: "rotate",
  scale: "scale",
  translateX: "translate",
  translateY: "translate",
  transition: "transition",
  pin: "position",
};

const fontFallback = "ui-sans-serif, system-ui, sans-serif";

/** What a transition eases: exactly the properties a state can change visibly. */
const transitioned = ["background-color", "color", "border-color", "opacity", "box-shadow", "rotate", "scale", "translate"];

const flexPlacement: Record<string, string> = {
  start: "flex-start",
  center: "center",
  end: "flex-end",
  stretch: "stretch",
  between: "space-between",
};

function cssValue(declaration: UiStyleDeclaration): string {
  const { property, value } = declaration;
  if (value.kind === "token") {
    const reference = `var(${cssCustomPropertyName(value.role)})`;
    if (value.category === "duration") return `calc(${reference} * 1ms)`;
    // Spacing and radius tokens are published with a px unit; bare numbers are not.
    if (value.category === "number") {
      if (property === "fontWeight") return reference;
      if (property === "opacity") return `calc(${reference} / 100)`;
      return `calc(${reference} * 1px)`;
    }
    return property === "fontFamily" ? `${reference}, ${fontFallback}` : reference;
  }
  const raw = value.value;
  switch (property) {
    case "background":
    case "gradientTo":
    case "foreground":
    case "foregroundTo":
    case "borderColor":
    case "borderStyle":
    case "textAlign":
    case "contentAlign":
    case "wrap":
    case "overflow":
    case "pin":
    case "fontWeight":
      return String(raw);
    case "alignSelf":
    case "justify":
      return flexPlacement[String(raw)]!;
    case "justifySelf":
      return String(raw);
    case "fontFamily":
      return `"${String(raw)}", ${fontFallback}`;
    case "opacity":
    case "scale":
      return String(Number(raw) / 100);
    case "rotate":
    case "gradientAngle":
      return `${String(raw)}deg`;
    case "transition":
      return `${String(raw)}ms`;
    // A growing child takes an equal share of the free space, and may shrink
    // below its content instead of pushing its siblings out.
    case "grow":
      return Number(raw) > 0 ? `${String(raw)} 1 0%` : "0 1 auto";
    case "elevation": {
      const level = elevationLevels[Number(raw)]!;
      return level.opacity === 0
        ? "none"
        : `0 ${level.offsetY}px ${level.blur}px rgb(0 0 0 / ${level.opacity})`;
    }
    default:
      return raw === "fill" ? "100%" : `${String(raw)}px`;
  }
}

function cssGradient(effective: Declarations, from: DesignStyleProperty, to: DesignStyleProperty): string {
  const angle = find(effective, "gradientAngle");
  return `linear-gradient(${angle ? cssValue(angle) : "180deg"}, ${cssValue(find(effective, from)!)}, ${cssValue(find(effective, to)!)})`;
}

/**
 * `block` is what one rule sets; `resting` is the base look it sits on. A rule
 * that changes one end of a gradient or one axis of a translation still has to
 * restate the whole value, which is why the resting look is needed here.
 */
function cssDeclarations(block: Declarations, resting: Declarations, rangedDisplay = false): string[] {
  const effective = inForce(resting, block);
  const lines = ordered(block).filter((declaration) => !composed.has(declaration.property)).flatMap((declaration) => {
    const value = cssValue(declaration);
    switch (declaration.property) {
      // A width or colour alone draws nothing until the border has a style.
      case "borderWidth": return [`border-width: ${value};`, "border-style: solid;"];
      // Content only moves vertically inside a box that lays it out as a track.
      // A one-cell grid does that for a link, a label and a button alike, and
      // leaves the content full width so `textAlign` keeps working.
      case "contentAlign": return [`align-content: ${value};`, "display: grid;"];
      case "grow": return [`flex: ${value};`, ...(value.startsWith("0 ") ? [] : ["min-width: 0;"])];
      case "transition": return [`transition: ${transitioned.map((property) => `${property} ${value} ease`).join(", ")};`];
      // Centred on the edge with a gutter either side. `transform` is used so
      // the authored `translateX` / `translateY` remain free to compose with it.
      case "pin": return ["position: fixed;", "left: 50%;", "transform: translateX(-50%);", "width: calc(100% - 32px);", `${value}: 0;`, "z-index: 30;"];
      // Hosts lay stacks out with inline styles, which only an important rule outranks.
      case "direction": return [`flex-direction: ${declaration.value.kind === "literal" && declaration.value.value === "horizontal" ? "row" : "column"} !important;`];
      // In a state, `hidden` holds while the state does; `shown` is the default.
      // At rest and per breakpoint `styleCss` turns it into width ranges instead.
      case "display": return !rangedDisplay && declaration.value.kind === "literal" && declaration.value.value === "hidden"
        ? ["display: none !important;"]
        : [];
      default: return [`${cssProperties[declaration.property]}: ${value};`];
    }
  });
  if (touches(block, backgroundGradient) && find(effective, "gradientTo") && find(effective, "background")) {
    lines.push(`background-image: ${cssGradient(effective, "background", "gradientTo")};`);
  }
  if (touches(block, foregroundGradient) && find(effective, "foregroundTo") && find(effective, "foreground")) {
    lines.push(
      `background-image: ${cssGradient(effective, "foreground", "foregroundTo")};`,
      "-webkit-background-clip: text;",
      "background-clip: text;",
      "-webkit-text-fill-color: transparent;",
    );
  }
  if (touches(block, translation)) {
    lines.push(`translate: ${literalNumber(effective, "translateX", 0)}px ${literalNumber(effective, "translateY", 0)}px;`);
  }
  return lines;
}

function variantSelector(variant: string): string {
  // The two bare attributes add specificity only: a declared look outranks the
  // template's recipe defaults whatever order the stylesheets load in.
  return `[data-slopmissle-variant="${attributeValue(variant)}"][data-slopmissle-recipe][data-slopmissle-tone]`;
}

const cssStateSelectors: Record<Exclude<DesignStyleState, "current">, readonly string[]> = {
  hover: [":hover"],
  pressed: [":active"],
  focused: [":focus-visible"],
  disabled: [":disabled", '[aria-disabled="true"]'],
};

function attributeValue(value: string): string {
  if (/[\x00-\x1f\x7f]/.test(value)) {
    throw new DesignStyleEmissionError([`${JSON.stringify(value)} cannot be used in a CSS selector`]);
  }
  return value.replaceAll("\\", "\\\\").replaceAll('"', '\\"');
}

/**
 * A navigation control is current when the document is on its route. DOM hosts
 * publish the route on the root element and on each control, so the match is a
 * selector per route and needs no re-render when the route changes.
 */
function currentSelectors(selector: string, routes: readonly string[]): string[] {
  return routes.map((route) => {
    const name = attributeValue(route);
    return `:root[data-slopmissle-route="${name}"] ${selector}[data-slopmissle-route="${name}"]`;
  });
}

/** Every route some navigation control in the application leads to. */
function navigationRoutes(ui: UiIr): string[] {
  const routes = new Set<string>();
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) { value.forEach(visit); return; }
    if (value === null || typeof value !== "object") return;
    const record = value as { kind?: unknown; handler?: { kind?: unknown; route?: unknown } };
    if (record.kind === "control" && record.handler?.kind === "navigation" && typeof record.handler.route === "string") {
      routes.add(record.handler.route);
    }
    Object.values(value).forEach(visit);
  };
  visit(ui.surfaces);
  return [...routes].sort();
}

/** Hosts draw these inside the styled node; the selectors name them by role. */
const cssPartSelectors: Record<DesignStylePart, string> = {
  label: " label",
  input: " :is(input, select, textarea)",
  submit: ' button[type="submit"]',
};

function cssRule(selectors: readonly string[], block: Declarations, resting: Declarations, indent = "", rangedDisplay = false): string {
  const lines = cssDeclarations(block, resting, rangedDisplay);
  if (lines.length === 0) return "";
  const body = lines.map((line) => `${indent}  ${line}`).join("\n");
  return `${indent}${selectors.join(`,\n${indent}`)} {\n${body}\n${indent}}`;
}

/**
 * Hosts give elements their display inline, so `hidden` must be an important
 * rule, and an important rule cannot be undone by a wider `shown`. The resting
 * value and each breakpoint's are therefore folded into the width ranges where
 * the element is hidden, each one rule.
 */
function displayRangeCss(selector: string, resting: Declarations, breakpoints: ReadonlyArray<{ declarations: Declarations; width: number }>): string[] {
  const steps = [{ width: 0, declarations: resting }, ...breakpoints]
    .map((step) => ({ width: step.width, value: find(step.declarations, "display")?.value }))
    .filter((step, index) => index === 0 || step.value !== undefined)
    .map((step) => ({ width: step.width, hidden: step.value?.kind === "literal" && step.value.value === "hidden" }));
  const blocks: string[] = [];
  steps.forEach((step, index) => {
    if (!step.hidden) return;
    const until = steps.slice(index + 1).find((next) => !next.hidden)?.width;
    if (index > 0 && steps[index - 1]!.hidden) return;
    const conditions = [
      ...(step.width > 0 ? [`(min-width: ${step.width}px)`] : []),
      ...(until === undefined ? [] : [`(max-width: ${until - 0.02}px)`]),
    ];
    const rule = `${selector} {\n  display: none !important;\n}`;
    blocks.push(conditions.length === 0
      ? rule
      : `@media ${conditions.join(" and ")} {\n${rule.split("\n").map((line) => `  ${line}`).join("\n")}\n}`);
  });
  return blocks;
}

function styleCss(style: UiStyle, theme: UiTheme, mode: string, routes: readonly string[]): string[] {
  const selector = variantSelector(style.variant);
  const resting = style.declarations;
  const blocks: string[] = [];
  if (resting.length > 0) blocks.push(cssRule([selector], resting, resting, "", true));
  for (const part of style.parts ?? []) {
    blocks.push(cssRule([`${selector}${cssPartSelectors[part.part]}`], part.declarations, part.declarations));
  }
  // Later states win ties, so order them from least to most specific intent.
  const stateOrder: readonly DesignStyleState[] = ["current", "hover", "focused", "pressed", "disabled"];
  for (const state of [...style.states].sort(
    (left, right) => stateOrder.indexOf(left.state) - stateOrder.indexOf(right.state),
  )) {
    const selectors = state.state === "current"
      ? currentSelectors(selector, routes)
      : cssStateSelectors[state.state].map((suffix) => `${selector}${suffix}`);
    // No control navigates anywhere, so nothing can ever be current.
    if (selectors.length === 0) continue;
    const rule = cssRule(selectors, state.declarations, resting, state.state === "hover" ? "  " : "");
    if (rule === "") continue;
    blocks.push(state.state === "hover"
      // Touch screens report a sticky hover after a tap; only real pointers hover.
      ? `@media (hover: hover) {\n${rule}\n}`
      : rule);
  }
  const breakpoints = [...style.breakpoints]
    .map((entry) => ({ entry, width: breakpointWidth(theme, entry.tokenId, mode) }))
    .sort((left, right) => left.width - right.width);
  for (const breakpoint of breakpoints) {
    const rule = cssRule([selector], breakpoint.entry.declarations, resting, "  ", true);
    if (rule !== "") blocks.push(`@media (min-width: ${breakpoint.width}px) {\n${rule}\n}`);
  }
  blocks.push(...displayRangeCss(
    selector,
    resting,
    breakpoints.map((breakpoint) => ({ declarations: breakpoint.entry.declarations, width: breakpoint.width })),
  ));
  return blocks.filter((block) => block !== "");
}

/** CSS for every declared design style, or an empty string when there are none. */
export function emitDesignStyleCss(ui: UiIr, mode: string): string {
  const styles = ui.styles ?? [];
  if (styles.length === 0) return "";
  const theme = selectedTheme(ui, mode);
  const routes = navigationRoutes(ui);
  return [
    "/* Generated from designStyle declarations. Do not edit: change the .slop source. */",
    ...styles.flatMap((style) => [`/* ${style.name} */`, ...styleCss(style, theme, mode, routes)]),
  ].join("\n\n") + "\n";
}

// ── React Native ─────────────────────────────────────────────────────────────

export type NativeStyle = Record<string, unknown>;

export interface NativeDesignStyles {
  variants: Record<string, NativeStyle>;
  /** Per interaction state, the declarations layered over a variant's base look. */
  states: Partial<Record<DesignStyleState, { variants: Record<string, NativeStyle> }>>;
  /**
   * Per breakpoint name. Each entry is cumulative (it already includes every
   * narrower breakpoint), matching min-width media queries on the web.
   */
  responsive: Record<string, { variants: Record<string, NativeStyle> }>;
  /** Per part (`input`, `submit`…), the look of that piece inside a variant. */
  parts: Partial<Record<DesignStylePart, { variants: Record<string, NativeStyle> }>>;
}

function nativeDeclaration(
  declaration: UiStyleDeclaration,
  theme: UiTheme,
  mode: string,
): NativeStyle {
  const raw = declaration.value.kind === "token"
    ? tokenValue(theme, declaration.value.tokenId, mode)
    : declaration.value.value;
  switch (declaration.property) {
    case "background": return { backgroundColor: raw };
    case "foreground": return { color: raw };
    case "borderColor": return { borderColor: raw };
    case "borderWidth": return { borderWidth: raw };
    case "borderStyle": return { borderStyle: raw };
    case "radius": return { borderRadius: raw };
    case "radiusTopLeft": return { borderTopLeftRadius: raw };
    case "radiusTopRight": return { borderTopRightRadius: raw };
    case "radiusBottomLeft": return { borderBottomLeftRadius: raw };
    case "radiusBottomRight": return { borderBottomRightRadius: raw };
    // Never the `padding` shorthand: React Native lets a stale axis-specific
    // value from another layer win over it.
    case "padding": return { paddingHorizontal: raw, paddingVertical: raw };
    case "paddingX": return { paddingHorizontal: raw };
    case "paddingY": return { paddingVertical: raw };
    case "paddingTop": return { paddingTop: raw };
    case "paddingBottom": return { paddingBottom: raw };
    case "paddingLeft": return { paddingLeft: raw };
    case "paddingRight": return { paddingRight: raw };
    case "margin": return { marginHorizontal: raw, marginVertical: raw };
    case "marginX": return { marginHorizontal: raw };
    case "marginY": return { marginVertical: raw };
    case "marginTop": return { marginTop: raw };
    case "marginBottom": return { marginBottom: raw };
    case "gap": return { gap: raw };
    case "width": return { width: raw === "fill" ? "100%" : raw };
    case "height": return { height: raw === "fill" ? "100%" : raw };
    case "minHeight": return { minHeight: raw };
    case "maxWidth": return { maxWidth: raw };
    case "alignSelf": return { alignSelf: flexPlacement[String(raw)] };
    // Native overlay layers are rows whose children fill by default (see the
    // Expo host). Auto margins then place a child the way justify-self does.
    case "justifySelf": return raw === "stretch"
      ? { flexGrow: 1 }
      : {
          flexGrow: 0,
          ...(raw === "start" ? { marginRight: "auto" } : {}),
          ...(raw === "end" ? { marginLeft: "auto" } : {}),
          ...(raw === "center" ? { marginHorizontal: "auto" } : {}),
        };
    case "justify": return { justifyContent: flexPlacement[String(raw)] };
    case "wrap": return { flexWrap: raw };
    case "direction": return { flexDirection: raw === "horizontal" ? "row" : "column" };
    case "display": return { display: raw === "hidden" ? "none" : "flex" };
    case "overflow": return { overflow: raw };
    // React Native has no viewport-fixed position, and absolute is relative to
    // a parent that is only as tall as its content. A pinned element therefore
    // keeps its place in the flow on native, centred like its web counterpart.
    case "pin": return { alignSelf: "center", width: "100%" };
    case "grow": return Number(raw) > 0
      ? { flexGrow: raw, flexShrink: 1, flexBasis: 0 }
      : { flexGrow: 0, flexShrink: 1, flexBasis: "auto" };
    case "fontFamily": return { fontFamily: raw };
    case "fontSize": return { fontSize: raw };
    case "fontWeight": return { fontWeight: String(raw) };
    case "lineHeight": return { lineHeight: raw };
    case "letterSpacing": return { letterSpacing: raw };
    case "textAlign": return { textAlign: raw === "start" ? "left" : raw === "end" ? "right" : "center" };
    case "contentAlign": return { justifyContent: raw === "start" ? "flex-start" : raw === "end" ? "flex-end" : "center" };
    case "opacity": return { opacity: Number(raw) / 100 };
    case "elevation": {
      const level = elevationLevels[Number(raw)]!;
      return {
        elevation: Number(raw) * 2,
        shadowColor: "#000000",
        shadowOpacity: level.opacity,
        shadowRadius: level.blur / 2,
        shadowOffset: { width: 0, height: level.offsetY },
      };
    }
    // Gradients and transitions need native modules; the solid colour and the
    // instant change are the documented native rendering of these properties.
    case "gradientTo":
    case "foregroundTo":
    case "gradientAngle":
    case "transition":
    // Transforms are one ordered list on native, assembled in nativeStyle.
    case "rotate":
    case "scale":
    case "translateX":
    case "translateY":
      return {};
  }
}

function nativeTransform(effective: Declarations): NativeStyle[] {
  return ordered(effective).flatMap((declaration): NativeStyle[] => {
    const raw = declaration.value.kind === "literal" ? Number(declaration.value.value) : 0;
    switch (declaration.property) {
      case "rotate": return [{ rotate: `${raw}deg` }];
      case "scale": return [{ scale: raw / 100 }];
      case "translateX": return [{ translateX: raw }];
      case "translateY": return [{ translateY: raw }];
      default: return [];
    }
  });
}

function nativeStyle(
  block: Declarations,
  resting: Declarations,
  theme: UiTheme,
  mode: string,
): NativeStyle {
  return Object.assign(
    {},
    ...ordered(block).map((declaration) => nativeDeclaration(declaration, theme, mode)),
    // A layer replaces the whole transform list, so it restates the resting one.
    touches(block, transformation) ? { transform: nativeTransform(inForce(resting, block)) } : {},
  );
}

/** React Native styles for every declared design style, resolved for one mode. */
export function emitDesignStyleNative(ui: UiIr, mode: string): NativeDesignStyles {
  const styles = ui.styles ?? [];
  const result: NativeDesignStyles = { variants: {}, states: {}, responsive: {}, parts: {} };
  if (styles.length === 0) return result;
  const theme = selectedTheme(ui, mode);
  const widths = new Map<string, number>();
  for (const style of styles) {
    const resting = style.declarations;
    if (resting.length > 0) result.variants[style.variant] = nativeStyle(resting, resting, theme, mode);
    for (const state of style.states) {
      (result.states[state.state] ??= { variants: {} }).variants[style.variant] =
        nativeStyle(state.declarations, resting, theme, mode);
    }
    for (const part of style.parts ?? []) {
      (result.parts[part.part] ??= { variants: {} }).variants[style.variant] =
        nativeStyle(part.declarations, part.declarations, theme, mode);
    }
    for (const breakpoint of style.breakpoints) {
      widths.set(breakpoint.breakpoint, breakpointWidth(theme, breakpoint.tokenId, mode));
    }
  }
  const ascending = [...widths].sort((left, right) => left[1] - right[1]);
  for (const [name, width] of ascending) {
    const variants: Record<string, NativeStyle> = {};
    for (const style of styles) {
      const applicable = style.breakpoints
        .map((entry) => ({ entry, width: widths.get(entry.breakpoint)! }))
        .filter((candidate) => candidate.width <= width)
        .sort((left, right) => left.width - right.width);
      if (applicable.length === 0) continue;
      variants[style.variant] = Object.assign({}, ...applicable.map(
        (candidate) => nativeStyle(candidate.entry.declarations, style.declarations, theme, mode),
      ));
    }
    result.responsive[name] = { variants };
  }
  return result;
}
