// @vitest-environment jsdom
/**
 * Safety layer contract: consequence classification and the forcing step.
 *
 * Every case drives a REAL semantic edit (`applySemanticEdit`) against a real
 * example application, so the classifier is never tested against a hand-written
 * model that the compiler would not produce.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  applySemanticEdit,
  buildWorkspaceModel,
  type SemanticEditKind,
  type SemanticEditRequest,
  type SemanticEditResult,
} from "@slopmissle/dsl";
import { acknowledgements, mountConsequenceDrawer } from "../apps/grammar-graph/src/consequence.js";
import {
  parseFields,
  parseRoutes,
  safetyContractVersion,
  vocabulary,
  type ConsequenceReport,
} from "../apps/grammar-graph/src/safety.js";
import { classifyEdit } from "../apps/grammar-graph/src/safety-parse.js";

const restaurant = readFileSync("examples/restaurant/app.slop", "utf8");
const club = readFileSync("examples/private-club/app.slop", "utf8");

let sequence = 0;
const edit = (
  kind: SemanticEditKind,
  targetStableId: string,
  payload: Record<string, unknown> = {},
): SemanticEditRequest => ({
  operationId: `op-${sequence++}`,
  kind,
  targetStableId,
  expectedSourceVersion: 0,
  payload,
});

/** The compiler's own view of one declaration's source, for building replacements. */
function declarationSource(source: string, stableId: string): string {
  const declaration = buildWorkspaceModel(source).declarations.find((candidate) => candidate.stableId === stableId);
  if (!declaration) throw new Error(`No declaration ${stableId}.`);
  return declaration.source;
}

/** Replace a declaration with an edited copy of its own real source. */
function rewrite(source: string, stableId: string, change: (text: string) => string): SemanticEditResult {
  return applySemanticEdit(source, edit("replaceDeclaration", stableId, { source: change(declarationSource(source, stableId)) }));
}

function subjects(report: ConsequenceReport): string[] {
  return report.permissionsGained.map((grant) => grant.subject);
}

function operations(report: ConsequenceReport): string[] {
  return report.permissionsGained.map((grant) => grant.operationName);
}

