import {
  Fragment,
  cloneElement,
  createElement,
  isValidElement,
  useEffect,
  useState,
  useSyncExternalStore,
  type ComponentType,
  type ElementType,
  type ReactElement,
  type ReactNode,
} from "react";
import {
  mountReactiveRenderer,
  currencyMinorUnitDigits,
  formFieldInitialText,
  parseMoneyInputToMinorUnits,
  type ReactiveRendererInstance,
  type RendererCommand,
  type RendererCommandHandler,
  type RendererCollectionBinding,
  type RendererAssetBinding,
  type RendererCollectionScrollAnchor,
  type RendererComponentBinding,
  type RendererControlBinding,
  type RendererFormBinding,
  type RendererInputBinding,
  type RendererUploadSelection,
  type RendererHost,
  type RendererHostConformanceDriver,
  type RendererHostSemantics,
  type RendererImageBinding,
  type RendererAssetSourceResolver,
  type RendererLayout,
  type RendererPlanOptions,
} from "@slopmissle/renderer";
import {
  assertRendererTemplateCompatibility,
  assertRendererTemplateTheme,
  rendererTemplateContractVersion,
  rendererTemplatePlanVersion,
  rendererTemplateUiIrVersion,
  type RendererTemplatePackage,
} from "@slopmissle/renderer-template";
import { type UiCapability, type UiTheme } from "@slopmissle/ui";
export { expoApplicationTarget } from "./application-target.js";

export type ExpoComponentCatalog = Readonly<Record<string, ElementType>>;
export type ExpoReactiveViewModel = Parameters<typeof mountReactiveRenderer>[0];

export interface ExpoNativePrimitives {
  View: ElementType;
  Text: ElementType;
  Pressable: ElementType;
  ScrollView: ElementType;
  Image?: ElementType | undefined;
  VirtualizedList?: ElementType | undefined;
  TextInput?: ElementType | undefined;
  Switch?: ElementType | undefined;
  DateTimePicker?: ElementType | undefined;
}

export interface ExpoSafeAreaInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface ExpoKeyboardSnapshot {
  visible: boolean;
  height: number;
}

export type ExpoColorScheme = "light" | "dark" | null;

export interface ExpoViewportSnapshot {
  width: number;
  height: number;
  scale: number;
  fontScale: number;
}

export interface ExpoEnvironmentSnapshot {
  revision: number;
  safeArea: ExpoSafeAreaInsets;
  keyboard: ExpoKeyboardSnapshot;
  colorScheme: ExpoColorScheme;
  viewport: ExpoViewportSnapshot;
}

export interface ExpoValueSource<TValue> {
  getSnapshot(): TValue;
  subscribe(listener: () => void): () => void;
}

export interface ExpoMutableValueSource<TValue> extends ExpoValueSource<TValue> {
  set(next: TValue): void;
}

export function createExpoMutableValueSource<TValue>(
  initial: TValue,
): ExpoMutableValueSource<TValue> {
  let current = initial;
  const listeners = new Set<() => void>();
  return {
    getSnapshot: () => current,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set: (next) => {
      if (Object.is(current, next)) return;
      current = next;
      for (const listener of listeners) listener();
    },
  };
}

export interface ExpoEnvironmentSource extends ExpoValueSource<ExpoEnvironmentSnapshot> {
  dispose(): void;
}

function nonNegativeMetric(value: number, name: string): number {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${name} must be a finite non-negative number`);
  }
  return value;
}

function normalizeSafeArea(value: ExpoSafeAreaInsets): ExpoSafeAreaInsets {
  return {
    top: nonNegativeMetric(value.top, "safeArea.top"),
    right: nonNegativeMetric(value.right, "safeArea.right"),
    bottom: nonNegativeMetric(value.bottom, "safeArea.bottom"),
    left: nonNegativeMetric(value.left, "safeArea.left"),
  };
}

function normalizeKeyboard(value: ExpoKeyboardSnapshot): ExpoKeyboardSnapshot {
  return {
    visible: value.visible,
    height: nonNegativeMetric(value.height, "keyboard.height"),
  };
}

function positiveMetric(value: number, name: string): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${name} must be a finite positive number`);
  }
  return value;
}

function normalizeViewport(value: ExpoViewportSnapshot): ExpoViewportSnapshot {
  return {
    width: nonNegativeMetric(value.width, "viewport.width"),
    height: nonNegativeMetric(value.height, "viewport.height"),
    scale: positiveMetric(value.scale, "viewport.scale"),
    fontScale: positiveMetric(value.fontScale, "viewport.fontScale"),
  };
}

export function createExpoEnvironmentBridge(options: {
  safeArea: ExpoValueSource<ExpoSafeAreaInsets>;
  keyboard: ExpoValueSource<ExpoKeyboardSnapshot>;
  appearance: ExpoValueSource<ExpoColorScheme>;
  viewport: ExpoValueSource<ExpoViewportSnapshot>;
}): ExpoEnvironmentSource {
  let disposed = false;
  let snapshot: ExpoEnvironmentSnapshot = {
    revision: 0,
    safeArea: normalizeSafeArea(options.safeArea.getSnapshot()),
    keyboard: normalizeKeyboard(options.keyboard.getSnapshot()),
    colorScheme: options.appearance.getSnapshot(),
    viewport: normalizeViewport(options.viewport.getSnapshot()),
  };
  const listeners = new Set<() => void>();
  const refresh = () => {
    if (disposed) return;
    const safeArea = normalizeSafeArea(options.safeArea.getSnapshot());
    const keyboard = normalizeKeyboard(options.keyboard.getSnapshot());
    const colorScheme = options.appearance.getSnapshot();
    const viewport = normalizeViewport(options.viewport.getSnapshot());
    const unchanged = safeArea.top === snapshot.safeArea.top &&
      safeArea.right === snapshot.safeArea.right &&
      safeArea.bottom === snapshot.safeArea.bottom &&
      safeArea.left === snapshot.safeArea.left &&
      keyboard.visible === snapshot.keyboard.visible &&
      keyboard.height === snapshot.keyboard.height &&
      colorScheme === snapshot.colorScheme &&
      viewport.width === snapshot.viewport.width &&
      viewport.height === snapshot.viewport.height &&
      viewport.scale === snapshot.viewport.scale &&
      viewport.fontScale === snapshot.viewport.fontScale;
    if (unchanged) return;
    snapshot = {
      revision: snapshot.revision + 1,
      safeArea,
      keyboard,
      colorScheme,
      viewport,
    };
    for (const listener of listeners) listener();
  };
  const unsubscribe = [
    options.safeArea.subscribe(refresh),
    options.keyboard.subscribe(refresh),
    options.appearance.subscribe(refresh),
    options.viewport.subscribe(refresh),
  ];
  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      if (disposed) throw new Error("Expo environment bridge is disposed");
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      for (const stop of unsubscribe) stop();
      listeners.clear();
    },
  };
}

export interface ExpoRendererSnapshot {
  phase: "empty" | "mounted" | "unmounted";
  revision: number;
  nodes: readonly ReactNode[];
}

export interface ExpoRendererTarget {
  getSnapshot(): ExpoRendererSnapshot;
  subscribe(listener: () => void): () => void;
  mount(nodes: readonly ReactNode[]): void;
  update(nodes: readonly ReactNode[]): void;
  unmount(): void;
}

export function createExpoRendererTarget(): ExpoRendererTarget {
  let snapshot: ExpoRendererSnapshot = { phase: "empty", revision: 0, nodes: [] };
  const listeners = new Set<() => void>();
  const commit = (phase: ExpoRendererSnapshot["phase"], nodes: readonly ReactNode[]) => {
    snapshot = { phase, revision: snapshot.revision + 1, nodes: [...nodes] };
    for (const listener of listeners) listener();
  };
  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    mount: (nodes) => {
      if (snapshot.phase === "mounted") throw new Error("Expo renderer target is already mounted");
      commit("mounted", nodes);
    },
    update: (nodes) => {
      if (snapshot.phase !== "mounted") throw new Error("Expo renderer target is not mounted");
      commit("mounted", nodes);
    },
    unmount: () => {
      if (snapshot.phase !== "mounted") throw new Error("Expo renderer target is not mounted");
      commit("unmounted", []);
    },
  };
}

