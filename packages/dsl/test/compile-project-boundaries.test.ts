import { describe, expect, it } from "vitest";
import { CompileError, compileProject } from "../src/index.js";

function compileError(source: string): CompileError {
  try {
    compileProject(source);
  } catch (error) {
    expect(error).toBeInstanceOf(CompileError);
    return error as CompileError;
  }
  throw new Error("Expected compilation to fail");
}

function diagnosticCodes(source: string): string[] {
  return compileError(source).diagnostics.map((diagnostic) => diagnostic.code);
}

const basicApplication = `app Boundary
entity Record { label: string required }
persistence Main { stores Record consistency transactional }`;

describe("compileProject syntax boundary", () => {
  it("reports lexer and parser failures with stable one-based locations", () => {
    const lexer = compileError("app Boundary\n§");
    expect(lexer.diagnostics).toContainEqual(expect.objectContaining({
      code: "LEXER_ERROR",
      line: 2,
      column: 1,
    }));
    expect(lexer.message).toContain("LEXER_ERROR:2:1");

    const parser = compileError("app Boundary\nentity Record { label: string required");
    expect(parser.diagnostics).toContainEqual(expect.objectContaining({
      code: "PARSER_ERROR",
      line: 2,
      column: 39,
    }));
    expect(parser.message).toContain("PARSER_ERROR:2:39");

    const trailingNewline = compileError("app Boundary\nentity Record { label: string required\n");
    expect(trailingNewline.diagnostics).toContainEqual(expect.objectContaining({
      code: "PARSER_ERROR",
      line: 3,
      column: 1,
    }));
  });
});

