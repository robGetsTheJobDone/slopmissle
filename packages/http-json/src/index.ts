import {
  AuthenticationRuntimeError,
  AssetRuntimeError,
  createRuntimeCancellationSource,
  RuntimeCodecError,
  RuntimeInvocationError,
  RuntimeRateLimitError,
  RuntimeTransportDispatchError,
  type RuntimeTransportManifest,
  type AuthenticationRuntime,
  type AssetRuntime,
  type AssetMetadata,
  type AssetUploadInput,
  type AuthenticationSessionCredential,
  type AuthenticationRegistrationResult,
} from "@slopmissle/runtime";
import type { ApplicationTargetContributor } from "@slopmissle/app-generator";

export type HttpJsonEntrypointKind = "query" | "action" | "job";
export type HttpJsonAuthenticationKind = HttpJsonEntrypointKind | "asset";

export interface HttpJsonRoute {
  method: "POST";
  path: string;
  kind: HttpJsonEntrypointKind;
  name: string;
  authenticated: boolean;
}

export interface HttpJsonDispatcher<TInvocation> {
  dispatch(invocation: TInvocation): Promise<unknown>;
}

export interface HttpJsonBindingInput<TInvocation> {
  manifest: RuntimeTransportManifest;
  dispatcher: HttpJsonDispatcher<TInvocation>;
}

export interface HttpJsonTransportBinding<TInvocation> {
  readonly manifest: RuntimeTransportManifest;
  readonly routes: readonly HttpJsonRoute[];
  handle(request: Request): Promise<Response>;
}

export interface HttpJsonAuthenticationContext {
  kind: HttpJsonAuthenticationKind;
  name: string;
  authenticated: boolean;
}

export interface HttpJsonTransportOptions {
  basePath?: string;
  authentication?: {
    runtime: AuthenticationRuntime;
    basePath?: string;
  };
  assets?: {
    runtime: AssetRuntime;
    basePath?: string;
    maximumProxyBytes?: number;
  };
  authenticate?(
    request: Request,
    context: HttpJsonAuthenticationContext,
  ): unknown | undefined | Promise<unknown | undefined>;
  correlationId?(request: Request): string | undefined;
  exposeInternalErrors?: boolean;
}

export interface HttpJsonTransportAdapter<TInvocation> {
  readonly name: string;
  bind(
    input: HttpJsonBindingInput<TInvocation>,
  ): HttpJsonTransportBinding<TInvocation>;
  unbind(binding: HttpJsonTransportBinding<TInvocation>): void;
}

export interface HttpJsonErrorBody {
  ok: false;
  error: {
    code: string;
    message: string;
    retryAfterMs?: number;
    issues?: readonly {
      path: string;
      code: string;
      expected: string;
    }[];
  };
}

export interface HttpJsonSuccessBody<TResult = unknown> {
  ok: true;
  result?: TResult;
}

export class HttpJsonResponseError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly issues?: HttpJsonErrorBody["error"]["issues"],
    readonly correlationId?: string,
  ) {
    super(message);
    this.name = "HttpJsonResponseError";
  }
}

export type HttpJsonFetch = (request: Request) => Promise<Response>;

export interface HttpJsonClientHeaderContext {
  kind: HttpJsonEntrypointKind;
  name: string;
}

export interface HttpJsonClientCallOptions {
  signal?: AbortSignal;
  deadlineAt?: number;
  idempotencyKey?: string;
  correlationId?: string;
  parentSpanId?: string;
  headers?: HeadersInit;
}

export interface HttpJsonClientTransportOptions {
  baseUrl: string;
  basePath?: string;
  fetch?: HttpJsonFetch;
  headers?:
    | HeadersInit
    | ((
        context: HttpJsonClientHeaderContext,
      ) => HeadersInit | Promise<HeadersInit>);
}

export interface HttpJsonClientTransport {
  invoke<TResult>(
    kind: HttpJsonEntrypointKind,
    name: string,
    input: unknown,
    options?: HttpJsonClientCallOptions,
  ): Promise<TResult>;
}

export interface HttpJsonAuthenticationClientOptions {
  baseUrl: string;
  basePath?: string;
  fetch?: HttpJsonFetch;
  wireFormat?: "runtime" | "generated";
  token?: {
    read(): string | undefined;
    write(value: string | undefined): void;
  };
}

export interface HttpJsonApplicationClient {
  query<TResult>(name: string, input: Readonly<Record<string, unknown>>): Promise<TResult>;
  action<TResult>(name: string, input: Readonly<Record<string, unknown>>): Promise<TResult>;
  assetUrl(source: string): string;
  resolveAssetSource(source: string): Promise<{ uri: string; expiresAt?: number | undefined }>;
  assets: HttpJsonAssetClient;
  uploadAsset(asset: string, input: AssetUploadInput & { bytes: Blob | Uint8Array }): Promise<AssetMetadata>;
  subscribe(listener: (event: HttpJsonApplicationEvent) => void): () => void;
  authentication: HttpJsonAuthenticationClient;
}

export interface HttpJsonApplicationEvent {
  revision: number;
  invalidates: readonly string[];
}

export function createHttpJsonApplicationClient(options: {
  baseUrl?: string;
  fetch?: HttpJsonFetch;
} = {}): HttpJsonApplicationClient {
  const environment = (globalThis as typeof globalThis & {
    process?: { env?: Record<string, string | undefined> };
    location?: { origin?: string };
  });
  const baseUrl = (
    options.baseUrl ??
    environment.process?.env?.SLOPMISSLE_API_URL ??
    environment.process?.env?.EXPO_PUBLIC_API_URL ??
    environment.location?.origin ??
    "http://127.0.0.1:4173"
  ).replace(/\/$/, "");
  const fetch_ = options.fetch ?? globalThis.fetch;
  const assetSources = new Map<string, {
    promise: Promise<{ uri: string; expiresAt?: number | undefined }>;
    expiresAt?: number | undefined;
  }>();
  let authenticationToken: string | undefined;
  const authentication = createHttpJsonAuthenticationClient({
    baseUrl,
    fetch: fetch_,
    token: {
      read: () => authenticationToken,
      write: (value) => {
        if (value !== authenticationToken) assetSources.clear();
        authenticationToken = value;
      },
    },
  });
  const authenticatedFetch: HttpJsonFetch = async (request) => {
    const target = new URL(request.url);
    if (!authenticationToken || target.origin !== new URL(baseUrl).origin) return fetch_(request);
    const headers = new Headers(request.headers);
    headers.set("authorization", `Bearer ${authenticationToken}`);
    return fetch_(new Request(request, { headers }));
  };
  const assets = createHttpJsonAssetClient({
    baseUrl,
    fetch: authenticatedFetch,
    // Direct grants may intentionally point at the application origin. They
    // are data-plane requests and must never inherit the application bearer.
    directFetch: fetch_,
  });
  const staticAssetSource = (source: string): string | undefined => {
    if (source.startsWith("/")) return `${baseUrl}${source}`;
    if (/^(?:https?:|data:|blob:|file:)/i.test(source)) return source;
    return undefined;
  };
  const resolveAssetSource: HttpJsonApplicationClient["resolveAssetSource"] = async (source) => {
    const staticSource = staticAssetSource(source);
    if (staticSource) return { uri: staticSource };
    const existing = assetSources.get(source);
    if (existing && (existing.expiresAt === undefined || existing.expiresAt > Date.now() + 30_000)) {
      return existing.promise;
    }
    if (existing) assetSources.delete(source);
    const pending = assets.beginDownload(source).then((grant) => ({
      uri: new URL(grant.url, baseUrl).toString(),
      expiresAt: grant.expiresAt,
    }));
    const entry = { promise: pending, expiresAt: undefined as number | undefined };
    assetSources.set(source, entry);
    if (assetSources.size > 256) assetSources.delete(assetSources.keys().next().value!);
    try {
      const resolved = await pending;
      entry.expiresAt = resolved.expiresAt;
      return resolved;
    } catch (error) {
      if (assetSources.get(source) === entry) assetSources.delete(source);
      throw error;
    }
  };
  const uploadAsset: HttpJsonApplicationClient["uploadAsset"] = async (asset, input) => {
    const { bytes, ...metadata } = input;
    const started = await assets.beginUpload(asset, metadata);
    const body: BodyInit = bytes instanceof Uint8Array
      ? bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
      : bytes;
    const uploaded = await assets.upload(started.grant, body);
    return uploaded ?? assets.completeUpload(started.metadata.id, input.checksum);
  };
  const invoke = async <TResult>(kind: "queries" | "actions", name: string, input: Readonly<Record<string, unknown>>) => {
    const headers = new Headers({ "content-type": "application/json" });
    if (authenticationToken) headers.set("authorization", `Bearer ${authenticationToken}`);
    const response = await fetch_(new Request(`${baseUrl}/api/${kind}/${encodeURIComponent(name)}`, {
      method: "POST",
      headers,
      body: JSON.stringify(input),
    }));
    const body = await response.json() as { result?: TResult; error?: string };
    if (!response.ok) throw new Error(body.error ?? `Request failed (${response.status})`);
    return ("result" in body ? body.result : body) as TResult;
  };
  return {
    authentication,
    assets,
    uploadAsset,
    resolveAssetSource,
    query: (name, input) => invoke("queries", name, input),
    action: (name, input) => invoke("actions", name, input),
    assetUrl: (source) => staticAssetSource(source) ?? source,
    subscribe: (listener) => {
      const EventSource_ = (globalThis as typeof globalThis & {
        EventSource?: new (url: string) => {
          onmessage: ((event: { data: string }) => void) | null;
          close(): void;
        };
      }).EventSource;
      if (!EventSource_) return () => {};
      const source = new EventSource_(`${baseUrl}/api/events`);
      let revision = 0;
      source.onmessage = (message) => {
        try {
          const candidate = record(JSON.parse(message.data));
          if (!candidate || !Number.isSafeInteger(candidate.revision) || (candidate.revision as number) <= revision ||
            !Array.isArray(candidate.invalidates) || candidate.invalidates.some((value) => typeof value !== "string")) return;
          const event = candidate as unknown as HttpJsonApplicationEvent;
          revision = event.revision;
          listener(event);
        } catch {
          // Malformed event-stream frames are ignored; a later revision can recover.
        }
      };
      return () => source.close();
    },
  };
}

