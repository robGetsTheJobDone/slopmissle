import { describe, expect, it } from "vitest";
import { compile, CompileError } from "@slopmissle/dsl";

const app = (parts: { listQuery?: string; route?: string; mutation?: string } = {}) => `app Board
identity Person { claim email: string  claim roles: string many }
capability Post
role Poster { grants Post }
authentication SignIn {
  principal Person
  provider password Password { identifier email  input email  minimumLength 12  maximumLength 128 }
  presentation {
    brand "Board"
    signInTitle "Welcome back"
    signInCopy "Sign in"
    signInSubmit "Sign in"
    createAccount "Create account"
    signUpTitle "Join"
    signUpCopy "Create an account"
    signUpSubmit "Join"
    existingAccount "I have an account"
    identifierLabel "Email"
    passwordLabel "Password"
    signOut "Sign out"
  }
  session Session { transport bearer  sameSite lax  idleTimeoutSeconds 3600  absoluteTimeoutSeconds 86400  rotateOn login }
}
sessionState People { principal Person roles Poster }
entity Notice { body: string required }
persistence Store { stores Notice consistency transactional }
designToken Ink { role "content.foreground" category color light "#111111" dark "#eeeeee" }
designToken Space { role "layout.spacing" category spacing light 16 dark 16 }
designToken ListSpace { role "collection.spacing" category spacing light 12 dark 12 }
designToken Brand { role "control.background" category color light "#ff4d2e" dark "#ff6a3d" }
designToken OnBrand { role "control.foreground" category color light "#ffffff" dark "#000000" }
designToken Round { role "control.radius" category radius light 999 dark 999 }
designToken Gap { role "control.spacing" category spacing light 10 dark 12 }
query Notices(limit: integer = 20, offset: integer = 0): page<object { id: string  body: string }> {
  ${parts.listQuery ?? "public"}
  from Notice as notice
  order by notice.body ascending
  limit limit
  offset offset
  select { id: notice.id  body: notice.body }
}
query Drafts(limit: integer = 20, offset: integer = 0): page<object { id: string  body: string }> {
  requires Post
  from Notice as notice
  order by notice.body ascending
  limit limit
  offset offset
  select { id: notice.id  body: notice.body }
}
${parts.mutation ?? `mutation Suggest(body: string): string {
  public
  transaction {
    let notice = create Notice { body: body }
    return notice.id
  }
}`}
action SendSuggestion { invokes Suggest }
view Wall {
  title "Notices"
  data Notices
  stack vertical {
    repeat notice in data.items { text notice.body } empty { text "Nothing yet" }
  }
}
view Desk {
  title "Drafts"
  data Drafts
  stack vertical {
    repeat notice in data.items { text notice.body } empty { text "Nothing yet" }
  }
}
layout Shell { region main  place Wall in main  place Desk in main }
navigation Main {
  layout Shell
  start wall
  ${parts.route ?? `route wall at "/" view Wall label "Notices" public`}
  route desk at "/desk" view Desk label "Drafts" requires Post
}
policy Posters { principal Person  role Poster  authorizes Drafts }
`;

const codes = (source: string): string[] => {
  try { compile(source); } catch (error) {
    if (error instanceof CompileError) return error.diagnostics.map((diagnostic) => diagnostic.code);
    throw error;
  }
  return [];
};

describe("public routes and operations", () => {
  it("marks queries, mutations and routes public", () => {
    expect(codes(app())).toEqual([]);
    const ir = compile(app());
    expect(ir.nodes.find((node) => node.name === "Notices")).toMatchObject({ public: true });
    expect(ir.nodes.find((node) => node.name === "Drafts")).not.toHaveProperty("public");
    expect(ir.nodes.find((node) => node.name === "Suggest")).toMatchObject({ public: true });
    expect(ir.edges.find((edge) => edge.kind === "routes" && edge.name === "wall")).toMatchObject({ public: true });
    expect(ir.edges.find((edge) => edge.kind === "routes" && edge.name === "desk")).not.toHaveProperty("public");
  });

  it("keeps public things free of capabilities", () => {
    expect(codes(app({ listQuery: "public\n  requires Post" }))).toContain("PUBLIC_OPERATION_PROTECTED");
    expect(codes(app({ route: `route wall at "/" view Wall label "Notices" public requires Post` }))).toContain("PUBLIC_ROUTE_PROTECTED");
  });

  it("only lets a public route show public data", () => {
    expect(codes(app({ listQuery: "" }))).toContain("PUBLIC_ROUTE_DATA_PROTECTED");
  });

  it("gives a public mutation no caller", () => {
    expect(codes(app({ mutation: `mutation Suggest(body: string): string {
  public
  transaction {
    let notice = create Notice { body: principal.email }
    return notice.id
  }
}` }))).toContain("MUTATION_PRINCIPAL_UNAVAILABLE");
  });
});