export interface ExpoEnvironmentFramePolicy {
  safeAreaEdges?: readonly (keyof ExpoSafeAreaInsets)[] | undefined;
  keyboardAvoidance?: "none" | "inset" | undefined;
}

export interface ExpoRendererRootOptions {
  environment?: ExpoEnvironmentSource | undefined;
  primitives?: Pick<ExpoNativePrimitives, "View"> & { ScrollView?: ElementType | undefined } | undefined;
  framePolicy?: ExpoEnvironmentFramePolicy | undefined;
}

export function resolveExpoEnvironmentFrameStyle(
  environment: ExpoEnvironmentSnapshot,
  policy: ExpoEnvironmentFramePolicy = {},
): Record<string, number> {
  const edges = new Set(policy.safeAreaEdges ?? ["top", "right", "bottom", "left"]);
  const bottom = policy.keyboardAvoidance === "none" || !environment.keyboard.visible
    ? environment.safeArea.bottom
    : Math.max(environment.safeArea.bottom, environment.keyboard.height);
  return {
    flex: 1,
    paddingTop: edges.has("top") ? environment.safeArea.top : 0,
    paddingRight: edges.has("right") ? environment.safeArea.right : 0,
    paddingBottom: edges.has("bottom") ? bottom : 0,
    paddingLeft: edges.has("left") ? environment.safeArea.left : 0,
  };
}

export function createExpoRendererRootComponent(
  target: ExpoRendererTarget,
  options: ExpoRendererRootOptions = {},
): ComponentType<Record<string, unknown>> {
  if (options.environment !== undefined && options.primitives === undefined) {
    throw new Error("Expo environment framing requires the native View primitive");
  }
  const environment = options.environment;
  const View = options.primitives?.View;
  function SlopmissleExpoRendererRoot(): ReactElement {
    const snapshot = useSyncExternalStore(
      target.subscribe,
      target.getSnapshot,
      target.getSnapshot,
    );
    if (environment === undefined || View === undefined) {
      return createElement(Fragment, null, ...snapshot.nodes);
    }
    const environmentSnapshot = useSyncExternalStore(
      environment.subscribe,
      environment.getSnapshot,
      environment.getSnapshot,
    );
    const content = options.primitives?.ScrollView === undefined
      ? snapshot.nodes
      : [element(
          options.primitives.ScrollView,
          { style: { flex: 1 }, contentContainerStyle: { flexGrow: 1 } },
          ...snapshot.nodes,
        )];
    return element(
      View,
      {
        testID: "slopmissle:environment-frame",
        style: resolveExpoEnvironmentFrameStyle(environmentSnapshot, options.framePolicy),
      },
      ...content,
    );
  }
  SlopmissleExpoRendererRoot.displayName = "SlopmissleExpoRendererRoot";
  return SlopmissleExpoRendererRoot;
}

export type ExpoRootRegistrar = (
  component: ComponentType<Record<string, unknown>>,
) => void;

export function registerExpoRendererRoot(
  registerRootComponent: ExpoRootRegistrar,
  target: ExpoRendererTarget,
  options: ExpoRendererRootOptions = {},
): ComponentType<Record<string, unknown>> {
  const component = createExpoRendererRootComponent(target, options);
  registerRootComponent(component);
  return component;
}

export interface ExpoNavigationBridge {
  navigate(command: Extract<RendererCommand, { kind: "navigation" }>): unknown | Promise<unknown>;
}

export function createExpoCommandHandler(options: {
  dispatch(command: Extract<RendererCommand, { kind: "action" }>): unknown | Promise<unknown>;
  navigation: ExpoNavigationBridge;
  setState?(command: Extract<RendererCommand, { kind: "state" }>): unknown;
}): RendererCommandHandler {
  return {
    dispatch: options.dispatch,
    navigate: (command) => options.navigation.navigate(command),
    ...(options.setState ? { setState: options.setState } : {}),
  };
}

export type ExpoBreakpointMap = Readonly<Record<string, number>>;

export interface ExpoResponsiveGridResolution {
  columns: number;
  breakpoint?: string | undefined;
}

export class ExpoResponsiveLayoutError extends Error {
  constructor(readonly issues: readonly string[]) {
    super(issues.join("\n"));
    this.name = "ExpoResponsiveLayoutError";
  }
}

function assertBreakpointMap(breakpoints: ExpoBreakpointMap): void {
  const issues = Object.entries(breakpoints)
    .filter(([name, width]) => name.length === 0 || !Number.isFinite(width) || width < 0)
    .map(([name]) => `Breakpoint ${name || "<empty>"} must have a finite non-negative width`);
  if (issues.length > 0) throw new ExpoResponsiveLayoutError(issues);
}

export function resolveExpoResponsiveGrid(
  layout: Extract<RendererLayout, { kind: "grid" }>,
  viewport: ExpoViewportSnapshot,
  breakpoints: ExpoBreakpointMap,
): ExpoResponsiveGridResolution {
  assertBreakpointMap(breakpoints);
  const normalizedViewport = normalizeViewport(viewport);
  const issues: string[] = [];
  const seen = new Set<string>();
  const thresholds = new Map<number, string>();
  const candidates = layout.responsiveColumns.map((entry) => {
    if (seen.has(entry.breakpoint)) {
      issues.push(`Grid repeats breakpoint ${entry.breakpoint}`);
    }
    seen.add(entry.breakpoint);
    const minimumWidth = breakpoints[entry.breakpoint];
    if (minimumWidth === undefined) {
      issues.push(`Grid breakpoint ${entry.breakpoint} has no Expo width mapping`);
      return { ...entry, minimumWidth: Number.POSITIVE_INFINITY };
    }
    const existing = thresholds.get(minimumWidth);
    if (existing !== undefined && existing !== entry.breakpoint) {
      issues.push(
        `Grid breakpoints ${existing} and ${entry.breakpoint} share width ${minimumWidth}`,
      );
    }
    thresholds.set(minimumWidth, entry.breakpoint);
    return { ...entry, minimumWidth };
  });
  if (issues.length > 0) throw new ExpoResponsiveLayoutError(issues);
  const selected = candidates
    .filter((entry) => entry.minimumWidth <= normalizedViewport.width)
    .sort((left, right) => right.minimumWidth - left.minimumWidth)[0];
  return selected === undefined
    ? { columns: layout.columns }
    : { columns: selected.columns, breakpoint: selected.breakpoint };
}

const expoBaseHostCapabilities: readonly UiCapability[] = [
  "accessibility",
  "actions",
  "components",
  "conditionals",
  "flex-layout",
  "forms",
  "navigation",
  "overlay-layout",
  "reactivity",
  "repetition",
  "scroll-layout",
  "semantic-styling",
  "split-layout",
  "slots",
];

function element(
  type: ElementType,
  props: Record<string, unknown> | null,
  ...children: ReactNode[]
): ReactElement {
  return createElement(
    type as ComponentType<Record<string, unknown>>,
    props,
    ...children,
  );
}

function accessibilityRole(
  role: RendererHostSemantics["accessibility"]["role"],
): string | undefined {
  switch (role) {
    case "button":
    case "link":
    case "text":
      return role;
    case "status":
      return "alert";
    case "group":
    case "region":
    case "none":
      return undefined;
  }
}

type GestureSample = { offsetX: number; offsetY: number; velocityX: number; velocityY: number };
const restingGestureSample: GestureSample = { offsetX: 0, offsetY: 0, velocityX: 0, velocityY: 0 };
interface NativeGestureTracking {
  origin?: { x: number; y: number; time: number } | undefined;
  lastSample: GestureSample;
  /** Told about every sample, so content that follows the finger can move. */
  listener?: ((sample: GestureSample | undefined) => void) | undefined;
}

/**
 * Drag progress is keyed by render identity, not held in one render's
 * closures: a gesture that writes local state re-renders on every move, and
 * the drag has to survive that.
 */
const nativeGestureTracking = new Map<string, NativeGestureTracking>();

