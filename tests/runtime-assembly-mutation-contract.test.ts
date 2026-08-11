import { describe, expect, it } from "vitest";
import { compileProject } from "@slopmissle/dsl";
import { assembleRuntime } from "@slopmissle/runtime";

const project = compileProject(`app RuntimeMutationRequirements
entity Record { value: string required }
query Records { from Record select value }
mutation UpdateRecord {
  update Record by id
  input id: string required
  input value: string required
  set value from value
}
persistence Store { stores Record consistency transactional }
transaction AtomicUpdate { using Store includes UpdateRecord }
target Production { persistence Store dialect sqlite }
`);

const operationsFor = (nodes: typeof project.application.nodes): readonly string[] =>
  assembleRuntime({ ...project.application, nodes } as never, project.targets[0]!).persistence.operations;

const retainedInfrastructure = project.application.nodes.filter((node) =>
  node.kind !== "query" && node.kind !== "mutation" && node.kind !== "transaction"
);
const query = project.application.nodes.find((node) => node.kind === "query")!;
const mutation = project.application.nodes.find((node) => node.kind === "mutation")!;
const transaction = project.application.nodes.find((node) => node.kind === "transaction")!;

describe("runtime mutation persistence requirements", () => {
  it("derives query independently from query nodes", () => {
    expect(operationsFor([...retainedInfrastructure, query])).toEqual(["query"]);
  });

  it("derives direct updates independently from update mutations", () => {
    expect(operationsFor([...retainedInfrastructure, mutation])).toEqual(["update"]);
  });

  it("derives transaction independently from transaction nodes", () => {
    expect(operationsFor([...retainedInfrastructure, transaction])).toEqual(["transaction"]);
  });

  it("derives each executable statement kind, including let-wrapped values", () => {
    const statements = [
      { kind: "query", queryId: "query.records", arguments: [] },
      { kind: "let", name: "created", value: { kind: "create", entityId: "entity.record", fields: [] } },
      { kind: "update", entityId: "entity.record", key: { kind: "literal", value: "id" }, fields: [] },
      { kind: "delete", entityId: "entity.record", key: { kind: "literal", value: "id" } },
    ];
    expect(operationsFor([
      ...retainedInfrastructure,
      { ...mutation, operation: "statements", statements } as never,
    ])).toEqual(["query", "transaction", "create", "update", "delete"]);
  });

  it("ignores assertion and event statements while retaining statement atomicity", () => {
    const statements = [
      { kind: "assert", condition: { kind: "literal", value: true }, message: "must hold" },
      { kind: "emit", eventId: "event.changed", payload: [] },
    ];
    expect(operationsFor([
      ...retainedInfrastructure,
      { ...mutation, operation: "statements", statements } as never,
    ])).toEqual(["transaction"]);
  });
});