export interface HttpJsonAuthenticationSession {
  principal: unknown;
  token?: string;
}

export interface HttpJsonAuthenticationClient {
  password: {
    signUp(provider: string, input: { identifier: string; password: string }): Promise<
      { verificationRequired: true } | HttpJsonAuthenticationSession
    >;
    signIn(provider: string, input: { identifier: string; password: string }): Promise<HttpJsonAuthenticationSession>;
    verify(provider: string, token: string): Promise<void>;
    requestReset(provider: string, identifier: string): Promise<void>;
    reset(provider: string, input: { token: string; password: string }): Promise<void>;
  };
  oidc: {
    start(provider: string, redirectUri: string): Promise<{ authorizationUrl: string; transaction: string }>;
    callback(provider: string, input: {
      redirectUri: string;
      transaction: string;
      parameters: Readonly<Record<string, string>>;
    }): Promise<HttpJsonAuthenticationSession>;
  };
  session(): Promise<unknown | null>;
  signOut(): Promise<void>;
}

export interface HttpJsonAssetClientOptions {
  baseUrl: string;
  basePath?: string;
  fetch?: HttpJsonFetch;
  directFetch?: HttpJsonFetch;
}

type HttpJsonAssetGrantBase = {
  assetId: string;
  url: string;
  expiresAt: number;
};

export type HttpJsonAssetTransferGrant = HttpJsonAssetGrantBase & (
  | { kind: "upload"; transfer: "proxy"; method: "PUT"; headers: Readonly<Record<string, string>>; fields?: never }
  | { kind: "upload"; transfer: "direct"; method: "PUT"; headers: Readonly<Record<string, string>>; fields?: never }
  | { kind: "upload"; transfer: "direct"; method: "POST"; headers: Readonly<Record<string, string>>; fields: Readonly<Record<string, string>> }
  | { kind: "download"; transfer: "proxy"; method: "GET"; headers?: Readonly<Record<string, string>>; fields?: never }
  | { kind: "download"; transfer: "direct"; method: "GET"; headers: Readonly<Record<string, string>>; fields?: never }
);

export interface HttpJsonAssetClient {
  beginUpload(asset: string, input: AssetUploadInput): Promise<{
    metadata: AssetMetadata;
    grant: HttpJsonAssetTransferGrant;
  }>;
  upload(grant: HttpJsonAssetTransferGrant, bytes: BodyInit): Promise<AssetMetadata | undefined>;
  completeUpload(assetId: string, checksum?: string): Promise<AssetMetadata>;
  metadata(assetId: string): Promise<AssetMetadata>;
  beginDownload(assetId: string): Promise<HttpJsonAssetTransferGrant>;
  download(grant: HttpJsonAssetTransferGrant): Promise<Response>;
  delete(assetId: string): Promise<AssetMetadata>;
}

class HttpJsonRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "HttpJsonRequestError";
  }
}

function normalizeBasePath(value: string | undefined): string {
  const candidate = value ?? "/runtime";
  if (candidate !== "" && !candidate.startsWith("/")) {
    throw new Error("HTTP/JSON basePath must start with /");
  }
  const normalized = candidate.length > 1
    ? candidate.replace(/\/+$/, "")
    : "";
  if (normalized.includes("?") || normalized.includes("#")) {
    throw new Error("HTTP/JSON basePath cannot contain a query or fragment");
  }
  return normalized;
}

function plural(kind: HttpJsonEntrypointKind): string {
  return kind === "query" ? "queries" : kind === "action" ? "actions" : "jobs";
}

function clientResponseError(
  response: Response,
  code: string,
  message: string,
  issues?: HttpJsonErrorBody["error"]["issues"],
): HttpJsonResponseError {
  return new HttpJsonResponseError(
    response.status,
    code,
    message,
    issues,
    response.headers.get("x-correlation-id") ?? undefined,
  );
}

export function createHttpJsonClientTransport(
  options: HttpJsonClientTransportOptions,
): HttpJsonClientTransport {
  const basePath = normalizeBasePath(options.basePath);
  const baseUrl = new URL(options.baseUrl);
  const fetchRequest: HttpJsonFetch = options.fetch ?? ((request) => fetch(request));
  return {
    async invoke<TResult>(
      kind: HttpJsonEntrypointKind,
      name: string,
      input: unknown,
      callOptions: HttpJsonClientCallOptions = {},
    ): Promise<TResult> {
      const configuredHeaders = typeof options.headers === "function"
        ? await options.headers({ kind, name })
        : options.headers;
      const headers = new Headers(configuredHeaders);
      if (callOptions.headers) {
        new Headers(callOptions.headers).forEach((value, key) => headers.set(key, value));
      }
      headers.set("content-type", "application/json");
      if (callOptions.correlationId) {
        headers.set("x-correlation-id", callOptions.correlationId);
      }
      if (callOptions.parentSpanId) {
        headers.set("x-parent-span-id", callOptions.parentSpanId);
      }
      if (callOptions.deadlineAt !== undefined) {
        if (!Number.isFinite(callOptions.deadlineAt) || callOptions.deadlineAt < 0) {
          throw new Error("HTTP/JSON client deadlineAt must be a non-negative epoch millisecond value");
        }
        headers.set("x-deadline-at", String(callOptions.deadlineAt));
      }
      if (callOptions.idempotencyKey) {
        headers.set("idempotency-key", callOptions.idempotencyKey);
      }
      const path = `${basePath}/${plural(kind)}/${encodeURIComponent(name)}`;
      const response = await fetchRequest(new Request(new URL(path, baseUrl), {
        method: "POST",
        headers,
        body: JSON.stringify({ input }),
        ...(callOptions.signal ? { signal: callOptions.signal } : {}),
      }));
      let body: unknown;
      try {
        body = await response.json();
      } catch {
        throw clientResponseError(
          response,
          "invalid_json_response",
          "HTTP/JSON response body is not valid JSON",
        );
      }
      const envelope = record(body);
      if (!envelope || typeof envelope.ok !== "boolean") {
        throw clientResponseError(
          response,
          "invalid_response_envelope",
          "HTTP/JSON response body is not a valid envelope",
        );
      }
      if (!envelope.ok || !response.ok) {
        const error = record(envelope.error);
        const code = typeof error?.code === "string"
          ? error.code
          : "invalid_error_response";
        const message = typeof error?.message === "string"
          ? error.message
          : "HTTP/JSON response did not contain a valid error";
        const issues = Array.isArray(error?.issues)
          ? error.issues.flatMap((issue) => {
              const candidate = record(issue);
              return candidate &&
                typeof candidate.path === "string" &&
                typeof candidate.code === "string" &&
                typeof candidate.expected === "string"
                ? [{
                    path: candidate.path,
                    code: candidate.code,
                    expected: candidate.expected,
                  }]
                : [];
            })
          : undefined;
        throw clientResponseError(response, code, message, issues);
      }
      return envelope.result as TResult;
    },
  };
}

