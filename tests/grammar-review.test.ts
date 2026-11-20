import { describe, expect, it } from "vitest";
import { compileProject } from "@slopmissle/dsl";

describe("grammar regression review", () => {
  it("keeps configuration declarations reachable from the application parser", () => {
    expect(() => compileProject(`app Configured
configuration UploadEndpoint: url secret key "UPLOAD_ENDPOINT"
entity Record { value: string required }
persistence Primary { stores Record consistency transactional }
target Local { persistence Primary dialect sqlite }
`)).not.toThrow();
  });

  it("accepts zero-payload events", () => {
    const project = compileProject(`app Signals
entity Record { value: string required }
persistence Primary { stores Record consistency transactional }
outbox Events { using Primary retries 4 backoff exponential }
event RefreshRequested {}
mutation RequestRefresh {
  transaction { emit RefreshRequested {} }
}
effect ConsumeRefresh {
  on RefreshRequested
  handler "consumeRefresh"
}
target Local {
  persistence Primary
  dialect sqlite
}`);
    expect(project.application.nodes).toContainEqual(expect.objectContaining({
      kind: "event",
      name: "RefreshRequested",
      fields: [],
    }));
  });

  it("allows resource-authorization roles without legacy capability grants", () => {
    const project = compileProject(`app ResourceRoles
entity Record { value: string required }
persistence Primary { stores Record consistency transactional }
role Editor {}
permission EditRecord on Record { allow role Editor }
mutation UpdateRecord(id: string, value: string) {
  transaction { update Record by id { value: value } }
}
authorization UpdateRecordAccess {
  operation UpdateRecord
  permission EditRecord
  resource Record by id
}
target Local { persistence Primary dialect sqlite }
`);
    expect(project.application.authorization.permissions[0]?.allows)
      .toEqual([expect.objectContaining({ kind: "role", roleName: "Editor" })]);
  });

  it("keeps runtime invocation targets shared by rate limits and idempotency", () => {
    const source = `app RuntimeTargets
entity Record { value: string required }
persistence Primary { stores Record consistency transactional }
query Records { from Record select value }
keyValueStore RuntimeState {
  namespace limits
  namespace idempotency
  durability recoverable
}
keyValueAdapter StateAdapter {
  for RuntimeState
  protocol redis
  url "REDIS_URL"
  prefix "runtime-targets"
}
rateLimit RecordsLimit {
  on Records
  store RuntimeState.limits
  key global
  permits 10 per 1 minutes
  whenUnavailable deny
}
idempotencyPolicy RecordsIdempotency {
  on Records
  store RuntimeState.idempotency
  requirement optional
  retention 1 hours
}
deployment LocalRuntime {
  environment local
  bindKeyValue StateAdapter
}
target Local {
  persistence Primary
  dialect sqlite
  deployment LocalRuntime
}`;
    expect(() => compileProject(source)).not.toThrow();
  });
});