function nativeTrackingFor(semantics: RendererHostSemantics): NativeGestureTracking {
  if (semantics.nodeId === undefined) return { lastSample: restingGestureSample };
  let tracking = nativeGestureTracking.get(semantics.nodeId);
  if (!tracking) {
    tracking = { lastSample: restingGestureSample };
    nativeGestureTracking.set(semantics.nodeId, tracking);
  }
  return tracking;
}

function semanticProps(semantics: RendererHostSemantics): Record<string, unknown> {
  const role = accessibilityRole(semantics.accessibility.role);
  const tracking = semantics.gesture === undefined ? undefined : nativeTrackingFor(semantics);
  const gestureProps = tracking === undefined ? {} : {
    onStartShouldSetResponder: () => true,
    onMoveShouldSetResponder: () => true,
    onResponderGrant: (event: { nativeEvent: { pageX: number; pageY: number; timestamp: number } }) => {
      tracking.origin = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY, time: event.nativeEvent.timestamp };
      tracking.lastSample = restingGestureSample;
    },
    onResponderMove: (event: { nativeEvent: { pageX: number; pageY: number; timestamp: number } }) => {
      const origin = tracking.origin;
      if (!origin) return;
      const elapsed = Math.max((event.nativeEvent.timestamp - origin.time) / 1000, 0.001);
      const offsetX = event.nativeEvent.pageX - origin.x;
      const offsetY = event.nativeEvent.pageY - origin.y;
      tracking.lastSample = { offsetX, offsetY, velocityX: offsetX / elapsed, velocityY: offsetY / elapsed };
      tracking.listener?.(tracking.lastSample);
      semantics.gesture!.update(tracking.lastSample);
    },
    onResponderRelease: () => {
      const sample = tracking.lastSample;
      tracking.origin = undefined;
      tracking.lastSample = restingGestureSample;
      tracking.listener?.(undefined);
      return semantics.gesture!.release?.(sample);
    },
    onResponderTerminate: () => {
      tracking.origin = undefined;
      tracking.lastSample = restingGestureSample;
      tracking.listener?.(undefined);
    },
  };
  return {
    testID: semantics.nodeId ?? `slopmissle:${semantics.style.templateId}:${semantics.style.component}`,
    ...(semantics.nodeId === undefined ? {} : { nativeID: semantics.nodeId }),
    ...(role === undefined ? {} : { accessibilityRole: role }),
    ...(semantics.accessibility.label === undefined
      ? {}
      : { accessibilityLabel: semantics.accessibility.label }),
    ...(semantics.accessibility.description === undefined
      ? {}
      : { accessibilityHint: semantics.accessibility.description }),
    ...(semantics.accessibility.live === "off"
      ? {}
      : { accessibilityLiveRegion: semantics.accessibility.live }),
    ...(semantics.accessibility.hidden
      ? {
          accessibilityElementsHidden: true,
          importantForAccessibility: "no-hide-descendants",
        }
      : {}),
    ...(semantics.interaction.focusable ? { focusable: true } : {}),
    ...gestureProps,
  };
}

function tokenStyle(semantics: RendererHostSemantics): Record<string, unknown> {
  const style: Record<string, unknown> = {};
  // A component instance is layout only, as on the web, until a design style
  // gives it a surface; its panel tokens are for the template's own components.
  if (semantics.presentation.recipe === "component") return style;
  for (const [role, value] of Object.entries(semantics.style.tokenValues)) {
    if (role.endsWith(".background")) style.backgroundColor = value;
    else if (role.endsWith(".foreground")) style.color = value;
    else if (role.endsWith(".radius")) style.borderRadius = value;
    else if (role.endsWith(".typography")) style.fontFamily = value;
    else if (role.endsWith(".spacing") && semantics.presentation.recipe === "control") {
      style.padding = value;
    }
  }
  return style;
}

function layoutStyle(layout: RendererLayout): Record<string, unknown> {
  switch (layout.kind) {
    case "flex":
      return {
        flexDirection: layout.direction === "vertical" ? "column" : "row",
        ...(layout.gap === undefined ? {} : { gap: layout.gap }),
        ...(layout.padding === undefined ? {} : { padding: layout.padding }),
        ...(layout.alignment === undefined ? {} : { alignItems: layout.alignment }),
      };
    case "grid":
      return {
        flexDirection: "column",
        ...(layout.gap === undefined ? {} : { gap: layout.gap }),
      };
    case "split":
      return { flexDirection: "row" };
    case "overlay":
      return { position: "relative" };
    case "scroll":
      return { flexGrow: 0 };
  }
}

function realizeLayoutChildren(
  layout: RendererLayout,
  children: readonly ReactNode[],
  View: ElementType,
  gridColumns?: number,
): ReactNode[] {
  if (layout.kind === "grid") {
    if (gridColumns === undefined) {
      throw new ExpoResponsiveLayoutError(["Expo grid requires a resolved column count"]);
    }
    const rows: ReactNode[] = [];
    for (let offset = 0; offset < children.length; offset += gridColumns) {
      const row = children.slice(offset, offset + gridColumns);
      const cells = Array.from({ length: gridColumns }, (_, index) => element(
        View,
        {
          key: `cell.${offset + index}`,
          style: { flex: 1 },
          ...(index >= row.length
            ? {
                accessible: false,
                pointerEvents: "none",
                testID: "slopmissle:grid-placeholder",
              }
            : {}),
        },
        row[index],
      ));
      rows.push(element(
        View,
        {
          key: `row.${offset / gridColumns}`,
          testID: "slopmissle:grid-row",
          style: {
            flexDirection: "row",
            ...(layout.gap === undefined ? {} : { gap: layout.gap }),
          },
        },
        ...cells,
      ));
    }
    return rows;
  }
  if (layout.kind === "split") {
    const [leading, ...trailing] = children;
    return [
      element(View, { key: "leading", style: { flex: layout.ratio ?? 1 } }, leading),
      element(View, { key: "trailing", style: { flex: 1 } }, ...trailing),
    ];
  }
  if (layout.kind === "overlay") {
    // Each later layer covers the first. Laid out as a row, a child's
    // `alignSelf` moves it top to bottom and margins move it side to side,
    // exactly as `align-self` / `justify-self` do in the web overlay grid,
    // and by default the child fills the layer, as a grid cell does.
    return children.map((child, index) => element(
      View,
      {
        key: index,
        style: index === 0
          ? undefined
          : { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, flexDirection: "row" },
      },
      index === 0 ? child : fillOverlayLayer(child),
    ));
  }
  return [...children];
}

function fillOverlayLayer(child: ReactNode): ReactNode {
  if (!isValidElement<{ style?: unknown }>(child)) return child;
  const style = child.props.style;
  // A pressable's style may be a function of its pressed state; leave it be.
  if (typeof style === "function") return child;
  return cloneElement(child, { style: [{ flexGrow: 1, flexShrink: 1 }, style] });
}

export interface ExpoRendererHostOptions {
  primitives: ExpoNativePrimitives;
  catalog?: ExpoComponentCatalog | undefined;
  styles?: {
    ids?: Readonly<Record<string, Record<string, unknown>>> | undefined;
    variants?: Readonly<Record<string, Record<string, unknown>>> | undefined;
    responsive?: Readonly<Record<string, {
      ids?: Readonly<Record<string, Record<string, unknown>>> | undefined;
      variants?: Readonly<Record<string, Record<string, unknown>>> | undefined;
    }>> | undefined;
    /** Per interaction state (`pressed`, `disabled`, `current`), layered over the resting look. */
    states?: Readonly<Record<string, {
      variants?: Readonly<Record<string, Record<string, unknown>>> | undefined;
    }>> | undefined;
    /** Per part of a host-drawn node (`label`, `input`, `submit`), keyed by the node's variant. */
    parts?: Readonly<Record<string, {
      variants?: Readonly<Record<string, Record<string, unknown>>> | undefined;
    }>> | undefined;
  } | undefined;
  /** The route on screen, so navigation controls that lead to it can show as current. */
  currentRoute?: string | undefined;
  resolveAssetSource?: RendererAssetSourceResolver | undefined;
  resolveStaticAssetSource?: ((source: string) => string) | undefined;
  environment?: ExpoEnvironmentSource | undefined;
  breakpoints?: ExpoBreakpointMap | undefined;
  virtualization?: ExpoCollectionVirtualizationPolicy | undefined;
  embeddedNavigation?: "render" | "suppress" | undefined;
  assetPicker?: {
    select(input: { mediaTypes: readonly string[]; maximumBytes: number }): Promise<
      (RendererUploadSelection & { previewUri?: string | undefined }) | undefined
    >;
  } | undefined;
}