describe("safety classification", () => {
  it("reads fields and routes out of located declaration source only", () => {
    const fields = parseFields(declarationSource(restaurant, "entity.restaurant"));
    expect([...fields.keys()]).toEqual(["name", "capacity", "active", "metadata"]);
    expect(fields.get("capacity")).toEqual({ name: "capacity", type: "integer", required: true, optional: false });
    expect(fields.get("metadata")).toEqual({
      name: "metadata",
      type: "optional<RestaurantMetadata>",
      required: false,
      optional: true,
    });

    const routes = parseRoutes(declarationSource(club, "navigation.club"));
    expect(routes.find((route) => route.name === "families")).toEqual({
      name: "families",
      path: "/admin/families",
      view: "FamilyDirectory",
      requires: "ManageMembership",
    });
  });

  it("degrades to the canonical keyword while the label layer is unimplemented", () => {
    expect(vocabulary("entity").keyword).toBe("entity");
  });

  it("treats adding a field as quiet", () => {
    const result = applySemanticEdit(
      restaurant,
      edit("addField", "entity.restaurant", { name: "guestCount", type: "integer" }),
    );
    const report = classifyEdit(restaurant, result);

    expect(report.contractVersion).toBe(safetyContractVersion);
    expect(report.tier).toBe("quiet");
    expect(report.destructive).toEqual([]);
    expect(report.permissionsGained).toEqual([]);
    expect(report.publicSurface).toEqual([]);
    expect(report.line).toBe("guestCount is added to Restaurant and empty on every existing row");
  });

  it("treats removing a field as confirm, and names the loss rather than the diff", () => {
    const result = rewrite(restaurant, "entity.restaurant", (text) =>
      text.split("\n").filter((line) => !line.includes("capacity:")).join("\n"));
    const report = classifyEdit(restaurant, result);

    expect(report.tier).toBe("confirm");
    expect(report.destructive).toEqual([{ kind: "fieldRemoved", subject: "Restaurant", detail: "capacity" }]);
    expect(report.line).toBe("capacity is removed from every existing Restaurant row");
    expect(report.line).not.toContain("capacity: integer");
  });

  it("treats a field becoming required as a destructive migration", () => {
    const result = rewrite(restaurant, "entity.restaurant", (text) =>
      text.replace("metadata: optional<RestaurantMetadata>", "metadata: RestaurantMetadata"));
    const report = classifyEdit(restaurant, result);

    expect(report.tier).toBe("confirm");
    expect(report.destructive).toEqual([{ kind: "requiredAdded", subject: "Restaurant", detail: "metadata" }]);
    expect(report.line).toBe("metadata becomes required on every existing Restaurant row");
  });

  it("treats removing an entity as confirm and says the rows go with it", () => {
    const result = applySemanticEdit(restaurant, edit("deleteDeclaration", "entity.restaurant-group"));
    const report = classifyEdit(restaurant, result);

    expect(report.tier).toBe("confirm");
    expect(report.destructive).toContainEqual({ kind: "entityRemoved", subject: "RestaurantGroup", detail: "entity" });
    expect(report.line).toBe("RestaurantGroup and every row stored in it are removed");
  });

  it("resolves a widened policy through role and capability to the operations it reaches", () => {
    // The applicant policy authorizes two operations; this adds a third.
    const result = applySemanticEdit(
      club,
      edit("connectDeclarations", "policy.club.applicant", { property: "resources", value: "ListMemberAccounts" }),
    );
    const report = classifyEdit(club, result);

    expect(report.tier).toBe("confirm");
    expect(report.permissionsGained).toEqual([
      {
        subject: "ClubApplicant",
        subjectKind: "role",
        operationId: "query:ListMemberAccounts",
        operationName: "ListMemberAccounts",
        operationKind: "query",
        via: "policy",
        principals: ["ClubUser"],
      },
    ]);
    expect(report.destructive).toEqual([]);
    expect(report.line).toBe("anyone with the ClubApplicant role can now list member accounts");
  });

  it("resolves a widened role grant through every operation the new capability unlocks", () => {
    // ClubApplicant grants only ApplyForMembership; adding ManageBilling reaches
    // every operation that requires it.
    const result = applySemanticEdit(
      club,
      edit("connectDeclarations", "role.club.applicant", { property: "capabilities", value: "ManageBilling" }),
    );
    const report = classifyEdit(club, result);

    expect(report.tier).toBe("confirm");
    expect(new Set(subjects(report))).toEqual(new Set(["ClubApplicant"]));
    expect(operations(report).length).toBeGreaterThan(0);
    for (const grant of report.permissionsGained) {
      expect(grant.via).toBe("roleGrant");
      expect(grant.principals).toEqual(["ClubUser"]);
    }
    expect(report.line.startsWith("anyone with the ClubApplicant role can now ")).toBe(true);
  });

  it("flags an operation that loses its requirement as new public surface reachable anonymously", () => {
    const result = rewrite(club, "query.club.events", (text) => text.replace(/\n\s*requires ViewMemberPortal/, ""));
    const report = classifyEdit(club, result);

    expect(report.tier).toBe("confirm");
    expect(report.publicSurface).toEqual([
      {
        kind: "unauthenticatedOperation",
        name: "ListClubEvents",
        detail: "no longer requires ViewMemberPortal",
      },
    ]);
    expect(report.permissionsGained).toContainEqual(
      expect.objectContaining({ subject: "anonymous", subjectKind: "anonymous", via: "requirementRemoved" }),
    );
    expect(report.line).toBe("anonymous users can now list club events");
  });

  it("flags a route with no requires as new public surface", () => {
    const result = rewrite(club, "navigation.club", (text) =>
      text.replace(
        'view FamilyDirectory label "Families" requires ManageMembership',
        'view FamilyDirectory label "Families"',
      ));
    const report = classifyEdit(club, result);

    expect(report.tier).toBe("confirm");
    expect(report.publicSurface).toEqual([
      { kind: "unauthenticatedRoute", name: "families", detail: "/admin/families" },
    ]);
    expect(report.line).toBe("/admin/families can now be opened without signing in");
  });

  it("treats adding a capability requirement as quiet, because it narrows", () => {
    // Start from a genuinely ungated operation produced by a real edit, then gate it.
    const ungated = rewrite(club, "query.club.events", (text) => text.replace(/\n\s*requires ViewMemberPortal/, ""));
    const result = applySemanticEdit(
      ungated.source,
      edit("connectDeclarations", "query.club.events", { property: "capabilities", value: "ViewMemberPortal" }),
    );
    const report = classifyEdit(ungated.source, result);

    expect(report.tier).toBe("quiet");
    expect(report.permissionsGained).toEqual([]);
    expect(report.publicSurface).toEqual([]);
    expect(report.destructive).toEqual([]);
    expect(report.permissionsLost).toContainEqual(
      expect.objectContaining({ subject: "anonymous", operationName: "ListClubEvents", via: "requirementAdded" }),
    );
    expect(report.line).toBe("anonymous users can no longer list club events");
  });

  it("never puts a diff in the one line", () => {
    const removal = rewrite(restaurant, "entity.restaurant", (text) =>
      text.split("\n").filter((line) => !line.includes("capacity:")).join("\n"));
    for (const report of [
      classifyEdit(restaurant, applySemanticEdit(restaurant, edit("addField", "entity.restaurant", { name: "seats", type: "integer" }))),
      classifyEdit(restaurant, removal),
    ]) {
      expect(report.line.includes("\n")).toBe(false);
      expect(report.line.startsWith("-")).toBe(false);
      expect(report.line.startsWith("+")).toBe(false);
    }
  });
});