export function createHttpJsonAuthenticationClient(
  options: HttpJsonAuthenticationClientOptions,
): HttpJsonAuthenticationClient {
  const baseUrl = new URL(options.baseUrl);
  const basePath = normalizeAuthenticationBasePath(options.basePath);
  const fetchRequest = options.fetch ?? ((request: Request) => fetch(request));
  const call = async <TResult>(
    path: string,
    input?: unknown,
    method = input === undefined ? "GET" : "POST",
  ): Promise<TResult> => {
    const headers = new Headers(input === undefined ? undefined : { "content-type": "application/json" });
    const token = options.token?.read();
    if (token) headers.set("authorization", `Bearer ${token}`);
    const response = await fetchRequest(new Request(new URL(`${basePath}${path}`, baseUrl), {
      method,
      credentials: "include",
      headers,
      ...(input === undefined
        ? {}
        : {
            body: JSON.stringify(options.wireFormat === "generated" ? input : { input }),
          }),
    }));
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw clientResponseError(response, "invalid_json_response", "Authentication response is not valid JSON");
    }
    const envelope = record(body);
    if (!envelope || (!("result" in envelope) && typeof envelope.ok !== "boolean")) {
      throw clientResponseError(response, "invalid_response_envelope", "Authentication response is not a valid envelope");
    }
    if (!response.ok || envelope.ok === false) {
      const error = record(envelope.error);
      throw clientResponseError(
        response,
        typeof error?.code === "string" ? error.code : "authentication_failed",
        typeof error?.message === "string" ? error.message : "Authentication failed",
      );
    }
    return envelope.result as TResult;
  };
  const providerPath = (kind: "password" | "oidc", provider: string, operation: string) =>
    `/${kind}/${encodeURIComponent(provider)}/${operation}`;
  return {
    password: {
      signUp: async (provider, input) => {
        const result = await call<{ verificationRequired: true } | HttpJsonAuthenticationSession>(providerPath("password", provider, "sign-up"), input);
        if ("token" in result && result.token) options.token?.write(result.token);
        return result;
      },
      signIn: async (provider, input) => {
        const result = await call<HttpJsonAuthenticationSession>(providerPath("password", provider, "sign-in"), input);
        if (result.token) options.token?.write(result.token);
        return result;
      },
      verify: async (provider, token) => { await call(providerPath("password", provider, "verify"), { token }); },
      requestReset: async (provider, identifier) => { await call(providerPath("password", provider, "request-reset"), { identifier }); },
      reset: async (provider, input) => { await call(providerPath("password", provider, "reset"), input); },
    },
    oidc: {
      start: (provider, redirectUri) => call(providerPath("oidc", provider, "start"), { redirectUri }),
      callback: async (provider, input) => {
        const result = await call<HttpJsonAuthenticationSession>(providerPath("oidc", provider, "callback"), input);
        if (result.token) options.token?.write(result.token);
        return result;
      },
    },
    session: async () => options.wireFormat === "generated"
      ? call<unknown | null>("/session")
      : (await call<{ principal: unknown | null }>("/session")).principal,
    signOut: async () => { await call("/sign-out", {}, "POST"); options.token?.write(undefined); },
  };
}

export function createHttpJsonAssetClient(
  options: HttpJsonAssetClientOptions,
): HttpJsonAssetClient {
  const baseUrl = new URL(options.baseUrl);
  const basePath = normalizeAssetBasePath(options.basePath);
  const fetchRequest = options.fetch ?? ((request: Request) => fetch(request));
  const fetchDirectRequest = options.directFetch ?? fetchRequest;
  const dataRecord = (value: unknown, label: string): Record<string, unknown> => {
    try {
      if (!value || typeof value !== "object" || Array.isArray(value) ||
        (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null)) {
        throw new TypeError(`Asset grant ${label} must be a plain object`);
      }
      if (Object.getOwnPropertySymbols(value).length > 0) {
        throw new TypeError(`Asset grant ${label} must contain only string-named data properties`);
      }
      const descriptors = Object.getOwnPropertyDescriptors(value);
      const result: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
      for (const [name, descriptor] of Object.entries(descriptors)) {
        if (!("value" in descriptor) || !descriptor.enumerable) {
          throw new TypeError(`Asset grant ${label} must contain only enumerable data properties`);
        }
        result[name] = descriptor.value;
      }
      return result;
    } catch (error) {
      if (error instanceof TypeError && error.message.startsWith("Asset grant ")) throw error;
      throw new TypeError(`Asset grant ${label} must be an inspectable plain object`);
    }
  };
  const stringRecord = (value: unknown, label: string, required: boolean): Readonly<Record<string, string>> | undefined => {
    if (value === undefined && !required) return undefined;
    const candidate = dataRecord(value, label);
    for (const [name, member] of Object.entries(candidate)) {
      if (!name || typeof member !== "string" || /[\r\n]/.test(name) || /[\r\n]/.test(member)) {
        throw new TypeError(`Asset grant ${label} must contain safe string names and values`);
      }
    }
    return candidate as Readonly<Record<string, string>>;
  };
  const assertGrant = (value: HttpJsonAssetTransferGrant, kind: "upload" | "download"): HttpJsonAssetTransferGrant => {
    const grant = dataRecord(value, "value") as HttpJsonAssetTransferGrant;
    if (grant.kind !== kind) throw new TypeError(`Expected an ${kind} grant`);
    if (grant.transfer !== "proxy" && grant.transfer !== "direct") throw new TypeError("Asset grant transfer must be proxy or direct");
    if (typeof grant.assetId !== "string" || !grant.assetId) throw new TypeError("Asset grant assetId must be a non-empty string");
    if (typeof grant.url !== "string" || !grant.url) throw new TypeError("Asset grant url must be a non-empty string");
    let target: URL;
    try {
      target = new URL(grant.url, baseUrl);
    } catch {
      throw new TypeError("Asset grant url must be a valid URL");
    }
    if (target.protocol !== "http:" && target.protocol !== "https:") throw new TypeError("Asset grant url must use HTTP or HTTPS");
    if (target.username || target.password) throw new TypeError("Asset grant url cannot contain user credentials");
    if (grant.transfer === "proxy") {
      if (target.origin !== baseUrl.origin || target.search || target.hash) throw new TypeError("Proxy asset grant url must be an unadorned same-origin route");
      const prefix = `${basePath}/${kind === "upload" ? "uploads" : "downloads"}/`;
      const token = target.pathname.startsWith(prefix) ? target.pathname.slice(prefix.length) : "";
      if (!token || token.includes("/")) throw new TypeError(`Proxy ${kind} grant url must target ${prefix}<token>`);
      try {
        decodeURIComponent(token);
      } catch {
        throw new TypeError(`Proxy ${kind} grant url must contain a valid token`);
      }
    }
    if (!Number.isFinite(grant.expiresAt) || grant.expiresAt <= Date.now()) {
      throw new HttpJsonResponseError(410, "asset_grant_expired", "Asset transfer grant has expired");
    }
    const headers = stringRecord(grant.headers, "headers", grant.kind === "upload" || grant.transfer === "direct");
    const fields = stringRecord(grant.fields, "fields", grant.kind === "upload" && grant.transfer === "direct" && grant.method === "POST");
    if (kind === "upload") {
      if (grant.transfer === "proxy" && grant.method !== "PUT") throw new TypeError("Proxy upload grants must use PUT");
      if (grant.transfer === "direct" && grant.method !== "PUT" && grant.method !== "POST") throw new TypeError("Direct upload grants must use PUT or POST");
      if (grant.method !== "POST" && fields !== undefined) throw new TypeError("Only direct POST upload grants may contain form fields");
      if (grant.transfer === "direct" && grant.method === "POST" && headers && new Headers(headers).has("content-type")) {
        throw new TypeError("Direct POST upload grants cannot override multipart Content-Type");
      }
    } else {
      if (grant.method !== "GET") throw new TypeError("Download grants must use GET");
      if (fields !== undefined) throw new TypeError("Download grants cannot contain form fields");
    }
    if (headers) new Headers(headers);
    return {
      ...grant,
      ...(headers === undefined ? {} : { headers }),
      ...(fields === undefined ? {} : { fields }),
    } as HttpJsonAssetTransferGrant;
  };
  const json = async <TResult>(path: string, method: string, input?: unknown): Promise<TResult> => {
    const response = await fetchRequest(new Request(new URL(`${basePath}${path}`, baseUrl), {
      method,
      credentials: "include",
      ...(input === undefined ? {} : {
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ input }),
      }),
    }));
    const body = await response.json().catch(() => undefined);
    const envelope = record(body);
    if (!response.ok || !envelope?.ok) {
      const error = record(envelope?.error);
      throw clientResponseError(
        response,
        typeof error?.code === "string" ? error.code : "asset_request_failed",
        typeof error?.message === "string" ? error.message : "Asset request failed",
      );
    }
    return envelope.result as TResult;
  };
  return {
    beginUpload: (asset, input) => json(`/${encodeURIComponent(asset)}/uploads`, "POST", input),
    async upload(value, bytes) {
      const grant = assertGrant(value, "upload");
      const headers = new Headers(grant.headers);
      let uploadBody = bytes;
      if (grant.transfer === "direct" && grant.method === "POST") {
        const form = new FormData();
        for (const [name, value] of Object.entries(grant.fields)) form.append(name, value);
        if (bytes instanceof Blob) form.append("file", bytes);
        else if (typeof bytes === "string" || bytes instanceof ArrayBuffer || ArrayBuffer.isView(bytes)) form.append("file", new Blob([bytes as BlobPart]));
        else throw new TypeError("Direct POST upload bytes must be a Blob, string, ArrayBuffer, or typed array");
        uploadBody = form;
      }
      const response = await (grant.transfer === "direct" ? fetchDirectRequest : fetchRequest)(new Request(new URL(grant.url, baseUrl), {
        method: grant.method,
        credentials: grant.transfer === "proxy" ? "include" : "omit",
        headers,
        body: uploadBody,
      }));
      if (grant.transfer === "direct") {
        if (!response.ok) throw clientResponseError(response, "asset_upload_failed", "Asset upload failed");
        return undefined;
      }
      const body = await response.json().catch(() => undefined);
      const envelope = record(body);
      if (!response.ok || !envelope?.ok) {
        const error = record(envelope?.error);
        throw clientResponseError(response, typeof error?.code === "string" ? error.code : "asset_upload_failed", typeof error?.message === "string" ? error.message : "Asset upload failed");
      }
      return envelope.result as AssetMetadata;
    },
    completeUpload: (assetId, checksum) => json(
      `/${encodeURIComponent(assetId)}/complete`,
      "POST",
      checksum ? { checksum } : {},
    ),
    metadata: (assetId) => json(`/${encodeURIComponent(assetId)}`, "GET"),
    beginDownload: (assetId) => json(`/${encodeURIComponent(assetId)}/download`, "POST", {}),
    async download(value) {
      const grant = assertGrant(value, "download");
      const response = await (grant.transfer === "direct" ? fetchDirectRequest : fetchRequest)(new Request(new URL(grant.url, baseUrl), {
        method: grant.method,
        credentials: grant.transfer === "proxy" ? "include" : "omit",
        ...(grant.headers ? { headers: grant.headers } : {}),
      }));
      if (!response.ok) throw clientResponseError(response, "asset_download_failed", "Asset download failed");
      return response;
    },
    delete: (assetId) => json(`/${encodeURIComponent(assetId)}`, "DELETE"),
  };
}