function resolvedNativeStyle(
  options: ExpoRendererHostOptions,
  semantics: RendererHostSemantics,
): Record<string, unknown> {
  const viewport = options.environment?.getSnapshot().viewport;
  const responsive = viewport === undefined || options.breakpoints === undefined
    ? undefined
    : Object.entries(options.breakpoints)
        .filter(([, minimumWidth]) => minimumWidth <= viewport.width)
        .sort((left, right) => right[1] - left[1])
        .map(([breakpoint]) => options.styles?.responsive?.[breakpoint])
        .find((selection) => selection !== undefined);
  return {
    ...tokenStyle(semantics),
    ...(semantics.presentation.variant === undefined
      ? {}
      : options.styles?.variants?.[semantics.presentation.variant] ?? {}),
    ...(semantics.styleId === undefined ? {} : options.styles?.ids?.[semantics.styleId] ?? {}),
    ...(semantics.presentation.variant === undefined
      ? {}
      : responsive?.variants?.[semantics.presentation.variant] ?? {}),
    ...(semantics.styleId === undefined ? {} : responsive?.ids?.[semantics.styleId] ?? {}),
  };
}

function nativeStateStyle(
  options: ExpoRendererHostOptions,
  semantics: RendererHostSemantics,
  state: "pressed" | "disabled" | "current",
): Record<string, unknown> | undefined {
  return options.styles?.states?.[state]?.variants?.[semantics.presentation.variant];
}

function nativePartStyle(
  options: ExpoRendererHostOptions,
  semantics: RendererHostSemantics,
  part: "label" | "input" | "submit",
): Record<string, unknown> {
  return options.styles?.parts?.[part]?.variants?.[semantics.presentation.variant] ?? {};
}

/** React Native text does not inherit from its container, so labels need these directly. */
const nativeTextStyleKeys = ["color", "fontFamily", "fontSize", "fontWeight", "lineHeight", "textAlign"] as const;

function nativeTextStyle(style: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(nativeTextStyleKeys.flatMap(
    (key) => style[key] === undefined ? [] : [[key, style[key]] as const],
  ));
}

/**
 * Native has no stylesheet to read a live offset from, so content that follows
 * the finger re-renders with its own transform. It returns to rest at once on
 * release; React Native style objects cannot ease it back.
 */
function NativeGestureFollow(props: {
  as: ElementType;
  props: Record<string, unknown>;
  semantics: RendererHostSemantics;
  content: readonly ReactNode[];
}): ReactElement {
  const follow = props.semantics.interaction.gesture!.follow!;
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  useEffect(() => {
    if (props.semantics.nodeId === undefined) return undefined;
    const tracking = nativeGestureTracking.get(props.semantics.nodeId);
    if (!tracking) return undefined;
    tracking.listener = (sample) => setOffset(sample === undefined ? { x: 0, y: 0 } : { x: sample.offsetX, y: sample.offsetY });
    return () => { tracking.listener = undefined; };
  }, [props.semantics.nodeId]);
  return element(
    props.as,
    { ...props.props, style: { ...(props.props.style as Record<string, unknown>), transform: nativeFollowTransform(follow, offset) } },
    ...props.content,
  );
}

export function nativeFollowTransform(
  follow: { axes: ReadonlyArray<"offsetX" | "offsetY"> },
  offset: { x: number; y: number },
): Array<Record<string, number>> {
  return [
    { translateX: follow.axes.includes("offsetX") ? offset.x : 0 },
    { translateY: follow.axes.includes("offsetY") ? offset.y : 0 },
  ];
}

export interface ExpoCollectionVirtualizationPolicy {
  minimumItemCount?: number | undefined;
  estimatedItemSize?: number | undefined;
  unstableIdentity?: "eager" | "error" | undefined;
}

export class ExpoCollectionVirtualizationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ExpoCollectionVirtualizationError";
  }
}

type TemporalFormInput = "date" | "time" | "datetime";

function temporalValue(date: Date, input: TemporalFormInput): string {
  const part = (value: number) => String(value).padStart(2, "0");
  const day = `${date.getFullYear()}-${part(date.getMonth() + 1)}-${part(date.getDate())}`;
  const time = `${part(date.getHours())}:${part(date.getMinutes())}`;
  return input === "date" ? day : input === "time" ? time : date.toISOString();
}

function temporalDate(value: unknown, input: TemporalFormInput): Date {
  const current = new Date();
  const text = String(value ?? "");
  if (input === "datetime" && !Number.isNaN(Date.parse(text))) return new Date(text);
  if (input === "time") {
    const match = /^(\d{2}):(\d{2})$/.exec(text);
    if (match) current.setHours(Number(match[1]), Number(match[2]), 0, 0);
    return current;
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(text);
  if (!match) return current;
  return new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Number(match[4] ?? 0),
    Number(match[5] ?? 0),
  );
}

function temporalLabel(value: unknown, input: TemporalFormInput): string {
  if (String(value ?? "") === "") return "";
  const date = temporalDate(value, input);
  return new Intl.DateTimeFormat(undefined, input === "date"
    ? { dateStyle: "medium" }
    : input === "time"
      ? { timeStyle: "short" }
      : { dateStyle: "medium", timeStyle: "short" }).format(date);
}

