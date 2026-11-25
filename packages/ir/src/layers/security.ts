import { z } from "zod";
import { namedNodeShape } from "../base.js";
import { expressionSchema } from "../expression.js";
import { typeExpressionSchema } from "./domain.js";

export const identityClaimSchema = z.object({
  name: z.string().min(1),
  valueType: typeExpressionSchema,
  many: z.boolean(),
});

export const identityNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("identity"),
  claims: z.array(identityClaimSchema),
});

export const roleNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("role"),
});

export const capabilityNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("capability"),
});

export const policyNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("policy"),
  effect: z.literal("allow"),
});

/**
 * Canonical resource-authorization IR.
 *
 * This intentionally lives beside the legacy capability graph. Capabilities
 * answer whether a principal may enter an operation at all; this manifest
 * answers which resource instance may be acted on or observed.
 */
export const authorizationRelationshipSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  resourceEntityId: z.string().min(1),
  subject: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("principal"), identityId: z.string().min(1) }),
    z.object({ kind: z.literal("resource"), entityId: z.string().min(1) }),
  ]),
  fieldId: z.string().min(1),
  fieldName: z.string().min(1),
  cardinality: z.enum(["one", "optionalOne", "many"]),
  mutability: z.enum(["immutable", "transferable", "mutable"]),
  onCreate: z.enum(["principal", "input", "derived"]).optional(),
});

export const authorizationRuleSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("everyone") }),
  z.object({ kind: z.literal("authenticated") }),
  z.object({ kind: z.literal("role"), roleId: z.string().min(1), roleName: z.string().min(1) }),
  z.object({
    kind: z.literal("scopedRole"),
    roleId: z.string().min(1),
    roleName: z.string().min(1),
    relationshipId: z.string().min(1),
  }),
  z.object({
    kind: z.literal("relationship"),
    relationshipId: z.string().min(1),
  }),
  z.object({ kind: z.literal("condition"), expression: expressionSchema }),
  z.object({ kind: z.literal("permission"), permissionId: z.string().min(1) }),
  z.object({
    kind: z.literal("relatedPermission"),
    relationshipId: z.string().min(1),
    permissionId: z.string().min(1),
  }),
]);

export const authorizationPermissionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  resourceEntityId: z.string().min(1),
  allows: z.array(authorizationRuleSchema),
  restrictions: z.array(expressionSchema),
  denies: z.array(authorizationRuleSchema),
  fields: z.object({
    read: z.array(z.string().min(1)).nullable(),
    write: z.array(z.string().min(1)).nullable(),
  }),
});

export const authorizationResourceSelectorSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("existing"),
    entityId: z.string().min(1),
    keyInput: z.string().min(1),
  }),
  z.object({
    kind: z.literal("parent"),
    entityId: z.string().min(1),
    keyInput: z.string().min(1),
  }),
  z.object({ kind: z.literal("collection"), entityId: z.string().min(1) }),
  /** A mutation that makes a new record of the entity. */
  z.object({ kind: z.literal("create"), entityId: z.string().min(1) }),
]);

export const authorizationOperationSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  operationId: z.string().min(1),
  operationKind: z.enum(["query", "mutation"]),
  permissionId: z.string().min(1),
  resource: authorizationResourceSelectorSchema,
  serverAssignments: z.array(
    z.object({
      relationshipId: z.string().min(1),
      source: z.literal("principal"),
    }),
  ),
  relationshipChanges: z.array(
    z.object({
      kind: z.literal("transfer"),
      relationshipId: z.string().min(1),
      input: z.string().min(1),
    }),
  ),
});

export type AuthorizationPredicate =
  | { kind: "constant"; value: boolean }
  | { kind: "expression"; expression: z.infer<typeof expressionSchema> }
  | { kind: "all" | "any"; predicates: AuthorizationPredicate[] }
  | { kind: "not"; predicate: AuthorizationPredicate }
  | {
      kind: "related";
      relationshipId: string;
      predicate: AuthorizationPredicate;
    }
  | { kind: "scopedRole"; roleName: string; relationshipId: string; fieldName: string };

export const authorizationPredicateSchema: z.ZodType<AuthorizationPredicate> = z.lazy(() =>
  z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("constant"), value: z.boolean() }),
    z.object({ kind: z.literal("expression"), expression: expressionSchema }),
    z.object({ kind: z.literal("all"), predicates: z.array(authorizationPredicateSchema) }),
    z.object({ kind: z.literal("any"), predicates: z.array(authorizationPredicateSchema) }),
    z.object({ kind: z.literal("not"), predicate: authorizationPredicateSchema }),
    z.object({
      kind: z.literal("scopedRole"),
      roleName: z.string().min(1),
      relationshipId: z.string().min(1),
      fieldName: z.string().min(1),
    }),
    z.object({
      kind: z.literal("related"),
      relationshipId: z.string().min(1),
      predicate: authorizationPredicateSchema,
    }),
  ]),
);

export const visibilityPredicateSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  queryId: z.string().min(1),
  permissionId: z.string().min(1),
  entityId: z.string().min(1),
  alias: z.string().min(1),
  /** A storage-neutral recursive predicate, including relationship joins. */
  predicate: authorizationPredicateSchema,
});

