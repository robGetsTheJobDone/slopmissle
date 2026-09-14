/**
 * Where the studio lives, and the guard that keeps this a local dev tool.
 *
 * The MCP server only ever reads. Even so, it should never be pointed at a
 * machine that is not the developer's own without an explicit opt-in, because
 * telemetry carries source text and editor state.
 */

/** Default dev-server address of the Slopmissle Studio. */
export const defaultStudioUrl = "http://127.0.0.1:4174";

/** Env var holding the studio base URL. */
export const studioUrlEnv = "SLOPMISSLE_STUDIO_URL";

/** Env var that opts in to a non-loopback studio host. */
export const allowRemoteEnv = "SLOPMISSLE_STUDIO_ALLOW_REMOTE";

/** Env var overriding the per-request HTTP timeout, in milliseconds. */
export const timeoutEnv = "SLOPMISSLE_STUDIO_TIMEOUT_MS";

/** Default per-request timeout. Short: a hung tool call is worse than an error. */
export const defaultTimeoutMs = 4000;

/** Just the slice of the environment this server reads. */
export type StudioEnv = Record<string, string | undefined>;

export interface StudioConfig {
  /** Base URL with no trailing slash. */
  baseUrl: string;
  timeoutMs: number;
}

export type ConfigResult =
  | { ok: true; config: StudioConfig }
  | { ok: false; message: string };

/** True for hosts that can only mean "this machine". */
export function isLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost")) return true;
  if (host === "::1" || host === "0:0:0:0:0:0:0:1") return true;
  if (/^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)) {
    return host.split(".").every((part) => Number(part) <= 255);
  }
  return false;
}

function parseTimeout(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === "") return defaultTimeoutMs;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return defaultTimeoutMs;
  return Math.min(parsed, 30_000);
}

/**
 * Resolve the studio base URL from the environment, refusing anything that is
 * not loopback unless the caller opted in explicitly.
 */
export function resolveConfig(env: StudioEnv = process.env): ConfigResult {
  const raw = (env[studioUrlEnv] ?? "").trim() || defaultStudioUrl;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return {
      ok: false,
      message:
        `${studioUrlEnv} is not a valid URL: ${JSON.stringify(raw)}. ` +
        `Use something like ${defaultStudioUrl}.`,
    };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return {
      ok: false,
      message:
        `${studioUrlEnv} must be an http(s) URL, got ${url.protocol}//. ` +
        `Use something like ${defaultStudioUrl}.`,
    };
  }
  const allowRemote = (env[allowRemoteEnv] ?? "").trim() === "1";
  if (!isLoopbackHost(url.hostname) && !allowRemote) {
    return {
      ok: false,
      message:
        `Refusing to talk to a non-loopback studio host ${JSON.stringify(url.hostname)}. ` +
        `This MCP server is a local dev tool and studio telemetry includes your source. ` +
        `If you really mean it, set ${allowRemoteEnv}=1.`,
    };
  }
  return {
    ok: true,
    config: {
      baseUrl: url.origin + url.pathname.replace(/\/+$/, ""),
      timeoutMs: parseTimeout(env[timeoutEnv]),
    },
  };
}
