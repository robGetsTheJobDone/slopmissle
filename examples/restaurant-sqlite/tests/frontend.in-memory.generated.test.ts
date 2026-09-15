// Generated from the Slopmissle test plan. Do not edit.
// Rendering and interaction tests over views, components, navigation, state, and theming.
// Stack: in-memory. Harness: dom runner in a browser environment, requires renderer, design-system.

import { describe, expect, it } from "vitest";
import { createHarness, describeFailures, describeUnsupported } from "@slopmissle/test-harness";
import { applicationTestPlan } from "./application.test-plan.js";
import { createFrontendTestDriver } from "@slopmissle/test-frontend";
import { applicationIr } from "./application.ir.js";

describe("LocalBistro frontend suite on in-memory", () => {
  const harness = createHarness(applicationTestPlan, createFrontendTestDriver({ application: applicationIr }), { strict: false });

  it("RestaurantList renders the empty state for restaurant [normal]", async (context) => {
    const result = await harness.run("case:frontend:collection-empty:view-restaurant-list:restaurant");
    if (result.status === "unsupported") context.skip(describeUnsupported(result));
    expect(describeFailures(result), describeFailures(result)).toBe("");
  }, 15000);

  it("RestaurantList renders the error state for restaurant [normal]", async (context) => {
    const result = await harness.run("case:frontend:collection-error:view-restaurant-list:restaurant");
    if (result.status === "unsupported") context.skip(describeUnsupported(result));
    expect(describeFailures(result), describeFailures(result)).toBe("");
  }, 15000);

  it("RestaurantList renders the loading state for restaurant [normal]", async (context) => {
    const result = await harness.run("case:frontend:collection-loading:view-restaurant-list:restaurant");
    if (result.status === "unsupported") context.skip(describeUnsupported(result));
    expect(describeFailures(result), describeFailures(result)).toBe("");
  }, 15000);

  it("RestaurantList renders both conditional branches [normal]", async (context) => {
    const result = await harness.run("case:frontend:conditional:view-restaurant-list:ui-restaurant-active-condition");
    if (result.status === "unsupported") context.skip(describeUnsupported(result));
    expect(describeFailures(result), describeFailures(result)).toBe("");
  }, 15000);

  it("RestaurantList dispatches its form action [high]", async (context) => {
    const result = await harness.run("case:frontend:form-submit:view-restaurant-list:view-restaurant-list-form-create-restaurant-form");
    if (result.status === "unsupported") context.skip(describeUnsupported(result));
    expect(describeFailures(result), describeFailures(result)).toBe("");
  }, 15000);

  it("RestaurantList blocks submit while required fields are empty [high]", async (context) => {
    const result = await harness.run("case:frontend:form-validation:view-restaurant-list:view-restaurant-list-form-create-restaurant-form");
    if (result.status === "unsupported") context.skip(describeUnsupported(result));
    expect(describeFailures(result), describeFailures(result)).toBe("");
  }, 15000);

  it("AppNavigation starts at restaurants [high]", async (context) => {
    const result = await harness.run("case:frontend:navigation:navigation-app");
    if (result.status === "unsupported") context.skip(describeUnsupported(result));
    expect(describeFailures(result), describeFailures(result)).toBe("");
  }, 15000);

  it("LocalBistroNativeDesign applies its dark mode [normal]", async (context) => {
    const result = await harness.run("case:frontend:theme:design-system-local-bistro-native:dark");
    if (result.status === "unsupported") context.skip(describeUnsupported(result));
    expect(describeFailures(result), describeFailures(result)).toBe("");
  }, 15000);

  it("LocalBistroNativeDesign applies its light mode [normal]", async (context) => {
    const result = await harness.run("case:frontend:theme:design-system-local-bistro-native:light");
    if (result.status === "unsupported") context.skip(describeUnsupported(result));
    expect(describeFailures(result), describeFailures(result)).toBe("");
  }, 15000);

  it("LocalBistroDesign applies its dark mode [normal]", async (context) => {
    const result = await harness.run("case:frontend:theme:design-system-local-bistro:dark");
    if (result.status === "unsupported") context.skip(describeUnsupported(result));
    expect(describeFailures(result), describeFailures(result)).toBe("");
  }, 15000);

  it("LocalBistroDesign applies its light mode [normal]", async (context) => {
    const result = await harness.run("case:frontend:theme:design-system-local-bistro:light");
    if (result.status === "unsupported") context.skip(describeUnsupported(result));
    expect(describeFailures(result), describeFailures(result)).toBe("");
  }, 15000);

  it("BistroStory renders its tree [high]", async (context) => {
    const result = await harness.run("case:frontend:view:view-bistro-story");
    if (result.status === "unsupported") context.skip(describeUnsupported(result));
    expect(describeFailures(result), describeFailures(result)).toBe("");
  }, 15000);

  it("RestaurantList renders its tree [high]", async (context) => {
    const result = await harness.run("case:frontend:view:view-restaurant-list");
    if (result.status === "unsupported") context.skip(describeUnsupported(result));
    expect(describeFailures(result), describeFailures(result)).toBe("");
  }, 15000);
});