export function createExpoRendererHost(
  options: ExpoRendererHostOptions,
): RendererHost<ReactNode, ExpoRendererTarget> {
  if (options.breakpoints !== undefined) assertBreakpointMap(options.breakpoints);
  const minimumItemCount = options.virtualization?.minimumItemCount ?? 20;
  if (!Number.isInteger(minimumItemCount) || minimumItemCount < 0) {
    throw new ExpoCollectionVirtualizationError(
      "Expo collection minimumItemCount must be a non-negative integer",
    );
  }
  const estimatedItemSize = options.virtualization?.estimatedItemSize;
  if (estimatedItemSize !== undefined &&
    (!Number.isFinite(estimatedItemSize) || estimatedItemSize <= 0)) {
    throw new ExpoCollectionVirtualizationError(
      "Expo collection estimatedItemSize must be a positive number",
    );
  }
  const supportsResponsiveGrid = options.environment !== undefined &&
    options.breakpoints !== undefined;
  const defaults: ExpoComponentCatalog = {
    container: options.primitives.View,
    text: options.primitives.Text,
    ...(options.primitives.Image ? { image: options.primitives.Image } : {}),
    control: options.primitives.Pressable,
    component: options.primitives.View,
    slot: Fragment,
    fragment: Fragment,
    collection: options.primitives.View,
  };
  const catalog = { ...defaults, ...options.catalog };
  const scrollAnchors = new Map<string, RendererCollectionScrollAnchor>();
  const component = (key: string, fallback: ElementType): ElementType =>
    catalog[key] ?? fallback;
  const ResolvedImage: ComponentType<{ binding: RendererImageBinding }> = ({ binding }) => {
    const [resolved, setResolved] = useState<string | undefined>(
      options.resolveAssetSource ? undefined : binding.source,
    );
    const [state, setState] = useState<"loading" | "ready" | "error">(
      options.resolveAssetSource ? "loading" : "ready",
    );
    useEffect(() => {
      if (!options.resolveAssetSource) {
        setResolved(binding.source);
        setState("ready");
        return;
      }
      let active = true;
      setState("loading");
      void options.resolveAssetSource(binding.source).then(
        (source) => {
          if (!active) return;
          setResolved(source.uri);
          setState("ready");
        },
        () => {
          if (!active) return;
          setResolved(undefined);
          setState("error");
        },
      );
      return () => { active = false; };
    }, [binding.source]);
    return element(
      options.primitives.Image ?? options.primitives.View,
      {
        ...semanticProps(binding.semantics),
        source: resolved ? { uri: resolved } : undefined,
        accessibilityLabel: binding.alt,
        accessibilityState: { busy: state === "loading" },
        slopmissleAssetState: state,
        resizeMode: binding.fit,
        style: {
          ...resolvedNativeStyle(options, binding.semantics),
          ...(binding.width === undefined ? {} : { width: binding.width }),
          ...(binding.height === undefined ? {} : { height: binding.height }),
          ...(binding.aspectRatio === undefined ? {} : { aspectRatio: binding.aspectRatio }),
        },
      },
    );
  };
  const NativeForm: ComponentType<{ binding: RendererFormBinding }> = ({ binding }) => {
    const initialValues = () => Object.fromEntries(binding.fields.map((field) => [
      field.name,
      field.input === "boolean" ? field.initial === true : formFieldInitialText(field),
    ]));
    const [values, setValues] = useState<Record<string, unknown>>(initialValues);
    // Data behind an initial value can arrive after the form first draws.
    const initialSignature = JSON.stringify(binding.fields.map((field) => field.initial ?? null));
    useEffect(() => { setValues(initialValues()); }, [initialSignature]);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState<string>();
    const [expandedEnum, setExpandedEnum] = useState<string>();
    const [expandedTemporal, setExpandedTemporal] = useState<string>();
    const [lookupSearch, setLookupSearch] = useState<Record<string, string>>({});
    const TextInput = options.primitives.TextInput;
    const Switch = options.primitives.Switch;
    const DateTimePicker = options.primitives.DateTimePicker;
    const update = (name: string, value: unknown) => {
      setValues((current) => ({ ...current, [name]: value }));
      setError(undefined);
    };
    const submit = async () => {
      const missing = binding.fields.find((field) =>
        field.required && field.input !== "boolean" && String(values[field.name] ?? "").trim() === ""
      );
      if (missing) {
        setError(`${missing.label} is required`);
        return;
      }
      // A field left empty on purpose sends null and skips the format checks.
      const leftEmpty = (field: (typeof binding.fields)[number]) =>
        !field.required && field.input !== "boolean" && String(values[field.name] ?? "").trim() === "";
      const invalidInteger = binding.fields.find((field) =>
        field.input === "integer" && !leftEmpty(field) && !/^-?\d+$/.test(String(values[field.name] ?? "").trim())
      );
      if (invalidInteger) {
        setError(`${invalidInteger.label} must be a whole number`);
        return;
      }
      const invalidMoney = binding.fields.find((field) => {
        if (field.input !== "money" || leftEmpty(field)) return false;
        try { parseMoneyInputToMinorUnits(String(values[field.name] ?? ""), field.currency!); return false; }
        catch { return true; }
      });
      if (invalidMoney) {
        setError(`${invalidMoney.label} must be a valid ${invalidMoney.currency} amount`);
        return;
      }
      const input = Object.fromEntries(binding.fields.map((field) => {
        const value = values[field.name];
        if (leftEmpty(field)) return [field.name, null];
        return [field.name, field.input === "integer" ? Number(value) : field.input === "money" ? parseMoneyInputToMinorUnits(String(value), field.currency!) : field.input === "boolean" ? Boolean(value) : String(value ?? "")];
      }));
      setPending(true);
      setError(undefined);
      try {
        for (const field of binding.fields.filter((candidate) => candidate.input === "upload")) {
          const selection = values[field.name];
          if (selection && typeof selection === "object" && "bytes" in selection) {
            const uploaded = await binding.upload(field.name, selection as RendererUploadSelection);
            input[field.name] = uploaded.id;
          } else input[field.name] = field.required ? "" : null;
        }
        await binding.submit(input);
        setValues(initialValues());
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause));
      } finally {
        setPending(false);
      }
    };
    const token = tokenStyle(binding.semantics);
    const formStyle = resolvedNativeStyle(options, binding.semantics);
    const foreground = typeof formStyle.color === "string" ? formStyle.color : token.color;
    const labelPart = nativePartStyle(options, binding.semantics, "label");
    const inputPart = nativePartStyle(options, binding.semantics, "input");
    const submitPart = nativePartStyle(options, binding.semantics, "submit");
    return element(
      options.primitives.View,
      {
        ...semanticProps(binding.semantics),
        testID: `slopmissle:form:${binding.formId}`,
        style: { gap: 16, ...formStyle },
      },
      ...(binding.title === undefined ? [] : [element(options.primitives.Text, {
        key: "title",
        style: { color: foreground, fontSize: 22, fontWeight: "800" },
      }, binding.title)]),
      ...binding.fields.map((field) => element(
        options.primitives.View,
        { key: field.name, style: { gap: 7 } },
        element(options.primitives.Text, { style: { color: foreground, fontSize: 14, fontWeight: "700", ...labelPart } }, field.input === "money" ? `${field.label} · ${field.currency}` : field.label),
        field.input === "upload"
          ? element(options.primitives.View, { style: { gap: 6 } },
              element(options.primitives.Pressable, {
                accessibilityRole: "button",
                accessibilityLabel: field.label,
                onPress: () => { void (async () => {
                  if (!field.upload || !options.assetPicker) {
                    setError(`${field.label} upload is not supported by this host`);
                    return;
                  }
                  const selected = await options.assetPicker.select({
                    mediaTypes: field.upload.mediaTypes,
                    maximumBytes: field.upload.maximumBytes,
                  });
                  if (!selected) return;
                  if (selected.size > field.upload.maximumBytes) {
                    setError(`${field.label} exceeds the maximum upload size`);
                    return;
                  }
                  if (!field.upload.mediaTypes.includes(selected.contentType.toLowerCase())) {
                    setError(`${field.label} has an unsupported file type`);
                    return;
                  }
                  update(field.name, selected);
                })(); },
                style: {
                  minHeight: 46, justifyContent: "center", paddingHorizontal: 13,
                  borderWidth: 1, borderColor: "#dce5dd", borderRadius: 10,
                  backgroundColor: "#f5f8f5",
                },
              }, element(options.primitives.Text, { style: { color: foreground, fontSize: 16 } },
                values[field.name] && typeof values[field.name] === "object" && "filename" in (values[field.name] as object)
                  ? String((values[field.name] as RendererUploadSelection).filename)
                  : field.placeholder ?? "Choose image",
              )),
            )
          : field.input === "boolean" && Switch !== undefined
          ? element(Switch, {
              value: Boolean(values[field.name]),
              onValueChange: (value: boolean) => update(field.name, value),
              accessibilityLabel: field.label,
            })
          : field.input === "lookup"
            ? element(options.primitives.View, { style: { gap: 6 } },
                TextInput === undefined
                  ? element(options.primitives.Text, null, lookupSearch[field.name] ?? "")
                  : element(TextInput, {
                      value: lookupSearch[field.name] ?? "",
                      onChangeText: (value: string) => {
                        setLookupSearch((current) => ({ ...current, [field.name]: value }));
                        update(field.name, "");
                      },
                      placeholder: field.placeholder,
                      accessibilityLabel: field.label,
                      secureTextEntry: false,
                      autoComplete: "off",
                      textContentType: "none",
                      style: {
                        minHeight: 46,
                        paddingHorizontal: 13,
                        paddingVertical: 11,
                        borderWidth: 1,
                        borderColor: "#dce5dd",
                        borderRadius: 10,
                        backgroundColor: "#f5f8f5",
                        color: foreground,
                        fontSize: 16,
                      },
                    }),
                ...(((lookupSearch[field.name] ?? "").trim() === "" || values[field.name])
                  ? []
                  : (field.choices ?? [])
                      .filter((choice) => choice.searchText.includes((lookupSearch[field.name] ?? "").trim().toLocaleLowerCase()))
                      .slice(0, 8)
                      .map((choice) => element(options.primitives.Pressable, {
                        key: choice.value,
                        accessibilityRole: "button",
                        accessibilityLabel: choice.label,
                        onPress: () => {
                          update(field.name, choice.value);
                          setLookupSearch((current) => ({ ...current, [field.name]: choice.label }));
                        },
                        style: { paddingHorizontal: 13, paddingVertical: 11, borderRadius: 10, backgroundColor: "#eef3ef" },
                      }, element(options.primitives.Text, { style: { color: foreground, fontSize: 16 } }, choice.label)))),
              )
          : field.input === "enum"
            ? element(options.primitives.View, { style: { gap: 6 } },
                element(options.primitives.Pressable, {
                  accessibilityRole: "button",
                  accessibilityLabel: field.label,
                  accessibilityState: { expanded: expandedEnum === field.name },
                  onPress: () => setExpandedEnum((current) => current === field.name ? undefined : field.name),
                  style: {
                    minHeight: 46,
                    justifyContent: "center",
                    paddingHorizontal: 13,
                    borderWidth: 1,
                    borderColor: "#dce5dd",
                    borderRadius: 10,
                    backgroundColor: "#f5f8f5",
                  },
                }, element(options.primitives.Text, { style: { color: foreground, fontSize: 16 } }, String(values[field.name] || field.placeholder || ""))),
                ...(expandedEnum === field.name
                  ? field.options.map((option) => element(options.primitives.Pressable, {
                      key: option,
                      accessibilityRole: "button",
                      accessibilityLabel: option,
                      onPress: () => { update(field.name, option); setExpandedEnum(undefined); },
                      style: { paddingHorizontal: 13, paddingVertical: 11, borderRadius: 10, backgroundColor: "#eef3ef" },
                    }, element(options.primitives.Text, { style: { color: foreground, fontSize: 16 } }, option)))
                  : []),
              )
          : (field.input === "date" || field.input === "time" || field.input === "datetime") && DateTimePicker !== undefined
            ? element(options.primitives.View, { style: { gap: 6 } },
                element(options.primitives.Pressable, {
                  accessibilityRole: "button",
                  accessibilityLabel: field.label,
                  accessibilityState: { expanded: expandedTemporal === field.name },
                  onPress: () => setExpandedTemporal((current) => current === field.name ? undefined : field.name),
                  style: {
                    minHeight: 46,
                    justifyContent: "center",
                    paddingHorizontal: 13,
                    borderWidth: 1,
                    borderColor: "#dce5dd",
                    borderRadius: 10,
                    backgroundColor: "#f5f8f5",
                  },
                }, element(options.primitives.Text, { style: { color: foreground, fontSize: 16 } },
                  temporalLabel(values[field.name], field.input) || field.placeholder || "",
                )),
                ...(expandedTemporal === field.name
                  ? [element(DateTimePicker, {
                      key: `${field.name}:picker`,
                      value: temporalDate(values[field.name], field.input),
                      mode: field.input,
                      display: "spinner",
                      onChange: (event: { type?: string }, date?: Date) => {
                        if (event.type === "dismissed") {
                          setExpandedTemporal(undefined);
                          return;
                        }
                        if (date) update(field.name, temporalValue(date, field.input as TemporalFormInput));
                      },
                    })]
                  : []),
              )
          : TextInput === undefined
            ? element(options.primitives.Text, null, String(values[field.name] ?? ""))
            : element(TextInput, {
                value: String(values[field.name] ?? ""),
                onChangeText: (value: string) => update(field.name, value),
                placeholder: field.placeholder,
                secureTextEntry: false,
                autoComplete: "off",
                textContentType: "none",
                keyboardType: field.input === "integer" ? "number-pad" : field.input === "money" ? "decimal-pad" : "default",
                inputMode: field.input === "integer" ? "numeric" : field.input === "money" ? "decimal" : "text",
                returnKeyType: "done",
                accessibilityLabel: field.label,
                style: {
                  minHeight: 46,
                  paddingHorizontal: 13,
                  paddingVertical: 11,
                  borderWidth: 1,
                  borderColor: "#dce5dd",
                  borderRadius: 10,
                  backgroundColor: "#f5f8f5",
                  color: foreground,
                  fontSize: 16,
                  ...inputPart,
                },
              }),
      )),
      ...(error === undefined ? [] : [element(options.primitives.Text, {
        key: "error",
        accessibilityRole: "alert",
        style: { color: "#b42318", fontSize: 13 },
      }, error)]),
      element(
        options.primitives.Pressable,
        {
          key: "submit",
          disabled: pending,
          accessibilityRole: "button",
          accessibilityState: { disabled: pending },
          onPress: () => { void submit(); },
          style: { alignItems: "center", paddingHorizontal: 16, paddingVertical: 13, borderRadius: 10, backgroundColor: "#176b45", ...submitPart, opacity: pending ? 0.65 : 1 },
        },
        element(options.primitives.Text, { style: { color: "#ffffff", fontSize: 16, fontWeight: "800", ...nativeTextStyle(submitPart) } }, pending ? "Creating…" : binding.submitLabel),
      ),
    );
  };
  const styleProperties = (
    semantics: RendererHostSemantics,
    key: string,
  ): Record<string, unknown> => options.catalog?.[key] === undefined
    ? {}
    : semantics.style.properties;
  return {
    name: "expo-native",
    capabilities: [
      ...expoBaseHostCapabilities,
      ...(options.primitives.Image ? ["images" as const] : []),
      ...(options.assetPicker ? ["asset-upload" as const] : []),
      ...(supportsResponsiveGrid ? ["grid-layout" as const] : []),
    ],
    createContainer: (layout, children, semantics) => {
      if (options.embeddedNavigation === "suppress" && semantics.presentation.variant === "navigation") {
        return element(Fragment, { key: semantics.nodeId ?? "slopmissle:navigation" });
      }
      const grid = layout.kind === "grid"
        ? options.environment === undefined || options.breakpoints === undefined
          ? (() => {
              throw new ExpoResponsiveLayoutError([
                "Expo grid requires environment and breakpoint mappings",
              ]);
            })()
          : resolveExpoResponsiveGrid(
              layout,
              options.environment.getSnapshot().viewport,
              options.breakpoints,
            )
        : undefined;
      const custom = options.catalog?.[semantics.style.component];
      const selected = custom ?? (layout.kind === "scroll"
        ? options.primitives.ScrollView
        : component(semantics.style.component, options.primitives.View));
      const content = realizeLayoutChildren(
        layout,
        children,
        options.primitives.View,
        grid?.columns,
      );
      if (layout.kind === "scroll" && layout.axis === "both" && custom === undefined) {
        return element(
          options.primitives.ScrollView,
          {
            ...semanticProps(semantics),
            horizontal: true,
            style: { ...layoutStyle(layout), ...resolvedNativeStyle(options, semantics) },
          },
          element(options.primitives.ScrollView, null, ...content),
        );
      }
      const containerProps = {
        ...semanticProps(semantics),
        ...styleProperties(semantics, semantics.style.component),
        ...(layout.kind === "scroll"
          ? { horizontal: layout.axis === "horizontal" }
          : {}),
        style: { ...layoutStyle(layout), ...resolvedNativeStyle(options, semantics) },
      };
      if (semantics.gesture !== undefined && semantics.interaction.gesture?.follow !== undefined) {
        return element(NativeGestureFollow, { as: selected, props: containerProps, semantics, content });
      }
      return element(selected, containerProps, ...content);
    },
    createText: (value, semantics) => element(
      component(semantics.style.component, options.primitives.Text),
      {
        ...semanticProps(semantics),
        ...styleProperties(semantics, semantics.style.component),
        style: resolvedNativeStyle(options, semantics),
      },
      value === null ? null : String(value),
    ),
    createImage: (binding) => element(ResolvedImage, { binding }),
    createAsset: (binding: RendererAssetBinding) => element(
      options.primitives.Image ?? options.primitives.View,
      {
        ...semanticProps(binding.semantics),
        source: { uri: options.resolveStaticAssetSource?.(binding.source) ?? binding.source },
        accessibilityLabel: binding.alt,
        slopmissleAssetId: binding.assetId,
        slopmissleAssetKind: binding.assetKind,
        style: resolvedNativeStyle(options, binding.semantics),
      },
    ),
    createControl: (binding: RendererControlBinding) => {
      const key = binding.semantics.style.component;
      const custom = options.catalog?.[key];
      const inoperable = !binding.semantics.interaction.operable;
      const current = binding.command.kind === "navigation" && binding.command.route === options.currentRoute
        ? nativeStateStyle(options, binding.semantics, "current")
        : undefined;
      const base = current === undefined
        ? resolvedNativeStyle(options, binding.semantics)
        : { ...resolvedNativeStyle(options, binding.semantics), ...current };
      const disabledStyle = inoperable ? nativeStateStyle(options, binding.semantics, "disabled") : undefined;
      const resting = disabledStyle === undefined ? base : { ...base, ...disabledStyle };
      const pressedStyle = inoperable ? undefined : nativeStateStyle(options, binding.semantics, "pressed");
      const label = custom === undefined
        ? element(options.primitives.Text, {
            style: { color: tokenStyle(binding.semantics).color, ...nativeTextStyle(resting) },
          }, binding.label)
        : binding.label;
      return element(
        custom ?? component(key, options.primitives.Pressable),
        {
          ...semanticProps(binding.semantics),
          ...styleProperties(binding.semantics, key),
          accessibilityState: { disabled: !binding.semantics.interaction.operable },
          disabled: !binding.semantics.interaction.operable,
          onPress: () => { void binding.invoke(); },
          style: pressedStyle === undefined
            ? resting
            : ({ pressed }: { pressed: boolean }) => pressed ? { ...resting, ...pressedStyle } : resting,
        },
        label,
      );
    },
    createInput: (binding: RendererInputBinding) => {
      const { TextInput, Switch } = options.primitives;
      const operable = binding.semantics.interaction.operable;
      const field = binding.inputType === "boolean"
        ? Switch === undefined
          ? (() => { throw new Error("Expo boolean inputs require a Switch primitive"); })()
          : element(Switch, {
              ...semanticProps(binding.semantics),
              accessibilityLabel: binding.label,
              value: binding.value === true,
              disabled: !operable,
              onValueChange: (value: boolean) => { void binding.change(value); },
            })
        : TextInput === undefined
          ? (() => { throw new Error("Expo text inputs require a TextInput primitive"); })()
          : element(TextInput, {
              ...semanticProps(binding.semantics),
              accessibilityLabel: binding.label,
              value: binding.value === null || typeof binding.value === "boolean" ? "" : String(binding.value),
              placeholder: binding.placeholder,
              editable: operable,
              keyboardType: binding.inputType === "integer" ? "number-pad" : binding.inputType === "decimal" ? "decimal-pad" : "default",
              onChangeText: (raw: string) => {
                const value = parsedInputValue(binding.inputType, raw);
                if (value !== undefined) void binding.change(value);
              },
              style: resolvedNativeStyle(options, binding.semantics),
            });
      return binding.label === undefined
        ? field
        : element(options.primitives.View, { style: { gap: 6 } },
            element(options.primitives.Text, { style: { color: tokenStyle(binding.semantics).color } }, binding.label),
            field);
    },
    createForm: (binding: RendererFormBinding) => element(NativeForm, { binding }),
    createComponent: (binding: RendererComponentBinding<ReactNode>) => {
      const key = binding.semantics.style.component;
      const custom = options.catalog?.[key] !== undefined;
      return element(
        component(key, options.primitives.View),
        {
          ...semanticProps(binding.semantics),
          ...(custom ? binding.props : {}),
          ...styleProperties(binding.semantics, key),
          nativeID: binding.instanceId,
          testID: `slopmissle:component:${binding.componentId}:${binding.instanceId}`,
          variants: binding.variants,
          ...(custom
            ? Object.fromEntries(binding.slots.map((slot) => [slot.name, slot.children]))
            : {}),
          style: resolvedNativeStyle(options, binding.semantics),
        },
        ...binding.children,
        ...binding.slots.flatMap((slot) => slot.children),
      );
    },
    createSlot: (_name, fallback, semantics) => {
      const selected = component(semantics.style.component, Fragment);
      return element(
        selected,
        selected === Fragment ? null : semanticProps(semantics),
        ...fallback,
      );
    },
    createFragment: (identity, children, semantics) => {
      const selected = component(semantics.style.component, Fragment);
      return element(
        selected,
        selected === Fragment
          ? { key: identity }
          : { key: identity, ...semanticProps(semantics) },
        ...children,
      );
    },
    createCollection: (binding: RendererCollectionBinding<ReactNode>) => {
      const custom = options.catalog?.[binding.semantics.style.component];
      const unstable = binding.items.filter((item) => !item.stableIdentity);
      const virtualized = custom === undefined &&
        options.primitives.VirtualizedList !== undefined &&
        binding.items.length >= minimumItemCount;
      if (virtualized && unstable.length > 0 &&
        options.virtualization?.unstableIdentity === "error") {
        throw new ExpoCollectionVirtualizationError(
          `Collection ${binding.identity} cannot be virtualized because ${unstable.length} item(s) lack stable identity`,
        );
      }
      if (virtualized && unstable.length === 0) {
        const VirtualizedList = options.primitives.VirtualizedList!;
        const continuation = binding.continuation;
        const storedAnchor = scrollAnchors.get(binding.identity) ??
          continuation?.restorationAnchor;
        if (storedAnchor !== undefined && !scrollAnchors.has(binding.identity)) {
          scrollAnchors.set(binding.identity, storedAnchor);
        }
        const restoredAnchor = continuation === undefined || storedAnchor === undefined
          ? undefined
          : continuation.resolveScrollAnchor(storedAnchor);
        const pending = continuation !== undefined &&
          ["initial", "prepend", "append", "refresh"].includes(continuation.phase);
        const boundary = binding.boundary === undefined
          ? undefined
          : element(Fragment, { key: `boundary:${binding.boundary.kind}` },
              ...binding.boundary.children);
        return element(VirtualizedList, {
          ...semanticProps(binding.semantics),
          style: resolvedNativeStyle(options, binding.semantics),
          data: binding.items,
          extraData: binding.items,
          keyExtractor: (item: { identity: string }) => item.identity,
          renderItem: ({ item }: { item: (typeof binding.items)[number] }) => element(
            Fragment,
            { key: item.identity },
            ...binding.renderItem(item),
          ),
          ...(boundary === undefined
            ? {}
            : binding.items.length === 0
              ? { ListEmptyComponent: boundary }
              : { ListFooterComponent: boundary }),
          ...(continuation === undefined
            ? {}
            : {
                refreshing: continuation.phase === "initial" ||
                  continuation.phase === "refresh",
                onRefresh: pending
                  ? undefined
                  : () => { void continuation.requestRefresh(); },
                onEndReached: !pending && continuation.hasMore
                  ? () => { void continuation.requestAppend(); }
                  : undefined,
                ...(continuation.prefetchAheadItems === undefined &&
                  continuation.prefetchBehindItems === undefined &&
                  continuation.window === undefined
                  ? {}
                  : {
                      onViewableItemsChanged: (info: {
                        viewableItems?: Array<{ index?: number | null }> | undefined;
                      }) => {
                        const indexes = (info.viewableItems ?? [])
                          .map((item) => item.index)
                          .filter((index): index is number =>
                            typeof index === "number" && Number.isInteger(index) && index >= 0
                          );
                        if (indexes.length > 0) {
                          if (continuation.window !== undefined ||
                            continuation.hasPrevious) {
                            scrollAnchors.set(
                              binding.identity,
                              continuation.captureScrollAnchor(Math.min(...indexes)),
                            );
                          }
                          if (continuation.prefetchAheadItems !== undefined ||
                            continuation.prefetchBehindItems !== undefined) {
                            void continuation.reportVisibleWindow(
                              Math.min(...indexes),
                              Math.max(...indexes),
                            );
                          }
                        }
                      },
                    }),
              }),
          ...(restoredAnchor === undefined
            ? {}
            : { initialScrollIndex: restoredAnchor.index }),
          ...(estimatedItemSize === undefined
            ? {}
            : {
                getItemLayout: (_data: unknown, index: number) => ({
                  length: estimatedItemSize,
                  offset: estimatedItemSize * index,
                  index,
                }),
              }),
          testID: `slopmissle:collection:${binding.identity}`,
        });
      }
      const selected = custom ?? options.primitives.View;
      const continuation = binding.continuation;
      return element(
        selected,
        {
          ...semanticProps(binding.semantics),
          ...styleProperties(binding.semantics, binding.semantics.style.component),
          style: resolvedNativeStyle(options, binding.semantics),
          testID: `slopmissle:collection:${binding.identity}`,
          ...(custom !== undefined && continuation !== undefined
            ? {
                collectionState: continuation,
                collectionBoundary: binding.boundary,
                onLoadPrevious: continuation.requestPrepend,
                onLoadMore: continuation.requestAppend,
                onRefresh: continuation.requestRefresh,
                onVisibleRangeChange: continuation.reportVisibleRange,
                onVisibleWindowChange: continuation.reportVisibleWindow,
                onCaptureScrollAnchor: continuation.captureScrollAnchor,
                resolveScrollAnchor: continuation.resolveScrollAnchor,
              }
            : {}),
        },
        ...binding.items.map((item) => element(
          Fragment,
          { key: item.identity },
          ...binding.renderItem(item),
        )),
        ...(binding.boundary?.children ?? []),
      );
    },
    mount: (target, nodes) => target.mount(nodes),
    update: (target, nodes) => target.update(nodes),
    unmount: (target) => target.unmount(),
  };
}

