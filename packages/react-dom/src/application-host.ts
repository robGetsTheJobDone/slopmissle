import type { RendererCommand, ReactiveRendererInstance } from "@slopmissle/renderer";
import type { RendererTemplatePackage } from "@slopmissle/renderer-template";
import {
  createRuntimeActionStateStore,
  beginRuntimeOptimisticHide,
  createRuntimePaginatedCollection,
  readRuntimeRouteParameters,
  runtimeRouteQueryArguments,
  createRuntimeMutableReactiveValue,
  createRuntimeReactiveViewModel,
  type RuntimePaginatedCollection,
  type RuntimeReactiveViewModel,
} from "@slopmissle/runtime";
import { parseUiIr } from "@slopmissle/ui";
import {
  mountReactDomRenderer,
  type ReactDomComponentCatalog,
} from "./index.js";

export interface ReactDomApplicationEvent {
  revision: number;
  invalidates: readonly string[];
}

export interface ReactDomApplicationClient {
  query<TResult>(name: string, input: Readonly<Record<string, unknown>>): Promise<TResult>;
  action<TResult>(name: string, input: Readonly<Record<string, unknown>>): Promise<TResult>;
  assetUrl(source: string): string;
  resolveAssetSource(source: string): Promise<{ uri: string; expiresAt?: number | undefined }>;
  uploadAsset(asset: string, input: { filename: string; contentType: string; size: number; bytes: Blob | Uint8Array }): Promise<{ id: string }>;
  subscribe?(listener: (event: ReactDomApplicationEvent) => void): () => void;
  authentication: {
    password: {
      signUp(provider: string, input: { identifier: string; password: string }): Promise<{ verificationRequired: true } | { principal: unknown }>;
      signIn(provider: string, input: { identifier: string; password: string }): Promise<{ principal: unknown }>;
    };
    session(): Promise<unknown | null>;
    signOut(): Promise<void>;
  };
}

interface ReactDomApplicationRoute {
  name: string;
  path: string;
  surface: string;
  requiredCapability: string | null;
  /** Reachable without signing in. */
  public?: boolean | undefined;
  tabRoles: readonly string[];
}

interface ReactDomSurfaceQuery {
  query: string;
  defaults: Record<string, string | number | boolean | null>;
  pageSize: number;
  routeArguments?: Readonly<Record<string, "string" | "integer" | "decimal" | "boolean">> | undefined;
  additional?: Readonly<Record<string, ReactDomSurfaceQuery>> | undefined;
}

