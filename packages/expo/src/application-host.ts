import { registerRootComponent } from "expo";
import { createElement, useEffect, useRef, useState, type ElementType } from "react";
import DateTimePicker from "@react-native-community/datetimepicker";
import {
  Appearance,
  Dimensions,
  Image,
  Keyboard,
  Pressable,
  ScrollView,
  Switch,
  Text,
  TextInput,
  View,
  VirtualizedList,
} from "react-native";
import type { RendererCommand, ReactiveRendererInstance } from "@slopmissle/renderer";
import type { RendererTemplatePackage } from "@slopmissle/renderer-template";
import {
  createRuntimeActionStateStore,
  beginRuntimeOptimisticHide,
  createRuntimePaginatedCollection,
  createRuntimeMutableReactiveValue,
  runtimeRouteQueryArguments,
  createRuntimeReactiveViewModel,
  type RuntimePaginatedCollection,
  type RuntimeReactiveViewModel,
} from "@slopmissle/runtime";
import { parseUiIr } from "@slopmissle/ui";
import {
  createExpoEnvironmentBridge,
  createExpoMutableValueSource,
  createExpoRendererRootComponent,
  createExpoRendererTarget,
  mountExpoRenderer,
  type ExpoComponentCatalog,
} from "./index.js";

interface ExpoSurfaceQuery {
  query: string;
  defaults: Record<string, string | number | boolean | null>;
  pageSize: number;
  routeArguments?: Readonly<Record<string, "string" | "integer" | "decimal" | "boolean">> | undefined;
  /** Further lists the screen reads, by the name expressions use. */
  additional?: Readonly<Record<string, ExpoSurfaceQuery>> | undefined;
}

export interface ExpoApplicationClient {
  query<TResult>(name: string, input: Readonly<Record<string, unknown>>): Promise<TResult>;
  action<TResult>(name: string, input: Readonly<Record<string, unknown>>): Promise<TResult>;
  assetUrl(source: string): string;
  resolveAssetSource(source: string): Promise<{ uri: string; expiresAt?: number | undefined }>;
  uploadAsset(asset: string, input: { filename: string; contentType: string; size: number; bytes: Blob | Uint8Array }): Promise<{ id: string }>;
  authentication: {
    password: {
      signUp(provider: string, input: { identifier: string; password: string }): Promise<{ verificationRequired: true } | { principal: unknown }>;
      signIn(provider: string, input: { identifier: string; password: string }): Promise<{ principal: unknown }>;
    };
    session(): Promise<unknown | null>;
    signOut(): Promise<void>;
  };
}

export interface ExpoApplicationHostOptions {
  manifest: {
    startRoute: string;
    navigation: { presentation: "embedded" | "tabs"; placement: "top" | "bottom" };
    routes: ReadonlyArray<{ name: string; surface: string; label: string; tab: boolean; requiredCapability: string | null; public?: boolean | undefined; tabRoles: readonly string[] }>;
    optimisticActions?: Readonly<Record<string, { query: string; itemField: string; inputName: string }>> | undefined;
    surfaceQueries: Readonly<Record<string, ExpoSurfaceQuery>>;
    authentication?: {
      providers: ReadonlyArray<{ kind: "password" | "oidc"; name: string }>;
      presentation?: {
        brand: string;
        signInTitle: string;
        signInCopy: string;
        signInSubmit: string;
        createAccount: string;
        signUpTitle: string;
        signUpCopy: string;
        signUpSubmit: string;
        existingAccount: string;
        identifierLabel: string;
        passwordLabel: string;
      };
    } | null;
    security: { roleCapabilities: Readonly<Record<string, readonly string[]>> };
  };
  ui: unknown;
  componentCatalog: ExpoComponentCatalog;
  rendererTemplatePackage: RendererTemplatePackage;
  templateMode: string;
  projectStyles: unknown;
  shellStyles: unknown;
  breakpoints?: Readonly<Record<string, number>> | undefined;
  createApplicationClient(): ExpoApplicationClient;
  mountRenderer?: typeof mountExpoRenderer | undefined;
  loadImagePicker?: (() => Promise<Pick<typeof import("expo-image-picker"), "launchImageLibraryAsync">>) | undefined;
}

interface ExpoShellStyles {
    applicationRoot: object;
    /** The column screens render into; older generated styles omit it. */
    content?: object | undefined;
    tabBar: object;
    tab: object;
    tabSelected: object;
    tabText: object;
    tabTextSelected: object;
}

