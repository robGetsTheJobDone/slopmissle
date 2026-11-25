import {
  Fragment,
  createElement,
  useEffect,
  useState,
  type ComponentType,
  type CSSProperties,
  type ElementType,
  type ReactElement,
  type ReactNode,
} from "react";
import {
  createRoot,
  hydrateRoot,
  type HydrationOptions,
  type Root,
} from "react-dom/client";
import { renderToString } from "react-dom/server";
import {
  createRendererPlan,
  mountRenderer,
  mountReactiveRenderer,
  currencyMinorUnitDigits,
  formFieldInitialText,
  parseMoneyInputToMinorUnits,
  type ReactiveRendererInstance,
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
  type RendererPlanOptions,
  type RendererPlan,
  type RendererCommand,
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
export { reactDomApplicationTarget } from "./application-target.js";

export type ReactDomComponentCatalog = Readonly<Record<string, ElementType>>;
export type ReactDomTarget = object;
export type ReactDomReactiveViewModel = Parameters<typeof mountReactiveRenderer>[0];

export interface ReactDomRoot {
  render(node: ReactNode): void;
  unmount(): void;
}

export interface ReactDomRootFactory {
  create(target: ReactDomTarget): ReactDomRoot;
  hydrate?(
    target: ReactDomTarget,
    node: ReactNode,
    options?: HydrationOptions,
  ): ReactDomRoot;
}

function isDomContainer(target: object): target is Element | DocumentFragment {
  const element = typeof Element === "undefined" ? undefined : Element;
  const fragment = typeof DocumentFragment === "undefined" ? undefined : DocumentFragment;
  return (element !== undefined && target instanceof element) ||
    (fragment !== undefined && target instanceof fragment);
}

function isDomHydrationContainer(target: object): target is Element | Document {
  const element = typeof Element === "undefined" ? undefined : Element;
  const document = typeof Document === "undefined" ? undefined : Document;
  return (element !== undefined && target instanceof element) ||
    (document !== undefined && target instanceof document);
}

export const browserReactDomRootFactory: ReactDomRootFactory = {
  create: (target) => {
    if (!isDomContainer(target)) {
      throw new Error("React DOM rendering requires an Element or DocumentFragment target");
    }
    const root: Root = createRoot(target);
    return {
      render: (node) => root.render(node),
      unmount: () => root.unmount(),
    };
  },
};

export const browserReactDomHydrationRootFactory: ReactDomRootFactory = {
  create: browserReactDomRootFactory.create,
  hydrate: (target, node, options) => {
    if (!isDomHydrationContainer(target)) {
      throw new Error("React DOM hydration requires an Element or Document target");
    }
    const root = hydrateRoot(target, node, options);
    return {
      render: (next) => root.render(next),
      unmount: () => root.unmount(),
    };
  },
};

export interface ReactDomNavigationBridge {
  href(command: Extract<RendererCommand, { kind: "navigation" }>): string;
  navigate(command: Extract<RendererCommand, { kind: "navigation" }>): unknown | Promise<unknown>;
  intercept?(
    event: ReactDomNavigationEvent,
    command: Extract<RendererCommand, { kind: "navigation" }>,
  ): boolean;
}

export interface ReactDomNavigationEvent {
  preventDefault(): void;
  defaultPrevented?: boolean | undefined;
  button?: number | undefined;
  metaKey?: boolean | undefined;
  ctrlKey?: boolean | undefined;
  shiftKey?: boolean | undefined;
  altKey?: boolean | undefined;
}

function shouldInterceptNavigation(event: ReactDomNavigationEvent): boolean {
  return event.defaultPrevented !== true &&
    (event.button === undefined || event.button === 0) &&
    !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

export function createReactDomCommandHandler(options: {
  dispatch(command: Extract<RendererCommand, { kind: "action" }>): unknown | Promise<unknown>;
  navigation: ReactDomNavigationBridge;
  setState?(command: Extract<RendererCommand, { kind: "state" }>): unknown;
}): RendererCommandHandler {
  return {
    dispatch: options.dispatch,
    navigate: (command) => options.navigation.navigate(command),
    ...(options.setState ? { setState: options.setState } : {}),
  };
}

const defaultCatalog: ReactDomComponentCatalog = {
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

function reactElement(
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

function cssVariableName(role: string): `--slopmissle-${string}` {
  return `--slopmissle-${role.replaceAll(".", "-").replaceAll(/[^a-zA-Z0-9-]/g, "-")}`;
}

function semanticStyle(semantics: RendererHostSemantics): CSSProperties {
  const categories = semantics.style.tokenCategories ?? {};
  return Object.fromEntries(
    Object.entries(semantics.style.tokenValues).map(([role, value]) => [
      cssVariableName(role),
      // Same rule as the theme stylesheet: spacing and radius are pixel
      // lengths. A bare number here would shadow the themed `12px` with an
      // invalid `12` for every rule that reads the variable.
      typeof value === "number" && (categories[role] === "spacing" || categories[role] === "radius")
        ? `${value}px`
        : String(value),
    ]),
  ) as CSSProperties;
}

function layoutStyle(layout: RendererLayout): CSSProperties {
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
    case "split": {
      const ratio = layout.ratio ?? 1;
      return {
        display: "grid",
        gridTemplateColumns: `${ratio}fr 1fr`,
      };
    }
    case "overlay":
      return { position: "relative" };
    case "scroll":
      return {
        overflowX: layout.axis === "vertical" ? "hidden" : "auto",
        overflowY: layout.axis === "horizontal" ? "hidden" : "auto",
      };
  }
}

/**
 * The inputs to the follow transform in the host mechanics stylesheet: which
 * axes track the pointer, how far the content leans, and how long it takes to
 * settle back once released.
 */
function gestureFollowStyle(semantics: RendererHostSemantics): CSSProperties {
  const follow = semantics.interaction.gesture?.follow;
  if (follow === undefined) return {};
  return {
    "--slopmissle-gesture-follow-x": follow.axes.includes("offsetX") ? 1 : 0,
    "--slopmissle-gesture-follow-y": follow.axes.includes("offsetY") ? 1 : 0,
    ...(follow.settleRole === undefined
      ? {}
      : { "--slopmissle-gesture-settle": `calc(var(${cssVariableName(follow.settleRole)}) * 1ms)` }),
  } as CSSProperties;
}

function accessibilityProps(
  semantics: RendererHostSemantics,
): Record<string, unknown> {
  const accessibility = semantics.accessibility;
  const role = accessibility.role === "text" || accessibility.role === "none"
    ? undefined
    : accessibility.role;
  return {
    ...(role === undefined ? {} : { role }),
    ...(accessibility.label === undefined
      ? {}
      : { "aria-label": accessibility.label }),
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
}

/**
 * Publishes the live drag sample on the gesture element so project styles can
 * follow the pointer: `--slopmissle-gesture-x` / `-y` in pixels, plus
 * `data-slopmissle-gesture-active` while a drag is in progress.
 */
function exposeGestureSample(
  element: GestureElement | undefined,
  sample: { offsetX: number; offsetY: number } | undefined,
): void {
  if (!element?.style) return;
  if (sample === undefined) {
    element.style.removeProperty("--slopmissle-gesture-x");
    element.style.removeProperty("--slopmissle-gesture-y");
    element.style.removeProperty("--slopmissle-gesture-dx");
    element.removeAttribute?.("data-slopmissle-gesture-active");
    return;
  }
  element.style.setProperty("--slopmissle-gesture-x", `${sample.offsetX}px`);
  element.style.setProperty("--slopmissle-gesture-y", `${sample.offsetY}px`);
  // Unitless, so a stylesheet can turn distance into an angle without
  // dividing one length by another.
  element.style.setProperty("--slopmissle-gesture-dx", String(sample.offsetX));
  element.setAttribute?.("data-slopmissle-gesture-active", "true");
}

interface GestureTracking {
  origin: { x: number; y: number; time: number } | undefined;
  lastSample: { offsetX: number; offsetY: number; velocityX: number; velocityY: number };
}

/**
 * Drag progress lives with the element, not with one render's closures: a
 * gesture that writes local state re-renders on every move, and the drag has
 * to survive that.
 */
const gestureTracking = new WeakMap<object, GestureTracking>();
const restingSample = { offsetX: 0, offsetY: 0, velocityX: 0, velocityY: 0 };

function semanticProps(semantics: RendererHostSemantics): Record<string, unknown> {
  const detached: GestureTracking = { origin: undefined, lastSample: restingSample };
  const trackingFor = (element: object | undefined): GestureTracking => {
    if (element === undefined) return detached;
    let tracking = gestureTracking.get(element);
    if (!tracking) {
      tracking = { origin: undefined, lastSample: restingSample };
      gestureTracking.set(element, tracking);
    }
    return tracking;
  };
  const follow = semantics.interaction.gesture?.follow;
  const gestureProps = semantics.gesture === undefined ? {} : {
    "data-slopmissle-gesture": semantics.gesture.kind,
    ...(follow === undefined ? {} : { "data-slopmissle-gesture-follow": follow.axes.join(" ") }),
    onPointerDown: (event: { clientX: number; clientY: number; timeStamp: number; currentTarget?: GestureElement & { setPointerCapture?(id: number): void }; pointerId?: number }) => {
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
      const dragged = tracking.origin !== undefined;
      tracking.origin = undefined;
      tracking.lastSample = restingSample;
      exposeGestureSample(event?.currentTarget, undefined);
      if (dragged && sample !== restingSample) semantics.gesture!.update(restingSample);
      return semantics.gesture!.release?.(sample);
    },
    onPointerCancel: (event?: { currentTarget?: GestureElement }) => {
      const tracking = trackingFor(event?.currentTarget);
      const dragged = tracking.origin !== undefined && tracking.lastSample !== restingSample;
      tracking.origin = undefined;
      tracking.lastSample = restingSample;
      exposeGestureSample(event?.currentTarget, undefined);
      if (dragged) semantics.gesture!.update(restingSample);
    },
  };
  return {
    ...(semantics.nodeId === undefined ? {} : { "data-slopmissle-id": semantics.nodeId }),
    ...(semantics.styleId === undefined ? {} : { "data-slopmissle-style-id": semantics.styleId }),
    "data-slopmissle-recipe": semantics.presentation.recipe,
    "data-slopmissle-variant": semantics.presentation.variant,
    "data-slopmissle-tone": semantics.presentation.tone,
    "data-slopmissle-emphasis": semantics.presentation.emphasis,
    "data-slopmissle-density": semantics.presentation.density,
    "data-slopmissle-template": semantics.style.templateId,
    "data-slopmissle-component": semantics.style.component,
    ...accessibilityProps(semantics),
    ...gestureProps,
    style: semanticStyle(semantics),
  };
}

export interface ReactDomRendererHostOptions {
  catalog?: ReactDomComponentCatalog | undefined;
  rootFactory?: ReactDomRootFactory | undefined;
  hydration?: boolean | undefined;
  hydrationOptions?: HydrationOptions | undefined;
  navigation?: ReactDomNavigationBridge | undefined;
  resolveAssetSource?: RendererAssetSourceResolver | undefined;
}

export function createReactDomRendererHost(
  options: ReactDomRendererHostOptions = {},
): RendererHost<ReactNode, ReactDomTarget> {
  const catalog = { ...defaultCatalog, ...options.catalog };
  const roots = new WeakMap<ReactDomTarget, ReactDomRoot>();
  const rootFactory = options.rootFactory ?? browserReactDomRootFactory;
  const component = (key: string, fallback: ElementType): ElementType =>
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
    return reactElement("img", {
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
    name: "react-dom",
    capabilities: [...uiCapabilitySchema.options],
    createContainer: (layout, children, semantics) => reactElement(
      component(semantics.style.component, "div"),
      {
        ...semanticProps(semantics),
        ...styleProperties(semantics, semantics.style.component),
        "data-slopmissle-layout": layout.kind,
        style: { ...semanticStyle(semantics), ...layoutStyle(layout), ...gestureFollowStyle(semantics) },
      },
      ...children,
    ),
    createText: (value, semantics) => reactElement(
      component(semantics.style.component, "span"),
      {
        ...semanticProps(semantics),
        ...styleProperties(semantics, semantics.style.component),
      },
      typeof value === "boolean" ? String(value) : value,
    ),
    createImage: (binding) => reactElement(ResolvedImage, { binding }),
    createAsset: (binding: RendererAssetBinding) => reactElement("img", {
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
      const fallback: ElementType = binding.command.kind === "navigation" ? "a" : "button";
      const selected = navigationControl
        ? fallback
        : custom
        ? options.catalog![binding.semantics.style.component]!
        : binding.semantics.style.component === "control"
          ? fallback
          : component(binding.semantics.style.component, fallback);
      const props: Record<string, unknown> = {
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
        onClick: (event: ReactDomNavigationEvent) => {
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
        // A link cannot be disabled natively, so every control says so in ARIA.
        ...(operable ? {} : { "aria-disabled": "true", ...(binding.command.kind === "navigation" ? {} : { disabled: true }) }),
      };
      return reactElement(
        selected,
        props,
        binding.label,
      );
    },
    createInput: (binding: RendererInputBinding) => {
      const boolean = binding.inputType === "boolean";
      const input = reactElement("input", {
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
        onChange: (event: { currentTarget: { value: string; checked: boolean } }) => {
          if (boolean) { void binding.change(event.currentTarget.checked); return; }
          const value = parsedInputValue(binding.inputType, event.currentTarget.value);
          if (value !== undefined) void binding.change(value);
        },
      });
      return binding.label === undefined
        ? input
        : reactElement("label", { "data-slopmissle-input-label": "" }, reactElement("span", null, binding.label), input);
    },
    createForm: (binding: RendererFormBinding) => {
      const formKey = binding.semantics.style.component;
      const FormComponent = component(formKey, "form");
      const LabelComponent = component("Label", "label");
      const InputComponent = component("Input", "input");
      const SelectComponent = component("Select", "select");
      const ButtonComponent = component("Button", "button");
      const TitleComponent = component("CardTitle", "h2");
      const fields = binding.fields.map((field) => reactElement(
        LabelComponent,
        // A new initial value remounts the field so its default shows.
        { key: `${field.name}:${String(field.initial ?? "")}`, "data-slopmissle-form-field": field.name },
        reactElement("span", null, field.input === "money" ? `${field.label} · ${field.currency}` : field.label),
        field.input === "upload"
          ? reactElement(InputComponent, {
              name: field.name,
              type: "file",
              required: field.required,
              accept: field.upload?.mediaTypes.join(","),
            })
          : field.input === "enum" || field.input === "lookup"
          ? reactElement(SelectComponent, { name: field.name, required: field.required, defaultValue: formFieldInitialText(field) },
              ...(field.placeholder === undefined ? [] : [reactElement("option", { key: "", value: "", disabled: field.required }, field.placeholder)]),
              ...(field.input === "lookup"
                ? (field.choices ?? []).map((choice) => reactElement("option", { key: choice.value, value: choice.value }, choice.label))
                : field.options.map((option) => reactElement("option", { key: option, value: option }, option))),
            )
          : reactElement(InputComponent, {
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
              ...(field.input === "money" ? { step: 1 / 10 ** currencyMinorUnitDigits(field.currency!), inputMode: "decimal" } : {}),
              ...(field.placeholder === undefined ? {} : { placeholder: field.placeholder }),
              ...(field.initial === undefined
                ? {}
                : field.input === "boolean"
                  ? { defaultChecked: field.initial === true }
                  : { defaultValue: formFieldInitialText(field, "local") }),
            }),
      ));
      return reactElement(
        FormComponent,
        {
          ...semanticProps(binding.semantics),
          ...styleProperties(binding.semantics, formKey),
          "data-slopmissle-form-id": binding.formId,
          "data-slopmissle-action-id": binding.actionId,
          onSubmit: (event: { preventDefault(): void; currentTarget: HTMLFormElement }) => {
            event.preventDefault();
            const form = event.currentTarget;
            const values = new FormData(form);
            void (async () => {
              const entries: Array<[string, unknown]> = [];
              for (const field of binding.fields) {
                if (field.input === "boolean") {
                  entries.push([field.name, values.has(field.name)]);
                  continue;
                }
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
                  const uploaded = await binding.upload(field.name, {
                    filename: (value as File).name,
                    contentType: value.type,
                    size: value.size,
                    bytes: value,
                  });
                  entries.push([field.name, uploaded.id]);
                  continue;
                }
                const text = String(value ?? "");
                // A field left empty on purpose sends null.
                if (!field.required && text.trim() === "") {
                  entries.push([field.name, null]);
                  continue;
                }
                entries.push([field.name, field.input === "integer"
                  ? Number(value)
                  : field.input === "money" && text
                    ? parseMoneyInputToMinorUnits(text, field.currency!)
                  : field.input === "datetime" && text
                    ? new Date(text).toISOString()
                    : text]);
              }
              await binding.submit(Object.fromEntries(entries));
              form.reset();
            })();
          },
        },
        ...(binding.title === undefined ? [] : [reactElement(TitleComponent, { key: "title" }, binding.title)]),
        ...fields,
        reactElement(ButtonComponent, { key: "submit", type: "submit" }, binding.submitLabel),
      );
    },
    createComponent: (binding: RendererComponentBinding<ReactNode>) => {
      const key = binding.semantics.style.component;
      const custom = options.catalog?.[key] !== undefined;
      const props: Record<string, unknown> = {
        ...semanticProps(binding.semantics),
        ...(custom ? binding.props : {}),
        ...styleProperties(binding.semantics, key),
        "data-slopmissle-component-id": binding.componentId,
        "data-slopmissle-instance-id": binding.instanceId,
        "data-slopmissle-variants": binding.variants.join(" "),
        ...(custom
          ? Object.fromEntries(binding.slots.map((slot) => [slot.name, slot.children]))
          : {}),
      };
      return reactElement(
        component(key, "div"),
        props,
        ...binding.children,
        ...binding.slots.flatMap((slot) => slot.children),
      );
    },
    createSlot: (_name, fallback, semantics) => reactElement(
      component(semantics.style.component, Fragment),
      component(semantics.style.component, Fragment) === Fragment
        ? null
        : semanticProps(semantics),
      ...fallback,
    ),
    createFragment: (identity, children, semantics) => reactElement(
      component(semantics.style.component, Fragment),
      component(semantics.style.component, Fragment) === Fragment
        ? { key: identity }
        : { key: identity, ...semanticProps(semantics) },
      ...children,
    ),
    createCollection: (binding: RendererCollectionBinding<ReactNode>) => {
      const key = binding.semantics.style.component;
      const custom = options.catalog?.[key] !== undefined;
      return reactElement(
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
        ...binding.items.map((item) => reactElement(
          Fragment,
          { key: item.identity },
          ...binding.renderItem(item),
        )),
        ...(binding.boundary?.children ?? []),
      );
    },
    mount: (target, nodes) => {
      if (roots.has(target)) throw new Error("React DOM target is already mounted");
      const content = reactElement(Fragment, null, ...nodes);
      const root = options.hydration
        ? rootFactory.hydrate?.(target, content, options.hydrationOptions) ?? (() => {
            throw new Error("React DOM root factory does not support hydration");
          })()
        : rootFactory.create(target);
      roots.set(target, root);
      if (!options.hydration) root.render(content);
    },
    update: (target, nodes) => {
      const root = roots.get(target);
      if (!root) throw new Error("React DOM target is not mounted");
      root.render(reactElement(Fragment, null, ...nodes));
    },
    unmount: (target) => {
      const root = roots.get(target);
      if (!root) throw new Error("React DOM target is not mounted");
      roots.delete(target);
      root.unmount();
    },
  };
}

export class ReactDomCatalogError extends Error {
  constructor(readonly missing: readonly string[]) {
    super(`React DOM component catalog is missing: ${missing.join(", ")}`);
    this.name = "ReactDomCatalogError";
  }
}

export function assertReactDomTemplateCatalog(
  package_: RendererTemplatePackage,
  catalog: ReactDomComponentCatalog = {},
): void {
  const available = new Set([...Object.keys(defaultCatalog), ...Object.keys(catalog)]);
  const required = new Set(package_.styleTemplate.entries.map((entry) => entry.component));
  const missing = [...required].filter((component) => !available.has(component));
  if (missing.length > 0) throw new ReactDomCatalogError(missing.sort());
}

export interface ReactDomTemplateMountOptions extends ReactDomRendererHostOptions {
  package_: RendererTemplatePackage;
  theme: UiTheme;
  mode: string;
}

function assertReactDomTemplate(
  host: RendererHost<ReactNode, ReactDomTarget>,
  options: ReactDomTemplateMountOptions,
): void {
  assertRendererTemplateCompatibility(options.package_, {
    rendererContract: rendererTemplateContractVersion,
    uiIr: rendererTemplateUiIrVersion,
    rendererPlan: rendererTemplatePlanVersion,
    platform: "dom",
    hostCapabilities: host.capabilities,
  });
  assertRendererTemplateTheme(options.package_, options.theme, options.mode);
  assertReactDomTemplateCatalog(options.package_, options.catalog);
}

export function mountReactDomRenderer(
  viewModel: ReactDomReactiveViewModel,
  planOptions: RendererPlanOptions,
  target: ReactDomTarget,
  commands: RendererCommandHandler,
  options: ReactDomTemplateMountOptions,
): ReactiveRendererInstance {
  const host = createReactDomRendererHost(options);
  assertReactDomTemplate(host, options);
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

export interface ReactDomHydrationMetadata {
  schemaVersion: 1;
  surfaceId: string;
  revision: number;
  planFingerprint: string;
  templatePackage: { id: string; version: string };
  styleTemplateId: string;
  themeId: string;
  themeFingerprint: string;
  mode: string;
  identifierPrefix: string;
}

export class ReactDomHydrationError extends Error {
  constructor(readonly mismatches: readonly string[]) {
    super(`React DOM hydration metadata mismatch: ${mismatches.join(", ")}`);
    this.name = "ReactDomHydrationError";
  }
}

export function createReactDomHydrationMetadata(
  plan: RendererPlan,
  options: Pick<
    ReactDomTemplateMountOptions,
    "package_" | "theme" | "mode" | "hydrationOptions"
  >,
): ReactDomHydrationMetadata {
  return {
    schemaVersion: 1,
    surfaceId: plan.surfaceId,
    revision: plan.revision,
    planFingerprint: fingerprint(plan),
    templatePackage: {
      id: options.package_.id,
      version: options.package_.version,
    },
    styleTemplateId: options.package_.styleTemplate.id,
    themeId: options.theme.id,
    themeFingerprint: fingerprint(options.theme),
    mode: options.mode,
    identifierPrefix: options.hydrationOptions?.identifierPrefix ?? "",
  };
}

export function assertReactDomHydrationMetadata(
  plan: RendererPlan,
  options: Pick<
    ReactDomTemplateMountOptions,
    "package_" | "theme" | "mode" | "hydrationOptions"
  >,
  actual: ReactDomHydrationMetadata,
): void {
  const expected = createReactDomHydrationMetadata(plan, options);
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
  if (actual.identifierPrefix !== expected.identifierPrefix) mismatches.push("identifierPrefix");
  if (mismatches.length > 0) throw new ReactDomHydrationError(mismatches);
}

export function serializeReactDomHydrationMetadata(
  metadata: ReactDomHydrationMetadata,
): string {
  return JSON.stringify(metadata)
    .replaceAll("<", "\\u003c")
    .replaceAll("\u2028", "\\u2028")
    .replaceAll("\u2029", "\\u2029");
}

export function parseReactDomHydrationMetadata(input: unknown): ReactDomHydrationMetadata {
  let value: unknown;
  try {
    value = typeof input === "string" ? JSON.parse(input) as unknown : input;
  } catch {
    throw new ReactDomHydrationError(["document"]);
  }
  if (typeof value !== "object" || value === null) {
    throw new ReactDomHydrationError(["document"]);
  }
  const metadata = value as Partial<ReactDomHydrationMetadata>;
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
    typeof metadata.mode === "string" && metadata.mode.length > 0 &&
    typeof metadata.identifierPrefix === "string";
  if (!valid) throw new ReactDomHydrationError(["document"]);
  return metadata as ReactDomHydrationMetadata;
}

export interface ReactDomServerRenderResult {
  html: string;
  plan: RendererPlan;
  hydration: ReactDomHydrationMetadata;
}

const ignoreServerCommand = () => undefined;

export function renderReactDomPlanToString(
  plan: RendererPlan,
  options: ReactDomTemplateMountOptions,
): ReactDomServerRenderResult {
  let content: ReactNode;
  const target = {};
  const rootFactory: ReactDomRootFactory = {
    create: () => ({
      render: (node) => { content = node; },
      unmount: () => { content = undefined; },
    }),
  };
  const host = createReactDomRendererHost({ ...options, hydration: false, rootFactory });
  assertReactDomTemplate(host, options);
  const instance = mountRenderer(
    plan,
    target,
    host,
    { dispatch: ignoreServerCommand, navigate: ignoreServerCommand },
    options.package_.styleTemplate,
    { theme: options.theme, mode: options.mode },
  );
  try {
    const identifierPrefix = options.hydrationOptions?.identifierPrefix;
    return {
      html: identifierPrefix === undefined
        ? renderToString(content)
        : renderToString(content, { identifierPrefix }),
      plan: instance.plan,
      hydration: createReactDomHydrationMetadata(instance.plan, options),
    };
  } finally {
    instance.unmount();
  }
}

export function renderReactDomViewModelToString(
  viewModel: ReactDomReactiveViewModel,
  planOptions: RendererPlanOptions,
  options: ReactDomTemplateMountOptions,
): ReactDomServerRenderResult {
  return renderReactDomPlanToString(
    createRendererPlan(viewModel.snapshot, planOptions),
    options,
  );
}

export interface ReactDomHydrationOptions extends ReactDomTemplateMountOptions {
  metadata: ReactDomHydrationMetadata;
}

export function hydrateReactDomRenderer(
  viewModel: ReactDomReactiveViewModel,
  planOptions: RendererPlanOptions,
  target: ReactDomTarget,
  commands: RendererCommandHandler,
  options: ReactDomHydrationOptions,
): ReactiveRendererInstance {
  const plan = createRendererPlan(viewModel.snapshot, planOptions);
  assertReactDomHydrationMetadata(plan, options, options.metadata);
  return mountReactDomRenderer(viewModel, planOptions, target, commands, {
    ...options,
    hydration: true,
    rootFactory: options.rootFactory ?? browserReactDomHydrationRootFactory,
  });
}

export interface ReactDomConformanceTarget {
  node?: ReactNode | undefined;
  phase: "empty" | "mounted" | "unmounted";
  renders: number;
  lifecycle: Array<"mount" | "update" | "unmount">;
}

function conformanceSnapshotNode(node: ReactNode): unknown {
  if (node === null || node === undefined || typeof node === "boolean") return node;
  if (typeof node === "string" || typeof node === "number") return node;
  if (Array.isArray(node)) return node.map(conformanceSnapshotNode);
  if (!isValidReactElement(node)) return String(node);
  const type = node.type === Fragment
    ? "fragment"
    : typeof node.type === "string"
      ? node.type
      : node.type.displayName ?? node.type.name ?? "component";
  const props = Object.fromEntries(
    Object.entries(node.props)
      .filter(([name, value]) => name !== "children" && typeof value !== "function")
      .map(([name, value]) => [
        name,
        name === "style" ? value : conformanceSnapshotNode(value as ReactNode),
      ]),
  );
  return {
    type,
    props,
    children: conformanceSnapshotNode(node.props.children as ReactNode),
  };
}

function isValidReactElement(
  node: ReactNode,
): node is ReactElement<Record<string, unknown>, ElementType> {
  return typeof node === "object" && node !== null &&
    "type" in node && "props" in node;
}

function reactControlHandlers(
  node: ReactNode,
): Array<(event: { preventDefault(): void }) => unknown> {
  if (Array.isArray(node)) return node.flatMap(reactControlHandlers);
  if (!isValidReactElement(node)) return [];
  const own = typeof node.props.onClick === "function"
    ? [node.props.onClick as (event: { preventDefault(): void }) => unknown]
    : [];
  return [
    ...own,
    ...reactControlHandlers(node.props.children as ReactNode),
  ];
}

function reactCollectionHandlers(
  node: ReactNode,
  operation: "prepend" | "append" | "refresh",
): Array<() => unknown> {
  if (Array.isArray(node)) return node.flatMap((child) =>
    reactCollectionHandlers(child, operation)
  );
  if (!isValidReactElement(node)) return [];
  const property = operation === "prepend"
    ? node.props.onLoadPrevious
    : operation === "append" ? node.props.onLoadMore : node.props.onRefresh;
  const own = typeof property === "function" ? [property as () => unknown] : [];
  return [...own, ...reactCollectionHandlers(node.props.children as ReactNode, operation)];
}

export function createReactDomRendererConformanceDriver(
  catalog: ReactDomComponentCatalog = {},
): RendererHostConformanceDriver<ReactNode, ReactDomTarget> {
  const ConformanceCollection: ComponentType<Record<string, unknown>> = (props) =>
    reactElement("div", props, props.children as ReactNode);
  const rootFactory: ReactDomRootFactory = {
    create: (target) => {
      const state = target as ReactDomConformanceTarget;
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
    host: createReactDomRendererHost({
      catalog: { collection: ConformanceCollection, ...catalog },
      rootFactory,
    }),
    createTarget: () => ({
      phase: "empty",
      renders: 0,
      lifecycle: [],
    } satisfies ReactDomConformanceTarget),
    snapshot: (target) => {
      const state = target as ReactDomConformanceTarget;
      return {
        phase: state.phase,
        renders: state.renders,
        lifecycle: [...state.lifecycle],
        node: conformanceSnapshotNode(state.node),
      };
    },
    invokeControl: async (target, index) => {
      const state = target as ReactDomConformanceTarget;
      const handler = reactControlHandlers(state.node)[index];
      if (!handler) throw new Error(`Missing React DOM control ${index}`);
      return handler({ preventDefault: () => undefined });
    },
    invokeCollection: async (target, index, operation) => {
      const state = target as ReactDomConformanceTarget;
      const handler = reactCollectionHandlers(state.node, operation)[index];
      if (!handler) throw new Error(`Missing React DOM collection ${index}`);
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
