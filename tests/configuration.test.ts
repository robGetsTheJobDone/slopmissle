import { describe, expect, it } from "vitest";
import { compileProject } from "@slopmissle/dsl";
import {
  RuntimeConfigurationError,
  redactRuntimeConfiguration,
  resolveEnvironmentConfiguration,
} from "@slopmissle/runtime";
import { assembleRuntime } from "@slopmissle/runtime";
import { emitRuntimeBootstrap } from "@slopmissle/typescript";

const configuredApplication = `app Configured

configuration DatabaseUrl: url secret key "DATABASE_URL" scope production
configuration FeatureEnabled: boolean = true
configuration WorkerCount: integer = 4
configuration RequestTimeout: duration = 2 seconds

entity Record { value: string }
persistence Store { stores Record consistency transactional }
extern handler executeWork(): boolean
job ExecuteWork { handler executeWork retries 0 backoff fixed }
workflow Work { steps ExecuteWork failure halt }
schedule EveryMinute { interval 1 minutes fires Work }
schedulerAdapter Scheduler {
  protocol postgres
  url DatabaseUrl
  lease 5 minutes
  pollInterval 1 seconds
  batchSize 8
}
deployment ProductionRuntime {
  environment production
  bindScheduler Scheduler
}
target Production { persistence Store dialect postgres deployment ProductionRuntime }
`;

describe("typed configuration and secrets", () => {
  it("preserves declaration order across extracted operational configuration lowering", () => {
    const application = compileProject(`app Ordered
configuration First: string = "one"
feature Switch { type boolean default enabled rollout 100 percent key global whenUnavailable useDefault }
configuration Last: integer = 2
entity Record { value: string }
persistence Store { stores Record consistency transactional }
target Local { persistence Store dialect sqlite }
`).application;

    expect(application.nodes.slice(0, 4).map((node) => `${node.kind}:${node.name}`)).toEqual([
      "application:Ordered",
      "configuration:First",
      "featureFlag:Switch",
      "configuration:Last",
    ]);
    expect(application.edges.slice(0, 3)).toEqual([
      { kind: "contains", from: "app.ordered", to: "configuration.first" },
      { kind: "contains", from: "app.ordered", to: "feature-flag.switch" },
      { kind: "contains", from: "app.ordered", to: "configuration.last" },
    ]);
  });

  it("lowers typed declarations and resolves adapter references", () => {
    const project = compileProject(configuredApplication);
    expect(project.application.nodes).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "configuration", name: "DatabaseUrl", environmentKey: "DATABASE_URL", valueKind: "url", secret: true, required: true, environmentScopes: ["production"] }),
      expect.objectContaining({ kind: "configuration", name: "FeatureEnabled", defaultValue: true, required: false }),
      expect.objectContaining({ kind: "configuration", name: "WorkerCount", defaultValue: 4 }),
      expect.objectContaining({ kind: "configuration", name: "RequestTimeout", defaultValue: 2_000 }),
    ]));
    const manifest = assembleRuntime(project.application, project.targets[0]!);
    expect(manifest.schedulerAdapter?.connectionConfigurationKey).toBe("DATABASE_URL");
    expect(manifest.configurations).toEqual([
      expect.objectContaining({ name: "DatabaseUrl", environmentKey: "DATABASE_URL", valueKind: "url", secret: true, environmentScopes: ["production"] }),
    ]);
    const generated = emitRuntimeBootstrap(manifest);
    expect(generated).toContain("resolveRuntimeEnvironment");
    expect(generated).toContain('"DATABASE_URL": string');
  });

  it("rejects configuration use outside its deployment environment scope", () => {
    const project = compileProject(configuredApplication.replace("environment production", "environment staging"));
    expect(() => assembleRuntime(project.application, project.targets[0]!)).toThrow("CONFIGURATION_OUT_OF_SCOPE");
  });

  it("rejects type mismatches, embedded secret defaults, and unknown references", () => {
    expect(() => compileProject(configuredApplication.replace("DatabaseUrl: url", "DatabaseUrl: string")))
      .toThrow("CONFIGURATION_TYPE_MISMATCH");
    expect(() => compileProject(configuredApplication.replace(
      'DatabaseUrl: url secret key "DATABASE_URL" scope production',
      'DatabaseUrl: url secret key "DATABASE_URL" scope production = "https://secret.test"',
    ))).toThrow("SECRET_CONFIGURATION_DEFAULT");
    expect(() => compileProject(configuredApplication.replace("url DatabaseUrl", "url MissingDatabaseUrl")))
      .toThrow("UNKNOWN_CONFIGURATION_REFERENCE");
  });

  it("parses environment values, applies defaults, and redacts secrets", () => {
    const descriptors = [
      { id: "config.url", name: "DatabaseUrl", environmentKey: "DATABASE_URL", valueKind: "url" as const, secret: true, required: true },
      { id: "config.enabled", name: "Enabled", environmentKey: "ENABLED", valueKind: "boolean" as const, secret: false, required: false, defaultValue: true },
      { id: "config.workers", name: "Workers", environmentKey: "WORKERS", valueKind: "integer" as const, secret: false, required: true },
      { id: "config.timeout", name: "Timeout", environmentKey: "TIMEOUT", valueKind: "duration" as const, secret: false, required: true },
    ];
    const resolved = resolveEnvironmentConfiguration(descriptors, {
      DATABASE_URL: "postgresql://user:password@localhost/app",
      WORKERS: "4",
      TIMEOUT: "15s",
    });
    expect(resolved).toEqual({
      DATABASE_URL: "postgresql://user:password@localhost/app",
      ENABLED: true,
      WORKERS: 4,
      TIMEOUT: 15_000,
    });
    expect(redactRuntimeConfiguration(descriptors, resolved)).toEqual({
      ...resolved,
      DATABASE_URL: "[REDACTED]",
    });
    expect(() => resolveEnvironmentConfiguration(descriptors, {
      DATABASE_URL: "contains-super-secret-value",
      WORKERS: "4",
      TIMEOUT: "15s",
    })).toThrow(RuntimeConfigurationError);
    try {
      resolveEnvironmentConfiguration(descriptors, { DATABASE_URL: "contains-super-secret-value", WORKERS: "4", TIMEOUT: "15s" });
    } catch (error) {
      expect(String(error)).not.toContain("contains-super-secret-value");
    }
  });
});