export function createHttpJsonRoutes(
  manifest: RuntimeTransportManifest,
  basePath?: string,
): readonly HttpJsonRoute[] {
  const prefix = normalizeBasePath(basePath);
  return manifest.entrypoints.map((entrypoint) => ({
    method: "POST",
    path: `${prefix}/${plural(entrypoint.kind)}/${encodeURIComponent(entrypoint.name)}`,
    ...entrypoint,
  }));
}

function jsonResponse(
  status: number,
  body: HttpJsonErrorBody | HttpJsonSuccessBody,
  correlationId?: string,
  additionalHeaders?: HeadersInit,
): Response {
  const headers = new Headers(additionalHeaders);
  headers.set("content-type", "application/json; charset=utf-8");
  if (correlationId) headers.set("x-correlation-id", correlationId);
  return new Response(JSON.stringify(body), { status, headers });
}

function errorResponse(
  error: unknown,
  correlationId: string | undefined,
  exposeInternalErrors: boolean,
): Response {
  if (error instanceof HttpJsonRequestError) {
    return jsonResponse(error.status, {
      ok: false,
      error: { code: error.code, message: error.message },
    }, correlationId);
  }
  if (error instanceof AuthenticationRuntimeError) {
    return jsonResponse(error.status, {
      ok: false,
      error: { code: error.code, message: error.message },
    }, correlationId);
  }
  if (error instanceof AssetRuntimeError) {
    return jsonResponse(error.status, {
      ok: false,
      error: { code: error.code, message: error.message },
    }, correlationId);
  }
  if (error instanceof RuntimeTransportDispatchError) {
    return jsonResponse(404, {
      ok: false,
      error: { code: error.code, message: error.message },
    }, correlationId);
  }
  if (error instanceof RuntimeCodecError) {
    const status = error.code === "invalid_principal"
      ? 401
      : error.code === "invalid_input"
        ? 400
        : 500;
    return jsonResponse(status, {
      ok: false,
      error: {
        code: error.code,
        message: error.message,
        ...(error.code === "invalid_result" ? {} : { issues: error.issues }),
      },
    }, correlationId);
  }
  if (error instanceof RuntimeInvocationError) {
    const status = error.code === "deadline_exceeded"
      ? 504
      : error.code === "cancelled"
        ? 499
        : error.code === "overloaded"
          ? 429
          : 400;
    return jsonResponse(status, {
      ok: false,
      error: { code: error.code, message: error.message },
    }, correlationId);
  }
  if (error instanceof RuntimeRateLimitError) {
    return jsonResponse(429, {
      ok: false,
      error: {
        code: error.code,
        message: error.message,
        retryAfterMs: error.decision.retryAfterMs,
      },
    }, correlationId, {
      "retry-after": String(Math.max(1, Math.ceil(error.decision.retryAfterMs / 1_000))),
    });
  }
  const message = exposeInternalErrors && error instanceof Error
    ? error.message
    : "Internal server error";
  return jsonResponse(500, {
    ok: false,
    error: { code: "internal_error", message },
  }, correlationId);
}

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

async function parseInput(request: Request): Promise<unknown> {
  const mediaType = request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
  if (mediaType !== "application/json") {
    throw new HttpJsonRequestError(
      415,
      "unsupported_media_type",
      "HTTP/JSON requests require application/json",
    );
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new HttpJsonRequestError(400, "invalid_json", "Request body is not valid JSON");
  }
  const envelope = record(body);
  if (!envelope || !("input" in envelope)) {
    throw new HttpJsonRequestError(
      400,
      "invalid_envelope",
      "Request body must be an object containing input",
    );
  }
  return envelope.input;
}

function normalizeAuthenticationBasePath(value: string | undefined): string {
  const candidate = value ?? "/auth";
  if (!candidate.startsWith("/") || candidate.includes("?") || candidate.includes("#")) {
    throw new Error("Authentication basePath must be an absolute URL path");
  }
  return candidate.length > 1 ? candidate.replace(/\/+$/, "") : "";
}

function normalizeAssetBasePath(value: string | undefined): string {
  const candidate = value ?? "/assets";
  if (!candidate.startsWith("/") || candidate.includes("?") || candidate.includes("#")) {
    throw new Error("Asset basePath must be an absolute URL path");
  }
  return candidate.length > 1 ? candidate.replace(/\/+$/, "") : "";
}

function decodePathSegments(pathname: string, basePath: string): string[] {
  try {
    return pathname.slice(basePath.length).split("/").filter(Boolean).map(decodeURIComponent);
  } catch {
    throw new HttpJsonRequestError(400, "invalid_path", "Request path contains invalid percent-encoding");
  }
}

function normalizeMaximumProxyBytes(value: number | undefined): number {
  const maximum = value ?? 64 * 1_024 * 1_024;
  if (!Number.isSafeInteger(maximum) || maximum < 0) {
    throw new Error("Asset maximumProxyBytes must be a non-negative safe integer");
  }
  return maximum;
}

