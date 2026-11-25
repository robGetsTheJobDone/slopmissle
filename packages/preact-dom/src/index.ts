import {
  Fragment,
  h,
  hydrate,
  isValidElement,
  render,
  type ComponentChild,
  type ComponentType,
  type ContainerNode,
  type VNode,
} from "preact";
import { renderToString } from "preact-render-to-string";
import { useEffect, useState } from "preact/hooks";
import {
  createRendererPlan,
  mountReactiveRenderer,
  mountRenderer,
  currencyMinorUnitDigits,
  formFieldInitialText,
  parseMoneyInputToMinorUnits,
  type ReactiveRendererInstance,
  type RendererCommand,
  type RendererCommandHandler,
  type RendererCollectionBinding,
  type RendererAssetBinding,
  type RendererComponentBinding,
  type RendererControlBinding,
  type RendererFormBinding,
  type RendererInputBinding,
  type RendererHost,
  type RendererHostConformanceDriver,
  type RendererHostSemantics,
  type RendererImageBinding,
  type RendererAssetSourceResolver,
  type RendererLayout,
  type RendererPlan,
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
import { uiCapabilitySchema, type UiTheme } from "@slopmissle/ui";

export type PreactDomElementType = string | ComponentType<Record<string, unknown>>;
export type PreactDomComponentCatalog = Readonly<Record<string, PreactDomElementType>>;
export type PreactDomTarget = object;
export type PreactDomReactiveViewModel = Parameters<typeof mountReactiveRenderer>[0];

export interface PreactDomRoot {
  render(node: ComponentChild): void;
  unmount(): void;
}

export interface PreactDomRootFactory {
  create(target: PreactDomTarget): PreactDomRoot;
  hydrate?(target: PreactDomTarget, node: ComponentChild): PreactDomRoot;
}

function domContainer(target: object, operation: "rendering" | "hydration"): ContainerNode {
  const node = typeof Node === "undefined" ? undefined : Node;
  if (node === undefined || !(target instanceof node)) {
    throw new Error(`Preact DOM ${operation} requires a DOM container target`);
  }
  return target as unknown as ContainerNode;
}

function browserRoot(target: PreactDomTarget): PreactDomRoot {
  const container = domContainer(target, "rendering");
  return {
    render: (node) => render(node, container),
    unmount: () => render(null, container),
  };
}

export const browserPreactDomRootFactory: PreactDomRootFactory = {
  create: browserRoot,
};

export const browserPreactDomHydrationRootFactory: PreactDomRootFactory = {
  create: browserRoot,
  hydrate: (target, node) => {
    const container = domContainer(target, "hydration");
    hydrate(node, container);
    return {
      render: (next) => render(next, container),
      unmount: () => render(null, container),
    };
  },
};

export interface PreactDomNavigationEvent {
  preventDefault(): void;
  defaultPrevented?: boolean | undefined;
  button?: number | undefined;
  metaKey?: boolean | undefined;
  ctrlKey?: boolean | undefined;
  shiftKey?: boolean | undefined;
  altKey?: boolean | undefined;
}

export interface PreactDomNavigationBridge {
  href(command: Extract<RendererCommand, { kind: "navigation" }>): string;
  navigate(command: Extract<RendererCommand, { kind: "navigation" }>): unknown | Promise<unknown>;
  intercept?(
    event: PreactDomNavigationEvent,
    command: Extract<RendererCommand, { kind: "navigation" }>,
  ): boolean;
}

function shouldInterceptNavigation(event: PreactDomNavigationEvent): boolean {
  return event.defaultPrevented !== true &&
    (event.button === undefined || event.button === 0) &&
    !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

export function createPreactDomCommandHandler(options: {
  dispatch(command: Extract<RendererCommand, { kind: "action" }>): unknown | Promise<unknown>;
  navigation: PreactDomNavigationBridge;
  setState?(command: Extract<RendererCommand, { kind: "state" }>): unknown;
}): RendererCommandHandler {
  return {
    dispatch: options.dispatch,
    navigate: (command) => options.navigation.navigate(command),
    ...(options.setState ? { setState: options.setState } : {}),
  };
}

const defaultCatalog: PreactDomComponentCatalog = {
  container: "div",
  text: "span",
  image: "img",
  control: "button",
  form: "form",
  component: "div",
  slot: Fragment,
  fragment: Fragment,
  collection: "div",
};

function vnode(
  type: PreactDomElementType,
  props: Record<string, unknown> | null,
  ...children: ComponentChild[]
): VNode<Record<string, unknown>> {
  return h(type as ComponentType<Record<string, unknown>>, props, ...children);
}

function cssVariableName(role: string): `--slopmissle-${string}` {
  return `--slopmissle-${role.replaceAll(".", "-").replaceAll(/[^a-zA-Z0-9-]/g, "-")}`;
}

function semanticStyle(semantics: RendererHostSemantics): Record<string, string | number> {
  const categories = semantics.style.tokenCategories ?? {};
  return Object.fromEntries(
    Object.entries(semantics.style.tokenValues).map(([role, value]) => [
      cssVariableName(role),
      // Spacing and radius are pixel lengths, as in the theme stylesheet.
      typeof value === "number" && (categories[role] === "spacing" || categories[role] === "radius")
        ? `${value}px`
        : value,
    ]),
  );
}

function layoutStyle(layout: RendererLayout): Record<string, string | number> {
  switch (layout.kind) {
    case "flex":
      return {
        display: "flex",
        flexDirection: layout.direction === "vertical" ? "column" : "row",
        ...(layout.gap === undefined ? {} : { gap: layout.gap }),
        ...(layout.padding === undefined ? {} : { padding: layout.padding }),
        ...(layout.alignment === undefined ? {} : { alignItems: layout.alignment }),
      };
    case "grid":
      return {
        display: "grid",
        gridTemplateColumns: `repeat(${layout.columns}, minmax(0, 1fr))`,
        ...(layout.gap === undefined ? {} : { gap: layout.gap }),
      };
    case "split":
      return {
        display: "grid",
        gridTemplateColumns: `${layout.ratio ?? 1}fr 1fr`,
      };
    case "overlay":
      return { position: "relative" };
    case "scroll":
      return {
        overflowX: layout.axis === "vertical" ? "hidden" : "auto",
        overflowY: layout.axis === "horizontal" ? "hidden" : "auto",
      };
  }
}

function accessibilityProps(semantics: RendererHostSemantics): Record<string, unknown> {
  const accessibility = semantics.accessibility;
  const role = accessibility.role === "text" || accessibility.role === "none"
    ? undefined
    : accessibility.role;
  return {
    ...(role === undefined ? {} : { role }),
    ...(accessibility.label === undefined ? {} : { "aria-label": accessibility.label }),
    ...(accessibility.description === undefined
      ? {}
      : { "aria-description": accessibility.description }),
    ...(accessibility.live === "off" ? {} : { "aria-live": accessibility.live }),
    ...(accessibility.hidden ? { "aria-hidden": true } : {}),
    ...(semantics.interaction.focusable ? { tabIndex: 0 } : {}),
  };
}

interface GestureElement {
  style?: { setProperty(name: string, value: string): void; removeProperty(name: string): void };
  setAttribute?(name: string, value: string): void;
  removeAttribute?(name: string): void;
  setPointerCapture?(id: number): void;
}

/** Same contract as the React DOM host: the live drag offset, for the follow transform. */
function exposeGestureSample(element: GestureElement | undefined, sample: { offsetX: number; offsetY: number } | undefined): void {
  if (!element?.style) return;
  if (sample === undefined) {
    for (const name of ["--slopmissle-gesture-x", "--slopmissle-gesture-y", "--slopmissle-gesture-dx"]) element.style.removeProperty(name);
    element.removeAttribute?.("data-slopmissle-gesture-active");
    return;
  }
  element.style.setProperty("--slopmissle-gesture-x", `${sample.offsetX}px`);
  element.style.setProperty("--slopmissle-gesture-y", `${sample.offsetY}px`);
  element.style.setProperty("--slopmissle-gesture-dx", String(sample.offsetX));
  element.setAttribute?.("data-slopmissle-gesture-active", "true");
}

const restingSample = { offsetX: 0, offsetY: 0, velocityX: 0, velocityY: 0 };

/**
 * Drag progress lives with the element, not one render's closures: a gesture
 * that writes local state re-renders on every move, and the drag must survive.
 */
const gestureTracking = new WeakMap<object, { origin?: { x: number; y: number; time: number } | undefined; lastSample: typeof restingSample }>();
const detachedTracking = { lastSample: restingSample } as { origin?: { x: number; y: number; time: number } | undefined; lastSample: typeof restingSample };

function trackingFor(element: object | undefined) {
  if (element === undefined) return detachedTracking;
  let tracking = gestureTracking.get(element);
  if (!tracking) {
    tracking = { lastSample: restingSample };
    gestureTracking.set(element, tracking);
  }
  return tracking;
}

/** Inputs to the follow transform in the shared DOM mechanics stylesheet. */
function gestureFollowStyle(semantics: RendererHostSemantics): Record<string, string | number> {
  const follow = semantics.interaction.gesture?.follow;
  if (follow === undefined) return {};
  return {
    "--slopmissle-gesture-follow-x": follow.axes.includes("offsetX") ? 1 : 0,
    "--slopmissle-gesture-follow-y": follow.axes.includes("offsetY") ? 1 : 0,
    ...(follow.settleRole === undefined
      ? {}
      : { "--slopmissle-gesture-settle": `calc(var(--slopmissle-${follow.settleRole.replaceAll(".", "-")}) * 1ms)` }),
  };
}

function semanticProps(semantics: RendererHostSemantics): Record<string, unknown> {
  const follow = semantics.interaction.gesture?.follow;
  const gestureProps = semantics.gesture === undefined ? {} : {
    "data-slopmissle-gesture": semantics.gesture.kind,
    ...(follow === undefined ? {} : { "data-slopmissle-gesture-follow": follow.axes.join(" ") }),
    onPointerDown: (event: { clientX: number; clientY: number; timeStamp: number; pointerId?: number; currentTarget?: GestureElement }) => {
      const tracking = trackingFor(event.currentTarget);
      tracking.origin = { x: event.clientX, y: event.clientY, time: event.timeStamp };
      tracking.lastSample = restingSample;
      if (event.pointerId !== undefined) event.currentTarget?.setPointerCapture?.(event.pointerId);
    },
    onPointerMove: (event: { clientX: number; clientY: number; timeStamp: number; currentTarget?: GestureElement }) => {
      const tracking = trackingFor(event.currentTarget);
      const origin = tracking.origin;
      if (!origin) return;
      const elapsed = Math.max((event.timeStamp - origin.time) / 1000, 0.001);
      const offsetX = event.clientX - origin.x;
      const offsetY = event.clientY - origin.y;
      tracking.lastSample = { offsetX, offsetY, velocityX: offsetX / elapsed, velocityY: offsetY / elapsed };
      exposeGestureSample(event.currentTarget, tracking.lastSample);
      semantics.gesture!.update(tracking.lastSample);
    },
    onPointerUp: (event?: { currentTarget?: GestureElement }) => {
      const tracking = trackingFor(event?.currentTarget);
      const sample = tracking.lastSample;
      tracking.origin = undefined;
      tracking.lastSample = restingSample;
      exposeGestureSample(event?.currentTarget, undefined);
      return semantics.gesture!.release?.(sample);
    },
    onPointerCancel: (event?: { currentTarget?: GestureElement }) => {
      const tracking = trackingFor(event?.currentTarget);
      tracking.origin = undefined;
      tracking.lastSample = restingSample;
      exposeGestureSample(event?.currentTarget, undefined);
    },
  };
  return {
    ...(semantics.nodeId === undefined ? {} : { "data-slopmissle-id": semantics.nodeId }),
    ...(semantics.styleId === undefined ? {} : { "data-slopmissle-style-id": semantics.styleId }),
    "data-slopmissle-recipe": semantics.presentation.recipe,
    "data-slopmissle-variant": semantics.presentation.variant,
    "data-slopmissle-tone": semantics.presentation.tone,
    "data-slopmissle-density": semantics.presentation.density,
    "data-slopmissle-template": semantics.style.templateId,
    "data-slopmissle-component": semantics.style.component,
    ...accessibilityProps(semantics),
    ...gestureProps,
    style: semanticStyle(semantics),
  };
}

export interface PreactDomRendererHostOptions {
  catalog?: PreactDomComponentCatalog | undefined;
  rootFactory?: PreactDomRootFactory | undefined;
  hydration?: boolean | undefined;
  navigation?: PreactDomNavigationBridge | undefined;
  resolveAssetSource?: RendererAssetSourceResolver | undefined;
}

export function createPreactDomRendererHost(
  options: PreactDomRendererHostOptions = {},
): RendererHost<ComponentChild, PreactDomTarget> {
  const catalog = { ...defaultCatalog, ...options.catalog };
  const roots = new WeakMap<PreactDomTarget, PreactDomRoot>();
  const rootFactory = options.rootFactory ?? browserPreactDomRootFactory;
  const component = (key: string, fallback: PreactDomElementType): PreactDomElementType =>
    catalog[key] ?? fallback;
  const styleProperties = (
    semantics: RendererHostSemantics,
    key: string,
  ): Record<string, unknown> => options.catalog?.[key] === undefined
    ? {}
    : semantics.style.properties;
  const ResolvedImage = ({ binding }: { binding: RendererImageBinding }) => {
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
    return vnode("img", {
      ...semanticProps(binding.semantics),
      src: resolved,
      alt: binding.alt,
      width: binding.width,
      height: binding.height,
      "data-slopmissle-asset-state": state,
      style: {
        ...semanticStyle(binding.semantics),
        ...(binding.width === undefined ? {} : { width: binding.width }),
        ...(binding.height === undefined ? {} : { height: binding.height }),
        ...(binding.aspectRatio === undefined ? {} : { aspectRatio: binding.aspectRatio }),
        objectFit: binding.fit,
      },
    });
  };
  return {
    name: "preact-dom",
    capabilities: [...uiCapabilitySchema.options],
    createContainer: (layout, children, semantics) => vnode(
      component(semantics.style.component, "div"),
      {
        ...semanticProps(semantics),
        ...styleProperties(semantics, semantics.style.component),
        "data-slopmissle-layout": layout.kind,
        style: { ...semanticStyle(semantics), ...layoutStyle(layout), ...gestureFollowStyle(semantics) },
      },
      ...children,
    ),
    createText: (value, semantics) => vnode(
      component(semantics.style.component, "span"),
      {
        ...semanticProps(semantics),
        ...styleProperties(semantics, semantics.style.component),
      },
      typeof value === "boolean" ? String(value) : value,
    ),
    createImage: (binding) => vnode(ResolvedImage as ComponentType<Record<string, unknown>>, { binding }),
    createAsset: (binding: RendererAssetBinding) => vnode("img", {
      ...semanticProps(binding.semantics),
      src: binding.source,
      alt: binding.alt,
      "data-slopmissle-asset-id": binding.assetId,
      "data-slopmissle-asset-kind": binding.assetKind,
    }),
    createControl: (binding: RendererControlBinding) => {
      const operable = binding.semantics.interaction.operable;
      const navigationControl = binding.command.kind === "navigation";
      const custom = !navigationControl &&
        options.catalog?.[binding.semantics.style.component] !== undefined;
      const fallback: PreactDomElementType = binding.command.kind === "navigation" ? "a" : "button";
      const selected = navigationControl
        ? fallback
        : custom
        ? options.catalog![binding.semantics.style.component]!
        : binding.semantics.style.component === "control"
          ? fallback
          : component(binding.semantics.style.component, fallback);
      return vnode(
        selected,
        {
          ...semanticProps(binding.semantics),
          ...styleProperties(binding.semantics, binding.semantics.style.component),
          ...(binding.command.kind === "action"
            ? { "data-slopmissle-action-id": binding.command.actionId }
            : binding.command.kind === "navigation"
              ? { "data-slopmissle-route": binding.command.route }
              : binding.command.kind === "state"
                ? { "data-slopmissle-state-field": `${binding.command.stateId}.${binding.command.field}` }
                : binding.command.kind === "locale"
                  ? { "data-slopmissle-locale": binding.command.locale }
                  : { "data-slopmissle-collection-id": binding.command.collectionId }),
          onClick: (event: PreactDomNavigationEvent) => {
            if (!operable) {
              event.preventDefault();
              return;
            }
            if (binding.command.kind === "navigation") {
              const intercept = options.navigation?.intercept?.(event, binding.command) ??
                shouldInterceptNavigation(event);
              if (!intercept) return;
              event.preventDefault();
            }
            void binding.invoke();
          },
          ...(!custom && binding.command.kind !== "navigation" ? { type: "button" } : {}),
          ...(binding.command.kind === "navigation"
            ? { href: options.navigation?.href(binding.command) ?? "#" }
            : {}),
          ...(operable ? {} : { "aria-disabled": "true", ...(binding.command.kind === "navigation" ? {} : { disabled: true }) }),
        },
        binding.label,
      );
    },
    createInput: (binding: RendererInputBinding) => {
      const boolean = binding.inputType === "boolean";
      const input = vnode("input", {
        ...semanticProps(binding.semantics),
        ...(binding.label === undefined ? {} : { "aria-label": binding.label }),
        "data-slopmissle-state-field": `${binding.stateId}.${binding.field}`,
        type: boolean ? "checkbox" : binding.inputType === "text" ? "text" : "number",
        ...(binding.inputType === "integer" ? { step: 1 } : binding.inputType === "decimal" ? { step: "any" } : {}),
        ...(binding.placeholder === undefined ? {} : { placeholder: binding.placeholder }),
        ...(boolean
          ? { checked: binding.value === true }
          : { value: binding.value === null || typeof binding.value === "boolean" ? "" : String(binding.value) }),
        disabled: !binding.semantics.interaction.operable,
        onInput: (event: { currentTarget: { value: string; checked: boolean } }) => {
          if (boolean) { void binding.change(event.currentTarget.checked); return; }
          const value = parsedInputValue(binding.inputType, event.currentTarget.value);
          if (value !== undefined) void binding.change(value);
        },
      });
      return binding.label === undefined
        ? input
        : vnode("label", { "data-slopmissle-input-label": "" }, vnode("span", null, binding.label), input);
    },
    createForm: (binding: RendererFormBinding) => h(
      "form",
      {
        ...semanticProps(binding.semantics),
        "data-slopmissle-form-id": binding.formId,
        "data-slopmissle-action-id": binding.actionId,
        onSubmit: (event: Event) => {
          event.preventDefault();
          const form = event.currentTarget as HTMLFormElement;
          const values = new FormData(form);
          void (async () => {
            const entries: Array<[string, unknown]> = [];
            for (const field of binding.fields) {
              const value = values.get(field.name);
              if (field.input === "upload") {
                if (!(value instanceof Blob) || typeof (value as File).name !== "string" || value.size === 0) {
                  if (field.required) throw new Error(`${field.label} is required`);
                  entries.push([field.name, null]);
                  continue;
                }
                if (!field.upload) throw new Error(`${field.label} has no asset policy`);
                if (value.size > field.upload.maximumBytes) throw new Error(`${field.label} exceeds the maximum upload size`);
                if (!field.upload.mediaTypes.includes(value.type.toLowerCase())) throw new Error(`${field.label} has an unsupported file type`);
                const uploaded = await binding.upload(field.name, { filename: (value as File).name, contentType: value.type, size: value.size, bytes: value });
                entries.push([field.name, uploaded.id]);
                continue;
              }
              // A field left empty on purpose sends null.
              if (!field.required && field.input !== "boolean" && String(value ?? "").trim() === "") {
                entries.push([field.name, null]);
                continue;
              }
              entries.push([field.name,
                field.input === "boolean" ? values.has(field.name)
                  : field.input === "integer" ? Number(value)
                  : field.input === "money" && String(value ?? "")
                    ? parseMoneyInputToMinorUnits(String(value), field.currency!)
                  : field.input === "datetime" && String(value ?? "")
                    ? new Date(String(value)).toISOString()
                    : String(value ?? "")]);
            }
            await binding.submit(Object.fromEntries(entries));
            form.reset();
          })();
        },
      },
      binding.title === undefined ? null : h("h2", null, binding.title),
      ...binding.fields.map((field) => h(
        "label",
        // A new initial value remounts the field so its default shows.
        { key: `${field.name}:${String(field.initial ?? "")}`, "data-slopmissle-form-field": field.name },
        h("span", null, field.input === "money" ? `${field.label} · ${field.currency}` : field.label),
        field.input === "upload"
          ? h("input", { name: field.name, type: "file", required: field.required, accept: field.upload?.mediaTypes.join(",") })
          : field.input === "enum" || field.input === "lookup"
          ? h("select", { name: field.name, required: field.required, defaultValue: formFieldInitialText(field) },
              field.placeholder === undefined ? null : h("option", { value: "", disabled: field.required }, field.placeholder),
              ...(field.input === "lookup"
                ? (field.choices ?? []).map((choice) => h("option", { key: choice.value, value: choice.value }, choice.label))
                : field.options.map((option) => h("option", { key: option, value: option }, option))),
            )
          : h("input", {
              name: field.name,
              type: field.input === "integer"
                ? "number"
                : field.input === "money"
                  ? "number"
                : field.input === "boolean"
                  ? "checkbox"
                  : field.input === "datetime"
                    ? "datetime-local"
                    : field.input,
              required: field.required,
              step: field.input === "money" ? 1 / 10 ** currencyMinorUnitDigits(field.currency!) : undefined,
              inputMode: field.input === "money" ? "decimal" : undefined,
              placeholder: field.placeholder,
              ...(field.initial === undefined
                ? {}
                : field.input === "boolean"
                  ? { defaultChecked: field.initial === true }
                  : { defaultValue: formFieldInitialText(field, "local") }),
            }),
      )),
      h("button", { type: "submit" }, binding.submitLabel),
    ),
    createComponent: (binding: RendererComponentBinding<ComponentChild>) => {
      const key = binding.semantics.style.component;
      const custom = options.catalog?.[key] !== undefined;
      return vnode(
        component(key, "div"),
        {
          ...semanticProps(binding.semantics),
          ...(custom ? binding.props : {}),
          ...styleProperties(binding.semantics, key),
          "data-slopmissle-component-id": binding.componentId,
          "data-slopmissle-instance-id": binding.instanceId,
          "data-slopmissle-variants": binding.variants.join(" "),
          ...(custom
            ? Object.fromEntries(binding.slots.map((slot) => [slot.name, slot.children]))
            : {}),
        },
        ...binding.children,
        ...binding.slots.flatMap((slot) => slot.children),
      );
    },
    createSlot: (_name, fallback, semantics) => {
      const selected = component(semantics.style.component, Fragment);
      return vnode(
        selected,
        selected === Fragment ? null : semanticProps(semantics),
        ...fallback,
      );
    },
    createFragment: (identity, children, semantics) => {
      const selected = component(semantics.style.component, Fragment);
      return vnode(
        selected,
        selected === Fragment
          ? { key: identity }
          : { key: identity, ...semanticProps(semantics) },
        ...children,
      );
    },
    createCollection: (binding: RendererCollectionBinding<ComponentChild>) => {
      const key = binding.semantics.style.component;
      const custom = options.catalog?.[key] !== undefined;
      return vnode(
        component(key, "div"),
        {
        ...semanticProps(binding.semantics),
        ...styleProperties(binding.semantics, key),
        key: binding.identity,
        "data-slopmissle-collection-id": binding.continuation?.collectionId ?? binding.identity,
        ...(binding.boundary === undefined ? {} : { "data-slopmissle-collection-boundary": binding.boundary.kind }),
        ...(binding.continuation === undefined
          ? {}
          : {
              "data-slopmissle-collection-phase": binding.continuation.phase,
              "data-slopmissle-collection-has-more": String(binding.continuation.hasMore),
              "data-slopmissle-collection-has-previous": String(
                binding.continuation.hasPrevious ?? false,
              ),
              ...(binding.continuation.freshness === undefined
                ? {}
                : {
                    "data-slopmissle-collection-connectivity":
                      binding.continuation.freshness.connectivity,
                    "data-slopmissle-collection-stale": String(
                      binding.continuation.freshness.stale,
                    ),
                  }),
              ...(binding.continuation.optimism === undefined
                ? {}
                : {
                    "data-slopmissle-collection-pending-mutations": String(
                      binding.continuation.optimism.pending,
                    ),
                    "data-slopmissle-collection-replaying": String(
                      binding.continuation.optimism.replaying,
                    ),
                    ...(binding.continuation.optimism.queueMode === undefined
                      ? {}
                      : {
                          "data-slopmissle-collection-queue-mode":
                            binding.continuation.optimism.queueMode,
                        }),
                    ...(binding.continuation.optimism.failureKind === undefined
                      ? {}
                      : {
                          "data-slopmissle-collection-failure":
                            binding.continuation.optimism.failureKind,
                        }),
                    ...(binding.continuation.optimism.nextRetryAt === undefined
                      ? {}
                      : {
                          "data-slopmissle-collection-next-retry-at": String(
                            binding.continuation.optimism.nextRetryAt,
                          ),
                        }),
                    ...(binding.continuation.optimism.deadLetters === undefined
                      ? {}
                      : {
                          "data-slopmissle-collection-dead-letters": String(
                            binding.continuation.optimism.deadLetters,
                          ),
                        }),
                    ...(binding.continuation.optimism.blockedPartitions === undefined
                      ? {}
                      : {
                          "data-slopmissle-collection-blocked-partitions": String(
                            binding.continuation.optimism.blockedPartitions,
                          ),
                        }),
                    ...(binding.continuation.optimism.inFlightPartitions === undefined
                      ? {}
                      : {
                          "data-slopmissle-collection-in-flight-partitions": String(
                            binding.continuation.optimism.inFlightPartitions,
                          ),
                        }),
                    ...(binding.continuation.optimism.admissionAvailable === undefined
                      ? {}
                      : {
                          "data-slopmissle-collection-admission-available": String(
                            binding.continuation.optimism.admissionAvailable,
                          ),
                        }),
                    ...(binding.continuation.optimism.saturatedPartitions === undefined
                      ? {}
                      : {
                          "data-slopmissle-collection-saturated-partitions": String(
                            binding.continuation.optimism.saturatedPartitions,
                          ),
                        }),
                    ...(binding.continuation.optimism.rejectedAdmissions === undefined
                      ? {}
                      : {
                          "data-slopmissle-collection-rejected-admissions": String(
                            binding.continuation.optimism.rejectedAdmissions,
                          ),
                        }),
                  }),
              ...(custom
                ? {
                    collectionState: binding.continuation,
                    collectionBoundary: binding.boundary,
                    onLoadPrevious: binding.continuation.requestPrepend,
                    onLoadMore: binding.continuation.requestAppend,
                    onRefresh: binding.continuation.requestRefresh,
                    onVisibleRangeChange: binding.continuation.reportVisibleRange,
                    onVisibleWindowChange: binding.continuation.reportVisibleWindow,
                    onCaptureScrollAnchor: binding.continuation.captureScrollAnchor,
                    resolveScrollAnchor: binding.continuation.resolveScrollAnchor,
                  }
                : {}),
            }),
        },
        ...binding.items.map((item) => vnode(
          Fragment,
          { key: item.identity },
          ...binding.renderItem(item),
        )),
        ...(binding.boundary?.children ?? []),
      );
    },
    mount: (target, nodes) => {
      if (roots.has(target)) throw new Error("Preact DOM target is already mounted");
      const content = vnode(Fragment, null, ...nodes);
      const root = options.hydration
        ? rootFactory.hydrate?.(target, content) ?? (() => {
            throw new Error("Preact DOM root factory does not support hydration");
          })()
        : rootFactory.create(target);
      roots.set(target, root);
      if (!options.hydration) root.render(content);
    },
    update: (target, nodes) => {
      const root = roots.get(target);
      if (!root) throw new Error("Preact DOM target is not mounted");
      root.render(vnode(Fragment, null, ...nodes));
    },
    unmount: (target) => {
      const root = roots.get(target);
      if (!root) throw new Error("Preact DOM target is not mounted");
      roots.delete(target);
      root.unmount();
    },
  };
}

export class PreactDomCatalogError extends Error {
  constructor(readonly missing: readonly string[]) {
    super(`Preact DOM component catalog is missing: ${missing.join(", ")}`);
    this.name = "PreactDomCatalogError";
  }
}

export function assertPreactDomTemplateCatalog(
  package_: RendererTemplatePackage,
  catalog: PreactDomComponentCatalog = {},
): void {
  const available = new Set([...Object.keys(defaultCatalog), ...Object.keys(catalog)]);
  const required = new Set(package_.styleTemplate.entries.map((entry) => entry.component));
  const missing = [...required].filter((entry) => !available.has(entry));
  if (missing.length > 0) throw new PreactDomCatalogError(missing.sort());
}

export interface PreactDomTemplateMountOptions extends PreactDomRendererHostOptions {
  package_: RendererTemplatePackage;
  theme: UiTheme;
  mode: string;
}

function assertPreactDomTemplate(
  host: RendererHost<ComponentChild, PreactDomTarget>,
  options: PreactDomTemplateMountOptions,
): void {
  assertRendererTemplateCompatibility(options.package_, {
    rendererContract: rendererTemplateContractVersion,
    uiIr: rendererTemplateUiIrVersion,
    rendererPlan: rendererTemplatePlanVersion,
    platform: "dom",
    hostCapabilities: host.capabilities,
  });
  assertRendererTemplateTheme(options.package_, options.theme, options.mode);
  assertPreactDomTemplateCatalog(options.package_, options.catalog);
}

export function mountPreactDomRenderer(
  viewModel: PreactDomReactiveViewModel,
  planOptions: RendererPlanOptions,
  target: PreactDomTarget,
  commands: RendererCommandHandler,
  options: PreactDomTemplateMountOptions,
): ReactiveRendererInstance {
  const host = createPreactDomRendererHost(options);
  assertPreactDomTemplate(host, options);
  return mountReactiveRenderer(
    viewModel,
    planOptions,
    target,
    host,
    commands,
    options.package_.styleTemplate,
    { theme: options.theme, mode: options.mode },
  );
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record).sort().map((key) =>
    `${JSON.stringify(key)}:${canonicalJson(record[key])}`
  ).join(",")}}`;
}

function fingerprint(value: unknown): string {
  let hash = 0xcbf29ce484222325n;
  for (const character of canonicalJson(value)) {
    hash ^= BigInt(character.codePointAt(0) ?? 0);
    hash = BigInt.asUintN(64, hash * 0x100000001b3n);
  }
  return hash.toString(16).padStart(16, "0");
}

export interface PreactDomHydrationMetadata {
  schemaVersion: 1;
  surfaceId: string;
  revision: number;
  planFingerprint: string;
  templatePackage: { id: string; version: string };
  styleTemplateId: string;
  themeId: string;
  themeFingerprint: string;
  mode: string;
}

export class PreactDomHydrationError extends Error {
  constructor(readonly mismatches: readonly string[]) {
    super(`Preact DOM hydration metadata mismatch: ${mismatches.join(", ")}`);
    this.name = "PreactDomHydrationError";
  }
}

export function createPreactDomHydrationMetadata(
  plan: RendererPlan,
  options: Pick<PreactDomTemplateMountOptions, "package_" | "theme" | "mode">,
): PreactDomHydrationMetadata {
  return {
    schemaVersion: 1,
    surfaceId: plan.surfaceId,
    revision: plan.revision,
    planFingerprint: fingerprint(plan),
    templatePackage: { id: options.package_.id, version: options.package_.version },
    styleTemplateId: options.package_.styleTemplate.id,
    themeId: options.theme.id,
    themeFingerprint: fingerprint(options.theme),
    mode: options.mode,
  };
}

export function assertPreactDomHydrationMetadata(
  plan: RendererPlan,
  options: Pick<PreactDomTemplateMountOptions, "package_" | "theme" | "mode">,
  actual: PreactDomHydrationMetadata,
): void {
  const expected = createPreactDomHydrationMetadata(plan, options);
  const mismatches: string[] = [];
  if (actual.schemaVersion !== expected.schemaVersion) mismatches.push("schemaVersion");
  if (actual.surfaceId !== expected.surfaceId) mismatches.push("surfaceId");
  if (actual.revision !== expected.revision) mismatches.push("revision");
  if (actual.planFingerprint !== expected.planFingerprint) mismatches.push("planFingerprint");
  if (actual.templatePackage.id !== expected.templatePackage.id) mismatches.push("templatePackage.id");
  if (actual.templatePackage.version !== expected.templatePackage.version) mismatches.push("templatePackage.version");
  if (actual.styleTemplateId !== expected.styleTemplateId) mismatches.push("styleTemplateId");
  if (actual.themeId !== expected.themeId) mismatches.push("themeId");
  if (actual.themeFingerprint !== expected.themeFingerprint) mismatches.push("themeFingerprint");
  if (actual.mode !== expected.mode) mismatches.push("mode");
  if (mismatches.length > 0) throw new PreactDomHydrationError(mismatches);
}

export function serializePreactDomHydrationMetadata(
  metadata: PreactDomHydrationMetadata,
): string {
  return JSON.stringify(metadata)
    .replaceAll("<", "\\u003c")
    .replaceAll("\u2028", "\\u2028")
    .replaceAll("\u2029", "\\u2029");
}

export function parsePreactDomHydrationMetadata(input: unknown): PreactDomHydrationMetadata {
  let value: unknown;
  try {
    value = typeof input === "string" ? JSON.parse(input) as unknown : input;
  } catch {
    throw new PreactDomHydrationError(["document"]);
  }
  if (typeof value !== "object" || value === null) {
    throw new PreactDomHydrationError(["document"]);
  }
  const metadata = value as Partial<PreactDomHydrationMetadata>;
  const package_ = metadata.templatePackage;
  const valid = metadata.schemaVersion === 1 &&
    typeof metadata.surfaceId === "string" && metadata.surfaceId.length > 0 &&
    Number.isSafeInteger(metadata.revision) && (metadata.revision ?? -1) >= 0 &&
    typeof metadata.planFingerprint === "string" && metadata.planFingerprint.length > 0 &&
    typeof package_ === "object" && package_ !== null &&
    typeof package_.id === "string" && package_.id.length > 0 &&
    typeof package_.version === "string" && package_.version.length > 0 &&
    typeof metadata.styleTemplateId === "string" && metadata.styleTemplateId.length > 0 &&
    typeof metadata.themeId === "string" && metadata.themeId.length > 0 &&
    typeof metadata.themeFingerprint === "string" && metadata.themeFingerprint.length > 0 &&
    typeof metadata.mode === "string" && metadata.mode.length > 0;
  if (!valid) throw new PreactDomHydrationError(["document"]);
  return metadata as PreactDomHydrationMetadata;
}

export interface PreactDomServerRenderResult {
  html: string;
  plan: RendererPlan;
  hydration: PreactDomHydrationMetadata;
}

const ignoreServerCommand = () => undefined;

export function renderPreactDomPlanToString(
  plan: RendererPlan,
  options: PreactDomTemplateMountOptions,
): PreactDomServerRenderResult {
  let content: ComponentChild;
  const target = {};
  const rootFactory: PreactDomRootFactory = {
    create: () => ({
      render: (node) => { content = node; },
      unmount: () => { content = undefined; },
    }),
  };
  const host = createPreactDomRendererHost({ ...options, hydration: false, rootFactory });
  assertPreactDomTemplate(host, options);
  const instance = mountRenderer(
    plan,
    target,
    host,
    { dispatch: ignoreServerCommand, navigate: ignoreServerCommand },
    options.package_.styleTemplate,
    { theme: options.theme, mode: options.mode },
  );
  try {
    if (!isValidElement(content)) throw new Error("Preact DOM server render produced no root VNode");
    return {
      html: renderToString(content),
      plan: instance.plan,
      hydration: createPreactDomHydrationMetadata(instance.plan, options),
    };
  } finally {
    instance.unmount();
  }
}

export function renderPreactDomViewModelToString(
  viewModel: PreactDomReactiveViewModel,
  planOptions: RendererPlanOptions,
  options: PreactDomTemplateMountOptions,
): PreactDomServerRenderResult {
  return renderPreactDomPlanToString(
    createRendererPlan(viewModel.snapshot, planOptions),
    options,
  );
}

export interface PreactDomHydrationOptions extends PreactDomTemplateMountOptions {
  metadata: PreactDomHydrationMetadata;
}

export function hydratePreactDomRenderer(
  viewModel: PreactDomReactiveViewModel,
  planOptions: RendererPlanOptions,
  target: PreactDomTarget,
  commands: RendererCommandHandler,
  options: PreactDomHydrationOptions,
): ReactiveRendererInstance {
  const plan = createRendererPlan(viewModel.snapshot, planOptions);
  assertPreactDomHydrationMetadata(plan, options, options.metadata);
  return mountPreactDomRenderer(viewModel, planOptions, target, commands, {
    ...options,
    hydration: true,
    rootFactory: options.rootFactory ?? browserPreactDomHydrationRootFactory,
  });
}

export interface PreactDomConformanceTarget {
  node?: ComponentChild | undefined;
  phase: "empty" | "mounted" | "unmounted";
  renders: number;
  lifecycle: Array<"mount" | "update" | "unmount">;
}

function snapshotNode(node: ComponentChild): unknown {
  if (node === null || node === undefined || typeof node === "boolean") return node;
  if (typeof node === "string" || typeof node === "number" || typeof node === "bigint") {
    return node.toString();
  }
  if (Array.isArray(node)) return node.map(snapshotNode);
  if (!isValidElement(node)) return String(node);
  const component = node.type as { displayName?: string; name?: string };
  const type = node.type === Fragment
    ? "fragment"
    : typeof node.type === "string"
      ? node.type
      : component.displayName ?? component.name ?? "component";
  const props = Object.fromEntries(
    Object.entries(node.props)
      .filter(([name, value]) => name !== "children" && typeof value !== "function")
      .map(([name, value]) => [name, name === "style" ? value : snapshotNode(value)]),
  );
  return { type, props, children: snapshotNode(node.props.children) };
}

function controlHandlers(
  node: ComponentChild,
): Array<(event: PreactDomNavigationEvent) => unknown> {
  if (Array.isArray(node)) return node.flatMap(controlHandlers);
  if (!isValidElement(node)) return [];
  const props = node.props as Record<string, unknown>;
  const own = typeof props.onClick === "function"
    ? [props.onClick as (event: PreactDomNavigationEvent) => unknown]
    : [];
  return [...own, ...controlHandlers(props.children as ComponentChild)];
}

function collectionHandlers(
  node: ComponentChild,
  operation: "prepend" | "append" | "refresh",
): Array<() => unknown> {
  if (Array.isArray(node)) return node.flatMap((child) => collectionHandlers(child, operation));
  if (!isValidElement(node)) return [];
  const props = node.props as Record<string, unknown>;
  const property = operation === "prepend"
    ? props.onLoadPrevious
    : operation === "append" ? props.onLoadMore : props.onRefresh;
  const own = typeof property === "function" ? [property as () => unknown] : [];
  return [...own, ...collectionHandlers(props.children as ComponentChild, operation)];
}

export function createPreactDomRendererConformanceDriver(
  catalog: PreactDomComponentCatalog = {},
): RendererHostConformanceDriver<ComponentChild, PreactDomTarget> {
  const ConformanceCollection: PreactDomElementType = (props: Record<string, unknown>) =>
    vnode("div", props, props.children as ComponentChild);
  const rootFactory: PreactDomRootFactory = {
    create: (target) => {
      const state = target as PreactDomConformanceTarget;
      return {
        render: (node) => {
          state.node = node;
          state.renders += 1;
          state.lifecycle.push(state.phase === "empty" ? "mount" : "update");
          state.phase = "mounted";
        },
        unmount: () => {
          state.node = undefined;
          state.phase = "unmounted";
          state.lifecycle.push("unmount");
        },
      };
    },
  };
  return {
    host: createPreactDomRendererHost({
      catalog: { collection: ConformanceCollection, ...catalog },
      rootFactory,
    }),
    createTarget: () => ({
      phase: "empty",
      renders: 0,
      lifecycle: [],
    } satisfies PreactDomConformanceTarget),
    snapshot: (target) => {
      const state = target as PreactDomConformanceTarget;
      return {
        phase: state.phase,
        renders: state.renders,
        lifecycle: [...state.lifecycle],
        node: snapshotNode(state.node),
      };
    },
    invokeControl: async (target, index) => {
      const handler = controlHandlers((target as PreactDomConformanceTarget).node)[index];
      if (!handler) throw new Error(`Missing Preact DOM control ${index}`);
      return handler({ preventDefault: () => undefined });
    },
    invokeCollection: async (target, index, operation) => {
      const node = (target as PreactDomConformanceTarget).node;
      const handler = collectionHandlers(node, operation)[index];
      if (!handler) throw new Error(`Missing Preact DOM collection ${index}`);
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
