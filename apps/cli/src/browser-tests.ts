import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from "playwright-core";
import { compileProject } from "@slopmissle/dsl";
import type { ApplicationIr } from "@slopmissle/ir";
import { lowerToRelational } from "@slopmissle/relational";
import { createRuntimeCollectionIdentities } from "@slopmissle/runtime";
import { createSeeder, sqlColumnName, tableFor } from "@slopmissle/test-backend-sqlite";
import { createHarness, UnsupportedTestStepError, type TestObservation, type TestPlanDriver, type TestValue } from "@slopmissle/test-harness";
import { lowerToTestPlan, type TestCase, type TestStep } from "@slopmissle/test-plan";
import { runCli } from "./index.js";

const workspace = fileURLToPath(new URL("../../../", import.meta.url));
const loader = import.meta.resolve("tsx");
const browserTimeout = 10_000;
const subprocessEnvironment = Object.fromEntries(
  ["PATH", "HOME", "USERPROFILE", "SystemRoot", "TMPDIR", "TEMP", "TMP"].flatMap((name) =>
    process.env[name] === undefined ? [] : [[name, process.env[name]]]),
);

type Interaction = Extract<TestStep, { kind: "interact" }>;

function attribute(name: string, value: string, operator = "="): string {
  return `[${name}${operator}${JSON.stringify(value)}]`;
}

function controlFor(page: Page, step: Interaction): Locator {
  let scope: Page | Locator = page;
  for (const instanceId of step.componentInstanceIds ?? []) {
    scope = scope.locator(attribute("data-slopmissle-instance-id", instanceId));
  }
  if (step.formId) return scope.locator(attribute("data-slopmissle-form-id", step.formId));
  if (step.identity) {
    return scope.locator([
      attribute("data-slopmissle-style-id", step.identity),
      attribute("data-slopmissle-id", step.identity),
      attribute("data-slopmissle-id", `.${step.identity}`, "$="),
    ].join(","));
  }
  if (step.label) return scope.getByRole("button", { name: step.label, exact: true });
  throw new UnsupportedTestStepError(step, "browser: gesture has no stable rendered identity");
}

function routeUrl(path: string, origin: string): URL {
  const url = new URL(path, origin);
  if (url.origin !== origin) throw new Error("The route leaves the generated application");
  return url;
}

async function fillField(control: Locator, value: TestValue): Promise<void> {
  const type = await control.evaluate((element) => element instanceof HTMLInputElement ? element.type : element.tagName.toLowerCase());
  if (type === "checkbox") {
    await control.setChecked(value === true);
  } else if (type === "select") {
    await control.selectOption(String(value));
  } else if (type === "file") {
    throw new Error("File fields require a fixture binding");
  } else {
    await control.fill(String(value ?? ""));
  }
}

async function swipe(page: Page, control: Locator, step: Interaction): Promise<void> {
  const release = step.gestureRelease;
  if (!release || (release.source !== "offsetX" && release.source !== "offsetY")) {
    throw new UnsupportedTestStepError(step, "browser: only offset-based gesture releases are supported");
  }
  await control.scrollIntoViewIfNeeded();
  const box = await control.boundingBox();
  if (!box) throw new Error("The gesture control has no visible bounds");
  const offset = release.operator === ">" || release.operator === "!="
    ? release.threshold + 24
    : release.operator === "<" ? release.threshold - 24 : release.threshold;
  const horizontal = release.source === "offsetX";
  const viewport = page.viewportSize();
  const startFor = (start: number, length: number, extent: number | undefined, movement: number) => {
    const minimum = Math.max(start + 1, 1 - movement);
    const maximum = Math.min(start + length - 1, (extent ?? Number.POSITIVE_INFINITY) - 1 - movement);
    if (minimum > maximum) throw new Error("The gesture cannot fit inside the browser viewport");
    return Math.min(Math.max(start + length / 2, minimum), maximum);
  };
  const x = startFor(box.x, box.width, viewport?.width, horizontal ? offset : 0);
  const y = startFor(box.y, box.height, viewport?.height, horizontal ? 0 : offset);
  if (step.interaction === "swipe") {
    const session = await page.context().newCDPSession(page);
    const point = (progress: number) => ({
      x: Math.round(x + (horizontal ? offset * progress : 0)),
      y: Math.round(y + (horizontal ? 0 : offset * progress)),
    });
    try {
      await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point(0)] });
      for (let index = 1; index <= 8; index++) {
        await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point(index / 8)] });
      }
      await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    } finally {
      await session.detach();
    }
    return;
  }
  await page.mouse.move(x, y);
  await page.mouse.down();
  try {
    await page.mouse.move(x + (horizontal ? offset : 0), y + (horizontal ? 0 : offset), { steps: 8 });
  } finally {
    await page.mouse.up();
  }
}

