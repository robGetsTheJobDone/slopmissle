import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import type { ComponentType } from "react";
import { act, create } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";

let registered: ComponentType<Record<string, unknown>> | undefined;
const nativeRemovers: Array<ReturnType<typeof vi.fn>> = [];
const nativeCallbacks = new Map<string, (...arguments_: any[]) => void>();
const subscription = () => {
  const remove = vi.fn();
  nativeRemovers.push(remove);
  return { remove };
};

vi.mock("expo", () => ({
  registerRootComponent: (component: ComponentType<Record<string, unknown>>) => { registered = component; },
}));
vi.mock("react-native", () => ({
  Appearance: { getColorScheme: () => "light", addChangeListener: (listener: (...arguments_: any[]) => void) => { nativeCallbacks.set("appearance", listener); return subscription(); } },
  Dimensions: {
    get: () => ({ width: 390, height: 844, scale: 3, fontScale: 1 }),
    addEventListener: (_name: string, listener: (...arguments_: any[]) => void) => { nativeCallbacks.set("dimensions", listener); return subscription(); },
  },
  Keyboard: { addListener: (name: string, listener: (...arguments_: any[]) => void) => { nativeCallbacks.set(name, listener); return subscription(); } },
  Image: "img", Pressable: "button", ScrollView: "div", Switch: "input",
  Text: "span", TextInput: "input", View: "div", VirtualizedList: "div",
}));
vi.mock("@react-native-community/datetimepicker", () => ({ default: "input" }));

import { startExpoApplication } from "../packages/expo/src/application-host.js";
import { expoNativeRendererTemplatePackage } from "@slopmissle/template-expo";
import { manifest, ui } from "../examples/private-club/generated-expo/src/generated.js";

const shellStyles = {
  applicationRoot: {}, tabBar: {}, tab: {}, tabSelected: {}, tabText: {}, tabTextSelected: {},
};