export class ExpoCatalogError extends Error {
  constructor(readonly missing: readonly string[]) {
    super(`Expo component catalog is missing: ${missing.join(", ")}`);
    this.name = "ExpoCatalogError";
  }
}

export function assertExpoTemplateCatalog(
  package_: RendererTemplatePackage,
  catalog: ExpoComponentCatalog = {},
): void {
  const available = new Set([
    "container",
    "text",
    "image",
    "control",
    "form",
    "component",
    "slot",
    "fragment",
    "collection",
    ...Object.keys(catalog),
  ]);
  const required = new Set(package_.styleTemplate.entries.map((entry) => entry.component));
  const missing = [...required].filter((entry) => !available.has(entry));
  if (missing.length > 0) throw new ExpoCatalogError(missing.sort());
}

export interface ExpoTemplateMountOptions extends ExpoRendererHostOptions {
  package_: RendererTemplatePackage;
  theme: UiTheme;
  mode: string;
  environment?: ExpoEnvironmentSource | undefined;
  appearanceModes?: {
    light?: string | undefined;
    dark?: string | undefined;
  } | undefined;
}

function selectedEnvironmentMode(options: ExpoTemplateMountOptions): string {
  const scheme = options.environment?.getSnapshot().colorScheme;
  if (scheme === null || scheme === undefined) return options.mode;
  const candidate = options.appearanceModes?.[scheme] ?? scheme;
  return options.theme.modes.includes(candidate) ? candidate : options.mode;
}

