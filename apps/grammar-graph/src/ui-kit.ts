/**
 * The studio's component primitives.
 *
 * Every surface before this built its own spacing, borders and type sizes, so
 * the rail, the strip, the catalogue and the detail panel each looked like a
 * different product and none of them shared a rhythm. These primitives are the
 * only place spacing is decided.
 *
 * Tailwind is the engine. Rules:
 *   - Spacing comes from ONE scale. Never a literal margin or padding.
 *   - Layout is flex/grid with `gap`, never per-element margins.
 *   - Colour comes from the studio theme tokens, never a Tailwind palette
 *     literal, so light and dark stay one system.
 *   - Primitives are DOM-first (this app is not React) and return elements.
 *
 * CONTRACT - types frozen for parallel work. Add OPTIONAL fields, new variants
 * or new primitives only.
 *
 * ---------------------------------------------------------------------------
 * HOW TO USE IT
 *
 *   import { stack, text, button, panel, chip, heading, emptyState } from "./ui-kit.js";
 *
 *   const body = stack({ direction: "column", gap: 3, pad: 4 },
 *     heading("Entities", { count: 7, blurb: "Everything the app stores." }),
 *     panel({ pad: 3 },
 *       text("entity.reservation", { mono: true, breakAnywhere: true, tone: "muted" }),
 *     ),
 *     button("Add entity", { variant: "primary" }),
 *   );
 *
 * ---------------------------------------------------------------------------
 * WHY THE CLASS NAMES ARE WRITTEN OUT IN FULL
 *
 * Every Tailwind class below is a whole literal string in a lookup table. None
 * is assembled with a template literal, because the Tailwind scanner reads this
 * file as text: `gap-${gap}` produces nothing at all in the generated sheet. If
 * you add a variant, add its complete class string here.
 *
 * The palette names (`ink`, `muted`, `accent`, `surface`, `sunk`, `rule`, `ok`,
 * `warn`, `bad`) are defined in `tailwind.css`'s `@theme` block as `var()`
 * indirections onto the `--studio-*` tokens in `style.css`. The stock Tailwind
 * palette is erased in that block, so `bg-slate-500` does not compile.
 */

export const uiKitContractVersion = 1;

/** The one spacing scale. Indices map to the Tailwind scale, not to pixels. */
export type Space = 0 | 1 | 2 | 3 | 4 | 6 | 8;

export type Tone = "default" | "muted" | "accent" | "positive" | "warning" | "critical";
export type Size = "xs" | "sm" | "md" | "lg";

export interface StackOptions {
  direction?: "row" | "column" | undefined;
  gap?: Space | undefined;
  pad?: Space | undefined;
  align?: "start" | "center" | "end" | "baseline" | "stretch" | undefined;
  justify?: "start" | "center" | "end" | "between" | undefined;
  wrap?: boolean | undefined;
  className?: string | undefined;
}

export interface TextOptions {
  tone?: Tone | undefined;
  size?: Size | undefined;
  weight?: "regular" | "medium" | "strong" | undefined;
  /** Renders in the monospace face: identifiers, keywords, ids. */
  mono?: boolean | undefined;
  /** Wraps long identifiers instead of overflowing. */
  breakAnywhere?: boolean | undefined;
  className?: string | undefined;
}

export interface ButtonOptions {
  variant?: "primary" | "secondary" | "ghost" | "danger" | undefined;
  size?: Size | undefined;
  disabled?: boolean | undefined;
  title?: string | undefined;
  className?: string | undefined;
}

export interface PanelOptions {
  pad?: Space | undefined;
  /** A panel is a surface; only raise it when it is genuinely a separate object. */
  raised?: boolean | undefined;
  className?: string | undefined;
}

/* ----------------------------------------------------------------- scales */

/**
 * The one spacing scale, in both of its uses. Ordered: every table below is
 * written smallest to largest and the emitted class carries the same index, so
 * `gap: 2` and `pad: 2` are the same distance on every surface in the studio.
 * 0 | 1 | 2 | 3 | 4 | 6 | 8 is 0px | 4px | 8px | 12px | 16px | 24px | 32px.
 */
const GAP: Readonly<Record<Space, string>> = {
  0: "gap-0",
  1: "gap-1",
  2: "gap-2",
  3: "gap-3",
  4: "gap-4",
  6: "gap-6",
  8: "gap-8",
};

const PAD: Readonly<Record<Space, string>> = {
  0: "p-0",
  1: "p-1",
  2: "p-2",
  3: "p-3",
  4: "p-4",
  6: "p-6",
  8: "p-8",
};