async function interact(
  page: Page,
  origin: string,
  actionName: string,
  step: Interaction,
  inputs: Readonly<Record<string, TestValue>>,
  recordKey?: string | number,
): Promise<{ observation: TestObservation; input?: Record<string, unknown> }> {
  const unscopedControl = controlFor(page, step);
  const repeat = recordKey === undefined ? undefined : createRuntimeCollectionIdentities([{ id: recordKey }])[0];
  const control = repeat === undefined ? unscopedControl : unscopedControl.and(
    page.locator(attribute("data-slopmissle-id", `.repeat.${repeat.identity}.`, "*=")),
  );
  if (step.interaction === "submit") {
    for (const [name, value] of Object.entries(inputs)) {
      await fillField(control.locator(attribute("name", name)), value);
    }
  }
  const actionUrl = new URL(`/api/actions/${encodeURIComponent(actionName)}`, origin).href;
  const perform = async () => {
    switch (step.interaction) {
      case "click": return control.click();
      case "submit": return control.locator('button[type="submit"]').click();
      case "swipe":
      case "drag": return swipe(page, control, step);
      default: throw new UnsupportedTestStepError(step, "browser");
    }
  };
  await control.waitFor({ state: "visible" });
  const pendingResponse = page.waitForResponse((response) =>
    response.url() === actionUrl && response.request().method() === "POST");
  // Surface a failed pointer operation or selector as the primary error.
  void pendingResponse.catch(() => undefined);
  await perform();
  const response = await pendingResponse;
  if (!response.ok()) {
    return { observation: { allowed: false, error: `${actionName}: HTTP ${response.status()} ${await response.text()}` } };
  }
  const body = await response.json() as { result?: TestValue };
  return {
    observation: { allowed: true, actions: [step.actionId!], ...(body.result === undefined ? {} : { result: body.result }) },
    input: response.request().postDataJSON() as Record<string, unknown>,
  };
}

async function availablePort(): Promise<number> {
  const server = createServer();
  return new Promise((done, fail) => {
    server.once("error", fail);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close((error) => {
        if (error) fail(error);
        else if (address && typeof address === "object") done(address.port);
        else fail(new Error("Could not allocate a test port"));
      });
    });
  });
}

