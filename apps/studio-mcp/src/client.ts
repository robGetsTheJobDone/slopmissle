/**
 * A tiny read-only HTTP client for the studio dev server's telemetry routes.
 *
 * Every call is bounded by a timeout and never retries: a tool call that hangs
 * is worse for the caller than one that says "the dev server is down".
 */

import {
  telemetryRoutes,
  type StudioDiagnostic,
  type StudioLogPage,
  type StudioLogQuery,
  type StudioState,
  type StudioSummary,
} from "@slopmissle/studio-telemetry";
import { defaultTimeoutMs, type StudioConfig } from "./config.js";

export type StudioFailureKind =
  | "unreachable"
  | "timeout"
  | "not-found"
  | "http"
  | "malformed";

export interface StudioFailure {
  ok: false;
  kind: StudioFailureKind;
  status?: number;
  detail: string;
}

export type StudioResult<T> = { ok: true; value: T } | StudioFailure;

/** The subset of `fetch` this client needs, so tests can inject one. */
export type FetchLike = (
  input: string,
  init?: { signal?: AbortSignal; headers?: Record<string, string> },
) => Promise<Response>;

export class StudioClient {
  readonly baseUrl: string;
  readonly timeoutMs: number;
  readonly #fetch: FetchLike;

  constructor(config: StudioConfig, fetchImpl?: FetchLike) {
    this.baseUrl = config.baseUrl;
    this.timeoutMs = config.timeoutMs > 0 ? config.timeoutMs : defaultTimeoutMs;
    this.#fetch = fetchImpl ?? ((input, init) => fetch(input, init));
  }

  /** Build an absolute URL for a telemetry route plus optional query params. */
  url(route: string, query?: Record<string, string | number | undefined>): string {
    const url = new URL(this.baseUrl + route);
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value === undefined) continue;
      url.searchParams.set(key, String(value));
    }
    return url.toString();
  }

  async #request(route: string, query?: Record<string, string | number | undefined>): Promise<
    { ok: true; response: Response } | StudioFailure
  > {
    const target = this.url(route, query);
    let response: Response;
    try {
      response = await this.#fetch(target, {
        signal: AbortSignal.timeout(this.timeoutMs),
        headers: { accept: "application/json, text/plain" },
      });
    } catch (error) {
      const name = error instanceof Error ? error.name : "";
      if (name === "TimeoutError" || name === "AbortError") {
        return {
          ok: false,
          kind: "timeout",
          detail: `no response within ${this.timeoutMs}ms`,
        };
      }
      return {
        ok: false,
        kind: "unreachable",
        detail: error instanceof Error ? error.message : String(error),
      };
    }
    if (response.status === 404) {
      return { ok: false, kind: "not-found", status: 404, detail: await safeText(response) };
    }
    if (!response.ok) {
      return {
        ok: false,
        kind: "http",
        status: response.status,
        detail: await safeText(response),
      };
    }
    return { ok: true, response };
  }

  async #json<T>(
    route: string,
    query?: Record<string, string | number | undefined>,
  ): Promise<StudioResult<T>> {
    const outcome = await this.#request(route, query);
    if (!outcome.ok) return outcome;
    try {
      return { ok: true, value: (await outcome.response.json()) as T };
    } catch (error) {
      return {
        ok: false,
        kind: "malformed",
        detail: error instanceof Error ? error.message : String(error),
      };
    }
  }

  summary(): Promise<StudioResult<StudioSummary>> {
    return this.#json<StudioSummary>(telemetryRoutes.summary);
  }

  state(): Promise<StudioResult<StudioState>> {
    return this.#json<StudioState>(telemetryRoutes.state);
  }

  logs(query: StudioLogQuery): Promise<StudioResult<StudioLogPage>> {
    return this.#json<StudioLogPage>(telemetryRoutes.logs, {
      since: query.since,
      level: query.level,
      source: query.source,
      limit: query.limit,
    });
  }

  diagnostics(): Promise<
    StudioResult<{ diagnostics: StudioDiagnostic[]; sourceVersion?: number }>
  > {
    return this.#json(telemetryRoutes.diagnostics);
  }

  async source(): Promise<StudioResult<string>> {
    const outcome = await this.#request(telemetryRoutes.source);
    if (!outcome.ok) return outcome;
    try {
      return { ok: true, value: await outcome.response.text() };
    } catch (error) {
      return {
        ok: false,
        kind: "malformed",
        detail: error instanceof Error ? error.message : String(error),
      };
    }
  }
}

async function safeText(response: Response): Promise<string> {
  try {
    return (await response.text()).slice(0, 400);
  } catch {
    return "";
  }
}
