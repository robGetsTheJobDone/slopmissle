// Generated from the Slopmissle test plan. Do not edit.
// Server-side contract tests over queries, mutations, invariants, authorization, jobs, and durable state.
// Stack: sqlite. Harness: node runner in a server environment, requires database, clock, outbox.

import { describe, expect, it } from "vitest";
import { createHarness, describeFailures, describeUnsupported } from "@slopmissle/test-harness";
import { applicationTestPlan } from "./application.test-plan.js";
import { createSqliteBackendTestDriver } from "@slopmissle/test-backend-sqlite";
import { applicationIr } from "./application.ir.js";

describe("LocalBistro backend suite on sqlite", () => {
  const harness = createHarness(applicationTestPlan, createSqliteBackendTestDriver({ application: applicationIr }), { strict: false });

  it("RestaurantCapacityPositive is enforced [high]", async (context) => {
    const result = await harness.run("case:backend:invariant:invariant-restaurant-capacity-positive");
    if (result.status === "unsupported") context.skip(describeUnsupported(result));
    expect(describeFailures(result), describeFailures(result)).toBe("");
  }, 15000);

  it("AddRestaurant rejects input that fails \"Restaurant name is required\" [high]", async (context) => {
    const result = await harness.run("case:backend:mutation-guard:mutation-restaurant-add:0");
    if (result.status === "unsupported") context.skip(describeUnsupported(result));
    expect(describeFailures(result), describeFailures(result)).toBe("");
  }, 15000);

  it("AddRestaurant rejects input that fails \"Restaurant capacity must be positive\" [high]", async (context) => {
    const result = await harness.run("case:backend:mutation-guard:mutation-restaurant-add:1");
    if (result.status === "unsupported") context.skip(describeUnsupported(result));
    expect(describeFailures(result), describeFailures(result)).toBe("");
  }, 15000);

  it("AddRestaurant applies its writes [critical]", async (context) => {
    const result = await harness.run("case:backend:mutation:mutation-restaurant-add");
    if (result.status === "unsupported") context.skip(describeUnsupported(result));
    expect(describeFailures(result), describeFailures(result)).toBe("");
  }, 15000);

  it("SetRestaurantActive applies its writes [critical]", async (context) => {
    const result = await harness.run("case:backend:mutation:mutation-restaurant-set-active");
    if (result.status === "unsupported") context.skip(describeUnsupported(result));
    expect(describeFailures(result), describeFailures(result)).toBe("");
  }, 15000);

  it("LocalEvents delivers every enqueued event exactly once [high]", async (context) => {
    const result = await harness.run("case:backend:outbox:outbox-local-events");
    if (result.status === "unsupported") context.skip(describeUnsupported(result));
    expect(describeFailures(result), describeFailures(result)).toBe("");
  }, 15000);

  it("ListRestaurants returns page result [high]", async (context) => {
    const result = await harness.run("case:backend:query:query-restaurant-list");
    if (result.status === "unsupported") context.skip(describeUnsupported(result));
    expect(describeFailures(result), describeFailures(result)).toBe("");
  }, 15000);

  it("RestaurantUpdates refreshes on its events [normal]", async (context) => {
    const result = await harness.run("case:backend:subscription:subscription-restaurant-updates");
    if (result.status === "unsupported") context.skip(describeUnsupported(result));
    expect(describeFailures(result), describeFailures(result)).toBe("");
  }, 15000);
});
