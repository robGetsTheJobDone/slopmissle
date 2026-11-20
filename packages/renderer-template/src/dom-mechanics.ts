/**
 * Behaviour every DOM host needs before any look applies: how an overlay
 * stacks, how repeated items join their parent's layout, how dragged content
 * follows the pointer. It is regenerated with the theme, so no project has to
 * restate it in its own stylesheet, and every selector is a single attribute so
 * any project rule or design style outranks it.
 */
const rules: ReadonlyArray<readonly [selector: string, declarations: readonly string[]]> = [
  // Overlay children share one cell; later children sit on top.
  ['[data-slopmissle-layout="overlay"]', ["display: grid"]],
  ['[data-slopmissle-layout="overlay"] > *', ["grid-area: 1 / 1", "min-width: 0"]],
  // A repeat adds no box of its own: its items are laid out by the enclosing
  // stack or grid, exactly as if they had been written out by hand.
  ['[data-slopmissle-recipe="collection"]', ["display: contents"]],
  // A loading, empty or error state is one panel, and takes the whole row.
  ['[data-slopmissle-recipe="collection"][data-slopmissle-collection-boundary]', ["display: block", "grid-column: 1 / -1"]],
  ['img[data-slopmissle-recipe="image"]', ["display: block", "max-width: 100%"]],
  // A navigation control is a link, but it is styled as a control.
  ['a[data-slopmissle-recipe="control"]', ["text-decoration: none"]],
  // A control's own failure, shown beside it.
  // In a wrapping row it takes a line of its own rather than crowding the button.
  ["[data-slopmissle-control-error]", ["display: block", "flex-basis: 100%", "font-size: .8rem", "color: var(--slopmissle-critical-background, #b42318)"]],
  ['[aria-disabled="true"][data-slopmissle-recipe="control"]', ["cursor: not-allowed", "opacity: .55"]],
  // Leave the browser the scroll axis the gesture does not use.
  ['[data-slopmissle-gesture="swipe"]', ["touch-action: pan-y", "user-select: none", "-webkit-user-select: none"]],
  ['[data-slopmissle-gesture="drag"]', ["touch-action: none", "user-select: none", "-webkit-user-select: none"]],
  ["[data-slopmissle-gesture-follow]", [
    "cursor: grab",
    "transform: translate(calc(var(--slopmissle-gesture-x, 0px) * var(--slopmissle-gesture-follow-x, 0)), calc(var(--slopmissle-gesture-y, 0px) * var(--slopmissle-gesture-follow-y, 0))) rotate(calc(var(--slopmissle-gesture-dx, 0) * var(--slopmissle-gesture-tilt, 0) * 1deg))",
    "transition: transform var(--slopmissle-gesture-settle, 200ms) cubic-bezier(.2, .9, .3, 1.25)",
  ]],
  // While the pointer is down the content must stay under it, not ease after it.
  ["[data-slopmissle-gesture-follow][data-slopmissle-gesture-active]", ["cursor: grabbing", "transition: none"]],
  ["[data-slopmissle-gesture-follow] img", ["pointer-events: none", "-webkit-user-drag: none"]],
];

/** The host mechanics stylesheet for DOM templates. */
export function emitDomHostMechanicsCss(): string {
  return [
    "/* Host mechanics: layout and gesture behaviour, not a look. Generated; do not edit. */",
    ...rules.map(([selector, declarations]) => `${selector} { ${declarations.join("; ")}; }`),
  ].join("\n") + "\n";
}
