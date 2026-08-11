import { describe, expect, it } from "vitest";
import { compileProject } from "@slopmissle/dsl";
import {
  assembleRuntime,
  createMemoryRuntimeAuditSink,
  createRuntimeAudit,
  RuntimeAuditSinkError,
  type AuditDefinition,
} from "@slopmissle/runtime";
import { emitTypeScript } from "@slopmissle/typescript";

const definition: AuditDefinition = {
  id: "audit.record-administration",
  name: "RecordAdministration",
  actor: "principal",
  subjectInput: "id",
  retentionSeconds: 7 * 86_400,
  redactInputs: ["secret"],
  captureInput: true,
  captureResult: true,
  unavailable: "deny",
  mutations: ["UpdateRecord"],
};

describe("authorization-derived audit records", () => {
  it("lowers secured mutation coverage and generates one audit boundary", () => {
    const project = compileProject(`app Audited
entity Record { value: string required secret: string }
persistence Primary { stores Record consistency transactional }
identity User { claim email: string }
capability ManageRecords
role Admin { grants ManageRecords }
mutation UpdateRecord(id: string, value: string, secret: string) {
  requires ManageRecords
  transaction {
    update Record by id { value: value }
  }
}
policy AdminsManage {
  principal User
  role Admin
  authorizes UpdateRecord
}
audit RecordAdministration {
  records UpdateRecord
  actor principal
  subject input.id
  retain 7 years
  redact input.secret
  capture input
  whenUnavailable deny
}
target Local { persistence Primary dialect sqlite }
`);
    const assembly = assembleRuntime(project.application, project.targets[0]!);
    expect(assembly.audits).toEqual([expect.objectContaining({
      name: "RecordAdministration",
      mutations: ["UpdateRecord"],
      subjectInput: "id",
      redactInputs: ["secret"],
      captureInput: true,
      captureResult: false,
      unavailable: "deny",
    })]);
    const generated = emitTypeScript(project.application);
    expect(generated).toContain("async () => runtime.audit(");
    expect(generated.match(/policy: \"RecordAdministration\"/g)).toHaveLength(1);
    expect(generated.indexOf("runtime.audit(")).toBeLessThan(
      generated.indexOf('runtime.authorize(principal, "ManageRecords")'),
    );
    expect(generated.indexOf('runtime.transaction("UpdateRecord"')).toBeLessThan(
      generated.indexOf("runtime.audit("),
    );
  });

  it("records allowed, denied, and failed outcomes without leaking redacted values", async () => {
    const sink = createMemoryRuntimeAuditSink();
    const audit = createRuntimeAudit({
      definitions: [definition],
      sink,
      clock: () => Date.UTC(2026, 0, 1),
      id: () => `audit-${sink.records().length + 1}`,
      context: () => ({ correlationId: "request-1" }),
    });
    const invocation = {
      policy: "RecordAdministration",
      action: "UpdateRecord",
      actorId: "user-1",
      subjectType: "Record",
      subjectId: "record-1",
      input: { id: "record-1", value: "visible", secret: "never-store-this" },
    };

    await expect(audit.execute(invocation, () => undefined, () => ({ version: 2 })))
      .resolves.toEqual({ version: 2 });
    await expect(audit.execute(invocation, () => { throw new Error("denied details"); }, () => undefined))
      .rejects.toThrow("denied details");
    await expect(audit.execute(invocation, () => undefined, () => { throw new Error("database details"); }))
      .rejects.toThrow("database details");

    expect(sink.records().map((record) => [record.authorization.decision, record.outcome]))
      .toEqual([
        ["allowed", "succeeded"],
        ["denied", "rejected"],
        ["allowed", "failed"],
      ]);
    expect(sink.records()[0]).toMatchObject({
      actor: { kind: "principal", id: "user-1" },
      subject: { type: "Record", id: "record-1" },
      correlationId: "request-1",
      input: { id: "record-1", value: "visible", secret: "[REDACTED]" },
      result: { version: 2 },
      retainUntil: "2026-01-08T00:00:00.000Z",
    });
    expect(JSON.stringify(sink.records())).not.toContain("never-store-this");
    expect(JSON.stringify(sink.records())).not.toContain("database details");
    expect(JSON.stringify(sink.records())).not.toContain("denied details");
  });

  it("makes audit sink availability an explicit allow-or-deny policy", async () => {
    const invocation = {
      policy: "RecordAdministration",
      action: "UpdateRecord",
      actorId: "user-1",
      subjectType: "Record",
      subjectId: "record-1",
      input: { id: "record-1" },
    };
    const unavailable = { atomicity: "transactional" as const, append: () => { throw new Error("offline"); } };
    const deny = createRuntimeAudit({ definitions: [definition], sink: unavailable });
    await expect(deny.execute(invocation, () => undefined, () => "changed"))
      .rejects.toBeInstanceOf(RuntimeAuditSinkError);

    const allow = createRuntimeAudit({
      definitions: [{ ...definition, unavailable: "allow" }],
      sink: unavailable,
    });
    await expect(allow.execute(invocation, () => undefined, () => "changed"))
      .resolves.toBe("changed");
  });
});
