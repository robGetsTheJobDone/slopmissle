import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { act, createElement } from "react";
import { JSDOM } from "jsdom";
import { act as rendererAct, create as createTestRenderer } from "react-test-renderer";
import { act as preactAct } from "preact/test-utils";
import {
  ReactDomHydrationError,
  assertReactDomHydrationMetadata,
  browserReactDomHydrationRootFactory,
  browserReactDomRootFactory,
  createReactDomRendererHost,
  createReactDomRendererConformanceDriver,
  createReactDomCommandHandler,
  createReactDomHydrationMetadata,
  parseReactDomHydrationMetadata,
  serializeReactDomHydrationMetadata,
} from "@slopmissle/react-dom";
import {
  PreactDomHydrationError,
  assertPreactDomHydrationMetadata,
  browserPreactDomHydrationRootFactory,
  browserPreactDomRootFactory,
  createPreactDomRendererHost,
  createPreactDomRendererConformanceDriver,
  createPreactDomCommandHandler,
  createPreactDomHydrationMetadata,
  parsePreactDomHydrationMetadata,
  serializePreactDomHydrationMetadata,
} from "@slopmissle/preact-dom";
import {
  ExpoCollectionVirtualizationError,
  ExpoResponsiveLayoutError,
  createExpoEnvironmentBridge,
  createExpoCommandHandler,
  createExpoMutableValueSource,
  createExpoRendererConformanceDriver,
  createExpoRendererHost,
  createExpoRendererRootComponent,
  createExpoRendererTarget,
  assertExpoTemplateCatalog,
  ExpoCatalogError,
  registerExpoRendererRoot,
  resolveExpoEnvironmentFrameStyle,
  resolveExpoResponsiveGrid,
  type ExpoNativePrimitives,
} from "@slopmissle/expo";
import { startReactDomApplication } from "../packages/react-dom/src/application-host.js";
import { reactDomApplicationTarget } from "../packages/react-dom/src/application-target.js";
import { expoApplicationTarget } from "../packages/expo/src/application-target.js";
import { emitReactDomSelectorMap } from "../packages/react-dom/src/application-selector-map.js";
import * as browserCrypto from "../packages/react-dom/src/node-crypto-browser.js";
import * as nativeCrypto from "../packages/expo/src/node-crypto-native.js";
import { manifest as generatedManifest, ui as generatedUi } from "../examples/private-club/generated/src/generated.js";

const hydration = {
  schemaVersion: 1 as const,
  surfaceId: "surface.home",
  revision: 2,
  planFingerprint: "abc",
  templatePackage: { id: "template.dom", version: "1.0.0" },
  styleTemplateId: "style.dom",
  themeId: "theme.app",
  themeFingerprint: "def",
  mode: "light",
};

describe("framework application target contributors", () => {
  it("emits the React DOM bootstrap, document, and package contract", () => {
    const target = reactDomApplicationTarget();
    const output = target.emit({} as never);
    expect(target).toMatchObject({
      id: "react-dom",
      role: "renderer",
      provides: ["renderer:dom", "renderer:react"],
      requires: ["template:react-dom", "client:application"],
      applicationHostCapabilities: ["identity"],
    });
    expect(target.uiCapabilities?.length).toBeGreaterThan(0);
    expect(output).toMatchObject({
      dependencies: { "@slopmissle/react-dom": "workspace:*", react: "^19.2.8", "react-dom": "^19.2.8" },
      devDependencies: { vite: "^7.3.6" },
      scripts: { build: "vite build" },
      bootstrap: { applicationHost: { module: "@slopmissle/react-dom/application-host", exportName: "startReactDomApplication" } },
    });
    expect(output.structuredFiles).toEqual(expect.arrayContaining([
      { kind: "document", path: "index.html", rootId: "root", module: "/src/application.generated.ts" },
      { kind: "module-reexport", path: "vite.config.ts", module: "@slopmissle/react-dom/vite-config", exportName: "default" },
    ]));
  });

  it("emits deterministic Expo metadata and installs image picking only when required", () => {
    const target = expoApplicationTarget();
    const context = (capabilities: string[], applicationName = "My Fancy App") => ({
      applicationName,
      ui: { capabilities },
    }) as never;
    const basic = target.emit(context([]));
    const upload = target.emit(context(["asset-upload"]));
    expect(target).toMatchObject({
      id: "expo-native",
      role: "renderer",
      provides: ["renderer:native", "renderer:react"],
      requires: ["template:expo-native", "client:application"],
      applicationHostCapabilities: ["identity"],
    });
    expect(basic.dependencies).not.toHaveProperty("expo-image-picker");
    expect(upload.dependencies).toHaveProperty("expo-image-picker", "~57.0.5");
    expect(basic).toMatchObject({
      scripts: { mobile: "expo start", "mobile:web": "expo start --web", "build:mobile:web": "expo export --platform web" },
      bootstrap: { applicationHost: { module: "@slopmissle/expo/application-host", exportName: "startExpoApplication" } },
    });
    expect(basic.structuredFiles).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "json", path: "app.json", value: { expo: expect.objectContaining({ name: "My Fancy App", slug: "my-fancy-app" }) } }),
      { kind: "import", path: "index.js", module: "./src/application.generated.js" },
      { kind: "commonjs-proxy", path: "metro.config.cjs", module: "@slopmissle/expo/metro-config" },
    ]));
    const fallback = target.emit(context([], "!!!"));
    expect((fallback.structuredFiles?.[0] as { value: { expo: { slug: string } } }).value.expo.slug).toBe("slopmissle");
  });
});