export const authorizationManifestSchema = z.object({
  schemaVersion: z.literal(1),
  defaultEffect: z.literal("deny"),
  relationships: z.array(authorizationRelationshipSchema),
  permissions: z.array(authorizationPermissionSchema),
  operations: z.array(authorizationOperationSchema),
  visibilityPredicates: z.array(visibilityPredicateSchema),
});

export type AuthorizationRelationship = z.infer<typeof authorizationRelationshipSchema>;
export type AuthorizationRule = z.infer<typeof authorizationRuleSchema>;
export type AuthorizationPermission = z.infer<typeof authorizationPermissionSchema>;
export type AuthorizationOperation = z.infer<typeof authorizationOperationSchema>;
export type VisibilityPredicate = z.infer<typeof visibilityPredicateSchema>;
export type AuthorizationManifest = z.infer<typeof authorizationManifestSchema>;

export const passwordAuthenticationProviderSchema = z.object({
  kind: z.literal("password"),
  id: z.string().min(1),
  name: z.string().min(1),
  identifierClaim: z.string().min(1),
  identifierInput: z.enum(["text", "email", "phone"]),
  requireVerifiedIdentifier: z.boolean(),
  passwordReset: z.boolean(),
  minimumLength: z.number().int().min(8),
  maximumLength: z.number().int().min(64),
});

export const oidcAuthenticationProviderSchema = z.object({
  kind: z.literal("oidc"),
  id: z.string().min(1),
  name: z.string().min(1),
  issuer: z.string().url(),
  clientIdConfigurationKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/),
  clientSecretConfigurationKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/),
  scopes: z.array(z.string().min(1)).min(1),
  accountLinking: z.literal("explicit"),
});

export const authenticationSessionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  transport: z.enum(["cookie", "bearer"]),
  cookieName: z.string().regex(/^[A-Za-z0-9_-]+$/).optional(),
  sameSite: z.enum(["strict", "lax", "none"]),
  secure: z.literal(true),
  httpOnly: z.literal(true),
  idleTimeoutSeconds: z.number().int().positive(),
  absoluteTimeoutSeconds: z.number().int().positive(),
  rotateOn: z.array(z.enum(["login", "privilegeChange", "passwordChange"])),
});

export const authenticationOperationKindSchema = z.enum([
  "password-sign-up",
  "password-sign-in",
  "password-verify-identifier",
  "password-request-reset",
  "password-reset",
  "oidc-start",
  "oidc-callback",
  "session-resolve",
  "session-sign-out",
]);

export const authenticationOperationAuthorizationSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("public") }),
  z.object({ kind: z.literal("authenticated") }),
]);

export const authenticationOperationParameterSchema = z.object({
  name: z.string().min(1),
  valueType: z.enum(["string", "password", "string-record"]),
  required: z.boolean(),
});

export const authenticationOperationSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  kind: authenticationOperationKindSchema,
  providerId: z.string().min(1).optional(),
  providerName: z.string().min(1).optional(),
  authorization: authenticationOperationAuthorizationSchema,
  parameters: z.array(authenticationOperationParameterSchema),
  result: z.enum([
    "none",
    "registration",
    "session",
    "optional-principal",
    "oidc-authorization",
  ]),
});

export const authenticationManifestSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.string().min(1),
  name: z.string().min(1),
  identityId: z.string().min(1),
  providers: z.array(
    z.discriminatedUnion("kind", [
      passwordAuthenticationProviderSchema,
      oidcAuthenticationProviderSchema,
    ]),
  ).min(1),
  operations: z.array(authenticationOperationSchema).min(1),
  presentation: z.object({
    brand: z.string().min(1),
    signInTitle: z.string().min(1),
    signInCopy: z.string().min(1),
    signInSubmit: z.string().min(1),
    createAccount: z.string().min(1),
    signUpTitle: z.string().min(1),
    signUpCopy: z.string().min(1),
    signUpSubmit: z.string().min(1),
    existingAccount: z.string().min(1),
    identifierLabel: z.string().min(1),
    passwordLabel: z.string().min(1),
    signOut: z.string().min(1),
  }).optional(),
  session: authenticationSessionSchema,
});

export type PasswordAuthenticationProvider = z.infer<typeof passwordAuthenticationProviderSchema>;
export type OidcAuthenticationProvider = z.infer<typeof oidcAuthenticationProviderSchema>;
export type AuthenticationProvider = PasswordAuthenticationProvider | OidcAuthenticationProvider;
export type AuthenticationSession = z.infer<typeof authenticationSessionSchema>;
export type AuthenticationOperationKind = z.infer<typeof authenticationOperationKindSchema>;
export type AuthenticationOperationAuthorization = z.infer<typeof authenticationOperationAuthorizationSchema>;
export type AuthenticationOperationParameter = z.infer<typeof authenticationOperationParameterSchema>;
export type AuthenticationOperation = z.infer<typeof authenticationOperationSchema>;
export type AuthenticationManifest = z.infer<typeof authenticationManifestSchema>;