function launchServer(directory: string, databasePath: string, port: number) {
  const child = spawn(process.execPath, ["--import", loader, "server.ts"], {
    cwd: directory,
    env: { ...subprocessEnvironment, NODE_ENV: "development", HOST: "127.0.0.1", PORT: String(port), DATABASE_PATH: databasePath,
      SLOPMISSLE_BOOTSTRAP_IDENTITY: "", SLOPMISSLE_BOOTSTRAP_PASSWORD: "", SLOPMISSLE_BOOTSTRAP_ROLES: "" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const origin = `http://127.0.0.1:${port}`;
  let output = "";
  const capture = (chunk: Buffer) => { output = (output + chunk.toString()).slice(-8_000); };
  child.stdout.on("data", capture);
  child.stderr.on("data", capture);
  const exit = new Promise<void>((done) => {
    child.once("exit", () => done());
    child.once("error", (error) => { capture(Buffer.from(error.message)); done(); });
  });
  return {
    origin,
    async ready(): Promise<void> {
      const deadline = Date.now() + 15_000;
      while (Date.now() < deadline && child.exitCode === null) {
        if (output.includes(origin)) {
          const response = await fetch(`${origin}/health`, { signal: AbortSignal.timeout(1_000) }).catch(() => null);
          if (response?.ok) return;
        }
        await delay(80);
      }
      throw new Error(`Generated application did not start\n${output}`);
    },
    async close(): Promise<void> {
      child.kill("SIGTERM");
      const stopped = await Promise.race([exit.then(() => true), delay(1_000, false, { ref: false })]);
      if (!stopped) { child.kill("SIGKILL"); await exit; }
    },
  };
}

async function provision(
  directory: string,
  databasePath: string,
  identifier: string,
  password: string,
  roles: readonly string[],
): Promise<void> {
  const moduleUrl = pathToFileURL(join(directory, "src/authentication.generated.ts")).href;
  const bootstrap = "const { createGeneratedAuthentication } = await import(process.argv[1]); (await createGeneratedAuthentication(process.argv[2])).close();";
  const child = spawn(process.execPath, ["--import", loader, "--input-type=module", "--eval", bootstrap, moduleUrl, databasePath], {
    cwd: directory,
    env: { ...subprocessEnvironment, NODE_ENV: "development", SLOPMISSLE_BOOTSTRAP_IDENTITY: identifier, SLOPMISSLE_BOOTSTRAP_PASSWORD: password,
      SLOPMISSLE_BOOTSTRAP_ROLES: roles.join(",") },
    stdio: ["ignore", "ignore", "pipe"],
  });
  let error = "";
  child.stderr.setEncoding("utf8").on("data", (text: string) => { error += text; });
  await new Promise<void>((done, fail) => {
    child.once("error", fail);
    child.once("close", (code) => code === 0 ? done() : fail(new Error(`Could not provision the test identity\n${error}`)));
  });
}

function browserDriver(options: {
  readonly application: ApplicationIr;
  readonly persistenceId: string;
  readonly browser: Browser;
  readonly directory: string;
  readonly testCase: TestCase;
  readonly headed: boolean;
}): TestPlanDriver {
  const { application, browser, directory, testCase, headed } = options;
  const relational = lowerToRelational(application, { persistenceId: options.persistenceId });
  const names = new Map(application.nodes.map((node) => [node.id, node.name]));
  const eventIds = new Map(application.nodes.flatMap((node) => node.kind === "event" ? [[node.name, node.id]] : []));
  let hasOutbox = false;
  let database: DatabaseSync | undefined;
  let server: ReturnType<typeof launchServer> | undefined;
  let databasePath: string;
  const contexts = new Map<string, BrowserContext>();
  const actions = new Map<number, Awaited<ReturnType<typeof interact>>>();
  let page: Page | undefined;
  const seeder = createSeeder({
    relational, entityNames: names, client: () => database, constrainGeneratedValues: true,
  });

  return {
    layer: "e2e",
    name: "browser",
    async setUp() {
      databasePath = join(directory, `test-${randomBytes(8).toString("hex")}.sqlite`);
      server = launchServer(directory, databasePath, await availablePort());
      try {
        await server.ready();
        database = new DatabaseSync(databasePath);
        database.exec("pragma busy_timeout = 5000; pragma foreign_keys = on");
        hasOutbox = database.prepare("select 1 from sqlite_master where type = 'table' and name = 'slopmissle_outbox_events'").get() !== undefined;
      } catch (error) {
        await server.close();
        throw error;
      }
    },
    async tearDown() {
      try {
        if (headed && page && !page.isClosed()) await delay(4_000);
        await Promise.all([...contexts.values()].map((context) => context.close()));
      } finally {
        database?.close();
        await server?.close();
      }
    },
    async execute(step, context) {
      switch (step.kind) {
        case "seed":
          return seeder.seed({
            fixtureId: step.fixtureId, count: step.count, seed: `${context.caseId}.${context.stepIndex}.${step.fixtureId}`,
            ...(step.fieldValues === undefined ? {} : { fieldValues: step.fieldValues }),
          }, context.plan);
        case "authenticate": {
          const actor = context.plan.actors.find((candidate) => candidate.id === step.actorId)!;
          let session = contexts.get(actor.id);
          if (session) {
            page = session.pages()[0];
            if (headed) await page?.bringToFront();
            return { allowed: true, detail: { actorId: actor.id } };
          }
          session = await browser.newContext({ hasTouch: true, serviceWorkers: "block" });
          const origin = server!.origin;
          await session.route("**/*", (route) => new URL(route.request().url()).origin === origin
            ? route.continue() : route.abort());
          session.setDefaultTimeout(browserTimeout);
          contexts.set(actor.id, session);
          page = await session.newPage();
          if (headed) {
            await page.bringToFront();
            console.log(`  Browser session: ${actor.name}`);
          }
          if (actor.kind === "anonymous") return { allowed: true, detail: { actorId: actor.id } };
          const passwordProvider = application.authentication?.providers.find((provider) => provider.kind === "password");
          const nextRoute = testCase.steps.slice(context.stepIndex! + 1).find((candidate) => candidate.kind === "navigate");
          if (!passwordProvider || !nextRoute) throw new UnsupportedTestStepError(step, "browser: no password sign-in binding");
          const identifier = `test-${randomBytes(8).toString("hex")}@example.test`;
          const password = randomBytes(12).toString("base64url").repeat(Math.ceil(passwordProvider.minimumLength / 16)).slice(0, passwordProvider.maximumLength);
          await provision(directory, databasePath, identifier, password, actor.roleIds.map((role) => names.get(role)!));
          await page.goto(routeUrl(nextRoute.path, origin).href);
          const form = page.locator('form[data-slopmissle-authentication="sign-in"]');
          await form.locator('input[name="identifier"]').fill(identifier);
          await form.locator('input[name="password"]').fill(password);
          const [response] = await Promise.all([
            page.waitForResponse((response) => new URL(response.url()).pathname === `/auth/password/${encodeURIComponent(passwordProvider.name)}/sign-in`),
            form.locator('button[type="submit"]').click(),
          ]);
          if (!response.ok()) return { allowed: false, error: `Sign-in failed with HTTP ${response.status()}` };
          await form.waitFor({ state: "detached" });
          return { allowed: true, detail: { actorId: actor.id } };
        }
        case "navigate": {
          if (!page) throw new Error("The journey has no active browser session");
          const url = routeUrl(step.path, server!.origin);
          if (page.url() !== url.href) await page.goto(url.href);
          await page.locator(`html${attribute("data-slopmissle-route", step.routeName)}`).waitFor({ state: "attached" });
          return { allowed: true, rendered: [step.viewId], detail: { path: step.path } };
        }
        case "interact": {
          if (!page) throw new Error("The journey has no active browser session");
          const action = step.actionId && names.get(step.actionId);
          if (!action) throw new UnsupportedTestStepError(step, "browser: interaction has no action binding");
          const outboxBefore = hasOutbox
            ? database!.prepare("select coalesce(max(rowid), 0) as last from slopmissle_outbox_events").get()?.["last"]
            : undefined;
          const binding = step.inputFromResult;
          const expected = binding === undefined ? undefined : actions.get(binding.stepIndex)?.observation.result;
          const recordKey = typeof expected === "string" || typeof expected === "number" ? expected : undefined;
          if (binding && recordKey === undefined) return { allowed: false, error: `Step ${binding.stepIndex} returned no record key` };
          const result = await interact(page, server!.origin, action, step, context.inputs, recordKey);
          actions.set(context.stepIndex!, result);
          if (binding && result.observation.allowed && result.input?.[binding.name] !== recordKey) {
            return { allowed: false, error: `${action} did not use the record returned by step ${binding.stepIndex}` };
          }
          if (typeof outboxBefore !== "number") return result.observation;
          const events = database!.prepare("select event_name from slopmissle_outbox_events where rowid > ? order by rowid").all(outboxBefore);
          return {
            ...result.observation,
            events: events.flatMap((event) => {
              const id = typeof event["event_name"] === "string" ? eventIds.get(event["event_name"]) : undefined;
              return id === undefined ? [] : [id];
            }),
          };
        }
        case "readRecord": {
          const table = tableFor(relational, step.entityId);
          if (!table || table.primaryKey.length !== 1) throw new UnsupportedTestStepError(step, "browser SQLite: no single-column primary key");
          const action = actions.get(step.key.stepIndex);
          const key = step.key.inputName === undefined ? action?.observation.result : action?.input?.[step.key.inputName];
          if (typeof key !== "string" && typeof key !== "number") return { allowed: false, error: "The prior action did not supply a record key" };
          const primaryKey = table.columns.find((column) => column.id === table.primaryKey[0])!;
          const row = database!.prepare(`select * from ${JSON.stringify(table.name)} where ${JSON.stringify(primaryKey.name)} = ?`).get(key);
          if (!row) return { allowed: false, error: `No stored record for ${step.entityId} at key ${key}` };
          const fields = step.fields.map((field) => {
            const name = sqlColumnName(field);
            const column = table.columns.find((candidate) => candidate.name === name);
            const value = row[name];
            if (!column || value === undefined || typeof value === "bigint" || value instanceof Uint8Array) {
              throw new UnsupportedTestStepError(step, `browser SQLite: field ${field} cannot be observed`);
            }
            return [field, column.type === "boolean" && value !== null ? Boolean(value) : value] as const;
          });
          return { allowed: true, result: Object.fromEntries(fields) };
        }
        default:
          throw new UnsupportedTestStepError(step, "browser");
      }
    },
  };
}

async function browserTests(args: readonly string[]): Promise<void> {
  const headed = args.includes("--headed");
  const positional = args.filter((arg) => arg !== "--headed");
  const [source, targetName, match] = positional;
  if (!source || positional.length > 3 || positional.some((arg) => arg.startsWith("--"))) {
    throw new Error("Usage: pnpm test:browser <app.slop> [target] [case-id-substring] [--headed]");
  }
  const { application, targets } = compileProject(await readFile(resolve(source), "utf8"));
  const target = targetName ? targets.find((candidate) => candidate.name === targetName) : targets[0];
  if (!target || target.dialect !== "sqlite" || target.host !== "local-node") {
    throw new Error("Browser tests require a SQLite target with the local-node host");
  }
  const plan = lowerToTestPlan(application, { layers: ["e2e"] });
  const cases = plan.suites.flatMap((suite) => suite.cases)
    .filter((testCase) => testCase.kind === "journey" && (!match || testCase.id.includes(match)));
  if (cases.length === 0) throw new Error("No matching browser journeys");
  const directory = await mkdtemp(join(workspace, ".slopmissle-browser-"));
  let browser: Browser | undefined;
  try {
    let generationStatus = 0;
    await runCli([source, "--target", target.name, "--app", directory], {
      log: () => undefined,
      setExitCode: (code) => { generationStatus = code; },
    });
    if (generationStatus) throw new Error("Could not generate the application under test");
    const executablePath = process.env.SLOPMISSLE_BROWSER_EXECUTABLE;
    browser = await chromium.launch({
      ...(executablePath ? { executablePath } : headed ? { channel: "chrome" } : {}),
      ...(headed ? { headless: false, slowMo: 550 } : {}),
    });
    for (const testCase of cases) {
      if (headed) console.log(`Watching ${testCase.name}`);
      const driver = browserDriver({ application, persistenceId: target.persistenceId, browser, directory, testCase, headed });
      const result = await createHarness(plan, driver, { strict: true }).run(testCase.id);
      console.log(`${result.status} ${testCase.name}`);
      for (const failure of result.failures) console.error(`  ${failure}`);
      if (result.unsupportedSteps.length) console.error(`  Unsupported steps: ${result.unsupportedSteps.join(", ")}`);
      if (result.status !== "passed") process.exitCode = 1;
    }
  } finally {
    try {
      await browser?.close();
    } finally {
      await rm(directory, { recursive: true });
    }
  }
}

await browserTests(process.argv.slice(2)).catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