export function mountExpoRenderer(
  viewModel: ExpoReactiveViewModel,
  planOptions: RendererPlanOptions,
  target: ExpoRendererTarget,
  commands: RendererCommandHandler,
  options: ExpoTemplateMountOptions,
): ReactiveRendererInstance {
  const host = createExpoRendererHost(options);
  let selectedMode = selectedEnvironmentMode(options);
  assertRendererTemplateCompatibility(options.package_, {
    rendererContract: rendererTemplateContractVersion,
    uiIr: rendererTemplateUiIrVersion,
    rendererPlan: rendererTemplatePlanVersion,
    platform: "native",
    hostCapabilities: host.capabilities,
  });
  assertRendererTemplateTheme(options.package_, options.theme, selectedMode);
  assertExpoTemplateCatalog(options.package_, options.catalog);
  const instance = mountReactiveRenderer(
    viewModel,
    planOptions,
    target,
    host,
    commands,
    options.package_.styleTemplate,
    { theme: options.theme, mode: selectedMode },
  );
  let selectedViewport = options.environment?.getSnapshot().viewport;
  let stopEnvironment = options.environment?.subscribe(() => {
    const nextMode = selectedEnvironmentMode(options);
    const nextViewport = options.environment?.getSnapshot().viewport;
    const viewportChanged = options.breakpoints !== undefined &&
      selectedViewport !== undefined && nextViewport !== undefined &&
      (selectedViewport.width !== nextViewport.width ||
        selectedViewport.height !== nextViewport.height ||
        selectedViewport.scale !== nextViewport.scale ||
        selectedViewport.fontScale !== nextViewport.fontScale);
    if (nextMode !== selectedMode) {
      instance.updateTheme({ theme: options.theme, mode: nextMode });
      selectedMode = nextMode;
    } else if (viewportChanged) {
      instance.update(instance.plan);
    }
    selectedViewport = nextViewport;
  });
  const stop = () => {
    stopEnvironment?.();
    stopEnvironment = undefined;
  };
  return {
    get plan() {
      return instance.plan;
    },
    update: (plan) => instance.update(plan),
    updateTheme: (selection) => instance.updateTheme(selection),
    unmount: () => {
      stop();
      instance.unmount();
    },
    dispose: () => {
      stop();
      instance.dispose();
    },
  };
}