describe("DOM framework host contracts", () => {
  it("normalizes malformed and semantically invalid hydration documents", () => {
    expect(() => parseReactDomHydrationMetadata("{"))
      .toThrowError(ReactDomHydrationError);
    expect(() => parsePreactDomHydrationMetadata("{"))
      .toThrowError(PreactDomHydrationError);
    expect(() => parseReactDomHydrationMetadata(null)).toThrowError(ReactDomHydrationError);
    expect(() => parsePreactDomHydrationMetadata(null)).toThrowError(PreactDomHydrationError);
    expect(() => parsePreactDomHydrationMetadata({ ...hydration, revision: undefined })).toThrowError(PreactDomHydrationError);
    for (const invalid of [
      { ...hydration, surfaceId: "" },
      { ...hydration, revision: -1 },
      { ...hydration, revision: Number.MAX_SAFE_INTEGER + 1 },
      { ...hydration, planFingerprint: "" },
      { ...hydration, templatePackage: { id: "", version: "1" } },
      { ...hydration, mode: "" },
    ]) {
      expect(() => parseReactDomHydrationMetadata({ ...invalid, identifierPrefix: "app-" }))
        .toThrowError(ReactDomHydrationError);
      expect(() => parsePreactDomHydrationMetadata(invalid))
        .toThrowError(PreactDomHydrationError);
    }
  });

  it("round-trips hydration metadata and escapes script-breaking input", () => {
    const react = { ...hydration, identifierPrefix: "</script>\u2028" };
    const reactJson = serializeReactDomHydrationMetadata(react);
    expect(reactJson).not.toContain("<");
    expect(reactJson).not.toContain("\u2028");
    expect(parseReactDomHydrationMetadata(reactJson)).toEqual(react);
    const preactJson = serializePreactDomHydrationMetadata(hydration);
    expect(parsePreactDomHydrationMetadata(preactJson)).toEqual(hydration);
  });

  it("fingerprints plans deterministically and reports every hydration mismatch", () => {
    const plan = { surfaceId: "surface.home", revision: 2, nodes: [] } as never;
    const options = {
      package_: { id: "template.dom", version: "1.0.0", styleTemplate: { id: "style.dom" } },
      theme: { id: "theme.app", name: "App", modes: ["light"], tokens: [] },
      mode: "light",
      hydrationOptions: { identifierPrefix: "app-" },
    } as never;
    const react = createReactDomHydrationMetadata(plan, options);
    const preact = createPreactDomHydrationMetadata(plan, options);
    expect(react).toMatchObject({ ...hydration, planFingerprint: expect.any(String), themeFingerprint: expect.any(String), identifierPrefix: "app-" });
    expect(preact).toMatchObject({ ...hydration, planFingerprint: react.planFingerprint, themeFingerprint: react.themeFingerprint });
    expect(() => assertReactDomHydrationMetadata(plan, options, {
      ...react,
      schemaVersion: 2 as never,
      surfaceId: "other",
      revision: 3,
      planFingerprint: "wrong",
      templatePackage: { id: "other", version: "2" },
      styleTemplateId: "other",
      themeId: "other",
      themeFingerprint: "wrong",
      mode: "dark",
      identifierPrefix: "other",
    })).toThrowError(expect.objectContaining({ mismatches: [
      "schemaVersion", "surfaceId", "revision", "planFingerprint", "templatePackage.id",
      "templatePackage.version", "styleTemplateId", "themeId", "themeFingerprint", "mode", "identifierPrefix",
    ] }));
    expect(() => assertPreactDomHydrationMetadata(plan, options, { ...preact, mode: "dark" }))
      .toThrowError(expect.objectContaining({ mismatches: ["mode"] }));
    expect(() => assertPreactDomHydrationMetadata(plan, options, {
      ...preact,
      schemaVersion: 2 as never,
      surfaceId: "other",
      revision: 3,
      planFingerprint: "wrong",
      templatePackage: { id: "other", version: "2" },
      styleTemplateId: "other",
      themeId: "other",
      themeFingerprint: "wrong",
      mode: "dark",
    })).toThrowError(expect.objectContaining({ mismatches: [
      "schemaVersion", "surfaceId", "revision", "planFingerprint", "templatePackage.id",
      "templatePackage.version", "styleTemplateId", "themeId", "themeFingerprint", "mode",
    ] }));
  });

  it.each([
    ["React", browserReactDomRootFactory, browserReactDomHydrationRootFactory],
    ["Preact", browserPreactDomRootFactory, browserPreactDomHydrationRootFactory],
  ] as const)("rejects non-DOM %s render and hydration targets", (_name, renderFactory, hydrationFactory) => {
    expect(() => renderFactory.create({})).toThrow(/DOM/);
    expect(() => hydrationFactory.hydrate?.({}, null)).toThrow(/DOM/);
  });

  it("mounts, updates, hydrates, and unmounts real React and Preact DOM roots", async () => {
    const dom = new JSDOM("<!doctype html><div id='react'></div><div id='react-h'><span>server</span></div><div id='preact'></div><div id='preact-h'><span>server</span></div>");
    vi.stubGlobal("window", dom.window);
    vi.stubGlobal("document", dom.window.document);
    vi.stubGlobal("navigator", dom.window.navigator);
    vi.stubGlobal("Node", dom.window.Node);
    vi.stubGlobal("Element", dom.window.Element);
    vi.stubGlobal("Document", dom.window.Document);
    vi.stubGlobal("DocumentFragment", dom.window.DocumentFragment);
    vi.stubGlobal("HTMLElement", dom.window.HTMLElement);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const reactTarget = dom.window.document.getElementById("react")!;
    let reactRoot!: ReturnType<typeof browserReactDomRootFactory.create>;
    await act(async () => {
      reactRoot = browserReactDomRootFactory.create(reactTarget);
      reactRoot.render(createElement("span", null, "first"));
    });
    expect(reactTarget.textContent).toBe("first");
    await act(async () => reactRoot.render(createElement("span", null, "second")));
    await act(async () => reactRoot.unmount());
    expect(reactTarget.textContent).toBe("");
    const reactHydrationTarget = dom.window.document.getElementById("react-h")!;
    let reactHydration!: NonNullable<typeof browserReactDomHydrationRootFactory.hydrate> extends (...args: any[]) => infer T ? T : never;
    await act(async () => { reactHydration = browserReactDomHydrationRootFactory.hydrate!(reactHydrationTarget, createElement("span", null, "server")); });
    await act(async () => reactHydration.render(createElement("span", null, "updated")));
    await act(async () => reactHydration.unmount());

    const preactTarget = dom.window.document.getElementById("preact")!;
    const preactRoot = browserPreactDomRootFactory.create(preactTarget);
    preactRoot.render("first");
    expect(preactTarget.textContent).toBe("first");
    preactRoot.render("second");
    preactRoot.unmount();
    expect(preactTarget.textContent).toBe("");
    const preactHydrationTarget = dom.window.document.getElementById("preact-h")!;
    const preactHydration = browserPreactDomHydrationRootFactory.hydrate!(preactHydrationTarget, "server");
    preactHydration.render("updated");
    preactHydration.unmount();
    vi.unstubAllGlobals();
    dom.window.close();
  });

  it("runs real DOM image resolution effects for React and Preact", async () => {
    const dom = new JSDOM("<!doctype html><div id='react'></div><div id='preact'></div>");
    for (const [name, value] of Object.entries({
      window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
      Node: dom.window.Node, Element: dom.window.Element, Document: dom.window.Document,
      DocumentFragment: dom.window.DocumentFragment, HTMLElement: dom.window.HTMLElement,
      IS_REACT_ACT_ENVIRONMENT: true,
    })) vi.stubGlobal(name, value);
    const semantics = {
      presentation: { recipe: "image", variant: "default", tone: "neutral", emphasis: "regular", density: "comfortable", tokenRoles: [] },
      accessibility: { role: "image", live: "off", focus: "none", hidden: false }, interaction: { focusable: false, operable: false },
      style: { templateId: "template", component: "image", variant: "default", tokenBindings: {}, tokenValues: {}, properties: {} },
    };
    const binding = { source: "asset", alt: "Asset", fit: "cover", width: 120, height: 80, aspectRatio: 1.5, semantics };
    const react = createReactDomRendererHost({ resolveAssetSource: async () => ({ uri: "https://asset.test/react" }) });
    const reactTarget = dom.window.document.getElementById("react")!;
    await act(async () => { react.mount(reactTarget, [react.createImage(binding as never)]); });
    expect(reactTarget.querySelector("img")?.getAttribute("src")).toBe("https://asset.test/react");
    await act(async () => react.unmount(reactTarget));
    const directReact = createReactDomRendererHost();
    await act(async () => directReact.mount(reactTarget, [directReact.createImage({ ...binding, source: "/direct.png" } as never)]));
    expect(reactTarget.querySelector("img")).toMatchObject({ src: expect.stringContaining("/direct.png") });
    await act(async () => directReact.unmount(reactTarget));
    const rejectedReact = createReactDomRendererHost({ resolveAssetSource: async () => { throw new Error("missing"); } });
    await act(async () => rejectedReact.mount(reactTarget, [rejectedReact.createImage(binding as never)]));
    expect(reactTarget.querySelector("img")?.getAttribute("data-slopmissle-asset-state")).toBe("error");
    await act(async () => rejectedReact.unmount(reactTarget));
    const preact = createPreactDomRendererHost({ resolveAssetSource: async () => ({ uri: "https://asset.test/preact" }) });
    const preactTarget = dom.window.document.getElementById("preact")!;
    vi.useFakeTimers();
    await preactAct(async () => {
      preact.mount(preactTarget, [preact.createImage(binding as never)]);
      await vi.runAllTimersAsync();
    });
    await preactAct(async () => {
      await Promise.resolve();
      await vi.runAllTimersAsync();
    });
    expect(preactTarget.querySelector("img")?.getAttribute("data-slopmissle-asset-state")).toBe("ready");
    await preactAct(async () => preact.unmount(preactTarget));
    const directPreact = createPreactDomRendererHost();
    await preactAct(async () => { directPreact.mount(preactTarget, [directPreact.createImage({ ...binding, source: "/direct.png" } as never)]); await vi.runAllTimersAsync(); });
    expect(preactTarget.querySelector("img")?.getAttribute("data-slopmissle-asset-state")).toBe("ready");
    await preactAct(async () => directPreact.unmount(preactTarget));
    const rejectedPreact = createPreactDomRendererHost({ resolveAssetSource: async () => { throw new Error("missing"); } });
    await preactAct(async () => { rejectedPreact.mount(preactTarget, [rejectedPreact.createImage(binding as never)]); await vi.runAllTimersAsync(); });
    await preactAct(async () => { await Promise.resolve(); await vi.runAllTimersAsync(); });
    expect(preactTarget.querySelector("img")?.getAttribute("data-slopmissle-asset-state")).toBe("error");
    await preactAct(async () => rejectedPreact.unmount(preactTarget));
    vi.useRealTimers();
    vi.unstubAllGlobals();
    dom.window.close();
  });

  it.each([
    ["React", createReactDomRendererHost],
    ["Preact", createPreactDomRendererHost],
  ] as const)("enforces one %s root lifecycle per target", (_name, createHost) => {
    const render = vi.fn();
    const unmount = vi.fn();
    const create = vi.fn(() => ({ render, unmount }));
    const host = createHost({ rootFactory: { create } } as never);
    const target = {};
    host.mount(target, []);
    expect(create).toHaveBeenCalledTimes(1);
    expect(render).toHaveBeenCalledTimes(1);
    expect(() => host.mount(target, [])).toThrow(/already mounted/);
    host.update(target, []);
    expect(render).toHaveBeenCalledTimes(2);
    host.unmount(target);
    expect(unmount).toHaveBeenCalledOnce();
    expect(() => host.update(target, [])).toThrow(/not mounted/);
    expect(() => host.unmount(target)).toThrow(/not mounted/);
  });

  it.each([
    ["React", createReactDomRendererHost],
    ["Preact", createPreactDomRendererHost],
  ] as const)("requires a hydration-capable %s root factory", (_name, createHost) => {
    const host = createHost({ hydration: true, rootFactory: { create: vi.fn() } } as never);
    expect(() => host.mount({}, [])).toThrow(/does not support hydration/);
  });

  it("cancels late authentication work and tears down browser listeners exactly once", async () => {
    let resolveSession!: (value: unknown) => void;
    const session = new Promise<unknown>((resolve) => { resolveSession = resolve; });
    const unsubscribe = vi.fn(() => { throw new Error("unsubscribe failed"); });
    const addEventListener = vi.fn();
    const removeEventListener = vi.fn();
    const root = { replaceChildren: vi.fn(), append: vi.fn() };
    vi.stubGlobal("document", {
      title: "",
      documentElement: { dataset: {} },
      getElementById: (id: string) => id === "root" ? root : null,
    });
    vi.stubGlobal("addEventListener", addEventListener);
    vi.stubGlobal("removeEventListener", removeEventListener);
    const dispose = startReactDomApplication({
      manifest: generatedManifest as never,
      ui: generatedUi,
      componentCatalog: {},
      rendererTemplatePackage: {} as never,
      templateMode: "light",
      createApplicationClient: () => ({
        query: vi.fn(), action: vi.fn(), assetUrl: (source: string) => source,
        resolveAssetSource: async (source: string) => ({ uri: source }),
        uploadAsset: vi.fn(), subscribe: () => unsubscribe,
        authentication: {
          password: { signUp: vi.fn(), signIn: vi.fn() },
          session: () => session,
          signOut: vi.fn(),
        },
      }) as never,
    });
    expect(() => dispose()).toThrow("unsubscribe failed");
    dispose();
    resolveSession({ id: "late", roles: ["ClubMember"] });
    await session;
    await Promise.resolve();
    expect(unsubscribe).toHaveBeenCalledOnce();
    expect(root.replaceChildren).not.toHaveBeenCalled();
    expect(removeEventListener).toHaveBeenCalledWith("popstate", expect.any(Function));
    expect(removeEventListener).toHaveBeenCalledWith("pagehide", dispose);
    vi.unstubAllGlobals();
  });

  it("preflights the React root and generated authentication contract", () => {
    vi.stubGlobal("document", { getElementById: () => null });
    expect(() => startReactDomApplication({ ui: generatedUi } as never)).toThrow(/cannot find root/);
    const root = { replaceChildren: vi.fn(), append: vi.fn() };
    vi.stubGlobal("document", { title: "", documentElement: { dataset: {} }, getElementById: () => root });
    expect(() => startReactDomApplication({
      manifest: generatedManifest as never, ui: { ...generatedUi, themes: [] } as never,
      componentCatalog: {}, rendererTemplatePackage: {} as never, templateMode: "light",
      createApplicationClient: () => ({}) as never,
    })).toThrow(/theme|too_small/i);
    vi.stubGlobal("location", { pathname: "/" });
    vi.stubGlobal("history", { replaceState: vi.fn(), pushState: vi.fn() });
    vi.stubGlobal("addEventListener", vi.fn());
    vi.stubGlobal("removeEventListener", vi.fn());
    expect(() => startReactDomApplication({
      manifest: { ...generatedManifest, authentication: null, routes: [] } as never, ui: generatedUi,
      componentCatalog: {}, rendererTemplatePackage: {} as never, templateMode: "light",
      mountRenderer: vi.fn() as never,
      createApplicationClient: () => ({ authentication: {}, subscribe: vi.fn() }) as never,
    })).toThrow(/no generated application route/);
    expect(() => startReactDomApplication({
      manifest: { ...generatedManifest, authentication: { providers: [] } } as never,
      ui: generatedUi,
      componentCatalog: {}, rendererTemplatePackage: {} as never, templateMode: "light",
      createApplicationClient: () => ({}) as never,
    })).toThrow(/presentation copy and a supported provider/);
    vi.unstubAllGlobals();
  });

  it("starts, routes, invalidates, and disposes an unauthenticated React application", async () => {
    const root = { replaceChildren: vi.fn(), append: vi.fn() };
    const dataset: Record<string, string> = {};
    const replaceState = vi.fn();
    const pushState = vi.fn((_state, _title, path: string) => { location.pathname = path; });
    const location = { pathname: "/%E0%A4%A" };
    const listeners = new Map<string, Function>();
    vi.stubGlobal("document", { title: "", documentElement: { dataset }, getElementById: () => root });
    vi.stubGlobal("location", location);
    vi.stubGlobal("history", { replaceState, pushState });
    vi.stubGlobal("addEventListener", (name: string, listener: Function) => listeners.set(name, listener));
    vi.stubGlobal("removeEventListener", (name: string) => listeners.delete(name));
    let eventListener: ((event: { revision: number; invalidates: readonly string[] }) => void) | undefined;
    const unsubscribe = vi.fn();
    const mountRenderer = vi.fn((_model, _plan, _target, _commands, _options) => ({
      plan: {}, update: vi.fn(), updateTheme: vi.fn(), unmount: vi.fn(), dispose: vi.fn(),
    }));
    const parameterizedRoute = {
      name: "detail", path: "/detail/:id", surface: generatedManifest.routes[0]!.surface,
      label: "Detail", requiredCapability: null, tab: false, tabRoles: [],
    };
    const brokenRoute = {
      name: "broken", path: "/broken", surface: "MissingSurface",
      label: "Broken", requiredCapability: null, tab: false, tabRoles: [],
    };
    const manifest = {
      ...generatedManifest,
      authentication: null,
      startRoute: "unknown-start",
      routes: [...generatedManifest.routes, parameterizedRoute, brokenRoute],
      designSystem: { id: "design", defaultMode: "light" },
    } as never;
    const action = vi.fn(async () => ({ ok: true }));
    const query = vi.fn(async (_name: string, input: { limit: number; offset: number }) => ({
      items: [], pageInfo: { limit: input.limit, offset: input.offset, hasMore: false },
    }));
    const dispose = startReactDomApplication({
      manifest, ui: generatedUi, componentCatalog: {}, rendererTemplatePackage: {} as never,
      templateMode: "light", mountRenderer: mountRenderer as never,
      createApplicationClient: () => ({
        query, action, assetUrl: (source: string) => source,
        resolveAssetSource: async (source: string) => ({ uri: source }), uploadAsset: vi.fn(),
        subscribe: (listener: (event: { revision: number; invalidates: readonly string[] }) => void) => { eventListener = listener; return unsubscribe; },
        authentication: { password: { signUp: vi.fn(), signIn: vi.fn() }, session: vi.fn(), signOut: vi.fn() },
      }) as never,
    });
    expect(mountRenderer).toHaveBeenCalledOnce();
    expect(replaceState).toHaveBeenCalledOnce();
    expect(dataset).toMatchObject({ slopmissleDesignSystem: "design", slopmissleDesignMode: "light", slopmissleRoute: expect.any(String) });
    const commands = mountRenderer.mock.calls[0]![3] as any;
    const rendererOptions = mountRenderer.mock.calls[0]![4] as any;
    await Promise.resolve();
    expect(query).toHaveBeenCalledWith("ListMyMembershipApplications", expect.objectContaining({ limit: 10, offset: 0 }));
    expect(rendererOptions.navigation.href({ kind: "navigation", route: "detail", arguments: { id: "a/b" } })).toBe("/detail/a%2Fb");
    expect(() => rendererOptions.navigation.href({ kind: "navigation", route: "detail", arguments: {} })).toThrow(/requires id/);
    rendererOptions.navigation.navigate({ kind: "navigation", route: "detail", arguments: { id: 3 } });
    expect(pushState).toHaveBeenCalledWith({}, "", "/detail/3");
    await commands.dispatch({ kind: "action", actionId: "action", action: "Save", input: { value: 1 } });
    expect(action).toHaveBeenCalledWith("Save", { value: 1 });
    action.mockRejectedValueOnce(new Error("action failed"));
    await expect(commands.dispatch({ kind: "action", actionId: "action", action: "Fail", input: {} })).rejects.toThrow("action failed");
    const uploadSelection = { filename: "note.txt", contentType: "text/plain", size: 1, bytes: new Uint8Array([1]) };
    await commands.uploadAsset("asset", uploadSelection);
    expect(() => rendererOptions.navigation.navigate({ kind: "navigation", route: "missing", arguments: {} })).toThrow(/Unknown generated route/);
    expect(() => rendererOptions.navigation.navigate({ kind: "navigation", route: "broken", arguments: {} })).toThrow(/cannot resolve surface/);
    eventListener?.({ revision: 1, invalidates: ["ListMyMembershipApplications"] });
    await Promise.resolve();
    location.pathname = "/detail/3";
    listeners.get("popstate")?.();
    expect(mountRenderer).toHaveBeenCalledTimes(3);
    const disposedPopState = listeners.get("popstate");
    dispose();
    expect(unsubscribe).toHaveBeenCalledOnce();
    eventListener?.({ revision: 2, invalidates: ["ListClubEvents"] });
    disposedPopState?.();
    expect(() => rendererOptions.navigation.navigate({ kind: "navigation", route: "detail", arguments: { id: 4 } })).not.toThrow();
    vi.unstubAllGlobals();
  });

  it("loads every list a screen reads and offers each under its name", async () => {
    vi.stubGlobal("document", { title: "", documentElement: { dataset: {} }, getElementById: () => ({ replaceChildren: vi.fn(), append: vi.fn() }) });
    vi.stubGlobal("location", { pathname: "/" });
    vi.stubGlobal("history", { replaceState: vi.fn(), pushState: vi.fn() });
    vi.stubGlobal("addEventListener", vi.fn());
    vi.stubGlobal("removeEventListener", vi.fn());
    const route = generatedManifest.routes[0]!;
    const manifest = {
      ...generatedManifest,
      authentication: null,
      startRoute: route.name,
      routes: [{ ...route, path: "/" }],
      surfaceQueries: {
        [route.surface]: {
          query: "Primary", defaults: {}, pageSize: 10,
          additional: { picks: { query: "Choices", defaults: { kind: "all" }, pageSize: 5 } },
        },
      },
      designSystem: { id: "design", defaultMode: "light" },
    } as never;
    const query = vi.fn(async (_name: string, input: { limit: number; offset: number }) => ({
      items: [], pageInfo: { limit: input.limit, offset: input.offset, hasMore: false },
    }));
    const action = vi.fn(async () => ({}));
    let roots: Record<string, unknown> | undefined;
    const mountRenderer = vi.fn((model: any, ..._rest: any[]) => {
      roots = model;
      return { plan: {}, update: vi.fn(), updateTheme: vi.fn(), unmount: vi.fn(), dispose: vi.fn() };
    });
    const dispose = startReactDomApplication({
      manifest, ui: generatedUi, componentCatalog: {}, rendererTemplatePackage: {} as never,
      templateMode: "light", mountRenderer: mountRenderer as never,
      createApplicationClient: () => ({
        query, action, assetUrl: (source: string) => source,
        resolveAssetSource: async (source: string) => ({ uri: source }), uploadAsset: vi.fn(),
        subscribe: () => vi.fn(),
        authentication: { password: { signUp: vi.fn(), signIn: vi.fn() }, session: vi.fn(), signOut: vi.fn() },
      }) as never,
    });
    await vi.waitFor(() => expect(query).toHaveBeenCalledTimes(2));
    expect(roots).toBeDefined();
    expect(query).toHaveBeenCalledWith("Primary", { limit: 10, offset: 0 });
    expect(query).toHaveBeenCalledWith("Choices", { kind: "all", limit: 5, offset: 0 });
    // An action refreshes every list on the screen.
    query.mockClear();
    await (mountRenderer.mock.calls[0]![3] as any).dispatch({ kind: "action", actionId: "a", action: "Save", input: {} });
    await vi.waitFor(() => expect(query.mock.calls.map((call) => call[0]).sort()).toEqual(["Choices", "Primary"]));
    dispose();
    vi.unstubAllGlobals();
  });

  it("opens public routes signed out and asks for sign-in only on a protected one", async () => {
    let currentForm: any;
    const makeElement = (tag: string): any => ({
      tag, dataset: {}, style: {}, value: "",
      append(...children: any[]) { this.children = [...(this.children ?? []), ...children]; },
    });
    const root = {
      replaceChildren: vi.fn(),
      append: vi.fn((child: any) => { currentForm = child.children[0].children[0]; }),
    };
    const location = { pathname: "/" };
    const pushState = vi.fn((_state, _title, path: string) => { location.pathname = path; });
    vi.stubGlobal("document", { title: "", documentElement: { dataset: {} }, getElementById: () => root, createElement: makeElement });
    vi.stubGlobal("location", location);
    vi.stubGlobal("history", { replaceState: vi.fn(), pushState });
    vi.stubGlobal("addEventListener", vi.fn());
    vi.stubGlobal("removeEventListener", vi.fn());
    const [first, ...others] = generatedManifest.routes;
    const protectedRoute = others.find((route) => route.requiredCapability !== null)!;
    const manifest = {
      ...generatedManifest,
      surfaceQueries: {},
      startRoute: first!.name,
      routes: [{ ...first!, path: "/", requiredCapability: null, public: true }, ...others],
    } as never;
    const roles = Object.keys(generatedManifest.security.roleCapabilities);
    const signIn = vi.fn(async () => ({ principal: { id: "member", roles } }));
    const mountRenderer = vi.fn((..._arguments: any[]) => ({ plan: {}, update: vi.fn(), updateTheme: vi.fn(), unmount: vi.fn(), dispose: vi.fn() }));
    const dispose = startReactDomApplication({
      manifest, ui: generatedUi, componentCatalog: {}, rendererTemplatePackage: {} as never,
      templateMode: "light", mountRenderer: mountRenderer as never,
      createApplicationClient: () => ({
        query: vi.fn(), action: vi.fn(), assetUrl: (source: string) => source,
        resolveAssetSource: async (source: string) => ({ uri: source }), uploadAsset: vi.fn(),
        authentication: { password: { signUp: vi.fn(), signIn }, session: async () => null, signOut: vi.fn() },
      }) as never,
    });
    await Promise.resolve();
    await Promise.resolve();
    // Signed out, the public page mounts instead of the sign-in form.
    expect(mountRenderer).toHaveBeenCalledOnce();
    expect(root.append).not.toHaveBeenCalled();
    const rendererOptions = mountRenderer.mock.calls[0]![4] as any;
    rendererOptions.navigation.navigate({ kind: "navigation", route: protectedRoute.name, arguments: {} });
    expect(pushState).toHaveBeenLastCalledWith({}, "", protectedRoute.path);
    expect(currentForm.dataset.slopmissleAuthentication).toBe("sign-in");
    expect(mountRenderer).toHaveBeenCalledOnce();
    currentForm.onsubmit({ preventDefault: vi.fn() });
    await Promise.resolve();
    await Promise.resolve();
    // Signing in lands on the page that asked for it.
    expect(signIn).toHaveBeenCalledOnce();
    expect(mountRenderer).toHaveBeenCalledTimes(2);
    expect(mountRenderer.mock.calls[1]![1]).toMatchObject({ surfaceName: protectedRoute.surface });
    dispose();
    vi.unstubAllGlobals();
  });

  it("renders generated password authentication and mounts after sign-in", async () => {
    let currentShell: any;
    let currentForm: any;
    const makeElement = (tag: string): any => ({
      tag, dataset: {}, style: {}, value: tag === "input" ? "member@example.test" : "",
      append(...children: any[]) { this.children = [...(this.children ?? []), ...children]; },
    });
    const root = {
      replaceChildren: vi.fn(),
      // The host wraps the form in a shell and a card; the test follows it down.
      append: vi.fn((child: any) => { currentShell = child; currentForm = child.children[0].children[0]; }),
    };
    const dataset: Record<string, string> = {};
    vi.stubGlobal("document", {
      title: "", documentElement: { dataset }, getElementById: () => root,
      createElement: makeElement,
    });
    vi.stubGlobal("location", { pathname: "/" });
    vi.stubGlobal("history", { replaceState: vi.fn(), pushState: vi.fn() });
    vi.stubGlobal("addEventListener", vi.fn());
    vi.stubGlobal("removeEventListener", vi.fn());
    const signIn = vi.fn(async () => ({ principal: { id: "member", roles: ["ClubApplicant", "UnknownRole"] } }));
    const signUp = vi.fn(async () => ({ verificationRequired: true as const }));
    const mountRenderer = vi.fn((..._arguments: any[]) => ({ plan: {}, update: vi.fn(), updateTheme: vi.fn(), unmount: vi.fn(), dispose: vi.fn() }));
    const dispose = startReactDomApplication({
      manifest: { ...generatedManifest, surfaceQueries: {} } as never,
      ui: generatedUi, componentCatalog: {}, rendererTemplatePackage: {} as never,
      templateMode: "light", mountRenderer: mountRenderer as never,
      createApplicationClient: () => ({
        query: vi.fn(), action: vi.fn(), assetUrl: (source: string) => source,
        resolveAssetSource: async (source: string) => ({ uri: source }), uploadAsset: vi.fn(),
        authentication: {
          password: { signUp, signIn }, session: async () => null, signOut: vi.fn(),
        },
      }) as never,
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(currentForm.dataset.slopmissleAuthentication).toBe("sign-in");
    expect(currentShell.className).toBe("slopmissle-auth-shell");
    expect(currentShell.children[0].className).toBe("slopmissle-auth-card");
    expect(currentForm.className).toBe("slopmissle-auth-form");
    expect(currentForm.children.filter((child: any) => child.tag === "button").map((child: any) => child.className))
      .toEqual(["slopmissle-auth-button", "slopmissle-auth-button secondary"]);
    const initialToggle = currentForm.children.find((child: any) => child.tag === "button" && child.type === "button");
    initialToggle.onclick();
    expect(currentForm.dataset.slopmissleAuthentication).toBe("sign-up");
    let inputs = currentForm.children.filter((child: any) => child.tag === "input");
    inputs[0].value = "member@example.test";
    inputs[1].value = "secret";
    currentForm.onsubmit({ preventDefault: vi.fn() });
    await Promise.resolve();
    await Promise.resolve();
    expect(signUp).toHaveBeenCalledOnce();
    expect(currentForm.dataset.slopmissleAuthentication).toBe("sign-in");
    inputs = currentForm.children.filter((child: any) => child.tag === "input");
    inputs[0].value = "member@example.test";
    inputs[1].value = "secret";
    currentForm.onsubmit({ preventDefault: vi.fn() });
    await Promise.resolve();
    await Promise.resolve();
    expect(signIn).toHaveBeenCalled();
    expect(mountRenderer).toHaveBeenCalledOnce();
    const rendererOptions = mountRenderer.mock.calls[0]![4] as any;
    expect(() => rendererOptions.navigation.navigate({ kind: "navigation", route: "applications", arguments: {} }))
      .toThrow(/Unknown generated route/);
    dispose();

    const authenticatedDispose = startReactDomApplication({
      manifest: { ...generatedManifest, surfaceQueries: {} } as never,
      ui: generatedUi, componentCatalog: {}, rendererTemplatePackage: {} as never,
      templateMode: "light", mountRenderer: mountRenderer as never,
      createApplicationClient: () => ({
        query: vi.fn(), action: vi.fn(), assetUrl: (source: string) => source,
        resolveAssetSource: async (source: string) => ({ uri: source }), uploadAsset: vi.fn(),
        authentication: {
          password: { signUp, signIn }, session: async () => ({ id: "member", roles: ["ClubApplicant"] }), signOut: vi.fn(),
        },
      }) as never,
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(mountRenderer).toHaveBeenCalledTimes(2);
    authenticatedDispose();
    for (const sessionFailure of [new Error("session error"), "session offline"]) {
      const failedSessionDispose = startReactDomApplication({
        manifest: { ...generatedManifest, surfaceQueries: {} } as never,
        ui: generatedUi, componentCatalog: {}, rendererTemplatePackage: {} as never,
        templateMode: "light", mountRenderer: mountRenderer as never,
        createApplicationClient: () => ({
          query: vi.fn(), action: vi.fn(), assetUrl: (source: string) => source,
          resolveAssetSource: async (source: string) => ({ uri: source }), uploadAsset: vi.fn(),
          authentication: {
            password: { signUp, signIn }, session: async () => { throw sessionFailure; }, signOut: vi.fn(),
          },
        }) as never,
      });
      await Promise.resolve();
      await Promise.resolve();
      expect(currentForm.dataset.slopmissleAuthentication).toBe("sign-in");
      failedSessionDispose();
    }
    let resolveLateSignIn!: (value: { principal: { id: string; roles: string[] } }) => void;
    const lateSignIn = new Promise<{ principal: { id: string; roles: string[] } }>((resolve) => { resolveLateSignIn = resolve; });
    const lateDispose = startReactDomApplication({
      manifest: { ...generatedManifest, surfaceQueries: {} } as never,
      ui: generatedUi, componentCatalog: {}, rendererTemplatePackage: {} as never,
      templateMode: "light", mountRenderer: mountRenderer as never,
      createApplicationClient: () => ({
        query: vi.fn(), action: vi.fn(), assetUrl: (source: string) => source,
        resolveAssetSource: async (source: string) => ({ uri: source }), uploadAsset: vi.fn(),
        authentication: {
          password: { signUp, signIn: () => lateSignIn }, session: async () => null, signOut: vi.fn(),
        },
      }) as never,
    });
    await Promise.resolve();
    await Promise.resolve();
    inputs = currentForm.children.filter((child: any) => child.tag === "input");
    inputs[0].value = "late@example.test";
    inputs[1].value = "secret";
    currentForm.onsubmit({ preventDefault: vi.fn() });
    lateDispose();
    resolveLateSignIn({ principal: { id: "late", roles: ["ClubApplicant"] } });
    await lateSignIn;
    await Promise.resolve();
    vi.unstubAllGlobals();
  });

  it("emits deterministic authored, graph, repeated, component, form, and boundary selectors", () => {
    const context = { applicationName: "AlderClub", ui: generatedUi } as never;
    const first = emitReactDomSelectorMap(context);
    expect(emitReactDomSelectorMap(context)).toBe(first);
    expect(first).toContain("CSS identity map for AlderClub");
    expect(first).toContain("AUTHORED SELECTORS");
    expect(first).toContain("GRAPH BINDINGS");
    expect(first).toContain("DEBUGGING APPENDIX");
    expect(first).toMatch(/data-slopmissle-(style-id|action-id|form-id|component-id|route)/);
    expect(first).toContain('data-slopmissle-id^=');

    const semantics = {
      presentation: { recipe: "text", variant: "body", tone: "neutral", emphasis: "regular", density: "comfortable", tokenRoles: [] },
      accessibility: { role: "text", live: "off", focus: "none", hidden: false },
    };
    const text = { kind: "text", value: "value", ...semantics };
    const slot = { kind: "slot", name: "aside", fallback: [text], ...semantics };
    const component = { kind: "component", componentId: "card", component: "Card", instanceId: "card.one", props: [], variants: [], children: [text], slots: [{ name: "aside", children: [slot] }], ...semantics };
    const conditional = { kind: "conditional", branches: [[component]], ...semantics };
    const nestedRepeat = { kind: "repeat", item: "nested", collection: "nestedRows", body: [text], ...semantics };
    const repeat = { kind: "repeat", item: "row", collection: "rows", body: [conditional, nestedRepeat], boundaries: { loading: [text], empty: [text], error: [text] }, ...semantics };
    const synthetic = emitReactDomSelectorMap({ applicationName: "Synthetic", ui: { surfaces: [{ id: "surface.synthetic", nodes: [{ kind: "container", layout: { kind: "flex", direction: "vertical" }, children: [repeat, slot], ...semantics }] }] } } as never);
    expect(synthetic).toContain("slot.aside");
    expect(synthetic).toContain("nested repeated descendants");
  });

  it("exposes secure UUID/random byte shims and rejects unsupported Node crypto", () => {
    expect(browserCrypto.randomUUID()).toMatch(/^[0-9a-f-]{36}$/i);
    expect(browserCrypto.randomBytes(12)).toHaveLength(12);
    expect(nativeCrypto.randomUUID()).toMatch(/^[0-9a-f-]{36}$/i);
    for (const unsupported of [
      browserCrypto.createHash, browserCrypto.createHmac, browserCrypto.timingSafeEqual,
      nativeCrypto.createHash, nativeCrypto.createHmac, nativeCrypto.timingSafeEqual,
    ]) expect(unsupported).toThrow(/unavailable/);
    const crypto = globalThis.crypto;
    vi.stubGlobal("crypto", {});
    expect(nativeCrypto.randomUUID).toThrow(/does not provide/);
    vi.stubGlobal("crypto", crypto);
  });

  it.each([
    ["React", createReactDomRendererHost],
    ["Preact", createPreactDomRendererHost],
  ] as const)("renders and wires every core %s host primitive", async (_name, createHost) => {
    const invoke = vi.fn();
    const navigate = vi.fn();
    const host = createHost({
      navigation: { href: () => "/next", navigate, intercept: () => true },
      catalog: { Custom: "article" },
    } as never) as any;
    const semantics = (component = "text") => ({
      nodeId: "node", styleId: "style", presentation: { recipe: "text", variant: "body", tone: "neutral", emphasis: "regular", density: "comfortable", tokenRoles: ["color.text"] },
      accessibility: { role: "button", label: "Label", description: "Description", live: "polite", focus: "auto", hidden: true },
      interaction: { focusable: true, operable: true },
      style: { templateId: "template", component, variant: "body", tokenBindings: {}, tokenValues: { "color.text": "red" }, properties: { title: "custom" } },
    });
    for (const layout of [
      { kind: "flex", direction: "vertical", gap: 2, padding: 3, alignment: "center" },
      { kind: "flex", direction: "horizontal" },
      { kind: "grid", columns: 2, gap: 4 }, { kind: "split", ratio: 2 },
      { kind: "grid", columns: 1 }, { kind: "split" },
      { kind: "overlay" }, { kind: "scroll", axis: "both" },
      { kind: "scroll", axis: "vertical" }, { kind: "scroll", axis: "horizontal" },
    ]) expect(host.createContainer(layout, ["child"], semantics("container"))).toBeTruthy();
    expect(host.createText(true, semantics()).props.children).toBe("true");
    const minimalSemantics = {
      ...semantics(), styleId: undefined,
      accessibility: { role: "text", live: "off", focus: "none", hidden: false },
      interaction: { focusable: false, operable: false },
      style: { ...semantics().style, properties: {}, tokenValues: {} },
    };
    expect(host.createText("minimal", minimalSemantics).props.children).toBe("minimal");
    expect(host.createAsset({ assetId: "asset", assetKind: "logo", source: "/logo.svg", alt: "Logo", semantics: semantics("image") }).props.src).toBe("/logo.svg");

    const action = host.createControl({ label: "Act", command: { kind: "action", actionId: "action", action: "Act", input: {} }, invoke, semantics: semantics("control") });
    action.props.onClick({ preventDefault: vi.fn() });
    const navigation = host.createControl({ label: "Next", command: { kind: "navigation", route: "next", arguments: {} }, invoke, semantics: semantics("control") });
    const preventDefault = vi.fn();
    navigation.props.onClick({ preventDefault, button: 0 });
    navigation.props.onClick({ preventDefault, button: 1 });
    navigation.props.onClick({ preventDefault, metaKey: true });
    expect(navigation.props.href).toBe("/next");
    expect(preventDefault).toHaveBeenCalledTimes(3);
    expect(invoke).toHaveBeenCalledTimes(4);
    const defaultHost = createHost({} as never) as any;
    const defaultNavigation = defaultHost.createControl({ label: "Default", command: { kind: "navigation", route: "default", arguments: {} }, invoke, semantics: minimalSemantics });
    expect(defaultNavigation.props.href).toBe("#");
    defaultNavigation.props.onClick({ preventDefault: vi.fn(), button: 0 });
    defaultNavigation.props.onClick({ preventDefault: vi.fn(), button: 1 });
    defaultNavigation.props.onClick({ preventDefault: vi.fn(), ctrlKey: true });
    defaultNavigation.props.onClick({ preventDefault: vi.fn(), shiftKey: true });
    defaultNavigation.props.onClick({ preventDefault: vi.fn(), altKey: true });
    const collectionControl = host.createControl({ label: "More", command: { kind: "collection", collectionId: "items", operation: "append" }, invoke, semantics: semantics("Custom") });
    collectionControl.props.onClick({ preventDefault: vi.fn() });
    const fallbackControl = host.createControl({ label: "Fallback", command: { kind: "action", actionId: "fallback", action: "Fallback", input: {} }, invoke, semantics: semantics("UnregisteredControl") });
    fallbackControl.props.onClick({ preventDefault: vi.fn() });

    const custom = host.createComponent({ instanceId: "i", componentId: "c", props: { value: 1 }, slots: [{ name: "aside", children: ["slot"] }], children: ["child"], variants: ["primary"], semantics: semantics("Custom") });
    expect(custom.props).toMatchObject({ value: 1, aside: ["slot"], "data-slopmissle-variants": "primary" });
    expect(host.createSlot("slot", ["fallback"], semantics("slot"))).toBeTruthy();
    expect(host.createSlot("custom-slot", ["fallback"], semantics("Custom")).props["data-slopmissle-id"]).toBe("node");
    expect(host.createFragment("fragment", ["child"], semantics("Custom")).props["data-slopmissle-id"]).toBe("node");

    const submit = vi.fn(async () => undefined);
    const upload = vi.fn(async () => ({ id: "uploaded" }));
    const fields = [
      { name: "text", label: "Text", input: "text", required: true, placeholder: "Enter", options: [] },
      { name: "integer", label: "Integer", input: "integer", required: false, options: [] },
      { name: "money", label: "Money", input: "money", required: true, currency: "USD", options: [] },
      { name: "boolean", label: "Boolean", input: "boolean", required: false, options: [] },
      { name: "enum", label: "Enum", input: "enum", required: true, placeholder: "Choose", options: ["a"] },
      { name: "lookup", label: "Lookup", input: "lookup", required: false, options: [], choices: [{ value: "1", label: "One", searchText: "one" }] },
      { name: "upload", label: "Upload", input: "upload", required: true, options: [], upload: { assetId: "asset", asset: "Asset", mediaTypes: ["text/plain"], maximumBytes: 100 } },
      { name: "date", label: "Date", input: "date", required: false, options: [] },
      { name: "time", label: "Time", input: "time", required: false, options: [] },
      { name: "datetime", label: "Datetime", input: "datetime", required: false, options: [] },
    ];
    const form = host.createForm({ formId: "form", title: "Title", actionId: "action", action: "Save", fields, submitLabel: "Save", submit, upload, semantics: semantics("form") });
    expect(form.props["data-slopmissle-form-id"]).toBe("form");
    const file = Object.assign(new Blob(["ok"], { type: "text/plain" }), { name: "ok.txt" });
    const values = new Map<string, unknown>([
      ["text", "value"], ["integer", "3"], ["money", "1.25"], ["enum", "a"], ["lookup", "1"],
      ["upload", file], ["date", "2026-08-09"], ["time", "12:30"], ["datetime", "2026-08-09T12:30"],
    ]);
    const OriginalFormData = globalThis.FormData;
    vi.stubGlobal("FormData", class { has(name: string) { return values.has(name); } get(name: string) { return values.get(name) ?? null; } });
    const reset = vi.fn();
    form.props.onSubmit({ preventDefault: vi.fn(), currentTarget: { reset } });
    await Promise.resolve();
    await Promise.resolve();
    expect(upload).toHaveBeenCalledOnce();
    expect(submit).toHaveBeenCalledWith(expect.objectContaining({ integer: 3, money: 125, boolean: false, upload: "uploaded" }));
    expect(reset).toHaveBeenCalledOnce();
    vi.stubGlobal("FormData", OriginalFormData);

    const optionalSubmit = vi.fn(async () => undefined);
    const optionalForm = host.createForm({
      formId: "optional", actionId: "optional-action", action: "Save", submitLabel: "Save",
      fields: [{ name: "attachment", label: "Attachment", input: "upload", required: false, options: [], upload: { assetId: "asset", asset: "Asset", mediaTypes: ["text/plain"], maximumBytes: 100 } }],
      submit: optionalSubmit, upload, semantics: semantics("form"),
    });
    vi.stubGlobal("FormData", class { has() { return false; } get() { return null; } });
    optionalForm.props.onSubmit({ preventDefault: vi.fn(), currentTarget: { reset: vi.fn() } });
    await Promise.resolve();
    await Promise.resolve();
    expect(optionalSubmit).toHaveBeenCalledWith({ attachment: null });
    vi.stubGlobal("FormData", OriginalFormData);

    const continuation = {
      collectionId: "items", loaded: true, phase: "idle", hasMore: true, hasPrevious: true,
      requestPrepend: vi.fn(), requestAppend: vi.fn(), requestRefresh: vi.fn(), reportVisibleRange: vi.fn(), reportVisibleWindow: vi.fn(), captureScrollAnchor: vi.fn(), resolveScrollAnchor: vi.fn(),
      freshness: { connectivity: "offline", stale: true },
      optimism: { pending: 1, replaying: true, queueMode: "partitioned", failureKind: "retryable", nextRetryAt: 1, deadLetters: 2, blockedPartitions: 3, inFlightPartitions: 4, admissionAvailable: 5, saturatedPartitions: 6, rejectedAdmissions: 7 },
    };
    const collection = host.createCollection({ identity: "items", items: [{ identity: "one" }], renderItem: () => ["one"], continuation, boundary: { kind: "loading", children: ["loading"] }, semantics: semantics("Custom") });
    expect(collection.props).toMatchObject({
      "data-slopmissle-collection-id": "items", "data-slopmissle-collection-phase": "idle",
      "data-slopmissle-collection-connectivity": "offline", "data-slopmissle-collection-pending-mutations": "1",
      onLoadMore: continuation.requestAppend,
    });
    const plainCollection = host.createCollection({
      identity: "plain", items: [], renderItem: () => [], semantics: semantics("collection"),
    });
    expect(plainCollection.props["data-slopmissle-collection-id"]).toBe("plain");
    const minimalContinuation = host.createCollection({
      identity: "minimal", items: [], renderItem: () => [], semantics: semantics("collection"),
      continuation: {
        collectionId: "minimal", loaded: false, phase: "loading", hasMore: false,
        requestPrepend: vi.fn(), requestAppend: vi.fn(), requestRefresh: vi.fn(),
        reportVisibleRange: vi.fn(), reportVisibleWindow: vi.fn(), captureScrollAnchor: vi.fn(), resolveScrollAnchor: vi.fn(),
        optimism: { pending: 0, replaying: false },
      },
    });
    expect(minimalContinuation.props).toMatchObject({
      "data-slopmissle-collection-has-previous": "false", "data-slopmissle-collection-pending-mutations": "0",
    });
  });

  it.each([
    ["React", createReactDomRendererConformanceDriver],
    ["Preact", createPreactDomRendererConformanceDriver],
  ] as const)("drives %s conformance controls, collection operations, snapshots, and failures", async (_name, createDriver) => {
    const driver = createDriver() as any;
    const target = driver.createTarget();
    const invoke = vi.fn();
    const prepend = vi.fn();
    const append = vi.fn();
    const refresh = vi.fn();
    const semantics = {
      nodeId: "node", styleId: "style",
      presentation: { recipe: "control", variant: "default", tone: "neutral", emphasis: "regular", density: "comfortable", tokenRoles: [] },
      accessibility: { role: "button", live: "off", focus: "auto", hidden: false },
      interaction: { focusable: true, operable: true },
      style: { templateId: "template", component: "control", variant: "default", tokenBindings: {}, tokenValues: {}, properties: {} },
    };
    const control = driver.host.createControl({
      label: "Run", command: { kind: "action", actionId: "action", action: "Run", input: {} }, invoke, semantics,
    });
    const collection = driver.host.createCollection({
      identity: "items", items: [], renderItem: () => [], semantics: { ...semantics, style: { ...semantics.style, component: "collection" } },
      continuation: {
        collectionId: "items", loaded: true, phase: "idle", hasMore: true,
        requestPrepend: prepend, requestAppend: append, requestRefresh: refresh,
        reportVisibleRange: vi.fn(), reportVisibleWindow: vi.fn(), captureScrollAnchor: vi.fn(), resolveScrollAnchor: vi.fn(),
      },
    });
    expect(typeof collection.type).toBe("function");
    expect(collection.type(collection.props)).toBeTruthy();
    driver.host.mount(target, [control, collection]);
    expect(driver.snapshot(target)).toMatchObject({ phase: "mounted", renders: 1, lifecycle: ["mount"] });
    await driver.invokeControl(target, 0);
    await driver.invokeCollection(target, 0, "prepend");
    await driver.invokeCollection(target, 0, "append");
    await driver.invokeCollection(target, 0, "refresh");
    expect(invoke).toHaveBeenCalledOnce();
    expect(prepend).toHaveBeenCalledOnce();
    expect(append).toHaveBeenCalledOnce();
    expect(refresh).toHaveBeenCalledOnce();
    await expect(driver.invokeControl(target, 5)).rejects.toThrow(/Missing/);
    await expect(driver.invokeCollection(target, 5, "append")).rejects.toThrow(/Missing/);
    driver.host.update(target, ["updated"]);
    driver.host.update(target, [null, true, "text", 1, 1n, ["nested"], { arbitrary: true }] as never);
    expect(driver.snapshot(target)).toMatchObject({ phase: "mounted", renders: 3 });
    driver.host.unmount(target);
    expect(driver.snapshot(target)).toMatchObject({ phase: "unmounted", renders: 3, lifecycle: ["mount", "update", "update", "unmount"] });
  });

  it.each([
    ["React", createReactDomCommandHandler],
    ["Preact", createPreactDomCommandHandler],
  ] as const)("forwards %s application command handlers", async (_name, createHandler) => {
    const dispatch = vi.fn(async () => "action-result");
    const navigate = vi.fn(async () => "navigation-result");
    const handler = createHandler({ dispatch, navigation: { href: () => "/", navigate } });
    await expect(handler.dispatch({ kind: "action", actionId: "id", action: "Save", input: {} })).resolves.toBe("action-result");
    await expect(handler.navigate({ kind: "navigation", route: "home", arguments: {} })).resolves.toBe("navigation-result");
    expect(dispatch).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledOnce();
  });
});

const safeArea = { top: 1, right: 2, bottom: 3, left: 4 };
const keyboard = { visible: false, height: 0 };
const viewport = { width: 320, height: 640, scale: 2, fontScale: 1 };

describe("Expo host parity contracts", () => {
  it("renders an unframed root and rejects an environment without a native View", async () => {
    const target = createExpoRendererTarget();
    const environment = {
      getSnapshot: () => ({ revision: 0, safeArea, keyboard, colorScheme: null, viewport }),
      subscribe: () => () => undefined,
      dispose() {},
    };
    expect(() => createExpoRendererRootComponent(target, { environment } as never)).toThrow(/native View/);
    target.mount([createElement("span", null, "native root")]);
    const Root = createExpoRendererRootComponent(target);
    const warnings = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let renderer: ReturnType<typeof createTestRenderer>;
    await rendererAct(async () => { renderer = createTestRenderer(createElement(Root)); });
    expect(renderer!.root.findByType("span").children).toEqual(["native root"]);
    await rendererAct(async () => renderer!.unmount());
    const framedSnapshot = { revision: 0, safeArea, keyboard, colorScheme: "light" as const, viewport };
    const framedEnvironment = {
      getSnapshot: () => framedSnapshot,
      subscribe: () => () => undefined,
      dispose() {},
    };
    const FramedRoot = createExpoRendererRootComponent(target, {
      environment: framedEnvironment,
      primitives: { View: "div", Text: "span", Pressable: "button", ScrollView: "section" } as unknown as ExpoNativePrimitives,
    });
    target.update([createElement("span", null, "framed")]);
    await rendererAct(async () => { renderer = createTestRenderer(createElement(FramedRoot)); });
    expect(renderer!.root.findByType("section").children).toHaveLength(1);
    await rendererAct(async () => renderer!.unmount());
    const PlainFramedRoot = createExpoRendererRootComponent(target, {
      environment: framedEnvironment,
      primitives: { View: "div" },
    });
    await rendererAct(async () => { renderer = createTestRenderer(createElement(PlainFramedRoot)); });
    expect(renderer!.root.findByType("div").children).toHaveLength(1);
    await rendererAct(async () => renderer!.unmount());
    warnings.mockRestore();
  });

  it("forwards Expo commands and drives conformance operations", async () => {
    const dispatch = vi.fn(async () => "action");
    const navigate = vi.fn(async () => "navigation");
    const commands = createExpoCommandHandler({ dispatch, navigation: { navigate } });
    await expect(commands.dispatch({ kind: "action", actionId: "a", action: "Save", input: {} })).resolves.toBe("action");
    await expect(commands.navigate({ kind: "navigation", route: "home", arguments: {} })).resolves.toBe("navigation");

    const primitives = { View: "div", Text: "span", Pressable: "button" } as unknown as ExpoNativePrimitives;
    const driver = createExpoRendererConformanceDriver(primitives) as any;
    const target = driver.createTarget();
    const invoke = vi.fn();
    const prepend = vi.fn(); const append = vi.fn(); const refresh = vi.fn();
    const semantics = {
      nodeId: "node", presentation: { recipe: "control", variant: "default", tone: "neutral", emphasis: "regular", density: "comfortable", tokenRoles: [] },
      accessibility: { role: "button", live: "off", focus: "auto", hidden: false }, interaction: { focusable: true, operable: true },
      style: { templateId: "template", component: "control", variant: "default", tokenBindings: {}, tokenValues: {}, properties: {} },
    };
    const control = driver.host.createControl({ label: "Run", command: { kind: "action", actionId: "a", action: "Run", input: {} }, invoke, semantics });
    const collection = driver.host.createCollection({
      identity: "items", items: [], renderItem: () => [], semantics: { ...semantics, style: { ...semantics.style, component: "collection" } },
      continuation: { collectionId: "items", loaded: true, phase: "idle", hasMore: true, requestPrepend: prepend, requestAppend: append, requestRefresh: refresh, reportVisibleRange: vi.fn(), reportVisibleWindow: vi.fn(), captureScrollAnchor: vi.fn(), resolveScrollAnchor: vi.fn() },
    });
    expect(collection.type(collection.props)).toBeTruthy();
    driver.host.mount(target, [control, collection]);
    expect(driver.snapshot(target)).toMatchObject({ phase: "mounted", revision: 1 });
    await driver.invokeControl(target, 0);
    await driver.invokeCollection(target, 0, "prepend");
    await driver.invokeCollection(target, 0, "append");
    await driver.invokeCollection(target, 0, "refresh");
    expect(invoke).toHaveBeenCalledOnce(); expect(prepend).toHaveBeenCalledOnce(); expect(append).toHaveBeenCalledOnce(); expect(refresh).toHaveBeenCalledOnce();
    await expect(driver.invokeControl(target, 4)).rejects.toThrow(/Missing Expo control/);
    await expect(driver.invokeCollection(target, 4, "refresh")).rejects.toThrow(/Missing Expo collection/);
    function NamedNativeComponent() { return null; }
    driver.host.update(target, [createElement(NamedNativeComponent), null, true, 2, 3n, ["nested"], { arbitrary: true }] as never);
    expect(driver.snapshot(target)).toMatchObject({ phase: "mounted", revision: 2 });
  });

  it("reports missing native template catalog components", () => {
    expect(() => assertExpoTemplateCatalog({ styleTemplate: { entries: [{ component: "NativeOnly" }] } } as never))
      .toThrowError(ExpoCatalogError);
  });

  it("publishes changed environment snapshots and fully disconnects on dispose", () => {
    const safeAreaSource = createExpoMutableValueSource(safeArea);
    const keyboardSource = createExpoMutableValueSource(keyboard);
    const appearance = createExpoMutableValueSource<"light" | "dark" | null>("light");
    const viewportSource = createExpoMutableValueSource(viewport);
    const environment = createExpoEnvironmentBridge({
      safeArea: safeAreaSource,
      keyboard: keyboardSource,
      appearance,
      viewport: viewportSource,
    });
    const listener = vi.fn();
    const unsubscribe = environment.subscribe(listener);
    safeAreaSource.set(safeAreaSource.getSnapshot());
    expect(listener).not.toHaveBeenCalled();
    safeAreaSource.set({ ...safeArea });
    expect(environment.getSnapshot().revision).toBe(0);
    safeAreaSource.set({ ...safeArea, top: 8 });
    expect(environment.getSnapshot().revision).toBe(1);
    expect(listener).toHaveBeenCalledOnce();
    unsubscribe();
    appearance.set("dark");
    expect(listener).toHaveBeenCalledOnce();
    environment.dispose();
    environment.dispose();
    viewportSource.set({ ...viewport, width: 900 });
    expect(environment.getSnapshot().revision).toBe(2);
    expect(() => environment.subscribe(() => undefined)).toThrow(/disposed/);
  });

  it("rejects invalid initial and changed environment metrics", () => {
    const source = <T,>(value: T) => createExpoMutableValueSource(value);
    expect(() => createExpoEnvironmentBridge({
      safeArea: source({ ...safeArea, top: -1 }),
      keyboard: source(keyboard),
      appearance: source(null),
      viewport: source(viewport),
    })).toThrow(/safeArea.top/);
    const viewportSource = source(viewport);
    const environment = createExpoEnvironmentBridge({
      safeArea: source(safeArea), keyboard: source(keyboard), appearance: source(null), viewport: viewportSource,
    });
    expect(() => viewportSource.set({ ...viewport, scale: 0 })).toThrow(/viewport.scale/);
    environment.dispose();
  });

  it("enforces renderer target lifecycle and copies committed node arrays", () => {
    const target = createExpoRendererTarget();
    const listener = vi.fn();
    const stop = target.subscribe(listener);
    const nodes: unknown[] = ["first"];
    target.mount(nodes as never[]);
    nodes.push("mutated");
    expect(target.getSnapshot()).toMatchObject({ phase: "mounted", revision: 1, nodes: ["first"] });
    expect(() => target.mount([])).toThrow(/already mounted/);
    target.update(["second"]);
    target.unmount();
    expect(listener).toHaveBeenCalledTimes(3);
    expect(target.getSnapshot()).toMatchObject({ phase: "unmounted", revision: 3, nodes: [] });
    expect(() => target.update([])).toThrow(/not mounted/);
    expect(() => target.unmount()).toThrow(/not mounted/);
    stop();
  });

  it("resolves safe-area/keyboard frames and responsive grids exactly", () => {
    const environment = { revision: 0, safeArea, keyboard: { visible: true, height: 30 }, colorScheme: "light" as const, viewport };
    expect(resolveExpoEnvironmentFrameStyle(environment)).toEqual({
      flex: 1, paddingTop: 1, paddingRight: 2, paddingBottom: 30, paddingLeft: 4,
    });
    expect(resolveExpoEnvironmentFrameStyle(environment, { safeAreaEdges: ["top"], keyboardAvoidance: "none" }))
      .toEqual({ flex: 1, paddingTop: 1, paddingRight: 0, paddingBottom: 0, paddingLeft: 0 });
    expect(resolveExpoEnvironmentFrameStyle(environment, { safeAreaEdges: [], keyboardAvoidance: "none" }))
      .toEqual({ flex: 1, paddingTop: 0, paddingRight: 0, paddingBottom: 0, paddingLeft: 0 });
    const layout = { kind: "grid" as const, columns: 1, gap: 8, responsiveColumns: [
      { breakpoint: "tablet", columns: 2 }, { breakpoint: "desktop", columns: 4 },
    ] };
    expect(resolveExpoResponsiveGrid(layout, { ...viewport, width: 900 }, { tablet: 600, desktop: 1000 }))
      .toEqual({ columns: 2, breakpoint: "tablet" });
    expect(resolveExpoResponsiveGrid(layout, viewport, { tablet: 600, desktop: 1000 }))
      .toEqual({ columns: 1 });
    expect(() => resolveExpoResponsiveGrid(layout, viewport, { tablet: 600 }))
      .toThrowError(ExpoResponsiveLayoutError);
    expect(() => resolveExpoResponsiveGrid(
      { ...layout, responsiveColumns: [{ breakpoint: "tablet", columns: 2 }, { breakpoint: "tablet", columns: 3 }] },
      viewport,
      { tablet: 600 },
    )).toThrow(/repeats breakpoint/);
    expect(() => resolveExpoResponsiveGrid(layout, viewport, { tablet: 600, desktop: 600 }))
      .toThrow(/share width/);
  });

  it("validates native virtualization and root registration contracts", () => {
    const primitives = { View: "View", Text: "Text", Pressable: "Pressable" } as unknown as ExpoNativePrimitives;
    expect(() => createExpoRendererHost({ primitives, virtualization: { minimumItemCount: -1 } }))
      .toThrowError(ExpoCollectionVirtualizationError);
    expect(() => createExpoRendererHost({ primitives, virtualization: { estimatedItemSize: Number.NaN } }))
      .toThrowError(ExpoCollectionVirtualizationError);
    expect(() => createExpoRendererHost({ primitives, breakpoints: { "": 1 } }))
      .toThrowError(ExpoResponsiveLayoutError);
    const registrar = vi.fn();
    const target = createExpoRendererTarget();
    const component = registerExpoRendererRoot(registrar, target);
    expect(registrar).toHaveBeenCalledWith(component);
    expect(component.displayName).toBe("SlopmissleExpoRendererRoot");
  });

  it("renders every native primitive and form field discriminator", () => {
    const environmentSnapshot = { revision: 0, safeArea, keyboard, colorScheme: "light" as const, viewport };
    const environment = { getSnapshot: () => environmentSnapshot, subscribe: () => () => undefined, dispose() {} };
    const primitives = {
      View: "div", Text: "span", Pressable: "button", ScrollView: "div", VirtualizedList: "div",
      Image: "img", TextInput: "input", Switch: "input", DateTimePicker: "input",
    } as unknown as ExpoNativePrimitives;
    const host = createExpoRendererHost({
      primitives, environment, breakpoints: { tablet: 300 }, assetPicker: { select: vi.fn() }, embeddedNavigation: "suppress",
      catalog: { Custom: "article" },
      styles: {
        ids: { style: { opacity: 0.9 } }, variants: { body: { fontWeight: "500" } },
        responsive: { tablet: { ids: { style: { opacity: 1 } }, variants: { body: { fontSize: 18 } } } },
      },
      resolveStaticAssetSource: (source) => `native:${source}`,
    }) as any;
    const semantics = (component = "text", variant = "body") => ({
      nodeId: "node", styleId: "style", presentation: { recipe: "text", variant, tone: "neutral", emphasis: "regular", density: "comfortable", tokenRoles: ["color.text"] },
      accessibility: { role: "button", label: "Label", description: "Description", live: "polite", focus: "auto", hidden: true },
      interaction: { focusable: true, operable: true },
      style: { templateId: "template", component, variant, tokenBindings: {}, tokenValues: { "color.text": "red" }, properties: {} },
    });
    expect(host.capabilities).toEqual(expect.arrayContaining(["images", "asset-upload", "grid-layout"]));
    for (const layout of [
      { kind: "flex", direction: "horizontal", gap: 2, padding: 3, alignment: "center" },
      { kind: "flex", direction: "vertical" },
      { kind: "grid", columns: 1, gap: 2, responsiveColumns: [{ breakpoint: "tablet", columns: 2 }] },
      { kind: "grid", columns: 1, responsiveColumns: [] },
      { kind: "split", ratio: 2 }, { kind: "split" }, { kind: "overlay" }, { kind: "scroll", axis: "vertical" },
    ]) expect(host.createContainer(layout, layout.kind === "overlay" ? ["first", "second"] : ["child"], semantics("container"))).toBeTruthy();
    expect(host.createContainer({ kind: "scroll", axis: "both" }, ["child"], semantics("container"))).toBeTruthy();
    expect(() => createExpoRendererHost({ primitives }).createContainer(
      { kind: "grid", columns: 2, responsiveColumns: [] }, ["child"], semantics("container") as never,
    )).toThrow(/environment and breakpoint/);
    expect(host.createContainer({ kind: "flex", direction: "vertical" }, [], semantics("container", "navigation"))).toBeTruthy();
    expect(host.createText(false, semantics()).props.children).toBe("false");
    expect(host.createText(null, semantics()).props.children).toBeNull();
    const minimalSemantics = {
      ...semantics(), styleId: undefined,
      presentation: { ...semantics().presentation, variant: undefined },
    };
    expect(host.createText("minimal", minimalSemantics).props.children).toBe("minimal");
    expect(host.createText("fallback", semantics("UnknownNativeComponent")).type).toBe("span");
    expect(host.createAsset({ assetId: "asset", assetKind: "logo", source: "/logo.svg", alt: "Logo", semantics: semantics("image") }).props.source.uri).toBe("native:/logo.svg");
    expect(host.createControl({ label: "Act", command: { kind: "action", actionId: "a", action: "A", input: {} }, invoke: vi.fn(), semantics: semantics("control") })).toBeTruthy();
    expect(host.createControl({ label: "Custom", command: { kind: "action", actionId: "c", action: "C", input: {} }, invoke: vi.fn(), semantics: semantics("Custom") }).props.children).toBe("Custom");
    expect(host.createComponent({ instanceId: "i", componentId: "c", props: {}, slots: [{ name: "slot", children: ["slot"] }], children: ["child"], variants: ["primary"], semantics: semantics("component") })).toBeTruthy();
    expect(host.createComponent({ instanceId: "custom", componentId: "c", props: { value: 1 }, slots: [{ name: "aside", children: ["slot"] }], children: ["child"], variants: ["primary"], semantics: semantics("Custom") }).props).toMatchObject({ value: 1, aside: ["slot"] });
    expect(host.createSlot("slot", ["fallback"], semantics("slot"))).toBeTruthy();
    expect(host.createSlot("slot", ["fallback"], semantics("Custom")).props.testID).toBe("node");
    expect(host.createFragment("fragment", ["child"], semantics("fragment"))).toBeTruthy();
    expect(host.createFragment("fragment", ["child"], semantics("Custom")).props.testID).toBe("node");
    const fields = [
      { name: "text", label: "Text", input: "text", required: true, placeholder: "Enter", options: [] },
      { name: "integer", label: "Integer", input: "integer", required: false, options: [] },
      { name: "money", label: "Money", input: "money", required: true, currency: "USD", options: [] },
      { name: "boolean", label: "Boolean", input: "boolean", required: false, options: [] },
      { name: "enum", label: "Enum", input: "enum", required: true, placeholder: "Choose", options: ["a"] },
      { name: "lookup", label: "Lookup", input: "lookup", required: false, placeholder: "Search", options: [], choices: [{ value: "1", label: "One", searchText: "one" }] },
      { name: "upload", label: "Upload", input: "upload", required: true, placeholder: "Choose", options: [], upload: { assetId: "asset", asset: "Asset", mediaTypes: ["text/plain"], maximumBytes: 100 } },
      { name: "date", label: "Date", input: "date", required: false, options: [] },
      { name: "time", label: "Time", input: "time", required: false, options: [] },
      { name: "datetime", label: "Datetime", input: "datetime", required: false, options: [] },
    ];
    const form = host.createForm({ formId: "form", title: "Title", actionId: "action", action: "Save", fields, submitLabel: "Save", submit: vi.fn(), upload: vi.fn(), semantics: semantics("form") });
    const nativePropWarnings = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(renderToStaticMarkup(form)).toContain("Title");
    nativePropWarnings.mockRestore();
    const collection = host.createCollection({ identity: "items", items: [{ identity: "one", stableIdentity: true }], renderItem: () => ["one"], semantics: semantics("collection") });
    expect(collection).toBeTruthy();

    const continuation = {
      collectionId: "virtual", loaded: true, phase: "idle", hasMore: true, hasPrevious: true,
      requestPrepend: vi.fn(), requestAppend: vi.fn(), requestRefresh: vi.fn(), reportVisibleRange: vi.fn(), reportVisibleWindow: vi.fn(),
      captureScrollAnchor: vi.fn((index: number) => ({ identity: `row-${index}`, index, offset: 0 })),
      resolveScrollAnchor: vi.fn((anchor: any) => anchor), restorationAnchor: { identity: "row-0", index: 0, offset: 0 },
      prefetchAheadItems: 2, prefetchBehindItems: 1, window: { start: 0, end: 1 }, optimism: { pending: 0, replaying: false },
    };
    const virtualHost = createExpoRendererHost({ primitives, virtualization: { minimumItemCount: 1, estimatedItemSize: 48, unstableIdentity: "error" } }) as any;
    const virtual = virtualHost.createCollection({
      identity: "virtual", items: [{ identity: "row-0", stableIdentity: true }], renderItem: () => ["row"], continuation,
      boundary: { kind: "loading", children: ["loading"] }, semantics: semantics("collection"),
    });
    expect(virtual.type).toBe("div");
    expect(virtual.props.keyExtractor({ identity: "row-0" })).toBe("row-0");
    expect(virtual.props.renderItem({ item: { identity: "row-0", stableIdentity: true } })).toBeTruthy();
    virtual.props.onRefresh();
    virtual.props.onEndReached();
    virtual.props.onViewableItemsChanged({ viewableItems: [{ index: null }, { index: -1 }, { index: 0 }] });
    expect(virtual.props.getItemLayout(null, 2)).toEqual({ length: 48, offset: 96, index: 2 });
    expect(virtual.props.initialScrollIndex).toBe(0);
    expect(continuation.reportVisibleWindow).toHaveBeenCalledWith(0, 0);
    expect(() => virtualHost.createCollection({
      identity: "unstable", items: [{ identity: "row", stableIdentity: false }], renderItem: () => [], semantics: semantics("collection"),
    })).toThrow(/lack stable identity/);
    const customCollection = host.createCollection({
      identity: "custom", items: [{ identity: "row", stableIdentity: false }], renderItem: () => ["row"], continuation,
      boundary: { kind: "empty", children: ["empty"] }, semantics: semantics("Custom"),
    });
    expect(customCollection.props).toMatchObject({ collectionState: continuation, onLoadMore: continuation.requestAppend });
  });

  it("resolves, rejects, and cancels native image source effects", async () => {
    const primitives = { View: "div", Text: "span", Pressable: "button", Image: "img" } as unknown as ExpoNativePrimitives;
    const semantics = {
      presentation: { recipe: "image", variant: "default", tone: "neutral", emphasis: "regular", density: "comfortable", tokenRoles: [] },
      accessibility: { role: "image", live: "off", focus: "none", hidden: false }, interaction: { focusable: false, operable: false },
      style: { templateId: "template", component: "image", variant: "default", tokenBindings: {}, tokenValues: {}, properties: {} },
    };
    let resolve!: (value: { uri: string }) => void;
    const pending = new Promise<{ uri: string }>((done) => { resolve = done; });
    const host = createExpoRendererHost({ primitives, resolveAssetSource: () => pending }) as any;
    let renderer: ReturnType<typeof createTestRenderer>;
    const warnings = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const directHost = createExpoRendererHost({ primitives }) as any;
    await rendererAct(async () => { renderer = createTestRenderer(directHost.createImage({ source: "direct", alt: "Direct", fit: "contain", semantics })); });
    expect(renderer!.root.findByType("img").props).toMatchObject({ slopmissleAssetState: "ready", source: { uri: "direct" } });
    await rendererAct(async () => renderer!.unmount());
    await rendererAct(async () => { renderer = createTestRenderer(host.createImage({ source: "asset", alt: "Asset", fit: "cover", width: 120, height: 80, aspectRatio: 1.5, semantics })); });
    expect(renderer!.root.findByType("img").props.slopmissleAssetState).toBe("loading");
    await rendererAct(async () => { resolve({ uri: "https://asset.test/image" }); await pending; });
    expect(renderer!.root.findByType("img").props).toMatchObject({ slopmissleAssetState: "ready", source: { uri: "https://asset.test/image" } });
    await rendererAct(async () => renderer!.unmount());

    const rejectedHost = createExpoRendererHost({ primitives, resolveAssetSource: async () => { throw new Error("missing"); } }) as any;
    await rendererAct(async () => { renderer = createTestRenderer(rejectedHost.createImage({ source: "missing", alt: "Missing", fit: "contain", semantics })); });
    expect(renderer!.root.findByType("img").props.slopmissleAssetState).toBe("error");
    await rendererAct(async () => renderer!.unmount());

    let lateResolve!: (value: { uri: string }) => void;
    const late = new Promise<{ uri: string }>((done) => { lateResolve = done; });
    const cancelHost = createExpoRendererHost({ primitives, resolveAssetSource: () => late }) as any;
    await rendererAct(async () => { renderer = createTestRenderer(cancelHost.createImage({ source: "late", alt: "Late", fit: "fill", semantics })); });
    await rendererAct(async () => renderer!.unmount());
    await rendererAct(async () => { lateResolve({ uri: "https://asset.test/late" }); await late; });
    warnings.mockRestore();
  });

  it("validates and submits every stateful native form input", async () => {
    const primitives = {
      View: "div", Text: "span", Pressable: "button", TextInput: "input", Switch: "switch", DateTimePicker: "picker",
    } as unknown as ExpoNativePrimitives;
    const selection = { filename: "avatar.png", contentType: "image/png", size: 4, bytes: new Uint8Array([1, 2, 3, 4]) };
    const submit = vi.fn(async () => undefined);
    const upload = vi.fn(async () => ({ id: "asset.uploaded" }));
    const host = createExpoRendererHost({ primitives, assetPicker: { select: async () => selection } }) as any;
    const semantics = {
      presentation: { recipe: "form", variant: "default", tone: "neutral", emphasis: "regular", density: "comfortable", tokenRoles: [] },
      accessibility: { role: "group", live: "off", focus: "none", hidden: false }, interaction: { focusable: false, operable: false },
      style: { templateId: "template", component: "form", variant: "default", tokenBindings: {}, tokenValues: {}, properties: {} },
    };
    const fields = [
      { name: "text", label: "Text", input: "text", required: true, options: [] },
      { name: "integer", label: "Integer", input: "integer", required: true, options: [] },
      { name: "money", label: "Money", input: "money", required: true, currency: "USD", options: [] },
      { name: "boolean", label: "Boolean", input: "boolean", required: false, options: [] },
      { name: "enum", label: "Enum", input: "enum", required: false, placeholder: "Choose", options: ["a"] },
      { name: "lookup", label: "Lookup", input: "lookup", required: false, placeholder: "Search", options: [], choices: [{ value: "1", label: "One", searchText: "one" }] },
      { name: "upload", label: "Upload", input: "upload", required: false, options: [], upload: { assetId: "asset", asset: "Asset", mediaTypes: ["image/png"], maximumBytes: 10 } },
      { name: "date", label: "Date", input: "date", required: false, placeholder: "Date", options: [] },
      { name: "time", label: "Time", input: "time", required: false, placeholder: "Time", options: [] },
      { name: "datetime", label: "Datetime", input: "datetime", required: false, placeholder: "Datetime", options: [] },
    ];
    const form = host.createForm({ formId: "form", actionId: "action", action: "Save", fields, submitLabel: "Save", submit, upload, semantics });
    const warnings = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let renderer: ReturnType<typeof createTestRenderer>;
    await rendererAct(async () => { renderer = createTestRenderer(form); });
    const submitButton = () => renderer!.root.findAll((node) => node.type === "button" && node.props.disabled !== undefined)[0]!;
    await rendererAct(async () => { submitButton().props.onPress(); });
    expect(renderer!.root.findAll((node) => node.props.accessibilityRole === "alert")[0]!.children.join(""))
      .toContain("Text is required");
    const textInputs = () => renderer!.root.findAll((node) => typeof node.props.onChangeText === "function");
    const change = async (label: string, value: string) => rendererAct(async () => {
      textInputs().find((node) => node.props.accessibilityLabel === label)!.props.onChangeText(value);
    });
    await change("Text", "hello");
    await change("Money", "0");
    await change("Integer", "3.2");
    await rendererAct(async () => { submitButton().props.onPress(); });
    expect(renderer!.root.findAll((node) => node.props.accessibilityRole === "alert")[0]!.children.join(""))
      .toContain("whole number");
    await change("Integer", "3");
    await change("Money", "invalid");
    await rendererAct(async () => { submitButton().props.onPress(); });
    expect(renderer!.root.findAll((node) => node.props.accessibilityRole === "alert")[0]!.children.join(""))
      .toContain("valid USD amount");
    await change("Money", "1.25");
    await change("Lookup", "o");
    await rendererAct(async () => {
      renderer!.root.findAll((node) => node.type === "button" && node.props.accessibilityLabel === "One")[0]!.props.onPress();
      renderer!.root.findAll((node) => node.type === "switch")[0]!.props.onValueChange(true);
      renderer!.root.findAll((node) => node.type === "button" && node.props.accessibilityLabel === "Enum")[0]!.props.onPress();
    });
    await rendererAct(async () => {
      renderer!.root.findAll((node) => node.type === "button" && node.props.accessibilityLabel === "a")[0]!.props.onPress();
      renderer!.root.findAll((node) => node.type === "button" && node.props.accessibilityLabel === "Upload")[0]!.props.onPress();
    });
    await rendererAct(async () => {
      renderer!.root.findAll((node) => node.type === "button" && node.props.accessibilityLabel === "Date")[0]!.props.onPress();
    });
    await rendererAct(async () => {
      renderer!.root.findAll((node) => String(node.type) === "picker")[0]!.props.onChange({ type: "set" }, new Date(2026, 7, 9));
    });
    await rendererAct(async () => {
      renderer!.root.findAll((node) => node.type === "button" && node.props.accessibilityLabel === "Time")[0]!.props.onPress();
    });
    await rendererAct(async () => {
      renderer!.root.findAll((node) => String(node.type) === "picker")[0]!.props.onChange({ type: "set" }, new Date(2026, 7, 9, 12, 30));
    });
    await rendererAct(async () => {
      renderer!.root.findAll((node) => node.type === "button" && node.props.accessibilityLabel === "Datetime")[0]!.props.onPress();
    });
    await rendererAct(async () => {
      renderer!.root.findAll((node) => String(node.type) === "picker")[0]!.props.onChange({ type: "dismissed" });
    });
    await rendererAct(async () => {
      renderer!.root.findAll((node) => node.type === "button" && node.props.accessibilityLabel === "Datetime")[0]!.props.onPress();
    });
    await rendererAct(async () => {
      renderer!.root.findAll((node) => String(node.type) === "picker")[0]!.props.onChange({ type: "set" }, new Date(2026, 7, 9, 12, 30));
    });
    await rendererAct(async () => { submitButton().props.onPress(); });
    expect(upload).toHaveBeenCalledWith("upload", selection);
    expect(submit).toHaveBeenCalledWith({
      text: "hello", integer: 3, money: 125, boolean: true, enum: "a", lookup: "1", upload: "asset.uploaded", date: "2026-08-09", time: "12:30", datetime: expect.any(String),
    });
    await rendererAct(async () => renderer!.unmount());
    warnings.mockRestore();
  });

  it("reports native picker, primitive fallback, and submission failures", async () => {
    const primitives = {
      View: "div", Text: "span", Pressable: "button", TextInput: "input", Switch: "switch", DateTimePicker: "picker",
    } as unknown as ExpoNativePrimitives;
    const semantics = {
      presentation: { recipe: "form", variant: "default", tone: "neutral", emphasis: "regular", density: "comfortable", tokenRoles: [] },
      accessibility: { role: "group", live: "off", focus: "none", hidden: false }, interaction: { focusable: false, operable: false },
      style: { templateId: "template", component: "form", variant: "default", tokenBindings: {}, tokenValues: {}, properties: {} },
    };
    const select = vi.fn()
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({ filename: "large.png", contentType: "image/png", size: 20, bytes: new Uint8Array(20) })
      .mockResolvedValueOnce({ filename: "wrong.txt", contentType: "text/plain", size: 1, bytes: new Uint8Array(1) });
    const submit = vi.fn(async () => { throw "submission failed"; });
    const host = createExpoRendererHost({ primitives, assetPicker: { select } }) as any;
    const form = host.createForm({
      formId: "failures", actionId: "save", action: "Save", submitLabel: "Save", submit, upload: vi.fn(), semantics,
      fields: [{ name: "upload", label: "Upload", input: "upload", required: false, options: [], upload: { assetId: "asset", asset: "Asset", mediaTypes: ["image/png"], maximumBytes: 10 } }],
    });
    const warnings = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let renderer: ReturnType<typeof createTestRenderer>;
    await rendererAct(async () => { renderer = createTestRenderer(form); });
    const uploadButton = () => renderer!.root.findAll((node) => node.type === "button" && node.props.accessibilityLabel === "Upload")[0]!;
    await rendererAct(async () => uploadButton().props.onPress());
    await rendererAct(async () => uploadButton().props.onPress());
    expect(renderer!.root.findAll((node) => node.props.accessibilityRole === "alert")[0]!.children.join(""))
      .toContain("maximum upload size");
    await rendererAct(async () => uploadButton().props.onPress());
    expect(renderer!.root.findAll((node) => node.props.accessibilityRole === "alert")[0]!.children.join(""))
      .toContain("unsupported file type");
    await rendererAct(async () => renderer!.root.findAll((node) => node.type === "button" && node.props.disabled !== undefined)[0]!.props.onPress());
    expect(renderer!.root.findAll((node) => node.props.accessibilityRole === "alert")[0]!.children.join(""))
      .toContain("submission failed");
    await rendererAct(async () => renderer!.unmount());

    const fallbackHost = createExpoRendererHost({ primitives: { View: "div", Text: "span", Pressable: "button" } as unknown as ExpoNativePrimitives }) as any;
    expect(fallbackHost.createAsset({ assetId: "asset", assetKind: "logo", source: "logo", alt: "Logo", semantics }).type).toBe("div");
    const fallback = fallbackHost.createForm({
      formId: "fallback", actionId: "save", action: "Save", submitLabel: "Save", submit: vi.fn(), upload: vi.fn(), semantics,
      fields: [
        { name: "lookup", label: "Lookup", input: "lookup", required: false, options: [], choices: [] },
        { name: "boolean", label: "Boolean", input: "boolean", required: false, options: [] },
        { name: "date", label: "Date", input: "date", required: false, options: [] },
        { name: "text", label: "Text", input: "text", required: false, options: [] },
        { name: "upload", label: "Upload", input: "upload", required: false, options: [] },
      ],
    });
    await rendererAct(async () => { renderer = createTestRenderer(fallback); });
    await rendererAct(async () => renderer!.root.findAll((node) => node.type === "button" && node.props.accessibilityLabel === "Upload")[0]!.props.onPress());
    expect(renderer!.root.findAll((node) => node.props.accessibilityRole === "alert")[0]!.children.join(""))
      .toContain("not supported");
    await rendererAct(async () => renderer!.unmount());
    warnings.mockRestore();
  });
});