describe("consequence drawer", () => {
  function mount(report: ConsequenceReport) {
    const host = document.createElement("div");
    host.id = "consequence-drawer";
    document.body.replaceChildren(host);
    const accepted: ConsequenceReport[] = [];
    const rejected: ConsequenceReport[] = [];
    const drawer = mountConsequenceDrawer(host, {
      accept: (value) => accepted.push(value),
      reject: (value) => rejected.push(value),
    });
    drawer.render(report);
    return { host, drawer, accepted, rejected };
  }

  const quietReport = (): ConsequenceReport =>
    classifyEdit(
      restaurant,
      applySemanticEdit(restaurant, edit("addField", "entity.restaurant", { name: "coverCharge", type: "integer" })),
    );

  const confirmReport = (): ConsequenceReport =>
    classifyEdit(
      club,
      applySemanticEdit(
        club,
        edit("connectDeclarations", "policy.club.applicant", { property: "resources", value: "ListMemberAccounts" }),
      ),
    );

  it("hides itself until there is something to say", () => {
    const host = document.createElement("div");
    const drawer = mountConsequenceDrawer(host, { accept: () => undefined, reject: () => undefined });
    expect(host.hidden).toBe(true);
    expect(host.children.length).toBe(0);
    drawer.dispose();
  });

  it("renders the quiet tier as one line with an inline accept", () => {
    const report = quietReport();
    const { host, accepted } = mount(report);

    expect(host.dataset.tier).toBe("quiet");
    expect(host.querySelectorAll(".consequence-line").length).toBe(1);
    expect(host.querySelector(".consequence-line")?.textContent).toBe(report.line);
    expect(host.querySelector(".consequence-review")).toBeNull();

    const accept = host.querySelector<HTMLButtonElement>("[data-action='accept']");
    expect(accept?.disabled).toBe(false);
    accept?.click();
    expect(accepted).toEqual([report]);
  });

  it("renders the confirm tier with no accept control at all until the step is opened", () => {
    const report = confirmReport();
    const { host, accepted } = mount(report);

    expect(host.dataset.tier).toBe("confirm");
    expect(host.querySelector("[data-action='accept']")).toBeNull();
    expect(host.querySelector("[data-testid='consequence-step']")).toBeNull();

    // The forcing function: the click that opens the step cannot also accept it.
    const review = host.querySelector<HTMLButtonElement>("[data-action='review']");
    review?.click();
    expect(accepted).toEqual([]);
    expect(host.querySelector("[data-testid='consequence-step']")).not.toBeNull();

    const accept = host.querySelector<HTMLButtonElement>("[data-action='accept']");
    expect(accept).not.toBeNull();
    expect(accept?.disabled).toBe(true);

    // A second click on the same control still cannot accept it.
    accept?.click();
    expect(accepted).toEqual([]);
  });

  it("names exactly who gained access to what, and unlocks only once each is acknowledged", () => {
    const report = confirmReport();
    const { host, accepted } = mount(report);
    host.querySelector<HTMLButtonElement>("[data-action='review']")?.click();

    const items = [...host.querySelectorAll(".consequence-items li")].map((item) => item.textContent ?? "");
    expect(items.length).toBe(acknowledgements(report).length);
    expect(items[0]).toContain("ClubApplicant");
    expect(items[0]).toContain("ListMemberAccounts");
    expect(items[0]).toContain("ClubUser");

    const boxes = [...host.querySelectorAll<HTMLInputElement>("input[data-acknowledge]")];
    expect(boxes.length).toBe(acknowledgements(report).length);
    const accept = host.querySelector<HTMLButtonElement>("[data-action='accept']")!;

    for (const box of boxes) {
      expect(accept.disabled).toBe(true);
      box.checked = true;
      box.dispatchEvent(new Event("change"));
    }
    expect(accept.disabled).toBe(false);
    accept.click();
    expect(accepted).toEqual([report]);
  });

  it("re-arms the forcing step whenever a new report is rendered", () => {
    const report = confirmReport();
    const { host, drawer, accepted } = mount(report);
    host.querySelector<HTMLButtonElement>("[data-action='review']")?.click();
    for (const box of host.querySelectorAll<HTMLInputElement>("input[data-acknowledge]")) {
      box.checked = true;
      box.dispatchEvent(new Event("change"));
    }

    drawer.render(confirmReport());
    expect(host.querySelector("[data-testid='consequence-step']")).toBeNull();
    expect(host.querySelector("[data-action='accept']")).toBeNull();
    expect(accepted).toEqual([]);
  });

  it("discards without accepting, from either tier", () => {
    const quiet = mount(quietReport());
    quiet.host.querySelector<HTMLButtonElement>("[data-action='discard']")?.click();
    expect(quiet.rejected.length).toBe(1);
    expect(quiet.accepted).toEqual([]);

    const confirm = mount(confirmReport());
    confirm.host.querySelector<HTMLButtonElement>("[data-action='discard']")?.click();
    expect(confirm.rejected.length).toBe(1);
    expect(confirm.accepted).toEqual([]);
  });

  it("never renders a raw diff as the primary artifact", () => {
    const { host } = mount(confirmReport());
    host.querySelector<HTMLButtonElement>("[data-action='review']")?.click();
    const text = host.textContent ?? "";
    expect(text).not.toContain("authorizes ");
    expect(host.querySelector("pre")).toBeNull();
    expect(host.querySelector("code")).toBeNull();
  });
});