async function boundedBytes(request: Request, maximum: number): Promise<Uint8Array> {
  const declared = request.headers.get("content-length");
  if (declared !== null && Number(declared) > maximum) {
    throw new HttpJsonRequestError(413, "payload_too_large", "Asset upload exceeds the proxy limit");
  }
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maximum) {
        await reader.cancel();
        throw new HttpJsonRequestError(413, "payload_too_large", "Asset upload exceeds the proxy limit");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

function proxyGrantResult(
  grant: Awaited<ReturnType<AssetRuntime["beginDownload"]>> | Awaited<ReturnType<AssetRuntime["beginUpload"]>>["grant"],
  basePath: string,
): Record<string, unknown> {
  if (grant.transfer === "direct") return { ...grant };
  const { token, ...publicGrant } = grant;
  return {
    ...publicGrant,
    method: grant.kind === "upload" ? "PUT" : "GET",
    url: `${basePath}/${grant.kind === "upload" ? "uploads" : "downloads"}/${encodeURIComponent(token)}`,
  };
}

async function handleAssetRequest(
  request: Request,
  runtime: AssetRuntime,
  basePath: string,
  maximumProxyBytes: number,
  authenticate: (context: HttpJsonAuthenticationContext) => Promise<unknown | undefined>,
): Promise<Response | undefined> {
  const url = new URL(request.url);
  if (url.pathname !== basePath && !url.pathname.startsWith(`${basePath}/`)) return undefined;
  const segments = decodePathSegments(url.pathname, basePath);
  const method = request.method.toUpperCase();
  if (method === "PUT" && segments.length === 2 && segments[0] === "uploads") {
    const contentType = request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
    if (!contentType) throw new HttpJsonRequestError(400, "invalid_asset_input", "Upload content-type is required");
    const metadata = await runtime.writeProxyUpload(
      segments[1]!,
      await boundedBytes(request, maximumProxyBytes),
      {
        contentType,
        ...(request.headers.get("x-content-sha256")
          ? { checksum: request.headers.get("x-content-sha256")! }
          : {}),
      },
    );
    return jsonResponse(200, { ok: true, result: metadata });
  }
  if (method === "GET" && segments.length === 2 && segments[0] === "downloads") {
    const result = await runtime.readProxyDownload(segments[1]!);
    return new Response(new Uint8Array(result.bytes).buffer, {
      status: 200,
      headers: {
        "content-type": result.metadata.contentType,
        "content-length": String(result.bytes.byteLength),
        "content-disposition": `inline; filename*=UTF-8''${encodeURIComponent(result.metadata.filename)}`,
        "x-content-sha256": result.metadata.checksum ?? "",
      },
    });
  }
  let principalPromise: Promise<{ id: string | null; roles: string[] }> | undefined;
  const principal = () => principalPromise ??= (async () => (await authenticate({
      kind: "asset",
      name: segments.join("/"),
      authenticated: true,
    }) ?? { id: null, roles: [] }) as { id: string | null; roles: string[] })();
  if (method === "POST" && segments.length === 2 && segments[1] === "uploads") {
    const input = record(await parseInput(request));
    if (!input || typeof input.filename !== "string" || typeof input.contentType !== "string" || typeof input.size !== "number") {
      throw new HttpJsonRequestError(400, "invalid_asset_input", "Upload requires filename, contentType, and size");
    }
    const result = await runtime.beginUpload(segments[0]!, await principal(), {
      filename: input.filename,
      contentType: input.contentType,
      size: input.size,
      ...(typeof input.checksum === "string" ? { checksum: input.checksum } : {}),
      ...(typeof input.expiresInSeconds === "number" ? { expiresInSeconds: input.expiresInSeconds } : {}),
    });
    return jsonResponse(201, {
      ok: true,
      result: { metadata: result.metadata, grant: proxyGrantResult(result.grant, basePath) },
    });
  }
  if (segments.length === 2 && segments[1] === "download" && method === "POST") {
    const grant = await runtime.beginDownload(segments[0]!, await principal());
    return jsonResponse(200, { ok: true, result: proxyGrantResult(grant, basePath) });
  }
  if (segments.length === 2 && segments[1] === "complete" && method === "POST") {
    const input = record(await parseInput(request));
    if (!input) throw new HttpJsonRequestError(400, "invalid_asset_input", "Completion input must be an object");
    return jsonResponse(200, {
      ok: true,
      result: await runtime.completeUpload(
        segments[0]!,
        await principal(),
        typeof input.checksum === "string" ? input.checksum : undefined,
      ),
    });
  }
  if (segments.length === 1 && method === "GET") {
    return jsonResponse(200, { ok: true, result: await runtime.metadata(segments[0]!, await principal()) });
  }
  if (segments.length === 1 && method === "DELETE") {
    return jsonResponse(200, { ok: true, result: await runtime.delete(segments[0]!, await principal()) });
  }
  if (segments.length === 2 && segments[1] === "scan" && method === "POST") {
    const input = record(await parseInput(request));
    if (!input || typeof input.safe !== "boolean") throw new HttpJsonRequestError(400, "invalid_asset_input", "Scan result requires safe");
    return jsonResponse(200, { ok: true, result: await runtime.recordScan(segments[0]!, input.safe, await principal()) });
  }
  if (basePath === "") return undefined;
  throw new HttpJsonRequestError(404, "route_not_found", "Asset route not found");
}

export interface HttpJsonAssetRequestHandlerOptions {
  runtime: AssetRuntime;
  basePath?: string | undefined;
  maximumProxyBytes?: number | undefined;
  authentication?: AuthenticationRuntime | undefined;
  authenticate?: HttpJsonTransportOptions["authenticate"];
}

/** Standalone asset route binding for generated hosts that compose transports independently. */
export function createHttpJsonAssetRequestHandler(
  options: HttpJsonAssetRequestHandlerOptions,
): (request: Request) => Promise<Response | undefined> {
  const basePath = normalizeAssetBasePath(options.basePath);
  const maximumProxyBytes = normalizeMaximumProxyBytes(options.maximumProxyBytes);
  return async (request) => {
    try {
      return await handleAssetRequest(
        request,
        options.runtime,
        basePath,
        maximumProxyBytes,
        async (context) => options.authenticate
          ? options.authenticate(request, context)
          : options.authentication
            ? (() => {
                const token = requestToken(request, options.authentication!);
                return token ? options.authentication!.resolveSession(token) : undefined;
              })()
            : undefined,
      );
    } catch (error) {
      return errorResponse(error, undefined, false);
    }
  };
}

function requestToken(request: Request, runtime: AuthenticationRuntime): string | undefined {
  const session = runtime.manifest.session;
  if (session.transport === "bearer") {
    const authorization = request.headers.get("authorization");
    return authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  }
  const name = session.cookieName!;
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0 || part.slice(0, separator).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(separator + 1).trim());
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function sessionHeaders(
  runtime: AuthenticationRuntime,
  credential: AuthenticationSessionCredential | undefined,
  clear = false,
): Headers {
  const headers = new Headers();
  const session = runtime.manifest.session;
  if (session.transport !== "cookie") return headers;
  const attributes = [
    `${session.cookieName}=${clear ? "" : encodeURIComponent(credential!.token)}`,
    "Path=/",
    `Max-Age=${clear ? 0 : Math.max(0, Math.floor((credential!.session.absoluteExpiresAt - credential!.session.issuedAt) / 1_000))}`,
    "HttpOnly",
    "Secure",
    `SameSite=${session.sameSite[0]!.toUpperCase()}${session.sameSite.slice(1)}`,
  ];
  headers.set("set-cookie", attributes.join("; "));
  return headers;
}

function authenticationResult(
  runtime: AuthenticationRuntime,
  result: Awaited<ReturnType<AuthenticationRuntime["passwordSignIn"]>>,
): Response {
  return jsonResponse(200, {
    ok: true,
    result: {
      principal: result.principal,
      ...(runtime.manifest.session.transport === "bearer"
        ? { token: result.credential.token }
        : {}),
    },
  }, undefined, sessionHeaders(runtime, result.credential));
}

function registrationResult(
  runtime: AuthenticationRuntime,
  result: AuthenticationRegistrationResult,
): Response {
  if (result.verificationRequired) return jsonResponse(202, {
    ok: true,
    result: { verificationRequired: true },
  });
  return authenticationResult(runtime, result);
}

async function handleAuthenticationRequest(
  request: Request,
  runtime: AuthenticationRuntime,
  basePath: string,
): Promise<Response | undefined> {
  const url = new URL(request.url);
  if (url.pathname !== basePath && !url.pathname.startsWith(`${basePath}/`)) return undefined;
  const segments = decodePathSegments(url.pathname, basePath);
  const method = request.method.toUpperCase();
  if (method === "GET" && segments.length === 1 && segments[0] === "session") {
    const token = requestToken(request, runtime);
    const principal = token ? await runtime.resolveSession(token) : undefined;
    return jsonResponse(200, { ok: true, result: { principal: principal ?? null } });
  }
  if (method === "POST" && segments.length === 1 && segments[0] === "sign-out") {
    const token = requestToken(request, runtime);
    if (token) await runtime.signOut(token);
    return jsonResponse(200, { ok: true }, undefined, sessionHeaders(runtime, undefined, true));
  }
  if (method !== "POST") {
    if (basePath === "") return undefined;
    throw new HttpJsonRequestError(405, "method_not_allowed", "Authentication route method is not allowed");
  }
  if (segments.length !== 3) {
    if (basePath === "") return undefined;
    throw new HttpJsonRequestError(404, "route_not_found", "Authentication route not found");
  }
  const [kind, provider, operation] = segments as [string, string, string];
  const recognizedAuthenticationRoute =
    (kind === "password" && ["sign-up", "sign-in", "verify", "request-reset", "reset"].includes(operation)) ||
    (kind === "oidc" && ["start", "callback"].includes(operation));
  if (!recognizedAuthenticationRoute && basePath === "") return undefined;
  const input = record(await parseInput(request));
  if (!input) throw new HttpJsonRequestError(400, "invalid_input", "Authentication input must be an object");
  const requiredString = (name: string): string => {
    const value = input[name];
    if (typeof value !== "string" || !value) throw new HttpJsonRequestError(400, "invalid_input", `${name} is required`);
    return value;
  };
  if (kind === "password") {
    if (operation === "sign-up" || operation === "sign-in") {
      const credentials = { identifier: requiredString("identifier"), password: requiredString("password") };
      const result = operation === "sign-up"
        ? await runtime.passwordSignUp(provider, credentials)
        : await runtime.passwordSignIn(provider, credentials);
      return operation === "sign-up"
        ? registrationResult(runtime, result as Awaited<ReturnType<AuthenticationRuntime["passwordSignUp"]>>)
        : authenticationResult(runtime, result as Awaited<ReturnType<AuthenticationRuntime["passwordSignIn"]>>);
    }
    if (operation === "verify") {
      await runtime.verifyIdentifier(provider, requiredString("token"));
      return jsonResponse(200, { ok: true });
    }
    if (operation === "request-reset") {
      await runtime.requestPasswordReset(provider, requiredString("identifier"));
      return jsonResponse(200, { ok: true });
    }
    if (operation === "reset") {
      await runtime.resetPassword(provider, { token: requiredString("token"), password: requiredString("password") });
      return jsonResponse(200, { ok: true });
    }
  }
  if (kind === "oidc") {
    if (operation === "start") {
      const result = await runtime.beginOidc(provider, requiredString("redirectUri"));
      return jsonResponse(200, { ok: true, result });
    }
    if (operation === "callback") {
      const parameters = record(input.parameters);
      if (!parameters || Object.values(parameters).some((value) => typeof value !== "string")) {
        throw new HttpJsonRequestError(400, "invalid_input", "parameters must contain string values");
      }
      const result = await runtime.completeOidc(provider, {
        redirectUri: requiredString("redirectUri"),
        transaction: requiredString("transaction"),
        parameters: parameters as Record<string, string>,
      });
      return authenticationResult(runtime, result);
    }
  }
  throw new HttpJsonRequestError(404, "route_not_found", "Authentication route not found");
}

export interface HttpJsonAuthenticationRequestHandlerOptions {
  runtime: AuthenticationRuntime;
  basePath?: string | undefined;
  exposeInternalErrors?: boolean | undefined;
}

/** Standalone authentication route binding for generated hosts. */
export function createHttpJsonAuthenticationRequestHandler(
  options: HttpJsonAuthenticationRequestHandlerOptions,
): (request: Request) => Promise<Response | undefined> {
  const basePath = normalizeAuthenticationBasePath(options.basePath);
  return async (request) => {
    try {
      return await handleAuthenticationRequest(request, options.runtime, basePath);
    } catch (error) {
      return errorResponse(error, undefined, options.exposeInternalErrors ?? false);
    }
  };
}

function deadline(request: Request): number | undefined {
  const value = request.headers.get("x-deadline-at");
  if (value === null) return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new HttpJsonRequestError(
      400,
      "invalid_deadline",
      "x-deadline-at must be a non-negative epoch millisecond value",
    );
  }
  return parsed;
}