describe("compileProject module boundary", () => {
  it("rejects duplicate and unknown modules before lowering", () => {
    expect(diagnosticCodes(`app Boundary
module Shared { type First = string }
module Shared { type Second = string }`)).toContain("DUPLICATE_MODULE");
    expect(diagnosticCodes("app Boundary import Missing")).toContain("UNKNOWN_MODULE_IMPORT");
    expect(() => compileProject(`${basicApplication}
module Unused { import Missing type Label = string }`)).not.toThrow();
  });

  it("includes transitively reachable modules with deterministic module-owned ids", () => {
    const project = compileProject(`app Boundary
import Public
module Public {
  import Foundation
  type Label = FoundationLabel
}
module Foundation { type FoundationLabel = string }
entity Record { label: Label required }
persistence Main { stores Record consistency transactional }`);
    expect(project.application.nodes).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "module.public.type-declaration.label", kind: "type" }),
      expect.objectContaining({ id: "module.foundation.type-declaration.foundation-label", kind: "type" }),
    ]));
  });

  it("terminates cyclic import traversal and includes each reachable declaration once", () => {
    const project = compileProject(`app Boundary
import Alpha
module Alpha { import Beta type AlphaValue = string }
module Beta { import Alpha type BetaValue = string }`);
    expect(project.application.nodes.filter((node) => node.id.startsWith("module.")))
      .toEqual(expect.arrayContaining([
        expect.objectContaining({ id: "module.alpha.type-declaration.alpha-value" }),
        expect.objectContaining({ id: "module.beta.type-declaration.beta-value" }),
      ]));
    expect(project.application.nodes.filter((node) => node.id === "module.alpha.type-declaration.alpha-value"))
      .toHaveLength(1);
  });

  it("rejects unimported and ambiguous module references", () => {
    expect(diagnosticCodes(`app Boundary
module Hidden { type State = string }
entity Record { state: State required }
persistence Main { stores Record consistency transactional }`))
      .toContain("UNIMPORTED_MODULE_REFERENCE");
    expect(diagnosticCodes(`app Boundary
import Left
import Right
module Left { type State = string }
module Right { type State = integer }
entity Record { state: State required }
persistence Main { stores Record consistency transactional }`))
      .toContain("AMBIGUOUS_MODULE_REFERENCE");
  });

  it("prefers app-local declarations over imported and unreachable name collisions", () => {
    const project = compileProject(`app Boundary
import Shared
module Shared { type State = integer }
module Hidden { type State = boolean }
type State = string
entity Record { state: State required }
persistence Main { stores Record consistency transactional }`);
    expect(project.application.nodes).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "type.state", value: { kind: "primitive", name: "string" } }),
      expect.objectContaining({ id: "module.shared.type-declaration.state", name: "State", value: { kind: "primitive", name: "integer" } }),
    ]));
    expect(project.application.nodes).not.toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "module.hidden.type-declaration.state" }),
    ]));
  });

  it("does not expose application declarations inside imported modules", () => {
    expect(diagnosticCodes(`app Boundary
import Shared
type AppState = string
module Shared { type Wrapped = AppState }
entity Record { state: Wrapped required }
persistence Main { stores Record consistency transactional }`))
      .toContain("UNIMPORTED_MODULE_REFERENCE");
  });

  it("resolves a module-local declaration before the app declaration with the same name", () => {
    const project = compileProject(`app Boundary
import Shared
type State = string
module Shared { type State = integer type Wrapped = State }
entity Record { state: State required wrapped: Wrapped required }
persistence Main { stores Record consistency transactional }`);
    expect(project.application.nodes).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "type.state", value: { kind: "primitive", name: "string" } }),
      expect.objectContaining({ id: "module.shared.type-declaration.state", value: { kind: "primitive", name: "integer" } }),
      expect.objectContaining({
        id: "module.shared.type-declaration.wrapped",
        value: { kind: "named", typeId: "module.shared.type-declaration.state" },
      }),
      expect.objectContaining({ id: "entity.record.field.state", valueType: { kind: "named", typeId: "type.state" } }),
      expect.objectContaining({ id: "entity.record.field.wrapped", valueType: { kind: "named", typeId: "module.shared.type-declaration.wrapped" } }),
    ]));
  });

  it("keeps explicit module identities distinct when declaration names share a slug", () => {
    const project = compileProject(`app Boundary
import Shared
module Shared {
  type First_Name identity "id.first" = string
  type FirstName identity "id.second" = integer
  type FirstWrapped = First_Name
  type SecondWrapped = FirstName
}`);
    expect(project.application.nodes).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "id.first", name: "First_Name", value: { kind: "primitive", name: "string" } }),
      expect.objectContaining({ id: "id.second", name: "FirstName", value: { kind: "primitive", name: "integer" } }),
      expect.objectContaining({ id: "module.shared.type-declaration.first-wrapped", value: { kind: "named", typeId: "id.first" } }),
      expect.objectContaining({ id: "module.shared.type-declaration.second-wrapped", value: { kind: "named", typeId: "id.second" } }),
    ]));
  });

  it("preserves user strings that happen to equal an internal module alias", () => {
    const literal = "__slopmissle_internal_module_declaration_0";
    const project = compileProject(`app Boundary
import Shared
module Shared { type Original = string }
configuration Literal: string = "${literal}"
designAsset Mark { kind logo source "${literal}" alt "${literal}" }`);
    expect(project.application.nodes).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "configuration", defaultValue: literal }),
      expect.objectContaining({ kind: "designAsset", source: literal, alt: literal }),
    ]));
  });

  it("resolves module-local and app-to-imported function calls into provider identities", () => {
    const project = compileProject(`app Boundary
import Shared
module Shared {
  function Base identity "function.shared.base" (value: integer): integer { return value + 1 }
  function Wrapped identity "function.shared.wrapped" (value: integer): integer { return Base(value) }
}
function AppWrapped identity "function.app.wrapped" (value: integer): integer { return Base(value) }`);
    expect(project.application.nodes).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "function.shared.base", name: "Base" }),
      expect.objectContaining({ id: "function.shared.wrapped", name: "Wrapped" }),
      expect.objectContaining({ id: "function.app.wrapped", name: "AppWrapped" }),
    ]));
    const calls = project.application.provider?.functions.filter((fn) =>
      fn.id === "function.shared.wrapped" || fn.id === "function.app.wrapped");
    expect(calls).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "function.shared.wrapped", name: "Wrapped", dependencies: ["function.shared.base"] }),
      expect.objectContaining({ id: "function.app.wrapped", name: "AppWrapped", dependencies: ["function.shared.base"] }),
    ]));
  });

  it("keeps callable lookup isolated and resolves imported extern functions", () => {
    expect(diagnosticCodes(`app Boundary
import Shared
function AppOnly(value: integer): integer { return value }
module Shared { function Invalid(value: integer): integer { return AppOnly(value) } }`))
      .toContain("UNIMPORTED_MODULE_REFERENCE");

    const project = compileProject(`app Boundary
import Shared
module Shared { extern function Normalize identity "extern.shared.normalize" (value: string): string purity pure determinism deterministic }
function AppNormalize identity "function.app.normalize" (value: string): string { return Normalize(value) }`);
    expect(project.application.provider?.functions).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: "function.app.normalize",
        requirements: ["externCalls"],
        body: expect.objectContaining({ target: expect.objectContaining({ id: "extern.shared.normalize", name: "Normalize" }) }),
      }),
    ]));
  });

  it("keeps unreachable modules isolated from application IR and authentication", () => {
    const baseline = compileProject(basicApplication).application;
    const withUnreachable = compileProject(`${basicApplication}
module Hidden {
  type Secret = string
  identity HiddenUser { claim email: string }
  authentication HiddenAuth {
    principal HiddenUser
    provider password Password { identifier email input email verifyIdentifier passwordReset minimumLength 12 maximumLength 128 }
    session Browser { transport bearer sameSite lax idleTimeoutSeconds 60 absoluteTimeoutSeconds 600 rotateOn login }
  }
}`).application;
    expect(withUnreachable.nodes).toEqual(baseline.nodes);
    expect(withUnreachable.edges).toEqual(baseline.edges);
    expect(withUnreachable.authentication).toBeNull();
  });
});