/** Maps a generated application contract onto Expo primitives. */
export function startExpoApplication(options: ExpoApplicationHostOptions): () => void {
  if (!options.projectStyles || typeof options.projectStyles !== "object") {
    throw new TypeError("Expo application host requires generated project styles");
  }
  if (!options.shellStyles || typeof options.shellStyles !== "object") {
    throw new TypeError("Expo application host requires generated shell styles");
  }
  const projectStyles = options.projectStyles as Readonly<Record<string, unknown>>;
  const shellStyles = options.shellStyles as ExpoShellStyles;
  const ui = parseUiIr(options.ui);
  const theme = ui.themes[0];
  if (!theme) throw new Error("Expo application host requires a generated theme");
  const routes = options.manifest.routes;
  const startRoute = routes.find((route) => route.name === options.manifest.startRoute) ?? routes[0];
  if (!startRoute) throw new Error("Generated application requires at least one route");
  const authentication = options.manifest.authentication;
  if (authentication && (!authentication.presentation || !authentication.providers.some((candidate) => candidate.kind === "password"))) {
    throw new Error("Generated authentication requires presentation copy and a supported provider");
  }
  const client = options.createApplicationClient();
  const mountRenderer = options.mountRenderer ?? mountExpoRenderer;
  const collections = new Map<string, RuntimePaginatedCollection<Record<string, unknown>>>();
  const components = Object.fromEntries(
    ui.surfaces.filter((surface) => surface.kind === "component").map((surface) => [surface.id, surface.nodes]),
  );
  const actionState = createRuntimeActionStateStore();
  const target = createExpoRendererTarget();
  const initialWindow = Dimensions.get("window");
  const colorScheme = (value: ReturnType<typeof Appearance.getColorScheme>) =>
    value === "light" || value === "dark" ? value : null;
  const safeArea = createExpoMutableValueSource({ top: 0, right: 0, bottom: 0, left: 0 });
  const keyboard = createExpoMutableValueSource({ visible: false, height: 0 });
  const appearance = createExpoMutableValueSource(colorScheme(Appearance.getColorScheme()));
  const viewport = createExpoMutableValueSource({
    width: initialWindow.width,
    height: initialWindow.height,
    scale: initialWindow.scale,
    fontScale: initialWindow.fontScale,
  });
  const environment = createExpoEnvironmentBridge({ safeArea, keyboard, appearance, viewport });
  const nativeSubscriptions = [Dimensions.addEventListener("change", ({ window }) => viewport.set({
    width: window.width,
    height: window.height,
    scale: window.scale,
    fontScale: window.fontScale,
  })), Appearance.addChangeListener(({ colorScheme: value }) => appearance.set(colorScheme(value))),
  Keyboard.addListener("keyboardDidShow", (event) => keyboard.set({
    visible: true,
    height: event.endCoordinates.height,
  })), Keyboard.addListener("keyboardDidHide", () => keyboard.set({ visible: false, height: 0 }))];

  let activeRenderer: ReactiveRendererInstance | undefined;
  let activeModel: RuntimeReactiveViewModel | undefined;
  let activePrincipal: { id: string; roles: string[]; claims?: Readonly<Record<string, unknown>> } | null = null;
  let activeRouteName = routes[0]!.name;
  let disposed = false;
  const routeListeners = new Set<() => void>();
  // Where a signed-out person was headed when a protected route asked them to
  // sign in; the shell shows the sign-in screen while this is set.
  let pendingSignIn: { route: (typeof routes)[number]; parameters: Record<string, string> } | undefined;
  const signInListeners = new Set<() => void>();
  const hasPublicRoutes = routes.some((route) => route.public);
  const cleanupActiveView = (): unknown => {
    const renderer = activeRenderer;
    const model = activeModel;
    activeRenderer = undefined;
    activeModel = undefined;
    let failure: unknown;
    const attempt = (operation: () => void) => {
      try {
        operation();
      } catch (error) {
        failure ??= error;
      }
    };
    attempt(() => renderer?.dispose());
    attempt(() => model?.dispose());
    return failure;
  };
  const cleanupMountedState = (): unknown => {
    let failure = cleanupActiveView();
    const attempt = (operation: () => void) => {
      try {
        operation();
      } catch (error) {
        failure ??= error;
      }
    };
    for (const collection of collections.values()) attempt(() => collection.dispose());
    collections.clear();
    return failure;
  };
  const capabilitiesFor = (principal: typeof activePrincipal): Set<string> => new Set(
    (principal?.roles ?? []).flatMap((role) => options.manifest.security.roleCapabilities[role] ?? []),
  );
  const routeAllowed = (route: (typeof routes)[number]): boolean => {
    if (!options.manifest.authentication || route.public) return true;
    if (!activePrincipal) return false;
    return !route.requiredCapability || capabilitiesFor(activePrincipal).has(route.requiredCapability);
  };

  // Each list a screen reads is one collection, keyed by screen and list
  // name; the binding and route arguments it was loaded with travel with it.
  const collectionBindings = new Map<string, ExpoSurfaceQuery>();
  const collectionArguments = new Map<string, string>();
  const loadCollection = (key: string, binding: ExpoSurfaceQuery, parameters: Readonly<Record<string, string>>) => {
    const fromRoute = runtimeRouteQueryArguments(parameters, binding.routeArguments);
    const argumentsKey = JSON.stringify(fromRoute);
    const existing = collections.get(key);
    if (existing && collectionArguments.get(key) === argumentsKey) return existing;
    // Another record opened on the same screen: load its data afresh.
    existing?.dispose();
    const collection = createRuntimePaginatedCollection<Record<string, unknown>>({
      id: key,
      pageSize: binding.pageSize,
      load: ({ limit, offset }) => client.query(binding.query, {
        ...binding.defaults,
        ...fromRoute,
        limit,
        offset,
      }),
    });
    collections.set(key, collection);
    collectionBindings.set(key, binding);
    collectionArguments.set(key, argumentsKey);
    void collection.loadInitial();
    return collection;
  };
  const collectionsFor = (surfaceName: string, parameters: Readonly<Record<string, string>>) => {
    const binding = options.manifest.surfaceQueries[surfaceName];
    if (!binding) return { data: undefined, named: {} as Record<string, RuntimePaginatedCollection<Record<string, unknown>>> };
    return {
      data: loadCollection(surfaceName, binding, parameters),
      named: Object.fromEntries(Object.entries(binding.additional ?? {}).map(([name, more]) =>
        [name, loadCollection(`${surfaceName}:${name}`, more, parameters)])),
    };
  };

  const mountRoute = (route: (typeof routes)[number], parameters: Readonly<Record<string, string>> = {}) => {
    if (disposed) return;
    if (!routeAllowed(route)) throw new Error(`Generated route ${route.name} is not available to the current principal`);
    const surface = ui.surfaces.find((candidate) => candidate.name === route.surface);
    if (!surface) throw new Error(`Generated route ${route.name} cannot resolve surface ${route.surface}`);
    const cleanupFailure = cleanupActiveView();
    if (cleanupFailure !== undefined) throw cleanupFailure;
    const { data, named } = collectionsFor(surface.name, parameters);
    // Local state lives for as long as the screen is mounted.
    const localState = createRuntimeMutableReactiveValue<Record<string, unknown>>({});
    const session = activePrincipal
      ? { principal: { ...activePrincipal.claims, id: activePrincipal.id, roles: activePrincipal.roles } }
      : undefined;
    const model = createRuntimeReactiveViewModel(surface.nodes, {
      roots: { ...named, ...(data ? { data } : {}), ...(session ? { session } : {}), state: localState, route: parameters },
      components,
      actionState,
    });
    activeModel = model;
    activeRenderer = mountRenderer(
      model,
      { surfaceId: surface.id, surfaceName: surface.name, capabilities: ui.capabilities },
      target,
      {
        dispatch: async (command: Extract<RendererCommand, { kind: "action" }>) => {
          const invocation = actionState.begin(command.action, command.input);
          const optimistic = beginRuntimeOptimisticHide(
            [...collections].flatMap(([name, collection]) => {
              const binding = collectionBindings.get(name);
              return binding ? [{ query: binding.query, collection }] : [];
            }),
            options.manifest.optimisticActions?.[command.action],
            command.input,
          );
          try {
            const result = await client.action(command.action, command.input);
            invocation.succeed(result);
            await Promise.all([data, ...Object.values(named)].map((collection) => collection?.refresh()));
          } catch (error) {
            invocation.fail(error);
            await optimistic.rollback();
            throw error;
          }
        },
        navigate: (command: Extract<RendererCommand, { kind: "navigation" }>) => {
          const parameters = Object.fromEntries(
            Object.entries(command.arguments).map(([name, value]) => [name, String(value)]),
          );
          const wanted = routes.find((candidate) => candidate.name === command.route);
          if (wanted && !activePrincipal && !routeAllowed(wanted) && options.manifest.authentication) {
            pendingSignIn = { route: wanted, parameters };
            for (const listener of signInListeners) listener();
            return;
          }
          const next = wanted && routeAllowed(wanted) ? wanted : undefined;
          if (!next) throw new Error(`Unknown generated route ${command.route}`);
          mountRoute(next, parameters);
        },
        setState: (command: Extract<RendererCommand, { kind: "state" }>) => {
          const current = localState.read();
          if (Object.is(current[command.field], command.value)) return;
          localState.set({ ...current, [command.field]: command.value });
        },
        uploadAsset: (asset, selection) => client.uploadAsset(asset, selection),
      },
      {
        package_: options.rendererTemplatePackage,
        theme,
        mode: options.templateMode,
        catalog: options.componentCatalog,
        styles: projectStyles,
        currentRoute: route.name,
        resolveAssetSource: client.resolveAssetSource,
        resolveStaticAssetSource: client.assetUrl,
        assetPicker: {
          select: async ({ mediaTypes }) => {
            // Keep optional native capabilities out of the application startup path.
            // Generated apps that declare upload UI install this module; other apps
            // never load it (and therefore do not require its native module).
            const ImagePicker = await (options.loadImagePicker?.() ?? import("expo-image-picker"));
            const result = await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ["images"],
              allowsEditing: false,
              quality: 1,
            });
            if (result.canceled || !result.assets[0]) return undefined;
            const selected = result.assets[0];
            const response = selected.file ?? await fetch(selected.uri);
            const bytes = response instanceof Blob
              ? response
              : new Uint8Array(await response.arrayBuffer());
            const contentType = (selected.mimeType ?? (response instanceof Blob ? response.type : "") ?? "").toLowerCase() || mediaTypes[0] || "application/octet-stream";
            return {
              filename: selected.fileName ?? `upload.${contentType.split("/")[1] ?? "bin"}`,
              contentType,
              size: selected.fileSize ?? (bytes instanceof Uint8Array ? bytes.byteLength : bytes.size),
              bytes,
              previewUri: selected.uri,
            };
          },
        },
        primitives: {
          View,
          Text,
          Pressable,
          ScrollView,
          Image,
          VirtualizedList,
          TextInput,
          Switch,
          DateTimePicker: DateTimePicker as unknown as ElementType,
        },
        environment,
        ...(options.breakpoints ? { breakpoints: options.breakpoints } : {}),
        appearanceModes: { light: "light", dark: "dark" },
        embeddedNavigation: options.manifest.navigation.presentation === "tabs" ? "suppress" : "render",
      },
    );
    activeRouteName = route.name;
    for (const listener of routeListeners) listener();
  };

  const RendererRoot = createExpoRendererRootComponent(target, {
    environment,
    primitives: { View, ScrollView },
  });

  function ApplicationRoot() {
    const [selectedRoute, setSelectedRoute] = useState(activeRouteName);
    const [principal, setPrincipal] = useState<typeof activePrincipal | undefined>(undefined);
    const [signUp, setSignUp] = useState(false);
    const [signingIn, setSigningIn] = useState(false);
    useEffect(() => {
      const listener = () => setSigningIn(pendingSignIn !== undefined);
      signInListeners.add(listener);
      return () => { signInListeners.delete(listener); };
    }, []);
    const [identifier, setIdentifier] = useState("");
    const [password, setPassword] = useState("");
    const [authenticationError, setAuthenticationError] = useState<string | undefined>();
    const mounted = useRef(false);
    const authenticationSubmission = useRef(0);
    useEffect(() => {
      mounted.current = true;
      const listener = () => setSelectedRoute(activeRouteName);
      routeListeners.add(listener);
      return () => { routeListeners.delete(listener); };
    }, []);
    useEffect(() => {
      let cancelled = false;
      if (!options.manifest.authentication) {
        activePrincipal = null;
        mountRoute(startRoute!);
        setPrincipal(null);
      } else {
        void client.authentication.session().then((value) => {
          if (cancelled || disposed) return;
          activePrincipal = value as typeof activePrincipal;
          setPrincipal(activePrincipal);
          if (activePrincipal || hasPublicRoutes) {
            const available = routes.filter(routeAllowed);
            const initial = available.find((route) => route.name === options.manifest.startRoute) ?? available[0];
            if (!initial) throw new Error("The current principal has no generated application route");
            mountRoute(initial);
          }
        }).catch((error) => {
          if (cancelled || disposed) return;
          activePrincipal = null;
          setPrincipal(null);
          setAuthenticationError(error instanceof Error ? error.message : String(error));
        });
      }
      return () => {
        cancelled = true;
        mounted.current = false;
        authenticationSubmission.current += 1;
        const failure = cleanupMountedState();
        if (failure !== undefined) throw failure;
      };
    }, []);
    if (authentication && principal === undefined) return createElement(
      View,
      { style: [shellStyles.applicationRoot, { alignItems: "center", justifyContent: "center" }] },
      createElement(Text, null, authentication.presentation?.brand ?? "Loading"),
    );
    // Signed out, public routes show; sign-in appears when it is needed.
    if (authentication && !principal && (!hasPublicRoutes || signingIn)) {
      const copy = authentication.presentation;
      const provider = authentication.providers.find((candidate) => candidate.kind === "password");
      if (!copy || !provider) throw new Error("Generated authentication requires presentation copy and a supported provider");
      const submit = async () => {
        const submission = authenticationSubmission.current + 1;
        authenticationSubmission.current = submission;
        setAuthenticationError(undefined);
        try {
          const result = signUp
            ? await client.authentication.password.signUp(provider.name, { identifier, password })
            : await client.authentication.password.signIn(provider.name, { identifier, password });
          if (!mounted.current || disposed || authenticationSubmission.current !== submission) return;
          if ("verificationRequired" in result) {
            setAuthenticationError(copy.signUpCopy);
            return;
          }
          activePrincipal = result.principal as typeof activePrincipal;
          setPrincipal(activePrincipal);
          const pending = pendingSignIn;
          pendingSignIn = undefined;
          setSigningIn(false);
          if (pending && routeAllowed(pending.route)) {
            mountRoute(pending.route, pending.parameters);
            return;
          }
          const available = routes.filter(routeAllowed);
          const initial = available.find((route) => route.name === options.manifest.startRoute) ?? available[0];
          if (!initial) throw new Error("The current principal has no generated application route");
          mountRoute(initial);
        } catch (error) {
          if (!mounted.current || disposed || authenticationSubmission.current !== submission) return;
          setAuthenticationError(error instanceof Error ? error.message : String(error));
        }
      };
      return createElement(
        View,
        { style: [shellStyles.applicationRoot, { padding: 32, justifyContent: "center", gap: 16 }] },
        createElement(Text, { style: { fontSize: 32, fontWeight: "700" } }, signUp ? copy.signUpTitle : copy.signInTitle),
        createElement(Text, null, authenticationError ?? (signUp ? copy.signUpCopy : copy.signInCopy)),
        createElement(TextInput, { value: identifier, onChangeText: setIdentifier, placeholder: copy.identifierLabel, autoCapitalize: "none", keyboardType: "email-address", style: { minHeight: 48, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12 } }),
        createElement(TextInput, { value: password, onChangeText: setPassword, placeholder: copy.passwordLabel, secureTextEntry: true, style: { minHeight: 48, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12 } }),
        createElement(Pressable, { onPress: () => void submit(), style: { minHeight: 48, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: "#17231e" } }, createElement(Text, { style: { color: "white", fontWeight: "700" } }, signUp ? copy.signUpSubmit : copy.signInSubmit)),
        createElement(Pressable, { onPress: () => setSignUp((value) => !value), style: { minHeight: 44, alignItems: "center", justifyContent: "center" } }, createElement(Text, null, signUp ? copy.existingAccount : copy.createAccount)),
      );
    }
    const tabs = options.manifest.navigation.presentation === "tabs"
      ? routes.filter((route) => route.tab && routeAllowed(route) && (route.tabRoles.length === 0 || route.tabRoles.some((role) => activePrincipal?.roles.includes(role))))
      : [];
    const tabBar = tabs.length === 0 ? null : createElement(
      View,
      { accessibilityRole: "tablist", style: shellStyles.tabBar },
      ...tabs.map((route) => {
        const selected = route.name === selectedRoute;
        return createElement(
          Pressable,
          {
            key: route.name,
            accessibilityRole: "tab",
            accessibilityState: { selected },
            onPress: () => mountRoute(route),
            style: [shellStyles.tab, selected && shellStyles.tabSelected],
          },
          createElement(Text, {
            numberOfLines: 1,
            style: [shellStyles.tabText, selected && shellStyles.tabTextSelected],
          }, route.label),
        );
      }),
    );
    return createElement(
      View,
      { style: shellStyles.applicationRoot },
      options.manifest.navigation.placement === "top" ? tabBar : null,
      createElement(View, { style: shellStyles.content ?? { flex: 1 } }, createElement(RendererRoot, { key: selectedRoute })),
      options.manifest.navigation.placement === "bottom" ? tabBar : null,
    );
  }

  registerRootComponent(ApplicationRoot);
  return () => {
    if (disposed) return;
    disposed = true;
    let failure = cleanupMountedState();
    routeListeners.clear();
    for (const subscription of nativeSubscriptions) {
      try {
        subscription.remove();
      } catch (error) {
        failure ??= error;
      }
    }
    try {
      environment.dispose();
    } catch (error) {
      failure ??= error;
    }
    if (failure !== undefined) throw failure;
  };
}