/* ------------------------------------------------------------------ tones */

const TEXT_TONE: Readonly<Record<Tone, string>> = {
  default: "text-ink",
  muted: "text-muted",
  accent: "text-accent",
  positive: "text-ok",
  warning: "text-warn",
  critical: "text-bad",
};

/** Chips are a filled swatch: soft ground, full-strength ink, matching rule. */
const CHIP_TONE: Readonly<Record<Tone, string>> = {
  default: "bg-sunk text-ink border-rule",
  muted: "bg-sunk text-muted border-rule",
  accent: "bg-accent-soft text-accent border-accent",
  positive: "bg-ok-soft text-ok border-ok",
  warning: "bg-warn-soft text-warn border-warn",
  critical: "bg-bad-soft text-bad border-bad",
};

const TEXT_SIZE: Readonly<Record<Size, string>> = {
  xs: "text-xs",
  sm: "text-sm",
  md: "text-base",
  lg: "text-lg",
};

const TEXT_WEIGHT: Readonly<Record<NonNullable<TextOptions["weight"]>, string>> = {
  regular: "font-normal",
  medium: "font-medium",
  strong: "font-semibold",
};

/* ---------------------------------------------------------------- helpers */

function classes(...parts: (string | false | null | undefined)[]): string {
  return parts.filter((part): part is string => typeof part === "string" && part.length > 0).join(" ");
}

function append(parent: Element, children: readonly Node[]): void {
  for (const child of children) parent.appendChild(child);
}

/* -------------------------------------------------------------- primitives */

const STACK_ALIGN: Readonly<Record<NonNullable<StackOptions["align"]>, string>> = {
  start: "items-start",
  center: "items-center",
  end: "items-end",
  baseline: "items-baseline",
  stretch: "items-stretch",
};

const STACK_JUSTIFY: Readonly<Record<NonNullable<StackOptions["justify"]>, string>> = {
  start: "justify-start",
  center: "justify-center",
  end: "justify-end",
  between: "justify-between",
};

/**
 * Flex container. The only way to lay out siblings.
 *
 * Distance between children is `gap` and nothing else. Margins on the children
 * were what made the old surfaces drift: adjacent margins collapse in one
 * direction and double in the other, so the same two components sat at two
 * different distances depending on who rendered them. `gap` cannot do that.
 */
export function stack(options?: StackOptions, ...children: Node[]): HTMLElement {
  const element = document.createElement("div");
  element.dataset["ui"] = "stack";
  element.className = classes(
    "flex",
    "min-w-0",
    options?.direction === "column" ? "flex-col" : "flex-row",
    GAP[options?.gap ?? 0],
    PAD[options?.pad ?? 0],
    STACK_ALIGN[options?.align ?? "stretch"],
    STACK_JUSTIFY[options?.justify ?? "start"],
    options?.wrap ? "flex-wrap" : "flex-nowrap",
    options?.className,
  );
  append(element, children);
  return element;
}

/**
 * A run of text. Carries no spacing of its own - a `stack` places it - which is
 * what makes the same label sit on the same baseline on every surface.
 */
export function text(value: string, options?: TextOptions): HTMLElement {
  const element = document.createElement("span");
  element.dataset["ui"] = "text";
  element.className = classes(
    TEXT_TONE[options?.tone ?? "default"],
    TEXT_SIZE[options?.size ?? "sm"],
    TEXT_WEIGHT[options?.weight ?? "regular"],
    // Identifiers, keywords and stable ids read as one token in the mono face.
    options?.mono ? "font-mono tracking-tight" : "font-sans",
    // Stable ids are long and unbreakable; the detail panel used to overflow
    // horizontally rather than wrap. `wrap-anywhere` plus `min-w-0` lets the
    // flex child actually shrink so the break can happen.
    options?.breakAnywhere ? "wrap-anywhere break-words min-w-0" : "",
    options?.className,
  );
  element.textContent = value;
  return element;
}

/**
 * Buttons have real padding, a real radius and visible hover, active and
 * focus-visible states in every variant. The unpadded rectangles this replaces
 * were bare `button` elements picking up whatever a surface happened to set.
 *
 * Padding comes from the same scale as everything else: px-2/py-1 through
 * px-6/py-3. Nothing here is a literal pixel value.
 */
const BUTTON_SIZE: Readonly<Record<Size, string>> = {
  xs: "px-2 py-1 text-xs",
  sm: "px-3 py-1 text-sm",
  md: "px-4 py-2 text-sm",
  lg: "px-6 py-3 text-base",
};