export function createHttpJsonTransportAdapter<TInvocation>(
  options: HttpJsonTransportOptions = {},
): HttpJsonTransportAdapter<TInvocation> {
  const basePath = normalizeBasePath(options.basePath);
  const authenticationBasePath = normalizeAuthenticationBasePath(
    options.authentication?.basePath,
  );
  const assetBasePath = normalizeAssetBasePath(options.assets?.basePath);
  const assetMaximumProxyBytes = options.assets
    ? normalizeMaximumProxyBytes(options.assets.maximumProxyBytes)
    : 0;
  return {
    name: "http-json",
    bind({ manifest, dispatcher }) {
      const routes = createHttpJsonRoutes(manifest, basePath);
      const byPath = new Map(routes.map((route) => [route.path, route]));
      return {
        manifest,
        routes,
        async handle(request) {
          let correlationId: string | undefined;
          try {
            const url = new URL(request.url);
            if (options.authentication) {
              const response = await handleAuthenticationRequest(
                request,
                options.authentication.runtime,
                authenticationBasePath,
              );
              if (response) return response;
            }
            if (options.assets) {
              const response = await handleAssetRequest(
                request,
                options.assets.runtime,
                assetBasePath,
                assetMaximumProxyBytes,
                async (context) => options.authenticate
                  ? options.authenticate(request, context)
                  : options.authentication
                    ? (() => {
                        const token = requestToken(request, options.authentication!.runtime);
                        return token ? options.authentication!.runtime.resolveSession(token) : undefined;
                      })()
                    : undefined,
              );
              if (response) return response;
            }
            const route = byPath.get(url.pathname);
            if (!route) {
              throw new HttpJsonRequestError(404, "route_not_found", "HTTP/JSON route not found");
            }
            if (request.method.toUpperCase() !== route.method) {
              throw new HttpJsonRequestError(405, "method_not_allowed", "HTTP/JSON route requires POST");
            }
            correlationId = options.correlationId?.(request) ??
              request.headers.get("x-correlation-id") ?? undefined;
            const principal = options.authenticate
              ? await options.authenticate(request, route)
              : options.authentication
                ? await (() => {
                    const token = requestToken(request, options.authentication!.runtime);
                    return token
                      ? options.authentication!.runtime.resolveSession(token)
                      : undefined;
                  })()
                : undefined;
            if (route.authenticated && principal === undefined) {
              throw new HttpJsonRequestError(401, "authentication_required", "Authentication is required");
            }
            const input = await parseInput(request);
            const cancellation = createRuntimeCancellationSource();
            const cancel = () => cancellation.cancel(request.signal.reason);
            if (request.signal.aborted) cancel();
            else request.signal.addEventListener("abort", cancel, { once: true });
            try {
              const deadlineAt = deadline(request);
              const idempotencyKey = request.headers.get("idempotency-key") ?? undefined;
              const parentSpanId = request.headers.get("x-parent-span-id") ?? undefined;
              const invocation = {
                kind: route.kind,
                name: route.name,
                request: {
                  input,
                  ...(principal === undefined ? {} : { principal }),
                  ...(
                    correlationId === undefined && parentSpanId === undefined
                      ? {}
                      : {
                          context: {
                            ...(correlationId === undefined ? {} : { correlationId }),
                            ...(parentSpanId === undefined ? {} : { parentSpanId }),
                          },
                        }
                  ),
                  control: {
                    cancellation: cancellation.signal,
                    ...(deadlineAt === undefined ? {} : { deadlineAt }),
                    ...(idempotencyKey === undefined ? {} : { idempotencyKey }),
                  },
                },
              } as TInvocation;
              const result = await dispatcher.dispatch(invocation);
              return jsonResponse(200, {
                ok: true,
                ...(result === undefined ? {} : { result }),
              }, correlationId);
            } finally {
              request.signal.removeEventListener("abort", cancel);
            }
          } catch (error) {
            return errorResponse(
              error,
              correlationId,
              options.exposeInternalErrors ?? false,
            );
          }
        },
      };
    },
    unbind: () => undefined,
  };
}

export interface HttpJsonConformanceDriverOptions {
  baseUrl?: string;
  principalHeaders?(principal: unknown): HeadersInit;
}

export interface HttpJsonInvocationShape {
  kind: HttpJsonEntrypointKind;
  name: PropertyKey;
  request: {
    input: unknown;
    principal?: unknown;
    context?: { correlationId?: string; parentSpanId?: string };
    control?: { deadlineAt?: number; idempotencyKey?: string };
  };
}

export function createHttpJsonConformanceDriver<
  TInvocation extends HttpJsonInvocationShape,
>(options: HttpJsonConformanceDriverOptions = {}) {
  const baseUrl = options.baseUrl ?? "http://transport.test";
  return {
    async invoke(
      binding: HttpJsonTransportBinding<TInvocation>,
      invocation: TInvocation,
    ): Promise<unknown> {
      const headers = new Headers({ "content-type": "application/json" });
      const context = invocation.request.context;
      const control = invocation.request.control;
      if (context?.correlationId) headers.set("x-correlation-id", context.correlationId);
      if (context?.parentSpanId) headers.set("x-parent-span-id", context.parentSpanId);
      if (control?.deadlineAt !== undefined) {
        headers.set("x-deadline-at", String(control.deadlineAt));
      }
      if (control?.idempotencyKey) {
        headers.set("idempotency-key", control.idempotencyKey);
      }
      if (invocation.request.principal !== undefined) {
        const principalHeaders = options.principalHeaders?.(
          invocation.request.principal,
        );
        if (principalHeaders) {
          new Headers(principalHeaders).forEach((value, key) => headers.set(key, value));
        }
      }
      const route = binding.routes.find(
        (candidate) =>
          candidate.kind === invocation.kind &&
          candidate.name === String(invocation.name),
      );
      const path = route?.path ??
        `/runtime/${plural(invocation.kind)}/${encodeURIComponent(String(invocation.name))}`;
      const response = await binding.handle(new Request(new URL(path, baseUrl), {
        method: "POST",
        headers,
        body: JSON.stringify({ input: invocation.request.input }),
      }));
      const body = await response.json() as HttpJsonErrorBody | HttpJsonSuccessBody;
      if (!response.ok || !body.ok) {
        const error = body.ok
          ? { code: "invalid_error_response", message: "HTTP adapter returned an invalid error response" }
          : body.error;
        throw new HttpJsonResponseError(
          response.status,
          error.code,
          error.message,
          "issues" in error ? error.issues : undefined,
          response.headers.get("x-correlation-id") ?? undefined,
        );
      }
      return body.result;
    },
  };
}