function snapshotNode(node: ReactNode): unknown {
  if (node === null || node === undefined || typeof node === "boolean") return node;
  if (typeof node === "string" || typeof node === "number" || typeof node === "bigint") {
    return node.toString();
  }
  if (Array.isArray(node)) return node.map(snapshotNode);
  if (!isValidElement<Record<string, unknown>>(node)) return String(node);
  const component = node.type as { displayName?: string; name?: string };
  const type = node.type === Fragment
    ? "fragment"
    : typeof node.type === "string"
      ? node.type
      : component.displayName ?? component.name ?? "component";
  const props = Object.fromEntries(
    Object.entries(node.props)
      .filter(([name, value]) => name !== "children" && typeof value !== "function")
      .map(([name, value]) => [name, name === "style" ? value : snapshotNode(value as ReactNode)]),
  );
  return { type, props, children: snapshotNode(node.props.children as ReactNode) };
}

function pressHandlers(node: ReactNode): Array<() => unknown> {
  if (Array.isArray(node)) return node.flatMap(pressHandlers);
  if (!isValidElement<Record<string, unknown>>(node)) return [];
  const own = typeof node.props.onPress === "function"
    ? [node.props.onPress as () => unknown]
    : [];
  return [...own, ...pressHandlers(node.props.children as ReactNode)];
}

function collectionHandlers(
  node: ReactNode,
  operation: "prepend" | "append" | "refresh",
): Array<() => unknown> {
  if (Array.isArray(node)) return node.flatMap((child) => collectionHandlers(child, operation));
  if (!isValidElement<Record<string, unknown>>(node)) return [];
  const property = operation === "prepend"
    ? node.props.onLoadPrevious
    : operation === "append" ? node.props.onLoadMore : node.props.onRefresh;
  const own = typeof property === "function" ? [property as () => unknown] : [];
  return [...own, ...collectionHandlers(node.props.children as ReactNode, operation)];
}

export function createExpoRendererConformanceDriver(
  primitives: ExpoNativePrimitives,
  catalog: ExpoComponentCatalog = {},
): RendererHostConformanceDriver<ReactNode, ExpoRendererTarget> {
  const ConformanceCollection: ComponentType<Record<string, unknown>> = (props) =>
    element(primitives.View, props, props.children as ReactNode);
  return {
    host: createExpoRendererHost({
      primitives,
      catalog: { collection: ConformanceCollection, ...catalog },
    }),
    createTarget: createExpoRendererTarget,
    snapshot: (target) => ({
      phase: target.getSnapshot().phase,
      revision: target.getSnapshot().revision,
      nodes: target.getSnapshot().nodes.map(snapshotNode),
    }),
    invokeControl: async (target, index) => {
      const handler = target.getSnapshot().nodes.flatMap(pressHandlers)[index];
      if (!handler) throw new Error(`Missing Expo control ${index}`);
      return handler();
    },
    invokeCollection: async (target, index, operation) => {
      const handler = target.getSnapshot().nodes
        .flatMap((node) => collectionHandlers(node, operation))[index];
      if (!handler) throw new Error(`Missing Expo collection ${index}`);
      return handler();
    },
  };
}

/**
 * Reads what a person typed as the field's type. A number field that does not
 * hold a number yet (empty, a lone minus sign) leaves the state untouched.
 */
function parsedInputValue(
  inputType: RendererInputBinding["inputType"],
  raw: string,
): string | number | undefined {
  if (inputType === "text") return raw;
  if (raw.trim() === "") return undefined;
  const value = Number(raw);
  if (!Number.isFinite(value)) return undefined;
  return inputType === "integer" && !Number.isInteger(value) ? undefined : value;
}
