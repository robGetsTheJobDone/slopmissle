// Generated from the Slopmissle test plan. Do not edit.
// Agent-driven tests that let a model exercise the application and its declared agents.
// Stack: scripted. Harness: agent runner in a application environment, requires database, renderer, http, model.

import { describe, expect, it } from "vitest";
import { createHarness, describeFailures, describeUnsupported } from "@slopmissle/test-harness";
import { applicationTestPlan } from "./application.test-plan.js";
import { createScriptedAgentTestDriver } from "@slopmissle/test-agent-scripted";

describe("LocalBistro agent suite on scripted", () => {
  const harness = createHarness(applicationTestPlan, createScriptedAgentTestDriver(), { strict: false });

  it("A driving agent can accomplish CreateRestaurant unaided [normal]", async (context) => {
    const result = await harness.run("case:agent:exploration:navigation-app:action-restaurant-create");
    if (result.status === "unsupported") context.skip(describeUnsupported(result));
    expect(describeFailures(result), describeFailures(result)).toBe("");
  }, 180000);

  it("A driving agent can accomplish ToggleRestaurantActive unaided [normal]", async (context) => {
    const result = await harness.run("case:agent:exploration:navigation-app:action-restaurant-toggle-active");
    if (result.status === "unsupported") context.skip(describeUnsupported(result));
    expect(describeFailures(result), describeFailures(result)).toBe("");
  }, 180000);
});