/** Local Node HTTP/JSON host contribution for generated applications. */
export function localNodeHostTarget(
  options: { serveFrontend?: boolean } = {},
): ApplicationTargetContributor {
  const serveFrontend = options.serveFrontend ?? true;
  return {
    id: serveFrontend ? "local-node-http-json" : "local-node-api-http-json",
    role: "host",
    provides: ["host:http-json", "host:node", "host:event-stream", "client:application"],
    requires: ["persistence:runtime", "events:runtime"],
    emit: (context) => ({
      bootstrap: {
        applicationClient: {
          module: "@slopmissle/http-json",
          exportName: "createHttpJsonApplicationClient",
        },
      },
      dependencies: {
        "@slopmissle/http-json": "workspace:*",
        "@slopmissle/runtime": "workspace:*",
        ...(serveFrontend ? { vite: "^7.3.6" } : {}),
      },
      devDependencies: { tsx: "^4.20.3" },
      scripts: { start: "tsx server.ts" },
      files: [{ path: "server.ts", contents: `import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
${serveFrontend ? 'import { createServer as createViteServer } from "vite";' : 'import { readFile } from "node:fs/promises";'}
import { createAuthorizationEngineFromManifest, type AuthenticationRuntime } from "@slopmissle/runtime";
import { createHttpJsonAssetRequestHandler, createHttpJsonAuthenticationRequestHandler${context.manifest?.mcp ? ", createHttpJsonMcpRequestHandler" : ""} } from "@slopmissle/http-json";
import { manifest, ui } from "./src/generated.js";
import { createGeneratedPersistence } from "./src/persistence.generated.js";
${context.application.nodes.some((node) => node.kind === "asset") ? 'import { createGeneratedAssetRuntime } from "./src/assets.generated.js";' : ''}
${context.manifest?.agents?.length ? 'import { createLangGraphAgents } from "@slopmissle/agents-langgraph";\nimport { createGeneratedAgentCheckpointer } from "./src/agents.generated.js";' : ''}

const directory = dirname(fileURLToPath(import.meta.url));${serveFrontend ? '' : `
const staticAssetTypes: Record<string, string> = { ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf", ".otf": "font/otf" };`}
const port = Number(process.env.PORT ?? 4173);
const hostname = process.env.HOST ?? ${JSON.stringify(serveFrontend ? "127.0.0.1" : "0.0.0.0")};
const runtime = await createGeneratedPersistence(directory);
const { persistence } = runtime;
const authentication: { runtime: AuthenticationRuntime } | undefined =
  "authentication" in runtime ? runtime.authentication as { runtime: AuthenticationRuntime } : undefined;
const authenticationHandler = authentication ? createHttpJsonAuthenticationRequestHandler({ runtime: authentication.runtime }) : undefined;
const events = "events" in runtime ? runtime.events : undefined;
${context.application.nodes.some((node) => node.kind === "asset") ? 'const assets = await createGeneratedAssetRuntime(directory);\nconst assetHandler = createHttpJsonAssetRequestHandler({ runtime: assets, authentication: authentication?.runtime });' : ''}
const authorizationEngine = createAuthorizationEngineFromManifest(manifest.security.authorization);
${context.manifest?.agents?.length ? `// Agents act with the roles that grant their capability, through the same
// query and action rules as a person.
const agentRuntime = createLangGraphAgents({
  agents: manifest.agents,
  checkpointer: await createGeneratedAgentCheckpointer(directory),
  prices: JSON.parse(process.env.SLOPMISSLE_AGENT_PRICES ?? "{}"),
  runTool: (agent, tool, input) => {
    const caller = { as: { id: \`agent:\${agent.name}\`, roles: [...agent.roles], claims: {} } };
    return tool.kind === "query" ? runQuery(caller, tool.target, { ...input }) : runAction(caller, tool.target, { ...input });
  },${context.application.nodes.some((node) => node.kind === "asset") ? `
  loadAttachment: async (asset, id) => {
    const file = await assets.readAsServer(asset, id);
    return { contentType: file.metadata.contentType, bytes: file.bytes };
  },` : ""}
});` : ""}
const eventClients = new Set<ServerResponse>();
let eventRevision = 0;
const eventRegistration = events
  ? await events.register(Object.keys(manifest.eventRoutes), async (event) => {
      const route = manifest.eventRoutes[event.event as keyof typeof manifest.eventRoutes];
      const envelope = { revision: ++eventRevision, event: event.event, payload: event.payload, invalidates: route?.queries ?? [] };
      const frame = \`id: \${eventRevision}\\ndata: \${JSON.stringify(envelope)}\\n\\n\`;
      for (const client of eventClients) client.write(frame);${context.manifest?.agents?.length ? `
      void agentRuntime.handle(event.event, event.payload as Record<string, unknown>).then((outcomes) => {
        for (const outcome of outcomes) console.log(\`agent \${outcome.agent} \${outcome.thread}: \${outcome.status}\${"reason" in outcome ? \` (\${outcome.reason})\` : ""}\${"error" in outcome ? \` (\${outcome.error})\` : ""}\`);
      });` : ""}
    })
  : undefined;
if (events) await events.start();

async function readJson(request: IncomingMessage): Promise<Record<string, unknown>> {
  const mediaType = request.headers["content-type"]?.split(";", 1)[0]?.trim().toLowerCase();
  if (mediaType !== "application/json") {
    throw Object.assign(new Error("JSON requests require application/json"), { status: 415, code: "unsupported_media_type" });
  }
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  const value: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Expected JSON object");
  return value as Record<string, unknown>;
}
function json(response: ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "access-control-allow-origin": "*", "access-control-allow-headers": "content-type, authorization" });
  response.end(JSON.stringify(value));
}
type RequestPrincipal = { id: string; roles: readonly string[]; claims?: Readonly<Record<string, unknown>> };
function bearerToken(request: IncomingMessage): string | undefined {
  const value = request.headers.authorization;
  return value?.startsWith("Bearer ") ? value.slice(7) : undefined;
}
async function requestPrincipal(request: IncomingMessage): Promise<RequestPrincipal | undefined> {
  const token = bearerToken(request);
  return authentication && token ? authentication.runtime.resolveSession(token) : undefined;
}
/** An HTTP request, or server code acting as a known principal (an agent). */
type Caller = IncomingMessage | { as: RequestPrincipal };
async function requireCaller(caller: Caller): Promise<RequestPrincipal> {
  return "as" in caller ? caller.as : requirePrincipal(caller);
}
async function requirePrincipal(request: IncomingMessage): Promise<RequestPrincipal> {
  const principal = await requestPrincipal(request);
  if (!principal) throw Object.assign(new Error("Authentication is required"), { status: 401, code: "authentication_required" });
  return principal;
}
function requireCapabilities(principal: RequestPrincipal, required: readonly string[]): void {
  const capabilities = new Set(principal.roles.flatMap((role) => (manifest.security.roleCapabilities as Record<string, readonly string[]>)[role] ?? []));
  const missing = required.filter((capability) => !capabilities.has(capability));
  if (missing.length) throw Object.assign(new Error(\`Missing capabilities: \${missing.join(", ")}\`), { status: 403, code: "forbidden" });
}
function applicationPrincipal(principal: RequestPrincipal): { id: string; roles: string[]; [key: string]: unknown } {
  return { ...principal.claims, id: principal.id, roles: [...principal.roles] };
}
function requireOperationRole(principal: RequestPrincipal, allowed: readonly string[]): void {
  if (!allowed.some((role) => principal.roles.includes(role))) {
    throw Object.assign(new Error("Operation is not authorized for this role"), { status: 403, code: "forbidden" });
  }
}
async function runQuery(request: Caller, name: string, parameters: Record<string, unknown>): Promise<unknown> {
  const required = (manifest.security.queryCapabilities as Record<string, readonly string[]>)[name] ?? [];
  const allowedRoles = (manifest.security.queryRoles as Record<string, readonly string[]>)[name] ?? [];
  const authorization = (manifest.security.queryAuthorization as Record<string, { permission: string; predicateId: string }>)[name];
  // A public query runs for anyone; the compiler keeps it free of capabilities.
  const isPublic = ((manifest.security as { publicQueries?: readonly string[] }).publicQueries ?? []).includes(name);
  const principal = !isPublic && (required.length || manifest.security.policyEnforced || authorization)
    ? await requireCaller(request)
    : undefined;
  if (required.length) requireCapabilities(principal!, required);
  if (manifest.security.policyEnforced && !isPublic) requireOperationRole(principal!, allowedRoles);
  return persistence.query({
    query: name,
    descriptor: null,
    parameters,
    ...(authorization ? {
      authorization: {
        principal: applicationPrincipal(principal!),
        permission: authorization.permission,
        predicate: { id: authorization.predicateId },
      },
    } : {}),
  });
}
async function runAction(request: Caller, name: string, input: Record<string, unknown>): Promise<unknown> {
  const mutation = (manifest.actions as Record<string, string>)[name];
  if (!mutation) throw Object.assign(new Error(\`Unknown action \${name}\`), { status: 404, code: "not_found" });
  const required = (manifest.security.actionCapabilities as Record<string, readonly string[]>)[name] ?? [];
  const allowedRoles = (manifest.security.actionRoles as Record<string, readonly string[]>)[name] ?? [];
  const authorization = (manifest.security.actionAuthorization as Record<string, { permission: string; resource: { kind: "existing" | "parent" | "collection" | "create"; entity: string; keyInput?: string }; assignedFields?: readonly string[] }>)[name];
  const isPublic = ((manifest.security as { publicActions?: readonly string[] }).publicActions ?? []).includes(name);
  const principal = !isPublic && (required.length || manifest.security.policyEnforced || authorization)
    ? await requireCaller(request)
    : undefined;
  if (required.length) requireCapabilities(principal!, required);
  if (manifest.security.policyEnforced && !isPublic) requireOperationRole(principal!, allowedRoles);
  if (authorization?.resource.kind === "create") {
    // Nothing exists yet: check the record as it will be made, with the
    // caller in every field the operation assigns from them.
    const owner = applicationPrincipal(principal!);
    authorizationEngine.assert(authorization.permission, {
      principal: owner,
      resource: { ...input, ...Object.fromEntries((authorization.assignedFields ?? []).map((field) => [field, owner.id])) },
    });
  } else if (authorization) {
    if (authorization.resource.kind === "collection" || !authorization.resource.keyInput) {
      throw Object.assign(new Error("Unsupported action authorization resource selector"), { status: 500, code: "authorization_configuration" });
    }
    const key = input[authorization.resource.keyInput];
    if (key === undefined || key === null) throw Object.assign(new Error(\`Missing authorization key \${authorization.resource.keyInput}\`), { status: 400, code: "invalid_request" });
    const resource = await persistence.get<Record<string, unknown>>(authorization.resource.entity, key);
    authorizationEngine.assert(authorization.permission, {
      principal: applicationPrincipal(principal!),
      resource,
    });
  }
  return persistence.executeMutation(mutation, input, principal ? { principal: applicationPrincipal(principal) } : {});
}
${context.manifest?.mcp ? `const mcpHandler = createHttpJsonMcpRequestHandler({
  server: manifest.mcp!,
  allowedOrigins: (process.env.MCP_ALLOWED_ORIGINS ?? "").split(",").map((origin: string) => origin.trim()).filter(Boolean),
});
` : ""}${serveFrontend ? 'const vite = await createViteServer({ root: directory, appType: "spa", clearScreen: false, server: { middlewareMode: true } });' : ''}
const server = createServer((request, response) => { void (async () => {
  try {
    const url = new URL(request.url ?? "/", \`http://\${request.headers.host ?? "localhost"}\`);
    if (request.method === "OPTIONS") {
      response.writeHead(204, { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, PUT, DELETE, OPTIONS", "access-control-allow-headers": "content-type, authorization, x-content-sha256" });
      response.end();
      return;
    }
    if (authenticationHandler && (url.pathname === "/auth" || url.pathname.startsWith("/auth/"))) {
      const headers = new Headers();
      for (const [name, value] of Object.entries(request.headers)) {
        if (Array.isArray(value)) for (const item of value) headers.append(name, item);
        else if (value !== undefined) headers.set(name, value);
      }
      const method = request.method ?? "GET";
      const body = method === "GET" || method === "HEAD"
        ? undefined
        : Buffer.concat(await (async () => { const chunks: Buffer[] = []; for await (const chunk of request) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)); return chunks; })());
      const authenticationResponse = await authenticationHandler(new Request(url, { method, headers, ...(body ? { body } : {}) }));
      if (authenticationResponse) {
        response.writeHead(authenticationResponse.status, Object.fromEntries(authenticationResponse.headers.entries()));
        response.end(Buffer.from(await authenticationResponse.arrayBuffer()));
        return;
      }
    }
${context.application.nodes.some((node) => node.kind === "asset") ? `    if (url.pathname === "/assets" || url.pathname.startsWith("/assets/")) {
      const headers = new Headers();
      for (const [name, value] of Object.entries(request.headers)) {
        if (Array.isArray(value)) for (const item of value) headers.append(name, item);
        else if (value !== undefined) headers.set(name, value);
      }
      const method = request.method ?? "GET";
      const body = method === "GET" || method === "HEAD"
        ? undefined
        : Buffer.concat(await (async () => { const chunks: Buffer[] = []; for await (const chunk of request) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)); return chunks; })());
      const assetResponse = await assetHandler(new Request(url, { method, headers, ...(body ? { body } : {}) }));
      if (assetResponse) {
        response.writeHead(assetResponse.status, Object.fromEntries(assetResponse.headers.entries()));
        response.end(Buffer.from(await assetResponse.arrayBuffer()));
        return;
      }
    }` : ""}
    if (request.method === "GET" && url.pathname === "/health") {
      const persistenceHealth = await persistence.health();
      const eventHealth = events ? await events.health() : { status: "healthy" as const };
      const healthy = persistenceHealth.status === "healthy" && eventHealth.status === "healthy";
      json(response, healthy ? 200 : 503, { ...persistenceHealth, ...("location" in runtime && typeof runtime.location === "string" ? { location: runtime.location } : {}), events: eventHealth });
      return;
    }
    if (request.method === "GET" && url.pathname === "/api/ui") { json(response, 200, ui); return; }
    if (request.method === "GET" && url.pathname === "/api/events") {
      response.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive", "access-control-allow-origin": "*" });
      response.write(": connected\\n\\n");
      eventClients.add(response);
      request.once("close", () => eventClients.delete(response));
      return;
    }
${context.manifest?.mcp ? `    if (url.pathname === "/mcp") {
      const headers = new Headers();
      for (const [name, value] of Object.entries(request.headers)) {
        if (Array.isArray(value)) for (const item of value) headers.append(name, item);
        else if (value !== undefined) headers.set(name, value);
      }
      const method = request.method ?? "GET";
      const body = method === "GET" || method === "HEAD"
        ? undefined
        : Buffer.concat(await (async () => { const chunks: Buffer[] = []; for await (const chunk of request) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)); return chunks; })());
      // A tool is a query or an action by another name: it runs through the
      // same checks as the HTTP API, plus any capability the tool itself asks for.
      const mcpResponse = await mcpHandler(new Request(url, { method, headers, ...(body ? { body } : {}) }), async (tool, input) => {
        if (tool.capabilities.length) requireCapabilities(await requirePrincipal(request), tool.capabilities);
        return tool.kind === "query" ? runQuery(request, tool.target, input) : runAction(request, tool.target, input);
      });
      response.writeHead(mcpResponse.status, Object.fromEntries(mcpResponse.headers.entries()));
      response.end(Buffer.from(await mcpResponse.arrayBuffer()));
      return;
    }
` : ""}    const query = /^\\/api\\/queries\\/([^/]+)$/.exec(url.pathname);
    if (request.method === "POST" && query) {
      json(response, 200, await runQuery(request, decodeURIComponent(query[1]!), await readJson(request)));
      return;
    }
    const action = /^\\/api\\/actions\\/([^/]+)$/.exec(url.pathname);
    if (request.method === "POST" && action) {
      json(response, 200, { result: await runAction(request, decodeURIComponent(action[1]!), await readJson(request)) });
      return;
    }
    ${serveFrontend ? 'vite.middlewares(request, response, () => undefined);' : `// With no web frontend to serve them, design assets (logos, icons) come from
    // here: a native app resolves their /assets/ paths against this server.
    const staticAsset = request.method === "GET" ? /^\\/assets\\/([A-Za-z0-9][A-Za-z0-9._-]*)$/.exec(url.pathname) : null;
    const assetType = staticAsset ? staticAssetTypes[staticAsset[1]!.slice(staticAsset[1]!.lastIndexOf(".")).toLowerCase()] : undefined;
    if (staticAsset && assetType && !staticAsset[1]!.includes("..")) {
      try {
        const body = await readFile(\`\${directory}/public/assets/\${staticAsset[1]}\`);
        response.writeHead(200, { "content-type": assetType, "cache-control": "public, max-age=31536000, immutable", "access-control-allow-origin": "*" });
        response.end(body);
        return;
      } catch {}
    }
    json(response, 404, { error: "Route not found" });`}
  } catch (error) {
    const value = error as { status?: unknown; code?: unknown; message?: unknown };
    const status = typeof value?.status === "number" ? value.status : value?.code === "AUTHORIZATION_DENIED" ? 403 : 400;
    json(response, status, { error: typeof value?.message === "string" ? value.message : String(error), ...(typeof value?.code === "string" ? { code: value.code } : {}) });
  }
})(); });
server.listen(port, hostname, () => console.log(\`\${manifest.applicationName}: http://\${hostname}:\${port}\`));

async function shutdown(): Promise<void> {
  for (const client of eventClients) client.end();
  if (events) { await events.drain(); await eventRegistration?.unregister(); await events.stop(); }
  server.close(async () => { ${serveFrontend ? 'await vite.close(); ' : ''}await runtime.close(); });
}
process.once("SIGINT", () => { void shutdown(); });
process.once("SIGTERM", () => { void shutdown(); });
` }],
    }),
  };
}

export * from "./mcp.js";