export interface ReactDomApplicationHostOptions {
  manifest: {
    applicationName: string;
    startRoute: string;
    routes: readonly ReactDomApplicationRoute[];
    designSystem?: { id: string; defaultMode: string } | null;
    optimisticActions?: Readonly<Record<string, { query: string; itemField: string; inputName: string }>> | undefined;
    surfaceQueries: Readonly<Record<string, ReactDomSurfaceQuery>>;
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
  componentCatalog: ReactDomComponentCatalog;
  rendererTemplatePackage: RendererTemplatePackage;
  templateMode: string;
  createApplicationClient(): ReactDomApplicationClient;
  mountRenderer?: typeof mountReactDomRenderer | undefined;
}

function routePath(
  routes: readonly ReactDomApplicationRoute[],
  name: string,
  arguments_: Readonly<Record<string, unknown>>,
): string {
  const route = routes.find((candidate) => candidate.name === name);
  if (!route) throw new Error(`Unknown generated route ${name}`);
  return route.path.replace(/:([A-Za-z][A-Za-z0-9_]*)/g, (_match, parameter: string) => {
    const value = arguments_[parameter];
    if (value === undefined || value === null) {
      throw new Error(`Route ${name} requires ${parameter}`);
    }
    return encodeURIComponent(String(value));
  });
}

function matchRoute(
  routes: readonly ReactDomApplicationRoute[],
  pathname: string,
): ReactDomApplicationRoute | undefined {
  const actual = pathname.split("/").filter(Boolean);
  return routes.find((route) => {
    const expected = route.path.split("/").filter(Boolean);
    if (expected.length !== actual.length) return false;
    try {
      return expected.every((segment, index) =>
        segment.startsWith(":") || decodeURIComponent(actual[index] ?? "") === segment
      );
    } catch {
      return false;
    }
  });
}

/** Maps generated application contracts onto browser and React DOM primitives. */
export function startReactDomApplication(options: ReactDomApplicationHostOptions): () => void {
  const ui = parseUiIr(options.ui);
  const target = globalThis.document.getElementById("root");
  if (!target) throw new Error("React DOM application host cannot find root");
  const theme = ui.themes[0];
  if (!theme) throw new Error("React DOM application host requires a generated theme");
  const routes = options.manifest.routes;
  const client = options.createApplicationClient();
  const mountRenderer = options.mountRenderer ?? mountReactDomRenderer;

  // The language being read: what the person chose last time, else the best
  // match for their browser, else the language the screens are written in.
  const localization = ui.localization;
  const localeStorageKey = `slopmissle.locale.${options.manifest.applicationName}`;
  const supportedLocale = (candidate: string | null | undefined): string | undefined => {
    if (!localization || !candidate) return undefined;
    if (localization.locales.includes(candidate)) return candidate;
    const language = candidate.split("-", 1)[0]!.toLowerCase();
    return localization.locales.find((locale) => locale.split("-", 1)[0]!.toLowerCase() === language);
  };
  const storedLocale = (): string | null => {
    try { return globalThis.localStorage?.getItem(localeStorageKey) ?? null; } catch { return null; }
  };
  let activeLocale: string | undefined = localization === undefined
    ? undefined
    : supportedLocale(storedLocale())
      ?? (globalThis.navigator?.languages ?? []).map(supportedLocale).find((locale) => locale !== undefined)
      ?? localization.defaultLocale;
  const translate = (text: string): string =>
    localization === undefined || activeLocale === undefined || activeLocale === localization.defaultLocale
      ? text
      : localization.messages[activeLocale]?.[text] ?? text;
  if (activeLocale !== undefined) globalThis.document.documentElement.lang = activeLocale;
  let currentRoute: ReactDomApplicationRoute | undefined;
  const collections = new Map<string, RuntimePaginatedCollection<Record<string, unknown>>>();
  const components = Object.fromEntries(
    ui.surfaces.filter((surface) => surface.kind === "component").map((surface) => [surface.id, surface.nodes]),
  );
  const actionState = createRuntimeActionStateStore();
  let activeRenderer: ReactiveRendererInstance | undefined;
  let activeModel: RuntimeReactiveViewModel | undefined;
  let principal: { id: string; roles: string[]; claims?: Readonly<Record<string, unknown>> } | null = null;
  let disposed = false;

  globalThis.document.title = options.manifest.applicationName;
  if (options.manifest.designSystem) {
    globalThis.document.documentElement.dataset.slopmissleDesignSystem = options.manifest.designSystem.id;
    globalThis.document.documentElement.dataset.slopmissleDesignMode = options.manifest.designSystem.defaultMode;
  }

  // The path parameters each cached collection was loaded with.
  // Each list a screen reads is one collection, keyed by screen and list
  // name; the binding and path parameters it was loaded with travel with it.
  const collectionBindings = new Map<string, ReactDomSurfaceQuery>();
  const collectionArguments = new Map<string, string>();
  const loadCollection = (key: string, binding: ReactDomSurfaceQuery, parameters: Readonly<Record<string, string>>) => {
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

  const capabilitiesFor = (value: typeof principal): Set<string> => new Set(
    (value?.roles ?? []).flatMap((role) => options.manifest.security.roleCapabilities[role] ?? []),
  );
  const routeAllowed = (route: ReactDomApplicationRoute): boolean => {
    if (!options.manifest.authentication || route.public) return true;
    if (!principal) return false;
    return !route.requiredCapability || capabilitiesFor(principal).has(route.requiredCapability);
  };

  const mountRoute = (route: ReactDomApplicationRoute): void => {
    if (disposed) return;
    if (!routeAllowed(route)) throw new Error(`Generated route ${route.name} is not available to the current principal`);
    const surface = ui.surfaces.find((candidate) => candidate.name === route.surface);
    if (!surface) throw new Error(`Generated route ${route.name} cannot resolve surface ${route.surface}`);
    currentRoute = route;
    activeRenderer?.dispose();
    activeModel?.dispose();
    const parameters = readRuntimeRouteParameters(route.path, globalThis.location.pathname) ?? {};
    const { data, named } = collectionsFor(surface.name, parameters);
    const session = principal
      ? { principal: { ...principal.claims, id: principal.id, roles: principal.roles } }
      : undefined;
    // Local state lives for as long as the surface is mounted. Fields are read
    // back in expressions as `state.<field>`.
    const localState = createRuntimeMutableReactiveValue<Record<string, unknown>>({});
    const model = createRuntimeReactiveViewModel(surface.nodes, {
      roots: { ...named, ...(data ? { data } : {}), ...(session ? { session } : {}), state: localState, route: parameters },
      components,
      actionState,
      ...(activeLocale === undefined ? {} : {
        locale: activeLocale,
        translate,
        // Messages raised by the server are written in the default language too.
        errorMessage: (error: unknown) =>
          error instanceof Error ? translate(error.message) : error === undefined ? "" : translate("Action failed"),
      }),
    });
    const navigation = {
      href: (command: Extract<RendererCommand, { kind: "navigation" }>) =>
        routePath(routes, command.route, command.arguments),
      navigate: (command: Extract<RendererCommand, { kind: "navigation" }>) => {
        const path = routePath(routes, command.route, command.arguments);
        const target_ = routes.find((candidate) => candidate.name === command.route);
        if (target_ && !principal && !routeAllowed(target_) && options.manifest.authentication) {
          globalThis.history.pushState({}, "", path);
          renderAuthentication();
          return;
        }
        const next = target_ && routeAllowed(target_) ? target_ : undefined;
        if (!next) throw new Error(`Unknown generated route ${command.route}`);
        globalThis.history.pushState({}, "", path);
        mountRoute(next);
      },
    };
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
        navigate: navigation.navigate,
        setLocale: (command: Extract<RendererCommand, { kind: "locale" }>) => {
          const next = supportedLocale(command.locale);
          if (next === undefined || next === activeLocale) return;
          activeLocale = next;
          try { globalThis.localStorage?.setItem(localeStorageKey, next); } catch { /* private mode: keep it for this visit */ }
          globalThis.document.documentElement.lang = next;
          // Every authored string on the screen changes, so the screen is rebuilt.
          // Not from inside the click that asked for it: let that event finish.
          const route = currentRoute;
          if (route) queueMicrotask(() => mountRoute(route));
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
        navigation,
        resolveAssetSource: client.resolveAssetSource,
      },
    );
    globalThis.document.documentElement.dataset.slopmissleRoute = route.name;
  };

  const mountInitialRoute = () => {
    // Opening a protected address while signed out asks for sign-in first;
    // the address stays, so signing in lands on it.
    const wanted = matchRoute(routes, globalThis.location.pathname);
    if (wanted && !principal && !routeAllowed(wanted) && options.manifest.authentication) {
      renderAuthentication();
      return;
    }
    const available = routes.filter(routeAllowed);
    const startRoute = available.find((route) => route.name === options.manifest.startRoute) ?? available[0];
    if (!startRoute) throw new Error("The current principal has no generated application route");
    const matched = matchRoute(available, globalThis.location.pathname);
    const initialRoute = matched ?? startRoute;
    if (!matched) globalThis.history.replaceState({}, "", initialRoute.path);
    mountRoute(initialRoute);
  };
  const authentication = options.manifest.authentication;
  if (authentication && (!authentication.presentation || !authentication.providers.some((candidate) => candidate.kind === "password"))) {
    throw new Error("Generated authentication requires presentation copy and a supported provider");
  }
  const renderAuthentication = (message?: string) => {
    if (disposed) return;
    const copy = authentication?.presentation;
    const provider = authentication?.providers.find((candidate) => candidate.kind === "password");
    if (!copy || !provider) throw new Error("Generated authentication requires presentation copy and a supported provider");
    activeRenderer?.dispose();
    activeModel?.dispose();
    target.replaceChildren();
    let signUp = false;
    const render = () => {
      target.replaceChildren();
      // Class names match the template's authentication stylesheet; the inline
      // layout keeps the form usable when a template ships no such sheet.
      const shell = globalThis.document.createElement("div");
      shell.className = "slopmissle-auth-shell";
      const card = globalThis.document.createElement("section");
      card.className = "slopmissle-auth-card";
      card.style.cssText = "max-width:28rem;margin:10vh auto;padding:2rem";
      const form = globalThis.document.createElement("form");
      form.className = "slopmissle-auth-form";
      form.dataset.slopmissleAuthentication = signUp ? "sign-up" : "sign-in";
      form.style.cssText = "display:grid;gap:1rem";
      const heading = globalThis.document.createElement("h1");
      heading.textContent = signUp ? copy.signUpTitle : copy.signInTitle;
      const description = globalThis.document.createElement("p");
      description.textContent = message ?? (signUp ? copy.signUpCopy : copy.signInCopy);
      const identifier = globalThis.document.createElement("input");
      identifier.name = "identifier";
      identifier.type = "email";
      identifier.required = true;
      identifier.placeholder = copy.identifierLabel;
      const password = globalThis.document.createElement("input");
      password.name = "password";
      password.type = "password";
      password.required = true;
      password.placeholder = copy.passwordLabel;
      const submit = globalThis.document.createElement("button");
      submit.type = "submit";
      submit.className = "slopmissle-auth-button";
      submit.textContent = signUp ? copy.signUpSubmit : copy.signInSubmit;
      const toggle = globalThis.document.createElement("button");
      toggle.type = "button";
      toggle.className = "slopmissle-auth-button secondary";
      toggle.textContent = signUp ? copy.existingAccount : copy.createAccount;
      toggle.onclick = () => { signUp = !signUp; render(); };
      form.append(heading, description, identifier, password, submit, toggle);
      card.append(form);
      shell.append(card);
      form.onsubmit = (event) => {
        event.preventDefault();
        submit.disabled = true;
        const operation = signUp
          ? client.authentication.password.signUp(provider.name, { identifier: identifier.value, password: password.value })
          : client.authentication.password.signIn(provider.name, { identifier: identifier.value, password: password.value });
        void operation.then((result) => {
          if (disposed) return;
          if ("verificationRequired" in result) { renderAuthentication(copy.signUpCopy); return; }
          principal = result.principal as typeof principal;
          mountInitialRoute();
        }).catch((error) => renderAuthentication(error instanceof Error ? error.message : String(error)));
      };
      target.append(shell);
    };
    render();
  };
  if (authentication) {
    void client.authentication.session().then((value) => {
      if (disposed) return;
      principal = value as typeof principal;
      // Signed out, an application with public routes still opens on them.
      if (principal || routes.some((route) => route.public)) mountInitialRoute(); else renderAuthentication();
    }).catch((error) => {
      if (!disposed) renderAuthentication(error instanceof Error ? error.message : String(error));
    });
  } else {
    mountInitialRoute();
  }
  const onPopState = () => {
    if (disposed) return;
    const available = routes.filter(routeAllowed);
    const fallback = available.find((route) => route.name === options.manifest.startRoute) ?? available[0];
    if (fallback) mountRoute(matchRoute(available, globalThis.location.pathname) ?? fallback);
  };
  globalThis.addEventListener("popstate", onPopState);
  const unsubscribe = client.subscribe?.((event) => {
    if (disposed) return;
    for (const [surfaceName, collection] of collections) {
      const binding = collectionBindings.get(surfaceName);
      if (binding && event.invalidates.includes(binding.query)) void collection.refresh();
    }
  });
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    let failure: unknown;
    const attempt = (operation: () => void) => {
      try {
        operation();
      } catch (error) {
        failure ??= error;
      }
    };
    attempt(() => unsubscribe?.());
    attempt(() => globalThis.removeEventListener("popstate", onPopState));
    attempt(() => globalThis.removeEventListener("pagehide", dispose));
    attempt(() => activeRenderer?.dispose());
    attempt(() => activeModel?.dispose());
    for (const collection of collections.values()) attempt(() => collection.dispose());
    collections.clear();
    if (failure !== undefined) throw failure;
  };
  globalThis.addEventListener("pagehide", dispose, { once: true });
  return dispose;
}