const BUTTON_VARIANT: Readonly<Record<NonNullable<ButtonOptions["variant"]>, string>> = {
  primary: "border-accent bg-accent text-surface hover:bg-accent/85 active:bg-accent/70",
  secondary: "border-rule bg-sunk text-ink hover:border-accent hover:bg-accent-soft active:bg-rule",
  ghost: "border-transparent bg-transparent text-muted hover:bg-sunk hover:text-ink active:bg-rule",
  danger: "border-bad bg-bad-soft text-bad hover:bg-bad hover:text-surface active:bg-bad/80",
};

/**
 * Shared by every variant, so a button is the same object everywhere: inline
 * flex (so an icon and a label sit on one gap, never a margin), one radius, one
 * transition, and one focus ring drawn in the accent token.
 */
const BUTTON_BASE =
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md border " +
  "font-medium cursor-pointer transition-colors " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent " +
  "disabled:cursor-not-allowed disabled:opacity-45";

export function button(label: string, options?: ButtonOptions): HTMLButtonElement {
  const element = document.createElement("button");
  element.type = "button";
  element.dataset["ui"] = "button";
  element.dataset["variant"] = options?.variant ?? "secondary";
  element.className = classes(
    BUTTON_BASE,
    BUTTON_SIZE[options?.size ?? "md"],
    BUTTON_VARIANT[options?.variant ?? "secondary"],
    options?.className,
  );
  element.textContent = label;
  if (options?.disabled) element.disabled = true;
  if (options?.title !== undefined) element.title = options.title;
  return element;
}

/**
 * A bounded surface. `raised` is for a genuinely separate object - a drawer, a
 * proposal card - not for decoration; a panel inside a panel that is also
 * raised is the visual noise this kit exists to remove.
 */
export function panel(options?: PanelOptions, ...children: Node[]): HTMLElement {
  const element = document.createElement("section");
  element.dataset["ui"] = "panel";
  element.className = classes(
    "min-w-0 rounded-lg border border-rule",
    options?.raised ? "bg-surface shadow-lg" : "bg-surface shadow-none",
    PAD[options?.pad ?? 3],
    options?.className,
  );
  append(element, children);
  return element;
}

/** Small status/─count chip. */
export function chip(label: string, options?: { tone?: Tone | undefined; title?: string | undefined }): HTMLElement {
  const element = document.createElement("span");
  element.dataset["ui"] = "chip";
  element.dataset["tone"] = options?.tone ?? "default";
  element.className = classes(
    "inline-flex items-center justify-center gap-1 rounded-full border px-2 py-1 text-xs font-medium leading-none",
    CHIP_TONE[options?.tone ?? "default"],
  );
  element.textContent = label;
  if (options?.title !== undefined) element.title = options.title;
  return element;
}

/**
 * Section heading with an optional count, used by every list surface.
 *
 * The count is a chip rather than a parenthesised number so it reads at a
 * glance and lines up with the status chips beside it. The blurb sits under the
 * title in the muted tone: title, then count, then explanation, in that order,
 * on every list in the studio.
 */
export function heading(title: string, options?: { count?: number | undefined; blurb?: string | undefined }): HTMLElement {
  const element = document.createElement("header");
  element.dataset["ui"] = "heading";
  element.className = "flex min-w-0 flex-col gap-1";

  const line = document.createElement("div");
  line.className = "flex min-w-0 flex-row items-center gap-2";

  const label = document.createElement("h3");
  label.className = "min-w-0 text-sm font-semibold text-ink";
  label.textContent = title;
  line.appendChild(label);

  if (options?.count !== undefined) line.appendChild(chip(String(options.count), { tone: "muted" }));
  element.appendChild(line);

  if (options?.blurb !== undefined && options.blurb.length > 0) {
    element.appendChild(text(options.blurb, { tone: "muted", size: "xs" }));
  }
  return element;
}

/**
 * Empty state. Says what is true, never "nothing here".
 *
 * Both strings are rendered as given: the caller knows what is true of its own
 * surface ("This application declares no background jobs"), and the kit only
 * decides the hierarchy - title in ink at the heading weight, detail under it
 * in the muted tone, one gap between them.
 */
export function emptyState(title: string, detail: string): HTMLElement {
  const element = document.createElement("div");
  element.dataset["ui"] = "empty-state";
  element.setAttribute("role", "status");
  element.className = "flex min-w-0 flex-col items-center justify-center gap-2 p-6 text-center";
  element.appendChild(text(title, { size: "sm", weight: "strong", tone: "default" }));
  element.appendChild(text(detail, { size: "xs", tone: "muted" }));
  return element;
}