describe("Expo generated application host", () => {
  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    registered = undefined;
    nativeRemovers.length = 0;
    nativeCallbacks.clear();
  });

  it("preflights generated inputs before attaching native listeners", () => {
    expect(() => startExpoApplication({
      manifest: manifest as never,
      ui: { ...ui, themes: [] } as never,
      componentCatalog: {}, rendererTemplatePackage: {} as never, templateMode: "light",
      projectStyles: {}, shellStyles,
      createApplicationClient: vi.fn() as never,
    })).toThrow(/theme|too_small/i);
    expect(() => startExpoApplication({
      manifest: { ...manifest, routes: [] } as never,
      ui,
      componentCatalog: {}, rendererTemplatePackage: {} as never, templateMode: "light",
      projectStyles: {}, shellStyles,
      breakpoints: { tablet: 600 },
      createApplicationClient: vi.fn() as never,
    })).toThrow(/at least one route/);
    expect(nativeRemovers).toHaveLength(0);
    expect(() => startExpoApplication({
      manifest: manifest as never, ui, componentCatalog: {}, rendererTemplatePackage: {} as never,
      templateMode: "light", projectStyles: null, shellStyles,
      createApplicationClient: vi.fn() as never,
    })).toThrow(/project styles/);
    expect(() => startExpoApplication({
      manifest: manifest as never, ui, componentCatalog: {}, rendererTemplatePackage: {} as never,
      templateMode: "light", projectStyles: {}, shellStyles: null,
      createApplicationClient: vi.fn() as never,
    })).toThrow(/shell styles/);
    expect(() => startExpoApplication({
      manifest: { ...manifest, authentication: { providers: [] } } as never,
      ui, componentCatalog: {}, rendererTemplatePackage: {} as never,
      templateMode: "light", projectStyles: {}, shellStyles,
      createApplicationClient: vi.fn() as never,
    })).toThrow(/presentation copy and a supported provider/);
    expect(nativeRemovers).toHaveLength(0);
  });

  it("runs password authentication and exhaustively removes native subscriptions", async () => {
    const mountRenderer = vi.fn((..._arguments: any[]) => ({ plan: {}, update: vi.fn(), updateTheme: vi.fn(), unmount: vi.fn(), dispose: vi.fn() }));
    const signIn = vi.fn()
      .mockRejectedValueOnce("bad credentials")
      .mockRejectedValueOnce(new Error("bad credentials error"))
      .mockResolvedValue({ principal: { id: "member", roles: ["ClubApplicant"] } });
    const signUp = vi.fn(async () => ({ verificationRequired: true as const }));
    const dispose = startExpoApplication({
      manifest: manifest as never,
      ui,
      componentCatalog: {}, rendererTemplatePackage: {} as never, templateMode: "light",
      projectStyles: {}, shellStyles,
      breakpoints: { tablet: 600 },
      mountRenderer: mountRenderer as never,
      createApplicationClient: () => ({
        query: vi.fn(async (_name, input: { limit: number; offset: number }) => ({ items: [], pageInfo: { limit: input.limit, offset: input.offset, hasMore: false } })), action: vi.fn(), assetUrl: (source: string) => source,
        resolveAssetSource: async (source: string) => ({ uri: source }), uploadAsset: vi.fn(),
        authentication: { password: { signUp, signIn }, session: vi.fn().mockRejectedValue("session offline"), signOut: vi.fn() },
      }) as never,
    });
    expect(registered).toBeTypeOf("function");
    const warnings = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let renderer: ReturnType<typeof create>;
    await act(async () => { renderer = create(createElement(registered!)); });
    const inputs = renderer!.root.findAllByType("input");
    await act(async () => {
      inputs[0]!.props.onChangeText("member@example.test");
      inputs[1]!.props.onChangeText("secret");
    });
    await act(async () => { renderer!.root.findAllByType("button")[1]!.props.onPress(); });
    await act(async () => { renderer!.root.findAllByType("button")[0]!.props.onPress(); });
    expect(signUp).toHaveBeenCalled();
    await act(async () => { renderer!.root.findAllByType("button")[1]!.props.onPress(); });
    await act(async () => { renderer!.root.findAllByType("button")[0]!.props.onPress(); });
    expect(signIn).toHaveBeenCalled();
    expect(renderer!.root.findAllByType("span").some((node) => node.children.join("").includes("bad credentials"))).toBe(true);
    await act(async () => { renderer!.root.findAllByType("button")[0]!.props.onPress(); });
    expect(renderer!.root.findAllByType("span").some((node) => node.children.join("").includes("bad credentials error"))).toBe(true);
    await act(async () => { renderer!.root.findAllByType("button")[0]!.props.onPress(); });
    expect(mountRenderer).toHaveBeenCalledOnce();
    await act(async () => renderer!.unmount());
    warnings.mockRestore();
    expect(nativeRemovers).toHaveLength(4);
    dispose();
    dispose();
    for (const remove of nativeRemovers) expect(remove).toHaveBeenCalledOnce();
  });

  it("ignores disposed, unmounted, and superseded password submissions", async () => {
    type SignInResult = { principal: { id: string; roles: string[] } };
    const deferred = () => {
      let resolve!: (value: SignInResult) => void;
      let reject!: (error: unknown) => void;
      const promise = new Promise<SignInResult>((resolvePromise, rejectPromise) => {
        resolve = resolvePromise;
        reject = rejectPromise;
      });
      return { promise, resolve, reject };
    };
    const first = deferred();
    const second = deferred();
    const signIn = vi.fn()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const mountRenderer = vi.fn((..._arguments: any[]) => ({ plan: {}, update: vi.fn(), updateTheme: vi.fn(), unmount: vi.fn(), dispose: vi.fn() }));
    const dispose = startExpoApplication({
      manifest: manifest as never, ui, componentCatalog: {}, rendererTemplatePackage: {} as never,
      templateMode: "light", projectStyles: {}, shellStyles, mountRenderer: mountRenderer as never,
      createApplicationClient: () => ({
        query: vi.fn(async (_name, input: { limit: number; offset: number }) => ({ items: [], pageInfo: { limit: input.limit, offset: input.offset, hasMore: false } })), action: vi.fn(), assetUrl: (source: string) => source,
        resolveAssetSource: async (source: string) => ({ uri: source }), uploadAsset: vi.fn(),
        authentication: {
          password: { signUp: vi.fn(), signIn }, session: async () => null, signOut: vi.fn(),
        },
      }) as never,
    });
    let renderer: ReturnType<typeof create>;
    await act(async () => { renderer = create(createElement(registered!)); });
    const submit = () => renderer!.root.findAllByType("button")[0]!.props.onPress();
    await act(async () => { submit(); submit(); });
    second.resolve({ principal: { id: "new", roles: ["ClubApplicant"] } });
    await act(async () => { await second.promise; });
    expect(mountRenderer).toHaveBeenCalledOnce();
    first.resolve({ principal: { id: "stale", roles: ["ClubApplicant"] } });
    await act(async () => { await first.promise; });
    expect(mountRenderer).toHaveBeenCalledOnce();
    await act(async () => renderer!.unmount());
    dispose();

    const late = deferred();
    const lateMount = vi.fn();
    const lateDispose = startExpoApplication({
      manifest: manifest as never, ui, componentCatalog: {}, rendererTemplatePackage: {} as never,
      templateMode: "light", projectStyles: {}, shellStyles, mountRenderer: lateMount as never,
      createApplicationClient: () => ({
        query: vi.fn(async (_name, input: { limit: number; offset: number }) => ({ items: [], pageInfo: { limit: input.limit, offset: input.offset, hasMore: false } })), action: vi.fn(), assetUrl: (source: string) => source,
        resolveAssetSource: async (source: string) => ({ uri: source }), uploadAsset: vi.fn(),
        authentication: {
          password: { signUp: vi.fn(), signIn: () => late.promise }, session: async () => null, signOut: vi.fn(),
        },
      }) as never,
    });
    await act(async () => { renderer = create(createElement(registered!)); });
    await act(async () => { renderer!.root.findAllByType("button")[0]!.props.onPress(); });
    lateDispose();
    late.reject(new Error("late rejection"));
    await act(async () => { await late.promise.catch(() => undefined); });
    expect(lateMount).not.toHaveBeenCalled();
    await act(async () => renderer!.unmount());
  });

  it("mounts and disposes the unauthenticated navigation shell", async () => {
    const mountRenderer = vi.fn((..._arguments: any[]) => ({ plan: {}, update: vi.fn(), updateTheme: vi.fn(), unmount: vi.fn(), dispose: vi.fn() }));
    const query = vi.fn(async (_name, input: { limit: number; offset: number }) => ({ items: [], pageInfo: { limit: input.limit, offset: input.offset, hasMore: false } }));
    const action = vi.fn(async () => ({ saved: true }));
    const uploadAsset = vi.fn(async () => ({ id: "asset.uploaded" }));
    const launchImageLibraryAsync = vi.fn();
    const dispose = startExpoApplication({
      manifest: { ...manifest, authentication: null, routes: [...manifest.routes, {
        name: "broken", path: "/broken", surface: "MissingSurface", label: "Broken",
        requiredCapability: null, tab: false, tabRoles: [],
      }] } as never,
      ui,
      componentCatalog: {}, rendererTemplatePackage: {} as never, templateMode: "light",
      projectStyles: {}, shellStyles,
      mountRenderer: mountRenderer as never,
      loadImagePicker: async () => ({ launchImageLibraryAsync }) as never,
      createApplicationClient: () => ({
        query, action, assetUrl: (source: string) => source,
        resolveAssetSource: async (source: string) => ({ uri: source }), uploadAsset,
        authentication: { password: { signUp: vi.fn(), signIn: vi.fn() }, session: vi.fn(), signOut: vi.fn() },
      }) as never,
    });
    const warnings = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let renderer: ReturnType<typeof create>;
    await act(async () => { renderer = create(createElement(registered!)); });
    expect(mountRenderer).toHaveBeenCalledOnce();
    expect(renderer!.toJSON()).toBeTruthy();
    await act(async () => { await Promise.resolve(); });
    expect(query).toHaveBeenCalledWith("ListClubEvents", expect.objectContaining({ limit: 30, offset: 0 }));
    const tabs = renderer!.root.findAll((node) => node.props.accessibilityRole === "tab");
    expect(tabs.length).toBeGreaterThan(1);
    await act(async () => tabs[1]!.props.onPress());
    nativeCallbacks.get("dimensions")?.({ window: { width: 800, height: 600, scale: 2, fontScale: 1.2 } });
    nativeCallbacks.get("appearance")?.({ colorScheme: null });
    nativeCallbacks.get("appearance")?.({ colorScheme: "dark" });
    nativeCallbacks.get("keyboardDidShow")?.({ endCoordinates: { height: 250 } });
    nativeCallbacks.get("keyboardDidHide")?.();
    const commands = mountRenderer.mock.calls[0]![3] as any;
    await commands.dispatch({ kind: "action", action: "Save", input: { id: 1 } });
    expect(action).toHaveBeenCalledWith("Save", { id: 1 });
    action.mockRejectedValueOnce(new Error("native action failed"));
    await expect(commands.dispatch({ kind: "action", action: "Fail", input: {} })).rejects.toThrow("native action failed");
    commands.navigate({ kind: "navigation", route: "feed", arguments: {} });
    expect(mountRenderer).toHaveBeenCalledTimes(3);
    expect(() => commands.navigate({ kind: "navigation", route: "missing", arguments: {} })).toThrow(/Unknown generated route/);
    expect(() => commands.navigate({ kind: "navigation", route: "broken", arguments: {} })).toThrow(/cannot resolve surface/);
    await commands.uploadAsset("asset", { filename: "x", contentType: "text/plain", size: 1, bytes: new Uint8Array([1]) });
    expect(uploadAsset).toHaveBeenCalledOnce();
    const rendererOptions = mountRenderer.mock.calls[0]![4] as any;
    launchImageLibraryAsync.mockResolvedValueOnce({ canceled: true, assets: [] });
    await expect(rendererOptions.assetPicker.select({ mediaTypes: ["image/png"] })).resolves.toBeUndefined();
    const blob = new Blob(["ok"], { type: "IMAGE/PNG" });
    launchImageLibraryAsync.mockResolvedValueOnce({ canceled: false, assets: [{ uri: "file://x", file: blob }] });
    await expect(rendererOptions.assetPicker.select({ mediaTypes: ["image/png"] })).resolves.toMatchObject({
      filename: "upload.png", contentType: "image/png", size: 2, bytes: blob, previewUri: "file://x",
    });
    vi.stubGlobal("fetch", vi.fn(async () => ({ arrayBuffer: async () => new Uint8Array([7, 8, 9]).buffer })));
    launchImageLibraryAsync.mockResolvedValueOnce({ canceled: false, assets: [{ uri: "file://bytes", mimeType: "APPLICATION/OCTET-STREAM", fileName: "bytes.bin", fileSize: 3 }] });
    await expect(rendererOptions.assetPicker.select({ mediaTypes: [] })).resolves.toMatchObject({
      filename: "bytes.bin", contentType: "application/octet-stream", size: 3, bytes: new Uint8Array([7, 8, 9]), previewUri: "file://bytes",
    });
    launchImageLibraryAsync.mockResolvedValueOnce({ canceled: false, assets: [{ uri: "file://empty", file: new Blob([]) }] });
    await expect(rendererOptions.assetPicker.select({ mediaTypes: [] })).resolves.toMatchObject({
      filename: "upload.octet-stream", contentType: "application/octet-stream", size: 0,
    });
    launchImageLibraryAsync.mockResolvedValueOnce({ canceled: false, assets: [{ uri: "file://fallback" }] });
    await expect(rendererOptions.assetPicker.select({ mediaTypes: ["image/jpeg"] })).resolves.toMatchObject({
      filename: "upload.jpeg", contentType: "image/jpeg", size: 3,
    });
    launchImageLibraryAsync.mockResolvedValueOnce({ canceled: false, assets: [{ uri: "file://plain", mimeType: "plain", file: new Blob([]) }] });
    await expect(rendererOptions.assetPicker.select({ mediaTypes: [] })).resolves.toMatchObject({
      filename: "upload.bin", contentType: "plain", size: 0,
    });
    vi.unstubAllGlobals();
    const transitionFailure = new Error("route cleanup failed");
    (mountRenderer.mock.results.at(-1)!.value.dispose as ReturnType<typeof vi.fn>).mockImplementationOnce(() => { throw transitionFailure; });
    expect(() => commands.navigate({ kind: "navigation", route: "feed", arguments: {} })).toThrow(transitionFailure);
    await act(async () => renderer!.unmount());
    warnings.mockRestore();
    dispose();
    expect(() => commands.navigate({ kind: "navigation", route: "feed", arguments: {} })).not.toThrow();
  });

  it("mounts an authenticated session and preserves first cleanup failure while exhausting resources", async () => {
    const rendererFailure = new Error("renderer cleanup failed");
    const rendererDispose = vi.fn(() => { throw rendererFailure; });
    const mountRenderer = vi.fn((..._arguments: any[]) => ({
      plan: {}, update: vi.fn(), updateTheme: vi.fn(), unmount: vi.fn(), dispose: rendererDispose,
    }));
    const dispose = startExpoApplication({
      manifest: { ...manifest, startRoute: "unknown-start", navigation: { presentation: "embedded", placement: "top" } } as never,
      ui,
      componentCatalog: {}, rendererTemplatePackage: {} as never, templateMode: "light",
      projectStyles: {}, shellStyles,
      mountRenderer: mountRenderer as never,
      createApplicationClient: () => ({
        query: async (_name: string, input: { limit: number; offset: number }) => ({ items: [], pageInfo: { limit: input.limit, offset: input.offset, hasMore: false } }),
        action: vi.fn(), assetUrl: (source: string) => source,
        resolveAssetSource: async (source: string) => ({ uri: source }), uploadAsset: vi.fn(),
        authentication: {
          password: { signUp: vi.fn(), signIn: vi.fn() },
          session: async () => ({ id: "member", roles: ["ClubMember", "UnknownRole"], claims: { tenantId: "club" } }),
          signOut: vi.fn(),
        },
      }) as never,
    });
    const warnings = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let renderer: ReturnType<typeof create>;
    await act(async () => { renderer = create(createElement(registered!)); await Promise.resolve(); });
    expect(mountRenderer).toHaveBeenCalledOnce();
    expect(renderer!.root.findAll((node) => node.props.accessibilityRole === "tab")).toHaveLength(0);
    nativeRemovers[0]!.mockImplementation(() => { throw new Error("native remove failed"); });
    expect(() => dispose()).toThrow(rendererFailure);
    expect(rendererDispose).toHaveBeenCalledOnce();
    for (const remove of nativeRemovers) expect(remove).toHaveBeenCalledOnce();
    dispose();
    await act(async () => renderer!.unmount());
    expect(rendererDispose).toHaveBeenCalledOnce();
    warnings.mockRestore();
  });

  it("runs the default renderer and cancels a late session without mounting", async () => {
    let resolveSession!: (value: unknown) => void;
    const session = new Promise<unknown>((resolve) => { resolveSession = resolve; });
    const dispose = startExpoApplication({
      manifest: { ...manifest, startRoute: "not-a-route", surfaceQueries: {}, authentication: {
        ...manifest.authentication!, presentation: { ...manifest.authentication!.presentation!, brand: undefined },
      } } as never,
      ui,
      componentCatalog: {}, rendererTemplatePackage: expoNativeRendererTemplatePackage, templateMode: "light",
      projectStyles: {}, shellStyles, breakpoints: { mobile: 0, tablet: 600, desktop: 1024 },
      createApplicationClient: () => ({
        query: vi.fn(), action: vi.fn(), assetUrl: (source: string) => source,
        resolveAssetSource: async (source: string) => ({ uri: source }), uploadAsset: vi.fn(),
        authentication: {
          password: { signUp: vi.fn(), signIn: vi.fn() }, session: () => session, signOut: vi.fn(),
        },
      }) as never,
    });
    const warnings = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let renderer: ReturnType<typeof create>;
    await act(async () => { renderer = create(createElement(registered!)); });
    await act(async () => renderer!.unmount());
    dispose();
    resolveSession({ id: "late", roles: ["ClubMember"] });
    await session;
    await Promise.resolve();
    warnings.mockRestore();

    const unauthenticatedDispose = startExpoApplication({
      manifest: { ...manifest, authentication: null, surfaceQueries: {} } as never,
      ui,
      componentCatalog: {}, rendererTemplatePackage: expoNativeRendererTemplatePackage, templateMode: "light",
      projectStyles: {}, shellStyles, breakpoints: { mobile: 0, tablet: 600, desktop: 1024 },
      createApplicationClient: () => ({
        query: vi.fn(), action: vi.fn(), assetUrl: (source: string) => source,
        resolveAssetSource: async (source: string) => ({ uri: source }), uploadAsset: vi.fn(),
        authentication: { password: { signUp: vi.fn(), signIn: vi.fn() }, session: vi.fn(), signOut: vi.fn() },
      }) as never,
    });
    warnings.mockImplementation(() => undefined);
    await act(async () => { renderer = create(createElement(registered!)); });
    expect(renderer!.toJSON()).toBeTruthy();
    await act(async () => renderer!.unmount());
    unauthenticatedDispose();

    const failedSessionDispose = startExpoApplication({
      manifest: manifest as never,
      ui,
      componentCatalog: {}, rendererTemplatePackage: {} as never, templateMode: "light",
      projectStyles: {}, shellStyles,
      mountRenderer: vi.fn() as never,
      createApplicationClient: () => ({
        query: vi.fn(), action: vi.fn(), assetUrl: (source: string) => source,
        resolveAssetSource: async (source: string) => ({ uri: source }), uploadAsset: vi.fn(),
        authentication: {
          password: { signUp: vi.fn(), signIn: vi.fn() }, session: async () => { throw new Error("session error"); }, signOut: vi.fn(),
        },
      }) as never,
    });
    await act(async () => { renderer = create(createElement(registered!)); await Promise.resolve(); });
    expect(renderer!.root.findAllByType("span").some((node) => node.children.join("").includes("session error"))).toBe(true);
    await act(async () => renderer!.unmount());
    failedSessionDispose();

    let rejectLateSession!: (cause: unknown) => void;
    const lateRejectedSession = new Promise<never>((_resolve, reject) => { rejectLateSession = reject; });
    const lateRejectedDispose = startExpoApplication({
      manifest: manifest as never, ui, componentCatalog: {}, rendererTemplatePackage: {} as never, templateMode: "light",
      projectStyles: {}, shellStyles, mountRenderer: vi.fn() as never,
      createApplicationClient: () => ({
        query: vi.fn(), action: vi.fn(), assetUrl: (source: string) => source,
        resolveAssetSource: async (source: string) => ({ uri: source }), uploadAsset: vi.fn(),
        authentication: { password: { signUp: vi.fn(), signIn: vi.fn() }, session: () => lateRejectedSession, signOut: vi.fn() },
      }) as never,
    });
    await act(async () => { renderer = create(createElement(registered!)); });
    await act(async () => renderer!.unmount());
    lateRejectedDispose();
    rejectLateSession(new Error("late rejection"));
    await lateRejectedSession.catch(() => undefined);
    await Promise.resolve();
    warnings.mockRestore();
  });
});
