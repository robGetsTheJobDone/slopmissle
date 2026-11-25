import { z } from "zod";
import {
  callableName,
  authorizationManifestSchema,
  evaluateBuiltinFunction,
  isBuiltinFunction,
} from "@slopmissle/ir";
export * from "./assets.js";
export * from "./query-result-cache.js";
export * from "./key-value.js";
export * from "./webhooks.js";
export * from "./audit.js";
export * from "./search.js";
export * from "./vector.js";
export * from "./configuration.js";
export * from "./outbox.js";
export * from "./feature-flags.js";
export * from "./processes.js";
export * from "./work-runner.js";
import type {
  ApplicationIr,
  AuthenticationManifest,
  AuthenticationProvider,
  OidcAuthenticationProvider,
  PasswordAuthenticationProvider,
  AuthorizationManifest,
  AuthorizationPermission,
  AuthorizationPredicate,
  AuthorizationRule,
  Expression,
  Edge,
  MutationStatement,
  Node,
} from "@slopmissle/ir";
import type { UiNode, UiResolvedExpression, UiSemantics } from "@slopmissle/ui";
export type { AuthorizationManifest } from "@slopmissle/ir";
export type { AuthenticationManifest } from "@slopmissle/ir";

export interface AuthenticationPrincipal extends AuthorizationPrincipal {
  id: string;
  claims?: Readonly<Record<string, unknown>>;
}

export interface PasswordIdentity {
  userId: string;
  identifier: string;
  identifierVerified: boolean;
  passwordHash: string;
  disabled?: boolean;
}

export interface ExternalIdentity {
  userId: string;
  issuer: string;
  subject: string;
  disabled?: boolean;
}

export interface AuthenticationIdentityStore {
  findPasswordIdentity(
    providerId: string,
    identifier: string,
  ): Promise<PasswordIdentity | undefined>;
  createPasswordIdentity(input: {
    providerId: string;
    identifierClaim: string;
    identifier: string;
    passwordHash: string;
  }): Promise<PasswordIdentity>;
  setIdentifierVerified(userId: string, providerId: string): Promise<void>;
  updatePassword(userId: string, providerId: string, passwordHash: string): Promise<void>;
  findExternalIdentity(issuer: string, subject: string): Promise<ExternalIdentity | undefined>;
  createExternalIdentity(input: {
    providerId: string;
    issuer: string;
    subject: string;
    claims: Readonly<Record<string, unknown>>;
  }): Promise<ExternalIdentity>;
  principalForUser(userId: string): Promise<AuthenticationPrincipal | undefined>;
}

export interface AuthenticationPasswordHasher {
  /** A valid hash used to equalize the unknown-account sign-in path. */
  readonly dummyHash: string;
  hash(password: string): Promise<string>;
  verify(password: string, hash: string): Promise<boolean>;
}

export type AuthenticationTokenPurpose = "verify-identifier" | "reset-password";

export interface AuthenticationTokenService {
  issue(input: {
    purpose: AuthenticationTokenPurpose;
    providerId: string;
    userId: string;
  }): Promise<string>;
  consume(input: {
    purpose: AuthenticationTokenPurpose;
    providerId: string;
    token: string;
  }): Promise<{ userId: string } | undefined>;
}

export interface AuthenticationNotificationService {
  sendIdentifierVerification(input: {
    provider: PasswordAuthenticationProvider;
    identifier: string;
    token: string;
  }): Promise<void>;
  sendPasswordReset(input: {
    provider: PasswordAuthenticationProvider;
    identifier: string;
    token: string;
  }): Promise<void>;
}

export interface AuthenticationSessionRecord {
  id: string;
  principal: AuthenticationPrincipal;
  issuedAt: number;
  idleExpiresAt: number;
  absoluteExpiresAt: number;
}

export interface AuthenticationSessionCredential {
  token: string;
  session: AuthenticationSessionRecord;
}

export interface AuthenticationSessionStore {
  create(input: Omit<AuthenticationSessionRecord, "id">): Promise<AuthenticationSessionCredential>;
  resolve(token: string): Promise<AuthenticationSessionRecord | undefined>;
  touch(id: string, idleExpiresAt: number): Promise<void>;
  revoke(token: string): Promise<void>;
  revokeUser?(userId: string): Promise<void>;
}

export interface OidcAuthenticationResult {
  issuer: string;
  subject: string;
  claims: Readonly<Record<string, unknown>>;
}

export interface AuthenticationOidcAdapter {
  begin(input: {
    provider: OidcAuthenticationProvider;
    redirectUri: string;
  }): Promise<{ authorizationUrl: string; transaction: string }>;
  complete(input: {
    provider: OidcAuthenticationProvider;
    redirectUri: string;
    transaction: string;
    parameters: Readonly<Record<string, string>>;
  }): Promise<OidcAuthenticationResult>;
}

export interface AuthenticationRuntimeAdapters {
  identities: AuthenticationIdentityStore;
  passwords: AuthenticationPasswordHasher;
  sessions: AuthenticationSessionStore;
  tokens: AuthenticationTokenService;
  notifications: AuthenticationNotificationService;
  oidc: AuthenticationOidcAdapter;
  now?: () => number;
}

export type AuthenticationErrorCode =
  | "invalid_request"
  | "invalid_credentials"
  | "identifier_not_verified"
  | "provider_not_found"
  | "provider_not_supported"
  | "password_reset_disabled"
  | "invalid_token"
  | "invalid_oidc_response"
  | "account_disabled";

export class AuthenticationRuntimeError extends Error {
  constructor(
    readonly code: AuthenticationErrorCode,
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "AuthenticationRuntimeError";
  }
}

export interface AuthenticationResult {
  principal: AuthenticationPrincipal;
  credential: AuthenticationSessionCredential;
}

export type AuthenticationRegistrationResult =
  | { verificationRequired: true }
  | ({ verificationRequired: false } & AuthenticationResult);

export interface AuthenticationRuntime {
  readonly manifest: AuthenticationManifest;
  passwordSignUp(provider: string, input: { identifier: string; password: string }): Promise<AuthenticationRegistrationResult>;
  passwordSignIn(provider: string, input: { identifier: string; password: string }): Promise<AuthenticationResult>;
  verifyIdentifier(provider: string, token: string): Promise<void>;
  requestPasswordReset(provider: string, identifier: string): Promise<void>;
  resetPassword(provider: string, input: { token: string; password: string }): Promise<void>;
  beginOidc(provider: string, redirectUri: string): Promise<{ authorizationUrl: string; transaction: string }>;
  completeOidc(provider: string, input: { redirectUri: string; transaction: string; parameters: Readonly<Record<string, string>> }): Promise<AuthenticationResult>;
  resolveSession(token: string): Promise<AuthenticationPrincipal | undefined>;
  signOut(token: string): Promise<void>;
}

function authenticationProvider(
  manifest: AuthenticationManifest,
  reference: string,
): AuthenticationProvider {
  const provider = manifest.providers.find(
    (candidate) => candidate.id === reference || candidate.name === reference,
  );
  if (!provider) throw new AuthenticationRuntimeError(
    "provider_not_found",
    "Authentication provider not found",
    404,
  );
  return provider;
}

function providerOfKind<TKind extends AuthenticationProvider["kind"]>(
  manifest: AuthenticationManifest,
  reference: string,
  kind: TKind,
): Extract<AuthenticationProvider, { kind: TKind }> {
  const provider = authenticationProvider(manifest, reference);
  if (provider.kind !== kind) throw new AuthenticationRuntimeError(
    "provider_not_supported",
    `Authentication provider does not support ${kind}`,
    400,
  );
  return provider as Extract<AuthenticationProvider, { kind: TKind }>;
}

function validPassword(provider: PasswordAuthenticationProvider, password: string): void {
  if (password.length < provider.minimumLength || password.length > provider.maximumLength) {
    throw new AuthenticationRuntimeError(
      "invalid_request",
      `Password must contain between ${provider.minimumLength} and ${provider.maximumLength} characters`,
      400,
    );
  }
}

export function createAuthenticationRuntime(
  manifest: AuthenticationManifest,
  adapters: AuthenticationRuntimeAdapters,
): AuthenticationRuntime {
  const now = adapters.now ?? Date.now;
  const createSession = async (
    principal: AuthenticationPrincipal,
  ): Promise<AuthenticationResult> => {
    const issuedAt = now();
    const credential = await adapters.sessions.create({
      principal,
      issuedAt,
      idleExpiresAt: issuedAt + manifest.session.idleTimeoutSeconds * 1_000,
      absoluteExpiresAt: issuedAt + manifest.session.absoluteTimeoutSeconds * 1_000,
    });
    return { principal, credential };
  };
  const principalFor = async (userId: string): Promise<AuthenticationPrincipal> => {
    const principal = await adapters.identities.principalForUser(userId);
    if (!principal) throw new AuthenticationRuntimeError(
      "invalid_credentials",
      "Invalid credentials",
      401,
    );
    return principal;
  };

  return {
    manifest,
    async passwordSignUp(reference, input) {
      const provider = providerOfKind(manifest, reference, "password");
      const identifier = input.identifier.trim();
      if (!identifier) throw new AuthenticationRuntimeError("invalid_request", "Identifier is required", 400);
      validPassword(provider, input.password);
      const passwordHash = await adapters.passwords.hash(input.password);
      const identity = await adapters.identities.createPasswordIdentity({
        providerId: provider.id,
        identifierClaim: provider.identifierClaim,
        identifier,
        passwordHash,
      });
      if (provider.requireVerifiedIdentifier && !identity.identifierVerified) {
        const token = await adapters.tokens.issue({
          purpose: "verify-identifier",
          providerId: provider.id,
          userId: identity.userId,
        });
        await adapters.notifications.sendIdentifierVerification({ provider, identifier, token });
        return { verificationRequired: true };
      }
      return {
        verificationRequired: false,
        ...await createSession(await principalFor(identity.userId)),
      };
    },
    async passwordSignIn(reference, input) {
      const provider = providerOfKind(manifest, reference, "password");
      const identity = await adapters.identities.findPasswordIdentity(
        provider.id,
        input.identifier.trim(),
      );
      const verified = await adapters.passwords.verify(
        input.password,
        identity?.passwordHash ?? adapters.passwords.dummyHash,
      );
      if (!identity || !verified) throw new AuthenticationRuntimeError(
        "invalid_credentials",
        "Invalid credentials",
        401,
      );
      if (identity.disabled) throw new AuthenticationRuntimeError("account_disabled", "Account is disabled", 403);
      if (provider.requireVerifiedIdentifier && !identity.identifierVerified) {
        throw new AuthenticationRuntimeError("identifier_not_verified", "Identifier is not verified", 403);
      }
      return createSession(await principalFor(identity.userId));
    },
    async verifyIdentifier(reference, token) {
      const provider = providerOfKind(manifest, reference, "password");
      const consumed = await adapters.tokens.consume({
        purpose: "verify-identifier",
        providerId: provider.id,
        token,
      });
      if (!consumed) throw new AuthenticationRuntimeError("invalid_token", "Token is invalid or expired", 400);
      await adapters.identities.setIdentifierVerified(consumed.userId, provider.id);
    },
    async requestPasswordReset(reference, identifier) {
      const provider = providerOfKind(manifest, reference, "password");
      if (!provider.passwordReset) throw new AuthenticationRuntimeError(
        "password_reset_disabled",
        "Password reset is disabled",
        404,
      );
      const identity = await adapters.identities.findPasswordIdentity(provider.id, identifier.trim());
      if (!identity || identity.disabled) return;
      const token = await adapters.tokens.issue({
        purpose: "reset-password",
        providerId: provider.id,
        userId: identity.userId,
      });
      await adapters.notifications.sendPasswordReset({ provider, identifier: identity.identifier, token });
    },
    async resetPassword(reference, input) {
      const provider = providerOfKind(manifest, reference, "password");
      if (!provider.passwordReset) throw new AuthenticationRuntimeError("password_reset_disabled", "Password reset is disabled", 404);
      validPassword(provider, input.password);
      const consumed = await adapters.tokens.consume({
        purpose: "reset-password",
        providerId: provider.id,
        token: input.token,
      });
      if (!consumed) throw new AuthenticationRuntimeError("invalid_token", "Token is invalid or expired", 400);
      await adapters.identities.updatePassword(
        consumed.userId,
        provider.id,
        await adapters.passwords.hash(input.password),
      );
      await adapters.sessions.revokeUser?.(consumed.userId);
    },
    async beginOidc(reference, redirectUri) {
      const provider = providerOfKind(manifest, reference, "oidc");
      return adapters.oidc.begin({ provider, redirectUri });
    },
    async completeOidc(reference, input) {
      const provider = providerOfKind(manifest, reference, "oidc");
      const result = await adapters.oidc.complete({ provider, ...input });
      if (result.issuer !== provider.issuer || !result.subject) {
        throw new AuthenticationRuntimeError("invalid_oidc_response", "OIDC response is invalid", 401);
      }
      let identity = await adapters.identities.findExternalIdentity(result.issuer, result.subject);
      identity ??= await adapters.identities.createExternalIdentity({
        providerId: provider.id,
        issuer: result.issuer,
        subject: result.subject,
        claims: result.claims,
      });
      if (identity.disabled) throw new AuthenticationRuntimeError("account_disabled", "Account is disabled", 403);
      return createSession(await principalFor(identity.userId));
    },
    async resolveSession(token) {
      const session = await adapters.sessions.resolve(token);
      if (!session) return undefined;
      const timestamp = now();
      if (timestamp >= session.idleExpiresAt || timestamp >= session.absoluteExpiresAt) {
        await adapters.sessions.revoke(token);
        return undefined;
      }
      await adapters.sessions.touch(
        session.id,
        Math.min(
          timestamp + manifest.session.idleTimeoutSeconds * 1_000,
          session.absoluteExpiresAt,
        ),
      );
      return session.principal;
    },
    signOut: (token) => adapters.sessions.revoke(token),
  };
}

export interface AuthorizationPrincipal {
  id: string | null;
  roles: string[];
  memberships?: Array<{ role: string; resourceId: string }>;
}

export interface AuthorizationEvaluationInput {
  principal: AuthorizationPrincipal;
  resource: Readonly<Record<string, unknown>>;
  context?: Readonly<Record<string, unknown>>;
}

export interface AuthorizationDecision {
  allowed: boolean;
  permissionId: string;
  permissionName: string;
  reason: "granted" | "no-grant" | "restricted" | "explicit-deny" | "unknown-permission";
  matchedRule?: AuthorizationRule;
  fields?: {
    read: string[] | null;
    write: string[] | null;
  };
}

export class AuthorizationDeniedError extends Error {
  readonly code = "AUTHORIZATION_DENIED";

  constructor(public readonly decision: AuthorizationDecision) {
    super(`Permission ${decision.permissionName} denied: ${decision.reason}`);
    this.name = "AuthorizationDeniedError";
  }
}

function plainAuthorizationRecord(value: unknown): value is Record<string, unknown> {
  try {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
  } catch {
    return false;
  }
}

function authorizationOwnValue(value: unknown, property: string): unknown {
  if (!plainAuthorizationRecord(value)) return undefined;
  try {
    const descriptor = Object.getOwnPropertyDescriptor(value, property);
    return descriptor && "value" in descriptor ? descriptor.value : undefined;
  } catch {}
}

function authorizationDenseArray(value: unknown): readonly unknown[] | undefined {
  try {
    if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) return undefined;
    const lengthDescriptor = Object.getOwnPropertyDescriptor(value, "length")!;
    const result: unknown[] = [];
    for (let index = 0; index < lengthDescriptor.value; index += 1) {
      const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
      if (!descriptor || !("value" in descriptor)) return undefined;
      result.push(descriptor.value);
    }
    return result;
  } catch {
    return undefined;
  }
}

function authorizationHasOwnDataProperty(value: unknown, property: string): boolean {
  if (!plainAuthorizationRecord(value)) return false;
  try {
    const descriptor = Object.getOwnPropertyDescriptor(value, property);
    return Boolean(descriptor && "value" in descriptor);
  } catch {
    return false;
  }
}

function authorizationNumber(value: unknown): number | undefined {
  return Number.isFinite(value) ? value as number : undefined;
}

function authorizationPrimitive(value: unknown): value is string | number | boolean | null {
  return value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean";
}

interface NormalizedAuthorizationPrincipal {
  readonly id: string | null;
  readonly roles: string[];
  readonly memberships: Array<{ role: string; resourceId: string }>;
}

function normalizeAuthorizationPrincipal(value: unknown): NormalizedAuthorizationPrincipal | undefined {
  try {
    if (!plainAuthorizationRecord(value)) return undefined;
    const idDescriptor = Object.getOwnPropertyDescriptor(value, "id");
    const rolesDescriptor = Object.getOwnPropertyDescriptor(value, "roles");
    const membershipsDescriptor = Object.getOwnPropertyDescriptor(value, "memberships");
    if (!idDescriptor || !("value" in idDescriptor) ||
      !rolesDescriptor || !("value" in rolesDescriptor)) return undefined;
    const id = idDescriptor.value;
    if (id !== null && (typeof id !== "string" || id.length === 0)) return undefined;
    const roleValues = authorizationDenseArray(rolesDescriptor.value);
    if (!roleValues || !roleValues.every((role) => typeof role === "string")) return undefined;
    const memberships: Array<{ role: string; resourceId: string }> = [];
    if (membershipsDescriptor) {
      if (!("value" in membershipsDescriptor)) return undefined;
      const membershipValues = authorizationDenseArray(membershipsDescriptor.value);
      if (!membershipValues) return undefined;
      for (const membership of membershipValues) {
        if (!plainAuthorizationRecord(membership)) return undefined;
        const roleDescriptor = Object.getOwnPropertyDescriptor(membership, "role");
        const resourceIdDescriptor = Object.getOwnPropertyDescriptor(membership, "resourceId");
        if (!roleDescriptor || !("value" in roleDescriptor) || typeof roleDescriptor.value !== "string" ||
          !resourceIdDescriptor || !("value" in resourceIdDescriptor) || typeof resourceIdDescriptor.value !== "string") {
          return undefined;
        }
        memberships.push({ role: roleDescriptor.value, resourceId: resourceIdDescriptor.value });
      }
    }
    return { id, roles: [...roleValues] as string[], memberships };
  } catch {
    return undefined;
  }
}

function authorizationPrincipalId(principal: unknown): string | undefined {
  const value = authorizationOwnValue(principal, "id");
  return value === null ? undefined : value as string;
}

function authorizationPrincipalRoles(principal: unknown): readonly string[] | undefined {
  return authorizationDenseArray(authorizationOwnValue(principal, "roles")) as readonly string[] | undefined;
}

function authorizationPrincipalMemberships(principal: unknown): ReadonlyArray<{ role: string; resourceId: string }> | undefined {
  const value = authorizationOwnValue(principal, "memberships");
  return authorizationDenseArray(value)!.map((membership) => ({
    role: authorizationOwnValue(membership, "role") as string,
    resourceId: authorizationOwnValue(membership, "resourceId") as string,
  }));
}

function authorizationPath(
  value: unknown,
  segments: readonly string[],
): unknown {
  let current = value;
  for (const segment of segments) {
    current = authorizationOwnValue(current, segment);
  }
  return current;
}

export interface SlopmissleFunctionEvaluationOptions {
  externFunctions?: Readonly<Record<string, (...arguments_: unknown[]) => unknown>>;
}

export function evaluateSlopmissleFunction(
  application: ApplicationIr,
  functionName: string,
  arguments_: Readonly<Record<string, unknown>>,
  options: SlopmissleFunctionEvaluationOptions = {},
): unknown {
  const nodes = new Map(application.nodes.map((node) => [node.id, node]));
  const declaration = application.nodes.find(
    (node) => node.kind === "function" && (node.name === functionName || node.id === functionName),
  );
  if (!declaration || declaration.kind !== "function") {
    throw new Error(`Unknown Slopmissle function: ${functionName}`);
  }

  const pathValue = (scope: Readonly<Record<string, unknown>>, expression: Extract<Expression, { kind: "path" }>): unknown => {
    let value = scope[expression.root];
    for (const segment of expression.segments) {
      if (value === null || value === undefined) return undefined;
      if (segment === "count" && Array.isArray(value)) value = value.length;
      else if (Array.isArray(value)) {
        value = value.map((item) =>
          item === null || item === undefined
            ? undefined
            : (item as Record<string, unknown>)[segment]
        );
      } else value = (value as Record<string, unknown>)[segment];
    }
    return value;
  };
  const vectorBinary = (
    left: unknown,
    right: unknown,
    operation: (left: number, right: number) => number,
  ): unknown => {
    if (!Array.isArray(left) && !Array.isArray(right)) {
      return operation(Number(left), Number(right));
    }
    const leftValues = Array.isArray(left) ? left : undefined;
    const rightValues = Array.isArray(right) ? right : undefined;
    const length = leftValues?.length ?? rightValues?.length ?? 0;
    if (leftValues && rightValues && leftValues.length !== rightValues.length) {
      throw new Error("Element-wise arithmetic requires lists of equal length");
    }
    return Array.from({ length }, (_, index) => operation(
      Number(leftValues ? leftValues[index] : left),
      Number(rightValues ? rightValues[index] : right),
    ));
  };
  const invoke = (
    target: Extract<Node, { kind: "function" }>,
    values: readonly unknown[],
    depth: number,
  ): unknown => {
    if (depth > 1000) throw new Error(`Slopmissle function recursion limit exceeded in ${target.name}`);
    const scope = Object.fromEntries(
      target.parameters.map((parameter, index) => [parameter.name, values[index]]),
    );
    const evaluate = (expression: Expression): unknown => {
      switch (expression.kind) {
        case "literal": return expression.value;
        case "path": return pathValue(scope, expression);
        case "unary": {
          const value = evaluate(expression.operand);
          if (Array.isArray(value)) {
            return value.map((item) => expression.operator === "not" ? !item : -Number(item));
          }
          return expression.operator === "not" ? !value : -Number(value);
        }
        case "binary": {
          const left = evaluate(expression.left);
          if (expression.operator === "and") return Boolean(left) && Boolean(evaluate(expression.right));
          if (expression.operator === "or") return Boolean(left) || Boolean(evaluate(expression.right));
          const right = evaluate(expression.right);
          if (expression.operator === "+") return vectorBinary(left, right, (a, b) => a + b);
          if (expression.operator === "-") return vectorBinary(left, right, (a, b) => a - b);
          if (expression.operator === "*") return vectorBinary(left, right, (a, b) => a * b);
          if (expression.operator === "/") return vectorBinary(left, right, (a, b) => a / b);
          if (expression.operator === "contains") return Array.isArray(left) ? left.includes(right) : String(left).includes(String(right));
          if (expression.operator === "==") return left === right;
          if (expression.operator === "!=") return left !== right;
          if (expression.operator === "<") return Number(left) < Number(right);
          if (expression.operator === "<=") return Number(left) <= Number(right);
          if (expression.operator === ">") return Number(left) > Number(right);
          return Number(left) >= Number(right);
        }
        case "aggregate": {
          const value = evaluate(expression.operand);
          const values = Array.isArray(value) ? value.map(Number) : [Number(value)];
          if (expression.function === "count") return values.length;
          if (values.length === 0) return 0;
          if (expression.function === "sum") return values.reduce((total, item) => total + item, 0);
          if (expression.function === "average") return values.reduce((total, item) => total + item, 0) / values.length;
          return expression.function === "minimum" ? Math.min(...values) : Math.max(...values);
        }
        case "call": {
          const values = expression.arguments.map(evaluate);
          if (expression.callee.kind === "function") {
            const nested = nodes.get(expression.callee.id);
            if (!nested || nested.kind !== "function") throw new Error(`Unknown Slopmissle function: ${expression.callee.name}`);
            return invoke(nested, values, depth + 1);
          }
          if (expression.callee.kind === "externFunction") {
            const extern = options.externFunctions?.[expression.callee.name];
            if (!extern) throw new Error(`Missing extern function: ${expression.callee.name}`);
            return extern(...values);
          }
          if (isBuiltinFunction(expression.callee.name)) return evaluateBuiltinFunction(expression.callee.name, values);
          throw new Error(`Unsupported builtin function: ${expression.callee.name}`);
        }
        case "conditional": return evaluate(expression.condition) ? evaluate(expression.whenTrue) : evaluate(expression.whenFalse);
        case "object": return Object.fromEntries(expression.fields.map((field) => [field.name, evaluate(field.value)]));
        case "list": return expression.items.map(evaluate);
      }
    };
    return evaluate(target.body);
  };

  return invoke(
    declaration,
    declaration.parameters.map((parameter) => arguments_[parameter.name]),
    0,
  );
}

function evaluateAuthorizationExpressionInternal(
  expression: Expression,
  input: AuthorizationEvaluationInput,
): unknown {
  switch (expression.kind) {
    case "literal": return expression.value;
    case "path": return authorizationPath(
      expression.root === "principal"
        ? input.principal
        : expression.root === "resource"
          ? input.resource
          : input.context ?? {},
      expression.segments,
    );
    case "binary": {
      const left = evaluateAuthorizationExpressionInternal(expression.left, input);
      const right = evaluateAuthorizationExpressionInternal(expression.right, input);
      const leftNumber = authorizationNumber(left);
      const rightNumber = authorizationNumber(right);
      switch (expression.operator) {
        case "or": return typeof left === "boolean" && typeof right === "boolean"
          ? left || right
          : undefined;
        case "and": return typeof left === "boolean" && typeof right === "boolean"
          ? left && right
          : undefined;
        case "==": return left === right;
        case "!=": return left !== right;
        case "<": return leftNumber! < rightNumber!;
        case "<=": return leftNumber! <= rightNumber!;
        case ">": return leftNumber! > rightNumber!;
        case ">=": return leftNumber! >= rightNumber!;
        case "contains": return authorizationDenseArray(left)?.includes(right) ?? (
          typeof left === "string" && typeof right === "string"
            ? left.includes(right)
            : false
        );
        case "has": return authorizationDenseArray(left)?.includes(right) ?? (
          typeof right === "string"
            ? authorizationHasOwnDataProperty(left, right)
            : false
        );
        case "append": {
          const leftValues = authorizationDenseArray(left);
          if (leftValues) {
            const rightValues = authorizationDenseArray(right);
            return rightValues
              ? [...leftValues, ...rightValues]
              : authorizationPrimitive(right)
                ? [...leftValues, right]
                : undefined;
          }
          return typeof left === "string" && typeof right === "string"
            ? left + right
            : undefined;
        }
        case "+": return leftNumber! + rightNumber!;
        case "-": return leftNumber! - rightNumber!;
        case "*": return leftNumber! * rightNumber!;
        case "/": return leftNumber! / rightNumber!;
      }
    }
    case "unary": {
      const value = evaluateAuthorizationExpressionInternal(expression.operand, input);
      const number = authorizationNumber(value);
      return expression.operator === "not"
        ? typeof value === "boolean" ? !value : undefined
        : -number!;
    }
    case "conditional": {
      const condition = evaluateAuthorizationExpressionInternal(expression.condition, input);
      return typeof condition === "boolean"
        ? evaluateAuthorizationExpressionInternal(condition ? expression.whenTrue : expression.whenFalse, input)
        : undefined;
    }
    case "list": return expression.items.map((item) =>
      evaluateAuthorizationExpressionInternal(item, input)
    );
    case "object": return Object.fromEntries(expression.fields.map((field) => [
      field.name,
      evaluateAuthorizationExpressionInternal(field.value, input),
    ]));
    case "aggregate": throw new Error("Aggregates are not valid in authorization expressions");
    case "call": throw new Error("Calls are not valid in authorization expressions");
  }
}

export function evaluateAuthorizationExpression(
  expression: Expression,
  input: AuthorizationEvaluationInput,
): unknown {
  const principal = normalizeAuthorizationPrincipal(input.principal);
  return evaluateAuthorizationExpressionInternal(expression, {
    ...input,
    principal: principal ?? {},
  } as AuthorizationEvaluationInput);
}

export interface AuthorizationEngine {
  decide(permission: string, input: AuthorizationEvaluationInput): AuthorizationDecision;
  assert(permission: string, input: AuthorizationEvaluationInput): void;
  visible(predicateId: string, input: AuthorizationEvaluationInput): boolean;
}

export function evaluateAuthorizationPredicate(
  predicate: AuthorizationPredicate,
  input: AuthorizationEvaluationInput,
): boolean {
  const principal = normalizeAuthorizationPrincipal(input.principal);
  if (!principal) return false;
  return evaluateAuthorizationPredicateInternal(predicate, { ...input, principal });
}

function evaluateAuthorizationPredicateInternal(
  predicate: AuthorizationPredicate,
  input: AuthorizationEvaluationInput,
): boolean {
  switch (predicate.kind) {
    case "constant": return predicate.value;
    case "expression": return evaluateAuthorizationExpression(predicate.expression, input) === true;
    case "all": return predicate.predicates.every((candidate) =>
      evaluateAuthorizationPredicateInternal(candidate, input)
    );
    case "any": return predicate.predicates.some((candidate) =>
      evaluateAuthorizationPredicateInternal(candidate, input)
    );
    case "not": return !evaluateAuthorizationPredicateInternal(predicate.predicate, input);
    case "scopedRole": return Boolean(
      authorizationPrincipalMemberships(input.principal)!.some(
        (membership) =>
          membership.role === predicate.roleName &&
          membership.resourceId === authorizationOwnValue(input.resource, predicate.fieldName),
      ),
    );
    case "related": {
      const relatedResources = authorizationOwnValue(input.context, "relatedResources");
      const related = authorizationOwnValue(relatedResources, predicate.relationshipId);
      return Boolean(
        plainAuthorizationRecord(related) &&
        evaluateAuthorizationPredicateInternal(predicate.predicate, {
          ...input,
          resource: related as Record<string, unknown>,
        }),
      );
    }
  }
}

export function createAuthorizationEngine(application: ApplicationIr): AuthorizationEngine {
  return createAuthorizationEngineFromManifest(application.authorization);
}

export function createAuthorizationEngineFromManifest(
  input: unknown,
): AuthorizationEngine {
  const manifest: AuthorizationManifest = authorizationManifestSchema.parse(input);
  const assertUniqueReferences = (
    label: string,
    values: readonly { id: string; name: string }[],
  ): void => {
    const references = new Set<string>();
    for (const value of values) {
      for (const reference of [value.id, value.name]) {
        if (references.has(reference)) throw new TypeError(`Duplicate authorization ${label} reference ${reference}`);
        references.add(reference);
      }
    }
  };
  assertUniqueReferences("permission", manifest.permissions);
  assertUniqueReferences("visibility predicate", manifest.visibilityPredicates);
  assertUniqueReferences("relationship", manifest.relationships);
  const permissions = new Map<string, AuthorizationPermission>();
  for (const permission of manifest.permissions) {
    permissions.set(permission.id, permission);
    permissions.set(permission.name, permission);
  }
  const relationships = new Map(manifest.relationships.map((item) => [item.id, item]));

  const ruleMatches = (
    rule: AuthorizationRule,
    input: AuthorizationEvaluationInput,
    trail: ReadonlySet<string>,
  ): boolean => {
    switch (rule.kind) {
      case "everyone": return true;
      case "authenticated": return authorizationPrincipalId(input.principal) !== undefined;
      case "role": return authorizationPrincipalRoles(input.principal)?.includes(rule.roleName) === true;
      case "scopedRole": {
        const relationship = relationships.get(rule.relationshipId);
        return Boolean(
          relationship &&
          relationship.subject.kind === "resource" &&
          authorizationPrincipalMemberships(input.principal)!.some(
            (membership) =>
              membership.role === rule.roleName &&
              membership.resourceId === authorizationOwnValue(input.resource, relationship.fieldName),
          ),
        );
      }
      case "condition": return evaluateAuthorizationExpression(rule.expression, input) === true;
      case "relationship": {
        const relationship = relationships.get(rule.relationshipId);
        if (!relationship) return false;
        const value = authorizationOwnValue(input.resource, relationship.fieldName);
        if (relationship.subject.kind === "principal") {
          const principalId = authorizationPrincipalId(input.principal);
          if (principalId === undefined) return false;
          return relationship.cardinality === "many"
            ? authorizationDenseArray(value)?.includes(principalId) === true
            : value === principalId;
        }
        return false;
      }
      case "relatedPermission": {
        const relatedResources = authorizationOwnValue(input.context, "relatedResources");
        const related = authorizationOwnValue(relatedResources, rule.relationshipId);
        return Boolean(
          plainAuthorizationRecord(related) &&
          decidePermission(rule.permissionId, {
            ...input,
            resource: related as Record<string, unknown>,
          }, trail).allowed,
        );
      }
      case "permission": return decidePermission(rule.permissionId, input, trail).allowed;
    }
  };

  const decidePermission = (
    permissionReference: string,
    input: AuthorizationEvaluationInput,
    trail: ReadonlySet<string> = new Set(),
    principalValid = true,
  ): AuthorizationDecision => {
    const permission = permissions.get(permissionReference);
    if (!permission) return {
      allowed: false,
      permissionId: permissionReference,
      permissionName: permissionReference,
      reason: "unknown-permission",
    };
    if (!principalValid) return {
      allowed: false,
      permissionId: permission.id,
      permissionName: permission.name,
      reason: "no-grant",
    };
    if (trail.has(permission.id)) return {
      allowed: false,
      permissionId: permission.id,
      permissionName: permission.name,
      reason: "no-grant",
    };
    const next = new Set(trail);
    next.add(permission.id);
    const denial = permission.denies.find((rule) => ruleMatches(rule, input, next));
    if (denial) return {
      allowed: false,
      permissionId: permission.id,
      permissionName: permission.name,
      reason: "explicit-deny",
      matchedRule: denial,
    };
    if (!permission.restrictions.every((restriction) =>
      evaluateAuthorizationExpression(restriction, input) === true)) return {
      allowed: false,
      permissionId: permission.id,
      permissionName: permission.name,
      reason: "restricted",
    };
    const grant = permission.allows.find((rule) => ruleMatches(rule, input, next));
    return grant
      ? {
          allowed: true,
          permissionId: permission.id,
          permissionName: permission.name,
          reason: "granted",
          matchedRule: grant,
          fields: permission.fields,
        }
      : { allowed: false, permissionId: permission.id, permissionName: permission.name, reason: "no-grant" };
  };

  return {
    decide(permission, input) {
      const principal = normalizeAuthorizationPrincipal(input.principal);
      return decidePermission(
        permission,
        principal ? { ...input, principal } : input,
        new Set(),
        principal !== undefined,
      );
    },
    assert(permission, input) {
      const principal = normalizeAuthorizationPrincipal(input.principal);
      const decision = decidePermission(
        permission,
        principal ? { ...input, principal } : input,
        new Set(),
        principal !== undefined,
      );
      if (!decision.allowed) throw new AuthorizationDeniedError(decision);
    },
    visible(predicateId, input) {
      const predicate = manifest.visibilityPredicates.find(
        (candidate) => candidate.id === predicateId || candidate.name === predicateId,
      );
      if (!predicate) return false;
      const principal = normalizeAuthorizationPrincipal(input.principal);
      return principal
        ? evaluateAuthorizationPredicateInternal(predicate.predicate, { ...input, principal })
        : false;
    },
  };
}

export const relationalDialectSchema = z.enum(["postgres", "sqlite"]);
export type RelationalDialect = z.infer<typeof relationalDialectSchema>;

export const persistenceOperationSchema = z.enum([
  "query",
  "transaction",
  "create",
  "update",
  "delete",
]);
export type PersistenceOperation = z.infer<typeof persistenceOperationSchema>;

const runtimeTargetSchema = z
  .object({
    name: z.string().min(1),
    persistenceId: z.string().min(1),
    dialect: relationalDialectSchema,
    deploymentId: z.string().min(1).optional(),
  })
  .strict();

export type RuntimeTarget = z.infer<typeof runtimeTargetSchema>;

const persistenceAdapterRequirementSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    dialect: relationalDialectSchema,
    consistency: z.literal("transactional"),
    operations: z.array(persistenceOperationSchema),
  })
  .strict();

const integrationAdapterRequirementSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    operations: z.array(z.string().min(1)).min(1),
    configurationKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/),
  })
  .strict();

const deploymentSelectionSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    environment: z.string().min(1),
  })
  .strict();

export const runtimeConfigurationRequirementSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  environmentKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/),
  valueKind: z.enum(["string", "boolean", "integer", "url", "duration"]),
  secret: z.boolean(),
  required: z.boolean(),
  defaultValue: z.union([z.string(), z.number(), z.boolean()]).optional(),
  environmentScopes: z.array(z.string().min(1)).default([]),
}).strict();

export type RuntimeConfigurationRequirement = z.infer<typeof runtimeConfigurationRequirementSchema>;

const blobAdapterRequirementSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    storeId: z.string().min(1),
    storeName: z.string().min(1),
    protocol: z.enum(["s3", "filesystem"]),
    endpointConfigurationKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/).optional(),
    regionConfigurationKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/).optional(),
    bucketConfigurationKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/).optional(),
    accessKeyConfigurationKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/).optional(),
    secretKeyConfigurationKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/).optional(),
    forcePathStyle: z.boolean().optional(),
    directoryConfigurationKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/).optional(),
    capabilities: z.array(z.string().min(1)),
  })
  .strict();

const cacheAdapterRequirementSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    cacheId: z.string().min(1),
    cacheName: z.string().min(1),
    queryId: z.string().min(1),
    queryName: z.string().min(1),
    protocol: z.literal("redis"),
    urlConfigurationKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/),
    namespace: z.string().min(1),
    keyFields: z.array(z.string().min(1)),
    ttlSeconds: z.number().int().positive(),
    staleWhileRevalidateSeconds: z.number().int().nonnegative().optional(),
    stampede: z.enum(["singleFlight", "none"]),
    invalidationEvents: z.array(z.string().min(1)),
  })
  .strict();

const keyValueAdapterRequirementSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    storeId: z.string().min(1),
    storeName: z.string().min(1),
    protocol: z.literal("redis"),
    urlConfigurationKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/),
    prefix: z.string().min(1),
    namespaces: z.array(z.string().min(1)).min(1),
    durability: z.enum(["ephemeral", "recoverable"]),
    operations: z.array(z.string().min(1)),
  })
  .strict();

const schedulerAdapterRequirementSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    protocol: z.enum(["postgres", "sqlite"]),
    connectionConfigurationKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/),
    pollIntervalMs: z.number().int().positive(),
    leaseMs: z.number().int().positive(),
    batchSize: z.number().int().positive(),
  })
  .strict();

const rateLimitRequirementSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    targetId: z.string().min(1),
    targetName: z.string().min(1),
    targetKind: z.enum(["query", "action", "job"]),
    storeId: z.string().min(1),
    namespace: z.string().min(1),
    key: z.enum(["principal", "global"]),
    permits: z.number().int().positive(),
    windowSeconds: z.number().int().positive(),
    burst: z.number().int().nonnegative(),
    unavailable: z.enum(["allow", "deny"]),
  })
  .strict();

const idempotencyPolicyRequirementSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    targetId: z.string().min(1),
    targetName: z.string().min(1),
    targetKind: z.enum(["query", "action", "job"]),
    storeId: z.string().min(1),
    namespace: z.string().min(1),
    requirement: z.enum(["optional", "required"]),
    retentionSeconds: z.number().int().positive(),
  })
  .strict();

const webhookRequirementSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    direction: z.enum(["sends", "receives"]),
    events: z.array(z.string().min(1)).min(1),
    signing: z.literal("hmacSha256"),
    secretConfigurationKeys: z.array(z.string().regex(/^[A-Z][A-Z0-9_]*$/)).min(1),
    endpointConfigurationKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/).optional(),
    retries: z.number().int().nonnegative().optional(),
    backoff: z.enum(["fixed", "exponential"]).optional(),
    timeoutSeconds: z.number().int().positive().optional(),
    deadLetter: z.boolean().optional(),
    replayWindowSeconds: z.number().int().positive().optional(),
    replayStoreId: z.string().min(1).optional(),
    replayNamespace: z.string().min(1).optional(),
  })
  .strict();

const auditRequirementSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    mutations: z.array(z.string().min(1)).min(1),
    actor: z.literal("principal"),
    subjectInput: z.string().min(1),
    retentionSeconds: z.number().int().positive(),
    redactInputs: z.array(z.string().min(1)),
    captureInput: z.boolean(),
    captureResult: z.boolean(),
    unavailable: z.enum(["allow", "deny"]),
  })
  .strict();

const searchIndexRequirementSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    sourceId: z.string().min(1),
    source: z.string().min(1),
    documentId: z.string().min(1),
    fields: z.array(z.object({
      name: z.string().min(1),
      type: z.enum(["text", "keyword", "integer", "decimal", "boolean", "date"]),
      capabilities: z.array(z.enum(["searchable", "filterable", "sortable", "stored"])).min(1),
    }).strict()).min(1),
    refreshEvents: z.array(z.string().min(1)),
    consistency: z.literal("eventual"),
    adapter: z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      protocol: z.literal("opensearch"),
      urlConfigurationKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/),
      indexPrefix: z.string().min(1),
      authentication: z.enum(["none", "basic"]),
      usernameConfigurationKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/).optional(),
      passwordConfigurationKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/).optional(),
    }).strict(),
  })
  .strict();

const vectorIndexRequirementSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  sourceId: z.string().min(1),
  source: z.string().min(1),
  documentId: z.string().min(1),
  inputFields: z.array(z.string().min(1)).min(1),
  dimensions: z.number().int().positive(),
  metric: z.enum(["cosine", "dot", "euclidean"]),
  metadataFields: z.array(z.string().min(1)),
  refreshEvents: z.array(z.string().min(1)),
  consistency: z.literal("eventual"),
  embedding: z.object({
    id: z.string().min(1), name: z.string().min(1),
    protocol: z.enum(["local", "http", "openai"]), model: z.string().min(1),
    dimensions: z.number().int().positive(),
    urlConfigurationKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/).optional(),
    authentication: z.enum(["none", "apiKey"]),
    apiKeyConfigurationKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/).optional(),
  }).strict(),
  adapter: z.object({
    id: z.string().min(1), name: z.string().min(1),
    protocol: z.enum(["qdrant", "pgvector", "opensearch"]),
    urlConfigurationKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/),
    namespace: z.string().min(1), authentication: z.enum(["none", "apiKey"]),
    apiKeyConfigurationKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/).optional(),
  }).strict(),
}).strict();

export const runtimeAssemblyManifestSchema = z
  .object({
    schemaVersion: z.literal(1),
    target: z.object({ name: z.string().min(1) }).strict(),
    persistence: persistenceAdapterRequirementSchema,
    deployment: deploymentSelectionSchema.optional(),
    integrations: z.array(integrationAdapterRequirementSchema),
    blobAdapters: z.array(blobAdapterRequirementSchema),
    cacheAdapters: z.array(cacheAdapterRequirementSchema),
    keyValueAdapters: z.array(keyValueAdapterRequirementSchema),
    schedulerAdapter: schedulerAdapterRequirementSchema.optional(),
    rateLimits: z.array(rateLimitRequirementSchema),
    idempotencyPolicies: z.array(idempotencyPolicyRequirementSchema),
    webhooks: z.array(webhookRequirementSchema),
    audits: z.array(auditRequirementSchema),
    searchIndexes: z.array(searchIndexRequirementSchema),
    vectorIndexes: z.array(vectorIndexRequirementSchema).default([]),
    schedules: z.array(z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      timing: z.enum(["cron", "interval"]),
      expression: z.string().min(1),
      timezone: z.string().min(1),
      missedRuns: z.enum(["skip", "latest", "all"]),
      overlap: z.enum(["skip", "queue"]),
      workflowId: z.string().min(1),
      jobs: z.array(z.string().min(1)).min(1),
      failurePolicy: z.enum(["halt", "continue"]),
    }).strict()).optional(),
    outbox: z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      persistenceId: z.string().min(1),
      retries: z.number().int().nonnegative(),
      backoff: z.enum(["fixed", "exponential"]),
      events: z.array(z.object({
        id: z.string().min(1),
        name: z.string().min(1),
        workflows: z.array(z.string().min(1)),
        subscriptions: z.array(z.string().min(1)),
        webhooks: z.array(z.string().min(1)),
        searchIndexes: z.array(z.string().min(1)),
      }).strict()).min(1),
    }).strict().optional(),
    featureFlags: z.array(z.object({
      id: z.string().min(1), name: z.string().min(1),
      valueKind: z.enum(["boolean", "string", "integer"]),
      defaultValue: z.union([z.string(), z.number(), z.boolean()]),
      environments: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
      rolloutPercentage: z.number().int().min(0).max(100),
      targeting: z.enum(["global", "principal", "tenant"]),
      whenUnavailable: z.enum(["useDefault", "fail"]),
    }).strict()).default([]),
    configurations: z.array(runtimeConfigurationRequirementSchema).default([]),
    configurationKeys: z.array(z.string().regex(/^[A-Z][A-Z0-9_]*$/)),
  })
  .strict()
  .superRefine((manifest, context) => {
    const integrationIds = new Set<string>();
    const configurationKeys = new Set<string>();
    for (const integration of manifest.integrations) {
      if (integrationIds.has(integration.id)) {
        context.addIssue({
          code: "custom",
          message: `Duplicate integration adapter requirement: ${integration.id}`,
        });
      }
      if (configurationKeys.has(integration.configurationKey)) {
        context.addIssue({
          code: "custom",
          message: `Duplicate runtime configuration key: ${integration.configurationKey}`,
        });
      }
      integrationIds.add(integration.id);
      configurationKeys.add(integration.configurationKey);
    }
    const blobAdapterIds = new Set<string>();
    for (const adapter of manifest.blobAdapters) {
      if (blobAdapterIds.has(adapter.id)) {
        context.addIssue({
          code: "custom",
          message: `Duplicate blob adapter requirement: ${adapter.id}`,
        });
      }
      blobAdapterIds.add(adapter.id);
      for (const key of [
        adapter.endpointConfigurationKey,
        adapter.regionConfigurationKey,
        adapter.bucketConfigurationKey,
        adapter.accessKeyConfigurationKey,
        adapter.secretKeyConfigurationKey,
        adapter.directoryConfigurationKey,
      ]) {
        if (key) configurationKeys.add(key);
      }
    }
    const cacheAdapterIds = new Set<string>();
    for (const adapter of manifest.cacheAdapters) {
      if (cacheAdapterIds.has(adapter.id)) context.addIssue({
        code: "custom",
        message: `Duplicate cache adapter requirement: ${adapter.id}`,
      });
      cacheAdapterIds.add(adapter.id);
      configurationKeys.add(adapter.urlConfigurationKey);
    }
    const keyValueAdapterIds = new Set<string>();
    for (const adapter of manifest.keyValueAdapters) {
      if (keyValueAdapterIds.has(adapter.id)) context.addIssue({
        code: "custom",
        message: `Duplicate key-value adapter requirement: ${adapter.id}`,
      });
      keyValueAdapterIds.add(adapter.id);
      configurationKeys.add(adapter.urlConfigurationKey);
    }
    if (manifest.schedulerAdapter) configurationKeys.add(
      manifest.schedulerAdapter.connectionConfigurationKey,
    );
    const searchAdapterIds = new Set<string>();
    for (const index of manifest.searchIndexes) {
      if (searchAdapterIds.has(index.adapter.id)) context.addIssue({
        code: "custom",
        message: `Duplicate search adapter requirement: ${index.adapter.id}`,
      });
      searchAdapterIds.add(index.adapter.id);
      configurationKeys.add(index.adapter.urlConfigurationKey);
      if (index.adapter.usernameConfigurationKey) {
        configurationKeys.add(index.adapter.usernameConfigurationKey);
      }
      if (index.adapter.passwordConfigurationKey) {
        configurationKeys.add(index.adapter.passwordConfigurationKey);
      }
    }
    const embeddingIds = new Set<string>();
    const vectorAdapterIds = new Set<string>();
    for (const index of manifest.vectorIndexes) {
      if (embeddingIds.has(index.embedding.id)) context.addIssue({
        code: "custom", message: `Duplicate embedding provider requirement: ${index.embedding.id}`,
      });
      if (vectorAdapterIds.has(index.adapter.id)) context.addIssue({
        code: "custom", message: `Duplicate vector adapter requirement: ${index.adapter.id}`,
      });
      embeddingIds.add(index.embedding.id);
      vectorAdapterIds.add(index.adapter.id);
      for (const key of [
        index.embedding.urlConfigurationKey,
        index.embedding.apiKeyConfigurationKey,
        index.adapter.urlConfigurationKey,
        index.adapter.apiKeyConfigurationKey,
      ]) if (key) configurationKeys.add(key);
    }
    for (const webhook of manifest.webhooks) {
      for (const key of webhook.secretConfigurationKeys) configurationKeys.add(key);
      if (webhook.endpointConfigurationKey) {
        configurationKeys.add(webhook.endpointConfigurationKey);
      }
    }
    const declaredKeys = new Set(manifest.configurationKeys);
    if (
      declaredKeys.size !== manifest.configurationKeys.length ||
      declaredKeys.size !== configurationKeys.size ||
      [...configurationKeys].some((key) => !declaredKeys.has(key))
    ) {
      context.addIssue({
        code: "custom",
        message: "Runtime configuration keys must exactly match selected adapters and webhook requirements",
      });
    }
    const descriptorKeys = new Set<string>();
    for (const descriptor of manifest.configurations) {
      if (descriptorKeys.has(descriptor.environmentKey)) context.addIssue({
        code: "custom",
        message: `Duplicate runtime configuration descriptor: ${descriptor.environmentKey}`,
      });
      descriptorKeys.add(descriptor.environmentKey);
      const value = descriptor.defaultValue;
      if (descriptor.secret && value !== undefined) context.addIssue({
        code: "custom",
        message: `Secret runtime configuration ${descriptor.environmentKey} cannot have a default`,
      });
      const validDefault = value === undefined || (
        (descriptor.valueKind === "boolean" && typeof value === "boolean") ||
        (["integer", "duration"].includes(descriptor.valueKind) && typeof value === "number") ||
        (["string", "url"].includes(descriptor.valueKind) && typeof value === "string")
      );
      if (!validDefault) context.addIssue({
        code: "custom",
        message: `Runtime configuration ${descriptor.environmentKey} has an invalid default type`,
      });
    }
    if (manifest.configurations.length > 0 && (
      descriptorKeys.size !== declaredKeys.size || [...declaredKeys].some((key) => !descriptorKeys.has(key))
    )) {
      context.addIssue({
        code: "custom",
        message: "Runtime configuration descriptors must exactly match configuration keys",
      });
    }
  });

export type RuntimeAssemblyManifest = z.infer<
  typeof runtimeAssemblyManifestSchema
>;

export interface RuntimeAssemblyDiagnostic {
  code: string;
  message: string;
  targetId?: string;
}

export class RuntimeAssemblyError extends Error {
  constructor(
    public readonly diagnostics: ReadonlyArray<RuntimeAssemblyDiagnostic>,
  ) {
    super(
      diagnostics
        .map((diagnostic) => `${diagnostic.code}: ${diagnostic.message}`)
        .join("\n"),
    );
    this.name = "RuntimeAssemblyError";
  }
}

function statementOperations(
  statements: readonly MutationStatement[],
): Set<PersistenceOperation> {
  const operations = new Set<PersistenceOperation>();
  for (const statement of statements) {
    if (statement.kind === "if") {
      for (const operation of statementOperations([...statement.then, ...statement.otherwise])) {
        operations.add(operation);
      }
      continue;
    }
    const value = statement.kind === "let" ? statement.value : statement;
    if (value.kind === "query") operations.add("query");
    if (value.kind === "create") operations.add("create");
    if (value.kind === "update") operations.add("update");
    if (value.kind === "delete") operations.add("delete");
  }
  return operations;
}

function requiredPersistenceOperations(ir: ApplicationIr): PersistenceOperation[] {
  const operations = new Set<PersistenceOperation>();
  if (ir.nodes.some((node) => node.kind === "query")) operations.add("query");
  if (ir.nodes.some((node) => node.kind === "transaction")) {
    operations.add("transaction");
  }
  for (const mutation of ir.nodes) {
    if (mutation.kind !== "mutation") continue;
    if (mutation.operation === "update") operations.add("update");
    if (mutation.operation === "statements") {
      operations.add("transaction");
      for (const operation of statementOperations(mutation.statements)) {
        operations.add(operation);
      }
    }
  }
  const order: PersistenceOperation[] = [
    "query",
    "transaction",
    "create",
    "update",
    "delete",
  ];
  return order.filter((operation) => operations.has(operation));
}

function nodeById<TKind extends Node["kind"]>(
  ir: ApplicationIr,
  id: string,
  kind: TKind,
): Extract<Node, { kind: TKind }> | undefined {
  return ir.nodes.find(
    (node): node is Extract<Node, { kind: TKind }> =>
      node.id === id && node.kind === kind,
  );
}

export function assembleRuntime(
  ir: ApplicationIr,
  targetInput: RuntimeTarget,
): RuntimeAssemblyManifest {
  const target = runtimeTargetSchema.parse(targetInput);
  const diagnostics: RuntimeAssemblyDiagnostic[] = [];
  const persistence = nodeById(ir, target.persistenceId, "persistence");
  if (!persistence) {
    diagnostics.push({
      code: "UNKNOWN_RUNTIME_PERSISTENCE",
      message: `Target ${target.name} references unknown persistence ${target.persistenceId}`,
      targetId: target.persistenceId,
    });
  }

  const calledIntegrationIds = new Set(
    ir.edges
      .filter((edge) => edge.kind === "calls")
      .map((edge) => edge.to),
  );
  const deployment = target.deploymentId
    ? nodeById(ir, target.deploymentId, "deployment")
    : undefined;
  if (target.deploymentId && !deployment) {
    diagnostics.push({
      code: "UNKNOWN_RUNTIME_DEPLOYMENT",
      message: `Target ${target.name} references unknown deployment ${target.deploymentId}`,
      targetId: target.deploymentId,
    });
  }
  if (calledIntegrationIds.size > 0 && !target.deploymentId) {
    diagnostics.push({
      code: "MISSING_RUNTIME_DEPLOYMENT",
      message: `Target ${target.name} must select a deployment for its integration adapters`,
    });
  }

  const selectedBindings = new Map(
    ir.edges
      .filter(
        (edge): edge is Extract<
          ApplicationIr["edges"][number],
          { kind: "bindsIntegration" }
        > =>
          edge.kind === "bindsIntegration" && edge.from === target.deploymentId,
      )
      .map((edge) => [edge.to, edge]),
  );
  const integrations: RuntimeAssemblyManifest["integrations"] = [];
  for (const integrationId of [...calledIntegrationIds].sort()) {
    const integration = nodeById(ir, integrationId, "integration");
    if (!integration) continue;
    const binding = selectedBindings.get(integrationId);
    if (!binding) {
      diagnostics.push({
        code: "UNBOUND_RUNTIME_INTEGRATION",
        message: `Deployment ${target.deploymentId ?? "<none>"} does not bind required integration ${integrationId}`,
        targetId: integrationId,
      });
      continue;
    }
    integrations.push({
      id: integration.id,
      name: integration.name,
      operations: integration.operations.map((operation) => operation.name),
      configurationKey: binding.configurationKey,
    });
  }

  const requiredBlobStoreIds = new Set(
    ir.edges
      .filter((edge) => edge.kind === "storesAsset")
      .map((edge) => edge.from),
  );
  if (requiredBlobStoreIds.size > 0 && !target.deploymentId) {
    diagnostics.push({
      code: "MISSING_BLOB_RUNTIME_DEPLOYMENT",
      message: `Target ${target.name} must select a deployment for its blob adapters`,
    });
  }
  const selectedBlobAdapterIds = ir.edges
    .filter((edge) =>
      edge.kind === "bindsBlobAdapter" && edge.from === target.deploymentId
    )
    .map((edge) => edge.to);
  const blobAdapters: RuntimeAssemblyManifest["blobAdapters"] = [];
  for (const storeId of [...requiredBlobStoreIds].sort()) {
    const store = nodeById(ir, storeId, "blobStore");
    if (!store) continue;
    const matches = selectedBlobAdapterIds.flatMap((adapterId) => {
      const edge = ir.edges.find((candidate) =>
        candidate.kind === "adaptsBlobStore" &&
        candidate.from === adapterId &&
        candidate.to === storeId
      );
      const adapter = edge ? nodeById(ir, adapterId, "blobAdapter") : undefined;
      return adapter ? [adapter] : [];
    });
    if (matches.length === 0) {
      diagnostics.push({
        code: "UNBOUND_RUNTIME_BLOB_STORE",
        message: `Deployment ${target.deploymentId ?? "<none>"} does not bind a blob adapter for ${storeId}`,
        targetId: storeId,
      });
      continue;
    }
    if (matches.length > 1) {
      diagnostics.push({
        code: "MULTIPLE_RUNTIME_BLOB_ADAPTERS",
        message: `Deployment ${target.deploymentId} binds multiple blob adapters for ${storeId}`,
        targetId: storeId,
      });
      continue;
    }
    const adapter = matches[0]!;
    blobAdapters.push({
      id: adapter.id,
      name: adapter.name,
      storeId: store.id,
      storeName: store.name,
      protocol: adapter.protocol,
      ...(adapter.endpointConfigurationKey
        ? { endpointConfigurationKey: adapter.endpointConfigurationKey }
        : {}),
      ...(adapter.regionConfigurationKey ? { regionConfigurationKey: adapter.regionConfigurationKey } : {}),
      ...(adapter.bucketConfigurationKey ? { bucketConfigurationKey: adapter.bucketConfigurationKey } : {}),
      ...(adapter.accessKeyConfigurationKey ? { accessKeyConfigurationKey: adapter.accessKeyConfigurationKey } : {}),
      ...(adapter.secretKeyConfigurationKey ? { secretKeyConfigurationKey: adapter.secretKeyConfigurationKey } : {}),
      ...(adapter.forcePathStyle === undefined ? {} : { forcePathStyle: adapter.forcePathStyle }),
      ...(adapter.directoryConfigurationKey ? { directoryConfigurationKey: adapter.directoryConfigurationKey } : {}),
      capabilities: [...store.capabilities],
    });
  }

  const requiredCaches = ir.nodes.filter((node) => node.kind === "queryCache");
  if (requiredCaches.length > 0 && !target.deploymentId) diagnostics.push({
    code: "MISSING_CACHE_RUNTIME_DEPLOYMENT",
    message: `Target ${target.name} must select a deployment for its query-cache adapters`,
  });
  const selectedCacheAdapterIds = ir.edges
    .filter((edge) =>
      edge.kind === "bindsCacheAdapter" && edge.from === target.deploymentId
    )
    .map((edge) => edge.to);
  const cacheAdapters: RuntimeAssemblyManifest["cacheAdapters"] = [];
  for (const cache of requiredCaches.sort((left, right) => left.id.localeCompare(right.id))) {
    const matches = selectedCacheAdapterIds.flatMap((adapterId) => {
      const edge = ir.edges.find((candidate) =>
        candidate.kind === "adaptsQueryCache" &&
        candidate.from === adapterId &&
        candidate.to === cache.id
      );
      const adapter = edge ? nodeById(ir, adapterId, "cacheAdapter") : undefined;
      return adapter ? [adapter] : [];
    });
    if (matches.length !== 1) {
      diagnostics.push({
        code: matches.length === 0
          ? "UNBOUND_RUNTIME_QUERY_CACHE"
          : "MULTIPLE_RUNTIME_CACHE_ADAPTERS",
        message: `Deployment ${target.deploymentId ?? "<none>"} must bind exactly one adapter for ${cache.id}`,
        targetId: cache.id,
      });
      continue;
    }
    const queryEdge = ir.edges.find(
      (edge) => edge.kind === "cachesQuery" && edge.from === cache.id,
    );
    const query = queryEdge ? nodeById(ir, queryEdge.to, "query") : undefined;
    if (!query) continue;
    const adapter = matches[0]!;
    cacheAdapters.push({
      id: adapter.id,
      name: adapter.name,
      cacheId: cache.id,
      cacheName: cache.name,
      queryId: query.id,
      queryName: query.name,
      protocol: adapter.protocol,
      urlConfigurationKey: adapter.urlConfigurationKey,
      namespace: adapter.namespace,
      keyFields: [...cache.keyFields],
      ttlSeconds: cache.ttlSeconds,
      ...(cache.staleWhileRevalidateSeconds === undefined
        ? {}
        : { staleWhileRevalidateSeconds: cache.staleWhileRevalidateSeconds }),
      stampede: cache.stampede,
      invalidationEvents: ir.edges
        .filter((edge) => edge.kind === "invalidatedBy" && edge.from === cache.id)
        .flatMap((edge) => {
          const event = nodeById(ir, edge.to, "event");
          return event ? [event.name] : [];
        }),
    });
  }

  const requiredKeyValueStores = ir.nodes.filter((node) => node.kind === "keyValueStore");
  if (requiredKeyValueStores.length > 0 && !target.deploymentId) diagnostics.push({
    code: "MISSING_KEY_VALUE_RUNTIME_DEPLOYMENT",
    message: `Target ${target.name} must select a deployment for its key-value adapters`,
  });
  const selectedKeyValueAdapterIds = ir.edges
    .filter((edge) =>
      edge.kind === "bindsKeyValueAdapter" && edge.from === target.deploymentId
    )
    .map((edge) => edge.to);
  const keyValueAdapters: RuntimeAssemblyManifest["keyValueAdapters"] = [];
  for (const store of requiredKeyValueStores.sort((left, right) => left.id.localeCompare(right.id))) {
    const matches = selectedKeyValueAdapterIds.flatMap((adapterId) => {
      const edge = ir.edges.find((candidate) =>
        candidate.kind === "adaptsKeyValueStore" &&
        candidate.from === adapterId && candidate.to === store.id
      );
      const adapter = edge ? nodeById(ir, adapterId, "keyValueAdapter") : undefined;
      return adapter ? [adapter] : [];
    });
    if (matches.length !== 1) {
      diagnostics.push({
        code: matches.length === 0
          ? "UNBOUND_RUNTIME_KEY_VALUE_STORE"
          : "MULTIPLE_RUNTIME_KEY_VALUE_ADAPTERS",
        message: `Deployment ${target.deploymentId ?? "<none>"} must bind exactly one adapter for ${store.id}`,
        targetId: store.id,
      });
      continue;
    }
    const adapter = matches[0]!;
    keyValueAdapters.push({
      id: adapter.id,
      name: adapter.name,
      storeId: store.id,
      storeName: store.name,
      protocol: adapter.protocol,
      urlConfigurationKey: adapter.urlConfigurationKey,
      prefix: adapter.prefix,
      namespaces: [...store.namespaces],
      durability: store.durability,
      operations: [...store.operations],
    });
  }
  const rateLimits: RuntimeAssemblyManifest["rateLimits"] = ir.nodes
    .filter((node) => node.kind === "rateLimit")
    .flatMap((limit) => {
      const targetEdge = ir.edges.find(
        (edge) => edge.kind === "limits" && edge.from === limit.id,
      );
      const storeEdge = ir.edges.find(
        (edge) => edge.kind === "usesKeyValueStore" && edge.from === limit.id,
      );
      const targetNode = targetEdge
        ? ir.nodes.find((node) => node.id === targetEdge.to)
        : undefined;
      if (!targetNode || !storeEdge ||
        !["query", "action", "job"].includes(targetNode.kind)) return [];
      return [{
        id: limit.id,
        name: limit.name,
        targetId: targetNode.id,
        targetName: targetNode.name,
        targetKind: targetNode.kind as "query" | "action" | "job",
        storeId: storeEdge.to,
        namespace: limit.namespace,
        key: limit.key,
        permits: limit.permits,
        windowSeconds: limit.windowSeconds,
        burst: limit.burst,
        unavailable: limit.unavailable,
      }];
    });
  const idempotencyPolicies: RuntimeAssemblyManifest["idempotencyPolicies"] = ir.nodes
    .filter((node) => node.kind === "idempotencyPolicy")
    .flatMap((policy) => {
      const targetEdge = ir.edges.find(
        (edge) => edge.kind === "governsIdempotency" && edge.from === policy.id,
      );
      const storeEdge = ir.edges.find(
        (edge) => edge.kind === "usesKeyValueStore" && edge.from === policy.id,
      );
      const targetNode = targetEdge
        ? ir.nodes.find((node) => node.id === targetEdge.to)
        : undefined;
      if (!targetNode || !storeEdge ||
        !["query", "action", "job"].includes(targetNode.kind)) return [];
      return [{
        id: policy.id,
        name: policy.name,
        targetId: targetNode.id,
        targetName: targetNode.name,
        targetKind: targetNode.kind as "query" | "action" | "job",
        storeId: storeEdge.to,
        namespace: policy.namespace,
        requirement: policy.requirement,
        retentionSeconds: policy.retentionSeconds,
      }];
    });
  const webhooks: RuntimeAssemblyManifest["webhooks"] = ir.nodes
    .filter((node) => node.kind === "webhook")
    .map((webhook) => {
      const replayStore = ir.edges.find(
        (edge) => edge.kind === "usesKeyValueStore" && edge.from === webhook.id,
      );
      return {
        id: webhook.id,
        name: webhook.name,
        direction: webhook.direction,
        events: ir.edges
          .filter((edge) => edge.kind === "webhookEvent" && edge.from === webhook.id)
          .flatMap((edge) => {
            const event = nodeById(ir, edge.to, "event");
            return event ? [event.name] : [];
          }),
        signing: webhook.signing,
        secretConfigurationKeys: [...webhook.secretConfigurationKeys],
        ...(webhook.endpointConfigurationKey
          ? { endpointConfigurationKey: webhook.endpointConfigurationKey }
          : {}),
        ...(webhook.retries === undefined ? {} : { retries: webhook.retries }),
        ...(webhook.backoff ? { backoff: webhook.backoff } : {}),
        ...(webhook.timeoutSeconds === undefined ? {} : { timeoutSeconds: webhook.timeoutSeconds }),
        ...(webhook.deadLetter === undefined ? {} : { deadLetter: webhook.deadLetter }),
        ...(webhook.replayWindowSeconds === undefined
          ? {}
          : { replayWindowSeconds: webhook.replayWindowSeconds }),
        ...(replayStore ? { replayStoreId: replayStore.to } : {}),
        ...(webhook.replayNamespace ? { replayNamespace: webhook.replayNamespace } : {}),
      };
    });
  const audits: RuntimeAssemblyManifest["audits"] = ir.nodes
    .filter((node) => node.kind === "audit")
    .map((audit) => ({
      id: audit.id,
      name: audit.name,
      mutations: ir.edges
        .filter((edge) => edge.kind === "audits" && edge.from === audit.id)
        .flatMap((edge) => {
          const mutation = nodeById(ir, edge.to, "mutation");
          return mutation ? [mutation.name] : [];
        }),
      actor: audit.actor,
      subjectInput: audit.subjectInput,
      retentionSeconds: audit.retentionSeconds,
      redactInputs: [...audit.redactInputs],
      captureInput: audit.captureInput,
      captureResult: audit.captureResult,
      unavailable: audit.unavailable,
    }));
  const requiredSearchIndexes = ir.nodes.filter((node) => node.kind === "searchIndex");
  if (requiredSearchIndexes.length > 0 && !target.deploymentId) diagnostics.push({
    code: "MISSING_SEARCH_RUNTIME_DEPLOYMENT",
    message: `Target ${target.name} must select a deployment for its search adapters`,
  });
  const selectedSearchAdapterIds = ir.edges
    .filter((edge) => edge.kind === "bindsSearchAdapter" && edge.from === target.deploymentId)
    .map((edge) => edge.to);
  const searchIndexes: RuntimeAssemblyManifest["searchIndexes"] = requiredSearchIndexes
    .flatMap((index) => {
      const matches = selectedSearchAdapterIds.flatMap((adapterId) => {
        const edge = ir.edges.find((candidate) =>
          candidate.kind === "adaptsSearchIndex" &&
          candidate.from === adapterId &&
          candidate.to === index.id
        );
        const adapter = edge ? nodeById(ir, adapterId, "searchAdapter") : undefined;
        return adapter ? [adapter] : [];
      });
      if (matches.length !== 1) {
        diagnostics.push({
          code: matches.length === 0
            ? "UNBOUND_RUNTIME_SEARCH_INDEX"
            : "MULTIPLE_RUNTIME_SEARCH_ADAPTERS",
          message: `Deployment ${target.deploymentId ?? "<none>"} must bind exactly one adapter for ${index.id}`,
          targetId: index.id,
        });
        return [];
      }
      const sourceEdge = ir.edges.find(
        (edge) => edge.kind === "indexesEntity" && edge.from === index.id,
      );
      const source = sourceEdge ? nodeById(ir, sourceEdge.to, "entity") : undefined;
      if (!source) return [];
      return [{
        id: index.id,
        name: index.name,
        sourceId: source.id,
        source: source.name,
        documentId: index.documentId,
        fields: index.fields.map((field) => ({
          name: field.name,
          type: field.type,
          capabilities: [...field.capabilities],
        })),
        refreshEvents: ir.edges
          .filter((edge) => edge.kind === "refreshesSearchIndex" && edge.from === index.id)
          .flatMap((edge) => {
            const event = nodeById(ir, edge.to, "event");
            return event ? [event.name] : [];
          }),
        consistency: index.consistency,
        adapter: {
          id: matches[0]!.id,
          name: matches[0]!.name,
          protocol: matches[0]!.protocol,
          urlConfigurationKey: matches[0]!.urlConfigurationKey,
          indexPrefix: matches[0]!.indexPrefix,
          authentication: matches[0]!.authentication,
          ...(matches[0]!.usernameConfigurationKey
            ? { usernameConfigurationKey: matches[0]!.usernameConfigurationKey }
            : {}),
          ...(matches[0]!.passwordConfigurationKey
            ? { passwordConfigurationKey: matches[0]!.passwordConfigurationKey }
            : {}),
        },
      }];
    });
  const requiredVectorIndexes = ir.nodes.filter((node) => node.kind === "vectorIndex");
  if (requiredVectorIndexes.length > 0 && !target.deploymentId) diagnostics.push({
    code: "MISSING_VECTOR_RUNTIME_DEPLOYMENT",
    message: `Target ${target.name} must select a deployment for vector providers`,
  });
  const selectedEmbeddingIds = ir.edges
    .filter((edge) => edge.kind === "bindsEmbeddingProvider" && edge.from === target.deploymentId)
    .map((edge) => edge.to);
  const selectedVectorAdapterIds = ir.edges
    .filter((edge) => edge.kind === "bindsVectorAdapter" && edge.from === target.deploymentId)
    .map((edge) => edge.to);
  const vectorIndexes: RuntimeAssemblyManifest["vectorIndexes"] = requiredVectorIndexes.flatMap((index) => {
    const embeddings = selectedEmbeddingIds.flatMap((id) => {
      const edge = ir.edges.find((candidate) => candidate.kind === "embedsVectorIndex" && candidate.from === id && candidate.to === index.id);
      const provider = edge ? nodeById(ir, id, "embeddingProvider") : undefined;
      return provider ? [provider] : [];
    });
    const adapters = selectedVectorAdapterIds.flatMap((id) => {
      const edge = ir.edges.find((candidate) => candidate.kind === "adaptsVectorIndex" && candidate.from === id && candidate.to === index.id);
      const adapter = edge ? nodeById(ir, id, "vectorAdapter") : undefined;
      return adapter ? [adapter] : [];
    });
    if (embeddings.length !== 1 || adapters.length !== 1) {
      diagnostics.push({
        code: "INVALID_RUNTIME_VECTOR_BINDING",
        message: `Deployment ${target.deploymentId ?? "<none>"} must bind exactly one embedding provider and vector adapter for ${index.id}`,
        targetId: index.id,
      });
      return [];
    }
    const sourceEdge = ir.edges.find((edge) => edge.kind === "indexesVectorEntity" && edge.from === index.id);
    const source = sourceEdge ? nodeById(ir, sourceEdge.to, "entity") : undefined;
    if (!source) return [];
    const embedding = embeddings[0]!;
    const adapter = adapters[0]!;
    return [{
      id: index.id, name: index.name, sourceId: source.id, source: source.name,
      documentId: index.documentId, inputFields: [...index.inputFields], dimensions: index.dimensions,
      metric: index.metric, metadataFields: [...index.metadataFields], consistency: index.consistency,
      refreshEvents: ir.edges
        .filter((edge) => edge.kind === "refreshesVectorIndex" && edge.from === index.id)
        .flatMap((edge) => { const event = nodeById(ir, edge.to, "event"); return event ? [event.name] : []; }),
      embedding: {
        id: embedding.id, name: embedding.name, protocol: embedding.protocol, model: embedding.model,
        dimensions: embedding.dimensions, authentication: embedding.authentication,
        ...(embedding.urlConfigurationKey ? { urlConfigurationKey: embedding.urlConfigurationKey } : {}),
        ...(embedding.apiKeyConfigurationKey ? { apiKeyConfigurationKey: embedding.apiKeyConfigurationKey } : {}),
      },
      adapter: {
        id: adapter.id, name: adapter.name, protocol: adapter.protocol,
        urlConfigurationKey: adapter.urlConfigurationKey, namespace: adapter.namespace,
        authentication: adapter.authentication,
        ...(adapter.apiKeyConfigurationKey ? { apiKeyConfigurationKey: adapter.apiKeyConfigurationKey } : {}),
      },
    }];
  });
  const schedules: NonNullable<RuntimeAssemblyManifest["schedules"]> = ir.nodes
    .filter((node) => node.kind === "schedule")
    .flatMap((schedule) => {
      const edge = ir.edges.find((candidate) => candidate.kind === "fires" && candidate.from === schedule.id);
      const workflow = edge ? nodeById(ir, edge.to, "workflow") : undefined;
      const jobs = workflow ? ir.edges
        .filter((candidate): candidate is Extract<Edge, { kind: "schedules" }> => candidate.kind === "schedules" && candidate.from === workflow.id)
        .sort((left, right) => left.order - right.order)
        .flatMap((candidate) => {
          const job = nodeById(ir, candidate.to, "job");
          return job ? [job.name] : [];
        }) : [];
      return edge && workflow ? [{
        id: schedule.id,
        name: schedule.name,
        timing: schedule.timing,
        expression: schedule.expression,
        timezone: schedule.timezone,
        missedRuns: schedule.missedRuns,
        overlap: schedule.overlap,
        workflowId: edge.to,
        jobs,
        failurePolicy: workflow.failurePolicy,
      }] : [];
    });
  let schedulerAdapter: RuntimeAssemblyManifest["schedulerAdapter"];
  if (schedules.length > 0) {
    if (!target.deploymentId) diagnostics.push({
      code: "MISSING_SCHEDULER_RUNTIME_DEPLOYMENT",
      message: `Target ${target.name} must select a deployment for its scheduler adapter`,
    });
    const selected = ir.edges
      .filter((edge) => edge.kind === "bindsSchedulerAdapter" && edge.from === target.deploymentId)
      .flatMap((edge) => {
        const adapter = nodeById(ir, edge.to, "schedulerAdapter");
        return adapter ? [adapter] : [];
      });
    if (selected.length !== 1) diagnostics.push({
      code: selected.length === 0
        ? "UNBOUND_RUNTIME_SCHEDULER"
        : "MULTIPLE_RUNTIME_SCHEDULER_ADAPTERS",
      message: `Deployment ${target.deploymentId ?? "<none>"} must bind exactly one scheduler adapter`,
    });
    const adapter = selected[0];
    if (adapter) schedulerAdapter = {
      id: adapter.id,
      name: adapter.name,
      protocol: adapter.protocol,
      connectionConfigurationKey: adapter.connectionConfigurationKey,
      pollIntervalMs: adapter.pollIntervalMs,
      leaseMs: adapter.leaseMs,
      batchSize: adapter.batchSize,
    };
  }

  if (diagnostics.length > 0) throw new RuntimeAssemblyError(diagnostics);
  if (!persistence) throw new Error("Runtime persistence validation failed");

  const configurationKeys = [...new Set([
    ...integrations.map((integration) => integration.configurationKey),
    ...blobAdapters.flatMap((adapter) => [
      adapter.endpointConfigurationKey,
      adapter.regionConfigurationKey,
      adapter.bucketConfigurationKey,
      adapter.accessKeyConfigurationKey,
      adapter.secretKeyConfigurationKey,
      adapter.directoryConfigurationKey,
    ].filter((key): key is string => Boolean(key))),
    ...cacheAdapters.map((adapter) => adapter.urlConfigurationKey),
    ...searchIndexes.flatMap((index) => [
      index.adapter.urlConfigurationKey,
      index.adapter.usernameConfigurationKey,
      index.adapter.passwordConfigurationKey,
    ].filter((key): key is string => Boolean(key))),
    ...vectorIndexes.flatMap((index) => [
      index.embedding.urlConfigurationKey,
      index.embedding.apiKeyConfigurationKey,
      index.adapter.urlConfigurationKey,
      index.adapter.apiKeyConfigurationKey,
    ].filter((key): key is string => Boolean(key))),
    ...keyValueAdapters.map((adapter) => adapter.urlConfigurationKey),
    ...(schedulerAdapter ? [schedulerAdapter.connectionConfigurationKey] : []),
    ...webhooks.flatMap((webhook) => [
      ...webhook.secretConfigurationKeys,
      ...(webhook.endpointConfigurationKey ? [webhook.endpointConfigurationKey] : []),
    ]),
  ])];
  const declaredConfigurations = new Map(
    ir.nodes
      .filter((node) => node.kind === "configuration")
      .map((configuration) => [configuration.environmentKey, configuration]),
  );
  const configurations = configurationKeys.map((environmentKey) => {
    const configuration = declaredConfigurations.get(environmentKey);
    if (configuration && configuration.environmentScopes.length > 0 && (
      !deployment || !configuration.environmentScopes.includes(deployment.environment)
    )) throw new RuntimeAssemblyError([{
      code: "CONFIGURATION_OUT_OF_SCOPE",
      message: `Configuration ${configuration.name} is not available in ${deployment?.environment ?? "an unbound environment"}`,
    }]);
    return configuration ?? {
      id: `configuration.legacy.${environmentKey.toLowerCase()}`,
      kind: "configuration" as const,
      name: environmentKey,
      environmentKey,
      valueKind: "string" as const,
      secret: false,
      required: true,
      defaultValue: undefined,
      environmentScopes: [],
    };
  }).map(({ id, name, environmentKey, valueKind, secret, required, defaultValue, environmentScopes }) => ({
    id, name, environmentKey, valueKind, secret, required, environmentScopes,
    ...(defaultValue === undefined ? {} : { defaultValue }),
  }));
  const matchingOutboxes = ir.nodes.filter(
    (node): node is Extract<Node, { kind: "outbox" }> =>
      node.kind === "outbox" &&
      (node as Extract<Node, { kind: "outbox" }>).persistenceId === persistence.id,
  );
  if (matchingOutboxes.length > 1) throw new RuntimeAssemblyError([{
    code: "AMBIGUOUS_RUNTIME_OUTBOX",
    message: `Persistence ${persistence.name} has multiple outbox declarations`,
  }]);
  const selectedOutbox = matchingOutboxes[0];
  const emittedEvents = ir.nodes.filter((node) => node.kind === "event" && ir.edges.some(
    (edge) => edge.kind === "emits" && edge.to === node.id,
  ));
  // An outbox with nothing left to carry is dropped like any other dangling reference.
  const outbox = selectedOutbox && emittedEvents.length > 0 ? {
    id: selectedOutbox.id,
    name: selectedOutbox.name,
    persistenceId: selectedOutbox.persistenceId,
    retries: selectedOutbox.retries,
    backoff: selectedOutbox.backoff,
    events: emittedEvents.map((event) => ({
      id: event.id,
      name: event.name,
      workflows: ir.edges.filter((edge) => edge.kind === "triggeredBy" && edge.to === event.id)
        .flatMap((edge) => { const node = nodeById(ir, edge.from, "workflow"); return node ? [node.name] : []; }),
      subscriptions: ir.edges.filter((edge) => edge.kind === "subscribes" && edge.to === event.id)
        .flatMap((edge) => { const node = nodeById(ir, edge.from, "subscription"); return node ? [node.name] : []; }),
      webhooks: ir.edges.filter((edge) => edge.kind === "webhookEvent" && edge.to === event.id)
        .flatMap((edge) => { const node = nodeById(ir, edge.from, "webhook"); return node ? [node.name] : []; }),
      searchIndexes: ir.edges.filter((edge) => edge.kind === "refreshesSearchIndex" && edge.to === event.id)
        .flatMap((edge) => { const node = nodeById(ir, edge.from, "searchIndex"); return node ? [node.name] : []; }),
    })),
  } : undefined;

  return runtimeAssemblyManifestSchema.parse({
    schemaVersion: 1,
    target: { name: target.name },
    persistence: {
      id: persistence.id,
      name: persistence.name,
      dialect: target.dialect,
      consistency: persistence.consistency,
      operations: requiredPersistenceOperations(ir),
    },
    ...(deployment
      ? {
          deployment: {
            id: deployment.id,
            name: deployment.name,
            environment: deployment.environment,
          },
        }
      : {}),
    integrations,
    blobAdapters,
    cacheAdapters,
    keyValueAdapters,
    ...(schedulerAdapter ? { schedulerAdapter } : {}),
    rateLimits,
    idempotencyPolicies,
    webhooks,
    audits,
    searchIndexes,
    vectorIndexes,
    ...(schedules.length > 0 ? { schedules } : {}),
    ...(outbox ? { outbox } : {}),
    featureFlags: ir.nodes.filter((node) => node.kind === "featureFlag").map((flag) => ({
      id: flag.id, name: flag.name, valueKind: flag.valueKind, defaultValue: flag.defaultValue,
      environments: flag.environments, rolloutPercentage: flag.rolloutPercentage,
      targeting: flag.targeting, whenUnavailable: flag.whenUnavailable,
    })),
    configurations,
    configurationKeys,
  });
}

export function parseRuntimeAssembly(input: unknown): RuntimeAssemblyManifest {
  return runtimeAssemblyManifestSchema.parse(input);
}

export function serializeRuntimeAssembly(
  manifest: RuntimeAssemblyManifest,
): string {
  return `${JSON.stringify(parseRuntimeAssembly(manifest), null, 2)}\n`;
}

export const adapterConformanceCheckResultSchema = z
  .object({
    kind: z.enum(["persistence", "integration", "scheduler", "transport"]),
    adapter: z.string().min(1),
    operation: z.string().min(1),
    status: z.enum(["passed", "failed"]),
    durationMs: z.number().nonnegative(),
    error: z.string().min(1).optional(),
  })
  .strict();

export const adapterConformanceReportSchema = z
  .object({
    schemaVersion: z.literal(1),
    target: z.string().min(1),
    passed: z.boolean(),
    checks: z.array(adapterConformanceCheckResultSchema),
  })
  .strict();

export type AdapterConformanceReport = z.infer<
  typeof adapterConformanceReportSchema
>;

export interface AdapterConformanceCheck {
  kind: "persistence" | "integration" | "scheduler" | "transport";
  adapter: string;
  operation: string;
  run: () => void | Promise<void>;
}

function conformanceErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.length > 0) return error.message;
  const message = String(error);
  return message.length > 0 ? message : "Unknown adapter conformance failure";
}

export async function runAdapterConformanceChecks(
  target: string,
  checks: readonly AdapterConformanceCheck[],
  diagnostics?: RuntimeDiagnosticObserver,
): Promise<AdapterConformanceReport> {
  const results: AdapterConformanceReport["checks"] = [];
  for (const check of checks) {
    const startedAt = performance.now();
    try {
      const run = async () => check.run();
      if (diagnostics) {
        await diagnostics.asyncSpan(
          {
            kind: "conformance",
            subject: `${check.adapter}.${check.operation}`,
            attributes: {
              target,
              adapterKind: check.kind,
              adapter: check.adapter,
              operation: check.operation,
            },
          },
          run,
        );
      } else {
        await run();
      }
      results.push({
        kind: check.kind,
        adapter: check.adapter,
        operation: check.operation,
        status: "passed",
        durationMs: performance.now() - startedAt,
      });
    } catch (error) {
      results.push({
        kind: check.kind,
        adapter: check.adapter,
        operation: check.operation,
        status: "failed",
        durationMs: performance.now() - startedAt,
        error: conformanceErrorMessage(error),
      });
    }
  }
  return adapterConformanceReportSchema.parse({
    schemaVersion: 1,
    target,
    passed: results.every((result) => result.status === "passed"),
    checks: results,
  });
}

export const runtimeHealthResultSchema = z
  .object({
    status: z.enum(["healthy", "degraded", "unhealthy"]),
    message: z.string().min(1).optional(),
  })
  .strict();

export type RuntimeHealthResult = z.infer<typeof runtimeHealthResultSchema>;

export const runtimeLifecyclePhaseSchema = z.enum([
  "idle",
  "starting",
  "running",
  "draining",
  "stopping",
  "stopped",
  "failed",
]);

export type RuntimeLifecyclePhase = z.infer<
  typeof runtimeLifecyclePhaseSchema
>;

export const runtimeReadinessReportSchema = z
  .object({
    schemaVersion: z.literal(1),
    target: z.string().min(1),
    phase: runtimeLifecyclePhaseSchema,
    ready: z.boolean(),
    checks: z.array(
      z
        .object({
          participant: z.string().min(1),
          status: z.enum(["healthy", "degraded", "unhealthy"]),
          durationMs: z.number().nonnegative(),
          message: z.string().min(1).optional(),
        })
        .strict(),
    ),
  })
  .strict();

export type RuntimeReadinessReport = z.infer<
  typeof runtimeReadinessReportSchema
>;

export interface RuntimeLifecycleAdapter {
  start(): void | Promise<void>;
  health(): RuntimeHealthResult | Promise<RuntimeHealthResult>;
  drain(): void | Promise<void>;
  stop(): void | Promise<void>;
}

export interface RuntimeLifecycleParticipant extends RuntimeLifecycleAdapter {
  name: string;
}

export function createRuntimeLifecycleParticipant(
  name: string,
  adapter: RuntimeLifecycleAdapter,
): RuntimeLifecycleParticipant {
  if (!name) throw new Error("Runtime lifecycle participant name is required");
  return {
    name,
    start: () => adapter.start(),
    health: () => adapter.health(),
    drain: () => adapter.drain(),
    stop: () => adapter.stop(),
  };
}

export interface RuntimeLifecycleFailure {
  stage: "start" | "health" | "drain" | "stop";
  participant: string;
  message: string;
}

export class RuntimeLifecycleError extends Error {
  constructor(
    public readonly failures: ReadonlyArray<RuntimeLifecycleFailure>,
  ) {
    super(
      failures
        .map(
          (failure) =>
            `${failure.stage}:${failure.participant}: ${failure.message}`,
        )
        .join("\n"),
    );
    this.name = "RuntimeLifecycleError";
  }
}

export interface RuntimeLifecycleController {
  readonly phase: RuntimeLifecyclePhase;
  start(): Promise<void>;
  readiness(): Promise<RuntimeReadinessReport>;
  drain(): Promise<void>;
  shutdown(): Promise<void>;
}

export * from "./scheduler.js";
function lifecycleFailure(
  stage: RuntimeLifecycleFailure["stage"],
  participant: string,
  error: unknown,
): RuntimeLifecycleFailure {
  return {
    stage,
    participant,
    message: conformanceErrorMessage(error),
  };
}

export function createRuntimeLifecycleController(
  target: string,
  participants: readonly RuntimeLifecycleParticipant[],
  diagnostics?: RuntimeDiagnosticObserver,
): RuntimeLifecycleController {
  if (target.length === 0) throw new Error("Runtime lifecycle target is required");
  const participantNames = new Set<string>();
  for (const participant of participants) {
    if (participant.name.length === 0) {
      throw new Error("Runtime lifecycle participant name is required");
    }
    if (participantNames.has(participant.name)) {
      throw new Error(`Duplicate runtime lifecycle participant: ${participant.name}`);
    }
    participantNames.add(participant.name);
  }

  let phase: RuntimeLifecyclePhase = "idle";
  let started: RuntimeLifecycleParticipant[] = [];
  let drained = false;
  const transition = (next: RuntimeLifecyclePhase): void => {
    const previous = phase;
    phase = next;
    diagnostics?.event({
      kind: "lifecycle",
      subject: "lifecycle.phase",
      status: next === "failed" ? "failed" : "succeeded",
      attributes: { target, from: previous, to: next },
    });
  };
  const lifecycleSpan = async (
    participant: RuntimeLifecycleParticipant,
    operation: "start" | "drain" | "stop",
  ): Promise<void> => {
    const work = async () => participant[operation]();
    if (!diagnostics) return work();
    return diagnostics.asyncSpan(
      {
        kind: "lifecycle",
        subject: `${participant.name}.${operation}`,
        attributes: { target, participant: participant.name, operation },
      },
      work,
    );
  };

  const drainStarted = async (): Promise<RuntimeLifecycleFailure[]> => {
    if (drained) return [];
    drained = true;
    const failures: RuntimeLifecycleFailure[] = [];
    for (const participant of [...started].reverse()) {
      try {
        await lifecycleSpan(participant, "drain");
      } catch (error) {
        failures.push(lifecycleFailure("drain", participant.name, error));
      }
    }
    return failures;
  };

  return {
    get phase() {
      return phase;
    },
    async start() {
      if (phase === "running") return;
      if (phase === "starting" || phase === "draining" || phase === "stopping") {
        throw new Error(`Cannot start runtime while phase is ${phase}`);
      }
      transition("starting");
      started = [];
      drained = false;
      for (const participant of participants) {
        try {
          await lifecycleSpan(participant, "start");
          started.push(participant);
        } catch (error) {
          const failures = [lifecycleFailure("start", participant.name, error)];
          for (const rollback of [...started].reverse()) {
            try {
              await lifecycleSpan(rollback, "stop");
            } catch (rollbackError) {
              failures.push(
                lifecycleFailure("stop", rollback.name, rollbackError),
              );
            }
          }
          started = [];
          transition("failed");
          throw new RuntimeLifecycleError(failures);
        }
      }
      transition("running");
    },
    async readiness() {
      if (phase !== "running") {
        return runtimeReadinessReportSchema.parse({
          schemaVersion: 1,
          target,
          phase,
          ready: false,
          checks: [],
        });
      }
      const checks: RuntimeReadinessReport["checks"] = [];
      for (const participant of started) {
        const startedAt = performance.now();
        try {
          const result = runtimeHealthResultSchema.parse(
            await participant.health(),
          );
          checks.push({
            participant: participant.name,
            status: result.status,
            durationMs: performance.now() - startedAt,
            ...(result.message ? { message: result.message } : {}),
          });
          diagnostics?.event({
            kind: "health",
            subject: participant.name,
            status: result.status,
            durationMs: performance.now() - startedAt,
            ...(result.message ? { message: result.message } : {}),
            attributes: { target, participant: participant.name },
          });
        } catch (error) {
          const message = conformanceErrorMessage(error);
          checks.push({
            participant: participant.name,
            status: "unhealthy",
            durationMs: performance.now() - startedAt,
            message,
          });
          diagnostics?.event({
            kind: "health",
            subject: participant.name,
            status: "unhealthy",
            durationMs: performance.now() - startedAt,
            message,
            attributes: { target, participant: participant.name },
          });
        }
      }
      return runtimeReadinessReportSchema.parse({
        schemaVersion: 1,
        target,
        phase,
        ready: checks.every((check) => check.status === "healthy"),
        checks,
      });
    },
    async drain() {
      if (phase === "idle" || phase === "stopped") return;
      if (phase !== "running" && phase !== "failed" && phase !== "draining") {
        throw new Error(`Cannot drain runtime while phase is ${phase}`);
      }
      transition("draining");
      const failures = await drainStarted();
      if (failures.length > 0) throw new RuntimeLifecycleError(failures);
    },
    async shutdown() {
      if (phase === "stopped") return;
      if (phase === "idle") {
        transition("stopped");
        return;
      }
      if (phase === "starting" || phase === "stopping") {
        throw new Error(`Cannot shut down runtime while phase is ${phase}`);
      }
      const failures = await drainStarted();
      transition("stopping");
      for (const participant of [...started].reverse()) {
        try {
          await lifecycleSpan(participant, "stop");
        } catch (error) {
          failures.push(lifecycleFailure("stop", participant.name, error));
        }
      }
      started = [];
      if (failures.length > 0) {
        transition("failed");
        throw new RuntimeLifecycleError(failures);
      }
      transition("stopped");
    },
  };
}

const diagnosticAttributeSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
]);

export const runtimeDiagnosticEventSchema = z
  .object({
    schemaVersion: z.literal(1),
    timestampMs: z.number().nonnegative(),
    target: z.string().min(1),
    kind: z.enum(["operation", "lifecycle", "health", "conformance"]),
    subject: z.string().min(1),
    status: z.enum([
      "started",
      "succeeded",
      "failed",
      "healthy",
      "degraded",
      "unhealthy",
    ]),
    correlationId: z.string().min(1),
    spanId: z.string().min(1),
    parentSpanId: z.string().min(1).optional(),
    durationMs: z.number().nonnegative().optional(),
    message: z.string().min(1).optional(),
    attributes: z.record(z.string(), diagnosticAttributeSchema).optional(),
  })
  .strict();

export type RuntimeDiagnosticEvent = z.infer<
  typeof runtimeDiagnosticEventSchema
>;

export interface RuntimeDiagnosticContext {
  correlationId: string;
  parentSpanId?: string;
}

export interface RuntimeDiagnosticEventInput {
  kind: RuntimeDiagnosticEvent["kind"];
  subject: string;
  status: RuntimeDiagnosticEvent["status"];
  durationMs?: number;
  message?: string;
  attributes?: Record<string, string | number | boolean>;
}

export interface RuntimeDiagnosticSpanInput {
  kind: RuntimeDiagnosticEvent["kind"];
  subject: string;
  attributes?: Record<string, string | number | boolean>;
}

export interface RuntimeDiagnosticSink {
  record(event: RuntimeDiagnosticEvent): void;
}

export interface RuntimeDiagnosticObserver {
  event(input: RuntimeDiagnosticEventInput): void;
  asyncSpan<TResult>(
    input: RuntimeDiagnosticSpanInput,
    work: () => Promise<TResult>,
  ): Promise<TResult>;
  syncSpan<TResult>(
    input: RuntimeDiagnosticSpanInput,
    work: () => TResult,
  ): TResult;
}

export interface RuntimeDiagnosticObserverOptions {
  context?: () => RuntimeDiagnosticContext | undefined;
  clock?: () => number;
  nextId?: () => string;
}

export function createRuntimeDiagnosticObserver(
  target: string,
  sink: RuntimeDiagnosticSink,
  options: RuntimeDiagnosticObserverOptions = {},
): RuntimeDiagnosticObserver {
  if (target.length === 0) throw new Error("Runtime diagnostic target is required");
  let sequence = 0;
  const clock = options.clock ?? (() => performance.now());
  const nextId = options.nextId ?? (() => `runtime-span-${++sequence}`);

  const record = (
    input: RuntimeDiagnosticEventInput,
    spanId: string,
    context: RuntimeDiagnosticContext,
  ): void => {
    const event = runtimeDiagnosticEventSchema.parse({
      schemaVersion: 1,
      timestampMs: clock(),
      target,
      ...input,
      correlationId: context.correlationId,
      spanId,
      ...(context.parentSpanId
        ? { parentSpanId: context.parentSpanId }
        : {}),
    });
    try {
      sink.record(event);
    } catch {
      // Diagnostics must not alter application or lifecycle behavior.
    }
  };
  const spanContext = (): {
    spanId: string;
    context: RuntimeDiagnosticContext;
  } => {
    const spanId = nextId();
    const active = options.context?.();
    return {
      spanId,
      context: active ?? { correlationId: spanId },
    };
  };

  return {
    event(input) {
      const { spanId, context } = spanContext();
      record(input, spanId, context);
    },
    async asyncSpan(input, work) {
      const { spanId, context } = spanContext();
      const startedAt = clock();
      record({ ...input, status: "started" }, spanId, context);
      try {
        const result = await work();
        record(
          {
            ...input,
            status: "succeeded",
            durationMs: clock() - startedAt,
          },
          spanId,
          context,
        );
        return result;
      } catch (error) {
        record(
          {
            ...input,
            status: "failed",
            durationMs: clock() - startedAt,
            message: conformanceErrorMessage(error),
          },
          spanId,
          context,
        );
        throw error;
      }
    },
    syncSpan(input, work) {
      const { spanId, context } = spanContext();
      const startedAt = clock();
      record({ ...input, status: "started" }, spanId, context);
      try {
        const result = work();
        record(
          {
            ...input,
            status: "succeeded",
            durationMs: clock() - startedAt,
          },
          spanId,
          context,
        );
        return result;
      } catch (error) {
        record(
          {
            ...input,
            status: "failed",
            durationMs: clock() - startedAt,
            message: conformanceErrorMessage(error),
          },
          spanId,
          context,
        );
        throw error;
      }
    },
  };
}

export interface RuntimeEntrypointContextRunner {
  run<TResult>(
    context: RuntimeDiagnosticContext | undefined,
    work: () => Promise<TResult>,
  ): Promise<TResult>;
}

export const directRuntimeEntrypointContextRunner: RuntimeEntrypointContextRunner = {
  run: (_context, work) => work(),
};

export type RuntimeInvocationKind = "query" | "action" | "job";

export interface RuntimeInvocationScope {
  kind: RuntimeInvocationKind;
  name: string;
}

export interface RuntimeCancellationSignal {
  readonly cancelled: boolean;
  readonly reason: unknown;
  subscribe(listener: (reason: unknown) => void): () => void;
}

export interface RuntimeCancellationSource {
  readonly signal: RuntimeCancellationSignal;
  cancel(reason?: unknown): void;
}

export function createRuntimeCancellationSource(): RuntimeCancellationSource {
  let cancelled = false;
  let reason: unknown;
  const listeners = new Set<(reason: unknown) => void>();
  const signal: RuntimeCancellationSignal = {
    get cancelled() {
      return cancelled;
    },
    get reason() {
      return reason;
    },
    subscribe(listener) {
      if (cancelled) {
        listener(reason);
        return () => undefined;
      }
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return {
    signal,
    cancel(nextReason = "Invocation cancelled") {
      if (cancelled) return;
      cancelled = true;
      reason = nextReason;
      try {
        for (const listener of listeners) {
          try {
            listener(reason);
          } catch {
            // Cancellation observers cannot prevent delivery to later observers or cleanup.
          }
        }
      } finally {
        listeners.clear();
      }
    },
  };
}

export interface RuntimeInvocationControl {
  deadlineAt?: number;
  cancellation?: RuntimeCancellationSignal;
  idempotencyKey?: string;
}

export type RuntimeOverloadBehavior = "reject" | "wait";
export type RuntimeIdempotencyRequirement = "disabled" | "optional" | "required";

export interface RuntimeInvocationPolicy {
  deadlineMs?: number;
  maxConcurrency?: number;
  overload?: RuntimeOverloadBehavior;
  idempotency?: RuntimeIdempotencyRequirement;
  idempotencyRetentionMs?: number;
}

export type RuntimeInvocationErrorCode =
  | "cancelled"
  | "deadline_exceeded"
  | "overloaded"
  | "idempotency_required";

export class RuntimeInvocationError extends Error {
  constructor(
    readonly code: RuntimeInvocationErrorCode,
    readonly scope: RuntimeInvocationScope,
    message: string,
    readonly reason?: unknown,
  ) {
    super(message);
    this.name = "RuntimeInvocationError";
  }
}

export interface RuntimeIdempotencyCoordinator {
  execute<TResult>(
    scope: RuntimeInvocationScope,
    key: string,
    work: () => Promise<TResult>,
    options?: { retentionMs?: number },
  ): Promise<TResult>;
}

export function createInMemoryRuntimeIdempotencyCoordinator(
  maximumEntries = 1_000,
): RuntimeIdempotencyCoordinator {
  if (!Number.isInteger(maximumEntries) || maximumEntries < 1) {
    throw new Error("Runtime idempotency maximumEntries must be a positive integer");
  }
  const entries = new Map<
    string,
    { pending: Promise<unknown>; settled: boolean }
  >();
  const prune = (): void => {
    while (entries.size > maximumEntries) {
      const settled = [...entries].find(([, entry]) => entry.settled);
      if (!settled) return;
      entries.delete(settled[0]);
    }
  };
  return {
    execute<TResult>(
      scope: RuntimeInvocationScope,
      key: string,
      work: () => Promise<TResult>,
    ): Promise<TResult> {
      const scopedKey = `${scope.kind}:${scope.name}:${key}`;
      const existing = entries.get(scopedKey);
      if (existing) return existing.pending as Promise<TResult>;
      const pending = Promise.resolve().then(work);
      const entry = { pending, settled: false };
      entries.set(scopedKey, entry);
      void pending.then(
        () => {
          if (entries.get(scopedKey) === entry) entry.settled = true;
          prune();
        },
        () => {
          if (entries.get(scopedKey) === entry) entries.delete(scopedKey);
          prune();
        },
      );
      prune();
      return pending;
    },
  };
}

export interface RuntimeConcurrencyCoordinator {
  execute<TResult>(
    scope: RuntimeInvocationScope,
    maximum: number,
    overload: RuntimeOverloadBehavior,
    control: RuntimeInvocationControl,
    work: () => Promise<TResult>,
  ): Promise<TResult>;
}

interface RuntimeConcurrencyWaiter {
  resolve(): void;
  reject(error: unknown): void;
  cleanup(): void;
}

export function createInMemoryRuntimeConcurrencyCoordinator(
  clock: () => number = Date.now,
): RuntimeConcurrencyCoordinator {
  const states = new Map<
    string,
    { active: number; waiting: RuntimeConcurrencyWaiter[] }
  >();
  return {
    async execute<TResult>(
      scope: RuntimeInvocationScope,
      maximum: number,
      overload: RuntimeOverloadBehavior,
      control: RuntimeInvocationControl,
      work: () => Promise<TResult>,
    ): Promise<TResult> {
      if (!Number.isInteger(maximum) || maximum < 1) {
        throw new Error("Runtime invocation maxConcurrency must be a positive integer");
      }
      const scopeKey = `${scope.kind}:${scope.name}`;
      const state = states.get(scopeKey) ?? { active: 0, waiting: [] };
      states.set(scopeKey, state);
      let acquiredFromQueue = false;
      if (state.active >= maximum) {
        if (overload === "reject") {
          throw new RuntimeInvocationError(
            "overloaded",
            scope,
            `Runtime entrypoint ${scopeKey} exceeded concurrency limit ${maximum}`,
          );
        }
        await new Promise<void>((resolve, reject) => {
          let timer: ReturnType<typeof setTimeout> | undefined;
          let unsubscribe: () => void = () => undefined;
          const waiter: RuntimeConcurrencyWaiter = {
            resolve,
            reject,
            cleanup() {
              if (timer !== undefined) clearTimeout(timer);
              unsubscribe();
            },
          };
          if (control.cancellation?.cancelled) {
            reject(
              new RuntimeInvocationError(
                "cancelled",
                scope,
                `Runtime entrypoint ${scopeKey} was cancelled`,
                control.cancellation.reason,
              ),
            );
            return;
          }
          if (control.deadlineAt !== undefined) {
            const remaining = control.deadlineAt - clock();
            if (remaining <= 0) {
              reject(
                new RuntimeInvocationError(
                  "deadline_exceeded",
                  scope,
                  `Runtime entrypoint ${scopeKey} exceeded its deadline`,
                ),
              );
              return;
            }
            timer = setTimeout(() => {
              const index = state.waiting.indexOf(waiter);
              if (index >= 0) state.waiting.splice(index, 1);
              waiter.cleanup();
              reject(
                new RuntimeInvocationError(
                  "deadline_exceeded",
                  scope,
                  `Runtime entrypoint ${scopeKey} exceeded its deadline`,
                ),
              );
            }, remaining);
          }
          unsubscribe = control.cancellation?.subscribe((reason: unknown) => {
            const index = state.waiting.indexOf(waiter);
            if (index >= 0) state.waiting.splice(index, 1);
            waiter.cleanup();
            reject(
              new RuntimeInvocationError(
                "cancelled",
                scope,
                `Runtime entrypoint ${scopeKey} was cancelled`,
                reason,
              ),
            );
          }) ?? unsubscribe;
          state.waiting.push(waiter);
        });
        acquiredFromQueue = true;
      }
      if (!acquiredFromQueue) state.active += 1;
      try {
        return await work();
      } finally {
        const next = state.waiting.shift();
        if (next) {
          next.cleanup();
          next.resolve();
        } else {
          state.active -= 1;
          if (state.active === 0) states.delete(scopeKey);
        }
      }
    },
  };
}

export interface RuntimeInvocationPolicyExecutor {
  execute<TResult>(
    scope: RuntimeInvocationScope,
    policy: RuntimeInvocationPolicy | undefined,
    control: RuntimeInvocationControl | undefined,
    work: () => Promise<TResult>,
  ): Promise<TResult>;
}

export interface RuntimeInvocationPolicyExecutorOptions {
  clock?: () => number;
  concurrency?: RuntimeConcurrencyCoordinator;
  idempotency?: RuntimeIdempotencyCoordinator;
}

export function createRuntimeInvocationPolicyExecutor(
  options: RuntimeInvocationPolicyExecutorOptions = {},
): RuntimeInvocationPolicyExecutor {
  const clock = options.clock ?? Date.now;
  const concurrency =
    options.concurrency ?? createInMemoryRuntimeConcurrencyCoordinator(clock);
  const idempotency =
    options.idempotency ?? createInMemoryRuntimeIdempotencyCoordinator();

  return {
    execute<TResult>(
      scope: RuntimeInvocationScope,
      policy: RuntimeInvocationPolicy = {},
      control: RuntimeInvocationControl = {},
      work: () => Promise<TResult>,
    ): Promise<TResult> {
      const scopeKey = `${scope.kind}:${scope.name}`;
      if (
        policy.deadlineMs !== undefined &&
        (!Number.isFinite(policy.deadlineMs) || policy.deadlineMs < 0)
      ) {
        throw new Error("Runtime invocation deadlineMs must be a non-negative finite number");
      }
      const configuredDeadline = policy.deadlineMs === undefined
        ? undefined
        : clock() + policy.deadlineMs;
      const deadlineAt = configuredDeadline === undefined
        ? control.deadlineAt
        : control.deadlineAt === undefined
          ? configuredDeadline
          : Math.min(configuredDeadline, control.deadlineAt);
      const effectiveControl: RuntimeInvocationControl = {
        ...control,
        ...(deadlineAt === undefined ? {} : { deadlineAt }),
      };
      const cancelledError = (reason: unknown) =>
        new RuntimeInvocationError(
          "cancelled",
          scope,
          `Runtime entrypoint ${scopeKey} was cancelled`,
          reason,
        );
      const deadlineError = () =>
        new RuntimeInvocationError(
          "deadline_exceeded",
          scope,
          `Runtime entrypoint ${scopeKey} exceeded its deadline`,
        );
      if (effectiveControl.cancellation?.cancelled) {
        return Promise.reject(cancelledError(effectiveControl.cancellation.reason));
      }
      if (deadlineAt !== undefined && deadlineAt <= clock()) {
        return Promise.reject(deadlineError());
      }
      const requirement = policy.idempotency ?? "disabled";
      if (requirement === "required" && !control.idempotencyKey) {
        return Promise.reject(
          new RuntimeInvocationError(
            "idempotency_required",
            scope,
            `Runtime entrypoint ${scopeKey} requires an idempotency key`,
          ),
        );
      }
      const run = () => {
        const invoke = () => work();
        return policy.maxConcurrency === undefined
          ? invoke()
          : concurrency.execute(
              scope,
              policy.maxConcurrency,
              policy.overload ?? "reject",
              effectiveControl,
              invoke,
            );
      };
      const pending = requirement !== "disabled" && control.idempotencyKey
        ? idempotency.execute(scope, control.idempotencyKey, run,
            policy.idempotencyRetentionMs === undefined
              ? undefined
              : { retentionMs: policy.idempotencyRetentionMs })
        : run();
      if (deadlineAt === undefined && !effectiveControl.cancellation) {
        return pending;
      }
      return new Promise<TResult>((resolve, reject) => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        let unsubscribe: () => void = () => undefined;
        const cleanup = () => {
          if (timer !== undefined) clearTimeout(timer);
          unsubscribe();
        };
        if (deadlineAt !== undefined) {
          timer = setTimeout(() => {
            cleanup();
            reject(deadlineError());
          }, Math.max(0, deadlineAt - clock()));
        }
        unsubscribe = effectiveControl.cancellation?.subscribe((reason: unknown) => {
          cleanup();
          reject(cancelledError(reason));
        }) ?? unsubscribe;
        void pending.then(
          (result: TResult) => {
            cleanup();
            resolve(result);
          },
          (error: unknown) => {
            cleanup();
            reject(error);
          },
        );
      });
    },
  };
}

export const runtimeTransportEntrypointSchema = z
  .object({
    kind: z.enum(["query", "action", "job"]),
    name: z.string().min(1),
    authenticated: z.boolean(),
  })
  .strict();

export const runtimeTransportManifestSchema = z
  .object({
    schemaVersion: z.literal(1),
    target: z.string().min(1),
    entrypoints: z.array(runtimeTransportEntrypointSchema),
  })
  .strict()
  .superRefine((manifest, context) => {
    const identities = new Set<string>();
    for (const entrypoint of manifest.entrypoints) {
      const identity = `${entrypoint.kind}:${entrypoint.name}`;
      if (identities.has(identity)) {
        context.addIssue({
          code: "custom",
          message: `Duplicate runtime transport entrypoint: ${identity}`,
        });
      }
      identities.add(identity);
    }
  });

export type RuntimeTransportManifest = z.infer<
  typeof runtimeTransportManifestSchema
>;

export function parseRuntimeTransportManifest(
  input: unknown,
): RuntimeTransportManifest {
  return runtimeTransportManifestSchema.parse(input);
}

export class RuntimeTransportDispatchError extends Error {
  readonly code = "unknown_entrypoint" as const;

  constructor(
    readonly kind: RuntimeInvocationKind,
    readonly entrypoint: string,
  ) {
    super(`Unknown runtime transport entrypoint: ${kind}.${entrypoint}`);
    this.name = "RuntimeTransportDispatchError";
  }
}

export type RuntimeJsonSchema =
  | { type: "unknown" }
  | { type: "null" }
  | { type: "string" }
  | { type: "string"; format: "date" | "date-time" }
  | { type: "string"; enum: readonly string[] }
  | { type: "number"; enum?: readonly number[] }
  | { type: "integer"; enum?: readonly number[] }
  | { type: "boolean"; enum?: readonly boolean[] }
  | { type: "array"; items: RuntimeJsonSchema }
  | {
      type: "object";
      properties: Readonly<Record<string, RuntimeJsonSchema>>;
      required: readonly string[];
      additionalProperties: boolean;
    }
  | { anyOf: readonly RuntimeJsonSchema[] }
  | { $ref: string };

export interface RuntimeEntrypointCodec {
  kind: RuntimeInvocationKind;
  name: string;
  authenticated: boolean;
  input: RuntimeJsonSchema;
  principal?: RuntimeJsonSchema | undefined;
  result?: RuntimeJsonSchema | undefined;
}

export interface RuntimeCodecDocument {
  schemaVersion: 1;
  target: string;
  definitions: Readonly<Record<string, RuntimeJsonSchema>>;
  entrypoints: readonly RuntimeEntrypointCodec[];
}

export const runtimeJsonSchemaSchema: z.ZodType<RuntimeJsonSchema> = z.lazy(() =>
  z.union([
    z.object({ type: z.literal("unknown") }).strict(),
    z.object({ type: z.literal("null") }).strict(),
    z.object({ type: z.literal("string") }).strict(),
    z.object({ type: z.literal("string"), format: z.enum(["date", "date-time"]) }).strict(),
    z.object({ type: z.literal("string"), enum: z.array(z.string()).min(1) }).strict(),
    z.object({ type: z.literal("number") }).strict(),
    z.object({ type: z.literal("number"), enum: z.array(z.number()).min(1) }).strict(),
    z.object({ type: z.literal("integer") }).strict(),
    z.object({ type: z.literal("integer"), enum: z.array(z.number().int().safe()).min(1) }).strict(),
    z.object({ type: z.literal("boolean") }).strict(),
    z.object({ type: z.literal("boolean"), enum: z.array(z.boolean()).min(1) }).strict(),
    z.object({ type: z.literal("array"), items: runtimeJsonSchemaSchema }).strict(),
    z.object({
      type: z.literal("object"),
      properties: z.record(z.string(), runtimeJsonSchemaSchema),
      required: z.array(z.string()),
      additionalProperties: z.boolean(),
    }).strict(),
    z.object({ anyOf: z.array(runtimeJsonSchemaSchema).min(1) }).strict(),
    z.object({
      $ref: z.string().regex(/^#\/\$defs\//).refine((reference) => {
        try {
          decodeURIComponent(reference);
          return true;
        } catch {
          return false;
        }
      }, "Runtime JSON reference must use valid percent encoding"),
    }).strict(),
  ]),
);

export const runtimeCodecDocumentSchema = z.object({
  schemaVersion: z.literal(1),
  target: z.string().min(1),
  definitions: z.record(z.string(), runtimeJsonSchemaSchema),
  entrypoints: z.array(z.object({
    kind: z.enum(["query", "action", "job"]),
    name: z.string().min(1),
    authenticated: z.boolean(),
    input: runtimeJsonSchemaSchema,
    principal: runtimeJsonSchemaSchema.optional(),
    result: runtimeJsonSchemaSchema.optional(),
  }).strict()),
}).strict().superRefine((document, context) => {
  const entrypoints = new Set<string>();
  for (const entrypoint of document.entrypoints) {
    const identity = `${entrypoint.kind}:${entrypoint.name}`;
    if (entrypoints.has(identity)) {
      context.addIssue({
        code: "custom",
        message: `Duplicate runtime codec entrypoint: ${identity}`,
      });
    }
    entrypoints.add(identity);
    if (entrypoint.authenticated && !entrypoint.principal) {
      context.addIssue({
        code: "custom",
        message: `Authenticated runtime codec entrypoint requires a principal schema: ${identity}`,
      });
    }
  }
});

export function parseRuntimeCodecDocument(input: unknown): RuntimeCodecDocument {
  const clone = runtimeCodecSafeClone(input);
  if (clone === unsafeRuntimeCodecClone) {
    throw new TypeError("Runtime codec document must contain only plain data properties");
  }
  return runtimeCodecDocumentSchema.parse(clone);
}

export function serializeRuntimeCodecDocument(
  document: RuntimeCodecDocument,
): string {
  return `${JSON.stringify(parseRuntimeCodecDocument(document), null, 2)}\n`;
}

export interface RuntimeCodecIssue {
  path: string;
  code:
    | "type"
    | "required"
    | "additional_property"
    | "reference"
    | "union"
    | "format"
    | "depth";
  expected: string;
}

export type RuntimeCodecErrorCode =
  | "invalid_input"
  | "invalid_principal"
  | "invalid_result";

export class RuntimeCodecError extends Error {
  constructor(
    readonly code: RuntimeCodecErrorCode,
    readonly kind: RuntimeInvocationKind,
    readonly entrypoint: string,
    readonly issues: readonly RuntimeCodecIssue[],
  ) {
    super(
      `Runtime ${kind}.${entrypoint} ${code.replace("invalid_", "")} failed validation`,
    );
    this.name = "RuntimeCodecError";
  }
}

function codecPath(parent: string, property: string | number): string {
  const escaped = String(property).replaceAll("~", "~0").replaceAll("/", "~1");
  return `${parent}/${escaped}`;
}

const unsafeRuntimeCodecClone = Symbol("unsafe-runtime-codec-clone");

function runtimeCodecIsDataOnly(value: unknown): boolean {
  const pending: unknown[] = [value];
  const seen = new Set<object>();
  while (pending.length > 0) {
    const current = pending.pop();
    if (current === null || typeof current === "string" || typeof current === "boolean") continue;
    if (typeof current === "number") {
      if (!Number.isFinite(current)) return false;
      continue;
    }
    if (typeof current !== "object") return false;
    if (seen.has(current)) continue;
    seen.add(current);
    try {
      const prototype = Object.getPrototypeOf(current);
      const array = Array.isArray(current);
      if (array ? prototype !== Array.prototype : prototype !== Object.prototype && prototype !== null) {
        return false;
      }
      const keys = Reflect.ownKeys(current);
      if (keys.some((key) => typeof key !== "string")) return false;
      if (array) {
        const length = Object.getOwnPropertyDescriptor(current, "length")!.value as number;
        if (keys.length !== length + 1) return false;
        for (let index = 0; index < length; index += 1) {
          if (!keys.includes(String(index))) return false;
        }
      }
      for (const key of keys) {
        const descriptor = Object.getOwnPropertyDescriptor(current, key);
        if (!descriptor || !("value" in descriptor) ||
          (!(array && key === "length") && !descriptor.enumerable)) return false;
        pending.push(descriptor.value);
      }
    } catch {
      return false;
    }
  }
  return true;
}

function runtimeCodecSafeClone(value: unknown): unknown | typeof unsafeRuntimeCodecClone {
  if (typeof value !== "object" || value === null) return value;
  if (!runtimeCodecIsDataOnly(value)) return unsafeRuntimeCodecClone;
  try {
    // structuredClone rejects Proxy instances without invoking their get/ownKeys
    // traps. The descriptor preflight above prevents it from evaluating accessors
    // on otherwise plain objects before this proxy check.
    const clone = structuredClone(value);
    // Descriptor preflight rejects toJSON/functions, so this is a side-effect-free
    // cycle check. Repeated acyclic references remain valid JSON serializations.
    JSON.stringify(clone);
    return clone;
  } catch {
    return unsafeRuntimeCodecClone;
  }
}

export function validateRuntimeJsonValue(
  schema: RuntimeJsonSchema,
  value: unknown,
  definitions: Readonly<Record<string, RuntimeJsonSchema>> = {},
): readonly RuntimeCodecIssue[] {
  const clonedSchema = runtimeCodecSafeClone(schema);
  const clonedDefinitions = runtimeCodecSafeClone(definitions);
  const clonedValue = runtimeCodecSafeClone(value);
  if (clonedSchema === unsafeRuntimeCodecClone ||
    clonedDefinitions === unsafeRuntimeCodecClone ||
    clonedValue === unsafeRuntimeCodecClone) {
    return [{
      path: "",
      code: "type",
      expected: "plain data-only runtime JSON schema and value",
    }];
  }
  const parsedSchema = runtimeJsonSchemaSchema.safeParse(clonedSchema);
  const parsedDefinitions = z.record(z.string(), runtimeJsonSchemaSchema).safeParse(clonedDefinitions);
  const invalidSchema: RuntimeCodecIssue[] = [{
    path: "",
    code: "type",
    expected: "valid runtime JSON schema and definitions",
  }];
  if (!parsedDefinitions.success) return invalidSchema;
  let trustedSchema: RuntimeJsonSchema;
  if (parsedSchema.success) {
    trustedSchema = parsedSchema.data;
  } else {
    if (clonedSchema === null || typeof clonedSchema !== "object") return invalidSchema;
    const keys = Reflect.ownKeys(clonedSchema);
    if (keys.length !== 1 || keys[0] !== "$ref") return invalidSchema;
    const reference = Object.getOwnPropertyDescriptor(clonedSchema, "$ref")?.value;
    if (typeof reference !== "string") return invalidSchema;
    trustedSchema = { $ref: reference };
  }
  const trustedDefinitions = parsedDefinitions.data;
  const visit = (
    current: RuntimeJsonSchema,
    candidate: unknown,
    path: string,
    depth: number,
  ): RuntimeCodecIssue[] => {
    if (depth > 100) {
      return [{ path, code: "depth", expected: "JSON nesting depth at most 100" }];
    }
    if ("$ref" in current) {
      const prefix = "#/$defs/";
      let name: string | undefined;
      if (current.$ref.startsWith(prefix)) {
        try {
          name = decodeURIComponent(current.$ref.slice(prefix.length));
        } catch {
          name = undefined;
        }
      }
      const target = name !== undefined && Object.hasOwn(trustedDefinitions, name)
        ? trustedDefinitions[name]
        : undefined;
      return target
        ? visit(target, candidate, path, depth + 1)
        : [{ path, code: "reference", expected: current.$ref }];
    }
    if ("anyOf" in current) {
      const matches = current.anyOf.some(
        (member) => visit(member, candidate, path, depth + 1).length === 0,
      );
      return matches
        ? []
        : [{ path, code: "union", expected: "a value matching one union member" }];
    }
    if (current.type === "unknown") {
      return candidate === null || typeof candidate === "string" ||
        typeof candidate === "boolean" ||
        typeof candidate === "number" && Number.isFinite(candidate) ||
        typeof candidate === "object" && candidate !== null
        ? []
        : [{ path, code: "type", expected: "JSON value" }];
    }
    if (current.type === "null") {
      return candidate === null
        ? []
        : [{ path, code: "type", expected: "null" }];
    }
    if (current.type === "string") {
      if (typeof candidate !== "string") return [{ path, code: "type", expected: "string" }];
      if ("enum" in current) return current.enum.includes(candidate)
        ? []
        : [{ path, code: "type", expected: `one of ${current.enum.join(", ")}` }];
      if (!("format" in current)) return [];
      if (current.format === "date") {
        const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(candidate);
        const parsed = match && new Date(`${candidate}T00:00:00.000Z`);
        const valid = parsed && !Number.isNaN(parsed.getTime()) &&
          parsed.toISOString().slice(0, 10) === candidate;
        return valid ? [] : [{ path, code: "format", expected: "ISO 8601 calendar date (YYYY-MM-DD)" }];
      }
      const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(?:Z|[+-](\d{2}):(\d{2}))$/.exec(candidate);
      const [, year, month, day, hour, minute, second, offsetHour, offsetMinute] = match ?? [];
      const calendarText = `${year}-${month}-${day}`;
      const calendar = match && new Date(`${calendarText}T00:00:00.000Z`);
      const valid = Boolean(match && calendar && !Number.isNaN(calendar.getTime()) &&
        calendar.toISOString().slice(0, 10) === calendarText &&
        Number(hour) <= 23 && Number(minute) <= 59 && Number(second) <= 59 &&
        (offsetHour === undefined || Number(offsetHour) <= 23 && Number(offsetMinute) <= 59) &&
        !Number.isNaN(Date.parse(candidate)));
      return valid ? [] : [{ path, code: "format", expected: "RFC 3339 date-time with timezone" }];
    }
    if (current.type === "number") {
      return typeof candidate === "number" && Number.isFinite(candidate) &&
        (!("enum" in current) || current.enum.includes(candidate))
        ? []
        : [{ path, code: "type", expected: "enum" in current ? `one of ${current.enum.join(", ")}` : "finite number" }];
    }
    if (current.type === "integer") {
      return typeof candidate === "number" && Number.isSafeInteger(candidate) &&
        (!("enum" in current) || current.enum.includes(candidate))
        ? []
        : [{ path, code: "type", expected: "enum" in current ? `one of ${current.enum.join(", ")}` : "safe integer" }];
    }
    if (current.type === "boolean") {
      return typeof candidate === "boolean" &&
        (!("enum" in current) || current.enum.includes(candidate))
        ? []
        : [{ path, code: "type", expected: "enum" in current ? `one of ${current.enum.join(", ")}` : "boolean" }];
    }
    if (current.type === "array") {
      if (!Array.isArray(candidate)) {
        return [{ path, code: "type", expected: "array" }];
      }
      return candidate.flatMap((item, index) =>
        visit(current.items, item, codecPath(path, index), depth + 1),
      );
    }
    if (typeof candidate !== "object" || candidate === null || Array.isArray(candidate)) {
      return [{ path, code: "type", expected: "object" }];
    }
    const object = candidate as Record<string, unknown>;
    const issues: RuntimeCodecIssue[] = [];
    for (const property of current.required) {
      if (!Object.hasOwn(object, property)) {
        issues.push({
          path: codecPath(path, property),
          code: "required",
          expected: "required property",
        });
      }
    }
    for (const [property, propertyValue] of Object.entries(object)) {
      const propertySchema = Object.hasOwn(current.properties, property)
        ? current.properties[property]
        : undefined;
      if (!propertySchema) {
        if (!current.additionalProperties) {
          issues.push({
            path: codecPath(path, property),
            code: "additional_property",
            expected: "declared property",
          });
        }
        continue;
      }
      issues.push(
        ...visit(
          propertySchema,
          propertyValue,
          codecPath(path, property),
          depth + 1,
        ),
      );
    }
    return issues;
  };
  return visit(trustedSchema, clonedValue, "", 0);
}

export function assertRuntimeJsonValue(
  schema: RuntimeJsonSchema,
  value: unknown,
  document: RuntimeCodecDocument,
  error: {
    code: RuntimeCodecErrorCode;
    kind: RuntimeInvocationKind;
    entrypoint: string;
  },
): void {
  const issues = validateRuntimeJsonValue(schema, value, document.definitions);
  if (issues.length > 0) {
    throw new RuntimeCodecError(error.code, error.kind, error.entrypoint, issues);
  }
}

export type RuntimeContractCompatibility = "additive" | "breaking";
export type RuntimeContractPolicy =
  | "allow-breaking"
  | "backward-compatible"
  | "exact";

export interface RuntimeContractChange {
  path: string;
  kind:
    | "entrypoint_added"
    | "entrypoint_removed"
    | "authentication_changed"
    | "property_added"
    | "property_removed"
    | "property_requirement_changed"
    | "type_changed"
    | "union_changed"
    | "additional_properties_changed"
    | "result_added"
    | "result_removed";
  compatibility: RuntimeContractCompatibility;
  message: string;
}

export interface RuntimeContractReport {
  schemaVersion: 1;
  baselineTarget: string;
  currentTarget: string;
  policy: RuntimeContractPolicy;
  passed: boolean;
  changes: readonly RuntimeContractChange[];
}

export class RuntimeContractCompatibilityError extends Error {
  constructor(readonly report: RuntimeContractReport) {
    super(
      report.changes
        .filter((change) =>
          report.policy === "exact" || change.compatibility === "breaking"
        )
        .map((change) => `${change.compatibility.toUpperCase()} ${change.path}: ${change.message}`)
        .join("\n") || "Runtime contract compatibility policy failed",
    );
    this.name = "RuntimeContractCompatibilityError";
  }
}

type RuntimeContractVariance = "input" | "output";

function schemaIdentity(schema: RuntimeJsonSchema): string {
  if ("$ref" in schema) return schema.$ref;
  if ("anyOf" in schema) return "union";
  return schema.type;
}

function runtimeSchemaContainsReference(schema: RuntimeJsonSchema): boolean {
  if ("$ref" in schema) return true;
  if ("anyOf" in schema) return schema.anyOf.some(runtimeSchemaContainsReference);
  if (schema.type === "array") return runtimeSchemaContainsReference(schema.items);
  if (schema.type === "object") {
    return Object.values(schema.properties).some(runtimeSchemaContainsReference);
  }
  return false;
}

function resolveRuntimeSchema(
  schema: RuntimeJsonSchema,
  document: RuntimeCodecDocument,
): RuntimeJsonSchema {
  if (!("$ref" in schema)) return schema;
  let name: string;
  try {
    name = decodeURIComponent(schema.$ref.slice("#/$defs/".length));
  } catch {
    return schema;
  }
  return Object.hasOwn(document.definitions, name)
    ? document.definitions[name] ?? schema
    : schema;
}

function isRuntimeTypedSchema(
  schema: RuntimeJsonSchema,
): schema is Exclude<RuntimeJsonSchema, { anyOf: readonly RuntimeJsonSchema[] } | { $ref: string }> {
  return "type" in schema;
}

function isRuntimeObjectSchema(
  schema: RuntimeJsonSchema,
): schema is Extract<RuntimeJsonSchema, { type: "object" }> {
  return isRuntimeTypedSchema(schema) && schema.type === "object";
}

function isRuntimeArraySchema(
  schema: RuntimeJsonSchema,
): schema is Extract<RuntimeJsonSchema, { type: "array" }> {
  return isRuntimeTypedSchema(schema) && schema.type === "array";
}

function schemaAccepts(
  accepting: RuntimeJsonSchema,
  offered: RuntimeJsonSchema,
  acceptingDocument: RuntimeCodecDocument,
  offeredDocument: RuntimeCodecDocument,
  visited = new Set<string>(),
): boolean {
  if (
    JSON.stringify(accepting) === JSON.stringify(offered) &&
    !runtimeSchemaContainsReference(accepting) &&
    !runtimeSchemaContainsReference(offered)
  ) return true;
  const pair = "$ref" in accepting || "$ref" in offered
    ? `${schemaIdentity(accepting)}<=${schemaIdentity(offered)}`
    : undefined;
  if (pair && visited.has(pair)) return true;
  const nextVisited = pair ? new Set(visited).add(pair) : new Set(visited);
  const resolvedAccepting = resolveRuntimeSchema(accepting, acceptingDocument);
  const resolvedOffered = resolveRuntimeSchema(offered, offeredDocument);
  if (resolvedAccepting !== accepting || resolvedOffered !== offered) {
    return schemaAccepts(
      resolvedAccepting,
      resolvedOffered,
      acceptingDocument,
      offeredDocument,
      nextVisited,
    );
  }
  if ("anyOf" in offered) {
    return offered.anyOf.every((member) =>
      schemaAccepts(
        accepting,
        member,
        acceptingDocument,
        offeredDocument,
        nextVisited,
      )
    );
  }
  if ("anyOf" in accepting) {
    return accepting.anyOf.some((member) =>
      schemaAccepts(
        member,
        offered,
        acceptingDocument,
        offeredDocument,
        nextVisited,
      )
    );
  }
  if (!isRuntimeTypedSchema(resolvedAccepting) || !isRuntimeTypedSchema(resolvedOffered)) {
    return false;
  }
  if (resolvedAccepting.type === "unknown") return true;
  if (resolvedOffered.type === "unknown") return false;
  const numericWidening = resolvedAccepting.type === "number" && resolvedOffered.type === "integer";
  if (!numericWidening && resolvedAccepting.type !== resolvedOffered.type) return false;
  if (["string", "number", "integer", "boolean"].includes(resolvedAccepting.type) &&
    ["string", "number", "integer", "boolean"].includes(resolvedOffered.type)) {
    const acceptingScalar = resolvedAccepting as Extract<RuntimeJsonSchema, { type: "string" | "number" | "integer" | "boolean" }>;
    const offeredScalar = resolvedOffered as Extract<RuntimeJsonSchema, { type: "string" | "number" | "integer" | "boolean" }>;
    if (acceptingScalar.type === "string" && offeredScalar.type === "string" &&
      "format" in acceptingScalar &&
      (!("format" in offeredScalar) || acceptingScalar.format !== offeredScalar.format)) return false;
    if ("enum" in acceptingScalar && acceptingScalar.enum !== undefined) {
      if (!("enum" in offeredScalar) || offeredScalar.enum === undefined) return false;
      if (!offeredScalar.enum.every((value) =>
        (acceptingScalar.enum as readonly unknown[]).some((candidate) => Object.is(candidate, value)))) return false;
    }
    return true;
  }
  if (isRuntimeArraySchema(resolvedAccepting) && isRuntimeArraySchema(resolvedOffered)) {
    return schemaAccepts(
      resolvedAccepting.items,
      resolvedOffered.items,
      acceptingDocument,
      offeredDocument,
      nextVisited,
    );
  }
  if (!isRuntimeObjectSchema(resolvedAccepting) || !isRuntimeObjectSchema(resolvedOffered)) {
    return true;
  }
  const acceptingRequired = new Set(resolvedAccepting.required);
  const offeredRequired = new Set(resolvedOffered.required);
  if ([...acceptingRequired].some((name) => !offeredRequired.has(name))) return false;
  for (const [name, offeredProperty] of Object.entries(resolvedOffered.properties)) {
    const acceptingProperty = resolvedAccepting.properties[name];
    if (!acceptingProperty) {
      if (!resolvedAccepting.additionalProperties) return false;
      continue;
    }
    if (!schemaAccepts(
      acceptingProperty,
      offeredProperty,
      acceptingDocument,
      offeredDocument,
      nextVisited,
    )) return false;
  }
  if (resolvedOffered.additionalProperties && !resolvedAccepting.additionalProperties) {
    return false;
  }
  return true;
}

function pushSchemaChange(
  changes: RuntimeContractChange[],
  path: string,
  kind: RuntimeContractChange["kind"],
  compatibility: RuntimeContractCompatibility,
  message: string,
): void {
  changes.push({ path, kind, compatibility, message });
}

function diffRuntimeSchema(
  before: RuntimeJsonSchema,
  after: RuntimeJsonSchema,
  beforeDocument: RuntimeCodecDocument,
  afterDocument: RuntimeCodecDocument,
  variance: RuntimeContractVariance,
  path: string,
  changes: RuntimeContractChange[],
  visited = new Set<string>(),
): void {
  if (
    JSON.stringify(before) === JSON.stringify(after) &&
    !runtimeSchemaContainsReference(before) &&
    !runtimeSchemaContainsReference(after)
  ) return;
  const pair = "$ref" in before || "$ref" in after
    ? `${schemaIdentity(before)}->${schemaIdentity(after)}:${variance}`
    : undefined;
  if (pair && visited.has(pair)) return;
  const nextVisited = pair ? new Set(visited).add(pair) : new Set(visited);
  const resolvedBefore = resolveRuntimeSchema(before, beforeDocument);
  const resolvedAfter = resolveRuntimeSchema(after, afterDocument);
  if (resolvedBefore !== before || resolvedAfter !== after) {
    diffRuntimeSchema(
      resolvedBefore,
      resolvedAfter,
      beforeDocument,
      afterDocument,
      variance,
      path,
      changes,
      nextVisited,
    );
    return;
  }
  if (
    isRuntimeObjectSchema(resolvedBefore) &&
    isRuntimeObjectSchema(resolvedAfter)
  ) {
    const beforeRequired = new Set(resolvedBefore.required);
    const afterRequired = new Set(resolvedAfter.required);
    const names = new Set([
      ...Object.keys(resolvedBefore.properties),
      ...Object.keys(resolvedAfter.properties),
    ]);
    for (const name of [...names].sort()) {
      const beforeProperty = resolvedBefore.properties[name];
      const afterProperty = resolvedAfter.properties[name];
      const propertyPath = `${path}/properties/${name}`;
      if (!beforeProperty && afterProperty) {
        const compatibility = variance === "input" && afterRequired.has(name)
          ? "breaking"
          : "additive";
        pushSchemaChange(
          changes,
          propertyPath,
          "property_added",
          compatibility,
          `${afterRequired.has(name) ? "Required" : "Optional"} ${variance} property added`,
        );
        continue;
      }
      if (beforeProperty && !afterProperty) {
        const compatibility = variance === "input" || beforeRequired.has(name)
          ? "breaking"
          : "additive";
        pushSchemaChange(
          changes,
          propertyPath,
          "property_removed",
          compatibility,
          `${beforeRequired.has(name) ? "Required" : "Optional"} ${variance} property removed`,
        );
        continue;
      }
      if (!beforeProperty || !afterProperty) continue;
      if (beforeRequired.has(name) !== afterRequired.has(name)) {
        const becameRequired = afterRequired.has(name);
        const compatibility = variance === "input"
          ? becameRequired ? "breaking" : "additive"
          : becameRequired ? "additive" : "breaking";
        pushSchemaChange(
          changes,
          propertyPath,
          "property_requirement_changed",
          compatibility,
          `${variance} property became ${becameRequired ? "required" : "optional"}`,
        );
      }
      diffRuntimeSchema(
        beforeProperty,
        afterProperty,
        beforeDocument,
        afterDocument,
        variance,
        propertyPath,
        changes,
        nextVisited,
      );
    }
    if (resolvedBefore.additionalProperties !== resolvedAfter.additionalProperties) {
      const widened = !resolvedBefore.additionalProperties && resolvedAfter.additionalProperties;
      const compatibility = variance === "input"
        ? widened ? "additive" : "breaking"
        : widened ? "breaking" : "additive";
      pushSchemaChange(
        changes,
        `${path}/additionalProperties`,
        "additional_properties_changed",
        compatibility,
        `${variance} additional properties became ${resolvedAfter.additionalProperties ? "allowed" : "forbidden"}`,
      );
    }
    return;
  }
  if (
    isRuntimeArraySchema(resolvedBefore) &&
    isRuntimeArraySchema(resolvedAfter)
  ) {
    diffRuntimeSchema(
      resolvedBefore.items,
      resolvedAfter.items,
      beforeDocument,
      afterDocument,
      variance,
      `${path}/items`,
      changes,
      nextVisited,
    );
    return;
  }
  const afterAcceptsBefore = schemaAccepts(
    after,
    before,
    afterDocument,
    beforeDocument,
  );
  const beforeAcceptsAfter = schemaAccepts(
    before,
    after,
    beforeDocument,
    afterDocument,
  );
  if (afterAcceptsBefore && beforeAcceptsAfter) return;
  const compatible = variance === "input"
    ? afterAcceptsBefore
    : beforeAcceptsAfter;
  const union = "anyOf" in resolvedBefore || "anyOf" in resolvedAfter;
  pushSchemaChange(
    changes,
    path,
    union ? "union_changed" : "type_changed",
    compatible ? "additive" : "breaking",
    `${variance} schema changed from ${schemaIdentity(before)} to ${schemaIdentity(after)}`,
  );
}

export function compareRuntimeContracts(
  baselineInput: RuntimeCodecDocument,
  currentInput: RuntimeCodecDocument,
  policy: RuntimeContractPolicy = "backward-compatible",
): RuntimeContractReport {
  const baseline = parseRuntimeCodecDocument(baselineInput);
  const current = parseRuntimeCodecDocument(currentInput);
  const changes: RuntimeContractChange[] = [];
  const identity = (entrypoint: RuntimeEntrypointCodec) =>
    `${entrypoint.kind}:${entrypoint.name}`;
  const before = new Map(baseline.entrypoints.map((entrypoint) => [identity(entrypoint), entrypoint]));
  const after = new Map(current.entrypoints.map((entrypoint) => [identity(entrypoint), entrypoint]));
  for (const key of [...new Set([...before.keys(), ...after.keys()])].sort()) {
    const previous = before.get(key);
    const next = after.get(key);
    const path = `/entrypoints/${key.replace(":", "/")}`;
    if (!previous && next) {
      pushSchemaChange(changes, path, "entrypoint_added", "additive", "Entrypoint added");
      continue;
    }
    if (previous && !next) {
      pushSchemaChange(changes, path, "entrypoint_removed", "breaking", "Entrypoint removed");
      continue;
    }
    if (!previous || !next) continue;
    if (previous.authenticated !== next.authenticated) {
      pushSchemaChange(
        changes,
        `${path}/authenticated`,
        "authentication_changed",
        next.authenticated ? "breaking" : "additive",
        `Authentication became ${next.authenticated ? "required" : "optional"}`,
      );
    }
    diffRuntimeSchema(
      previous.input,
      next.input,
      baseline,
      current,
      "input",
      `${path}/input`,
      changes,
    );
    if (previous.principal && next.principal) {
      diffRuntimeSchema(
        previous.principal,
        next.principal,
        baseline,
        current,
        "input",
        `${path}/principal`,
        changes,
      );
    }
    if (!previous.result && next.result) {
      pushSchemaChange(changes, `${path}/result`, "result_added", "additive", "Declared result added");
    } else if (previous.result && !next.result) {
      pushSchemaChange(changes, `${path}/result`, "result_removed", "breaking", "Declared result removed");
    } else if (previous.result && next.result) {
      diffRuntimeSchema(
        previous.result,
        next.result,
        baseline,
        current,
        "output",
        `${path}/result`,
        changes,
      );
    }
  }
  const passed = policy === "allow-breaking"
    ? true
    : policy === "exact"
      ? changes.length === 0
      : changes.every((change) => change.compatibility !== "breaking");
  return {
    schemaVersion: 1,
    baselineTarget: baseline.target,
    currentTarget: current.target,
    policy,
    passed,
    changes,
  };
}

export function serializeRuntimeContractReport(
  report: RuntimeContractReport,
): string {
  return `${JSON.stringify(report, null, 2)}\n`;
}

export function enforceRuntimeContractPolicy(report: RuntimeContractReport): void {
  if (!report.passed) throw new RuntimeContractCompatibilityError(report);
}

export type RuntimeQueryCacheStatus = "idle" | "loading" | "ready" | "error";

export interface RuntimeQueryCacheSnapshot<TResult> {
  status: RuntimeQueryCacheStatus;
  stale: boolean;
  optimistic: boolean;
  data?: TResult;
  error?: unknown;
  updatedAt?: number;
}

export interface RuntimeQueryCacheReadOptions {
  force?: boolean;
  staleTimeMs?: number;
}

export interface RuntimeQueryCacheInvalidationOptions {
  refetchActive?: boolean;
}

export type RuntimeQueryCacheListener<TResult> = (
  snapshot: RuntimeQueryCacheSnapshot<TResult>,
) => void;

export interface RuntimeQueryCacheOptions {
  defaultStaleTimeMs?: number;
  now?: () => number;
}

export interface RuntimeOptimisticCacheTransaction {
  readonly id: number;
  update<TResult>(
    query: string,
    input: unknown,
    updater: (current: TResult | undefined) => TResult,
  ): void;
  commit(): void;
  rollback(): void;
}

export class RuntimeOptimisticCacheConflictError extends Error {
  constructor(readonly query: string, readonly input: unknown) {
    super(`An optimistic transaction already owns cache key ${runtimeQueryCacheKey(query, input)}`);
    this.name = "RuntimeOptimisticCacheConflictError";
  }
}

export interface RuntimeQueryCache {
  read<TResult>(
    query: string,
    input: unknown,
    loader: () => Promise<TResult>,
    options?: RuntimeQueryCacheReadOptions,
  ): Promise<TResult>;
  peek<TResult>(query: string, input: unknown): RuntimeQueryCacheSnapshot<TResult>;
  subscribe<TResult>(
    query: string,
    input: unknown,
    listener: RuntimeQueryCacheListener<TResult>,
  ): () => void;
  invalidateQuery(
    query: string,
    options?: RuntimeQueryCacheInvalidationOptions,
  ): Promise<void>;
  invalidateKey(
    query: string,
    input: unknown,
    options?: RuntimeQueryCacheInvalidationOptions,
  ): Promise<void>;
  beginOptimisticTransaction(): RuntimeOptimisticCacheTransaction;
}

interface RuntimeQueryCacheEntry {
  query: string;
  input: unknown;
  revision: number;
  dataVersion: number;
  status: RuntimeQueryCacheStatus;
  stale: boolean;
  data?: unknown;
  error?: unknown;
  updatedAt?: number;
  pending?: Promise<unknown>;
  loader?: () => Promise<unknown>;
  optimisticTransaction?: number;
  listeners: Set<RuntimeQueryCacheListener<unknown>>;
}

function assertStaleTime(value: number, label: string): void {
  if (value < 0 || Number.isNaN(value)) {
    throw new RangeError(`${label} must be a non-negative number`);
  }
}

/** Deterministically serializes JSON-shaped query input for use in cache keys. */
export function runtimeQueryCacheKey(query: string, input: unknown): string {
  if (!query) throw new TypeError("Query cache keys require a query name");
  const ancestors = new Set<object>();
  const serialize = (value: unknown): string => {
    if (value === null) return "null";
    if (typeof value === "string" || typeof value === "boolean") {
      return JSON.stringify(value);
    }
    if (typeof value === "number") {
      if (!Number.isFinite(value)) {
        throw new TypeError("Query cache input numbers must be finite");
      }
      return Object.is(value, -0) ? "-0" : JSON.stringify(value);
    }
    if (Array.isArray(value)) {
      try {
        if (Object.getPrototypeOf(value) !== Array.prototype || ancestors.has(value) ||
          Object.getOwnPropertySymbols(value).length > 0) {
          throw new TypeError("Query cache input must contain only plain acyclic arrays");
        }
        const descriptors = Object.getOwnPropertyDescriptors(value);
        const length = (descriptors as Record<string, PropertyDescriptor>).length;
        if (!length || !("value" in length) || typeof length.value !== "number" ||
          !Number.isSafeInteger(length.value) || length.value < 0 ||
          Object.keys(descriptors).length !== length.value + 1) {
          throw new TypeError("Query cache input arrays must be dense without extra properties");
        }
        ancestors.add(value);
        const members: string[] = [];
        for (let index = 0; index < length.value; index += 1) {
          const descriptor = descriptors[String(index)];
          if (!descriptor || !("value" in descriptor) || !descriptor.enumerable) {
            throw new TypeError("Query cache input arrays require enumerable data elements");
          }
          members.push(serialize(descriptor.value));
        }
        return `[${members.join(",")}]`;
      } catch (error) {
        if (error instanceof TypeError && error.message.startsWith("Query cache input")) throw error;
        throw new TypeError("Query cache input arrays must be inspectable");
      } finally {
        ancestors.delete(value);
      }
    }
    if (typeof value === "object") {
      const object = value as Record<string, unknown>;
      try {
        const prototype = Object.getPrototypeOf(object);
        if ((prototype !== Object.prototype && prototype !== null) || ancestors.has(object) ||
          Object.getOwnPropertySymbols(object).length > 0) {
          throw new TypeError("Query cache input must contain only plain acyclic objects");
        }
        const descriptors = Object.getOwnPropertyDescriptors(object);
        if (Object.values(descriptors).some((descriptor) => !descriptor.enumerable || !("value" in descriptor))) {
          throw new TypeError("Query cache input objects require enumerable data properties");
        }
        ancestors.add(object);
        return `{${Object.keys(descriptors).sort().map((key) => {
          const descriptor = descriptors[key]!;
          if (!("value" in descriptor) || descriptor.value === undefined) {
            throw new TypeError("Query cache input must not contain undefined values");
          }
          return `${JSON.stringify(key)}:${serialize(descriptor.value)}`;
        }).join(",")}}`;
      } catch (error) {
        if (error instanceof TypeError && error.message.startsWith("Query cache input")) throw error;
        throw new TypeError("Query cache input objects must be inspectable");
      } finally {
        ancestors.delete(object);
      }
    }
    throw new TypeError("Query cache input must be JSON-shaped");
  };
  return `${query}:${serialize(input)}`;
}

export function createRuntimeQueryCache(
  options: RuntimeQueryCacheOptions = {},
): RuntimeQueryCache {
  const defaultStaleTimeMs = options.defaultStaleTimeMs ?? Number.POSITIVE_INFINITY;
  assertStaleTime(defaultStaleTimeMs, "defaultStaleTimeMs");
  const now = options.now ?? Date.now;
  const entries = new Map<string, RuntimeQueryCacheEntry>();
  let nextOptimisticTransactionId = 1;

  const snapshot = <TResult>(
    entry?: RuntimeQueryCacheEntry,
  ): RuntimeQueryCacheSnapshot<TResult> => {
    if (!entry) return { status: "idle", stale: true, optimistic: false };
    const result: RuntimeQueryCacheSnapshot<TResult> = {
      status: entry.status,
      stale: entry.stale,
      optimistic: entry.optimisticTransaction !== undefined,
    };
    if ("data" in entry) result.data = entry.data as TResult;
    if ("error" in entry) result.error = entry.error;
    if (entry.updatedAt !== undefined) result.updatedAt = entry.updatedAt;
    return result;
  };
  const notify = (entry: RuntimeQueryCacheEntry): void => {
    const value = snapshot(entry);
    for (const listener of entry.listeners) {
      try {
        listener(value);
      } catch {
        // Cache transitions must not be interrupted by a UI observer.
      }
    }
  };
  const getOrCreate = (query: string, input: unknown): RuntimeQueryCacheEntry => {
    const key = runtimeQueryCacheKey(query, input);
    let entry = entries.get(key);
    if (!entry) {
      entry = {
        query,
        input,
        revision: 0,
        dataVersion: 0,
        status: "idle",
        stale: true,
        listeners: new Set(),
      };
      entries.set(key, entry);
    }
    return entry;
  };

  const read = <TResult>(
    query: string,
    input: unknown,
    loader: () => Promise<TResult>,
    readOptions: RuntimeQueryCacheReadOptions = {},
  ): Promise<TResult> => {
    const staleTimeMs = readOptions.staleTimeMs ?? defaultStaleTimeMs;
    assertStaleTime(staleTimeMs, "staleTimeMs");
    const entry = getOrCreate(query, input);
    entry.loader = loader as () => Promise<unknown>;
    if (entry.pending) return entry.pending as Promise<TResult>;
    const fresh = entry.updatedAt !== undefined &&
      (staleTimeMs === Number.POSITIVE_INFINITY || now() - entry.updatedAt < staleTimeMs);
    if (!readOptions.force && !entry.stale && fresh && "data" in entry) {
      return Promise.resolve(entry.data as TResult);
    }
    entry.status = "loading";
    delete entry.error;
    notify(entry);
    const revision = entry.revision;
    const pending = Promise.resolve()
      .then(loader)
      .then((data) => {
        entry.data = data;
        entry.dataVersion += 1;
        entry.status = "ready";
        entry.stale = entry.revision !== revision;
        entry.updatedAt = now();
        delete entry.error;
        delete entry.pending;
        notify(entry);
        return data;
      }, (error: unknown) => {
        entry.status = "error";
        entry.stale = true;
        entry.error = error;
        delete entry.pending;
        notify(entry);
        throw error;
      });
    entry.pending = pending;
    return pending;
  };

  const invalidate = async (
    selected: readonly RuntimeQueryCacheEntry[],
    invalidationOptions: RuntimeQueryCacheInvalidationOptions = {},
  ): Promise<void> => {
    const refetches: Promise<unknown>[] = [];
    for (const entry of selected) {
      entry.revision += 1;
      entry.stale = true;
      notify(entry);
      if (
        invalidationOptions.refetchActive &&
        entry.listeners.size > 0 &&
        entry.loader
      ) {
        const refetch = entry.pending
          ? entry.pending.catch(() => undefined).then(() =>
              read(entry.query, entry.input, entry.loader!, { force: true })
            )
          : read(entry.query, entry.input, entry.loader, { force: true });
        refetches.push(refetch);
      }
    }
    await Promise.all(refetches);
  };

  return {
    read,
    peek: <TResult>(query: string, input: unknown) =>
      snapshot<TResult>(entries.get(runtimeQueryCacheKey(query, input))),
    subscribe: <TResult>(
      query: string,
      input: unknown,
      listener: RuntimeQueryCacheListener<TResult>,
    ) => {
      const entry = getOrCreate(query, input);
      const untyped = listener as RuntimeQueryCacheListener<unknown>;
      entry.listeners.add(untyped);
      try {
        listener(snapshot<TResult>(entry));
      } catch (error) {
        entry.listeners.delete(untyped);
        throw error;
      }
      return () => {
        entry.listeners.delete(untyped);
      };
    },
    invalidateQuery: (query, invalidationOptions) =>
      invalidate([...entries.values()].filter((entry) => entry.query === query), invalidationOptions),
    invalidateKey: (query, input, invalidationOptions) => {
      const entry = entries.get(runtimeQueryCacheKey(query, input));
      return invalidate(entry ? [entry] : [], invalidationOptions);
    },
    beginOptimisticTransaction: () => {
      const id = nextOptimisticTransactionId++;
      let closed = false;
      const changes = new Map<string, {
        entry: RuntimeQueryCacheEntry;
        revision: number;
        appliedDataVersion: number;
        status: RuntimeQueryCacheStatus;
        stale: boolean;
        hadData: boolean;
        data?: unknown;
        hadError: boolean;
        error?: unknown;
        updatedAt?: number;
      }>();
      const finish = (rollback: boolean): void => {
        if (closed) return;
        closed = true;
        const changedEntries: RuntimeQueryCacheEntry[] = [];
        for (const change of changes.values()) {
          const entry = change.entry;
          if (entry.optimisticTransaction !== id) continue;
          delete entry.optimisticTransaction;
          if (rollback && entry.dataVersion === change.appliedDataVersion) {
            if (change.hadData) entry.data = change.data;
            else delete entry.data;
            if (change.updatedAt !== undefined) entry.updatedAt = change.updatedAt;
            else delete entry.updatedAt;
            entry.dataVersion += 1;
            entry.stale = change.stale || entry.revision !== change.revision;
            if (entry.pending) {
              entry.status = "loading";
            } else if (entry.status !== "error") {
              entry.status = change.status;
              if (change.hadError) entry.error = change.error;
              else delete entry.error;
            }
          }
          changedEntries.push(entry);
        }
        for (const entry of changedEntries) {
          notify(entry);
        }
      };
      return {
        id,
        update: <TResult>(
          query: string,
          input: unknown,
          updater: (current: TResult | undefined) => TResult,
        ): void => {
          if (closed) throw new Error("Optimistic cache transaction is already closed");
          const key = runtimeQueryCacheKey(query, input);
          const entry = getOrCreate(query, input);
          if (
            entry.optimisticTransaction !== undefined &&
            entry.optimisticTransaction !== id
          ) {
            throw new RuntimeOptimisticCacheConflictError(query, input);
          }
          const next = updater(
            "data" in entry ? entry.data as TResult : undefined,
          );
          if (!changes.has(key)) {
            changes.set(key, {
              entry,
              revision: entry.revision,
              appliedDataVersion: entry.dataVersion + 1,
              status: entry.status,
              stale: entry.stale,
              hadData: "data" in entry,
              ...(Object.hasOwn(entry, "data") ? { data: entry.data } : {}),
              hadError: "error" in entry,
              ...(Object.hasOwn(entry, "error") ? { error: entry.error } : {}),
              ...(entry.updatedAt !== undefined ? { updatedAt: entry.updatedAt } : {}),
            });
          }
          const change = changes.get(key)!;
          entry.data = next;
          entry.dataVersion += 1;
          change.appliedDataVersion = entry.dataVersion;
          entry.status = "ready";
          entry.stale = false;
          entry.updatedAt = now();
          entry.optimisticTransaction = id;
          delete entry.error;
          notify(entry);
        },
        commit: () => finish(false),
        rollback: () => finish(true),
      };
    },
  };
}

export type RuntimeActionStateStatus = "idle" | "pending" | "success" | "error";

export interface RuntimeActionStateSnapshot<TResult> {
  status: RuntimeActionStateStatus;
  pendingCount: number;
  invocationId?: number;
  startedAt?: number;
  settledAt?: number;
  result?: TResult;
  error?: unknown;
}

export type RuntimeActionStateListener<TResult> = (
  snapshot: RuntimeActionStateSnapshot<TResult>,
) => void;

export interface RuntimeActionInvocation<TResult> {
  readonly id: number;
  succeed(result: TResult): void;
  fail(error: unknown): void;
}

export interface RuntimeActionStateStore {
  begin<TResult>(action: string, input: unknown): RuntimeActionInvocation<TResult>;
  peek<TResult>(action: string, input: unknown): RuntimeActionStateSnapshot<TResult>;
  subscribe<TResult>(
    action: string,
    input: unknown,
    listener: RuntimeActionStateListener<TResult>,
  ): () => void;
  reset(action: string, input: unknown): void;
}

export interface RuntimeActionStateStoreOptions {
  now?: () => number;
}

interface RuntimeActionStateEntry {
  pendingCount: number;
  latestInvocationId?: number;
  latestStartedAt?: number;
  latestSettledAt?: number;
  latestOutcome?: "success" | "error";
  latestResult?: unknown;
  latestError?: unknown;
  listeners: Set<RuntimeActionStateListener<unknown>>;
}

/** Tracks transport-level action settlement independently from cache reconciliation. */
export function createRuntimeActionStateStore(
  options: RuntimeActionStateStoreOptions = {},
): RuntimeActionStateStore {
  const now = options.now ?? Date.now;
  const entries = new Map<string, RuntimeActionStateEntry>();
  let nextInvocationId = 1;
  const keyFor = (action: string, input: unknown): string =>
    runtimeQueryCacheKey(action, input);
  const getOrCreate = (action: string, input: unknown): RuntimeActionStateEntry => {
    const key = keyFor(action, input);
    let entry = entries.get(key);
    if (!entry) {
      entry = { pendingCount: 0, listeners: new Set() };
      entries.set(key, entry);
    }
    return entry;
  };
  const snapshot = <TResult>(
    entry?: RuntimeActionStateEntry,
  ): RuntimeActionStateSnapshot<TResult> => {
    if (!entry) return { status: "idle", pendingCount: 0 };
    const status: RuntimeActionStateStatus = entry.pendingCount > 0
      ? "pending"
      : entry.latestOutcome ?? "idle";
    return {
      status,
      pendingCount: entry.pendingCount,
      ...(entry.latestInvocationId !== undefined
        ? { invocationId: entry.latestInvocationId }
        : {}),
      ...(entry.latestStartedAt !== undefined ? { startedAt: entry.latestStartedAt } : {}),
      ...(entry.latestSettledAt !== undefined ? { settledAt: entry.latestSettledAt } : {}),
      ...(entry.latestOutcome === "success"
        ? { result: entry.latestResult as TResult }
        : {}),
      ...(entry.latestOutcome === "error" ? { error: entry.latestError } : {}),
    };
  };
  const notify = (entry: RuntimeActionStateEntry): void => {
    const value = snapshot(entry);
    for (const listener of entry.listeners) {
      try {
        listener(value);
      } catch {
        // Invocation observers cannot change action settlement semantics.
      }
    }
  };
  return {
    begin: <TResult>(action: string, input: unknown): RuntimeActionInvocation<TResult> => {
      const entry = getOrCreate(action, input);
      const id = nextInvocationId++;
      entry.pendingCount += 1;
      entry.latestInvocationId = id;
      entry.latestStartedAt = now();
      delete entry.latestSettledAt;
      delete entry.latestOutcome;
      delete entry.latestResult;
      delete entry.latestError;
      notify(entry);
      let settled = false;
      const settle = (outcome: "success" | "error", value: unknown): void => {
        if (settled) return;
        settled = true;
        entry.pendingCount = Math.max(0, entry.pendingCount - 1);
        if (entry.latestInvocationId === id) {
          entry.latestOutcome = outcome;
          entry.latestSettledAt = now();
          if (outcome === "success") {
            entry.latestResult = value;
            delete entry.latestError;
          } else {
            entry.latestError = value;
            delete entry.latestResult;
          }
        }
        notify(entry);
      };
      return {
        id,
        succeed: (result) => settle("success", result),
        fail: (error) => settle("error", error),
      };
    },
    peek: <TResult>(action: string, input: unknown) =>
      snapshot<TResult>(entries.get(keyFor(action, input))),
    subscribe: <TResult>(
      action: string,
      input: unknown,
      listener: RuntimeActionStateListener<TResult>,
    ) => {
      const entry = getOrCreate(action, input);
      const untyped = listener as RuntimeActionStateListener<unknown>;
      entry.listeners.add(untyped);
      try {
        listener(snapshot<TResult>(entry));
      } catch (error) {
        entry.listeners.delete(untyped);
        throw error;
      }
      return () => entry.listeners.delete(untyped);
    },
    reset: (action, input) => {
      const entry = entries.get(keyFor(action, input));
      if (!entry) return;
      if (entry.pendingCount > 0) {
        throw new Error("Cannot reset pending action state");
      }
      delete entry.latestInvocationId;
      delete entry.latestStartedAt;
      delete entry.latestSettledAt;
      delete entry.latestOutcome;
      delete entry.latestResult;
      delete entry.latestError;
      notify(entry);
    },
  };
}

export interface RuntimeReactiveValue<TValue> {
  readonly kind: "runtimeReactiveValue";
  read(): TValue;
  subscribe(listener: () => void): () => void;
}

export interface RuntimeMutableReactiveValue<TValue>
  extends RuntimeReactiveValue<TValue> {
  set(value: TValue): void;
}

export interface RuntimePageInfo {
  limit: number;
  offset: number;
  hasMore: boolean;
  hasPrevious?: boolean | undefined;
}

export interface RuntimePage<TItem> {
  items: readonly TItem[];
  pageInfo: RuntimePageInfo;
}

export type RuntimeCollectionLoadOperation = "initial" | "prepend" | "append" | "refresh";
export type RuntimeCollectionLoadPhase =
  | "idle"
  | "initial"
  | "prepend"
  | "append"
  | "refresh"
  | "error";

export interface RuntimeCollectionPageView<TItem> {
  items: readonly TItem[];
  pageInfo: { hasMore: boolean; hasPrevious?: boolean | undefined };
}

export interface RuntimeCollectionWindow {
  maxRetainedItems: number;
  startIndex: number;
  evictedBefore: number;
  evictedAfter: number;
  lastEvictedCount: number;
  lastEvictedEdge?: "start" | "end" | undefined;
}

export interface RuntimeCollectionScrollAnchor {
  collectionId: string;
  itemIdentity: string;
  logicalIndex: number;
}

interface RuntimeCollectionCheckpointBase<TItem> {
  schemaVersion: 1;
  collectionId: string;
  savedAt: number;
  pageSize: number;
  items: readonly TItem[];
  window?: RuntimeCollectionWindow | undefined;
  anchor?: RuntimeCollectionScrollAnchor | undefined;
}

export interface RuntimeOffsetCollectionCheckpoint<TItem>
  extends RuntimeCollectionCheckpointBase<TItem> {
  strategy: "offset";
  continuation: RuntimePageInfo;
}

export interface RuntimeCursorCollectionCheckpoint<TItem>
  extends RuntimeCollectionCheckpointBase<TItem> {
  strategy: "cursor";
  continuation: RuntimeCursorPageInfo;
}

export type RuntimeCollectionCheckpoint<TItem> =
  | RuntimeOffsetCollectionCheckpoint<TItem>
  | RuntimeCursorCollectionCheckpoint<TItem>;

export interface RuntimeCollectionPersistencePort {
  read(key: string): Promise<string | undefined>;
  write(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

export interface RuntimeCollectionItemCodec<TItem> {
  encode(item: TItem): unknown;
  decode(value: unknown): TItem;
}

export interface RuntimeCollectionCheckpointLoadOptions {
  key?: string | undefined;
  maxAgeMs?: number | undefined;
  clock?: (() => number) | undefined;
}

export type RuntimeConnectivityStatus = "online" | "offline";

export interface RuntimeConnectivitySource {
  read(): RuntimeConnectivityStatus;
  subscribe(listener: (status: RuntimeConnectivityStatus) => void): () => void;
}

export interface RuntimeMutableConnectivitySource extends RuntimeConnectivitySource {
  set(status: RuntimeConnectivityStatus): void;
}

export interface RuntimeCollectionRevalidationPolicy {
  connectivity: RuntimeConnectivitySource;
  staleAfterMs?: number | undefined;
  onHydrate?: "always" | "stale" | "never" | undefined;
  onReconnect?: "always" | "stale" | "never" | undefined;
  clock?: (() => number) | undefined;
}

export interface RuntimeCollectionRevalidationSnapshot {
  source: "empty" | "checkpoint" | "network";
  connectivity: RuntimeConnectivityStatus;
  stale: boolean;
  savedAt?: number | undefined;
  revalidatedAt?: number | undefined;
}

export interface RuntimeCollectionMergeContext<TItem> {
  identity: string;
  retained: TItem;
  authoritative: TItem;
}

export interface RuntimeCollectionReconciliationPolicy<TItem> {
  identity(item: TItem): string;
  equals?(retained: TItem, authoritative: TItem): boolean;
  merge?(context: RuntimeCollectionMergeContext<TItem>): TItem;
  retainRemoved?: boolean | ((item: TItem, identity: string) => boolean) | undefined;
  order?: "authoritative" | "retained" | undefined;
}

export interface RuntimeCollectionIdentityDiff {
  added: readonly string[];
  updated: readonly string[];
  unchanged: readonly string[];
  removed: readonly string[];
  retainedRemoved: readonly string[];
}

export interface RuntimeCollectionReconciliationResult<TItem> {
  items: readonly TItem[];
  diff: RuntimeCollectionIdentityDiff;
}

export interface RuntimeCollectionOptimismSnapshot {
  pending: number;
  replaying: boolean;
  queueMode?: RuntimeCollectionMutationQueueMode | undefined;
  failedMutationId?: string | undefined;
  failureKind?: RuntimeCollectionMutationFailureKind | undefined;
  nextRetryAt?: number | undefined;
  deadLetters?: number | undefined;
  blockedPartitions?: number | undefined;
  inFlightPartitions?: number | undefined;
  admissionAvailable?: number | undefined;
  saturatedPartitions?: number | undefined;
  rejectedAdmissions?: number | undefined;
}

export class RuntimeCollectionReconciliationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RuntimeCollectionReconciliationError";
  }
}

export function createRuntimeMutableConnectivitySource(
  initial: RuntimeConnectivityStatus,
): RuntimeMutableConnectivitySource {
  let current = initial;
  const listeners = new Set<(status: RuntimeConnectivityStatus) => void>();
  return {
    read: () => current,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set: (status) => {
      if (status !== "online" && status !== "offline") {
        throw new RuntimeCollectionPersistenceError(`Unknown connectivity status ${status}`);
      }
      if (status === current) return;
      current = status;
      for (const listener of listeners) {
        try {
          listener(status);
        } catch {
          // Connectivity observers cannot prevent delivery to later observers.
        }
      }
    },
  };
}

export class RuntimeCollectionPersistenceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RuntimeCollectionPersistenceError";
  }
}

export interface RuntimeIncrementalCollectionSnapshot<TItem> {
  revision: number;
  loaded: boolean;
  phase: RuntimeCollectionLoadPhase;
  lastOperation?: RuntimeCollectionLoadOperation | undefined;
  strategy: "offset" | "cursor";
  prefetchAheadItems?: number | undefined;
  prefetchBehindItems?: number | undefined;
  window?: RuntimeCollectionWindow | undefined;
  restorationAnchor?: RuntimeCollectionScrollAnchor | undefined;
  revalidation?: RuntimeCollectionRevalidationSnapshot | undefined;
  reconciliation?: RuntimeCollectionIdentityDiff | undefined;
  optimism?: RuntimeCollectionOptimismSnapshot | undefined;
  page: RuntimeCollectionPageView<TItem>;
  error?: unknown;
}

export interface RuntimeIncrementalCollection<TItem>
  extends RuntimeReactiveValue<RuntimeCollectionPageView<TItem>> {
  readonly collectionId: string;
  readonly snapshot: RuntimeIncrementalCollectionSnapshot<TItem>;
  loadInitial(): Promise<RuntimeCollectionPageView<TItem>>;
  append(): Promise<RuntimeCollectionPageView<TItem>>;
  prepend(): Promise<RuntimeCollectionPageView<TItem>>;
  refresh(): Promise<RuntimeCollectionPageView<TItem>>;
  setScrollAnchor(anchor: RuntimeCollectionScrollAnchor | undefined): void;
  createCheckpoint(clock?: () => number): RuntimeCollectionCheckpoint<TItem>;
  revalidate(): Promise<RuntimeCollectionPageView<TItem>>;
  dispose(): void;
  applyOptimisticUpdate(
    update: (items: readonly TItem[]) => readonly TItem[],
    optimism: RuntimeCollectionOptimismSnapshot,
  ): RuntimeCollectionPageView<TItem>;
}

export interface RuntimePaginatedCollectionSnapshot<TItem> {
  revision: number;
  loaded: boolean;
  phase: RuntimeCollectionLoadPhase;
  lastOperation?: RuntimeCollectionLoadOperation | undefined;
  strategy: "offset";
  prefetchAheadItems?: number | undefined;
  prefetchBehindItems?: number | undefined;
  window?: RuntimeCollectionWindow | undefined;
  restorationAnchor?: RuntimeCollectionScrollAnchor | undefined;
  revalidation?: RuntimeCollectionRevalidationSnapshot | undefined;
  reconciliation?: RuntimeCollectionIdentityDiff | undefined;
  optimism?: RuntimeCollectionOptimismSnapshot | undefined;
  page: RuntimePage<TItem>;
  error?: unknown;
}

export interface RuntimePageRequest<TItem> {
  operation: RuntimeCollectionLoadOperation;
  offset: number;
  limit: number;
  current: RuntimePage<TItem>;
}

export interface RuntimePaginatedCollection<TItem>
  extends RuntimeReactiveValue<RuntimePage<TItem>> {
  readonly collectionId: string;
  readonly snapshot: RuntimePaginatedCollectionSnapshot<TItem>;
  loadInitial(): Promise<RuntimePage<TItem>>;
  append(): Promise<RuntimePage<TItem>>;
  prepend(): Promise<RuntimePage<TItem>>;
  refresh(): Promise<RuntimePage<TItem>>;
  setScrollAnchor(anchor: RuntimeCollectionScrollAnchor | undefined): void;
  createCheckpoint(clock?: () => number): RuntimeOffsetCollectionCheckpoint<TItem>;
  revalidate(): Promise<RuntimePage<TItem>>;
  dispose(): void;
  applyOptimisticUpdate(
    update: (items: readonly TItem[]) => readonly TItem[],
    optimism: RuntimeCollectionOptimismSnapshot,
  ): RuntimePage<TItem>;
}

/** An action's promise to remove one item from a server state's list. */
export interface RuntimeOptimisticHide {
  query: string;
  itemField: string;
  inputName: string;
}

/**
 * Removes, from every loaded list of the hidden query, the item whose
 * `itemField` equals the action input's `inputName`. `rollback` reloads those
 * lists from the server; a reload after success needs nothing extra, since a
 * loaded page replaces the optimistic one.
 */
/**
 * Reads the `:name` parameters of a route path out of a concrete pathname.
 * Returns undefined when the pathname is not that route.
 */
export function readRuntimeRouteParameters(
  routePath: string,
  pathname: string,
): Record<string, string> | undefined {
  const expected = routePath.split("/").filter(Boolean);
  const actual = pathname.split("/").filter(Boolean);
  if (expected.length !== actual.length) return undefined;
  const parameters: Record<string, string> = {};
  try {
    for (const [index, segment] of expected.entries()) {
      const value = decodeURIComponent(actual[index]!);
      if (segment.startsWith(":")) parameters[segment.slice(1)] = value;
      else if (value !== segment) return undefined;
    }
  } catch {
    return undefined;
  }
  return parameters;
}

/** Turns route parameters into the query arguments a view's data reads. */
export function runtimeRouteQueryArguments(
  parameters: Readonly<Record<string, string>>,
  types: Readonly<Record<string, "string" | "integer" | "decimal" | "boolean">> | undefined,
): Record<string, string | number | boolean> {
  const values: Record<string, string | number | boolean> = {};
  for (const [name, type] of Object.entries(types ?? {})) {
    const raw = parameters[name];
    if (raw === undefined) continue;
    values[name] = type === "integer" && /^-?\d+$/.test(raw)
      ? Number(raw)
      : type === "decimal" && raw.trim() !== "" && Number.isFinite(Number(raw))
        ? Number(raw)
        : type === "boolean" && (raw === "true" || raw === "false")
          ? raw === "true"
          : raw;
  }
  return values;
}

export function beginRuntimeOptimisticHide(
  collections: Iterable<{ query: string; collection: RuntimePaginatedCollection<Record<string, unknown>> }>,
  hide: RuntimeOptimisticHide | undefined,
  input: unknown,
): { rollback(): Promise<void> } {
  if (hide === undefined || input === null || typeof input !== "object") return { rollback: async () => undefined };
  const value = (input as Record<string, unknown>)[hide.inputName];
  const touched: Array<RuntimePaginatedCollection<Record<string, unknown>>> = [];
  for (const { query, collection } of collections) {
    if (query !== hide.query || !collection.snapshot.loaded) continue;
    collection.applyOptimisticUpdate(
      (items) => items.filter((item) => !Object.is(item[hide.itemField], value)),
      { pending: 1, replaying: false },
    );
    touched.push(collection);
  }
  return {
    rollback: async () => {
      await Promise.all(touched.map((collection) => collection.refresh()));
    },
  };
}

export interface RuntimePaginatedCollectionOptions<TItem> {
  id: string;
  pageSize: number;
  initialOffset?: number | undefined;
  prefetchAheadItems?: number | undefined;
  prefetchBehindItems?: number | undefined;
  maxRetainedItems?: number | undefined;
  checkpoint?: RuntimeOffsetCollectionCheckpoint<TItem> | undefined;
  revalidation?: RuntimeCollectionRevalidationPolicy | undefined;
  reconciliation?: RuntimeCollectionReconciliationPolicy<TItem> | undefined;
  load(request: RuntimePageRequest<TItem>): Promise<RuntimePage<TItem>>;
}

export interface RuntimeCursorPageInfo {
  limit: number;
  hasMore: boolean;
  hasPrevious?: boolean | undefined;
  startCursor?: string | undefined;
  endCursor?: string | undefined;
}

export interface RuntimeCursorPage<TItem> {
  items: readonly TItem[];
  pageInfo: RuntimeCursorPageInfo;
}

export interface RuntimeCursorPageRequest<TItem> {
  operation: RuntimeCollectionLoadOperation;
  cursor?: string | undefined;
  limit: number;
  current: RuntimeCursorPage<TItem>;
}

export interface RuntimeCursorCollectionSnapshot<TItem> {
  revision: number;
  loaded: boolean;
  phase: RuntimeCollectionLoadPhase;
  lastOperation?: RuntimeCollectionLoadOperation | undefined;
  strategy: "cursor";
  prefetchAheadItems?: number | undefined;
  prefetchBehindItems?: number | undefined;
  window?: RuntimeCollectionWindow | undefined;
  restorationAnchor?: RuntimeCollectionScrollAnchor | undefined;
  revalidation?: RuntimeCollectionRevalidationSnapshot | undefined;
  reconciliation?: RuntimeCollectionIdentityDiff | undefined;
  optimism?: RuntimeCollectionOptimismSnapshot | undefined;
  page: RuntimeCursorPage<TItem>;
  error?: unknown;
}

export interface RuntimeCursorCollection<TItem>
  extends RuntimeReactiveValue<RuntimeCursorPage<TItem>> {
  readonly collectionId: string;
  readonly snapshot: RuntimeCursorCollectionSnapshot<TItem>;
  loadInitial(): Promise<RuntimeCursorPage<TItem>>;
  append(): Promise<RuntimeCursorPage<TItem>>;
  prepend(): Promise<RuntimeCursorPage<TItem>>;
  refresh(): Promise<RuntimeCursorPage<TItem>>;
  setScrollAnchor(anchor: RuntimeCollectionScrollAnchor | undefined): void;
  createCheckpoint(clock?: () => number): RuntimeCursorCollectionCheckpoint<TItem>;
  revalidate(): Promise<RuntimeCursorPage<TItem>>;
  dispose(): void;
  applyOptimisticUpdate(
    update: (items: readonly TItem[]) => readonly TItem[],
    optimism: RuntimeCollectionOptimismSnapshot,
  ): RuntimeCursorPage<TItem>;
}

export interface RuntimeCursorCollectionOptions<TItem> {
  id: string;
  pageSize: number;
  initialCursor?: string | undefined;
  prefetchAheadItems?: number | undefined;
  prefetchBehindItems?: number | undefined;
  maxRetainedItems?: number | undefined;
  checkpoint?: RuntimeCursorCollectionCheckpoint<TItem> | undefined;
  revalidation?: RuntimeCollectionRevalidationPolicy | undefined;
  reconciliation?: RuntimeCollectionReconciliationPolicy<TItem> | undefined;
  load(request: RuntimeCursorPageRequest<TItem>): Promise<RuntimeCursorPage<TItem>>;
}

export class RuntimePaginationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RuntimePaginationError";
  }
}

function assertRuntimePage<TItem>(page: RuntimePage<TItem>): void {
  if (!Array.isArray(page.items)) {
    throw new RuntimePaginationError("Paginated collection results require an items array");
  }
  if (!Number.isInteger(page.pageInfo.limit) || page.pageInfo.limit <= 0) {
    throw new RuntimePaginationError("Paginated collection pageInfo.limit must be positive");
  }
  if (!Number.isInteger(page.pageInfo.offset) || page.pageInfo.offset < 0) {
    throw new RuntimePaginationError("Paginated collection pageInfo.offset must be non-negative");
  }
  if (typeof page.pageInfo.hasMore !== "boolean") {
    throw new RuntimePaginationError("Paginated collection pageInfo.hasMore must be boolean");
  }
}

function assertPrefetchAheadItems(value: number | undefined): void {
  if (value !== undefined && (!Number.isInteger(value) || value < 0)) {
    throw new RuntimePaginationError("prefetchAheadItems must be a non-negative integer");
  }
}

function assertPrefetchBehindItems(value: number | undefined): void {
  if (value !== undefined && (!Number.isInteger(value) || value < 0)) {
    throw new RuntimePaginationError("prefetchBehindItems must be a non-negative integer");
  }
}

function assertMaxRetainedItems(value: number | undefined): void {
  if (value !== undefined && (!Number.isInteger(value) || value <= 0)) {
    throw new RuntimePaginationError("maxRetainedItems must be a positive integer");
  }
}

function assertRuntimeRevalidationPolicy(
  policy: RuntimeCollectionRevalidationPolicy | undefined,
): void {
  if (policy === undefined) return;
  const status = policy.connectivity.read();
  if (status !== "online" && status !== "offline") {
    throw new RuntimeCollectionPersistenceError(`Unknown connectivity status ${status}`);
  }
  if (policy.staleAfterMs !== undefined &&
    (!Number.isInteger(policy.staleAfterMs) || policy.staleAfterMs < 0)) {
    throw new RuntimeCollectionPersistenceError(
      "Collection staleAfterMs must be a non-negative integer",
    );
  }
}

function runtimeCollectionIsStale(
  snapshot: RuntimeCollectionRevalidationSnapshot,
  policy: RuntimeCollectionRevalidationPolicy,
): boolean {
  if (snapshot.source === "empty") return false;
  const timestamp = snapshot.savedAt ?? snapshot.revalidatedAt;
  if (timestamp === undefined) return true;
  return (policy.clock ?? Date.now)() - timestamp >= (policy.staleAfterMs ?? 0);
}

function runtimeCollectionShouldRevalidate(
  mode: "always" | "stale" | "never",
  stale: boolean,
): boolean {
  return mode === "always" || mode === "stale" && stale;
}

function assertRuntimeCollectionOptimism(
  optimism: RuntimeCollectionOptimismSnapshot,
): void {
  if (!Number.isInteger(optimism.pending) || optimism.pending < 0 ||
    typeof optimism.replaying !== "boolean" ||
    (optimism.queueMode !== undefined &&
      optimism.queueMode !== "running" &&
      optimism.queueMode !== "admission-paused" &&
      optimism.queueMode !== "replay-paused" &&
      optimism.queueMode !== "draining" &&
      optimism.queueMode !== "maintenance") ||
    (optimism.failedMutationId !== undefined && !optimism.failedMutationId) ||
    (optimism.failureKind !== undefined && optimism.failedMutationId === undefined) ||
    (optimism.nextRetryAt !== undefined &&
      (!Number.isFinite(optimism.nextRetryAt) || optimism.nextRetryAt < 0)) ||
    (optimism.deadLetters !== undefined &&
      (!Number.isInteger(optimism.deadLetters) || optimism.deadLetters < 0)) ||
    (optimism.blockedPartitions !== undefined &&
      (!Number.isInteger(optimism.blockedPartitions) || optimism.blockedPartitions < 0)) ||
    (optimism.inFlightPartitions !== undefined &&
      (!Number.isInteger(optimism.inFlightPartitions) || optimism.inFlightPartitions < 0)) ||
    (optimism.admissionAvailable !== undefined &&
      (!Number.isInteger(optimism.admissionAvailable) || optimism.admissionAvailable < 0)) ||
    (optimism.saturatedPartitions !== undefined &&
      (!Number.isInteger(optimism.saturatedPartitions) || optimism.saturatedPartitions < 0)) ||
    (optimism.rejectedAdmissions !== undefined &&
      (!Number.isInteger(optimism.rejectedAdmissions) || optimism.rejectedAdmissions < 0))) {
    throw new RuntimeCollectionReconciliationError("Invalid collection optimism state");
  }
}

export function reconcileRuntimeCollectionItems<TItem>(
  retained: readonly TItem[],
  authoritative: readonly TItem[],
  policy: RuntimeCollectionReconciliationPolicy<TItem>,
): RuntimeCollectionReconciliationResult<TItem> {
  const index = (
    items: readonly TItem[],
    source: "retained" | "authoritative",
  ): { identities: string[]; byIdentity: Map<string, TItem> } => {
    const identities: string[] = [];
    const byIdentity = new Map<string, TItem>();
    for (const item of items) {
      const identity = policy.identity(item);
      if (!identity) {
        throw new RuntimeCollectionReconciliationError(
          `Collection ${source} item identity must not be empty`,
        );
      }
      if (byIdentity.has(identity)) {
        throw new RuntimeCollectionReconciliationError(
          `Duplicate ${source} collection identity ${identity}`,
        );
      }
      identities.push(identity);
      byIdentity.set(identity, item);
    }
    return { identities, byIdentity };
  };
  const previous = index(retained, "retained");
  const next = index(authoritative, "authoritative");
  const equals = policy.equals ?? Object.is;
  const added = next.identities.filter((identity) => !previous.byIdentity.has(identity));
  const removed = previous.identities.filter((identity) => !next.byIdentity.has(identity));
  const unchanged: string[] = [];
  const updated: string[] = [];
  const resolved = new Map<string, TItem>();
  for (const identity of next.identities) {
    const authoritativeItem = next.byIdentity.get(identity)!;
    const retainedItem = previous.byIdentity.get(identity);
    if (retainedItem === undefined) {
      resolved.set(identity, authoritativeItem);
      continue;
    }
    if (equals(retainedItem, authoritativeItem)) unchanged.push(identity);
    else updated.push(identity);
    const merged = policy.merge?.({
      identity,
      retained: retainedItem,
      authoritative: authoritativeItem,
    }) ?? authoritativeItem;
    if (policy.identity(merged) !== identity) {
      throw new RuntimeCollectionReconciliationError(
        `Collection merge changed identity ${identity}`,
      );
    }
    resolved.set(identity, merged);
  }
  const retainRemoved = policy.retainRemoved ?? false;
  const retainedRemoved = removed.filter((identity) => {
    const item = previous.byIdentity.get(identity)!;
    return typeof retainRemoved === "function"
      ? retainRemoved(item, identity)
      : retainRemoved;
  });
  for (const identity of retainedRemoved) {
    resolved.set(identity, previous.byIdentity.get(identity)!);
  }
  const order = policy.order ?? "authoritative";
  const identities = order === "authoritative"
    ? [...next.identities, ...retainedRemoved]
    : [
        ...previous.identities.filter((identity) => resolved.has(identity)),
        ...added,
      ];
  return {
    items: identities.map((identity) => resolved.get(identity)!),
    diff: { added, updated, unchanged, removed, retainedRemoved },
  };
}

function assertRuntimeCollectionAnchor(
  anchor: RuntimeCollectionScrollAnchor,
  collectionId: string,
): void {
  if (anchor.collectionId !== collectionId || !anchor.itemIdentity ||
    !Number.isInteger(anchor.logicalIndex)) {
    throw new RuntimeCollectionPersistenceError(
      `Invalid scroll anchor for collection ${collectionId}`,
    );
  }
}

function resolveRuntimeCollectionAnchor<TItem>(
  anchor: RuntimeCollectionScrollAnchor | undefined,
  items: readonly TItem[],
  startIndex: number,
): RuntimeCollectionScrollAnchor | undefined {
  if (anchor === undefined) return undefined;
  const index = createRuntimeCollectionIdentities(items).findIndex(
    (identity) => identity.stable && identity.identity === anchor.itemIdentity,
  );
  return index < 0
    ? undefined
    : { ...anchor, logicalIndex: startIndex + index };
}

function assertRuntimeCheckpointBase<TItem>(
  checkpoint: RuntimeCollectionCheckpoint<TItem>,
  collectionId: string,
  strategy: "offset" | "cursor",
  pageSize: number,
  maxRetainedItems: number | undefined,
): void {
  if (checkpoint.schemaVersion !== 1 || checkpoint.collectionId !== collectionId ||
    checkpoint.strategy !== strategy || checkpoint.pageSize !== pageSize ||
    !Number.isFinite(checkpoint.savedAt) || checkpoint.savedAt < 0 ||
    !Array.isArray(checkpoint.items)) {
    throw new RuntimeCollectionPersistenceError(
      `Invalid ${strategy} checkpoint for collection ${collectionId}`,
    );
  }
  if (checkpoint.window !== undefined) {
    assertMaxRetainedItems(checkpoint.window.maxRetainedItems);
    if (!Number.isInteger(checkpoint.window.startIndex) ||
      !Number.isInteger(checkpoint.window.evictedBefore) ||
      checkpoint.window.evictedBefore < 0 ||
      !Number.isInteger(checkpoint.window.evictedAfter) ||
      checkpoint.window.evictedAfter < 0 ||
      !Number.isInteger(checkpoint.window.lastEvictedCount) ||
      checkpoint.window.lastEvictedCount < 0 ||
      (checkpoint.window.lastEvictedEdge !== undefined &&
        checkpoint.window.lastEvictedEdge !== "start" &&
        checkpoint.window.lastEvictedEdge !== "end") ||
      checkpoint.items.length > checkpoint.window.maxRetainedItems ||
      (maxRetainedItems !== undefined &&
        checkpoint.window.maxRetainedItems !== maxRetainedItems)) {
      throw new RuntimeCollectionPersistenceError(
        `Invalid retained window for collection ${collectionId}`,
      );
    }
  } else if (maxRetainedItems !== undefined) {
    throw new RuntimeCollectionPersistenceError(
      `Checkpoint is missing retained-window metadata for collection ${collectionId}`,
    );
  }
  if (checkpoint.anchor !== undefined) {
    assertRuntimeCollectionAnchor(checkpoint.anchor, collectionId);
    const retainedAnchor = createRuntimeCollectionIdentities(checkpoint.items).some(
      (identity) => identity.stable && identity.identity === checkpoint.anchor!.itemIdentity,
    );
    if (!retainedAnchor) {
      throw new RuntimeCollectionPersistenceError(
        `Checkpoint anchor is not retained by collection ${collectionId}`,
      );
    }
  }
}

function retainCollectionWindow<TItem>(
  items: readonly TItem[],
  maxRetainedItems: number | undefined,
  startIndex: number,
  operation: RuntimeCollectionLoadOperation,
  previousWindow?: RuntimeCollectionWindow | undefined,
): { items: TItem[]; window?: RuntimeCollectionWindow | undefined } {
  if (maxRetainedItems === undefined) return { items: [...items] };
  const lastEvictedCount = Math.max(0, items.length - maxRetainedItems);
  const lastEvictedEdge = lastEvictedCount === 0
    ? undefined
    : operation === "prepend" ? "end" as const : "start" as const;
  const nextStartIndex = lastEvictedEdge === "start"
    ? startIndex + lastEvictedCount
    : startIndex;
  return {
    items: lastEvictedEdge === "end"
      ? items.slice(0, maxRetainedItems)
      : items.slice(lastEvictedCount),
    window: {
      maxRetainedItems,
      startIndex: nextStartIndex,
      evictedBefore: operation === "initial" || operation === "refresh"
        ? lastEvictedEdge === "start" ? lastEvictedCount : 0
        : (previousWindow?.evictedBefore ?? 0) +
          (lastEvictedEdge === "start" ? lastEvictedCount : 0),
      evictedAfter: operation === "initial" || operation === "refresh"
        ? lastEvictedEdge === "end" ? lastEvictedCount : 0
        : (previousWindow?.evictedAfter ?? 0) +
          (lastEvictedEdge === "end" ? lastEvictedCount : 0),
      lastEvictedCount,
      ...(lastEvictedEdge === undefined ? {} : { lastEvictedEdge }),
    },
  };
}

export function createRuntimePaginatedCollection<TItem>(
  options: RuntimePaginatedCollectionOptions<TItem>,
): RuntimePaginatedCollection<TItem> {
  if (!options.id) throw new RuntimePaginationError("Paginated collections require an id");
  if (!Number.isInteger(options.pageSize) || options.pageSize <= 0) {
    throw new RuntimePaginationError("Paginated collection pageSize must be positive");
  }
  if (options.initialOffset !== undefined &&
    (!Number.isInteger(options.initialOffset) || options.initialOffset < 0)) {
    throw new RuntimePaginationError("Paginated collection initialOffset must be non-negative");
  }
  assertPrefetchAheadItems(options.prefetchAheadItems);
  assertPrefetchBehindItems(options.prefetchBehindItems);
  assertMaxRetainedItems(options.maxRetainedItems);
  assertRuntimeRevalidationPolicy(options.revalidation);
  if (options.checkpoint !== undefined) {
    assertRuntimeCheckpointBase(
      options.checkpoint,
      options.id,
      "offset",
      options.pageSize,
      options.maxRetainedItems,
    );
    assertRuntimePage({
      items: options.checkpoint.items,
      pageInfo: options.checkpoint.continuation,
    });
  }
  const listeners = new Set<() => void>();
  const initial: RuntimePaginatedCollectionSnapshot<TItem> = {
    revision: 0,
    loaded: false,
    phase: "idle",
    strategy: "offset",
    ...(options.revalidation === undefined
      ? {}
      : {
          revalidation: {
            source: "empty",
            connectivity: options.revalidation.connectivity.read(),
            stale: false,
          },
        }),
    ...(options.prefetchAheadItems === undefined
      ? {}
      : { prefetchAheadItems: options.prefetchAheadItems }),
    ...(options.prefetchBehindItems === undefined
      ? {}
      : { prefetchBehindItems: options.prefetchBehindItems }),
    ...(options.maxRetainedItems === undefined
      ? {}
      : {
          window: {
            maxRetainedItems: options.maxRetainedItems,
            startIndex: options.initialOffset ?? 0,
            evictedBefore: 0,
            evictedAfter: 0,
            lastEvictedCount: 0,
          },
        }),
    page: {
      items: [],
      pageInfo: {
        limit: options.pageSize,
        offset: options.initialOffset ?? 0,
        hasMore: true,
        ...(options.initialOffset === undefined || options.initialOffset === 0
          ? {}
          : { hasPrevious: true }),
      },
    },
  };
  let current: RuntimePaginatedCollectionSnapshot<TItem> = options.checkpoint === undefined
    ? initial
    : {
        revision: 0,
        loaded: true,
        phase: "idle",
        strategy: "offset",
        ...(options.revalidation === undefined
          ? {}
          : {
              revalidation: {
                source: "checkpoint",
                connectivity: options.revalidation.connectivity.read(),
                stale: runtimeCollectionIsStale({
                  source: "checkpoint",
                  connectivity: options.revalidation.connectivity.read(),
                  stale: false,
                  savedAt: options.checkpoint.savedAt,
                }, options.revalidation),
                savedAt: options.checkpoint.savedAt,
              },
            }),
        ...(options.prefetchAheadItems === undefined
          ? {}
          : { prefetchAheadItems: options.prefetchAheadItems }),
        ...(options.prefetchBehindItems === undefined
          ? {}
          : { prefetchBehindItems: options.prefetchBehindItems }),
        ...(options.checkpoint.window === undefined
          ? {}
          : { window: options.checkpoint.window }),
        ...(options.checkpoint.anchor === undefined
          ? {}
          : { restorationAnchor: options.checkpoint.anchor }),
        page: {
          items: [...options.checkpoint.items],
          pageInfo: { ...options.checkpoint.continuation },
        },
      };
  let pending: Promise<RuntimePage<TItem>> | undefined;
  const publish = (next: RuntimePaginatedCollectionSnapshot<TItem>): void => {
    current = next;
    for (const listener of listeners) {
      try {
        listener();
      } catch {
        // Collection transitions must not be interrupted by a UI observer.
      }
    }
  };
  const execute = (
    operation: RuntimeCollectionLoadOperation,
  ): Promise<RuntimePage<TItem>> => {
    if (options.revalidation?.connectivity.read() === "offline") {
      return Promise.resolve(current.page);
    }
    if (pending) return pending;
    if (operation === "append" && current.loaded && !current.page.pageInfo.hasMore) {
      return Promise.resolve(current.page);
    }
    if (operation === "prepend" && current.loaded &&
      !(current.page.pageInfo.hasPrevious ?? current.page.pageInfo.offset > 0)) {
      return Promise.resolve(current.page);
    }
    const effectiveOperation = (operation === "append" || operation === "prepend") &&
      !current.loaded
      ? "initial"
      : operation;
    const before = current;
    const offset = effectiveOperation === "append"
      ? (before.window?.startIndex ?? before.page.pageInfo.offset) + before.page.items.length
      : effectiveOperation === "prepend"
        ? Math.max(
            0,
            (before.window?.startIndex ?? before.page.pageInfo.offset) -
              before.page.pageInfo.limit,
          )
        : options.initialOffset ?? 0;
    publish({
      ...before,
      revision: before.revision + 1,
      phase: effectiveOperation,
      lastOperation: effectiveOperation,
      error: undefined,
    });
    pending = Promise.resolve().then(() => options.load({
      operation: effectiveOperation,
      offset,
      limit: before.page.pageInfo.limit,
      current: before.page,
    })).then((page) => {
      assertRuntimePage(page);
      if (page.pageInfo.offset !== offset) {
        throw new RuntimePaginationError(
          `Paginated collection ${options.id} expected offset ${offset} but received ${page.pageInfo.offset}`,
        );
      }
      const reconciliation = effectiveOperation === "refresh" && before.loaded &&
        options.reconciliation !== undefined
        ? reconcileRuntimeCollectionItems(
            before.page.items,
            page.items,
            options.reconciliation,
          )
        : undefined;
      const authoritativeItems = reconciliation?.items ?? page.items;
      const combinedItems = effectiveOperation === "append"
        ? [...before.page.items, ...page.items]
        : effectiveOperation === "prepend"
          ? [...page.items, ...before.page.items]
          : [...authoritativeItems];
      const combinedStartIndex = effectiveOperation === "prepend"
        ? page.pageInfo.offset
        : effectiveOperation === "append"
          ? before.window?.startIndex ?? before.page.pageInfo.offset
          : page.pageInfo.offset;
      const retained = retainCollectionWindow(
        combinedItems,
        options.maxRetainedItems,
        combinedStartIndex,
        effectiveOperation,
        before.window,
      );
      const hasMore = effectiveOperation === "prepend"
        ? before.page.pageInfo.hasMore
        : page.pageInfo.hasMore;
      const hasPrevious = effectiveOperation === "append"
        ? before.page.pageInfo.hasPrevious ??
          (combinedStartIndex > 0 ? true : undefined)
        : page.pageInfo.hasPrevious ??
          (page.pageInfo.offset > 0 ? true : undefined);
      const nextPage: RuntimePage<TItem> = {
        items: retained.items,
        pageInfo: {
          ...page.pageInfo,
          offset: retained.window?.startIndex ??
            combinedStartIndex,
          hasMore,
          ...(hasPrevious === undefined ? {} : { hasPrevious }),
        },
      };
      publish({
        revision: current.revision + 1,
        loaded: true,
        phase: "idle",
        lastOperation: effectiveOperation,
        strategy: "offset",
        ...(options.revalidation === undefined
          ? {}
          : {
              revalidation: {
                source: "network",
                connectivity: options.revalidation.connectivity.read(),
                stale: false,
                revalidatedAt: (options.revalidation.clock ?? Date.now)(),
              },
            }),
        ...(options.prefetchAheadItems === undefined
          ? {}
          : { prefetchAheadItems: options.prefetchAheadItems }),
        ...(options.prefetchBehindItems === undefined
          ? {}
          : { prefetchBehindItems: options.prefetchBehindItems }),
        ...(retained.window === undefined ? {} : { window: retained.window }),
        ...(reconciliation === undefined ? {} : { reconciliation: reconciliation.diff }),
        ...(resolveRuntimeCollectionAnchor(
          before.restorationAnchor,
          nextPage.items,
          nextPage.pageInfo.offset,
        ) === undefined
          ? {}
          : {
              restorationAnchor: resolveRuntimeCollectionAnchor(
                before.restorationAnchor,
                nextPage.items,
                nextPage.pageInfo.offset,
              ),
            }),
        page: nextPage,
      });
      pending = undefined;
      return nextPage;
    }).catch((error: unknown) => {
      publish({
        ...current,
        revision: current.revision + 1,
        phase: "error",
        lastOperation: effectiveOperation,
        error,
      });
      pending = undefined;
      throw error;
    });
    return pending;
  };
  let disposed = false;
  const revalidate = (): Promise<RuntimePage<TItem>> =>
    execute(current.loaded ? "refresh" : "initial");
  const scheduleRevalidation = (): void => {
    queueMicrotask(() => {
      if (!disposed) void revalidate().catch(() => undefined);
    });
  };
  const connectivityUnsubscribe = options.revalidation?.connectivity.subscribe((status) => {
    if (disposed || current.revalidation === undefined) return;
    const nextRevalidation = {
      ...current.revalidation,
      connectivity: status,
    };
    nextRevalidation.stale = runtimeCollectionIsStale(nextRevalidation, options.revalidation!);
    publish({
      ...current,
      revision: current.revision + 1,
      revalidation: nextRevalidation,
    });
    if (status === "online" && runtimeCollectionShouldRevalidate(
      options.revalidation!.onReconnect ?? "stale",
      nextRevalidation.stale,
    )) scheduleRevalidation();
  });
  if (options.checkpoint !== undefined && options.revalidation !== undefined &&
    options.revalidation.connectivity.read() === "online" &&
    runtimeCollectionShouldRevalidate(
      options.revalidation.onHydrate ?? "stale",
      current.revalidation?.stale ?? false,
    )) scheduleRevalidation();
  return {
    kind: "runtimeReactiveValue",
    collectionId: options.id,
    get snapshot() {
      return current;
    },
    read: () => current.page,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    loadInitial: () => execute("initial"),
    append: () => execute("append"),
    prepend: () => execute("prepend"),
    refresh: () => execute("refresh"),
    revalidate,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      connectivityUnsubscribe?.();
      listeners.clear();
    },
    applyOptimisticUpdate: (update, optimism) => {
      assertRuntimeCollectionOptimism(optimism);
      const items = update(current.page.items);
      if (!Array.isArray(items)) {
        throw new RuntimeCollectionReconciliationError(
          "Optimistic collection updates must return an items array",
        );
      }
      if (current.window !== undefined &&
        items.length > current.window.maxRetainedItems) {
        throw new RuntimeCollectionReconciliationError(
          "Optimistic collection update exceeds maxRetainedItems",
        );
      }
      const page: RuntimePage<TItem> = {
        ...current.page,
        items: [...items],
      };
      publish({
        ...current,
        revision: current.revision + 1,
        page,
        optimism,
      });
      return page;
    },
    setScrollAnchor: (anchor) => {
      if (anchor !== undefined) {
        assertRuntimeCollectionAnchor(anchor, options.id);
        const retained = createRuntimeCollectionIdentities(current.page.items).some(
          (identity) => identity.stable && identity.identity === anchor.itemIdentity,
        );
        if (!retained) {
          throw new RuntimeCollectionPersistenceError(
            `Scroll anchor is not retained by collection ${options.id}`,
          );
        }
      }
      if (current.restorationAnchor?.itemIdentity === anchor?.itemIdentity &&
        current.restorationAnchor?.logicalIndex === anchor?.logicalIndex) return;
      publish({
        ...current,
        revision: current.revision + 1,
        restorationAnchor: anchor,
      });
    },
    createCheckpoint: (clock = Date.now) => {
      if (!current.loaded) {
        throw new RuntimeCollectionPersistenceError(
          `Cannot checkpoint unloaded collection ${options.id}`,
        );
      }
      return {
        schemaVersion: 1,
        collectionId: options.id,
        strategy: "offset",
        savedAt: clock(),
        pageSize: current.page.pageInfo.limit,
        items: [...current.page.items],
        continuation: { ...current.page.pageInfo },
        ...(current.window === undefined ? {} : { window: { ...current.window } }),
        ...(current.restorationAnchor === undefined
          ? {}
          : { anchor: { ...current.restorationAnchor } }),
      };
    },
  };
}

function assertRuntimeCursorPage<TItem>(
  page: RuntimeCursorPage<TItem>,
  requestedCursor: string | undefined,
  operation: RuntimeCollectionLoadOperation,
): void {
  if (!Array.isArray(page.items)) {
    throw new RuntimePaginationError("Cursor collection results require an items array");
  }
  if (!Number.isInteger(page.pageInfo.limit) || page.pageInfo.limit <= 0) {
    throw new RuntimePaginationError("Cursor collection pageInfo.limit must be positive");
  }
  if (typeof page.pageInfo.hasMore !== "boolean") {
    throw new RuntimePaginationError("Cursor collection pageInfo.hasMore must be boolean");
  }
  if (page.pageInfo.hasPrevious !== undefined &&
    typeof page.pageInfo.hasPrevious !== "boolean") {
    throw new RuntimePaginationError("Cursor collection pageInfo.hasPrevious must be boolean");
  }
  if (page.pageInfo.startCursor !== undefined && page.pageInfo.startCursor.length === 0) {
    throw new RuntimePaginationError("Cursor collection startCursor must not be empty");
  }
  if (page.pageInfo.endCursor !== undefined && page.pageInfo.endCursor.length === 0) {
    throw new RuntimePaginationError("Cursor collection endCursor must not be empty");
  }
  if (page.pageInfo.hasMore && page.pageInfo.endCursor === undefined) {
    throw new RuntimePaginationError(
      "Cursor collection results with hasMore require an endCursor",
    );
  }
  if (page.pageInfo.hasMore && page.pageInfo.endCursor === requestedCursor) {
    if (operation !== "prepend") {
      throw new RuntimePaginationError("Cursor collection continuation did not advance");
    }
  }
  if (page.pageInfo.hasPrevious && page.pageInfo.startCursor === undefined) {
    throw new RuntimePaginationError(
      "Cursor collection results with hasPrevious require a startCursor",
    );
  }
  if (operation === "prepend" && page.pageInfo.hasPrevious &&
    page.pageInfo.startCursor === requestedCursor) {
    throw new RuntimePaginationError("Cursor collection previous continuation did not advance");
  }
}

export function createRuntimeCursorCollection<TItem>(
  options: RuntimeCursorCollectionOptions<TItem>,
): RuntimeCursorCollection<TItem> {
  if (!options.id) throw new RuntimePaginationError("Cursor collections require an id");
  if (!Number.isInteger(options.pageSize) || options.pageSize <= 0) {
    throw new RuntimePaginationError("Cursor collection pageSize must be positive");
  }
  if (options.initialCursor !== undefined && options.initialCursor.length === 0) {
    throw new RuntimePaginationError("Cursor collection initialCursor must not be empty");
  }
  assertPrefetchAheadItems(options.prefetchAheadItems);
  assertPrefetchBehindItems(options.prefetchBehindItems);
  assertMaxRetainedItems(options.maxRetainedItems);
  assertRuntimeRevalidationPolicy(options.revalidation);
  if (options.checkpoint !== undefined) {
    assertRuntimeCheckpointBase(
      options.checkpoint,
      options.id,
      "cursor",
      options.pageSize,
      options.maxRetainedItems,
    );
    assertRuntimeCursorPage(
      { items: options.checkpoint.items, pageInfo: options.checkpoint.continuation },
      undefined,
      "refresh",
    );
  }
  const listeners = new Set<() => void>();
  const initial: RuntimeCursorCollectionSnapshot<TItem> = {
    revision: 0,
    loaded: false,
    phase: "idle",
    strategy: "cursor",
    ...(options.revalidation === undefined
      ? {}
      : {
          revalidation: {
            source: "empty",
            connectivity: options.revalidation.connectivity.read(),
            stale: false,
          },
        }),
    ...(options.prefetchAheadItems === undefined
      ? {}
      : { prefetchAheadItems: options.prefetchAheadItems }),
    ...(options.prefetchBehindItems === undefined
      ? {}
      : { prefetchBehindItems: options.prefetchBehindItems }),
    ...(options.maxRetainedItems === undefined
      ? {}
      : {
          window: {
            maxRetainedItems: options.maxRetainedItems,
            startIndex: 0,
            evictedBefore: 0,
            evictedAfter: 0,
            lastEvictedCount: 0,
          },
        }),
    page: {
      items: [],
      pageInfo: { limit: options.pageSize, hasMore: true },
    },
  };
  let current: RuntimeCursorCollectionSnapshot<TItem> = options.checkpoint === undefined
    ? initial
    : {
        revision: 0,
        loaded: true,
        phase: "idle",
        strategy: "cursor",
        ...(options.revalidation === undefined
          ? {}
          : {
              revalidation: {
                source: "checkpoint",
                connectivity: options.revalidation.connectivity.read(),
                stale: runtimeCollectionIsStale({
                  source: "checkpoint",
                  connectivity: options.revalidation.connectivity.read(),
                  stale: false,
                  savedAt: options.checkpoint.savedAt,
                }, options.revalidation),
                savedAt: options.checkpoint.savedAt,
              },
            }),
        ...(options.prefetchAheadItems === undefined
          ? {}
          : { prefetchAheadItems: options.prefetchAheadItems }),
        ...(options.prefetchBehindItems === undefined
          ? {}
          : { prefetchBehindItems: options.prefetchBehindItems }),
        ...(options.checkpoint.window === undefined
          ? {}
          : { window: options.checkpoint.window }),
        ...(options.checkpoint.anchor === undefined
          ? {}
          : { restorationAnchor: options.checkpoint.anchor }),
        page: {
          items: [...options.checkpoint.items],
          pageInfo: { ...options.checkpoint.continuation },
        },
      };
  let pending: Promise<RuntimeCursorPage<TItem>> | undefined;
  const publish = (next: RuntimeCursorCollectionSnapshot<TItem>): void => {
    current = next;
    for (const listener of listeners) {
      try {
        listener();
      } catch {
        // Collection transitions must not be interrupted by a UI observer.
      }
    }
  };
  const execute = (
    operation: RuntimeCollectionLoadOperation,
  ): Promise<RuntimeCursorPage<TItem>> => {
    if (options.revalidation?.connectivity.read() === "offline") {
      return Promise.resolve(current.page);
    }
    if (pending) return pending;
    if (operation === "append" && current.loaded && !current.page.pageInfo.hasMore) {
      return Promise.resolve(current.page);
    }
    if (operation === "prepend" && current.loaded &&
      !current.page.pageInfo.hasPrevious) {
      return Promise.resolve(current.page);
    }
    const effectiveOperation = (operation === "append" || operation === "prepend") &&
      !current.loaded
      ? "initial"
      : operation;
    const before = current;
    const cursor = effectiveOperation === "append"
      ? before.page.pageInfo.endCursor
      : effectiveOperation === "prepend"
        ? before.page.pageInfo.startCursor
        : options.initialCursor;
    publish({
      ...before,
      revision: before.revision + 1,
      phase: effectiveOperation,
      lastOperation: effectiveOperation,
      error: undefined,
    });
    pending = Promise.resolve().then(() => options.load({
      operation: effectiveOperation,
      ...(cursor === undefined ? {} : { cursor }),
      limit: before.page.pageInfo.limit,
      current: before.page,
    })).then((page) => {
      assertRuntimeCursorPage(page, cursor, effectiveOperation);
      const reconciliation = effectiveOperation === "refresh" && before.loaded &&
        options.reconciliation !== undefined
        ? reconcileRuntimeCollectionItems(
            before.page.items,
            page.items,
            options.reconciliation,
          )
        : undefined;
      const authoritativeItems = reconciliation?.items ?? page.items;
      const combinedItems = effectiveOperation === "append"
        ? [...before.page.items, ...page.items]
        : effectiveOperation === "prepend"
          ? [...page.items, ...before.page.items]
          : [...authoritativeItems];
      const combinedStartIndex = effectiveOperation === "prepend"
        ? (before.window?.startIndex ?? 0) - page.items.length
        : effectiveOperation === "append"
          ? before.window?.startIndex ?? 0
          : 0;
      const retained = retainCollectionWindow(
        combinedItems,
        options.maxRetainedItems,
        combinedStartIndex,
        effectiveOperation,
        before.window,
      );
      const pageInfo: RuntimeCursorPageInfo = effectiveOperation === "append"
        ? {
            ...page.pageInfo,
            ...(before.page.pageInfo.hasPrevious === undefined
              ? {}
              : { hasPrevious: before.page.pageInfo.hasPrevious }),
            ...(before.page.pageInfo.startCursor === undefined
              ? {}
              : { startCursor: before.page.pageInfo.startCursor }),
          }
        : effectiveOperation === "prepend"
          ? {
              ...page.pageInfo,
              hasMore: before.page.pageInfo.hasMore,
              ...(before.page.pageInfo.endCursor === undefined
                ? {}
                : { endCursor: before.page.pageInfo.endCursor }),
            }
          : page.pageInfo;
      const nextPage: RuntimeCursorPage<TItem> = {
        items: retained.items,
        pageInfo,
      };
      publish({
        revision: current.revision + 1,
        loaded: true,
        phase: "idle",
        lastOperation: effectiveOperation,
        strategy: "cursor",
        ...(options.revalidation === undefined
          ? {}
          : {
              revalidation: {
                source: "network",
                connectivity: options.revalidation.connectivity.read(),
                stale: false,
                revalidatedAt: (options.revalidation.clock ?? Date.now)(),
              },
            }),
        ...(options.prefetchAheadItems === undefined
          ? {}
          : { prefetchAheadItems: options.prefetchAheadItems }),
        ...(options.prefetchBehindItems === undefined
          ? {}
          : { prefetchBehindItems: options.prefetchBehindItems }),
        ...(retained.window === undefined ? {} : { window: retained.window }),
        ...(reconciliation === undefined ? {} : { reconciliation: reconciliation.diff }),
        ...(resolveRuntimeCollectionAnchor(
          before.restorationAnchor,
          nextPage.items,
          retained.window?.startIndex ?? 0,
        ) === undefined
          ? {}
          : {
              restorationAnchor: resolveRuntimeCollectionAnchor(
                before.restorationAnchor,
                nextPage.items,
                retained.window?.startIndex ?? 0,
              ),
            }),
        page: nextPage,
      });
      pending = undefined;
      return nextPage;
    }).catch((error: unknown) => {
      publish({
        ...current,
        revision: current.revision + 1,
        phase: "error",
        lastOperation: effectiveOperation,
        error,
      });
      pending = undefined;
      throw error;
    });
    return pending;
  };
  let cursorDisposed = false;
  const cursorRevalidate = (): Promise<RuntimeCursorPage<TItem>> =>
    execute(current.loaded ? "refresh" : "initial");
  const scheduleCursorRevalidation = (): void => {
    queueMicrotask(() => {
      if (!cursorDisposed) void cursorRevalidate().catch(() => undefined);
    });
  };
  const cursorConnectivityUnsubscribe = options.revalidation?.connectivity.subscribe((status) => {
    if (cursorDisposed || current.revalidation === undefined) return;
    const nextRevalidation = {
      ...current.revalidation,
      connectivity: status,
    };
    nextRevalidation.stale = runtimeCollectionIsStale(nextRevalidation, options.revalidation!);
    publish({
      ...current,
      revision: current.revision + 1,
      revalidation: nextRevalidation,
    });
    if (status === "online" && runtimeCollectionShouldRevalidate(
      options.revalidation!.onReconnect ?? "stale",
      nextRevalidation.stale,
    )) scheduleCursorRevalidation();
  });
  if (options.checkpoint !== undefined && options.revalidation !== undefined &&
    options.revalidation.connectivity.read() === "online" &&
    runtimeCollectionShouldRevalidate(
      options.revalidation.onHydrate ?? "stale",
      current.revalidation?.stale ?? false,
    )) scheduleCursorRevalidation();
  return {
    kind: "runtimeReactiveValue",
    collectionId: options.id,
    get snapshot() {
      return current;
    },
    read: () => current.page,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    loadInitial: () => execute("initial"),
    append: () => execute("append"),
    prepend: () => execute("prepend"),
    refresh: () => execute("refresh"),
    revalidate: cursorRevalidate,
    dispose: () => {
      if (cursorDisposed) return;
      cursorDisposed = true;
      cursorConnectivityUnsubscribe?.();
      listeners.clear();
    },
    applyOptimisticUpdate: (update, optimism) => {
      assertRuntimeCollectionOptimism(optimism);
      const items = update(current.page.items);
      if (!Array.isArray(items)) {
        throw new RuntimeCollectionReconciliationError(
          "Optimistic collection updates must return an items array",
        );
      }
      if (current.window !== undefined &&
        items.length > current.window.maxRetainedItems) {
        throw new RuntimeCollectionReconciliationError(
          "Optimistic collection update exceeds maxRetainedItems",
        );
      }
      const page: RuntimeCursorPage<TItem> = {
        ...current.page,
        items: [...items],
      };
      publish({
        ...current,
        revision: current.revision + 1,
        page,
        optimism,
      });
      return page;
    },
    setScrollAnchor: (anchor) => {
      if (anchor !== undefined) {
        assertRuntimeCollectionAnchor(anchor, options.id);
        const retained = createRuntimeCollectionIdentities(current.page.items).some(
          (identity) => identity.stable && identity.identity === anchor.itemIdentity,
        );
        if (!retained) {
          throw new RuntimeCollectionPersistenceError(
            `Scroll anchor is not retained by collection ${options.id}`,
          );
        }
      }
      if (current.restorationAnchor?.itemIdentity === anchor?.itemIdentity &&
        current.restorationAnchor?.logicalIndex === anchor?.logicalIndex) return;
      publish({
        ...current,
        revision: current.revision + 1,
        restorationAnchor: anchor,
      });
    },
    createCheckpoint: (clock = Date.now) => {
      if (!current.loaded) {
        throw new RuntimeCollectionPersistenceError(
          `Cannot checkpoint unloaded collection ${options.id}`,
        );
      }
      return {
        schemaVersion: 1,
        collectionId: options.id,
        strategy: "cursor",
        savedAt: clock(),
        pageSize: current.page.pageInfo.limit,
        items: [...current.page.items],
        continuation: { ...current.page.pageInfo },
        ...(current.window === undefined ? {} : { window: { ...current.window } }),
        ...(current.restorationAnchor === undefined
          ? {}
          : { anchor: { ...current.restorationAnchor } }),
      };
    },
  };
}

function runtimeCollectionCheckpointKey(collectionId: string): string {
  return `slopmissle.collection.v1:${collectionId}`;
}

function checkpointRecord(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new RuntimeCollectionPersistenceError(`Invalid ${label} in collection checkpoint`);
  }
  return value as Record<string, unknown>;
}

function decodeCheckpointWindow(value: unknown): RuntimeCollectionWindow | undefined {
  if (value === undefined) return undefined;
  const record = checkpointRecord(value, "window");
  return {
    maxRetainedItems: record.maxRetainedItems as number,
    startIndex: record.startIndex as number,
    evictedBefore: record.evictedBefore as number,
    evictedAfter: record.evictedAfter as number,
    lastEvictedCount: record.lastEvictedCount as number,
    ...(record.lastEvictedEdge === undefined
      ? {}
      : { lastEvictedEdge: record.lastEvictedEdge as "start" | "end" }),
  };
}

function decodeCheckpointAnchor(value: unknown): RuntimeCollectionScrollAnchor | undefined {
  if (value === undefined) return undefined;
  const record = checkpointRecord(value, "anchor");
  return {
    collectionId: record.collectionId as string,
    itemIdentity: record.itemIdentity as string,
    logicalIndex: record.logicalIndex as number,
  };
}

export async function persistRuntimeCollectionCheckpoint<TItem>(
  port: RuntimeCollectionPersistencePort,
  collection: RuntimeIncrementalCollection<TItem>,
  codec: RuntimeCollectionItemCodec<TItem>,
  options: { key?: string | undefined; clock?: (() => number) | undefined } = {},
): Promise<RuntimeCollectionCheckpoint<TItem>> {
  const checkpoint = collection.createCheckpoint(options.clock ?? Date.now);
  try {
    const encoded = JSON.stringify({
      ...checkpoint,
      items: checkpoint.items.map((item) => codec.encode(item)),
    });
    await port.write(
      options.key ?? runtimeCollectionCheckpointKey(collection.collectionId),
      encoded,
    );
    return checkpoint;
  } catch (error) {
    throw new RuntimeCollectionPersistenceError(
      `Could not persist collection ${collection.collectionId}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
}

export async function loadRuntimeCollectionCheckpoint<TItem>(
  port: RuntimeCollectionPersistencePort,
  collectionId: string,
  codec: RuntimeCollectionItemCodec<TItem>,
  options: RuntimeCollectionCheckpointLoadOptions = {},
): Promise<RuntimeCollectionCheckpoint<TItem> | undefined> {
  if (!collectionId) {
    throw new RuntimeCollectionPersistenceError("Collection checkpoint requires an id");
  }
  if (options.maxAgeMs !== undefined &&
    (!Number.isInteger(options.maxAgeMs) || options.maxAgeMs <= 0)) {
    throw new RuntimeCollectionPersistenceError("Collection checkpoint maxAgeMs must be positive");
  }
  const key = options.key ?? runtimeCollectionCheckpointKey(collectionId);
  const encoded = await port.read(key);
  if (encoded === undefined) return undefined;
  try {
    const record = checkpointRecord(JSON.parse(encoded), "root");
    if (!Array.isArray(record.items)) {
      throw new RuntimeCollectionPersistenceError("Collection checkpoint items must be an array");
    }
    const items = record.items.map((item) => codec.decode(item));
    const continuation = checkpointRecord(record.continuation, "continuation");
    const common = {
      schemaVersion: record.schemaVersion as 1,
      collectionId: record.collectionId as string,
      savedAt: record.savedAt as number,
      pageSize: record.pageSize as number,
      items,
      ...(record.window === undefined
        ? {}
        : { window: decodeCheckpointWindow(record.window) }),
      ...(record.anchor === undefined
        ? {}
        : { anchor: decodeCheckpointAnchor(record.anchor) }),
    };
    const checkpoint: RuntimeCollectionCheckpoint<TItem> = record.strategy === "offset"
      ? {
          ...common,
          strategy: "offset",
          continuation: {
            limit: continuation.limit as number,
            offset: continuation.offset as number,
            hasMore: continuation.hasMore as boolean,
            ...(continuation.hasPrevious === undefined
              ? {}
              : { hasPrevious: continuation.hasPrevious as boolean }),
          },
        }
      : record.strategy === "cursor"
        ? {
            ...common,
            strategy: "cursor",
            continuation: {
              limit: continuation.limit as number,
              hasMore: continuation.hasMore as boolean,
              ...(continuation.hasPrevious === undefined
                ? {}
                : { hasPrevious: continuation.hasPrevious as boolean }),
              ...(continuation.startCursor === undefined
                ? {}
                : { startCursor: continuation.startCursor as string }),
              ...(continuation.endCursor === undefined
                ? {}
                : { endCursor: continuation.endCursor as string }),
            },
          }
        : (() => {
            throw new RuntimeCollectionPersistenceError(
              `Unknown collection checkpoint strategy ${String(record.strategy)}`,
            );
          })();
    assertRuntimeCheckpointBase(
      checkpoint,
      collectionId,
      checkpoint.strategy,
      checkpoint.pageSize,
      undefined,
    );
    if (checkpoint.strategy === "offset") {
      assertRuntimePage({ items: checkpoint.items, pageInfo: checkpoint.continuation });
    } else {
      assertRuntimeCursorPage(
        { items: checkpoint.items, pageInfo: checkpoint.continuation },
        undefined,
        "refresh",
      );
    }
    const clock = options.clock ?? Date.now;
    if (options.maxAgeMs !== undefined &&
      clock() - checkpoint.savedAt > options.maxAgeMs) {
      await port.remove(key);
      return undefined;
    }
    return checkpoint;
  } catch (error) {
    if (error instanceof RuntimeCollectionPersistenceError) throw error;
    throw new RuntimeCollectionPersistenceError(
      `Could not rehydrate collection ${collectionId}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
}

export async function removeRuntimeCollectionCheckpoint(
  port: RuntimeCollectionPersistencePort,
  collectionId: string,
  key = runtimeCollectionCheckpointKey(collectionId),
): Promise<void> {
  await port.remove(key);
}

export interface RuntimeCollectionMutationEntry<TCommand> {
  id: string;
  command: TCommand;
  enqueuedAt: number;
  attempts: number;
  resolution?: "overwrite" | "merge" | undefined;
  retryAt?: number | undefined;
  dependsOn?: readonly string[] | undefined;
  compactedCount?: number | undefined;
  partition?: string | undefined;
}

export interface RuntimeCollectionMutationDeadLetter<TCommand> {
  entry: RuntimeCollectionMutationEntry<TCommand>;
  reason: "retry-exhausted" | "permanent" | "dependency-failed";
  failedAt: number;
  message?: string | undefined;
}

export interface RuntimeCollectionMutationCheckpoint<TCommand> {
  schemaVersion: 1;
  collectionId: string;
  savedAt: number;
  entries: readonly RuntimeCollectionMutationEntry<TCommand>[];
  deadLetters?: readonly RuntimeCollectionMutationDeadLetter<TCommand>[] | undefined;
}

export interface RuntimeCollectionMutationPolicy<TItem, TCommand, TResult> {
  apply(items: readonly TItem[], command: TCommand): readonly TItem[];
  commit?(
    items: readonly TItem[],
    command: TCommand,
    result: TResult,
  ): readonly TItem[];
  rollback?(
    items: readonly TItem[],
    command: TCommand,
  ): readonly TItem[];
}

export type RuntimeCollectionMutationFailureKind =
  | "retryable"
  | "conflict"
  | "permanent";

export type RuntimeCollectionMutationFailure<TConflict> =
  | { kind: "retryable"; message?: string | undefined }
  | { kind: "conflict"; conflict: TConflict; message?: string | undefined }
  | { kind: "permanent"; message?: string | undefined };

export interface RuntimeCollectionMutationFailureContext<TCommand> {
  mutationId: string;
  command: TCommand;
  attempt: number;
}

export interface RuntimeCollectionMutationMergeContext<TItem, TCommand, TConflict> {
  items: readonly TItem[];
  command: TCommand;
  conflict: TConflict;
  mutationId: string;
}

export interface RuntimeCollectionMutationMergeResult<TItem, TCommand> {
  command: TCommand;
  items: readonly TItem[];
}

export interface RuntimeCollectionMutationFailurePolicy<TItem, TCommand, TConflict> {
  classify(
    error: unknown,
    context: RuntimeCollectionMutationFailureContext<TCommand>,
  ): RuntimeCollectionMutationFailure<TConflict>;
  merge?(
    context: RuntimeCollectionMutationMergeContext<TItem, TCommand, TConflict>,
  ): RuntimeCollectionMutationMergeResult<TItem, TCommand>;
}

export interface RuntimeCollectionMutationConflict<TCommand, TConflict> {
  mutationId: string;
  command: TCommand;
  conflict: TConflict;
  message?: string | undefined;
}

export interface RuntimeCollectionMutationRetryRequest {
  collectionId: string;
  mutationId: string;
  runAt: number;
}

export interface RuntimeCollectionMutationRetryRegistration {
  cancel(): void;
}

export interface RuntimeCollectionMutationRetryScheduler {
  schedule(
    request: RuntimeCollectionMutationRetryRequest,
    fire: () => Promise<void>,
  ): RuntimeCollectionMutationRetryRegistration;
}

export interface RuntimeCollectionMutationRetryPolicy {
  maxAttempts: number;
  delayMs(context: {
    mutationId: string;
    attempt: number;
  }): number;
  scheduler: RuntimeCollectionMutationRetryScheduler;
  deadLetterPermanent?: boolean | undefined;
}

export interface RuntimeCollectionMutationEnqueueOptions {
  dependsOn?: readonly string[] | undefined;
}

export interface RuntimeCollectionMutationCompactionContext<TItem, TCommand> {
  items: readonly TItem[];
  retained: TCommand;
  incoming: TCommand;
  mutationId: string;
}

export interface RuntimeCollectionMutationCompactionResult<TItem, TCommand> {
  command: TCommand;
  items: readonly TItem[];
}

export interface RuntimeCollectionMutationCompactionPolicy<TItem, TCommand> {
  key(command: TCommand): string | undefined;
  compact(
    context: RuntimeCollectionMutationCompactionContext<TItem, TCommand>,
  ): RuntimeCollectionMutationCompactionResult<TItem, TCommand> | undefined;
}

export interface RuntimeCollectionMutationBatchRequest<TCommand> {
  mutationId: string;
  command: TCommand;
  attempt: number;
  resolution?: "overwrite" | "merge" | undefined;
}

export interface RuntimeCollectionMutationAcknowledgement<TResult> {
  mutationId: string;
  result: TResult;
}

export interface RuntimeCollectionMutationBatchResult<TResult> {
  acknowledgements: readonly RuntimeCollectionMutationAcknowledgement<TResult>[];
  failure?: {
    mutationId: string;
    error: unknown;
  } | undefined;
}

export interface RuntimeCollectionMutationBatchPolicy<TCommand, TResult> {
  maxSize: number;
  key?(command: TCommand): string | undefined;
  execute(
    requests: readonly RuntimeCollectionMutationBatchRequest<TCommand>[],
  ): Promise<RuntimeCollectionMutationBatchResult<TResult>>;
}

export interface RuntimeCollectionMutationPartitionPolicy<TCommand> {
  key(command: TCommand): string;
  maxConcurrent: number;
}

export interface RuntimeCollectionMutationAdmissionPolicy {
  maxPending: number;
  maxPendingPerPartition?: number | undefined;
  fairness?: "fifo" | "round-robin" | undefined;
}

export type RuntimeCollectionMutationQueueMode =
  | "running"
  | "admission-paused"
  | "replay-paused"
  | "draining"
  | "maintenance";

export interface RuntimeCollectionMutationDrainResult {
  complete: boolean;
  pending: number;
  blockedPartitions: number;
  deadLetters: number;
}

export interface RuntimeCollectionMutationQueueOptions<
  TItem,
  TCommand,
  TResult,
  TConflict = unknown,
> {
  collection: RuntimeIncrementalCollection<TItem>;
  connectivity: RuntimeConnectivitySource;
  persistence: RuntimeCollectionPersistencePort;
  codec: RuntimeCollectionItemCodec<TCommand>;
  policy: RuntimeCollectionMutationPolicy<TItem, TCommand, TResult>;
  execute(
    command: TCommand,
    context: {
      mutationId: string;
      attempt: number;
      resolution?: "overwrite" | "merge" | undefined;
    },
  ): Promise<TResult>;
  failurePolicy?: RuntimeCollectionMutationFailurePolicy<
    TItem,
    TCommand,
    TConflict
  > | undefined;
  retryPolicy?: RuntimeCollectionMutationRetryPolicy | undefined;
  compaction?: RuntimeCollectionMutationCompactionPolicy<TItem, TCommand> | undefined;
  batch?: RuntimeCollectionMutationBatchPolicy<TCommand, TResult> | undefined;
  partition?: RuntimeCollectionMutationPartitionPolicy<TCommand> | undefined;
  admission?: RuntimeCollectionMutationAdmissionPolicy | undefined;
  checkpoint?: RuntimeCollectionMutationCheckpoint<TCommand> | undefined;
  reapplyCheckpoint?: boolean | undefined;
  key?: string | undefined;
  clock?: (() => number) | undefined;
  id?: (() => string) | undefined;
  autoReplay?: boolean | undefined;
}

export interface RuntimeCollectionMutationQueueSnapshot {
  pending: number;
  replaying: boolean;
  queueMode: RuntimeCollectionMutationQueueMode;
  failedMutationId?: string | undefined;
  failureKind?: RuntimeCollectionMutationFailureKind | undefined;
  nextRetryAt?: number | undefined;
  deadLetters?: number | undefined;
  blockedPartitions?: number | undefined;
  inFlightPartitions?: number | undefined;
  admissionAvailable?: number | undefined;
  saturatedPartitions?: number | undefined;
  rejectedAdmissions?: number | undefined;
}

export interface RuntimeCollectionMutationQueue<TCommand, TConflict = unknown> {
  readonly mode: RuntimeCollectionMutationQueueMode;
  readonly snapshot: RuntimeCollectionMutationQueueSnapshot;
  readonly entries: readonly RuntimeCollectionMutationEntry<TCommand>[];
  readonly deadLetters: readonly RuntimeCollectionMutationDeadLetter<TCommand>[];
  readonly conflict: RuntimeCollectionMutationConflict<TCommand, TConflict> | undefined;
  getConflict(
    mutationId: string,
  ): RuntimeCollectionMutationConflict<TCommand, TConflict> | undefined;
  enqueue(
    command: TCommand,
    options?: RuntimeCollectionMutationEnqueueOptions,
  ): Promise<RuntimeCollectionMutationEntry<TCommand>>;
  flush(): Promise<void>;
  pauseAdmission(): void;
  pauseReplay(): Promise<void>;
  enterMaintenance(): Promise<void>;
  drain(): Promise<RuntimeCollectionMutationDrainResult>;
  resume(): void;
  retry(mutationId?: string): Promise<void>;
  discard(mutationId: string): Promise<void>;
  overwrite(mutationId: string): Promise<void>;
  merge(mutationId: string): Promise<void>;
  redrive(mutationId: string): Promise<void>;
  removeDeadLetter(mutationId: string): Promise<void>;
  createCheckpoint(): RuntimeCollectionMutationCheckpoint<TCommand>;
  dispose(): void;
}

export class RuntimeCollectionMutationQueueError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RuntimeCollectionMutationQueueError";
  }
}

export class RuntimeCollectionMutationAdmissionError
  extends RuntimeCollectionMutationQueueError {
  constructor(
    message: string,
    readonly scope: "queue" | "partition",
    readonly limit: number,
  ) {
    super(message);
    this.name = "RuntimeCollectionMutationAdmissionError";
  }
}

export class RuntimeCollectionMutationOperationalError
  extends RuntimeCollectionMutationQueueError {
  constructor(message: string, readonly mode: RuntimeCollectionMutationQueueMode) {
    super(message);
    this.name = "RuntimeCollectionMutationOperationalError";
  }
}

function assertRuntimeCollectionMutationFailure<TConflict>(
  value: RuntimeCollectionMutationFailure<TConflict>,
): void {
  if (typeof value !== "object" || value === null ||
    (value.kind !== "retryable" && value.kind !== "conflict" && value.kind !== "permanent") ||
    (value.message !== undefined && typeof value.message !== "string") ||
    (value.kind === "conflict" && !("conflict" in value))) {
    throw new RuntimeCollectionMutationQueueError("Invalid mutation failure classification");
  }
}

function runtimeCollectionMutationKey(collectionId: string): string {
  return `slopmissle.collection.mutations.v1:${collectionId}`;
}

function assertRuntimeCollectionMutationCheckpoint<TCommand>(
  checkpoint: RuntimeCollectionMutationCheckpoint<TCommand>,
  collectionId: string,
): void {
  if (checkpoint.schemaVersion !== 1 || checkpoint.collectionId !== collectionId ||
    !Number.isFinite(checkpoint.savedAt) || checkpoint.savedAt < 0 ||
    !Array.isArray(checkpoint.entries) ||
    (checkpoint.deadLetters !== undefined && !Array.isArray(checkpoint.deadLetters))) {
    throw new RuntimeCollectionMutationQueueError(
      `Invalid mutation checkpoint for collection ${collectionId}`,
    );
  }
  const ids = new Set<string>();
  const activeIds = new Set(checkpoint.entries.map((entry) => entry.id));
  for (const entry of checkpoint.entries) {
    const dependencies = entry.dependsOn ?? [];
    if (!entry.id || ids.has(entry.id) || !Number.isFinite(entry.enqueuedAt) ||
      entry.enqueuedAt < 0 || !Number.isInteger(entry.attempts) || entry.attempts < 0 ||
      (entry.resolution !== undefined && entry.resolution !== "overwrite" &&
        entry.resolution !== "merge") ||
      (entry.retryAt !== undefined &&
        (!Number.isFinite(entry.retryAt) || entry.retryAt < 0)) ||
      (entry.compactedCount !== undefined &&
        (!Number.isInteger(entry.compactedCount) || entry.compactedCount < 1)) ||
      (entry.partition !== undefined && !entry.partition) ||
      !Array.isArray(dependencies) || dependencies.some((dependency) =>
        !dependency || dependency === entry.id || !activeIds.has(dependency)) ||
      new Set(dependencies).size !== dependencies.length) {
      throw new RuntimeCollectionMutationQueueError(
        `Invalid mutation entry for collection ${collectionId}`,
      );
    }
    ids.add(entry.id);
  }
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (entryId: string): void => {
    if (visiting.has(entryId)) {
      throw new RuntimeCollectionMutationQueueError(
        `Mutation dependency cycle in collection ${collectionId}`,
      );
    }
    if (visited.has(entryId)) return;
    visiting.add(entryId);
    const entry = checkpoint.entries.find((candidate) => candidate.id === entryId)!;
    for (const dependency of entry.dependsOn ?? []) visit(dependency);
    visiting.delete(entryId);
    visited.add(entryId);
  };
  for (const entry of checkpoint.entries) visit(entry.id);
  for (const deadLetter of checkpoint.deadLetters ?? []) {
    const entry = deadLetter.entry;
    if (!entry || !entry.id || ids.has(entry.id) ||
      (deadLetter.reason !== "retry-exhausted" && deadLetter.reason !== "permanent" &&
        deadLetter.reason !== "dependency-failed") ||
      !Number.isFinite(deadLetter.failedAt) || deadLetter.failedAt < 0 ||
      (deadLetter.message !== undefined && typeof deadLetter.message !== "string") ||
      !Number.isFinite(entry.enqueuedAt) || entry.enqueuedAt < 0 ||
      !Number.isInteger(entry.attempts) || entry.attempts < 0 || entry.retryAt !== undefined ||
      (entry.resolution !== undefined && entry.resolution !== "overwrite" &&
        entry.resolution !== "merge") ||
      (entry.compactedCount !== undefined &&
        (!Number.isInteger(entry.compactedCount) || entry.compactedCount < 1)) ||
      (entry.partition !== undefined && !entry.partition) ||
      (entry.dependsOn !== undefined && (!Array.isArray(entry.dependsOn) ||
        entry.dependsOn.some((dependency: unknown) => !dependency)))) {
      throw new RuntimeCollectionMutationQueueError(
        `Invalid dead letter for collection ${collectionId}`,
      );
    }
    ids.add(entry.id);
  }
}

export async function loadRuntimeCollectionMutationCheckpoint<TCommand>(
  port: RuntimeCollectionPersistencePort,
  collectionId: string,
  codec: RuntimeCollectionItemCodec<TCommand>,
  key = runtimeCollectionMutationKey(collectionId),
): Promise<RuntimeCollectionMutationCheckpoint<TCommand> | undefined> {
  const encoded = await port.read(key);
  if (encoded === undefined) return undefined;
  try {
    const record = checkpointRecord(JSON.parse(encoded), "mutation queue");
    if (!Array.isArray(record.entries)) {
      throw new RuntimeCollectionMutationQueueError("Mutation checkpoint entries must be an array");
    }
    const decodeEntry = (value: unknown): RuntimeCollectionMutationEntry<TCommand> => {
      const entry = checkpointRecord(value, "mutation entry");
      return {
        id: entry.id as string,
        command: codec.decode(entry.command),
        enqueuedAt: entry.enqueuedAt as number,
        attempts: entry.attempts as number,
        ...(entry.resolution === undefined
          ? {}
          : { resolution: entry.resolution as "overwrite" | "merge" }),
        ...(entry.retryAt === undefined ? {} : { retryAt: entry.retryAt as number }),
        ...(entry.dependsOn === undefined
          ? {}
          : { dependsOn: entry.dependsOn as string[] }),
        ...(entry.compactedCount === undefined
          ? {}
          : { compactedCount: entry.compactedCount as number }),
        ...(entry.partition === undefined ? {} : { partition: entry.partition as string }),
      };
    };
    const encodedDeadLetters = record.deadLetters;
    if (encodedDeadLetters !== undefined && !Array.isArray(encodedDeadLetters)) {
      throw new RuntimeCollectionMutationQueueError("Mutation dead letters must be an array");
    }
    const checkpoint: RuntimeCollectionMutationCheckpoint<TCommand> = {
      schemaVersion: record.schemaVersion as 1,
      collectionId: record.collectionId as string,
      savedAt: record.savedAt as number,
      entries: record.entries.map(decodeEntry),
      ...(encodedDeadLetters === undefined
        ? {}
        : {
            deadLetters: encodedDeadLetters.map((value) => {
              const deadLetter = checkpointRecord(value, "mutation dead letter");
              return {
                entry: decodeEntry(deadLetter.entry),
                reason: deadLetter.reason as "retry-exhausted" | "permanent",
                failedAt: deadLetter.failedAt as number,
                ...(deadLetter.message === undefined
                  ? {}
                  : { message: deadLetter.message as string }),
              };
            }),
          }),
    };
    assertRuntimeCollectionMutationCheckpoint(checkpoint, collectionId);
    return checkpoint;
  } catch (error) {
    if (error instanceof RuntimeCollectionMutationQueueError) throw error;
    throw new RuntimeCollectionMutationQueueError(
      `Could not load mutation queue ${collectionId}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
}

export function createRuntimeCollectionMutationQueue<
  TItem,
  TCommand,
  TResult,
  TConflict = unknown,
>(
  options: RuntimeCollectionMutationQueueOptions<TItem, TCommand, TResult, TConflict>,
): RuntimeCollectionMutationQueue<TCommand, TConflict> {
  const collectionId = options.collection.collectionId;
  if (options.checkpoint !== undefined) {
    assertRuntimeCollectionMutationCheckpoint(options.checkpoint, collectionId);
  }
  if (options.retryPolicy !== undefined &&
    (!Number.isInteger(options.retryPolicy.maxAttempts) ||
      options.retryPolicy.maxAttempts < 1)) {
    throw new RuntimeCollectionMutationQueueError("Retry maxAttempts must be positive");
  }
  if (options.batch !== undefined &&
    (!Number.isInteger(options.batch.maxSize) || options.batch.maxSize < 1)) {
    throw new RuntimeCollectionMutationQueueError("Batch maxSize must be positive");
  }
  if (options.partition !== undefined &&
    (!Number.isInteger(options.partition.maxConcurrent) ||
      options.partition.maxConcurrent < 1)) {
    throw new RuntimeCollectionMutationQueueError(
      "Partition maxConcurrent must be positive",
    );
  }
  if (options.partition !== undefined && options.batch === undefined) {
    throw new RuntimeCollectionMutationQueueError(
      "Partitioned replay requires a batch policy",
    );
  }
  if (options.admission !== undefined &&
    (!Number.isInteger(options.admission.maxPending) ||
      options.admission.maxPending < 1 ||
      (options.admission.maxPendingPerPartition !== undefined &&
        (!Number.isInteger(options.admission.maxPendingPerPartition) ||
          options.admission.maxPendingPerPartition < 1)))) {
    throw new RuntimeCollectionMutationQueueError("Admission limits must be positive");
  }
  if (options.admission?.maxPendingPerPartition !== undefined &&
    options.partition === undefined) {
    throw new RuntimeCollectionMutationQueueError(
      "Per-partition admission requires a partition policy",
    );
  }
  if (options.admission?.fairness === "round-robin" && options.partition === undefined) {
    throw new RuntimeCollectionMutationQueueError(
      "Round-robin fairness requires a partition policy",
    );
  }
  const clock = options.clock ?? Date.now;
  const createId = options.id ?? (() => `${clock()}-${Math.random().toString(36).slice(2)}`);
  const key = options.key ?? runtimeCollectionMutationKey(collectionId);
  const entries: RuntimeCollectionMutationEntry<TCommand>[] = options.checkpoint?.entries.map(
    (entry) => ({ ...entry }),
  ) ?? [];
  const deadLetters: RuntimeCollectionMutationDeadLetter<TCommand>[] =
    options.checkpoint?.deadLetters?.map((deadLetter) => ({
      ...deadLetter,
      entry: { ...deadLetter.entry },
    })) ?? [];
  if (options.partition !== undefined) {
    for (const entry of entries) {
      const computedPartition = options.partition.key(entry.command);
      const partition = entry.partition ?? computedPartition;
      if (!partition) {
        throw new RuntimeCollectionMutationQueueError("Mutation partition key must not be empty");
      }
      if (entry.partition !== undefined && entry.partition !== computedPartition) {
        throw new RuntimeCollectionMutationQueueError(
          `Mutation ${entry.id} changed partition identity`,
        );
      }
      entry.partition = partition;
    }
  }
  let replaying = false;
  let admissionPaused = false;
  let replayPaused = false;
  let draining = false;
  type FailureState = {
    mutationId: string;
    classification: RuntimeCollectionMutationFailure<TConflict>;
  };
  const failures = new Map<string, FailureState>();
  let pendingFlush: Promise<void> | undefined;
  let pendingDrain: Promise<RuntimeCollectionMutationDrainResult> | undefined;
  const retryRegistrations = new Map<
    string,
    RuntimeCollectionMutationRetryRegistration
  >();
  const inFlightPartitions = new Set<string>();
  const fairPartitionRing: string[] = [];
  let rejectedAdmissions = 0;
  let disposed = false;
  const mode = (): RuntimeCollectionMutationQueueMode => {
    if (draining) return "draining";
    if (admissionPaused && replayPaused) return "maintenance";
    if (admissionPaused) return "admission-paused";
    if (replayPaused) return "replay-paused";
    return "running";
  };
  const partitionOf = (entry: RuntimeCollectionMutationEntry<TCommand>): string =>
    entry.partition ?? "__serial";
  const partitionPending = (partition: string): number =>
    entries.filter((entry) => partitionOf(entry) === partition).length;
  const saturatedPartitionCount = (): number => {
    const limit = options.admission?.maxPendingPerPartition;
    if (limit === undefined) return 0;
    const partitions = new Set(entries.map(partitionOf));
    return [...partitions].filter((partition) => partitionPending(partition) >= limit).length;
  };
  const blockedPartitionCount = (): number => new Set([
    ...failures.keys(),
    ...entries.filter((entry) => entry.retryAt !== undefined).map(partitionOf),
  ]).size;
  const firstFailure = (): FailureState | undefined => {
    for (const entry of entries) {
      const candidate = failures.get(partitionOf(entry));
      if (candidate !== undefined) return candidate;
    }
    return undefined;
  };
  const state = (): RuntimeCollectionMutationQueueSnapshot => {
    const head = entries.find((entry) => entry.retryAt !== undefined) ?? entries[0];
    const failure = firstFailure();
    return {
      pending: entries.length,
      replaying,
      queueMode: mode(),
      ...(failure !== undefined
        ? {
            failedMutationId: failure.mutationId,
            failureKind: failure.classification.kind,
          }
        : head?.retryAt === undefined
          ? {}
          : { failedMutationId: head.id, failureKind: "retryable" as const }),
      ...(head?.retryAt === undefined ? {} : { nextRetryAt: head.retryAt }),
      ...(options.retryPolicy === undefined && deadLetters.length === 0
        ? {}
        : { deadLetters: deadLetters.length }),
      ...(options.partition === undefined ? {} : {
        blockedPartitions: blockedPartitionCount(),
        inFlightPartitions: inFlightPartitions.size,
      }),
      ...(options.admission === undefined ? {} : {
        admissionAvailable: Math.max(0, options.admission.maxPending - entries.length),
        saturatedPartitions: saturatedPartitionCount(),
        rejectedAdmissions,
      }),
    };
  };
  const publish = (
    update: (items: readonly TItem[]) => readonly TItem[] = (items) => items,
  ): void => {
    options.collection.applyOptimisticUpdate(update, state());
  };
  const assertOperationalAdmission = (): void => {
    if (!admissionPaused) return;
    throw new RuntimeCollectionMutationOperationalError(
      `Mutation queue ${collectionId} is not accepting work while ${mode()}`,
      mode(),
    );
  };
  const assertAdmission = (partition: string): void => {
    const admission = options.admission;
    if (admission === undefined) return;
    let error: RuntimeCollectionMutationAdmissionError | undefined;
    if (entries.length >= admission.maxPending) {
      error = new RuntimeCollectionMutationAdmissionError(
        `Mutation queue ${collectionId} reached its pending limit`,
        "queue",
        admission.maxPending,
      );
    } else if (admission.maxPendingPerPartition !== undefined &&
      partitionPending(partition) >= admission.maxPendingPerPartition) {
      error = new RuntimeCollectionMutationAdmissionError(
        `Mutation partition ${partition} reached its pending limit`,
        "partition",
        admission.maxPendingPerPartition,
      );
    }
    if (error !== undefined) {
      rejectedAdmissions += 1;
      publish();
      throw error;
    }
  };
  const checkpoint = (): RuntimeCollectionMutationCheckpoint<TCommand> => ({
    schemaVersion: 1,
    collectionId,
    savedAt: clock(),
    entries: entries.map((entry) => ({ ...entry })),
    ...(deadLetters.length === 0
      ? {}
      : { deadLetters: deadLetters.map((deadLetter) => ({
          ...deadLetter,
          entry: { ...deadLetter.entry },
        })) }),
  });
  const encodeEntry = (entry: RuntimeCollectionMutationEntry<TCommand>) => ({
    ...entry,
    command: options.codec.encode(entry.command),
  });
  const persist = async (): Promise<void> => {
    if (entries.length === 0 && deadLetters.length === 0) {
      await options.persistence.remove(key);
      return;
    }
    const value = JSON.stringify({
      ...checkpoint(),
      entries: entries.map(encodeEntry),
      ...(deadLetters.length === 0
        ? {}
        : {
            deadLetters: deadLetters.map((deadLetter) => ({
              ...deadLetter,
              entry: encodeEntry(deadLetter.entry),
            })),
          }),
    });
    await options.persistence.write(key, value);
  };
  const retryableFailure = (error: unknown): RuntimeCollectionMutationFailure<TConflict> => ({
    kind: "retryable",
    ...(error instanceof Error && error.message ? { message: error.message } : {}),
  });
  const recordFailure = (
    entry: RuntimeCollectionMutationEntry<TCommand>,
    classification: RuntimeCollectionMutationFailure<TConflict>,
  ): void => {
    failures.set(partitionOf(entry), { mutationId: entry.id, classification });
    if (options.partition === undefined) replaying = false;
    publish();
  };
  const hasRecordedFailure = (mutationId: string): boolean =>
    [...failures.values()].some((failure) => failure.mutationId === mutationId);
  const cancelRetry = (partition?: string): void => {
    if (partition !== undefined) {
      retryRegistrations.get(partition)?.cancel();
      retryRegistrations.delete(partition);
      return;
    }
    for (const registration of retryRegistrations.values()) registration.cancel();
    retryRegistrations.clear();
  };
  const dependencyClosure = (mutationId: string): Set<string> => {
    const affected = new Set([mutationId]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const entry of entries) {
        if (!affected.has(entry.id) &&
          (entry.dependsOn ?? []).some((dependency) => affected.has(dependency))) {
          affected.add(entry.id);
          changed = true;
        }
      }
    }
    return affected;
  };
  const transitivelyDependsOn = (
    mutationId: string,
    dependencyId: string,
    visited = new Set<string>(),
  ): boolean => {
    if (mutationId === dependencyId) return true;
    if (visited.has(mutationId)) return false;
    visited.add(mutationId);
    const entry = entries.find((candidate) => candidate.id === mutationId);
    return (entry?.dependsOn ?? []).some((dependency) =>
      transitivelyDependsOn(dependency, dependencyId, visited));
  };
  const runnableEntry = (): RuntimeCollectionMutationEntry<TCommand> | undefined =>
    entries.find((entry) => (entry.dependsOn?.length ?? 0) === 0 &&
      entry.retryAt === undefined &&
      !failures.has(partitionOf(entry)) && !inFlightPartitions.has(partitionOf(entry)));
  const runnableBatch = (
    requestedPartition?: string,
  ): RuntimeCollectionMutationEntry<TCommand>[] => {
    const runnable = entries.filter((entry) =>
      (entry.dependsOn?.length ?? 0) === 0 &&
      entry.retryAt === undefined &&
      !failures.has(partitionOf(entry)) &&
      !inFlightPartitions.has(partitionOf(entry)) &&
      (requestedPartition === undefined || partitionOf(entry) === requestedPartition));
    const batch = options.batch;
    if (batch === undefined) return runnable.slice(0, 1);
    const first = runnable[0];
    if (first === undefined) return [];
    if (batch.key === undefined) return runnable.slice(0, batch.maxSize);
    const key = batch.key(first.command);
    if (key === undefined) return [first];
    return runnable.filter((entry) => batch.key!(entry.command) === key)
      .slice(0, batch.maxSize);
  };
  const failedEntry = (mutationId?: string): RuntimeCollectionMutationEntry<TCommand> | undefined => {
    if (mutationId !== undefined) {
      return entries.find((entry) => entry.id === mutationId &&
        (failures.get(partitionOf(entry))?.mutationId === mutationId ||
          entry.retryAt !== undefined ||
          (options.partition === undefined && entries[0]?.id === mutationId)));
    }
    const failure = firstFailure();
    return failure === undefined
      ? entries.find((entry) => entry.retryAt !== undefined) ?? entries[0]
      : entries.find((entry) => entry.id === failure.mutationId);
  };
  const conflictFor = (
    mutationId: string,
  ): RuntimeCollectionMutationConflict<TCommand, TConflict> | undefined => {
    const entry = entries.find((candidate) => candidate.id === mutationId);
    if (entry === undefined) return undefined;
    const currentFailure = failures.get(partitionOf(entry));
    if (currentFailure?.mutationId !== mutationId ||
      currentFailure.classification.kind !== "conflict") return undefined;
    const classification = currentFailure.classification;
    return {
      mutationId: entry.id,
      command: entry.command,
      conflict: classification.conflict,
      ...(classification.message === undefined ? {} : { message: classification.message }),
    };
  };
  let flush: () => Promise<void>;
  const armRetry = (entry: RuntimeCollectionMutationEntry<TCommand>): void => {
    const retryAt = entry.retryAt;
    const retryPolicy = options.retryPolicy;
    if (retryAt === undefined || retryPolicy === undefined || disposed || replayPaused) return;
    const partition = partitionOf(entry);
    cancelRetry(partition);
    retryRegistrations.set(partition, retryPolicy.scheduler.schedule({
      collectionId,
      mutationId: entry.id,
      runAt: retryAt,
    }, async () => {
      retryRegistrations.delete(partition);
      if (disposed || !entries.some((candidate) => candidate.id === entry.id) ||
        entry.retryAt === undefined) return;
      if (replayPaused) return;
      if (options.connectivity.read() === "offline") return;
      if (clock() < entry.retryAt) {
        armRetry(entry);
        return;
      }
      const previousFailure = failures.get(partition);
      const scheduledAt = entry.retryAt;
      delete entry.retryAt;
      failures.delete(partition);
      try {
        await persist();
      } catch (error) {
        entry.retryAt = scheduledAt;
        if (previousFailure !== undefined) failures.set(partition, previousFailure);
        recordFailure(entry, retryableFailure(error));
        try {
          armRetry(entry);
        } catch {
          // Preserve the persistence failure state; resume/reconnect can re-arm it later.
        }
        return;
      }
      publish();
      await flush().catch(() => undefined);
    }));
  };
  const moveToDeadLetter = async (
    entry: RuntimeCollectionMutationEntry<TCommand>,
    reason: RuntimeCollectionMutationDeadLetter<TCommand>["reason"],
    classification: RuntimeCollectionMutationFailure<TConflict>,
  ): Promise<void> => {
    const beforeItems = [...options.collection.read().items];
    const rollback = options.policy.rollback;
    const affectedIds = dependencyClosure(entry.id);
    const affectedEntries = entries.filter((candidate) => affectedIds.has(candidate.id));
    const rolledBackItems = rollback === undefined
      ? beforeItems
      : affectedEntries.reduce<readonly TItem[]>(
          (items, candidate) => rollback(items, candidate.command),
          beforeItems,
        );
    const partition = partitionOf(entry);
    const previousFailure = failures.get(partition);
    const previousEntries = [...entries];
    const previousDeadLetterCount = deadLetters.length;
    cancelRetry(partition);
    entries.splice(0, entries.length, ...entries.filter((candidate) =>
      !affectedIds.has(candidate.id)));
    for (const candidate of affectedEntries) {
      const deadEntry = { ...candidate };
      delete deadEntry.retryAt;
      deadLetters.push({
        entry: deadEntry,
        reason: candidate.id === entry.id ? reason : "dependency-failed",
        failedAt: clock(),
        ...(candidate.id === entry.id && classification.message !== undefined
          ? { message: classification.message }
          : candidate.id === entry.id
            ? {}
            : { message: `Dependency ${entry.id} failed` }),
      });
    }
    failures.delete(partition);
    try {
      await persist();
    } catch (error) {
      deadLetters.splice(previousDeadLetterCount);
      entries.splice(0, entries.length, ...previousEntries);
      if (previousFailure !== undefined) failures.set(partition, previousFailure);
      recordFailure(entry, retryableFailure(error));
      if (entry.retryAt !== undefined) armRetry(entry);
      throw error;
    }
    publish(() => rolledBackItems);
  };
  const scheduleRetry = async (
    entry: RuntimeCollectionMutationEntry<TCommand>,
    classification: RuntimeCollectionMutationFailure<TConflict>,
  ): Promise<void> => {
    const retryPolicy = options.retryPolicy!;
    const delayMs = retryPolicy.delayMs({
      mutationId: entry.id,
      attempt: entry.attempts,
    });
    if (!Number.isFinite(delayMs) || delayMs < 0) {
      const error = new RuntimeCollectionMutationQueueError(
        "Retry delay must be non-negative",
      );
      recordFailure(entry, { kind: "permanent", message: error.message });
      throw error;
    }
    entry.retryAt = clock() + delayMs;
    failures.set(partitionOf(entry), { mutationId: entry.id, classification });
    try {
      await persist();
    } catch (error) {
      delete entry.retryAt;
      recordFailure(entry, retryableFailure(error));
      throw error;
    }
    publish();
    try {
      armRetry(entry);
    } catch (error) {
      recordFailure(entry, retryableFailure(error));
      throw error;
    }
  };
  const handleExecutionFailure = async (
    entry: RuntimeCollectionMutationEntry<TCommand>,
    classification: RuntimeCollectionMutationFailure<TConflict>,
  ): Promise<"continue" | "stop"> => {
    const retryPolicy = options.retryPolicy;
    if (classification.kind === "conflict" || retryPolicy === undefined) {
      recordFailure(entry, classification);
      return "stop";
    }
    if (classification.kind === "permanent") {
      if (retryPolicy.deadLetterPermanent ?? true) {
        await moveToDeadLetter(entry, "permanent", classification);
        return "continue";
      }
      recordFailure(entry, classification);
      return "stop";
    }
    if (entry.attempts >= retryPolicy.maxAttempts) {
      await moveToDeadLetter(entry, "retry-exhausted", classification);
      return "continue";
    }
    await scheduleRetry(entry, classification);
    return "stop";
  };
  const classifyExecutionFailure = (
    entry: RuntimeCollectionMutationEntry<TCommand>,
    error: unknown,
  ): RuntimeCollectionMutationFailure<TConflict> => {
    try {
      const classification = options.failurePolicy?.classify(error, {
        mutationId: entry.id,
        command: entry.command,
        attempt: entry.attempts,
      }) ?? retryableFailure(error);
      assertRuntimeCollectionMutationFailure(classification);
      return classification;
    } catch (classificationError) {
      return {
        kind: "permanent",
        message: classificationError instanceof Error
          ? classificationError.message
          : String(classificationError),
      };
    }
  };
  const settleExecutionFailure = async (
    entry: RuntimeCollectionMutationEntry<TCommand>,
    error: unknown,
    classification = classifyExecutionFailure(entry, error),
  ): Promise<"continue" | "stop"> => {
    try {
      return await handleExecutionFailure(entry, classification);
    } catch (policyError) {
      if (!hasRecordedFailure(entry.id)) {
        recordFailure(entry, {
          kind: "permanent",
          message: policyError instanceof Error
            ? policyError.message
            : String(policyError),
        });
      }
      throw policyError;
    }
  };
  const commitAcknowledgements = async (
    acknowledgements: readonly {
      entry: RuntimeCollectionMutationEntry<TCommand>;
      result: TResult;
    }[],
  ): Promise<void> => {
    if (acknowledgements.length === 0) return;
    const beforeItems = [...options.collection.read().items];
    const previousEntries = entries.map((entry) => ({
      ...entry,
      ...(entry.dependsOn === undefined ? {} : { dependsOn: [...entry.dependsOn] }),
    }));
    let committedItems: readonly TItem[] = beforeItems;
    const commit = options.policy.commit;
    for (const acknowledgement of acknowledgements) {
      if (commit !== undefined) {
        committedItems = commit(
          committedItems,
          acknowledgement.entry.command,
          acknowledgement.result,
        );
      }
    }
    const acknowledgedIds = new Set(acknowledgements.map(({ entry }) => entry.id));
    entries.splice(0, entries.length, ...entries.filter((entry) =>
      !acknowledgedIds.has(entry.id)));
    for (const dependent of entries) {
      if (dependent.dependsOn?.some((dependency) => acknowledgedIds.has(dependency))) {
        const remaining = dependent.dependsOn.filter((dependency) =>
          !acknowledgedIds.has(dependency));
        if (remaining.length === 0) delete dependent.dependsOn;
        else dependent.dependsOn = remaining;
      }
    }
    try {
      await persist();
    } catch (error) {
      entries.splice(0, entries.length, ...previousEntries);
      throw error;
    }
    publish(() => committedItems);
  };
  flush = (): Promise<void> => {
    if (pendingFlush) return pendingFlush;
    if (disposed || replayPaused ||
      (options.partition === undefined && failures.size > 0) ||
      options.connectivity.read() === "offline" ||
      entries.length === 0) {
      return Promise.resolve();
    }
    pendingFlush = (async () => {
      replaying = true;
      publish();
      type CompletedPartitionDispatch = {
        partition: string;
        dispatched: RuntimeCollectionMutationEntry<TCommand>[];
        result?: RuntimeCollectionMutationBatchResult<TResult> | undefined;
        error?: unknown;
      };
      const completedPartitionDispatches: CompletedPartitionDispatch[] = [];
      replayLoop: while (!disposed && options.connectivity.read() === "online" &&
        entries.length > 0) {
        if (replayPaused && completedPartitionDispatches.length === 0) break;
        if (options.batch !== undefined) {
          let dispatched: RuntimeCollectionMutationEntry<TCommand>[];
          let batchResult: RuntimeCollectionMutationBatchResult<TResult>;
          if (options.partition !== undefined) {
            if (completedPartitionDispatches.length === 0) {
              const eligiblePartitions: string[] = [];
              for (const entry of entries) {
                const partition = partitionOf(entry);
                if ((entry.dependsOn?.length ?? 0) === 0 &&
                  entry.retryAt === undefined &&
                  !failures.has(partition) && !inFlightPartitions.has(partition) &&
                  !eligiblePartitions.includes(partition)) {
                  eligiblePartitions.push(partition);
                }
              }
              let selectedPartitions: string[];
              if (options.admission?.fairness === "round-robin") {
                fairPartitionRing.splice(0, fairPartitionRing.length, ...fairPartitionRing.filter(
                  (partition) => eligiblePartitions.includes(partition),
                ));
                for (const partition of eligiblePartitions) {
                  if (!fairPartitionRing.includes(partition)) fairPartitionRing.push(partition);
                }
                selectedPartitions = fairPartitionRing.splice(
                  0,
                  options.partition.maxConcurrent,
                );
              } else {
                selectedPartitions = eligiblePartitions.slice(
                  0,
                  options.partition.maxConcurrent,
                );
              }
              if (selectedPartitions.length === 0) break;
              const launches = selectedPartitions.map((partition) => ({
                partition,
                dispatched: runnableBatch(partition),
              })).filter((launch) => launch.dispatched.length > 0);
              for (const launch of launches) {
                inFlightPartitions.add(launch.partition);
                for (const entry of launch.dispatched) entry.attempts += 1;
              }
              try {
                await persist();
              } catch (error) {
                for (const launch of launches) inFlightPartitions.delete(launch.partition);
                if (launches[0]?.dispatched[0] !== undefined) {
                  recordFailure(launches[0].dispatched[0], retryableFailure(error));
                }
                throw error;
              }
              publish();
              const settled = await Promise.all(launches.map(async (launch) => {
                try {
                  const result = await options.batch!.execute(launch.dispatched.map((entry) => ({
                    mutationId: entry.id,
                    command: entry.command,
                    attempt: entry.attempts,
                    ...(entry.resolution === undefined ? {} : { resolution: entry.resolution }),
                  })));
                  return { ...launch, result };
                } catch (error) {
                  return { ...launch, error };
                }
              }));
              for (const completion of settled) {
                inFlightPartitions.delete(completion.partition);
                completedPartitionDispatches.push(completion);
              }
              publish();
            }
            const completion = completedPartitionDispatches.shift();
            if (completion === undefined) continue;
            dispatched = completion.dispatched;
            if (completion.error !== undefined) {
              const outcome = await settleExecutionFailure(
                dispatched[0]!,
                completion.error,
              );
              if (outcome === "continue") continue;
              continue;
            }
            batchResult = completion.result!;
          } else {
            dispatched = runnableBatch();
            if (dispatched.length === 0) {
              throw new RuntimeCollectionMutationQueueError(
                `No causally runnable mutation in collection ${collectionId}`,
              );
            }
            for (const entry of dispatched) entry.attempts += 1;
            try {
              await persist();
            } catch (error) {
              recordFailure(dispatched[0]!, retryableFailure(error));
              throw error;
            }
            try {
              batchResult = await options.batch.execute(dispatched.map((entry) => ({
                mutationId: entry.id,
                command: entry.command,
                attempt: entry.attempts,
                ...(entry.resolution === undefined ? {} : { resolution: entry.resolution }),
              })));
            } catch (error) {
              const first = dispatched[0]!;
              const outcome = await settleExecutionFailure(first, error);
              if (outcome === "stop") {
                if (options.retryPolicy === undefined) throw error;
                return;
              }
              continue;
            }
          }
          if (typeof batchResult !== "object" || batchResult === null ||
            !Array.isArray(batchResult.acknowledgements)) {
            const error = new RuntimeCollectionMutationQueueError(
              "Batch result must contain acknowledgements",
            );
            recordFailure(dispatched[0]!, { kind: "permanent", message: error.message });
            if (options.partition !== undefined) continue replayLoop;
            throw error;
          }
          const dispatchedById = new Map(dispatched.map((entry) => [entry.id, entry]));
          const acknowledgementIds = new Set<string>();
          const acknowledgementResults = new Map<string, TResult>();
          for (const acknowledgement of batchResult.acknowledgements) {
            if (typeof acknowledgement !== "object" || acknowledgement === null ||
              typeof acknowledgement.mutationId !== "string") {
              const error = new RuntimeCollectionMutationQueueError(
                "Batch acknowledgement is malformed",
              );
              recordFailure(dispatched[0]!, { kind: "permanent", message: error.message });
              if (options.partition !== undefined) continue replayLoop;
              throw error;
            }
            const entry = dispatchedById.get(acknowledgement.mutationId);
            if (entry === undefined || acknowledgementIds.has(acknowledgement.mutationId)) {
              const error = new RuntimeCollectionMutationQueueError(
                "Batch acknowledgements must uniquely reference dispatched mutations",
              );
              recordFailure(dispatched[0]!, { kind: "permanent", message: error.message });
              throw error;
            }
            acknowledgementIds.add(acknowledgement.mutationId);
            acknowledgementResults.set(acknowledgement.mutationId, acknowledgement.result);
          }
          const explicitFailure = batchResult.failure;
          if (explicitFailure !== undefined &&
            (typeof explicitFailure !== "object" || explicitFailure === null ||
              typeof explicitFailure.mutationId !== "string" ||
              !dispatchedById.has(explicitFailure.mutationId) ||
              acknowledgementIds.has(explicitFailure.mutationId))) {
            const error = new RuntimeCollectionMutationQueueError(
              "Batch failure must reference one unacknowledged dispatched mutation",
            );
            recordFailure(dispatched[0]!, { kind: "permanent", message: error.message });
            if (options.partition !== undefined) continue replayLoop;
            throw error;
          }
          const acknowledged = dispatched
            .filter((entry) => acknowledgementIds.has(entry.id))
            .map((entry) => ({
              entry,
              result: acknowledgementResults.get(entry.id)!,
            }));
          try {
            await commitAcknowledgements(acknowledged);
          } catch (error) {
            recordFailure(acknowledged[0]?.entry ?? dispatched[0]!, retryableFailure(error));
            throw error;
          }
          if (explicitFailure !== undefined) {
            const failed = entries.find((entry) => entry.id === explicitFailure.mutationId)!;
            const classification = classifyExecutionFailure(failed, explicitFailure.error);
            const outcome = await settleExecutionFailure(
              failed,
              explicitFailure.error,
              classification,
            );
            if (outcome === "stop") {
              if (options.partition !== undefined) continue replayLoop;
              if (options.retryPolicy === undefined || classification.kind === "conflict") {
                throw explicitFailure.error;
              }
              return;
            }
            continue;
          }
          const unacknowledged = dispatched.find((entry) =>
            !acknowledgementIds.has(entry.id));
          if (unacknowledged !== undefined) {
            const error = new RuntimeCollectionMutationQueueError(
              `Batch did not acknowledge mutation ${unacknowledged.id}`,
            );
            const outcome = await settleExecutionFailure(unacknowledged, error);
            if (outcome === "stop") {
              if (options.partition !== undefined) continue replayLoop;
              if (options.retryPolicy === undefined) throw error;
              return;
            }
          }
          continue;
        }
        const entry = runnableEntry();
        if (entry === undefined) {
          throw new RuntimeCollectionMutationQueueError(
            `No causally runnable mutation in collection ${collectionId}`,
          );
        }
        entry.attempts += 1;
        try {
          await persist();
        } catch (error) {
          recordFailure(entry, retryableFailure(error));
          throw error;
        }
        let result: TResult;
        try {
          result = await options.execute(entry.command, {
            mutationId: entry.id,
            attempt: entry.attempts,
            ...(entry.resolution === undefined ? {} : { resolution: entry.resolution }),
          });
        } catch (error) {
          const classification = classifyExecutionFailure(entry, error);
          const outcome = await settleExecutionFailure(entry, error, classification);
          if (outcome === "stop") {
            if (options.retryPolicy === undefined || classification.kind === "conflict") {
              throw error;
            }
            return;
          }
          continue;
        }
        try {
          const commit = options.policy.commit;
          const committedItems = commit === undefined
            ? options.collection.read().items
            : commit(options.collection.read().items, entry.command, result);
          const entryIndex = entries.indexOf(entry);
          const previousDependencies = entries.map((candidate) => candidate.dependsOn);
          entries.splice(entryIndex, 1);
          for (const dependent of entries) {
            if (dependent.dependsOn?.includes(entry.id)) {
              const remaining = dependent.dependsOn.filter((dependency) => dependency !== entry.id);
              if (remaining.length === 0) delete dependent.dependsOn;
              else dependent.dependsOn = remaining;
            }
          }
          try {
            await persist();
          } catch (error) {
            entries.splice(entryIndex, 0, entry);
            entries.forEach((candidate, index) => {
              const dependencies = previousDependencies[index];
              if (dependencies === undefined) delete candidate.dependsOn;
              else candidate.dependsOn = dependencies;
            });
            throw error;
          }
          publish(() => committedItems);
        } catch (error) {
          recordFailure(entry, retryableFailure(error));
          throw error;
        }
      }
    })().finally(() => {
      replaying = false;
      publish();
      pendingFlush = undefined;
    });
    return pendingFlush;
  };
  const scheduleFlush = (): void => {
    queueMicrotask(() => {
      if (!disposed && !replayPaused) void flush().catch(() => undefined);
    });
  };
  const armScheduledRetries = (): void => {
    const scheduled = entries.filter((entry) => entry.retryAt !== undefined);
    for (const entry of options.partition === undefined ? scheduled.slice(0, 1) : scheduled) {
      armRetry(entry);
    }
  };
  const pauseAdmission = (): void => {
    if (disposed) {
      throw new RuntimeCollectionMutationOperationalError(
        `Mutation queue ${collectionId} is disposed`,
        mode(),
      );
    }
    admissionPaused = true;
    publish();
  };
  const pauseReplay = async (): Promise<void> => {
    if (disposed) {
      throw new RuntimeCollectionMutationOperationalError(
        `Mutation queue ${collectionId} is disposed`,
        mode(),
      );
    }
    if (draining) {
      throw new RuntimeCollectionMutationOperationalError(
        `Mutation queue ${collectionId} is draining`,
        mode(),
      );
    }
    replayPaused = true;
    cancelRetry();
    publish();
    await pendingFlush?.catch(() => undefined);
  };
  const enterMaintenance = async (): Promise<void> => {
    if (pendingDrain !== undefined) {
      await pendingDrain;
      return;
    }
    pauseAdmission();
    await pauseReplay();
  };
  const drain = (): Promise<RuntimeCollectionMutationDrainResult> => {
    if (pendingDrain !== undefined) return pendingDrain;
    if (disposed) {
      return Promise.reject(new RuntimeCollectionMutationOperationalError(
        `Mutation queue ${collectionId} is disposed`,
        mode(),
      ));
    }
    admissionPaused = true;
    replayPaused = false;
    draining = true;
    cancelRetry();
    publish();
    pendingDrain = (async () => {
      await pendingFlush?.catch(() => undefined);
      await flush().catch(() => undefined);
      replayPaused = true;
      cancelRetry();
      return {
        complete: entries.length === 0,
        pending: entries.length,
        blockedPartitions: blockedPartitionCount(),
        deadLetters: deadLetters.length,
      };
    })().finally(() => {
      draining = false;
      publish();
      pendingDrain = undefined;
    });
    return pendingDrain;
  };
  const resume = (): void => {
    if (disposed) {
      throw new RuntimeCollectionMutationOperationalError(
        `Mutation queue ${collectionId} is disposed`,
        mode(),
      );
    }
    if (draining) {
      throw new RuntimeCollectionMutationOperationalError(
        `Mutation queue ${collectionId} cannot resume while draining`,
        mode(),
      );
    }
    admissionPaused = false;
    replayPaused = false;
    publish();
    if (options.connectivity.read() !== "online") return;
    armScheduledRetries();
    if (options.autoReplay ?? true) scheduleFlush();
  };
  const unsubscribe = options.connectivity.subscribe((status) => {
    if (status !== "online" || replayPaused || !(options.autoReplay ?? true)) return;
    armScheduledRetries();
    scheduleFlush();
  });
  if (entries.length > 0 && (options.reapplyCheckpoint ?? true)) {
    const restoredItems = entries.reduce<readonly TItem[]>(
      (items, entry) => options.policy.apply(items, entry.command),
      options.collection.read().items,
    );
    publish(() => restoredItems);
  } else {
    publish();
  }
  if (entries.length > 0 && options.connectivity.read() === "online" &&
    (options.autoReplay ?? true)) {
    armScheduledRetries();
    scheduleFlush();
  }
  return {
    get mode() {
      return mode();
    },
    get snapshot() {
      return state();
    },
    get entries() {
      return entries;
    },
    get deadLetters() {
      return deadLetters;
    },
    get conflict() {
      const currentFailure = [...failures.values()].find((candidate) =>
        candidate.classification.kind === "conflict");
      if (currentFailure?.classification.kind !== "conflict") return undefined;
      return conflictFor(currentFailure.mutationId);
    },
    getConflict: conflictFor,
    enqueue: async (command, enqueueOptions = {}) => {
      if (disposed) throw new RuntimeCollectionMutationQueueError("Mutation queue is disposed");
      assertOperationalAdmission();
      const dependencies = [...(enqueueOptions.dependsOn ?? [])];
      if (dependencies.some((dependency) => !dependency) ||
        new Set(dependencies).size !== dependencies.length ||
        dependencies.some((dependency) =>
          !entries.some((candidate) => candidate.id === dependency))) {
        throw new RuntimeCollectionMutationQueueError(
          "Mutation dependencies must reference unique active mutations",
        );
      }
      const incomingPartition = options.partition?.key(command);
      if (options.partition !== undefined && !incomingPartition) {
        throw new RuntimeCollectionMutationQueueError("Mutation partition key must not be empty");
      }
      const compaction = options.compaction;
      const compactionKey = compaction?.key(command);
      const compactionPolicy = compaction;
      const compactedEntry = compactionKey === undefined || compactionPolicy === undefined
        ? undefined
        : [...entries].reverse().find((candidate) =>
            candidate.attempts === 0 && candidate.retryAt === undefined &&
            candidate.resolution === undefined && !hasRecordedFailure(candidate.id) &&
            (incomingPartition === undefined || candidate.partition === incomingPartition) &&
            dependencies.every((dependency) => dependency === candidate.id ||
              !transitivelyDependsOn(dependency, candidate.id)) &&
            compactionPolicy.key(candidate.command) === compactionKey);
      if (compactedEntry !== undefined && compactionPolicy !== undefined) {
        const beforeItems = [...options.collection.read().items];
        const compacted = compactionPolicy.compact({
          items: beforeItems,
          retained: compactedEntry.command,
          incoming: command,
          mutationId: compactedEntry.id,
        });
        if (compacted !== undefined) {
          if (options.partition !== undefined &&
            options.partition.key(compacted.command) !== compactedEntry.partition) {
            throw new RuntimeCollectionMutationQueueError(
              `Compaction changed partition for mutation ${compactedEntry.id}`,
            );
          }
          const previousCommand = compactedEntry.command;
          const previousDependencies = compactedEntry.dependsOn;
          const previousCompactedCount = compactedEntry.compactedCount;
          const combinedDependencies = [...new Set([
            ...(compactedEntry.dependsOn ?? []),
            ...dependencies,
          ])].filter((dependency) => dependency !== compactedEntry.id);
          compactedEntry.command = compacted.command;
          compactedEntry.compactedCount = (compactedEntry.compactedCount ?? 1) + 1;
          if (combinedDependencies.length === 0) delete compactedEntry.dependsOn;
          else compactedEntry.dependsOn = combinedDependencies;
          try {
            publish(() => compacted.items);
            await persist();
          } catch (error) {
            compactedEntry.command = previousCommand;
            if (previousDependencies === undefined) delete compactedEntry.dependsOn;
            else compactedEntry.dependsOn = previousDependencies;
            if (previousCompactedCount === undefined) delete compactedEntry.compactedCount;
            else compactedEntry.compactedCount = previousCompactedCount;
            publish(() => beforeItems);
            throw error;
          }
          return compactedEntry;
        }
      }
      assertAdmission(incomingPartition ?? "__serial");
      const entry: RuntimeCollectionMutationEntry<TCommand> = {
        id: createId(),
        command,
        enqueuedAt: clock(),
        attempts: 0,
        ...(dependencies.length === 0 ? {} : { dependsOn: dependencies }),
        ...(options.partition === undefined
          ? {}
          : { partition: incomingPartition! }),
      };
      if (entry.partition !== undefined && !entry.partition) {
        throw new RuntimeCollectionMutationQueueError("Mutation partition key must not be empty");
      }
      if (!entry.id || entries.some((candidate) => candidate.id === entry.id) ||
        deadLetters.some((deadLetter) => deadLetter.entry.id === entry.id)) {
        throw new RuntimeCollectionMutationQueueError(`Duplicate mutation id ${entry.id}`);
      }
      const before = [...options.collection.read().items];
      const optimisticItems = options.policy.apply(before, command);
      entries.push(entry);
      try {
        publish(() => optimisticItems);
        await persist();
      } catch (error) {
        entries.pop();
        publish(() => before);
        throw error;
      }
      if (options.connectivity.read() === "online" && (options.autoReplay ?? true)) {
        scheduleFlush();
      }
      return entry;
    },
    flush,
    pauseAdmission,
    pauseReplay,
    enterMaintenance,
    drain,
    resume,
    retry: async (mutationId) => {
      if (pendingFlush !== undefined) {
        await pendingFlush.catch(() => undefined);
      }
      const head = failedEntry(mutationId);
      const partition = head === undefined ? undefined : partitionOf(head);
      const currentFailure = partition === undefined ? undefined : failures.get(partition);
      if (currentFailure !== undefined && currentFailure.classification.kind !== "retryable") {
        throw new RuntimeCollectionMutationQueueError(
          `Cannot retry ${currentFailure.classification.kind} mutation ${currentFailure.mutationId}`,
        );
      }
      cancelRetry(partition);
      const retryAt = head?.retryAt;
      if (head !== undefined) delete head.retryAt;
      if (partition !== undefined) failures.delete(partition);
      try {
        await persist();
      } catch (error) {
        if (head !== undefined && retryAt !== undefined) head.retryAt = retryAt;
        if (head !== undefined) {
          recordFailure(head, retryableFailure(error));
          if (retryAt !== undefined) {
            try {
              armRetry(head);
            } catch {
              // Preserve the persistence failure; the recorded retry remains recoverable on resume/reconnect.
            }
          }
        }
        throw error;
      }
      publish();
      await flush();
    },
    discard: async (mutationId) => {
      const entry = failedEntry(mutationId);
      if (!entry || entry.id !== mutationId) {
        throw new RuntimeCollectionMutationQueueError(
          "Only the causally blocked mutation can be discarded",
        );
      }
      const before = [...options.collection.read().items];
      const partition = partitionOf(entry);
      const previousFailure = failures.get(partition);
      const rollback = options.policy.rollback;
      const affectedIds = dependencyClosure(entry.id);
      const affectedEntries = entries.filter((candidate) => affectedIds.has(candidate.id));
      const rolledBackItems = rollback === undefined
        ? before
        : affectedEntries.reduce<readonly TItem[]>(
            (items, candidate) => rollback(items, candidate.command),
            before,
          );
      const previousEntries = [...entries];
      entries.splice(0, entries.length, ...entries.filter((candidate) =>
        !affectedIds.has(candidate.id)));
      cancelRetry(partition);
      failures.delete(partition);
      try {
        publish(() => rolledBackItems);
        await persist();
      } catch (error) {
        entries.splice(0, entries.length, ...previousEntries);
        if (previousFailure !== undefined) failures.set(partition, previousFailure);
        publish(() => before);
        if (entry.retryAt !== undefined) armRetry(entry);
        throw error;
      }
      if (options.connectivity.read() === "online" && entries.length > 0) scheduleFlush();
    },
    overwrite: async (mutationId) => {
      if (pendingFlush !== undefined) await pendingFlush.catch(() => undefined);
      const entry = entries.find((candidate) => candidate.id === mutationId);
      const partition = entry === undefined ? undefined : partitionOf(entry);
      const currentFailure = partition === undefined ? undefined : failures.get(partition);
      if (entry === undefined || entry.id !== mutationId ||
        currentFailure?.mutationId !== mutationId ||
        currentFailure.classification.kind !== "conflict") {
        throw new RuntimeCollectionMutationQueueError(
          "Only the conflicting head mutation can be overwritten",
        );
      }
      const previousFailure = currentFailure;
      const previousResolution = entry.resolution;
      entry.resolution = "overwrite";
      failures.delete(partition!);
      try {
        await persist();
      } catch (error) {
        if (previousResolution === undefined) delete entry.resolution;
        else entry.resolution = previousResolution;
        failures.set(partition!, previousFailure);
        publish();
        throw error;
      }
      publish();
      await flush();
    },
    redrive: async (mutationId) => {
      assertOperationalAdmission();
      const index = deadLetters.findIndex((deadLetter) => deadLetter.entry.id === mutationId);
      if (index < 0) {
        throw new RuntimeCollectionMutationQueueError(`Unknown dead letter ${mutationId}`);
      }
      const deadLetter = deadLetters[index]!;
      if (entries.some((entry) => entry.id === mutationId)) {
        throw new RuntimeCollectionMutationQueueError(`Duplicate mutation id ${mutationId}`);
      }
      const entry = { ...deadLetter.entry, attempts: 0 };
      delete entry.retryAt;
      if (options.partition !== undefined) {
        const partition = entry.partition ?? options.partition.key(entry.command);
        if (!partition) {
          throw new RuntimeCollectionMutationQueueError("Mutation partition key must not be empty");
        }
        entry.partition = partition;
      }
      assertAdmission(entry.partition ?? "__serial");
      const unresolvedDependencies = (entry.dependsOn ?? []).filter((dependency) =>
        deadLetters.some((candidate) => candidate.entry.id === dependency));
      if (unresolvedDependencies.length > 0) {
        throw new RuntimeCollectionMutationQueueError(
          `Dead letter ${mutationId} has unresolved dependencies`,
        );
      }
      const activeDependencies = (entry.dependsOn ?? []).filter((dependency) =>
        entries.some((candidate) => candidate.id === dependency));
      if (activeDependencies.length === 0) delete entry.dependsOn;
      else entry.dependsOn = activeDependencies;
      const beforeItems = [...options.collection.read().items];
      const optimisticItems = options.policy.apply(beforeItems, deadLetter.entry.command);
      deadLetters.splice(index, 1);
      entries.push(entry);
      try {
        publish(() => optimisticItems);
        await persist();
      } catch (error) {
        entries.pop();
        deadLetters.splice(index, 0, deadLetter);
        publish(() => beforeItems);
        throw error;
      }
      if (options.connectivity.read() === "online" && (options.autoReplay ?? true)) {
        scheduleFlush();
      }
    },
    removeDeadLetter: async (mutationId) => {
      const index = deadLetters.findIndex((deadLetter) => deadLetter.entry.id === mutationId);
      if (index < 0) {
        throw new RuntimeCollectionMutationQueueError(`Unknown dead letter ${mutationId}`);
      }
      const [deadLetter] = deadLetters.splice(index, 1);
      try {
        await persist();
      } catch (error) {
        deadLetters.splice(index, 0, deadLetter!);
        throw error;
      }
      publish();
    },
    merge: async (mutationId) => {
      if (pendingFlush !== undefined) await pendingFlush.catch(() => undefined);
      const entry = entries.find((candidate) => candidate.id === mutationId);
      const partition = entry === undefined ? undefined : partitionOf(entry);
      const currentFailure = partition === undefined ? undefined : failures.get(partition);
      if (entry === undefined || entry.id !== mutationId ||
        currentFailure?.mutationId !== mutationId ||
        currentFailure.classification.kind !== "conflict") {
        throw new RuntimeCollectionMutationQueueError(
          "Only the conflicting head mutation can be merged",
        );
      }
      const merge = options.failurePolicy?.merge;
      if (merge === undefined) {
        throw new RuntimeCollectionMutationQueueError("No conflict merge policy is configured");
      }
      const beforeItems = [...options.collection.read().items];
      const previousCommand = entry.command;
      const previousResolution = entry.resolution;
      const previousFailure = currentFailure;
      const merged = merge({
        items: beforeItems,
        command: entry.command,
        conflict: currentFailure.classification.conflict,
        mutationId: entry.id,
      });
      if (options.partition !== undefined &&
        options.partition.key(merged.command) !== entry.partition) {
        throw new RuntimeCollectionMutationQueueError(
          `Conflict merge changed partition for mutation ${entry.id}`,
        );
      }
      entry.command = merged.command;
      entry.resolution = "merge";
      failures.delete(partition!);
      try {
        publish(() => merged.items);
        await persist();
      } catch (error) {
        entry.command = previousCommand;
        if (previousResolution === undefined) delete entry.resolution;
        else entry.resolution = previousResolution;
        failures.set(partition!, previousFailure);
        publish(() => beforeItems);
        throw error;
      }
      await flush();
    },
    createCheckpoint: checkpoint,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      cancelRetry();
      unsubscribe();
    },
  };
}

export type RuntimeReactiveRoot<TValue = unknown> =
  | TValue
  | RuntimeReactiveValue<TValue>;

export interface RuntimeTextFormat {
  kind: "date" | "datetime" | "money";
  currency?: string | undefined;
  locale?: string | undefined;
}

export function formatRuntimeTextValue(
  value: unknown,
  format?: RuntimeTextFormat,
): string | number | boolean | null {
  const textValue = (): string | number | boolean | null =>
    value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean"
      ? value
      : value === undefined ? null : String(value);
  if (!format || value === null || value === undefined || value === "") return textValue();
  if (format.kind === "money") {
    const amount = Number(value);
    if (!Number.isFinite(amount)) return textValue();
    return new Intl.NumberFormat(format.locale, {
      style: "currency",
      currency: format.currency ?? "USD",
    }).format(amount / 100);
  }
  const date = new Date(format.kind === "date" ? `${String(value)}T00:00:00` : String(value));
  if (Number.isNaN(date.getTime())) return textValue();
  return new Intl.DateTimeFormat(format.locale, format.kind === "date"
    ? { dateStyle: "medium" }
    : { dateStyle: "medium", timeStyle: "short" }).format(date);
}

export type RuntimeViewModelNode =
  | ({
      kind: "container";
      layout: Extract<UiNode, { kind: "container" }>["layout"];
      children: RuntimeViewModelNode[];
    } & UiSemantics)
  | ({ kind: "slot"; name: string; fallback: RuntimeViewModelNode[] } & UiSemantics)
  | ({
      kind: "componentInstance";
      id: string;
      componentId: string;
      props: Record<string, unknown>;
      slots: Array<{ slot: string; children: RuntimeViewModelNode[] }>;
      children: RuntimeViewModelNode[];
      variants: string[];
    } & UiSemantics)
  | ({
      kind: "conditional";
      condition: boolean;
      children: RuntimeViewModelNode[];
    } & UiSemantics)
  | ({
      kind: "repeat";
      items: Array<{
        index: number;
        identity: string;
        stableIdentity: boolean;
        value: unknown;
        children: RuntimeViewModelNode[];
      }>;
      continuation?: {
        collectionId: string;
        loaded: boolean;
        phase: RuntimeCollectionLoadPhase;
        lastOperation?: RuntimeCollectionLoadOperation | undefined;
        strategy: "offset" | "cursor";
        prefetchAheadItems?: number | undefined;
        prefetchBehindItems?: number | undefined;
        window?: RuntimeCollectionWindow | undefined;
        restorationAnchor?: RuntimeCollectionScrollAnchor | undefined;
        freshness?: {
          source: "empty" | "checkpoint" | "network";
          connectivity: RuntimeConnectivityStatus;
          stale: boolean;
        } | undefined;
        reconciliation?: {
          added: number;
          updated: number;
          unchanged: number;
          removed: number;
          retainedRemoved: number;
        } | undefined;
        optimism?: RuntimeCollectionOptimismSnapshot | undefined;
        hasMore: boolean;
        hasPrevious: boolean;
        error?: string | undefined;
      } | undefined;
      boundary?: {
        kind: "loading" | "empty" | "error";
        children: RuntimeViewModelNode[];
      } | undefined;
    } & UiSemantics)
  | ({ kind: "text"; value: string | number | boolean | null } & UiSemantics)
  | ({
      kind: "image";
      source: string;
      alt: string;
      width?: number | undefined;
      height?: number | undefined;
      aspectRatio?: number | undefined;
      fit: "cover" | "contain" | "fill" | "none";
    } & UiSemantics)
  | ({
      kind: "asset";
      assetId: string;
      assetKind: "logo" | "icon" | "illustration" | "font" | "texture";
      source: string;
      alt: string;
    } & UiSemantics)
  | ({
      kind: "input";
      stateId: string;
      field: string;
      inputType: "text" | "integer" | "decimal" | "boolean";
      value: unknown;
      label?: string | undefined;
      placeholder?: string | undefined;
    } & UiSemantics)
  | ({
      kind: "form";
      formId: string;
      title?: string | undefined;
      actionId: string;
      action: string;
      /** Inputs the form always sends, already evaluated. */
      fixedInput?: Record<string, unknown> | undefined;
      fields: Array<{
        name: string;
        label: string;
        input: "text" | "integer" | "money" | "boolean" | "enum" | "lookup" | "upload" | "date" | "time" | "datetime";
        currency?: string | undefined;
        upload?: {
          assetId: string;
          asset: string;
          mediaTypes: string[];
          maximumBytes: number;
        } | undefined;
        required: boolean;
        placeholder?: string | undefined;
        initial?: string | number | boolean | undefined;
        options: string[];
        choices?: Array<{ value: string; label: string; searchText: string }> | undefined;
      }>;
      submitLabel: string;
    } & UiSemantics)
  | ({
      kind: "button";
      label: string;
      handler:
        | {
            kind: "dispatch";
            actionId: string;
            action: string;
            input: Record<string, unknown>;
          }
        | { kind: "navigate"; route: string; arguments: Record<string, unknown> }
        | { kind: "state"; stateId: string; field: string; value: unknown }
        | { kind: "locale"; locale: string }
        | {
            kind: "collection";
            collectionId: string;
            operation: "prepend" | "append" | "refresh";
          };
    } & UiSemantics);

export interface RuntimeViewModelSnapshot {
  revision: number;
  tree: readonly RuntimeViewModelNode[];
}

export interface RuntimeReactiveViewModelOptions {
  roots: Readonly<Record<string, RuntimeReactiveRoot>>;
  /** Authored component UI trees keyed by their stable component IDs. */
  components?: Readonly<Record<string, readonly UiNode[]>>;
  actionState?: RuntimeActionStateStore;
  functions?: Readonly<Record<string, (...arguments_: unknown[]) => unknown>>;
  errorMessage?: (error: unknown) => string;
  /**
   * The language being read. Dates and money without a locale of their own
   * are formatted for it.
   */
  locale?: string | undefined;
  /** Text as written in the default language -> text in the active one. */
  translate?: ((text: string) => string) | undefined;
}

export interface RuntimeReactiveViewModel {
  readonly snapshot: RuntimeViewModelSnapshot;
  subscribe(listener: (snapshot: RuntimeViewModelSnapshot) => void): () => void;
  invokeCollection(
    collectionId: string,
    operation: "prepend" | "append" | "refresh",
  ): Promise<RuntimeCollectionPageView<unknown>>;
  setCollectionScrollAnchor(
    collectionId: string,
    anchor: RuntimeCollectionScrollAnchor | undefined,
  ): void;
  setLocalState(stateId: string, field: string, value: unknown): void;
  dispose(): void;
}

export interface RuntimeCollectionIdentity {
  identity: string;
  stable: boolean;
}

function collectionIdentityCandidate(value: unknown): string | undefined {
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return `value:${typeof value}:${JSON.stringify(value)}`;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  const candidate = record.id ?? record.key;
  return typeof candidate === "string" || typeof candidate === "number"
    ? `entity:${typeof candidate}:${JSON.stringify(candidate)}`
    : undefined;
}

export function createRuntimeCollectionIdentities(
  values: readonly unknown[],
): RuntimeCollectionIdentity[] {
  const candidates = values.map(collectionIdentityCandidate);
  const counts = new Map<string, number>();
  for (const candidate of candidates) {
    if (candidate !== undefined) counts.set(candidate, (counts.get(candidate) ?? 0) + 1);
  }
  return candidates.map((candidate, index) => candidate !== undefined && counts.get(candidate) === 1
    ? { identity: candidate, stable: true }
    : { identity: `index:${index}`, stable: false });
}

function isRuntimeReactiveValue(
  value: RuntimeReactiveRoot,
): value is RuntimeReactiveValue<unknown> {
  return typeof value === "object" && value !== null &&
    (value as { kind?: unknown }).kind === "runtimeReactiveValue" &&
    typeof (value as { read?: unknown }).read === "function" &&
    typeof (value as { subscribe?: unknown }).subscribe === "function";
}

function isRuntimeIncrementalCollection(
  value: RuntimeReactiveRoot,
): value is RuntimeIncrementalCollection<unknown> {
  return isRuntimeReactiveValue(value) &&
    typeof (value as { collectionId?: unknown }).collectionId === "string" &&
    typeof (value as { prepend?: unknown }).prepend === "function" &&
    typeof (value as { append?: unknown }).append === "function" &&
    typeof (value as { refresh?: unknown }).refresh === "function";
}

export function createRuntimeMutableReactiveValue<TValue>(
  initial: TValue,
): RuntimeMutableReactiveValue<TValue> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    kind: "runtimeReactiveValue",
    read: () => value,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set: (next) => {
      if (Object.is(value, next)) return;
      value = next;
      for (const listener of listeners) {
        try {
          listener();
        } catch {
          // Reactive observers cannot prevent delivery to later observers.
        }
      }
    },
  };
}

export function createRuntimeQueryCacheDataValue<TResult>(
  cache: RuntimeQueryCache,
  query: string,
  input: unknown,
): RuntimeReactiveValue<TResult | undefined> {
  return {
    kind: "runtimeReactiveValue",
    read: () => cache.peek<TResult>(query, input).data,
    subscribe: (listener) => {
      let initial = true;
      return cache.subscribe<TResult>(query, input, () => {
        if (initial) {
          initial = false;
          return;
        }
        listener();
      });
    },
  };
}

export function createRuntimeReactiveViewModel(
  renderTree: readonly UiNode[],
  options: RuntimeReactiveViewModelOptions,
): RuntimeReactiveViewModel {
  const listeners = new Set<(snapshot: RuntimeViewModelSnapshot) => void>();
  const rootSubscriptions: Array<() => void> = [];
  const actionSubscriptions = new Map<string, () => void>();
  let disposed = false;
  let recomputing = false;
  let rerun = false;
  let revision = 0;
  let current: RuntimeViewModelSnapshot = { revision, tree: [] };
  const collections = new Map<string, RuntimeIncrementalCollection<unknown>>();
  for (const root of Object.values(options.roots)) {
    if (!isRuntimeIncrementalCollection(root)) continue;
    if (collections.has(root.collectionId)) {
      throw new RuntimePaginationError(
        `Duplicate incremental collection id ${root.collectionId}`,
      );
    }
    collections.set(root.collectionId, root);
  }

  const rootScope = (): Record<string, unknown> => Object.fromEntries(
    Object.entries(options.roots).map(([name, root]) => [
      name,
      isRuntimeReactiveValue(root) ? root.read() : root,
    ]),
  );
  const defaultErrorMessage = (error: unknown): string =>
    error instanceof Error ? error.message : error === undefined ? "" : "Action failed";
  const translate = (text: string): string => options.translate?.(text) ?? text;
  /** Only text written in the application is translated; data is shown as stored. */
  const authoredText = (expression: UiResolvedExpression, value: unknown): unknown =>
    expression.value.kind === "literal" && typeof value === "string" ? translate(value) : value;
  const localizedFormat = (format: RuntimeTextFormat | undefined): RuntimeTextFormat | undefined =>
    format !== undefined && format.locale === undefined && options.locale !== undefined
      ? { ...format, locale: options.locale }
      : format;
  const localizedAccessibility = <TAccessibility extends { label?: string | undefined }>(
    accessibility: TAccessibility,
  ): TAccessibility => accessibility.label === undefined
    ? accessibility
    : { ...accessibility, label: translate(accessibility.label) };

  const recompute = (): void => {
    if (disposed) return;
    if (recomputing) {
      rerun = true;
      return;
    }
    do {
      rerun = false;
      recomputing = true;
      const dependencies = new Map<string, { action: string; input: unknown }>();
      const evaluate = (
        resolved: UiResolvedExpression,
        scope: Readonly<Record<string, unknown>>,
      ): unknown => {
        const expression = resolved.value;
        const evaluateNested = (value: UiResolvedExpression["value"]): unknown =>
          evaluate({ value, dependencies: resolved.dependencies }, scope);
        switch (expression.kind) {
          case "literal":
            return expression.value;
          case "path": {
            let value = scope[expression.root];
            for (const segment of expression.segments) {
              if (value === null || value === undefined) return undefined;
              if (segment === "count" && Array.isArray(value)) value = value.length;
              else if (Array.isArray(value)) {
                value = value.map((item) =>
                  item === null || item === undefined
                    ? undefined
                    : (item as Record<string, unknown>)[segment]
                );
              }
              else value = (value as Record<string, unknown>)[segment];
            }
            return value;
          }
          case "unary": {
            const operand = evaluateNested(expression.operand);
            return expression.operator === "not" ? !operand : -Number(operand);
          }
          case "binary": {
            const left = evaluateNested(expression.left);
            if (expression.operator === "and") {
              return Boolean(left) && Boolean(evaluateNested(expression.right));
            }
            if (expression.operator === "or") {
              return Boolean(left) || Boolean(evaluateNested(expression.right));
            }
            const right = evaluateNested(expression.right);
            if (
              ["+", "-", "*", "/"].includes(expression.operator) &&
              (Array.isArray(left) || Array.isArray(right))
            ) {
              const leftValues = Array.isArray(left) ? left : undefined;
              const rightValues = Array.isArray(right) ? right : undefined;
              const length = leftValues?.length ?? rightValues?.length ?? 0;
              if (leftValues && rightValues && leftValues.length !== rightValues.length) {
                throw new Error("Element-wise arithmetic requires lists of equal length");
              }
              return Array.from({ length }, (_, index) => {
                const leftValue = Number(leftValues ? leftValues[index] : left);
                const rightValue = Number(rightValues ? rightValues[index] : right);
                if (expression.operator === "+") return leftValue + rightValue;
                if (expression.operator === "-") return leftValue - rightValue;
                if (expression.operator === "*") return leftValue * rightValue;
                return leftValue / rightValue;
              });
            }
            switch (expression.operator) {
              case "==": return left === right;
              case "!=": return left !== right;
              case "<": return (left as number) < (right as number);
              case "<=": return (left as number) <= (right as number);
              case ">": return (left as number) > (right as number);
              case ">=": return (left as number) >= (right as number);
              case "contains": return String(left).includes(String(right));
              case "has": return Array.isArray(left)
                ? left.includes(right)
                : typeof left === "object" && left !== null && typeof right === "string"
                  ? Object.hasOwn(left, right)
                  : false;
              case "append": return Array.isArray(left)
                ? [...left, ...(Array.isArray(right) ? right : [right])]
                : String(left) + String(right);
              case "+": return typeof left === "string" && typeof right === "string"
                ? left + right
                : Number(left) + Number(right);
              case "-": return Number(left) - Number(right);
              case "*": return Number(left) * Number(right);
              case "/": return Number(left) / Number(right);
            }
          }
          case "aggregate": {
            const operand = evaluateNested(expression.operand);
            const values = Array.isArray(operand) ? operand.map(Number) : [];
            if (expression.function === "count") return values.length;
            if (values.length === 0) return 0;
            if (expression.function === "sum") {
              return values.reduce((sum, value) => sum + value, 0);
            }
            if (expression.function === "average") {
              return values.reduce((sum, value) => sum + value, 0) / values.length;
            }
            return expression.function === "minimum"
              ? Math.min(...values)
              : Math.max(...values);
          }
          case "conditional":
            return evaluateNested(expression.condition)
              ? evaluateNested(expression.whenTrue)
              : evaluateNested(expression.whenFalse);
          case "object":
            return Object.fromEntries(
              expression.fields.map((field) => [field.name, evaluateNested(field.value)]),
            );
          case "list":
            return expression.items.map(evaluateNested);
          case "call": {
            const callee = callableName(expression.callee);
            const [root, action, member, ...extra] = callee.split(".");
            if (root === "actionState" && action && member && extra.length === 0) {
              if (!options.actionState) {
                throw new Error(`Action-state expression ${callee} requires an action state store`);
              }
              const dependency = resolved.dependencies.find(
                (candidate) =>
                  candidate.kind === "actionState" &&
                  candidate.action === action &&
                  candidate.member === member,
              );
              if (!dependency || dependency.kind !== "actionState") {
                throw new Error(`Action-state expression ${callee} is missing UI binding metadata`);
              }
              const input = evaluateNested(expression.arguments[0]!);
              const key = runtimeQueryCacheKey(dependency.actionId, input);
              dependencies.set(key, { action: dependency.action, input });
              const state = options.actionState.peek(dependency.action, input);
              if (dependency.member === "pending") return state.status === "pending";
              if (dependency.member === "pendingCount") return state.pendingCount;
              if (dependency.member === "status") return state.status;
              if (dependency.member === "error") {
                return state.error === undefined
                  ? null
                  : (options.errorMessage ?? defaultErrorMessage)(state.error);
              }
              throw new Error(`Unknown action-state member: ${dependency.member}`);
            }
            if (expression.callee.kind === "builtinFunction" && isBuiltinFunction(callee)) {
              return evaluateBuiltinFunction(callee, expression.arguments.map(evaluateNested));
            }
            const callable = options.functions?.[callee];
            if (!callable) throw new Error(`Unknown interface function: ${callee}`);
            return callable(...expression.arguments.map(evaluateNested));
          }
        }
      };
      const render = (
        tree: readonly UiNode[],
        scope: Readonly<Record<string, unknown>>,
        suppliedSlots: Readonly<Record<string, RuntimeViewModelNode[]>> = {},
      ): RuntimeViewModelNode[] => tree.map((node): RuntimeViewModelNode => {
        const styleIdentity = node.styleId === undefined ? {} : { styleId: node.styleId };
        if (node.kind === "text") {
          return {
            kind: "text",
            ...styleIdentity,
            value: formatRuntimeTextValue(authoredText(node.value, evaluate(node.value, scope)), localizedFormat(node.format)),
            presentation: node.presentation,
            accessibility: node.accessibility,
            interaction: node.interaction,
          };
        }
        if (node.kind === "asset") {
          return {
            kind: "asset",
            ...styleIdentity,
            assetId: node.assetId,
            assetKind: node.assetKind,
            source: node.source,
            alt: node.alt,
            presentation: node.presentation,
            accessibility: node.accessibility,
            interaction: node.interaction,
          };
        }
        if (node.kind === "image") {
          const source = evaluate(node.source, scope);
          const alt = authoredText(node.alt, evaluate(node.alt, scope));
          return {
            kind: "image",
            ...styleIdentity,
            source: source === null || source === undefined ? "" : String(source),
            alt: alt === null || alt === undefined ? "" : String(alt),
            ...(node.width === undefined ? {} : { width: node.width }),
            ...(node.height === undefined ? {} : { height: node.height }),
            ...(node.aspectRatio === undefined ? {} : { aspectRatio: node.aspectRatio }),
            fit: node.fit,
            presentation: node.presentation,
            accessibility: { ...node.accessibility, label: alt === null || alt === undefined ? "" : String(alt) },
            interaction: node.interaction,
          };
        }
        if (node.kind === "control") {
          const disabled = node.disabled !== undefined && evaluate(node.disabled, scope) === true;
          const interaction = disabled ? { ...node.interaction, operable: false } : node.interaction;
          if (node.handler.kind === "action") {
            const input = Object.fromEntries(
              node.handler.input.map((argument) => [
                argument.name,
                evaluate(argument.value, scope),
              ]),
            );
            return {
              kind: "button",
              ...styleIdentity,
              label: translate(node.label),
              handler: {
                kind: "dispatch",
                actionId: node.handler.actionId,
                action: node.handler.action,
                input,
              },
              presentation: node.presentation,
              accessibility: localizedAccessibility(node.accessibility),
              interaction,
            };
          }
          if (node.handler.kind === "state") {
            return {
              kind: "button",
              ...styleIdentity,
              label: translate(node.label),
              handler: {
                kind: "state",
                stateId: node.handler.stateId,
                field: node.handler.field,
                value: evaluate(node.handler.value, scope),
              },
              presentation: node.presentation,
              accessibility: localizedAccessibility(node.accessibility),
              interaction,
            };
          }
          if (node.handler.kind === "locale") {
            return {
              kind: "button",
              ...styleIdentity,
              label: translate(node.label),
              handler: { kind: "locale", locale: node.handler.locale },
              presentation: node.presentation,
              accessibility: localizedAccessibility(node.accessibility),
              interaction,
            };
          }
          return {
            kind: "button",
            ...styleIdentity,
            label: translate(node.label),
            handler: {
              kind: "navigate",
              route: node.handler.route,
              arguments: Object.fromEntries(
                node.handler.arguments.map((argument) => [
                  argument.name,
                  evaluate(argument.value, scope),
                ]),
              ),
            },
            presentation: node.presentation,
            accessibility: localizedAccessibility(node.accessibility),
            interaction,
          };
        }
        if (node.kind === "input") {
          return {
            kind: "input",
            ...styleIdentity,
            stateId: node.stateId,
            field: node.field,
            inputType: node.inputType,
            value: evaluate(node.value, scope),
            ...(node.label === undefined ? {} : { label: node.label }),
            ...(node.placeholder === undefined ? {} : { placeholder: node.placeholder }),
            presentation: node.presentation,
            accessibility: node.accessibility,
            interaction: node.interaction,
          };
        }
        if (node.kind === "form") {
          return {
            kind: "form",
            ...styleIdentity,
            formId: node.formId,
            ...(node.title === undefined ? {} : { title: translate(node.title) }),
            actionId: node.actionId,
            action: node.action,
            ...(node.arguments === undefined ? {} : {
              fixedInput: Object.fromEntries(node.arguments.map((argument) => [argument.name, evaluate(argument.value, scope)])),
            }),
            fields: node.fields.map((field) => {
              const source = field.lookup === undefined
                ? []
                : evaluate(field.lookup.source, scope);
              const records = Array.isArray(source)
                ? source.filter((value): value is Record<string, unknown> =>
                    typeof value === "object" && value !== null && !Array.isArray(value))
                : [];
              return {
                name: field.name,
                label: translate(field.label),
                input: field.input,
                required: field.required,
                ...(field.currency === undefined ? {} : { currency: field.currency }),
                ...(field.upload === undefined ? {} : { upload: { ...field.upload, mediaTypes: [...field.upload.mediaTypes] } }),
                ...(field.placeholder === undefined ? {} : { placeholder: translate(field.placeholder) }),
                ...(() => {
                  if (field.initial === undefined) return {};
                  const initial = evaluate(field.initial, scope);
                  return typeof initial === "string" || typeof initial === "boolean" || (typeof initial === "number" && Number.isFinite(initial))
                    ? { initial }
                    : {};
                })(),
                options: [...field.options],
                ...(field.lookup === undefined ? {} : {
                  choices: records.map((record) => ({
                    value: String(record[field.lookup!.valueField] ?? ""),
                    label: field.lookup!.displayFields
                      .map((name) => String(record[name] ?? ""))
                      .filter(Boolean)
                      .join(" · "),
                    searchText: field.lookup!.searchFields
                      .map((name) => String(record[name] ?? ""))
                      .join(" ")
                      .toLocaleLowerCase(),
                  })).filter((choice) => choice.value !== ""),
                }),
              };
            }),
            submitLabel: translate(node.submitLabel),
            presentation: node.presentation,
            accessibility: node.accessibility,
            interaction: node.interaction,
          };
        }
        if (node.kind === "conditional") {
          const condition = Boolean(evaluate(node.condition, scope));
          return {
            kind: "conditional",
            ...styleIdentity,
            condition,
            children: render(condition ? node.branches[0] : node.branches[1], scope, suppliedSlots),
            presentation: node.presentation,
            accessibility: node.accessibility,
            interaction: node.interaction,
          };
        }
        if (node.kind === "repeat") {
          const collection = evaluate(node.source, scope);
          const values = Array.isArray(collection) ? collection : [];
          const identities = createRuntimeCollectionIdentities(values);
          const dependency = node.source.dependencies.find(
            (candidate) => candidate.kind === "root" && candidate.path[0] === "items",
          );
          const root = dependency?.kind === "root"
            ? options.roots[dependency.root]
            : undefined;
          const paginated = root !== undefined && isRuntimeIncrementalCollection(root)
            ? root
            : undefined;
          const pagination = paginated?.snapshot;
          const boundaries = node.boundaries;
          const boundaryKind = pagination?.phase === "error" &&
              ((boundaries?.error.length ?? 0) > 0 || boundaries?.retry !== undefined)
            ? "error" as const
            : pagination?.phase === "initial" && !pagination.loaded &&
                (boundaries?.loading.length ?? 0) > 0
              ? "loading" as const
              : values.length === 0 &&
                  (pagination === undefined || pagination.loaded) &&
                  (boundaries?.empty.length ?? 0) > 0
                ? "empty" as const
                : undefined;
          const boundaryChildren = boundaryKind === undefined
            ? undefined
            : render(boundaries![boundaryKind], scope, suppliedSlots);
          if (boundaryKind === "error" && boundaries?.retry !== undefined && paginated) {
            boundaryChildren!.push({
              kind: "button",
              label: translate(boundaries.retry.label),
              handler: {
                kind: "collection",
                collectionId: paginated.collectionId,
                operation: pagination?.lastOperation === "prepend"
                  ? "prepend"
                  : pagination?.lastOperation === "append" ? "append" : "refresh",
              },
              presentation: boundaries.retry.presentation,
              accessibility: localizedAccessibility(boundaries.retry.accessibility),
              interaction: boundaries.retry.interaction,
            });
          }
          return {
            kind: "repeat",
            ...styleIdentity,
            items: values.map((value, index) => ({
              index,
              identity: identities[index]!.identity,
              stableIdentity: identities[index]!.stable,
              value,
              children: render(node.body, { ...scope, [node.item]: value }, suppliedSlots),
            })),
            ...(pagination === undefined
              ? {}
              : {
                  continuation: {
                    collectionId: paginated!.collectionId,
                    loaded: pagination.loaded,
                    phase: pagination.phase,
                    ...(pagination.lastOperation === undefined
                      ? {}
                      : { lastOperation: pagination.lastOperation }),
                    strategy: pagination.strategy,
                    ...(pagination.prefetchAheadItems === undefined
                      ? {}
                      : { prefetchAheadItems: pagination.prefetchAheadItems }),
                    ...(pagination.prefetchBehindItems === undefined
                      ? {}
                      : { prefetchBehindItems: pagination.prefetchBehindItems }),
                    ...(pagination.window === undefined
                      ? {}
                      : { window: pagination.window }),
                    ...(pagination.restorationAnchor === undefined
                      ? {}
                      : { restorationAnchor: pagination.restorationAnchor }),
                    ...(pagination.revalidation === undefined
                      ? {}
                      : {
                          freshness: {
                            source: pagination.revalidation.source,
                            connectivity: pagination.revalidation.connectivity,
                            stale: pagination.revalidation.stale,
                          },
                        }),
                    ...(pagination.reconciliation === undefined
                      ? {}
                      : {
                          reconciliation: {
                            added: pagination.reconciliation.added.length,
                            updated: pagination.reconciliation.updated.length,
                            unchanged: pagination.reconciliation.unchanged.length,
                            removed: pagination.reconciliation.removed.length,
                            retainedRemoved:
                              pagination.reconciliation.retainedRemoved.length,
                          },
                        }),
                    ...(pagination.optimism === undefined
                      ? {}
                      : { optimism: pagination.optimism }),
                    hasMore: pagination.page.pageInfo.hasMore,
                    hasPrevious: pagination.page.pageInfo.hasPrevious ?? false,
                    ...(pagination.error === undefined
                      ? {}
                      : {
                          error: options.errorMessage?.(pagination.error) ??
                            (pagination.error instanceof Error
                              ? pagination.error.message
                              : String(pagination.error)),
                        }),
                  },
                }),
            ...(boundaryKind === undefined || boundaryChildren === undefined
              ? {}
              : { boundary: { kind: boundaryKind, children: boundaryChildren } }),
            presentation: node.presentation,
            accessibility: node.accessibility,
            interaction: node.interaction,
          };
        }
        if (node.kind === "component") {
          const props = Object.fromEntries(
            node.props.map((binding) => [
              binding.name,
              // A literal handed to a `text` prop is authored text; anything else is data.
              binding.text ? authoredText(binding.value, evaluate(binding.value, scope)) : evaluate(binding.value, scope),
            ]),
          );
          const slots = Object.fromEntries(node.slots.map((slot) => [
            slot.name,
            render(slot.children, scope, suppliedSlots),
          ]));
          const componentTree = options.components?.[node.componentId];
          return {
            kind: "componentInstance",
            ...styleIdentity,
            id: node.instanceId,
            componentId: node.componentId,
            props,
            slots: componentTree === undefined
              ? Object.entries(slots).map(([slot, children]) => ({ slot, children }))
              : [],
            children: componentTree === undefined
              ? render(node.children, scope, suppliedSlots)
              : render(componentTree, { ...scope, ...props }, slots),
            variants: [...node.variants],
            presentation: node.presentation,
            accessibility: node.accessibility,
            interaction: node.interaction,
          };
        }
        if (node.kind === "slot") {
          return {
            kind: "slot",
            ...styleIdentity,
            name: node.name,
            fallback: suppliedSlots[node.name] ?? render(node.fallback, scope, suppliedSlots),
            presentation: node.presentation,
            accessibility: node.accessibility,
            interaction: node.interaction,
          };
        }
        // Slots filled by the surrounding instance stay reachable however deep
        // the component nests them.
        const children = render(node.children, scope, suppliedSlots);
        // A gesture's release may carry values from the render scope (a prop or
        // the repeated item). Fix them now, so hosts only ever see literals.
        const releases = node.interaction.gesture?.releases;
        const interaction = releases?.some((release) => release.arguments.some((argument) => argument.expression !== undefined))
          ? {
              ...node.interaction,
              gesture: {
                ...node.interaction.gesture!,
                releases: releases.map((release) => ({
                  ...release,
                  arguments: release.arguments.map((argument) => {
                    if (argument.expression === undefined) return argument;
                    const value = evaluate(argument.expression, scope);
                    return {
                      name: argument.name,
                      value: typeof value === "string" || typeof value === "number" || typeof value === "boolean" ? value : null,
                    };
                  }),
                })),
              },
            }
          : node.interaction;
        return {
          kind: "container",
          ...styleIdentity,
          layout: node.layout,
          children,
          presentation: node.presentation,
          accessibility: node.accessibility,
          interaction,
        };
      });

      const tree = render(renderTree, rootScope());
      for (const [key, unsubscribe] of actionSubscriptions) {
        if (!dependencies.has(key)) {
          unsubscribe();
          actionSubscriptions.delete(key);
        }
      }
      for (const [key, dependency] of dependencies) {
        if (actionSubscriptions.has(key)) continue;
        let initial = true;
        const unsubscribe = options.actionState!.subscribe(
          dependency.action,
          dependency.input,
          () => {
            if (initial) return;
            recompute();
          },
        );
        initial = false;
        actionSubscriptions.set(key, unsubscribe);
      }
      revision += 1;
      current = { revision, tree };
      recomputing = false;
      for (const listener of listeners) {
        try {
          listener(current);
        } catch {
          // View-model transitions must not be interrupted by a UI observer.
        }
      }
    } while (rerun && !disposed);
  };

  recompute();
  for (const root of Object.values(options.roots)) {
    if (isRuntimeReactiveValue(root)) rootSubscriptions.push(root.subscribe(recompute));
  }
  return {
    get snapshot() {
      return current;
    },
    subscribe: (listener) => {
      listeners.add(listener);
      try {
        listener(current);
      } catch (error) {
        listeners.delete(listener);
        throw error;
      }
      return () => listeners.delete(listener);
    },
    invokeCollection: (collectionId, operation) => {
      const collection = collections.get(collectionId);
      if (!collection) {
        return Promise.reject(new RuntimePaginationError(
          `Unknown paginated collection ${collectionId}`,
        ));
      }
      return operation === "prepend"
        ? collection.prepend()
        : operation === "append" ? collection.append() : collection.refresh();
    },
    setCollectionScrollAnchor: (collectionId, anchor) => {
      const collection = collections.get(collectionId);
      if (!collection) {
        throw new RuntimePaginationError(`Unknown incremental collection ${collectionId}`);
      }
      collection.setScrollAnchor(anchor);
    },
    setLocalState: (_stateId, field, value) => {
      const state = options.roots.state;
      if (!state || !isRuntimeReactiveValue(state) || typeof (state as { set?: unknown }).set !== "function") {
        throw new Error("Local state root is not writable");
      }
      const currentState = state.read();
      if (typeof currentState !== "object" || currentState === null || Array.isArray(currentState) || !Object.hasOwn(currentState, field)) {
        throw new Error(`Unknown local state field ${field}`);
      }
      (state as RuntimeMutableReactiveValue<Record<string, unknown>>).set({
        ...(currentState as Record<string, unknown>),
        [field]: value,
      });
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      rootSubscriptions.splice(0).forEach((unsubscribe) => unsubscribe());
      for (const unsubscribe of actionSubscriptions.values()) unsubscribe();
      actionSubscriptions.clear();
      listeners.clear();
    },
  };
}

export interface RuntimeSubscriptionEvent {
  name: string;
  payload: unknown;
  id?: string;
  cursor?: string;
  occurredAt?: number;
}

export interface RuntimeSubscriptionRequest {
  events: readonly string[];
  cursor?: string;
  signal: AbortSignal;
}

export interface RuntimeSubscriptionSource {
  open(
    request: RuntimeSubscriptionRequest,
  ): AsyncIterable<RuntimeSubscriptionEvent> | Promise<AsyncIterable<RuntimeSubscriptionEvent>>;
}

export type RuntimeEventPumpPhase =
  | "idle"
  | "connecting"
  | "connected"
  | "retrying"
  | "stopping"
  | "stopped"
  | "failed";

export interface RuntimeEventPumpSnapshot {
  phase: RuntimeEventPumpPhase;
  reconnectAttempts: number;
  cursor?: string;
  error?: unknown;
}

export interface RuntimeEventPumpErrorContext {
  attempt: number;
  cursor?: string;
}

export interface RuntimeEventPumpOptions {
  maxReconnectAttempts?: number;
  reconnectDelayMs?: (attempt: number, error: unknown) => number;
  wait?: (delayMs: number, signal: AbortSignal) => Promise<void>;
  onError?: (error: unknown, context: RuntimeEventPumpErrorContext) => void;
}

export interface RuntimeEventPump extends RuntimeLifecycleAdapter {
  readonly snapshot: RuntimeEventPumpSnapshot;
  start(): void;
  completion(): Promise<void>;
  subscribe(listener: (snapshot: RuntimeEventPumpSnapshot) => void): () => void;
}

export class RuntimeSubscriptionError extends Error {
  constructor(
    readonly code: "source_ended" | "unknown_event" | "invalid_payload",
    message: string,
    readonly event?: string,
    readonly issues?: readonly RuntimeCodecIssue[],
  ) {
    super(message);
    this.name = "RuntimeSubscriptionError";
  }
}

function waitForRuntimeEventReconnect(
  delayMs: number,
  signal: AbortSignal,
): Promise<void> {
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, delayMs);
    const abort = (): void => {
      clearTimeout(timeout);
      reject(signal.reason);
    };
    signal.addEventListener("abort", abort, { once: true });
  });
}

/**
 * Consumes a transport-owned async event stream while keeping reconnect,
 * cursor, lifecycle, and dispatch semantics independent of that transport.
 */
export function createRuntimeEventPump(
  source: RuntimeSubscriptionSource,
  events: readonly string[],
  handle: (event: RuntimeSubscriptionEvent) => void | Promise<void>,
  options: RuntimeEventPumpOptions = {},
): RuntimeEventPump {
  if (events.length === 0) {
    throw new TypeError("Runtime event pumps require at least one event name");
  }
  const eventNames = [...new Set(events)];
  if (eventNames.some((event) => !event)) {
    throw new TypeError("Runtime event pump names must be non-empty");
  }
  const maxReconnectAttempts = options.maxReconnectAttempts ?? Number.POSITIVE_INFINITY;
  if (
    maxReconnectAttempts < 0 ||
    (!Number.isInteger(maxReconnectAttempts) && maxReconnectAttempts !== Number.POSITIVE_INFINITY)
  ) {
    throw new RangeError("maxReconnectAttempts must be a non-negative integer or Infinity");
  }
  const reconnectDelayMs = options.reconnectDelayMs ??
    ((attempt: number) => Math.min(1_000 * 2 ** (attempt - 1), 30_000));
  const wait = options.wait ?? waitForRuntimeEventReconnect;
  const listeners = new Set<(snapshot: RuntimeEventPumpSnapshot) => void>();
  let state: RuntimeEventPumpSnapshot = {
    phase: "idle",
    reconnectAttempts: 0,
  };
  let controller: AbortController | undefined;
  let task: Promise<void> | undefined;
  let started = false;

  const transition = (
    phase: RuntimeEventPumpPhase,
    update: Partial<Omit<RuntimeEventPumpSnapshot, "phase">> = {},
  ): void => {
    state = { ...state, ...update, phase };
    for (const listener of listeners) {
      try {
        listener(state);
      } catch {
        // A lifecycle observer cannot interrupt stream processing.
      }
    }
  };

  const run = async (signal: AbortSignal): Promise<void> => {
    let attempts = 0;
    let cursor: string | undefined;
    while (!signal.aborted) {
      try {
        transition("connecting", { reconnectAttempts: attempts, ...(cursor ? { cursor } : {}) });
        const stream = await source.open({
          events: eventNames,
          ...(cursor ? { cursor } : {}),
          signal,
        });
        transition("connected", { reconnectAttempts: attempts, ...(cursor ? { cursor } : {}) });
        for await (const event of stream) {
          if (signal.aborted) break;
          await handle(event);
          if (event.cursor !== undefined) cursor = event.cursor;
          attempts = 0;
          transition("connected", {
            reconnectAttempts: attempts,
            ...(cursor ? { cursor } : {}),
            error: undefined,
          });
        }
        if (signal.aborted) break;
        throw new RuntimeSubscriptionError(
          "source_ended",
          "Runtime subscription source ended before shutdown",
        );
      } catch (error) {
        if (signal.aborted) break;
        attempts += 1;
        try {
          options.onError?.(error, {
            attempt: attempts,
            ...(cursor ? { cursor } : {}),
          });
        } catch {
          // Diagnostics must not replace the subscription failure or interrupt recovery.
        }
        if (attempts > maxReconnectAttempts) {
          transition("failed", {
            reconnectAttempts: attempts,
            ...(cursor ? { cursor } : {}),
            error,
          });
          return;
        }
        const delayMs = reconnectDelayMs(attempts, error);
        if (!Number.isFinite(delayMs) || delayMs < 0) {
          transition("failed", {
            reconnectAttempts: attempts,
            ...(cursor ? { cursor } : {}),
            error: new RangeError("Event pump reconnect delay must be finite and non-negative"),
          });
          return;
        }
        transition("retrying", {
          reconnectAttempts: attempts,
          ...(cursor ? { cursor } : {}),
          error,
        });
        try {
          await wait(delayMs, signal);
        } catch (waitError) {
          if (!signal.aborted) {
            transition("failed", {
              reconnectAttempts: attempts,
              ...(cursor ? { cursor } : {}),
              error: waitError,
            });
            return;
          }
        }
      }
    }
    transition("stopped", {
      ...(cursor ? { cursor } : {}),
      error: undefined,
    });
  };

  const stop = async (): Promise<void> => {
    if (!started) {
      transition("stopped");
      return;
    }
    if (state.phase !== "stopped" && state.phase !== "failed") {
      transition("stopping");
      controller?.abort(new Error("Runtime event pump stopped"));
    }
    await task;
  };

  return {
    get snapshot() {
      return state;
    },
    start: () => {
      if (started) return;
      started = true;
      controller = new AbortController();
      task = run(controller.signal).finally(() => {
        started = false;
        controller = undefined;
      });
    },
    completion: () => task ?? Promise.resolve(),
    subscribe: (listener) => {
      listeners.add(listener);
      try {
        listener(state);
      } catch (error) {
        listeners.delete(listener);
        throw error;
      }
      return () => listeners.delete(listener);
    },
    health: () => state.phase === "failed"
      ? { status: "unhealthy", message: "Event pump exhausted its reconnect policy" }
      : state.phase === "retrying"
        ? { status: "degraded", message: "Event pump is reconnecting" }
        : state.phase === "connected"
          ? { status: "healthy" }
          : { status: "degraded", message: `Event pump is ${state.phase}` },
    drain: stop,
    stop,
  };
}
