import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { compileProject } from "@slopmissle/dsl";
import { sqliteOutboxSchema } from "@slopmissle/outbox-sqlite";
import { lowerToRelational } from "@slopmissle/relational";
import { createSqliteDatabaseAdapter, createSqliteDatabasePlan, emitSqlite } from "@slopmissle/sqlite";
import { lowerToUi } from "@slopmissle/ui";

describe("the Alder Club flagship application", () => {
  it("rejects enum form fields without grammar-owned options", () => {
    const source = readFileSync(resolve("examples/private-club/app.slop"), "utf8")
      .replace(' options "Founding Household", "Resident", "Non-resident"', "");
    expect(() => compileProject(source)).toThrow("ENUM_FORM_OPTIONS_REQUIRED");
  });

  it("executes member billing, payments, events, feed publishing, and multi-target UI", async () => {
    const source = readFileSync(resolve("examples/private-club/app.slop"), "utf8");
    const project = compileProject(source);
    expect(project.targets).toMatchObject([
      { name: "Local", renderer: "react-dom", host: "local-node", template: "shadcn" },
      { name: "Expo", renderer: "expo-native", host: "local-node-api", template: "expo-native" },
      { name: "PostgresReact", dialect: "postgres", renderer: "react-dom", host: "local-node", template: "shadcn" },
      { name: "PostgresExpo", dialect: "postgres", renderer: "expo-native", host: "local-node-api", template: "expo-native" },
    ]);
    expect(project.application.nodes.filter((node) => node.kind === "entity")).toHaveLength(11);
    expect(project.application.nodes.filter((node) => node.kind === "invariant")).toHaveLength(7);
    expect(project.application.nodes.filter((node) => node.kind === "role")).toHaveLength(6);
    expect(project.application.authentication).toMatchObject({
      name: "ClubAuthentication",
      presentation: {
        brand: "Alder Club · Private membership",
        signInTitle: "Welcome back.",
        signUpSubmit: "Submit application",
      },
      session: { transport: "bearer" },
    });

    const target = project.targets[0]!;
    const relational = lowerToRelational(project.application, { persistenceId: target.persistenceId });
    const schema = emitSqlite(relational);
    expect(schema).toContain("issued_at text not null check (issued_at glob");
    expect(schema).toContain("starts_at text not null check (starts_at glob");
    expect(schema).toContain("paid_at text check (paid_at is null or paid_at glob");
    const database = new DatabaseSync(":memory:");
    database.exec(schema);
    database.exec(sqliteOutboxSchema);
    const databasePlan = createSqliteDatabasePlan(project.application, relational, target.persistenceId);
    const persistence = createSqliteDatabaseAdapter({
      client: database,
      plan: databasePlan,
    });
    await persistence.verifySchema();

    const applicationId = await persistence.executeMutation<string>("SubmitMembershipApplication", {
      applicantName: "Alex Morgan",
      email: "alex@alder.example",
      planName: "Resident",
    });
    await expect(persistence.query({
      query: "ListMembershipApplications",
      descriptor: null,
      parameters: { limit: 50, offset: 0 },
    })).resolves.toMatchObject({
      items: [{ id: applicationId, applicantName: "Alex Morgan", status: "pending" }],
    });
    await persistence.executeMutation("ApproveMembershipApplication", {
      id: applicationId,
      reviewedBy: "admin@alder.club",
    });
    expect(database.prepare("select status, reviewed_by, reviewed_at from membership_application where id = ?1").get(applicationId))
      .toEqual({ status: "approved", reviewed_by: "admin@alder.club", reviewed_at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/) });

    const rejectedApplicationId = await persistence.executeMutation<string>("SubmitMembershipApplication", {
      applicantName: "Taylor Reed",
      email: "taylor@alder.example",
      planName: "Non-resident",
    });
    await persistence.executeMutation("RejectMembershipApplication", {
      id: rejectedApplicationId,
      reviewedBy: "manager@alder.club",
    });
    expect(database.prepare("select status, reviewed_by from membership_application where id = ?1").get(rejectedApplicationId))
      .toEqual({ status: "rejected", reviewed_by: "manager@alder.club" });

    const memberId = await persistence.executeMutation<string>("AddMemberAccount", {
      householdName: "The Morgan household",
      memberName: "Alex Morgan",
      email: "alex@alder.example",
      planName: "Resident",
      monthlyFeeCents: 24500,
    });
    await expect(persistence.query({
      query: "ListMemberAccounts",
      descriptor: null,
      parameters: { limit: 50, offset: 0 },
    })).resolves.toMatchObject({
      items: [{
        id: memberId,
        householdName: "The Morgan household",
        memberName: "Alex Morgan",
        balanceCents: 24500,
        status: "due",
        autoPay: false,
      }],
    });

    const familyMemberId = await persistence.executeMutation<string>("AddFamilyMember", {
      householdEmail: "alex@alder.example",
      fullName: "Jamie Morgan",
      relationName: "Partner",
      email: "jamie@alder.example",
    });
    await expect(persistence.query({
      query: "ListFamilyMembers",
      descriptor: null,
      parameters: { limit: 50, offset: 0 },
    })).resolves.toMatchObject({
      items: [{
        id: familyMemberId,
        fullName: "Jamie Morgan",
        relationship: "Partner",
        active: true,
      }],
    });

    await persistence.executeMutation("SetMemberAutoPay", {
      id: memberId,
      autoPayValue: true,
    });
    const paymentId = await persistence.executeMutation<string>("RecordMemberPayment", {
      id: memberId,
      amountCents: 24500,
    });
    expect(paymentId).toEqual(expect.any(String));
    expect(database.prepare("select balance_cents, status, auto_pay from membership_account where id = ?1").get(memberId))
      .toEqual({ balance_cents: 0, status: "current", auto_pay: 1 });

    const eventId = await persistence.executeMutation<string>("AddClubEvent", {
      eventName: "Autumn supper",
      eventCategory: "Dining",
      description: "An evening around the long table.",
      venueName: "The Oak Room",
      startsAt: "2026-10-17T19:30:00Z",
      endsAt: "2026-10-17T22:30:00Z",
      capacity: 120,
      ticketPriceCents: 8500,
    });
    const ticketId = await persistence.executeMutation<string>("PurchaseEventTicket", {
      eventId,
      memberEmail: "alex@alder.example",
      seats: 2,
    });
    expect(ticketId).toEqual(expect.any(String));
    expect(database.prepare("select booked from club_event where id = ?1").get(eventId)).toEqual({ booked: 2 });
    await expect(persistence.query({
      query: "ListTicketSales",
      descriptor: null,
      parameters: { limit: 50, offset: 0 },
    })).resolves.toMatchObject({
      items: [{ eventId, memberEmail: "alex@alder.example", seats: 2, totalCents: 17000, status: "confirmed" }],
    });

    const statementId = await persistence.executeMutation<string>("IssueBillingStatement", {
      accountId: memberId,
      description: "September membership dues",
      billingPeriod: "September 2026",
      issuedAt: "2026-09-01",
      dueAt: "2026-09-15",
      amountCents: 24500,
    });
    await persistence.executeMutation("PayBillingStatement", { id: statementId });
    expect(database.prepare("select member_name, member_email, status, paid_at from billing_statement where id = ?1").get(statementId))
      .toEqual({ member_name: "Alex Morgan", member_email: "alex@alder.example", status: "paid", paid_at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/) });
    await persistence.create("BillingStatement", {
      id: "other-member-statement",
      accountId: "other-member",
      memberName: "Other Member",
      memberEmail: "other@alder.example",
      description: "Private statement",
      billingPeriod: "September 2026",
      issuedAt: "2026-09-01",
      dueAt: "2026-09-15",
      amountCents: 31000,
      status: "due",
      paidAt: null,
    });
    const billingQuery = databasePlan.queries.find((query) => query.name === "ListBillingStatements")!;
    await expect(persistence.query<{ items: Array<{ memberEmail: string }> }>({
      query: "ListBillingStatements",
      descriptor: null,
      parameters: { limit: 50, offset: 0 },
      authorization: {
        principal: { id: "member", roles: ["ClubMember"], email: "alex@alder.example" },
        permission: "ViewBillingStatement",
        predicate: { id: billingQuery.authorization!.id },
      },
    })).resolves.toMatchObject({ items: [{ memberEmail: "alex@alder.example" }] });
    const administratorStatements = await persistence.query<{ items: Array<{ memberEmail: string }> }>({
      query: "ListBillingStatements",
      descriptor: null,
      parameters: { limit: 50, offset: 0 },
      authorization: {
        principal: { id: "admin", roles: ["ClubAdministrator"], email: "admin@alder.club" },
        permission: "ViewBillingStatement",
        predicate: { id: billingQuery.authorization!.id },
      },
    });
    expect(administratorStatements.items.map((statement) => statement.memberEmail).sort())
      .toEqual(["alex@alder.example", "other@alder.example"]);
    const postId = await persistence.executeMutation<string>("AddFeedPost", {
      headline: "From the committee",
      postCopy: "The autumn calendar is now open.",
      authorName: "Club secretary",
    });
    expect(eventId).toEqual(expect.any(String));
    expect(postId).toEqual(expect.any(String));
    expect(database.prepare("select count(*) as count from slopmissle_outbox_events").get())
      .toEqual({ count: 15 });

    const ui = lowerToUi(project.application);
    expect(ui.surfaces.filter((surface) => surface.kind === "view").map((surface) => surface.name))
      .toEqual(["MembershipApplicationForm", "MembershipApplicationReview", "MemberDirectory", "FamilyDirectory", "BillingCenter", "EventProgram", "MemberBills", "EventPlanning", "TicketSalesDashboard", "ClubNewsfeed", "AdminOverview"]);
    expect(JSON.stringify(ui)).toContain(
      '"name":"planName","label":"Membership plan","input":"enum","required":true,"placeholder":"Choose a membership plan","options":["Founding Household","Resident","Non-resident"]',
    );
    expect(JSON.stringify(ui)).toContain(
      '"name":"accountId","label":"Member","input":"lookup","required":true,"placeholder":"Search by name or email"',
    );
    expect(JSON.stringify(ui)).toContain('"name":"issuedAt","label":"Issue date","input":"date"');
    expect(JSON.stringify(ui)).toContain('"name":"startsAt","label":"Starts at","input":"datetime"');
    expect(JSON.stringify(ui)).toContain('"action":"ApplyForClubMembership"');
    expect(JSON.stringify(ui)).toContain('"action":"ApproveClubMembership"');
    expect(JSON.stringify(ui)).toContain('"action":"RejectClubMembership"');
    expect(project.application.authentication).not.toHaveProperty("approval");
    expect(project.application.edges.filter((edge) => edge.from === "policy.club.applicant"))
      .toEqual(expect.arrayContaining([
        { kind: "requiresRole", from: "policy.club.applicant", to: "role.club.applicant" },
        { kind: "authorizes", from: "policy.club.applicant", to: "query.club.my-membership-applications" },
        { kind: "authorizes", from: "policy.club.applicant", to: "mutation.club.submit-membership-application" },
      ]));
    expect(project.application.edges.filter((edge) => edge.from === "policy.club.membership-manager"))
      .toEqual(expect.arrayContaining([
        { kind: "authorizes", from: "policy.club.membership-manager", to: "query.club.membership-applications" },
        { kind: "authorizes", from: "policy.club.membership-manager", to: "mutation.club.approve-membership-application" },
        { kind: "authorizes", from: "policy.club.membership-manager", to: "mutation.club.reject-membership-application" },
      ]));
    const navigation = project.application.nodes.find((node) => node.kind === "navigation")!;
    expect(navigation).toMatchObject({ presentation: "tabs", placement: "bottom" });
    expect(project.application.edges.filter((edge) => edge.kind === "routes" && edge.from === navigation.id))
      .toMatchObject([
        { name: "apply", path: "/apply", label: "Apply", order: 0, requiredCapabilityId: "capability.club.apply", tab: true, tabRoleIds: ["role.club.applicant"] },
        { name: "applications", path: "/admin/applications", label: "Applications", order: 1, requiredCapabilityId: "capability.club.manage-membership", tab: true, tabRoleIds: ["role.club.membership-manager"] },
        { name: "events", path: "/", label: "Events", order: 2, requiredCapabilityId: "capability.club.member-portal", tab: true },
        { name: "bills", path: "/bills", order: 3, requiredCapabilityId: "capability.club.pay-bills", tab: true },
        { name: "feed", path: "/feed", order: 4, requiredCapabilityId: "capability.club.member-portal", tab: true },
        { name: "members", path: "/admin/members", order: 5, requiredCapabilityId: "capability.club.manage-membership", tab: true, tabRoleIds: ["role.club.membership-manager"] },
        { name: "families", path: "/admin/families", order: 6 },
        { name: "eventAdmin", path: "/admin/events", order: 7, tab: true, tabRoleIds: ["role.club.events-manager"] },
        { name: "tickets", path: "/admin/tickets", order: 8 },
        { name: "billing", path: "/admin/billing", order: 9, tab: true, tabRoleIds: ["role.club.finance-officer"] },
        { name: "admin", path: "/admin", label: "Admin", order: 10, requiredCapabilityId: "capability.club.publish-news", tab: true, tabRoleIds: ["role.club.administrator"] },
      ]);
    database.close();
  });

});