describe("compileProject target and authentication boundary", () => {
  it("rejects duplicate and unknown build-target references", () => {
    expect(diagnosticCodes(`${basicApplication}
target Local { persistence Main dialect sqlite }
target Local { persistence Main dialect postgres }`)).toContain("DUPLICATE_BUILD_TARGET");
    expect(diagnosticCodes(`${basicApplication}
target Local { persistence Missing dialect sqlite deployment MissingRuntime designSystem MissingDesign }`))
      .toEqual(expect.arrayContaining([
        "UNKNOWN_TARGET_PERSISTENCE",
        "UNKNOWN_TARGET_DEPLOYMENT",
        "UNKNOWN_TARGET_DESIGN_SYSTEM",
      ]));
  });

  it("rejects target design-system ambiguity and preserves target isolation", () => {
    const source = `${basicApplication}
designAsset Mark { kind logo source "./mark.svg" alt "Mark" }
designToken Accent { role "accent.background" category color light "#000000" dark "#ffffff" }
designSystem WebDesign { template "shadcn" assets Mark tokens Accent modes light, dark default light }
target Local { persistence Main dialect sqlite designSystem WebDesign }
target Production { persistence Main dialect postgres template "shadcn" }`;
    expect(compileProject(source).targets).toEqual([
      expect.objectContaining({ name: "Local", dialect: "sqlite", designSystemId: "design-system.web-design" }),
      expect.objectContaining({ name: "Production", dialect: "postgres" }),
    ]);
    expect(diagnosticCodes(source.replace(
      "dialect sqlite designSystem WebDesign",
      "dialect sqlite template \"shadcn\" designSystem WebDesign",
    ))).toContain("AMBIGUOUS_TARGET_DESIGN_SYSTEM");
  });

  it("rejects multiple reachable authentication boundaries and invalid identifier inputs", () => {
    const authentication = (name: string, identity: string, input: string) => `identity ${identity} { claim email: string }
authentication ${name} {
  principal ${identity}
  provider password Password { identifier email input ${input} verifyIdentifier passwordReset minimumLength 12 maximumLength 128 }
  session Browser { transport bearer sameSite lax idleTimeoutSeconds 60 absoluteTimeoutSeconds 600 rotateOn login }
}`;
    expect(diagnosticCodes(`app Boundary
${authentication("First", "FirstUser", "email")}
${authentication("Second", "SecondUser", "email")}`))
      .toContain("MULTIPLE_AUTHENTICATION_DECLARATIONS");
    expect(diagnosticCodes(`app Boundary
${authentication("Auth", "User", "handle")}`))
      .toContain("INVALID_AUTHENTICATION_IDENTIFIER_INPUT");
  });

  it("produces stable ids across repeated compilation and rejects slug collisions", () => {
    const source = `app Boundary
import Shared
module Shared { type DisplayName = string }
entity Record { label: DisplayName required }
persistence Main { stores Record consistency transactional }`;
    expect(compileProject(source).application.nodes.map((node) => node.id))
      .toEqual(compileProject(source).application.nodes.map((node) => node.id));
    expect(diagnosticCodes(`app Boundary
import Shared
module Shared { type DisplayName = string type Display_Name = integer }`))
      .toContain("DUPLICATE_NODE_ID");
  });
});
