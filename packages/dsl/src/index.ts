import type {
  ApplicationIr,
  AuthenticationManifest,
  AuthorizationPermission,
  AuthorizationPredicate,
  AuthorizationRelationship,
  AuthorizationRule,
  Edge,
  Node,
  Expression as IrQueryExpression,
  MutationStatement as IrMutationStatement,
  RenderNode as IrRenderNode,
  RenderPath as IrRenderPath,
  TypeExpression as IrTypeExpression,
  ReferenceTarget,
} from "@slopmissle/ir";
import {
  analyze,
  createProviderIr,
  durationExpression,
  durationMilliseconds,
  parseIr,
  validateScheduleTiming,
  designStyleParts,
  designStyleProperties,
  designStyleStates,
  mcpToolNamePattern,
  textTypeProblems,
  translationProblems,
  type McpExposure,
  type DesignStylePart,
  type DesignStyleProperty,
  type DesignStyleState,
  type DurationUnit,
} from "@slopmissle/ir";
import {
  isActionDeclaration,
  isAuditDeclaration,
  isAggregateExpression,
  isAssetDeclaration,
  isAssetRenderNode,
  isAuthenticatedAuthorizationRule,
  isAuthenticationDeclaration,
  isAuthorizationOperationDeclaration,
  isAuthorizationRelationshipDeclaration,
  isAssertStatement,
  isBinaryExpression,
  isBooleanQueryLiteral,
  isBooleanLiteralType,
  isBlobAdapterDeclaration,
  isBlobStoreDeclaration,
  isButtonRenderNode,
  isInputRenderNode,
  isCapabilityDeclaration,
  isComponentDeclaration,
  isConfigurationDeclaration,
  isComponentInstance,
  isCallExpression,
  isCacheAdapterDeclaration,
  isConditionalExpression,
  isConditionAuthorizationRule,
  isConditionalRenderNode,
  isCreateStatement,
  isDeleteStatement,
  isDecimalQueryLiteral,
  isDecimalLiteralType,
  isDesignTokenDeclaration,
  isDesignAssetDeclaration,
  isDesignSystemDeclaration,
  isDesignStyleDeclaration,
  isDispatchHandler,
  isEffectDeclaration,
  isEmitStatement,
  isEntityDeclaration,
  isEveryoneAuthorizationRule,
  isEventDeclaration,
  isFeatureFlagDeclaration,
  isFormRenderNode,
  isIdentityDeclaration,
  isIdempotencyPolicyDeclaration,
  isImageRenderNode,
  isIfStatement,
  isIntegerQueryLiteral,
  isIntegerLiteralType,
  isIncludedPermissionAuthorizationRule,
  isInvariantDeclaration,
  isJobDeclaration,
  isKeyValueAdapterDeclaration,
  isKeyValueStoreDeclaration,
  isGridRenderNode,
  isGestureRenderNode,
  isLayoutDeclaration,
  isLocalStateDeclaration,
  isMutationDeclaration,
  isNamedType,
  isNavigationDeclaration,
  isNavigateHandler,
  isNullLiteral,
  isNullLiteralType,
  isListExpression,
  isLetStatement,
  isObjectExpression,
  isObjectType,
  isLocaleHandler,
  isLocalizationDeclaration,
  isTranslationDeclaration,
  isMcpServerDeclaration,
  isOutboxDeclaration,
  isOidcAuthenticationProviderDeclaration,
  isOverlayRenderNode,
  isOptionalType,
  isPolicyDeclaration,
  isPermissionDeclaration,
  isPersistenceDeclaration,
  isPathExpression,
  isPasswordAuthenticationProviderDeclaration,
  isQueryDeclaration,
  isQueryCacheDeclaration,
  isQueryMutationStatement,
  isRateLimitDeclaration,
  isPrimitiveType,
  isReferenceType,
  isRepeatRenderNode,
  isReturnStatement,
  isRelationDeclaration,
  isRelationshipAuthorizationRule,
  isRelatedPermissionAuthorizationRule,
  isRoleDeclaration,
  isRoleAuthorizationRule,
  isScopedRoleAuthorizationRule,
  isScrollRenderNode,
  isServerStateDeclaration,
  isDerivedStateDeclaration,
  isDeploymentDeclaration,
  isIntegrationDeclaration,
  isInvokeStatement,
  isSessionStateDeclaration,
  isSetStateHandler,
  isSubscriptionDeclaration,
  isSlotRenderNode,
  isSplitRenderNode,
  isStackRenderNode,
  isStringQueryLiteral,
  isStringLiteralType,
  isTextRenderNode,
  isTransactionDeclaration,
  isTypeDeclaration,
  isUnionType,
  isUnaryExpression,
  isUpdateStatement,
  isViewDeclaration,
  isWorkflowDeclaration,
  isAgentDeclaration,
  isHandoffDeclaration,
  isProcessDeclaration,
  isConsistencyDeclaration,
  isSagaDeclaration,
  isMigrationDeclaration,
  isDeprecationDeclaration,
  isSyncDeclaration,
  isCollaborationDeclaration,
  isSpecDeclaration,
  isSemanticTestDeclaration,
  isTestGivenStatement,
  isTestWhenStatement,
  isTestExpectStatement,
  isTestEventExpectStatement,
  isPropertyDeclaration,
  isObserveDeclaration,
  isPerformanceBudgetDeclaration,
  isClassificationDeclaration,
  isConsentDeclaration,
  isWebhookDeclaration,
  isScheduleDeclaration,
  isScheduleMissedRunsOption,
  isScheduleOverlapOption,
  isScheduleTimezoneOption,
  isSearchIndexDeclaration,
  isSearchAdapterDeclaration,
  isVectorIndexDeclaration,
  isEmbeddingProviderDeclaration,
  isVectorAdapterDeclaration,
  isSchedulerAdapterDeclaration,
  isSchedulerBatchSizeOption,
  isSchedulerLeaseOption,
  isSchedulerPollIntervalOption,
  isExternHandlerDeclaration,
  isExternFunctionDeclaration,
  isFunctionDeclaration,
  isPredicateDeclaration,
  isTraitDeclaration,
  isListType,
  type McpExposure as McpExposureSyntax,
  type PathExpression as AstPathExpression,
  type CallExpression as AstCallExpression,
  type AuthorizationRule as AstAuthorizationRule,
  type Expression as AstQueryExpression,
  type MutationStatement as AstMutationStatement,
  type QueryLiteral as AstQueryLiteral,
  type RenderNode as AstRenderNode,
  type TypeExpression as AstTypeExpression,
  type Declaration,
  type Model,
} from "./generated/ast.js";
export { semanticRenameReferenceSpans, type SemanticReferenceSpan, type SemanticRenameTarget } from "./semantic-references.js";
import { createSlopmissleServices } from "./slopmissle-module.js";
import { buildTargetProfiles, slug } from "./build-targets.js";
import { IrGraphBuilder } from "./lowering/ir-graph-builder.js";
import {
  lowerConfigurationDeclaration,
  lowerFeatureFlagDeclaration,
  type LoweringFailure,
} from "./lowering/operational-configuration.js";

export interface CompileDiagnostic {
  code: string;
  message: string;
  line?: number | undefined;
  column?: number | undefined;
}

export class CompileError extends Error {
  constructor(public readonly diagnostics: ReadonlyArray<CompileDiagnostic>) {
    super(
      diagnostics
        .map((diagnostic) => {
          const location = diagnostic.line
            ? `:${diagnostic.line}:${diagnostic.column ?? 1}`
            : "";
          return `${diagnostic.code}${location}: ${diagnostic.message}`;
        })
        .join("\n"),
    );
    this.name = "CompileError";
  }
}

export type RelationalDialect = "postgres" | "sqlite";

export interface BuildTargetProfile {
  name: string;
  persistenceId: string;
  dialect: RelationalDialect;
  deploymentId?: string;
  renderer?: string;
  host?: string;
  template?: string;
  designSystemId?: string;
}

export interface CompiledProject {
  application: ApplicationIr;
  targets: BuildTargetProfile[];
}

const services = createSlopmissleServices();

function syntaxDiagnostics(source: string): {
  model: Model;
  diagnostics: CompileDiagnostic[];
} {
  const result = services.Slopmissle.parser.LangiumParser.parse<Model>(source);
  const parserLocation = (error: (typeof result.parserErrors)[number]) => {
    const tokenLine = error.token.startLine;
    const tokenColumn = error.token.startColumn;
    if (Number.isFinite(tokenLine) && Number.isFinite(tokenColumn)) {
      return { line: tokenLine, column: tokenColumn };
    }
    const lines = source.split(/\r\n|\r|\n/);
    return {
      line: lines.length,
      column: (lines.at(-1)?.length ?? 0) + 1,
    };
  };
  const diagnostics: CompileDiagnostic[] = [
    ...result.lexerErrors.map((error) => ({
      code: "LEXER_ERROR",
      message: error.message,
      line: error.line,
      column: error.column,
    })),
    ...result.parserErrors.map((error) => ({
      code: "PARSER_ERROR",
      message: error.message,
      ...parserLocation(error),
    })),
  ];
  return { model: result.value, diagnostics };
}

function lower(model: Model): ApplicationIr {
  const typeDeclarations = new Map(
    model.declarations
      .filter(isTypeDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const entities = new Map(
    model.declarations
      .filter(isEntityDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const queries = new Map(
    model.declarations
      .filter(isQueryDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const relations = new Map(
    model.declarations
      .filter(isRelationDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const invariants = new Map(
    model.declarations
      .filter(isInvariantDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const mutations = new Map(
    model.declarations
      .filter(isMutationDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const actions = new Map(
    model.declarations
      .filter(isActionDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const components = new Map(
    model.declarations
      .filter(isComponentDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const views = new Map(
    model.declarations
      .filter(isViewDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const layouts = new Map(
    model.declarations
      .filter(isLayoutDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const navigations = new Map(
    model.declarations
      .filter(isNavigationDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const identities = new Map(
    model.declarations
      .filter(isIdentityDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const roles = new Map(
    model.declarations
      .filter(isRoleDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const capabilities = new Map(
    model.declarations
      .filter(isCapabilityDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const authorizationRelationships = new Map(
    model.declarations
      .filter(isAuthorizationRelationshipDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const authenticationDeclarations = model.declarations.filter(
    isAuthenticationDeclaration,
  );
  const permissions = new Map(
    model.declarations
      .filter(isPermissionDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const authorizationOperations = new Map(
    model.declarations
      .filter(isAuthorizationOperationDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const transactions = new Map(
    model.declarations
      .filter(isTransactionDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const events = new Map(
    model.declarations
      .filter(isEventDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const effects = new Map(
    model.declarations
      .filter(isEffectDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const integrations = new Map(
    model.declarations
      .filter(isIntegrationDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const webhooks = new Map(
    model.declarations
      .filter(isWebhookDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const audits = new Map(
    model.declarations
      .filter(isAuditDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const searchIndexes = new Map(
    model.declarations
      .filter(isSearchIndexDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const searchAdapters = new Map(
    model.declarations
      .filter(isSearchAdapterDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const vectorIndexes = new Map(
    model.declarations.filter(isVectorIndexDeclaration).map((declaration) => [declaration.name, declaration]),
  );
  const embeddingProviders = new Map(
    model.declarations.filter(isEmbeddingProviderDeclaration).map((declaration) => [declaration.name, declaration]),
  );
  const vectorAdapters = new Map(
    model.declarations.filter(isVectorAdapterDeclaration).map((declaration) => [declaration.name, declaration]),
  );
  const deployments = new Map(
    model.declarations
      .filter(isDeploymentDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const assets = new Map(
    model.declarations
      .filter(isAssetDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const designAssets = new Map(
    model.declarations
      .filter(isDesignAssetDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const designSystems = new Map(
    model.declarations
      .filter(isDesignSystemDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const blobStores = new Map(
    model.declarations
      .filter(isBlobStoreDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const blobAdapters = new Map(
    model.declarations
      .filter(isBlobAdapterDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const queryCaches = new Map(
    model.declarations
      .filter(isQueryCacheDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const cacheAdapters = new Map(
    model.declarations
      .filter(isCacheAdapterDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const keyValueStores = new Map(
    model.declarations
      .filter(isKeyValueStoreDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const keyValueAdapters = new Map(
    model.declarations
      .filter(isKeyValueAdapterDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const schedulerAdapters = new Map(
    model.declarations
      .filter(isSchedulerAdapterDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const configurations = new Map(
    model.declarations
      .filter(isConfigurationDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const subscriptions = new Map(
    model.declarations
      .filter(isSubscriptionDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const serverStates = new Map(
    model.declarations
      .filter(isServerStateDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const localStates = new Map(
    model.declarations
      .filter(isLocalStateDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const derivedStates = new Map(
    model.declarations
      .filter(isDerivedStateDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const sessionStates = new Map(
    model.declarations
      .filter(isSessionStateDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const workflows = new Map(
    model.declarations
      .filter(isWorkflowDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const jobs = new Map(
    model.declarations
      .filter(isJobDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const schedules = new Map(model.declarations.filter(isScheduleDeclaration).map((d) => [d.name, d]));
  const externHandlers = new Map(model.declarations.filter(isExternHandlerDeclaration).map((d) => [d.name, d]));
  const externFunctions = new Map(model.declarations.filter(isExternFunctionDeclaration).map((d) => [d.name, d]));
  const functionDeclarations = new Map(model.declarations.filter(isFunctionDeclaration).map((d) => [d.name, d]));
  const predicateDeclarations = new Map(model.declarations.filter(isPredicateDeclaration).map((d) => [d.name, d]));
  const traitDeclarations = new Map(model.declarations.filter(isTraitDeclaration).map((d) => [d.name, d]));
  const fieldsForEntity = (entity: NonNullable<ReturnType<typeof entities.get>>) => [
    ...entity.traits.flatMap((trait) => traitDeclarations.get(trait.$refText)?.fields ?? []),
    ...entity.fields,
  ];
  const classifiedFields = new Map<string, Set<string>>();
  for (const classification of model.declarations.filter(isClassificationDeclaration)) {
    const fields = classifiedFields.get(classification.entity.$refText) ?? new Set<string>();
    fields.add(classification.field);
    classifiedFields.set(classification.entity.$refText, fields);
  }
  const persistenceDeclarations = new Map(
    model.declarations
      .filter(isPersistenceDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const advancedDeclarations = model.declarations
      .filter((declaration) =>
        isAgentDeclaration(declaration) || isHandoffDeclaration(declaration) ||
        isProcessDeclaration(declaration) || isConsistencyDeclaration(declaration) ||
        isSagaDeclaration(declaration) || isMigrationDeclaration(declaration) ||
        isDeprecationDeclaration(declaration) || isSyncDeclaration(declaration) ||
        isCollaborationDeclaration(declaration) || isSpecDeclaration(declaration) ||
        isSemanticTestDeclaration(declaration) || isPropertyDeclaration(declaration) ||
        isObserveDeclaration(declaration) || isPerformanceBudgetDeclaration(declaration) ||
        isClassificationDeclaration(declaration) || isConsentDeclaration(declaration),
      );
  let mcpServerName: string | undefined;
  const mcpToolOwners = new Map<string, string>();
  /** `ReadyMissions` -> `ready_missions`: the default MCP tool name. */
  const mcpToolNameFor = (name: string): string =>
    name.replace(/([a-z0-9])([A-Z])/g, "$1_$2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2").toLowerCase();
  const lowerMcpExposure = (
    ownerKind: "Query" | "Action",
    ownerName: string,
    exposure: McpExposureSyntax | undefined,
    reads: boolean,
  ): { mcp?: McpExposure } => {
    if (exposure === undefined) return {};
    const owner = `${ownerKind} ${ownerName}`;
    if (exposure.description === undefined || exposure.description.trim() === "") throw new CompileError([{
      code: "MCP_DESCRIPTION_REQUIRED",
      message: `${owner} is offered over MCP and needs a description: an AI client only knows a tool by what it says about itself`,
    }]);
    const tool = exposure.toolName ?? mcpToolNameFor(ownerName);
    if (!mcpToolNamePattern.test(tool)) throw new CompileError([{
      code: "INVALID_MCP_TOOL_NAME",
      message: `${owner} MCP tool name "${tool}" must be 1-64 letters, digits, underscores or hyphens`,
    }]);
    const taken = mcpToolOwners.get(tool);
    if (taken !== undefined) throw new CompileError([{
      code: "DUPLICATE_MCP_TOOL",
      message: `${owner} and ${taken} are both offered as MCP tool "${tool}"; give one of them its own name with tool "..."`,
    }]);
    mcpToolOwners.set(tool, owner);
    if (reads && exposure.readOnly === "false") throw new CompileError([{
      code: "INVALID_MCP_HINT",
      message: `${owner} only reads, so it cannot be marked readOnly false`,
    }]);
    const readOnly = reads || exposure.readOnly === "true";
    if (readOnly && exposure.destructive === "true") throw new CompileError([{
      code: "INVALID_MCP_HINT",
      message: `${owner} cannot be both readOnly and destructive`,
    }]);
    return {
      mcp: {
        tool,
        ...(exposure.title === undefined ? {} : { title: exposure.title }),
        description: exposure.description,
        readOnly,
        // Unless told otherwise, a tool that writes is assumed able to do harm.
        destructive: readOnly ? false : exposure.destructive !== "false",
        idempotent: readOnly ? true : exposure.idempotent === "true",
        capabilityIds: exposure.capabilities.map((capability) => capabilityIdFor(capability.$refText)),
      },
    };
  };
  const stableId = (identity: string | undefined, fallback: string): string =>
    identity ?? fallback;
  const advancedIdFor = (kind: string, name: string): string => {
    const declaration = advancedDeclarations.find((candidate) =>
      candidate.name === name && slug(candidate.$type).replace(/-declaration$/, "") === kind,
    );
    return stableId(declaration?.identity, `${kind}.${slug(name)}`);
  };
  const typeIdFor = (name: string): string =>
    stableId(typeDeclarations.get(name)?.identity, `type.${slug(name)}`);
  const entityIdFor = (name: string): string =>
    stableId(entities.get(name)?.identity, `entity.${slug(name)}`);
  const fieldIdFor = (entityName: string, fieldName: string): string => {
    const entityId = entityIdFor(entityName);
    const field = entities
      .get(entityName)
      ?.fields.find((candidate) => candidate.name === fieldName);
    return stableId(field?.identity, `${entityId}.field.${slug(fieldName)}`);
  };
  const queryIdFor = (name: string): string =>
    stableId(queries.get(name)?.identity, `query.${slug(name)}`);
  const relationIdFor = (name: string): string =>
    stableId(relations.get(name)?.identity, `relation.${slug(name)}`);
  const invariantIdFor = (name: string): string =>
    stableId(invariants.get(name)?.identity, `invariant.${slug(name)}`);
  const mutationIdFor = (name: string): string =>
    stableId(mutations.get(name)?.identity, `mutation.${slug(name)}`);
  const actionIdFor = (name: string): string =>
    stableId(actions.get(name)?.identity, `action.${slug(name)}`);
  const componentIdFor = (name: string): string =>
    stableId(components.get(name)?.identity, `component.${slug(name)}`);
  const viewIdFor = (name: string): string =>
    stableId(views.get(name)?.identity, `view.${slug(name)}`);
  const layoutIdFor = (name: string): string =>
    stableId(layouts.get(name)?.identity, `layout.${slug(name)}`);
  const navigationIdFor = (name: string): string =>
    stableId(
      navigations.get(name)?.identity,
      `navigation.${slug(name)}`,
    );
  const identityIdFor = (name: string): string =>
    stableId(identities.get(name)?.identity, `identity.${slug(name)}`);
  const roleIdFor = (name: string): string =>
    stableId(roles.get(name)?.identity, `role.${slug(name)}`);
  const capabilityIdFor = (name: string): string =>
    stableId(
      capabilities.get(name)?.identity,
      `capability.${slug(name)}`,
    );
  const authorizationRelationshipIdFor = (name: string): string =>
    stableId(
      authorizationRelationships.get(name)?.identity,
      `authorization-relationship.${slug(name)}`,
    );
  const permissionIdFor = (name: string): string =>
    stableId(permissions.get(name)?.identity, `permission.${slug(name)}`);
  const authorizationOperationIdFor = (name: string): string =>
    stableId(
      authorizationOperations.get(name)?.identity,
      `authorization-operation.${slug(name)}`,
    );
  const authenticationIdFor = (name: string): string => {
    const declaration = authenticationDeclarations.find(
      (candidate) => candidate.name === name,
    );
    return stableId(declaration?.identity, `authentication.${slug(name)}`);
  };
  const transactionIdFor = (name: string): string =>
    stableId(
      transactions.get(name)?.identity,
      `transaction.${slug(name)}`,
    );
  const eventIdFor = (name: string): string =>
    stableId(events.get(name)?.identity, `event.${slug(name)}`);
  const effectIdFor = (name: string): string =>
    stableId(effects.get(name)?.identity, `effect.${slug(name)}`);
  const subscriptionIdFor = (name: string): string =>
    stableId(
      subscriptions.get(name)?.identity,
      `subscription.${slug(name)}`,
    );
  const serverStateIdFor = (name: string): string =>
    stableId(
      serverStates.get(name)?.identity,
      `server-state.${slug(name)}`,
    );
  const localStateIdFor = (name: string): string =>
    stableId(
      localStates.get(name)?.identity,
      `local-state.${slug(name)}`,
    );
  const derivedStateIdFor = (name: string): string =>
    stableId(
      derivedStates.get(name)?.identity,
      `derived-state.${slug(name)}`,
    );
  const sessionStateIdFor = (name: string): string =>
    stableId(
      sessionStates.get(name)?.identity,
      `session-state.${slug(name)}`,
    );
  const workflowIdFor = (name: string): string =>
    stableId(workflows.get(name)?.identity, `workflow.${slug(name)}`);
  const jobIdFor = (name: string): string =>
    stableId(jobs.get(name)?.identity, `job.${slug(name)}`);
  const integrationIdFor = (name: string): string =>
    stableId(
      integrations.get(name)?.identity,
      `integration.${slug(name)}`,
    );
  const webhookIdFor = (name: string): string =>
    stableId(webhooks.get(name)?.identity, `webhook.${slug(name)}`);
  const auditIdFor = (name: string): string =>
    stableId(audits.get(name)?.identity, `audit.${slug(name)}`);
  const searchIndexIdFor = (name: string): string =>
    stableId(searchIndexes.get(name)?.identity, `search-index.${slug(name)}`);
  const searchAdapterIdFor = (name: string): string =>
    stableId(searchAdapters.get(name)?.identity, `search-adapter.${slug(name)}`);
  const vectorIndexIdFor = (name: string): string =>
    stableId(vectorIndexes.get(name)?.identity, `vector-index.${slug(name)}`);
  const embeddingProviderIdFor = (name: string): string =>
    stableId(embeddingProviders.get(name)?.identity, `embedding-provider.${slug(name)}`);
  const vectorAdapterIdFor = (name: string): string =>
    stableId(vectorAdapters.get(name)?.identity, `vector-adapter.${slug(name)}`);
  const scheduleIdFor = (name: string): string => stableId(schedules.get(name)?.identity, `schedule.${slug(name)}`);
  const configurationIdFor = (name: string): string => stableId(configurations.get(name)?.identity, `configuration.${slug(name)}`);
  const defaultEnvironmentKey = (name: string): string => name
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .toUpperCase();
  const configurationKey = (
    value: string,
    expectedKind?: "string" | "url",
    secretRequired = false,
  ): string => {
    const declaration = configurations.get(value);
    if (declaration) {
      if (expectedKind && declaration.valueKind !== expectedKind) throw new CompileError([{
        code: "CONFIGURATION_TYPE_MISMATCH",
        message: `Configuration ${value} must have type ${expectedKind}`,
      }]);
      if (secretRequired && !declaration.secret) throw new CompileError([{
        code: "CONFIGURATION_SECRET_REQUIRED",
        message: `Configuration ${value} must be declared secret`,
      }]);
      return declaration.environmentKey ?? defaultEnvironmentKey(declaration.name);
    }
    if (/^[A-Z][A-Z0-9_]*$/.test(value)) return value;
    throw new CompileError([{
      code: "UNKNOWN_CONFIGURATION_REFERENCE",
      message: `Unknown configuration reference ${value}`,
    }]);
  };
  const externHandlerIdFor = (name: string): string => stableId(externHandlers.get(name)?.identity, `extern-handler.${slug(name)}`);
  const externFunctionIdFor = (name: string): string => stableId(externFunctions.get(name)?.identity, `extern-function.${slug(name)}`);
  const functionIdFor = (name: string): string => stableId(functionDeclarations.get(name)?.identity ?? predicateDeclarations.get(name)?.identity, `function.${slug(name)}`);
  const agentToolIdFor = (name: string): string => {
    if (queries.has(name)) return queryIdFor(name);
    if (mutations.has(name)) return mutationIdFor(name);
    if (actions.has(name)) return actionIdFor(name);
    if (jobs.has(name)) return jobIdFor(name);
    if (integrations.has(name)) return integrationIdFor(name);
    if (functionDeclarations.has(name) || predicateDeclarations.has(name)) return functionIdFor(name);
    if (externFunctions.has(name)) return externFunctionIdFor(name);
    return externHandlerIdFor(name);
  };
  const durableOperationIdFor = (name: string): string => {
    if (mutations.has(name)) return mutationIdFor(name);
    if (actions.has(name)) return actionIdFor(name);
    if (jobs.has(name)) return jobIdFor(name);
    return externHandlerIdFor(name);
  };
  const deploymentIdFor = (name: string): string =>
    stableId(
      deployments.get(name)?.identity,
      `deployment.${slug(name)}`,
    );
  const assetIdFor = (name: string): string =>
    stableId(assets.get(name)?.identity, `asset.${slug(name)}`);
  const designAssetIdFor = (name: string): string =>
    stableId(designAssets.get(name)?.identity, `design-asset.${slug(name)}`);
  const designTokenIdFor = (name: string): string => {
    const declaration = model.declarations
      .filter(isDesignTokenDeclaration)
      .find((candidate) => candidate.name === name);
    return stableId(declaration?.identity, `design-token.${slug(name)}`);
  };
  const designStyleIdFor = (name: string): string => {
    const declaration = model.declarations
      .filter(isDesignStyleDeclaration)
      .find((candidate) => candidate.name === name);
    return stableId(declaration?.identity, `design-style.${slug(name)}`);
  };
  const designSystemIdFor = (name: string): string =>
    stableId(designSystems.get(name)?.identity, `design-system.${slug(name)}`);
  const blobStoreIdFor = (name: string): string =>
    stableId(blobStores.get(name)?.identity, `blob-store.${slug(name)}`);
  const blobAdapterIdFor = (name: string): string =>
    stableId(blobAdapters.get(name)?.identity, `blob-adapter.${slug(name)}`);
  const queryCacheIdFor = (name: string): string =>
    stableId(queryCaches.get(name)?.identity, `query-cache.${slug(name)}`);
  const cacheAdapterIdFor = (name: string): string =>
    stableId(cacheAdapters.get(name)?.identity, `cache-adapter.${slug(name)}`);
  const keyValueStoreIdFor = (name: string): string =>
    stableId(keyValueStores.get(name)?.identity, `key-value-store.${slug(name)}`);
  const keyValueAdapterIdFor = (name: string): string =>
    stableId(keyValueAdapters.get(name)?.identity, `key-value-adapter.${slug(name)}`);
  const schedulerAdapterIdFor = (name: string): string =>
    stableId(schedulerAdapters.get(name)?.identity, `scheduler-adapter.${slug(name)}`);
  const rateLimitIdFor = (name: string): string => {
    const declaration = model.declarations.find(
      (candidate) => isRateLimitDeclaration(candidate) && candidate.name === name,
    );
    return stableId(declaration?.identity, `rate-limit.${slug(name)}`);
  };
  const idempotencyPolicyIdFor = (name: string): string => {
    const declaration = model.declarations.find(
      (candidate) => isIdempotencyPolicyDeclaration(candidate) && candidate.name === name,
    );
    return stableId(declaration?.identity, `idempotency-policy.${slug(name)}`);
  };

  const lowerTypeExpression = (
    expression: AstTypeExpression,
  ): IrTypeExpression => {
    if (isPrimitiveType(expression)) {
      return {
        kind: "primitive",
        name: expression.primitive as "string" | "integer" | "decimal" | "boolean" | "date" | "timestamp",
      };
    }
    if (isStringLiteralType(expression) || isIntegerLiteralType(expression) || isDecimalLiteralType(expression)) {
      return { kind: "literal", value: expression.value };
    }
    if (isBooleanLiteralType(expression)) {
      return { kind: "literal", value: expression.value };
    }
    if (isNullLiteralType(expression)) return { kind: "literal", value: null };
    if (isNamedType(expression)) {
      return { kind: "named", typeId: typeIdFor(expression.target.$refText) };
    }
    if (isOptionalType(expression)) {
      return { kind: "optional", value: lowerTypeExpression(expression.value) };
    }
    if (isListType(expression)) {
      return { kind: "list", item: lowerTypeExpression(expression.item) };
    }
    if (isReferenceType(expression)) {
      return {
        kind: "reference",
        entityId: entityIdFor(expression.entity.$refText),
      };
    }
    if (isObjectType(expression)) {
      return {
        kind: "object",
        fields: expression.fields.map((field) => ({
          name: field.name,
          valueType: lowerTypeExpression(field.valueType),
        })),
      };
    }
    const union = expression as import("./generated/ast.js").UnionType;
    return {
      kind: "union",
      members: union.members.map(lowerTypeExpression),
    };
  };
  const searchProjectionType = (
    valueType: IrTypeExpression | undefined,
    searchable: boolean,
  ): "text" | "keyword" | "integer" | "decimal" | "boolean" | "date" => {
    while (valueType?.kind === "optional") valueType = valueType.value;
    if (valueType?.kind === "primitive") {
      if (valueType.name === "string") return searchable ? "text" : "keyword";
      if (valueType.name === "integer") return "integer";
      if (valueType.name === "decimal") return "decimal";
      if (valueType.name === "boolean") return "boolean";
      return "date";
    }
    if (valueType?.kind === "literal") {
      if (typeof valueType.value === "number") return Number.isInteger(valueType.value) ? "integer" : "decimal";
      if (typeof valueType.value === "boolean") return "boolean";
    }
    return searchable ? "text" : "keyword";
  };
  const persistenceIdFor = (name: string): string =>
    stableId(
      persistenceDeclarations.get(name)?.identity,
      `persistence.${slug(name)}`,
    );

  const lowerQueryLiteral = (
    literal: AstQueryLiteral,
  ): string | number | boolean | null => {
    if (isStringQueryLiteral(literal) || isIntegerQueryLiteral(literal) || isDecimalQueryLiteral(literal)) {
      return literal.value;
    }
    if (isBooleanQueryLiteral(literal)) return literal.value;
    return null;
  };

  type ReferenceScope = ReadonlyMap<string, ReferenceTarget>;
  const builtinReference = (name: string): ReferenceTarget => ({
    kind: "builtin",
    name,
  });
  const baseReferenceScope: ReferenceScope = new Map([
    ["data", builtinReference("data")],
    ["principal", builtinReference("principal")],
    ["resource", builtinReference("resource")],
    ["actionState", builtinReference("actionState")],
    ["state", {
      kind: "state",
      name: "state",
      stateId: "state.current",
    }],
    ["session", {
      kind: "session",
      name: "session",
      ...(sessionStates.size === 1
        ? { sessionStateId: sessionStateIdFor(sessionStates.keys().next().value!) }
        : {}),
    }],
  ]);

  const referenceTarget = (
    root: string,
    scope: ReferenceScope,
  ): ReferenceTarget => scope.get(root) ?? builtinReference(root);

  const callableTarget = (call: AstCallExpression) => {
    if (call.builtin) return { kind: "builtinFunction" as const, name: call.builtin };
    if (call.actionStateAction && call.actionStateMember) {
      const name = `actionState.${call.actionStateAction.$refText}.${call.actionStateMember}`;
      return { kind: "builtinFunction" as const, name };
    }
    const name = call.callee?.$refText;
    if (!name) throw new CompileError([{ code: "UNKNOWN_CALLABLE", message: "Expression has no callable target" }]);
    const nativeFunction = functionDeclarations.get(name) ?? predicateDeclarations.get(name);
    if (nativeFunction) {
      return {
        kind: "function" as const,
        id: functionIdFor(name),
        name,
      };
    }
    const externFunction = externFunctions.get(name);
    if (externFunction) {
      return {
        kind: "externFunction" as const,
        id: externFunctionIdFor(name),
        name,
      };
    }
    throw new CompileError([{
      code: "UNKNOWN_CALLABLE",
      message: `Expression calls unknown function ${name}`,
    }]);
  };

  const lowerQueryExpression = (
    expression: AstQueryExpression,
    scope: ReferenceScope = baseReferenceScope,
  ): IrQueryExpression => {
    if (isPathExpression(expression)) {
      return {
        kind: "path",
        root: expression.root,
        segments: expression.segments,
        target: referenceTarget(expression.root, scope),
      };
    }
    if (
      isStringQueryLiteral(expression) ||
      isIntegerQueryLiteral(expression) ||
      isDecimalQueryLiteral(expression) ||
      isBooleanQueryLiteral(expression) ||
      isNullLiteral(expression)
    ) {
      return { kind: "literal", value: lowerQueryLiteral(expression) };
    }
    if (isBinaryExpression(expression)) {
      return {
        kind: "binary",
        operator: expression.operator as Extract<
          IrQueryExpression,
          { kind: "binary" }
        >["operator"],
        left: lowerQueryExpression(expression.left, scope),
        right: lowerQueryExpression(expression.right, scope),
      };
    }
    if (isUnaryExpression(expression)) {
      return {
        kind: "unary",
        operator: expression.operator as "not" | "-",
        operand: lowerQueryExpression(expression.operand, scope),
      };
    }
    if (isAggregateExpression(expression)) {
      return {
        kind: "aggregate",
        function: expression.function as Extract<
          IrQueryExpression,
          { kind: "aggregate" }
        >["function"],
        operand: lowerQueryExpression(expression.operand, scope),
      };
    }
    if (isCallExpression(expression)) {
      return {
        kind: "call",
        callee: callableTarget(expression),
        arguments: expression.arguments.map((argument) => lowerQueryExpression(argument, scope)),
      };
    }
    if (isConditionalExpression(expression)) {
      return {
        kind: "conditional",
        condition: lowerQueryExpression(expression.condition, scope),
        whenTrue: lowerQueryExpression(expression.whenTrue, scope),
        whenFalse: lowerQueryExpression(expression.whenFalse, scope),
      };
    }
    if (isObjectExpression(expression)) {
      return {
        kind: "object",
        fields: expression.fields.map((field) => ({
          name: field.name,
          value: lowerQueryExpression(field.value, scope),
        })),
      };
    }
    const list = expression as import("./generated/ast.js").ListExpression;
    return {
      kind: "list",
      items: list.items.map((item) => lowerQueryExpression(item, scope)),
    };
  };

  const queryExpressionPaths = (
    expression: IrQueryExpression,
  ): Extract<IrQueryExpression, { kind: "path" }>[] => {
    switch (expression.kind) {
      case "path":
        return [expression];
      case "literal":
        return [];
      case "unary":
      case "aggregate":
        return queryExpressionPaths(expression.operand);
      case "binary":
        return [
          ...queryExpressionPaths(expression.left),
          ...queryExpressionPaths(expression.right),
        ];
      case "call":
        return expression.arguments.flatMap(queryExpressionPaths);
      case "conditional":
        return [
          ...queryExpressionPaths(expression.condition),
          ...queryExpressionPaths(expression.whenTrue),
          ...queryExpressionPaths(expression.whenFalse),
        ];
      case "object":
        return expression.fields.flatMap((field) =>
          queryExpressionPaths(field.value),
        );
      case "list":
        return expression.items.flatMap(queryExpressionPaths);
    }
  };
  const inferDerivedValueType = (declaration: import("./generated/ast.js").DerivedStateDeclaration): IrTypeExpression => {
    const expression = declaration.expression;
    if (!expression) return { kind: "primitive", name: "boolean" };
    const infer = (value: AstQueryExpression): IrTypeExpression => {
      if (isStringQueryLiteral(value)) return { kind: "primitive", name: "string" };
      if (isIntegerQueryLiteral(value)) return { kind: "primitive", name: "integer" };
      if (isDecimalQueryLiteral(value)) return { kind: "primitive", name: "decimal" };
      if (isBooleanQueryLiteral(value)) return { kind: "primitive", name: "boolean" };
      if (isPathExpression(value) && value.root === "state" && value.segments.length === 1) {
        const field = localStates.get(declaration.source.$refText)?.fields.find((candidate) => candidate.name === value.segments[0]);
        if (field) return lowerTypeExpression(field.valueType);
      }
      if (isUnaryExpression(value)) return value.operator === "not" ? { kind: "primitive", name: "boolean" } : infer(value.operand);
      if (isBinaryExpression(value)) return ["or", "and", "==", "!=", "<", "<=", ">", ">=", "contains"].includes(value.operator) ? { kind: "primitive", name: "boolean" } : infer(value.left);
      if (isConditionalExpression(value)) return infer(value.whenTrue);
      return { kind: "primitive", name: "boolean" };
    };
    return infer(expression);
  };

  const lowerExpressionFields = (
    fields: Array<{ name: string; value: AstQueryExpression }>,
    scope: ReferenceScope = baseReferenceScope,
  ) =>
    fields.map((field) => ({
      name: field.name,
      value: lowerQueryExpression(field.value, scope),
    }));

  const lowerMutationValue = (
    value: unknown,
    scope: ReferenceScope = baseReferenceScope,
  ): Extract<IrMutationStatement, { kind: "let" }>["value"] => {
    if (isQueryMutationStatement(value)) {
      return {
        kind: "query",
        queryId: queryIdFor(value.query.$refText),
        arguments: value.arguments.map((argument) => lowerQueryExpression(argument, scope)),
      };
    }
    if (isCreateStatement(value)) {
      return {
        kind: "create",
        entityId: entityIdFor(value.entity.$refText),
        fields: lowerExpressionFields(value.fields, scope),
      };
    }
    if (isInvokeStatement(value)) {
      return {
        kind: "invoke",
        integrationId: integrationIdFor(value.integration.$refText),
        operation: value.operation,
        arguments: lowerExpressionFields(value.arguments, scope),
      };
    }
    return lowerQueryExpression(value as AstQueryExpression, scope);
  };

  const lowerMutationStatement = (
    statement: AstMutationStatement,
    scope: ReferenceScope = baseReferenceScope,
    ownerId = "mutation",
  ): IrMutationStatement => {
    if (isLetStatement(statement)) {
      return {
        kind: "let",
        name: statement.name,
        value: lowerMutationValue(statement.value, scope),
      };
    }
    if (isIfStatement(statement)) {
      const lowerBranch = (statements: AstMutationStatement[]) => {
        const branchScope = new Map(scope);
        return statements.map((branchStatement) => {
          const lowered = lowerMutationStatement(branchStatement, branchScope, ownerId);
          if (isLetStatement(branchStatement)) {
            branchScope.set(branchStatement.name, {
              kind: "local",
              name: branchStatement.name,
              ownerId,
            });
          }
          return lowered;
        });
      };
      return {
        kind: "if",
        condition: lowerQueryExpression(statement.condition, scope),
        then: lowerBranch(statement.then),
        otherwise: lowerBranch(statement.otherwise),
      };
    }
    if (isQueryMutationStatement(statement)) {
      return lowerMutationValue(statement, scope) as Extract<
        IrMutationStatement,
        { kind: "query" }
      >;
    }
    if (isCreateStatement(statement)) {
      return lowerMutationValue(statement, scope) as Extract<
        IrMutationStatement,
        { kind: "create" }
      >;
    }
    if (isUpdateStatement(statement)) {
      return {
        kind: "update",
        entityId: entityIdFor(statement.entity.$refText),
        key: lowerQueryExpression(statement.key, scope),
        fields: lowerExpressionFields(statement.fields, scope),
      };
    }
    if (isDeleteStatement(statement)) {
      return {
        kind: "delete",
        entityId: entityIdFor(statement.entity.$refText),
        key: lowerQueryExpression(statement.key, scope),
      };
    }
    if (isAssertStatement(statement)) {
      return {
        kind: "assert",
        condition: lowerQueryExpression(statement.condition, scope),
        message: statement.message,
      };
    }
    if (isInvokeStatement(statement)) {
      return lowerMutationValue(statement, scope) as Extract<
        IrMutationStatement,
        { kind: "invoke" }
      >;
    }
    if (isEmitStatement(statement)) {
      return {
        kind: "emit",
        eventId: eventIdFor(statement.event.$refText),
        fields: lowerExpressionFields(statement.fields, scope),
      };
    }
    const returned = statement as import("./generated/ast.js").ReturnStatement;
    return { kind: "return", value: lowerQueryExpression(returned.value, scope) };
  };

  const lowerPath = (
    path: AstPathExpression,
    scope: ReferenceScope = baseReferenceScope,
  ): IrRenderPath => ({
    kind: "path",
    root: path.root,
    segments: path.segments,
    target: referenceTarget(path.root, scope),
  });

  const lowerRenderNode = (
    node: AstRenderNode,
    ownerId: string,
    scope: ReferenceScope = baseReferenceScope,
  ): IrRenderNode => {
    const lowerChildren = (children: AstRenderNode[]) =>
      children.map((child) => lowerRenderNode(child, ownerId, scope));
    const lowerAppearance = (appearance: {
      variant: string;
      tone?: string;
      emphasis?: string;
      density?: string;
    } | undefined) => appearance === undefined ? {} : {
      appearance: {
        variant: appearance.variant,
        ...(appearance.tone === undefined ? {} : {
          tone: appearance.tone as "neutral" | "accent" | "positive" | "warning" | "critical",
        }),
        ...(appearance.emphasis === undefined ? {} : {
          emphasis: appearance.emphasis as "low" | "regular" | "high",
        }),
        ...(appearance.density === undefined ? {} : {
          density: appearance.density as "compact" | "comfortable",
        }),
      },
    };
    const lowerIdentity = (identity: string | undefined) =>
      identity === undefined ? {} : { identity };

    if (isStackRenderNode(node)) {
      return {
        kind: "stack",
        ...lowerIdentity(node.identity),
        direction: node.direction as "vertical" | "horizontal",
        ...(node.gap === undefined ? {} : { gap: node.gap }),
        ...(node.padding === undefined ? {} : { padding: node.padding }),
        ...(node.alignment === undefined ? {} : { alignment: node.alignment }),
        ...lowerAppearance(node.appearance),
        children: lowerChildren(node.children),
      };
    }
    if (isGridRenderNode(node)) {
      return {
        kind: "grid",
        ...lowerIdentity(node.identity),
        columns: node.columns,
        ...(node.gap === undefined ? {} : { gap: node.gap }),
        responsiveColumns: node.responsiveColumns.map((entry) => ({
          breakpoint: entry.breakpoint,
          columns: entry.columns,
        })),
        children: lowerChildren(node.children),
      };
    }
    if (isSplitRenderNode(node)) {
      return {
        kind: "split",
        ...lowerIdentity(node.identity),
        ...(node.ratio === undefined ? {} : { ratio: node.ratio }),
        children: lowerChildren(node.children),
      };
    }
    if (isOverlayRenderNode(node)) {
      return { kind: "overlay", ...lowerIdentity(node.identity), children: lowerChildren(node.children) };
    }
    if (isScrollRenderNode(node)) {
      return {
        kind: "scroll",
        ...lowerIdentity(node.identity),
        axis: node.axis as "vertical" | "horizontal" | "both",
        children: lowerChildren(node.children),
      };
    }
    if (isSlotRenderNode(node)) {
      return {
        kind: "slot",
        ...lowerIdentity(node.identity),
        name: node.name,
        fallback: lowerChildren(node.fallback),
      };
    }
    if (isComponentInstance(node)) {
      return {
        kind: "componentInstance",
        ...lowerIdentity(node.identity),
        id: `${ownerId}.instance.${slug(node.name)}`,
        componentId: componentIdFor(node.component.$refText),
        bindings: node.bindings.map((binding) => ({
          prop: binding.prop,
          value: lowerQueryExpression(binding.value, scope),
        })),
        slots: node.slotFills.map((fill) => ({
          slot: fill.slot,
          children: lowerChildren(fill.children),
        })),
        children: lowerChildren(node.children),
        variants: node.variants,
      };
    }
    if (isConditionalRenderNode(node)) {
      return {
        kind: "conditional",
        ...lowerIdentity(node.identity),
        condition: lowerQueryExpression(node.condition, scope),
        children: lowerChildren(node.children),
        alternate: lowerChildren(node.alternate),
      };
    }
    if (isRepeatRenderNode(node)) {
      const repeatScope = new Map(scope);
      repeatScope.set(node.item, {
        kind: "local",
        name: node.item,
        ownerId,
      });
      const lowerRepeatChildren = (children: AstRenderNode[]) =>
        children.map((child) => lowerRenderNode(child, ownerId, repeatScope));
      return {
        kind: "repeat",
        ...lowerIdentity(node.identity),
        item: node.item,
        collection: lowerQueryExpression(node.collection, scope),
        children: lowerRepeatChildren(node.children),
        loading: lowerRepeatChildren(node.loading),
        empty: lowerRepeatChildren(node.empty),
        error: lowerRepeatChildren(node.error),
        ...(node.retryLabel === undefined ? {} : { retryLabel: node.retryLabel }),
      };
    }
    if (isGestureRenderNode(node)) {
      return {
        kind: "gesture",
        ...lowerIdentity(node.identity),
        gesture: node.gesture as "drag" | "swipe",
        assignments: node.assignments.map((assignment) => ({
          stateId: localStateIdFor(assignment.state.$refText),
          field: assignment.field,
          source: assignment.source as "offsetX" | "offsetY" | "velocityX" | "velocityY",
        })),
        ...(node.threshold === undefined ? {} : { threshold: node.threshold }),
        ...(node.spring === undefined ? {} : { springTokenId: designTokenIdFor(node.spring.$refText) }),
        ...(node.duration === undefined ? {} : { durationTokenId: designTokenIdFor(node.duration.$refText) }),
        ...(node.follow.length === 0 ? {} : { follow: [...new Set(node.follow)] as Array<"offsetX" | "offsetY"> }),
        ...(node.releases.length === 0 ? {} : {
          releases: node.releases.map((release) => ({
            source: release.source as "offsetX" | "offsetY" | "velocityX" | "velocityY",
            operator: release.operator as "==" | "!=" | "<" | "<=" | ">" | ">=",
            threshold: release.threshold,
            actionId: actionIdFor(release.handler.action.$refText),
            arguments: release.handler.arguments.map((argument) => ({
              name: argument.name,
              value: lowerQueryExpression(argument.value, new Map([
                ...scope,
                ...(["offsetX", "offsetY", "velocityX", "velocityY"] as const).map((name) => [name, builtinReference(name)] as const),
              ])),
            })),
          })),
        }),
        children: lowerChildren(node.children),
      };
    }
    if (isTextRenderNode(node)) {
      return {
        kind: "text",
        ...lowerIdentity(node.identity),
        value: lowerQueryExpression(node.value, scope),
        ...(node.format === undefined ? {} : {
          format: {
            kind: node.format as "date" | "datetime" | "money",
            ...(node.currency === undefined ? {} : { currency: node.currency }),
            ...(node.locale === undefined ? {} : { locale: node.locale }),
          },
        }),
        ...lowerAppearance(node.appearance),
      };
    }
    if (isAssetRenderNode(node)) {
      return {
        kind: "asset",
        assetId: designAssetIdFor(node.asset.$refText),
        ...lowerIdentity(node.identity),
        ...lowerAppearance(node.appearance),
      };
    }
    if (isImageRenderNode(node)) {
      return {
        kind: "image",
        ...lowerIdentity(node.identity),
        source: lowerQueryExpression(node.source, scope),
        alt: lowerQueryExpression(node.alt, scope),
        ...(node.width === undefined ? {} : { width: node.width }),
        ...(node.height === undefined ? {} : { height: node.height }),
        ...(node.aspectWidth === undefined || node.aspectHeight === undefined
          ? {}
          : { aspectRatio: node.aspectWidth / node.aspectHeight }),
        fit: (node.fit || "cover") as "cover" | "contain" | "fill" | "none",
        ...lowerAppearance(node.appearance),
      };
    }
    if (isInputRenderNode(node)) {
      return {
        kind: "input",
        ...lowerIdentity(node.identity),
        stateId: localStateIdFor(node.state.$refText),
        field: node.field,
        ...(node.label === undefined ? {} : { label: node.label }),
        ...(node.placeholder === undefined ? {} : { placeholder: node.placeholder }),
        ...lowerAppearance(node.appearance),
      };
    }
    if (isFormRenderNode(node)) {
      const action = actions.get(node.action.$refText);
      const mutation = mutations.get(action!.mutation.$refText)!;
      const inferredFormInput = (name: string): "text" | "integer" | "boolean" | "date" | "datetime" => {
        let valueType = mutation?.parameters.find((parameter) => parameter.name === name)?.valueType;
        while (valueType && isOptionalType(valueType)) valueType = valueType.value;
        if (valueType && isPrimitiveType(valueType)) {
          if (valueType.primitive === "integer") return "integer";
          if (valueType.primitive === "boolean") return "boolean";
          if (valueType.primitive === "date") return "date";
          if (valueType.primitive === "timestamp") return "datetime";
        }
        return "text";
      };
      return {
        kind: "form",
        ...lowerIdentity(node.identity),
        id: `${ownerId}.form.${slug(node.name)}`,
        ...(node.title === undefined ? {} : { title: node.title }),
        actionId: actionIdFor(node.action.$refText),
        ...(node.arguments.length === 0 ? {} : {
          arguments: node.arguments.map((argument) => ({ name: argument.name, value: lowerQueryExpression(argument.value, scope) })),
        }),
        fields: node.fields.map((field) => ({
          name: field.name,
          label: field.label,
          input: (field.input === "string"
            ? "text"
            : field.input === "timestamp"
              ? "datetime"
              : field.input || inferredFormInput(field.name)) as "text" | "integer" | "money" | "boolean" | "enum" | "lookup" | "upload" | "date" | "time" | "datetime",
          required: field.required,
          ...(field.currency === undefined ? {} : { currency: field.currency.toUpperCase() }),
          ...(field.asset?.$refText === undefined ? {} : { assetId: assetIdFor(field.asset.$refText) }),
          ...(field.placeholder === undefined ? {} : { placeholder: field.placeholder }),
          ...(field.initial === undefined ? {} : { initial: lowerQueryExpression(field.initial, scope) }),
          options: [...field.options],
          ...(field.input === "lookup" && field.source && field.valueField
            ? {
                lookup: {
                  source: lowerQueryExpression(field.source, scope),
                  valueField: field.valueField,
                  displayFields: [...field.displayFields],
                  searchFields: [...field.searchFields],
                },
              }
            : {}),
        })),
        submitLabel: node.submitLabel,
        ...lowerAppearance(node.appearance),
      };
    }
    const button = node as import("./generated/ast.js").ButtonRenderNode;
    const action = button.action?.$refText;
    const handler = button.handler;
    const feedback = {
      ...(button.disabledWhen === undefined ? {} : { disabledWhen: lowerQueryExpression(button.disabledWhen, scope) }),
    };
    if (action) {
      return {
        kind: "button",
        ...lowerIdentity(button.identity),
        label: button.label,
        handler: { kind: "dispatch", actionId: actionIdFor(action) },
        ...lowerAppearance(button.appearance),
        ...feedback,
      };
    }
    if (isDispatchHandler(handler)) {
      return {
        kind: "button",
        ...lowerIdentity(button.identity),
        label: button.label,
        handler: {
          kind: "dispatch",
          actionId: actionIdFor(handler.action.$refText),
          ...(handler.arguments.length > 0
            ? {
                arguments: handler.arguments.map((argument) => ({
                  name: argument.name,
                  value: lowerQueryExpression(argument.value, scope),
                })),
              }
            : {}),
        },
        ...lowerAppearance(button.appearance),
        ...feedback,
      };
    }
    if (isSetStateHandler(handler)) {
      return {
        kind: "button",
        ...lowerIdentity(button.identity),
        label: button.label,
        handler: {
          kind: "set",
          stateId: localStateIdFor(handler.state.$refText),
          field: handler.field,
          value: lowerQueryExpression(handler.value, scope),
        },
        ...lowerAppearance(button.appearance),
        ...feedback,
      };
    }
    if (isLocaleHandler(handler)) {
      return {
        kind: "button",
        ...lowerIdentity(button.identity),
        label: button.label,
        handler: { kind: "locale", locale: handler.locale },
        ...lowerAppearance(button.appearance),
        ...feedback,
      };
    }
    const navigation = handler as import("./generated/ast.js").NavigateHandler;
    return {
      kind: "button",
      ...lowerIdentity(button.identity),
      label: button.label,
      handler: {
        kind: "navigate",
        route: navigation.route,
        arguments: navigation.arguments.map((argument) => ({
          name: argument.name,
          value: lowerQueryExpression(argument.value, scope),
        })),
      },
      ...lowerAppearance(button.appearance),
      ...feedback,
    };
  };

  const walkRenderTree = (
    tree: IrRenderNode[],
    visit: (node: IrRenderNode) => void,
  ): void => {
    for (const node of tree) {
      visit(node);
      switch (node.kind) {
        case "stack":
        case "grid":
        case "split":
        case "overlay":
        case "scroll":
        case "gesture":
          walkRenderTree(node.children, visit);
          break;
        case "repeat":
          walkRenderTree(node.children, visit);
          walkRenderTree(node.loading, visit);
          walkRenderTree(node.empty, visit);
          walkRenderTree(node.error, visit);
          break;
        case "slot":
          walkRenderTree(node.fallback, visit);
          break;
        case "componentInstance":
          walkRenderTree(node.children, visit);
          for (const slot of node.slots) walkRenderTree(slot.children, visit);
          break;
        case "conditional":
          walkRenderTree(node.children, visit);
          walkRenderTree(node.alternate, visit);
          break;
        case "text":
        case "asset":
        case "image":
        case "button":
        case "form":
          break;
      }
    }
  };

  const root = stableId(model.identity, `app.${slug(model.name)}`);
  const fail = (diagnostic: LoweringFailure): never => {
    throw new CompileError([diagnostic]);
  };
  const graph = new IrGraphBuilder((nodeId) => fail({
    code: "DUPLICATE_NODE_ID",
    message: `Duplicate node id: ${nodeId}`,
  }));
  graph.addNode({ id: root, kind: "application", name: model.name });
  const { nodes, edges } = graph;

  const operationalConfigurationContext = {
    graph,
    root,
    configurationIdFor,
    defaultEnvironmentKey,
    stableId,
    slug,
    fail,
  };

  for (const declaration of model.declarations) {
    if (isFeatureFlagDeclaration(declaration)) {
      lowerFeatureFlagDeclaration(declaration, operationalConfigurationContext);
    } else if (isLocalizationDeclaration(declaration)) {
      const localizationId = stableId(declaration.identity, `localization.${slug(declaration.name)}`);
      graph.addNode({
        id: localizationId,
        kind: "localization",
        name: declaration.name,
        defaultLocale: declaration.defaultLocale,
        locales: [...declaration.locales],
      });
      graph.addEdge({ kind: "contains", from: root, to: localizationId });
    } else if (isTranslationDeclaration(declaration)) {
      const translationId = stableId(declaration.identity, `translation.${slug(declaration.name)}`);
      graph.addNode({
        id: translationId,
        kind: "translation",
        name: declaration.name,
        locale: declaration.locale,
        entries: declaration.entries.map((entry) => ({ source: entry.source, target: entry.target })),
      });
      graph.addEdge({ kind: "contains", from: root, to: translationId });
    } else if (isMcpServerDeclaration(declaration)) {
      const serverId = stableId(declaration.identity, `mcp-server.${slug(declaration.name)}`);
      if (mcpServerName !== undefined) throw new CompileError([{
        code: "DUPLICATE_MCP_SERVER",
        message: `An application has one mcpServer; found ${mcpServerName} and ${declaration.name}`,
      }]);
      mcpServerName = declaration.name;
      graph.addNode({
        id: serverId,
        kind: "mcpServer",
        name: declaration.name,
        ...(declaration.title === undefined ? {} : { title: declaration.title }),
        ...(declaration.instructions === undefined ? {} : { instructions: declaration.instructions }),
      });
      graph.addEdge({ kind: "contains", from: root, to: serverId });
    } else if (isOutboxDeclaration(declaration)) {
      if (declaration.retries < 0) throw new CompileError([{
        code: "INVALID_OUTBOX_RETRIES",
        message: `Outbox ${declaration.name} retries must be non-negative`,
      }]);
      const outboxId = stableId(declaration.identity, `outbox.${slug(declaration.name)}`);
      graph.addNode({
        id: outboxId,
        kind: "outbox",
        name: declaration.name,
        persistenceId: persistenceIdFor(declaration.persistence.$refText),
        retries: declaration.retries,
        backoff: declaration.backoff as "fixed" | "exponential",
      });
      graph.addEdge({ kind: "contains", from: root, to: outboxId });
    } else if (isConfigurationDeclaration(declaration)) {
      lowerConfigurationDeclaration(declaration, operationalConfigurationContext);
    } else if (isTypeDeclaration(declaration)) {
      const typeId = typeIdFor(declaration.name);
      graph.addNode({
        id: typeId,
        kind: "type",
        name: declaration.name,
        value: lowerTypeExpression(declaration.value),
      });
      graph.addEdge({ kind: "contains", from: root, to: typeId });
    } else if (isTraitDeclaration(declaration)) {
      continue;
    } else if (isEntityDeclaration(declaration)) {
      const entityId = entityIdFor(declaration.name);
      graph.addNode({ id: entityId, kind: "entity", name: declaration.name });
      graph.addEdge({ kind: "contains", from: root, to: entityId });

      const entityFields = fieldsForEntity(declaration);
      const duplicateField = entityFields.find((field, index) =>
        entityFields.findIndex((candidate) => candidate.name === field.name) !== index
      );
      if (duplicateField) throw new CompileError([{
        code: "DUPLICATE_ENTITY_FIELD",
        message: `Entity ${declaration.name} inherits duplicate field ${duplicateField.name}`,
      }]);
      for (const field of entityFields) {
        const fieldId = fieldIdFor(declaration.name, field.name);
        graph.addNode({
          id: fieldId,
          kind: "field",
          name: field.name,
          valueType: lowerTypeExpression(field.valueType),
          required: field.required,
        });
        graph.addEdge({ kind: "contains", from: entityId, to: fieldId });
      }
    } else if (isRelationDeclaration(declaration)) {
      const relationId = relationIdFor(declaration.name);
      graph.addNode({
        id: relationId,
        kind: "relation",
        name: declaration.name,
        relationType: declaration.cardinality as "oneToOne" | "oneToMany" | "manyToOne" | "manyToMany",
        property: declaration.property,
        inverse: declaration.inverse ?? `${declaration.source.$refText.charAt(0).toLowerCase()}${declaration.source.$refText.slice(1)}s`,
        ...(declaration.joinEntity ? { joinEntityId: entityIdFor(declaration.joinEntity.$refText) } : {}),
        required: declaration.required,
      });
      graph.addEdge(
        { kind: "contains", from: root, to: relationId },
        {
          kind: "relatesFrom",
          from: relationId,
          to: entityIdFor(declaration.source.$refText),
        },
        {
          kind: "relatesTo",
          from: relationId,
          to: entityIdFor(declaration.target.$refText),
        },
      );
    } else if (isInvariantDeclaration(declaration)) {
      const invariantId = invariantIdFor(declaration.name);
      const invariantScope = new Map(baseReferenceScope);
      const invariantEntity = entities.get(declaration.entity.$refText)!;
      for (const field of fieldsForEntity(invariantEntity)) {
        invariantScope.set(field.name, {
          kind: "local",
          name: field.name,
          ownerId: invariantId,
        });
      }
      graph.addNode({
        id: invariantId,
        kind: "invariant",
        name: declaration.name,
        entityId: entityIdFor(declaration.entity.$refText),
        condition: declaration.condition
          ? lowerQueryExpression(declaration.condition, invariantScope)
          : {
              kind: "binary",
              operator: ({ greaterThan: ">", greaterThanOrEqual: ">=", lessThan: "<", lessThanOrEqual: "<=" } as const)[declaration.operator as "greaterThan" | "greaterThanOrEqual" | "lessThan" | "lessThanOrEqual"],
              left: {
                kind: "path",
                root: declaration.field!,
                segments: [],
                target: { kind: "local", name: declaration.field!, ownerId: invariantId },
              },
              right: { kind: "literal", value: declaration.value! },
            },
        message: declaration.message,
      });
      graph.addEdge(
        { kind: "contains", from: root, to: invariantId },
        {
          kind: "constrains",
          from: invariantId,
          to: declaration.field ? fieldIdFor(declaration.entity.$refText, declaration.field) : entityIdFor(declaration.entity.$refText),
        },
      );
    } else if (isQueryDeclaration(declaration)) {
      const queryId = queryIdFor(declaration.name);
      const entityName = declaration.entity.$refText;
      const entityId = entityIdFor(entityName);
      const sourceAlias =
        declaration.sourceAlias ??
        entityName.charAt(0).toLowerCase() + entityName.slice(1);
      const parameters = declaration.parameters.map((parameter) => ({
        name: parameter.name,
        valueType: lowerTypeExpression(parameter.valueType),
        ...(parameter.defaultValue === undefined
          ? {}
          : { defaultValue: lowerQueryLiteral(parameter.defaultValue) }),
      }));
      const aliasEntities = new Map<string, string>([[sourceAlias, entityName]]);
      for (const traversal of declaration.traversals) {
        const sourceEntity = aliasEntities.get(traversal.path.root);
        const property = traversal.path.segments[0];
        const relation = [...relations.values()].find(
          (candidate) =>
            (candidate.source.$refText === sourceEntity && candidate.property === property) ||
            (candidate.target.$refText === sourceEntity && candidate.inverse === property),
        );
        if (relation) {
          aliasEntities.set(
            traversal.alias,
            relation.source.$refText === sourceEntity
              ? relation.target.$refText
              : relation.source.$refText,
          );
        }
      }
      const queryScope = new Map(baseReferenceScope);
      for (const parameter of declaration.parameters) {
        queryScope.set(parameter.name, {
          kind: "parameter",
          name: parameter.name,
          ownerId: queryId,
        });
      }
      for (const [alias, aliasEntity] of aliasEntities) {
        queryScope.set(alias, {
          kind: "queryAlias",
          name: alias,
          queryId,
          entityId: entityIdFor(aliasEntity),
        });
      }
      const selections =
        declaration.selections.length > 0
          ? declaration.selections.map((selection) => ({
              name: selection.name,
              expression: lowerQueryExpression(selection.expression, queryScope),
            }))
          : declaration.fields.map((field) => ({
              name: field,
              expression: {
                kind: "path" as const,
                root: sourceAlias,
                segments: [field],
                target: queryScope.get(sourceAlias)!,
              },
            }));
      graph.addNode({
        id: queryId,
        kind: "query",
        name: declaration.name,
        ...lowerMcpExposure("Query", declaration.name, declaration.mcp, true),
        ...(declaration.isPublic ? { public: true as const } : {}),
        parameters,
        sourceAlias,
        traversals: declaration.traversals.map((traversal) => ({
          path: lowerPath(traversal.path, queryScope),
          alias: traversal.alias,
          optional: traversal.optional,
        })),
        ...(declaration.predicate === undefined
          ? {}
          : { predicate: lowerQueryExpression(declaration.predicate, queryScope) }),
        orderBy: declaration.orderings.map((ordering) => ({
          expression: lowerQueryExpression(ordering.expression, queryScope),
          direction: ordering.direction as "ascending" | "descending",
        })),
        pagination: {
          ...(declaration.limit === undefined
            ? {}
            : { limit: lowerQueryExpression(declaration.limit, queryScope) }),
          ...(declaration.offset === undefined
            ? {}
            : { offset: lowerQueryExpression(declaration.offset, queryScope) }),
        },
        groupBy: declaration.groups.map((group) => lowerQueryExpression(group, queryScope)),
        selections,
        cardinality: (declaration.result?.cardinality ?? "many") as
          | "one"
          | "optionalOne"
          | "many"
          | "page",
        ...(declaration.result === undefined
          ? {}
          : { resultType: lowerTypeExpression(declaration.result.valueType) }),
      });
      const traversalEdges: Edge[] = [];
      for (const traversal of declaration.traversals) {
        const sourceEntity = aliasEntities.get(traversal.path.root);
        const property = traversal.path.segments[0];
        const relation = [...relations.values()].find(
          (candidate) =>
            (candidate.source.$refText === sourceEntity && candidate.property === property) ||
            (candidate.target.$refText === sourceEntity && candidate.inverse === property),
        );
        if (relation) {
          traversalEdges.push({
            kind: "traverses",
            from: queryId,
            to: relationIdFor(relation.name),
          });
          aliasEntities.set(traversal.alias, relation.source.$refText === sourceEntity ? relation.target.$refText : relation.source.$refText);
        }
      }
      const selectedFieldIds = new Set<string>();
      for (const selection of declaration.selections.length > 0 ? selections : []) {
        for (const path of queryExpressionPaths(selection.expression)) {
          const selectedEntity = aliasEntities.get(path.root);
          const selectedField = path.segments[0];
          if (
            selectedEntity &&
            selectedField &&
            path.segments.length === 1 &&
            entities
              .get(selectedEntity)
              ?.fields.some((field) => field.name === selectedField)
          ) {
            selectedFieldIds.add(fieldIdFor(selectedEntity, selectedField));
          }
        }
      }
      graph.addEdge(
        { kind: "contains", from: root, to: queryId },
        { kind: "reads", from: queryId, to: entityId },
        ...traversalEdges,
        ...declaration.fields.map(
          (fieldName): Edge => ({
            kind: "selects",
            from: queryId,
            to: fieldIdFor(entityName, fieldName),
          }),
        ),
        ...[...selectedFieldIds].map(
          (fieldId): Edge => ({
            kind: "selects",
            from: queryId,
            to: fieldId,
          }),
        ),
        ...declaration.capabilities.map(
          (capability): Edge => ({
            kind: "requires",
            from: queryId,
            to: capabilityIdFor(capability.$refText),
          }),
        ),
      );
    } else if (isMutationDeclaration(declaration)) {
      const mutationId = mutationIdFor(declaration.name);
      const mutationScope = new Map(baseReferenceScope);
      for (const parameter of declaration.parameters) {
        mutationScope.set(parameter.name, {
          kind: "parameter",
          name: parameter.name,
          ownerId: mutationId,
        });
      }
      for (const input of declaration.inputs) {
        mutationScope.set(input.name, {
          kind: "parameter",
          name: input.name,
          ownerId: mutationId,
        });
      }
      if (declaration.transactional) {
        const statements: IrMutationStatement[] = [];
        for (const statement of declaration.statements) {
          statements.push(lowerMutationStatement(statement, mutationScope, mutationId));
          if (isLetStatement(statement)) {
            mutationScope.set(statement.name, {
              kind: "local",
              name: statement.name,
              ownerId: mutationId,
            });
          }
        }
        graph.addNode({
          id: mutationId,
          kind: "mutation",
          name: declaration.name,
          ...(declaration.isPublic ? { public: true as const } : {}),
          operation: "statements",
          inputs: declaration.parameters.map((parameter) => ({
            name: parameter.name,
            valueType: lowerTypeExpression(parameter.valueType),
            required: !isOptionalType(parameter.valueType),
          })),
          transactional: true,
          ...(declaration.resultType
            ? { resultType: lowerTypeExpression(declaration.resultType) }
            : {}),
          statements,
        });
        const writes = new Set<string>();
        const queryCalls = new Set<string>();
        const integrationCalls = new Map<string, string>();
        const emissions: Array<Extract<Edge, { kind: "emits" }>> = [];
        const visitMutationDependencies = (branch: IrMutationStatement[]): void => {
        for (const statement of branch) {
          if (statement.kind === "if") {
            visitMutationDependencies(statement.then);
            visitMutationDependencies(statement.otherwise);
            continue;
          }
          const operation = statement.kind === "let" ? statement.value : statement;
          if (operation.kind === "create" || operation.kind === "update" || operation.kind === "delete") {
            writes.add(operation.entityId);
          } else if (operation.kind === "query") {
            queryCalls.add(operation.queryId);
          } else if (operation.kind === "invoke") {
            integrationCalls.set(
              `${operation.integrationId}:${operation.operation}`,
              operation.integrationId,
            );
          }
          if (statement.kind === "emit") {
            emissions.push({
              kind: "emits",
              from: mutationId,
              to: statement.eventId,
              payload: Object.fromEntries(
                statement.fields.map((field) => [
                  field.name,
                  { kind: "expression" as const, value: field.value },
                ]),
              ),
            });
          }
        }
        };
        visitMutationDependencies(statements);
        graph.addEdge(
          { kind: "contains", from: root, to: mutationId },
          ...[...writes].map(
            (entityId): Edge => ({ kind: "writes", from: mutationId, to: entityId }),
          ),
          ...[...queryCalls].map(
            (queryId): Edge => ({ kind: "queries", from: mutationId, to: queryId }),
          ),
          ...[...integrationCalls].map(([key, integrationId]): Edge => ({
            kind: "calls",
            from: mutationId,
            to: integrationId,
            operation: key.slice(key.indexOf(":") + 1),
          })),
          ...emissions,
          ...declaration.capabilities.map(
            (capability): Edge => ({
              kind: "requires",
              from: mutationId,
              to: capabilityIdFor(capability.$refText),
            }),
          ),
        );
        continue;
      }

      const entityName = declaration.entity!.$refText;
      const entityId = entityIdFor(entityName);
      graph.addNode({
        id: mutationId,
        kind: "mutation",
        name: declaration.name,
        operation: "update",
        keyInput: declaration.keyInput!,
        inputs: declaration.inputs.map((input) => ({
          name: input.name,
          valueType: lowerTypeExpression(input.valueType),
          required: input.required,
        })),
        transactional: false,
        statements: [],
      });
      graph.addEdge(
        { kind: "contains", from: root, to: mutationId },
        { kind: "writes", from: mutationId, to: entityId },
        ...declaration.assignments.map(
          (assignment): Edge => ({
            kind: "assigns",
            from: mutationId,
            to: fieldIdFor(entityName, assignment.field),
            value: { kind: "input", name: assignment.input },
          }),
        ),
        ...declaration.capabilities.map(
          (capability): Edge => ({
            kind: "requires",
            from: mutationId,
            to: capabilityIdFor(capability.$refText),
          }),
        ),
        ...declaration.emissions.map(
          (emission): Edge => ({
            kind: "emits",
            from: mutationId,
            to: eventIdFor(emission.event.$refText),
            payload: Object.fromEntries(
              emission.bindings.map((binding) => [
                binding.field,
                { kind: "input" as const, name: binding.input },
              ]),
            ),
          }),
        ),
      );
    } else if (isTransactionDeclaration(declaration)) {
      const transactionId = transactionIdFor(declaration.name);
      graph.addNode({
        id: transactionId,
        kind: "transaction",
        name: declaration.name,
      });
      graph.addEdge(
        { kind: "contains", from: root, to: transactionId },
        {
          kind: "uses",
          from: transactionId,
          to: persistenceIdFor(declaration.persistence.$refText),
        },
        ...declaration.mutations.map(
          (mutation): Edge => ({
            kind: "includes",
            from: transactionId,
            to: mutationIdFor(mutation.$refText),
          }),
        ),
      );
    } else if (isPersistenceDeclaration(declaration)) {
      const persistenceId = persistenceIdFor(declaration.name);
      graph.addNode({
        id: persistenceId,
        kind: "persistence",
        name: declaration.name,
        consistency: "transactional",
      });
      graph.addEdge(
        { kind: "contains", from: root, to: persistenceId },
        ...declaration.entities.map(
          (entity): Edge => ({
            kind: "stores",
            from: persistenceId,
            to: entityIdFor(entity.$refText),
          }),
        ),
      );
    } else if (isActionDeclaration(declaration)) {
      const actionId = actionIdFor(declaration.name);
      graph.addNode({
        id: actionId,
        kind: "action",
        name: declaration.name,
        ...lowerMcpExposure("Action", declaration.name, declaration.mcp, false),
        ...(declaration.optimisticState === undefined ? {} : {
          optimistic: {
            kind: "hide" as const,
            serverStateId: serverStateIdFor(declaration.optimisticState.$refText),
            itemField: declaration.optimisticItemField!,
            inputName: declaration.optimisticInput!,
          },
        }),
      });
      graph.addEdge(
        { kind: "contains", from: root, to: actionId },
        {
          kind: "invokes",
          from: actionId,
          to: mutationIdFor(declaration.mutation.$refText),
        },
      );
    } else if (isEventDeclaration(declaration)) {
      const eventId = eventIdFor(declaration.name);
      graph.addNode({
        id: eventId,
        kind: "event",
        name: declaration.name,
        fields: declaration.fields.map((field) => ({
          name: field.name,
          valueType: lowerTypeExpression(field.valueType),
          required: field.required,
        })),
      });
      graph.addEdge({ kind: "contains", from: root, to: eventId });
    } else if (isEffectDeclaration(declaration)) {
      const effectId = effectIdFor(declaration.name);
      const handlerName = declaration.handler?.$refText ?? declaration.legacyHandler!;
      const handlerId = externHandlerIdFor(handlerName);
      if (!declaration.handler && !nodes.some((node) => node.id === handlerId)) {
        graph.addNode({ id: handlerId, kind: "externHandler", name: handlerName, parameters: [], resultType: { kind: "primitive", name: "boolean" } });
        graph.addEdge({ kind: "contains", from: root, to: handlerId });
      }
      graph.addNode({
        id: effectId,
        kind: "effect",
        name: declaration.name,
        handlerId,
      });
      graph.addEdge(
        { kind: "contains", from: root, to: effectId },
        {
          kind: "handles",
          from: effectId,
          to: eventIdFor(declaration.event.$refText),
        },
        { kind: "usesHandler", from: effectId, to: handlerId },
      );
    } else if (isSubscriptionDeclaration(declaration)) {
      const subscriptionId = subscriptionIdFor(declaration.name);
      graph.addNode({
        id: subscriptionId,
        kind: "subscription",
        name: declaration.name,
      });
      graph.addEdge(
        { kind: "contains", from: root, to: subscriptionId },
        {
          kind: "subscribes",
          from: subscriptionId,
          to: eventIdFor(declaration.event.$refText),
        },
      );
    } else if (isFunctionDeclaration(declaration) || isPredicateDeclaration(declaration)) {
      const functionId = functionIdFor(declaration.name);
      const functionScope = new Map(baseReferenceScope);
      for (const parameter of declaration.parameters) {
        functionScope.set(parameter.name, {
          kind: "parameter",
          name: parameter.name,
          ownerId: functionId,
        });
      }
      graph.addNode({
        id: functionId,
        kind: "function",
        name: declaration.name,
        parameters: declaration.parameters.map((parameter) => ({
          name: parameter.name,
          valueType: lowerTypeExpression(parameter.valueType),
        })),
        resultType: isPredicateDeclaration(declaration)
          ? { kind: "primitive", name: "boolean" }
          : lowerTypeExpression(declaration.resultType),
        body: lowerQueryExpression(declaration.body, functionScope),
        purity: "pure",
        determinism: "deterministic",
      });
      graph.addEdge({ kind: "contains", from: root, to: functionId });
    } else if (isExternFunctionDeclaration(declaration)) {
      const functionId = externFunctionIdFor(declaration.name);
      graph.addNode({
        id: functionId,
        kind: "externFunction",
        name: declaration.name,
        parameters: declaration.parameters.map((parameter) => ({
          name: parameter.name,
          valueType: lowerTypeExpression(parameter.valueType),
        })),
        resultType: lowerTypeExpression(declaration.resultType),
        purity: declaration.purity as "pure" | "readonly",
        determinism: declaration.determinism as "deterministic" | "nondeterministic",
      });
      graph.addEdge({ kind: "contains", from: root, to: functionId });
    } else if (isExternHandlerDeclaration(declaration)) {
      const handlerId = externHandlerIdFor(declaration.name);
      graph.addNode({
        id: handlerId,
        kind: "externHandler",
        name: declaration.name,
        parameters: declaration.parameters.map((parameter) => ({ name: parameter.name, valueType: lowerTypeExpression(parameter.valueType) })),
        resultType: lowerTypeExpression(declaration.resultType),
      });
      graph.addEdge({ kind: "contains", from: root, to: handlerId });
    } else if (isScheduleDeclaration(declaration)) {
      const scheduleId = scheduleIdFor(declaration.name);
      const timezoneOptions = declaration.options.filter(isScheduleTimezoneOption);
      const missedRunsOptions = declaration.options.filter(isScheduleMissedRunsOption);
      const overlapOptions = declaration.options.filter(isScheduleOverlapOption);
      if ([timezoneOptions, missedRunsOptions, overlapOptions].some((options) => options.length > 1)) {
        throw new CompileError([{
          code: "DUPLICATE_SCHEDULE_OPTION",
          message: `Schedule ${declaration.name} declares an option more than once`,
        }]);
      }
      const timing = declaration.timing as "cron" | "interval";
      const timezone = timezoneOptions[0]?.timezone ?? "UTC";
      const missedRuns = (missedRunsOptions[0]?.missedRuns ?? "latest") as "skip" | "latest" | "all";
      const overlap = (overlapOptions[0]?.overlap ?? "skip") as "skip" | "queue";
      let expression: string;
      try {
        expression = declaration.expression ?? durationExpression(
          declaration.interval!.value,
          declaration.interval!.unit as DurationUnit,
        );
        validateScheduleTiming({ timing, expression, timezone });
      } catch (error) {
        const message = (error as Error).message;
        throw new CompileError([{
          code: message.startsWith("Invalid IANA time zone")
            ? "INVALID_SCHEDULE_TIMEZONE"
            : timing === "cron" ? "INVALID_CRON_EXPRESSION" : "INVALID_INTERVAL_EXPRESSION",
          message: `Schedule ${declaration.name}: ${message}`,
        }]);
      }
      graph.addNode({
        id: scheduleId,
        kind: "schedule",
        name: declaration.name,
        timing,
        expression,
        timezone,
        missedRuns,
        overlap,
      });
      graph.addEdge(
        { kind: "contains", from: root, to: scheduleId },
        { kind: "fires", from: scheduleId, to: workflowIdFor(declaration.workflow.$refText) },
      );
    } else if (isJobDeclaration(declaration)) {
      if (declaration.retries < 0) {
        throw new CompileError([
          {
            code: "INVALID_JOB_RETRIES",
            message: `Job ${declaration.name} retries must be non-negative`,
          },
        ]);
      }
      const jobId = jobIdFor(declaration.name);
      const handlerName = declaration.handler?.$refText ?? declaration.legacyHandler!;
      const handlerId = externHandlerIdFor(handlerName);
      if (!declaration.handler && !nodes.some((node) => node.id === handlerId)) {
        graph.addNode({ id: handlerId, kind: "externHandler", name: handlerName, parameters: [], resultType: { kind: "primitive", name: "boolean" } });
        graph.addEdge({ kind: "contains", from: root, to: handlerId });
      }
      graph.addNode({
        id: jobId,
        kind: "job",
        name: declaration.name,
        handlerId,
        execution: "background",
        retry: {
          retries: declaration.retries,
          backoff: declaration.backoff as "fixed" | "exponential",
        },
      });
      graph.addEdge({ kind: "contains", from: root, to: jobId });
      graph.addEdge({ kind: "usesHandler", from: jobId, to: handlerId });
      graph.addEdge(
        ...declaration.calls.map(
          (call): Edge => ({
            kind: "calls",
            from: jobId,
            to: integrationIdFor(call.integration.$refText),
            operation: call.operation,
            ...(call.arguments.length ? { arguments: lowerExpressionFields(call.arguments) } : {}),
          }),
        ),
      );
    } else if (isIntegrationDeclaration(declaration)) {
      const integrationId = integrationIdFor(declaration.name);
      graph.addNode({
        id: integrationId,
        kind: "integration",
        name: declaration.name,
        operations: declaration.operations.map((operation) => ({
          name: operation.name,
          parameters: operation.parameters.map((parameter) => ({ name: parameter.name, valueType: lowerTypeExpression(parameter.valueType) })),
          resultType: operation.resultType ? lowerTypeExpression(operation.resultType) : { kind: "primitive", name: "boolean" },
          ...(operation.resultType ? {} : { legacy: true }),
        })),
      });
      graph.addEdge({ kind: "contains", from: root, to: integrationId });
    } else if (isWebhookDeclaration(declaration)) {
      const webhookId = webhookIdFor(declaration.name);
      const outbound = declaration.direction === "sends";
      if (outbound && (declaration.retries === undefined || declaration.retries < 0 ||
        declaration.timeoutDuration === undefined || declaration.timeoutDuration <= 0)) {
        throw new CompileError([{
          code: "INVALID_OUTBOUND_WEBHOOK",
          message: `Outbound webhook ${declaration.name} requires non-negative retries and a positive timeout`,
        }]);
      }
      if (!outbound && (declaration.replayWindowDuration === undefined ||
        declaration.replayWindowDuration <= 0)) {
        throw new CompileError([{
          code: "INVALID_INBOUND_WEBHOOK",
          message: `Inbound webhook ${declaration.name} requires a positive replay window`,
        }]);
      }
      if (!outbound) {
        const store = keyValueStores.get(declaration.replayStore!.$refText)!;
        if (!store.namespaces.includes(declaration.replayNamespace!)) {
          throw new CompileError([{
            code: "UNKNOWN_WEBHOOK_REPLAY_NAMESPACE",
            message: `Inbound webhook ${declaration.name} references an undeclared replay namespace`,
          }]);
        }
      }
      const seconds = (duration: number, unit: string): number =>
        duration * (unit === "minutes" ? 60 : 1);
      graph.addNode({
        id: webhookId,
        kind: "webhook",
        name: declaration.name,
        direction: declaration.direction as "sends" | "receives",
        signing: "hmacSha256",
        secretConfigurationKeys: declaration.secretConfigurationKeys.map((key) => configurationKey(key, "string", true)),
        ...(declaration.endpointConfigurationKey
          ? { endpointConfigurationKey: configurationKey(declaration.endpointConfigurationKey, "url") }
          : {}),
        ...(declaration.retries === undefined ? {} : { retries: declaration.retries }),
        ...(declaration.backoff ? { backoff: declaration.backoff as "fixed" | "exponential" } : {}),
        ...(declaration.timeoutDuration === undefined
          ? {}
          : { timeoutSeconds: seconds(declaration.timeoutDuration, declaration.timeoutUnit!) }),
        ...(declaration.deadLetter ? { deadLetter: declaration.deadLetter === "enabled" } : {}),
        ...(declaration.replayWindowDuration === undefined
          ? {}
          : { replayWindowSeconds: seconds(declaration.replayWindowDuration, declaration.replayWindowUnit!) }),
        ...(declaration.replayNamespace ? { replayNamespace: declaration.replayNamespace } : {}),
      });
      graph.addEdge(
        { kind: "contains", from: root, to: webhookId },
        ...declaration.events.map((event): Edge => ({
          kind: "webhookEvent",
          from: webhookId,
          to: eventIdFor(event.$refText),
        })),
        ...(!outbound && declaration.replayStore
          ? [{
              kind: "usesKeyValueStore" as const,
              from: webhookId,
              to: keyValueStoreIdFor(declaration.replayStore.$refText),
            }]
          : []),
      );
    } else if (isAuditDeclaration(declaration)) {
      if (declaration.retentionDuration <= 0) throw new CompileError([{
        code: "INVALID_AUDIT_RETENTION",
        message: `Audit ${declaration.name} requires positive retention`,
      }]);
      if (new Set(declaration.captures).size !== declaration.captures.length) {
        throw new CompileError([{
          code: "DUPLICATE_AUDIT_CAPTURE",
          message: `Audit ${declaration.name} repeats a capture kind`,
        }]);
      }
      const auditId = auditIdFor(declaration.name);
      const redactInputs = new Set(declaration.redactInputs);
      const collectClassifiedInputs = (statements: AstMutationStatement[]): void => {
        for (const statement of statements) {
          if (isIfStatement(statement)) {
            collectClassifiedInputs(statement.then);
            collectClassifiedInputs(statement.otherwise);
            continue;
          }
          if (!isCreateStatement(statement) && !isUpdateStatement(statement)) continue;
          const classified = classifiedFields.get(statement.entity.$refText);
          if (!classified) continue;
          for (const field of statement.fields) {
            if (classified.has(field.name) && isPathExpression(field.value) && field.value.segments.length === 0) {
              redactInputs.add(field.value.root);
            }
          }
        }
      };
      for (const mutationReference of declaration.mutations) {
        const mutation = mutations.get(mutationReference.$refText);
        if (!mutation) continue;
        if (mutation.entity) {
          const classified = classifiedFields.get(mutation.entity.$refText);
          for (const assignment of mutation.assignments) {
            if (classified?.has(assignment.field)) redactInputs.add(assignment.input);
          }
        }
        collectClassifiedInputs(mutation.statements);
      }
      graph.addNode({
        id: auditId,
        kind: "audit",
        name: declaration.name,
        actor: "principal",
        subjectInput: declaration.subjectInput,
        retentionSeconds: declaration.retentionDuration * {
          days: 86_400,
          years: 365 * 86_400,
        }[declaration.retentionUnit as "days" | "years"],
        redactInputs: [...redactInputs],
        captureInput: declaration.captures.includes("input"),
        captureResult: declaration.captures.includes("result"),
        unavailable: declaration.unavailable as "allow" | "deny",
      });
      graph.addEdge(
        { kind: "contains", from: root, to: auditId },
        ...declaration.mutations.map((mutation): Edge => ({
          kind: "audits",
          from: auditId,
          to: mutationIdFor(mutation.$refText),
        })),
      );
    } else if (isSearchIndexDeclaration(declaration)) {
      const source = entities.get(declaration.source.$refText)!;
      const inheritedSourceFields = fieldsForEntity(source);
      const sourceFields = new Set(inheritedSourceFields.map((field) => field.name));
      const declaredFields = declaration.fields.map((field) => field.field);
      if (declaration.documentId !== "id" && !sourceFields.has(declaration.documentId)) {
        throw new CompileError([{
          code: "UNKNOWN_SEARCH_DOCUMENT_ID",
          message: `Search index ${declaration.name} uses unknown document ID ${declaration.documentId}`,
        }]);
      }
      if (new Set(declaredFields).size !== declaredFields.length ||
        declaredFields.some((field) => field !== "id" && !sourceFields.has(field))) {
        throw new CompileError([{
          code: "INVALID_SEARCH_INDEX_FIELDS",
          message: `Search index ${declaration.name} must project distinct fields from ${declaration.source.$refText}`,
        }]);
      }
      for (const field of declaration.fields) {
        if (new Set(field.capabilities).size !== field.capabilities.length) {
          throw new CompileError([{
            code: "DUPLICATE_SEARCH_FIELD_CAPABILITY",
            message: `Search index ${declaration.name} repeats a capability for ${field.field}`,
          }]);
        }
      }
      const indexId = searchIndexIdFor(declaration.name);
      graph.addNode({
        id: indexId,
        kind: "searchIndex",
        name: declaration.name,
        documentId: declaration.documentId,
        fields: declaration.fields.map((field) => ({
          name: field.field,
          type: searchProjectionType(
            field.field === "id"
              ? { kind: "primitive", name: "string" }
              : lowerTypeExpression(inheritedSourceFields.find((candidate) => candidate.name === field.field)!.valueType),
            field.capabilities.includes("searchable"),
          ),
          capabilities: field.capabilities as Array<"searchable" | "filterable" | "sortable" | "stored">,
        })),
        consistency: "eventual",
      });
      graph.addEdge(
        { kind: "contains", from: root, to: indexId },
        { kind: "indexesEntity", from: indexId, to: entityIdFor(declaration.source.$refText) },
        ...declaration.refreshEvents.map((event): Edge => ({
          kind: "refreshesSearchIndex",
          from: indexId,
          to: eventIdFor(event.$refText),
        })),
      );
    } else if (isSearchAdapterDeclaration(declaration)) {
      const adapterId = searchAdapterIdFor(declaration.name);
      graph.addNode({
        id: adapterId,
        kind: "searchAdapter",
        name: declaration.name,
        protocol: "opensearch",
        urlConfigurationKey: configurationKey(declaration.urlConfigurationKey, "url"),
        indexPrefix: declaration.indexPrefix,
        authentication: declaration.authentication as "none" | "basic",
        ...(declaration.usernameConfigurationKey
          ? { usernameConfigurationKey: configurationKey(declaration.usernameConfigurationKey, "string") }
          : {}),
        ...(declaration.passwordConfigurationKey
          ? { passwordConfigurationKey: configurationKey(declaration.passwordConfigurationKey, "string", true) }
          : {}),
      });
      graph.addEdge(
        { kind: "contains", from: root, to: adapterId },
        {
          kind: "adaptsSearchIndex",
          from: adapterId,
          to: searchIndexIdFor(declaration.index.$refText),
        },
      );
    } else if (isVectorIndexDeclaration(declaration)) {
      const source = entities.get(declaration.source.$refText)!;
      const sourceFields = new Map(fieldsForEntity(source).map((field) => [field.name, field]));
      const allFields = [...declaration.inputFields, ...declaration.metadataFields];
      if (declaration.dimensions <= 0) throw new CompileError([{
        code: "INVALID_VECTOR_DIMENSIONS",
        message: `Vector index ${declaration.name} dimensions must be positive`,
      }]);
      if (declaration.documentId !== "id" && !sourceFields.has(declaration.documentId)) {
        throw new CompileError([{
          code: "UNKNOWN_VECTOR_DOCUMENT_ID",
          message: `Vector index ${declaration.name} uses unknown document ID ${declaration.documentId}`,
        }]);
      }
      if (new Set(declaration.inputFields).size !== declaration.inputFields.length ||
        new Set(declaration.metadataFields).size !== declaration.metadataFields.length ||
        allFields.some((field) => !sourceFields.has(field))) {
        throw new CompileError([{
          code: "INVALID_VECTOR_INDEX_FIELDS",
          message: `Vector index ${declaration.name} must use distinct fields from ${declaration.source.$refText}`,
        }]);
      }
      for (const fieldName of declaration.inputFields) {
        const field = sourceFields.get(fieldName);
        let valueType = field?.valueType;
        const seen = new Set<string>();
        while (valueType && (isOptionalType(valueType) || isNamedType(valueType))) {
          if (isOptionalType(valueType)) valueType = valueType.value;
          else {
            if (seen.has(valueType.target.$refText)) break;
            seen.add(valueType.target.$refText);
            valueType = typeDeclarations.get(valueType.target.$refText)?.value;
          }
        }
        if (!valueType || !isPrimitiveType(valueType) || valueType.primitive !== "string") throw new CompileError([{
          code: "NON_STRING_VECTOR_INPUT",
          message: `Embedding input ${fieldName} on ${declaration.name} must be a string`,
        }]);
      }
      const indexId = vectorIndexIdFor(declaration.name);
      graph.addNode({
        id: indexId,
        kind: "vectorIndex",
        name: declaration.name,
        documentId: declaration.documentId,
        inputFields: [...declaration.inputFields],
        dimensions: declaration.dimensions,
        metric: declaration.metric as "cosine" | "dot" | "euclidean",
        metadataFields: [...declaration.metadataFields],
        consistency: "eventual",
      });
      graph.addEdge(
        { kind: "contains", from: root, to: indexId },
        { kind: "indexesVectorEntity", from: indexId, to: entityIdFor(declaration.source.$refText) },
        ...declaration.refreshEvents.map((event): Edge => ({
          kind: "refreshesVectorIndex", from: indexId, to: eventIdFor(event.$refText),
        })),
      );
    } else if (isEmbeddingProviderDeclaration(declaration)) {
      const index = vectorIndexes.get(declaration.index.$refText);
      if (declaration.dimensions <= 0 || declaration.dimensions !== index?.dimensions) {
        throw new CompileError([{
          code: "EMBEDDING_DIMENSION_MISMATCH",
          message: `Embedding provider ${declaration.name} dimensions must match ${declaration.index.$refText}`,
        }]);
      }
      if (declaration.protocol !== "local" && !declaration.urlConfigurationKey) {
        throw new CompileError([{
          code: "MISSING_EMBEDDING_PROVIDER_URL",
          message: `Embedding provider ${declaration.name} requires a URL configuration`,
        }]);
      }
      const providerId = embeddingProviderIdFor(declaration.name);
      graph.addNode({
        id: providerId,
        kind: "embeddingProvider",
        name: declaration.name,
        protocol: declaration.protocol as "local" | "http" | "openai",
        model: declaration.model,
        dimensions: declaration.dimensions,
        ...(declaration.urlConfigurationKey
          ? { urlConfigurationKey: configurationKey(declaration.urlConfigurationKey, "url") }
          : {}),
        authentication: declaration.authentication as "none" | "apiKey",
        ...(declaration.apiKeyConfigurationKey
          ? { apiKeyConfigurationKey: configurationKey(declaration.apiKeyConfigurationKey, "string", true) }
          : {}),
      });
      graph.addEdge(
        { kind: "contains", from: root, to: providerId },
        { kind: "embedsVectorIndex", from: providerId, to: vectorIndexIdFor(declaration.index.$refText) },
      );
    } else if (isVectorAdapterDeclaration(declaration)) {
      const adapterId = vectorAdapterIdFor(declaration.name);
      graph.addNode({
        id: adapterId,
        kind: "vectorAdapter",
        name: declaration.name,
        protocol: declaration.protocol as "qdrant" | "pgvector" | "opensearch",
        urlConfigurationKey: configurationKey(declaration.urlConfigurationKey, "url"),
        namespace: declaration.namespace,
        authentication: declaration.authentication as "none" | "apiKey",
        ...(declaration.apiKeyConfigurationKey
          ? { apiKeyConfigurationKey: configurationKey(declaration.apiKeyConfigurationKey, "string", true) }
          : {}),
      });
      graph.addEdge(
        { kind: "contains", from: root, to: adapterId },
        { kind: "adaptsVectorIndex", from: adapterId, to: vectorIndexIdFor(declaration.index.$refText) },
      );
    } else if (isDeploymentDeclaration(declaration)) {
      const deploymentId = deploymentIdFor(declaration.name);
      graph.addNode({
        id: deploymentId,
        kind: "deployment",
        name: declaration.name,
        environment: declaration.environment,
      });
      graph.addEdge(
        { kind: "contains", from: root, to: deploymentId },
        ...declaration.bindings.map(
          (binding): Edge => ({
            kind: "bindsIntegration",
            from: deploymentId,
            to: integrationIdFor(binding.integration.$refText),
            configurationKey: configurationKey(binding.configurationKey),
          }),
        ),
        ...declaration.blobBindings.map(
          (binding): Edge => ({
            kind: "bindsBlobAdapter",
            from: deploymentId,
            to: blobAdapterIdFor(binding.adapter.$refText),
          }),
        ),
        ...declaration.cacheBindings.map(
          (binding): Edge => ({
            kind: "bindsCacheAdapter",
            from: deploymentId,
            to: cacheAdapterIdFor(binding.adapter.$refText),
          }),
        ),
        ...declaration.keyValueBindings.map(
          (binding): Edge => ({
            kind: "bindsKeyValueAdapter",
            from: deploymentId,
            to: keyValueAdapterIdFor(binding.adapter.$refText),
          }),
        ),
        ...declaration.schedulerBindings.map(
          (binding): Edge => ({
            kind: "bindsSchedulerAdapter",
            from: deploymentId,
            to: schedulerAdapterIdFor(binding.adapter.$refText),
          }),
        ),
        ...declaration.searchBindings.map(
          (binding): Edge => ({
            kind: "bindsSearchAdapter",
            from: deploymentId,
            to: searchAdapterIdFor(binding.adapter.$refText),
          }),
        ),
        ...declaration.embeddingBindings.map(
          (binding): Edge => ({
            kind: "bindsEmbeddingProvider",
            from: deploymentId,
            to: embeddingProviderIdFor(binding.provider.$refText),
          }),
        ),
        ...declaration.vectorBindings.map(
          (binding): Edge => ({
            kind: "bindsVectorAdapter",
            from: deploymentId,
            to: vectorAdapterIdFor(binding.adapter.$refText),
          }),
        ),
      );
    } else if (isAssetDeclaration(declaration)) {
      const sizeMultiplier = {
        kb: 1_024,
        mb: 1_024 ** 2,
        gb: 1_024 ** 3,
      }[declaration.maximumSizeUnit];
      const retentionMultiplier = declaration.retentionUnit
        ? { minutes: 60, hours: 3_600, days: 86_400 }[declaration.retentionUnit]
        : undefined;
      if (declaration.maximumSize <= 0 || !sizeMultiplier) throw new CompileError([{
        code: "INVALID_ASSET_MAXIMUM_SIZE",
        message: `Asset ${declaration.name} maximum size must be positive`,
      }]);
      if (
        declaration.retention === "temporary" &&
        (declaration.retentionDuration === undefined ||
          declaration.retentionDuration <= 0 || !retentionMultiplier)
      ) throw new CompileError([{
        code: "INVALID_ASSET_RETENTION",
        message: `Asset ${declaration.name} temporary retention must be positive`,
      }]);
      const assetId = assetIdFor(declaration.name);
      graph.addNode({
        id: assetId,
        kind: "asset",
        name: declaration.name,
        content: declaration.content as "image" | "video" | "audio" | "document" | "binary",
        mediaTypes: declaration.mediaTypes.map((mediaType) => mediaType.toLowerCase()),
        maximumBytes: declaration.maximumSize * sizeMultiplier,
        access: declaration.access as "public" | "authenticated" | "owner",
        ownership: declaration.ownership as "uploader" | "none",
        scan: declaration.scan as "required" | "optional" | "disabled",
        retention: declaration.retention === "permanent"
          ? { kind: "permanent" }
          : {
              kind: "temporary",
              seconds: declaration.retentionDuration! * retentionMultiplier!,
            },
      });
      graph.addEdge({ kind: "contains", from: root, to: assetId });
    } else if (isBlobStoreDeclaration(declaration)) {
      const storedAssets = declaration.assets.map(
        (asset) => assets.get(asset.$refText),
      );
      const capabilities: Array<
        "checksums" | "encryption" | "versioning" | "directUpload" |
        "directDownload" | "lifecycleExpiration" | "eventNotification"
      > = ["checksums"];
      if (declaration.encryption !== "none") capabilities.push("encryption");
      if (declaration.versioning === "enabled") capabilities.push("versioning");
      if (declaration.transfer === "direct") {
        capabilities.push("directUpload", "directDownload");
      }
      if (storedAssets.some((asset) => asset?.retention === "temporary")) {
        capabilities.push("lifecycleExpiration");
      }
      const storeId = blobStoreIdFor(declaration.name);
      graph.addNode({
        id: storeId,
        kind: "blobStore",
        name: declaration.name,
        encryption: declaration.encryption as "none" | "managed" | "required",
        versioning: declaration.versioning as "enabled" | "disabled",
        transfer: declaration.transfer as "proxy" | "direct",
        capabilities,
      });
      graph.addEdge(
        { kind: "contains", from: root, to: storeId },
        ...declaration.assets.map((asset): Edge => ({
          kind: "storesAsset",
          from: storeId,
          to: assetIdFor(asset.$refText),
        })),
      );
    } else if (isBlobAdapterDeclaration(declaration)) {
      const adapterId = blobAdapterIdFor(declaration.name);
      graph.addNode({
        id: adapterId,
        kind: "blobAdapter",
        name: declaration.name,
        ...(declaration.protocol === "filesystem"
          ? {
              protocol: "filesystem" as const,
              directoryConfigurationKey: configurationKey(declaration.directoryConfigurationKey!, "string"),
            }
          : {
              protocol: "s3" as const,
              ...(declaration.endpointConfigurationKey
                ? { endpointConfigurationKey: configurationKey(declaration.endpointConfigurationKey, "url") }
                : {}),
              regionConfigurationKey: configurationKey(declaration.regionConfigurationKey!, "string"),
              bucketConfigurationKey: configurationKey(declaration.bucketConfigurationKey!, "string"),
              accessKeyConfigurationKey: configurationKey(declaration.accessKeyConfigurationKey!, "string"),
              secretKeyConfigurationKey: configurationKey(declaration.secretKeyConfigurationKey!, "string", true),
              forcePathStyle: declaration.pathStyle === "enabled",
            }),
      });
      graph.addEdge(
        { kind: "contains", from: root, to: adapterId },
        {
          kind: "adaptsBlobStore",
          from: adapterId,
          to: blobStoreIdFor(declaration.store.$refText),
        },
      );
    } else if (isQueryCacheDeclaration(declaration)) {
      const query = queries.get(declaration.query.$refText)!;
      const expectedKeys = query.parameters.map((parameter) => parameter.name);
      const actualKeys = declaration.keyNone ? [] : declaration.keyFields;
      if (
        new Set(actualKeys).size !== actualKeys.length ||
        expectedKeys.length !== actualKeys.length ||
        expectedKeys.some((key) => !actualKeys.includes(key))
      ) throw new CompileError([{
        code: "INVALID_QUERY_CACHE_KEY",
        message: `Query cache ${declaration.name} key must include every parameter of ${declaration.query.$refText} exactly once`,
      }]);
      const multiplier = (unit: string | undefined): number =>
        unit === "minutes" ? 60 : 1;
      if (declaration.ttlDuration <= 0) throw new CompileError([{
        code: "INVALID_QUERY_CACHE_TTL",
        message: `Query cache ${declaration.name} TTL must be positive`,
      }]);
      if (declaration.staleDuration !== undefined && declaration.staleDuration < 0) {
        throw new CompileError([{
          code: "INVALID_QUERY_CACHE_STALE_WINDOW",
          message: `Query cache ${declaration.name} stale window must be non-negative`,
        }]);
      }
      const cacheId = queryCacheIdFor(declaration.name);
      graph.addNode({
        id: cacheId,
        kind: "queryCache",
        name: declaration.name,
        keyFields: actualKeys,
        ttlSeconds: declaration.ttlDuration * multiplier(declaration.ttlUnit),
        ...(declaration.staleDuration === undefined
          ? {}
          : {
              staleWhileRevalidateSeconds:
                declaration.staleDuration * multiplier(declaration.staleUnit),
            }),
        stampede: declaration.stampede as "singleFlight" | "none",
      });
      graph.addEdge(
        { kind: "contains", from: root, to: cacheId },
        {
          kind: "cachesQuery",
          from: cacheId,
          to: queryIdFor(declaration.query.$refText),
        },
        ...declaration.invalidationEvents.map((event): Edge => ({
          kind: "invalidatedBy",
          from: cacheId,
          to: eventIdFor(event.$refText),
        })),
      );
    } else if (isCacheAdapterDeclaration(declaration)) {
      const adapterId = cacheAdapterIdFor(declaration.name);
      graph.addNode({
        id: adapterId,
        kind: "cacheAdapter",
        name: declaration.name,
        protocol: "redis",
        urlConfigurationKey: configurationKey(declaration.urlConfigurationKey, "url"),
        namespace: declaration.namespace,
      });
      graph.addEdge(
        { kind: "contains", from: root, to: adapterId },
        {
          kind: "adaptsQueryCache",
          from: adapterId,
          to: queryCacheIdFor(declaration.cache.$refText),
        },
      );
    } else if (isKeyValueStoreDeclaration(declaration)) {
      if (new Set(declaration.namespaces).size !== declaration.namespaces.length) {
        throw new CompileError([{
          code: "DUPLICATE_KEY_VALUE_NAMESPACE",
          message: `Key-value store ${declaration.name} repeats a namespace`,
        }]);
      }
      const storeId = keyValueStoreIdFor(declaration.name);
      graph.addNode({
        id: storeId,
        kind: "keyValueStore",
        name: declaration.name,
        namespaces: declaration.namespaces,
        durability: declaration.durability as "ephemeral" | "recoverable",
        operations: ["get", "set", "delete", "setIfAbsent", "compareAndSet", "increment", "ttl"],
      });
      graph.addEdge({ kind: "contains", from: root, to: storeId });
    } else if (isKeyValueAdapterDeclaration(declaration)) {
      const adapterId = keyValueAdapterIdFor(declaration.name);
      graph.addNode({
        id: adapterId,
        kind: "keyValueAdapter",
        name: declaration.name,
        protocol: "redis",
        urlConfigurationKey: configurationKey(declaration.urlConfigurationKey, "url"),
        prefix: declaration.prefix,
      });
      graph.addEdge(
        { kind: "contains", from: root, to: adapterId },
        {
          kind: "adaptsKeyValueStore",
          from: adapterId,
          to: keyValueStoreIdFor(declaration.store.$refText),
        },
      );
    } else if (isSchedulerAdapterDeclaration(declaration)) {
      const pollOptions = declaration.options.filter(isSchedulerPollIntervalOption);
      const leaseOptions = declaration.options.filter(isSchedulerLeaseOption);
      const batchOptions = declaration.options.filter(isSchedulerBatchSizeOption);
      if ([pollOptions, leaseOptions, batchOptions].some((options) => options.length > 1)) {
        throw new CompileError([{
          code: "DUPLICATE_SCHEDULER_ADAPTER_OPTION",
          message: `Scheduler adapter ${declaration.name} declares an option more than once`,
        }]);
      }
      let pollIntervalMs = 1_000;
      let leaseMs = 300_000;
      try {
        if (pollOptions[0]) pollIntervalMs = durationMilliseconds(
          pollOptions[0].duration.value,
          pollOptions[0].duration.unit as DurationUnit,
        );
        if (leaseOptions[0]) leaseMs = durationMilliseconds(
          leaseOptions[0].duration.value,
          leaseOptions[0].duration.unit as DurationUnit,
        );
      } catch (error) {
        throw new CompileError([{
          code: "INVALID_SCHEDULER_ADAPTER",
          message: `Scheduler adapter ${declaration.name}: ${(error as Error).message}`,
        }]);
      }
      const batchSize = batchOptions[0]?.batchSize ?? 32;
      if (pollIntervalMs <= 0 || leaseMs <= 0 || batchSize <= 0) throw new CompileError([{
        code: "INVALID_SCHEDULER_ADAPTER",
        message: `Scheduler adapter ${declaration.name} requires positive poll interval, lease, and batch size`,
      }]);
      if (leaseMs < 3_000) throw new CompileError([{
        code: "UNSAFE_SCHEDULER_LEASE",
        message: `Scheduler adapter ${declaration.name} lease must be at least 3 seconds so heartbeats can renew it safely`,
      }]);
      const adapterId = schedulerAdapterIdFor(declaration.name);
      graph.addNode({
        id: adapterId,
        kind: "schedulerAdapter",
        name: declaration.name,
        protocol: declaration.protocol as "postgres" | "sqlite",
        connectionConfigurationKey: configurationKey(
          declaration.connectionConfigurationKey,
          declaration.protocol === "postgres" ? "url" : "string",
        ),
        pollIntervalMs,
        leaseMs,
        batchSize,
      });
      graph.addEdge({ kind: "contains", from: root, to: adapterId });
    } else if (isRateLimitDeclaration(declaration)) {
      const store = keyValueStores.get(declaration.store.$refText);
      if (!store?.namespaces.includes(declaration.namespace)) throw new CompileError([{
        code: "UNKNOWN_RATE_LIMIT_NAMESPACE",
        message: `Rate limit ${declaration.name} references undeclared namespace ${declaration.namespace}`,
      }]);
      if (declaration.permits <= 0 || declaration.windowDuration <= 0 ||
        (declaration.burst !== undefined && declaration.burst < 0)) {
        throw new CompileError([{
          code: "INVALID_RATE_LIMIT",
          message: `Rate limit ${declaration.name} requires positive permits/window and non-negative burst`,
        }]);
      }
      const multiplier = declaration.windowUnit === "hours"
        ? 3_600
        : declaration.windowUnit === "minutes" ? 60 : 1;
      const targetName = declaration.target.$refText;
      const targetId = queries.has(targetName)
        ? queryIdFor(targetName)
        : actions.has(targetName) ? actionIdFor(targetName) : jobIdFor(targetName);
      const limitId = rateLimitIdFor(declaration.name);
      graph.addNode({
        id: limitId,
        kind: "rateLimit",
        name: declaration.name,
        namespace: declaration.namespace,
        key: declaration.key as "principal" | "global",
        permits: declaration.permits,
        windowSeconds: declaration.windowDuration * multiplier,
        burst: declaration.burst ?? 0,
        unavailable: declaration.unavailable as "allow" | "deny",
      });
      graph.addEdge(
        { kind: "contains", from: root, to: limitId },
        { kind: "limits", from: limitId, to: targetId },
        {
          kind: "usesKeyValueStore",
          from: limitId,
          to: keyValueStoreIdFor(declaration.store.$refText),
        },
      );
    } else if (isIdempotencyPolicyDeclaration(declaration)) {
      const store = keyValueStores.get(declaration.store.$refText);
      if (!store?.namespaces.includes(declaration.namespace)) throw new CompileError([{
        code: "UNKNOWN_IDEMPOTENCY_NAMESPACE",
        message: `Idempotency policy ${declaration.name} references undeclared namespace ${declaration.namespace}`,
      }]);
      if (declaration.retentionDuration <= 0) throw new CompileError([{
        code: "INVALID_IDEMPOTENCY_RETENTION",
        message: `Idempotency policy ${declaration.name} requires positive retention`,
      }]);
      const targetName = declaration.target.$refText;
      const targetId = queries.has(targetName)
        ? queryIdFor(targetName)
        : actions.has(targetName) ? actionIdFor(targetName) : jobIdFor(targetName);
      const policyId = idempotencyPolicyIdFor(declaration.name);
      graph.addNode({
        id: policyId,
        kind: "idempotencyPolicy",
        name: declaration.name,
        namespace: declaration.namespace,
        requirement: declaration.requirement as "optional" | "required",
        retentionSeconds: declaration.retentionDuration *
          (declaration.retentionUnit === "days" ? 86_400 : 3_600),
      });
      graph.addEdge(
        { kind: "contains", from: root, to: policyId },
        { kind: "governsIdempotency", from: policyId, to: targetId },
        {
          kind: "usesKeyValueStore",
          from: policyId,
          to: keyValueStoreIdFor(declaration.store.$refText),
        },
      );
    } else if (isWorkflowDeclaration(declaration)) {
      const workflowId = workflowIdFor(declaration.name);
      graph.addNode({
        id: workflowId,
        kind: "workflow",
        name: declaration.name,
        failurePolicy: declaration.failurePolicy as "halt" | "continue",
      });
      graph.addEdge(
        { kind: "contains", from: root, to: workflowId },
        ...(declaration.event ? [{ kind: "triggeredBy" as const, from: workflowId, to: eventIdFor(declaration.event.$refText) }] : []),
        ...declaration.jobs.map(
          (job, order): Edge => ({
            kind: "schedules",
            from: workflowId,
            to: jobIdFor(job.$refText),
            order,
          }),
        ),
      );
    } else if (isServerStateDeclaration(declaration)) {
      const serverStateId = serverStateIdFor(declaration.name);
      graph.addNode({
        id: serverStateId,
        kind: "serverState",
        name: declaration.name,
      });
      graph.addEdge(
        { kind: "contains", from: root, to: serverStateId },
        {
          kind: "binds",
          from: serverStateId,
          to: queryIdFor(declaration.query.$refText),
        },
        ...declaration.subscriptions.map(
          (subscription): Edge => ({
            kind: "refreshes",
            from: subscriptionIdFor(subscription.$refText),
            to: serverStateId,
          }),
        ),
      );
    } else if (isLocalStateDeclaration(declaration)) {
      const localStateId = localStateIdFor(declaration.name);
      graph.addNode({
        id: localStateId,
        kind: "localState",
        name: declaration.name,
        fields: declaration.fields.map((field) => ({
          name: field.name,
          valueType: lowerTypeExpression(field.valueType),
        })),
      });
      graph.addEdge(
        { kind: "contains", from: root, to: localStateId },
        {
          kind: "ownedBy",
          from: localStateId,
          to: componentIdFor(declaration.owner.$refText),
        },
      );
    } else if (isDerivedStateDeclaration(declaration)) {
      const derivedStateId = derivedStateIdFor(declaration.name);
      graph.addNode({
        id: derivedStateId,
        kind: "derivedState",
        name: declaration.name,
        expression: declaration.expression
          ? lowerQueryExpression(declaration.expression)
          : {
              kind: "unary",
              operator: "not",
              operand: {
                kind: "path",
                root: "state",
                segments: [declaration.field!],
                target: {
                  kind: "state",
                  name: "state",
                  stateId: localStateIdFor(declaration.source.$refText),
                },
              },
            },
        valueType: inferDerivedValueType(declaration),
      });
      graph.addEdge(
        { kind: "contains", from: root, to: derivedStateId },
        {
          kind: "derivesFrom",
          from: derivedStateId,
          to: localStateIdFor(declaration.source.$refText),
          field: declaration.field ?? "*",
        },
        ...declaration.consumers.map(
          (consumer): Edge => ({
            kind: "exposesTo",
            from: derivedStateId,
            to: componentIdFor(consumer.$refText),
          }),
        ),
      );
    } else if (isSessionStateDeclaration(declaration)) {
      const sessionStateId = sessionStateIdFor(declaration.name);
      const grantedCapabilityNames = new Set(
        declaration.roles.flatMap(
          (role) =>
            roles.get(role.$refText)!.capabilities.map((capability) => capability.$refText),
        ),
      );
      graph.addNode({
        id: sessionStateId,
        kind: "sessionState",
        name: declaration.name,
        mode: "authenticated",
      });
      graph.addEdge(
        { kind: "contains", from: root, to: sessionStateId },
        {
          kind: "represents",
          from: sessionStateId,
          to: identityIdFor(declaration.principal.$refText),
        },
        ...declaration.roles.map(
          (role): Edge => ({
            kind: "holdsRole",
            from: sessionStateId,
            to: roleIdFor(role.$refText),
          }),
        ),
        ...[...grantedCapabilityNames].map(
          (capability): Edge => ({
            kind: "provides",
            from: sessionStateId,
            to: capabilityIdFor(capability),
          }),
        ),
      );
    } else if (isIdentityDeclaration(declaration)) {
      const identityId = identityIdFor(declaration.name);
      graph.addNode({
        id: identityId,
        kind: "identity",
        name: declaration.name,
        claims: declaration.claims.map((claim) => ({
          name: claim.name,
          valueType: lowerTypeExpression(claim.valueType),
          many: claim.many,
        })),
      });
      graph.addEdge({ kind: "contains", from: root, to: identityId });
    } else if (isCapabilityDeclaration(declaration)) {
      const capabilityId = capabilityIdFor(declaration.name);
      graph.addNode({
        id: capabilityId,
        kind: "capability",
        name: declaration.name,
      });
      graph.addEdge({ kind: "contains", from: root, to: capabilityId });
    } else if (isRoleDeclaration(declaration)) {
      const roleId = roleIdFor(declaration.name);
      graph.addNode({ id: roleId, kind: "role", name: declaration.name });
      graph.addEdge(
        { kind: "contains", from: root, to: roleId },
        ...declaration.capabilities.map(
          (capability): Edge => ({
            kind: "grants",
            from: roleId,
            to: capabilityIdFor(capability.$refText),
          }),
        ),
      );
    } else if (isPolicyDeclaration(declaration)) {
      const policyId = stableId(
        declaration.identity,
        `policy.${slug(declaration.name)}`,
      );
      graph.addNode({
        id: policyId,
        kind: "policy",
        name: declaration.name,
        effect: "allow",
      });
      graph.addEdge(
        { kind: "contains", from: root, to: policyId },
        {
          kind: "appliesTo",
          from: policyId,
          to: identityIdFor(declaration.principal.$refText),
        },
        {
          kind: "requiresRole",
          from: policyId,
          to: roleIdFor(declaration.role.$refText),
        },
        ...declaration.resources.map(
          (resource): Edge => ({
            kind: "authorizes",
            from: policyId,
            to: queries.has(resource.$refText)
              ? queryIdFor(resource.$refText)
              : mutationIdFor(resource.$refText),
          }),
        ),
      );
    } else if (isDesignTokenDeclaration(declaration)) {
      const designTokenId = stableId(
        declaration.identity,
        `design-token.${slug(declaration.name)}`,
      );
      graph.addNode({
        id: designTokenId,
        kind: "designToken",
        name: declaration.name,
        role: declaration.role,
        category: declaration.category as
          | "color"
          | "spacing"
          | "radius"
          | "typography"
          | "duration"
          | "number",
        values: declaration.values.map((themed) => ({
          mode: themed.mode,
          value: themed.stringValue !== undefined
            ? themed.stringValue
            : themed.numberValue!,
        })),
      });
      graph.addEdge({ kind: "contains", from: root, to: designTokenId });
    } else if (isDesignAssetDeclaration(declaration)) {
      const id = designAssetIdFor(declaration.name);
      graph.addNode({
        id,
        kind: "designAsset",
        name: declaration.name,
        assetKind: declaration.assetKind as "logo" | "icon" | "illustration" | "font" | "texture",
        source: declaration.source,
        alt: declaration.alt,
      });
      graph.addEdge({ kind: "contains", from: root, to: id });
    } else if (isDesignSystemDeclaration(declaration)) {
      const id = designSystemIdFor(declaration.name);
      graph.addNode({
        id,
        kind: "designSystem",
        name: declaration.name,
        template: declaration.template,
        assetIds: declaration.assets.map((asset) => designAssetIdFor(asset.$refText)),
        tokenIds: declaration.tokens.map((token) => designTokenIdFor(token.$refText)),
        modes: declaration.modes,
        defaultMode: declaration.defaultMode,
      });
      graph.addEdge({ kind: "contains", from: root, to: id });
    } else if (isDesignStyleDeclaration(declaration)) {
      const id = designStyleIdFor(declaration.name);
      const lowerDeclarations = (properties: typeof declaration.declarations) =>
        properties.map((property) => ({
          // Names are validated against the closed vocabulary before lowering.
          property: property.property as DesignStyleProperty,
          value: property.token !== undefined
            ? { kind: "token" as const, tokenId: designTokenIdFor(property.token.$refText) }
            : { kind: "literal" as const, value: property.stringValue ?? property.numberValue! },
        }));
      graph.addNode({
        id,
        kind: "designStyle",
        name: declaration.name,
        ...(declaration.variant === undefined ? {} : { variant: declaration.variant }),
        ...(declaration.base === undefined ? {} : { extendsId: designStyleIdFor(declaration.base.$refText) }),
        declarations: lowerDeclarations(declaration.declarations),
        states: declaration.states.map((state) => ({
          state: state.state as DesignStyleState,
          declarations: lowerDeclarations(state.declarations),
        })),
        breakpoints: declaration.breakpoints.map((breakpoint) => ({
          tokenId: designTokenIdFor(breakpoint.token.$refText),
          declarations: lowerDeclarations(breakpoint.declarations),
        })),
        parts: declaration.parts.map((part) => ({
          part: part.part as DesignStylePart,
          declarations: lowerDeclarations(part.declarations),
        })),
      });
      graph.addEdge({ kind: "contains", from: root, to: id });
    } else if (isComponentDeclaration(declaration)) {
      const componentId = componentIdFor(declaration.name);
      const componentScope = new Map(baseReferenceScope);
      for (const prop of declaration.props) {
        componentScope.set(prop.name, {
          kind: "prop",
          name: prop.name,
          componentId,
        });
      }
      const ownedState = [...localStates.values()].find(
        (state) => state.owner.$refText === declaration.name,
      );
      if (ownedState) {
        componentScope.set("state", {
          kind: "state",
          name: "state",
          stateId: localStateIdFor(ownedState.name),
        });
      }
      const renderTree = declaration.renderTree.map((renderNode) =>
        lowerRenderNode(renderNode, componentId, componentScope),
      );
      graph.addNode({
        id: componentId,
        kind: "component",
        name: declaration.name,
        props: declaration.props.map((prop) => ({
          name: prop.name,
          valueType: lowerTypeExpression(prop.valueType),
        })),
        slots: declaration.slots,
        variants: declaration.variants,
        renderTree,
        emittedEventIds: declaration.emittedEvents.map((event) =>
          eventIdFor(event.$refText),
        ),
      });
      graph.addEdge({ kind: "contains", from: root, to: componentId });
      const renderedComponents = new Set<string>();
      const dispatchedActions = new Set<string>();
      walkRenderTree(renderTree, (renderNode) => {
        if (renderNode.kind === "componentInstance") {
          renderedComponents.add(renderNode.componentId);
        } else if (
          renderNode.kind === "button" &&
          renderNode.handler.kind === "dispatch"
        ) {
          dispatchedActions.add(renderNode.handler.actionId);
        } else if (renderNode.kind === "form") {
          dispatchedActions.add(renderNode.actionId);
        } else if (renderNode.kind === "gesture") {
          for (const release of renderNode.releases ?? []) dispatchedActions.add(release.actionId);
        }
      });
      for (const target of renderedComponents) {
        graph.addEdge({ kind: "renders", from: componentId, to: target });
      }
      for (const target of dispatchedActions) {
        graph.addEdge({ kind: "dispatches", from: componentId, to: target });
      }
    } else if (isViewDeclaration(declaration)) {
      const viewId = viewIdFor(declaration.name);
      const renderTree =
        declaration.renderTree.length > 0
          ? declaration.renderTree.map((renderNode) =>
              lowerRenderNode(renderNode, viewId),
            )
          : declaration.components.map((component, index) => ({
              kind: "componentInstance" as const,
              id: `${viewId}.instance.item-${index}`,
              componentId: componentIdFor(component.$refText),
              bindings: [],
              slots: [],
              children: [],
              variants: [],
            }));
      graph.addNode({
        id: viewId,
        kind: "view",
        name: declaration.name,
        title: declaration.title,
        ...(declaration.moreData.length === 0 ? {} : {
          additionalData: declaration.moreData.map((more) => ({
            name: more.name,
            sourceId: serverStates.has(more.source.$refText)
              ? serverStateIdFor(more.source.$refText)
              : queryIdFor(more.source.$refText),
          })),
        }),
        renderTree,
      });
      const renderedComponents = new Set<string>();
      const dispatchedActions = new Set<string>();
      walkRenderTree(renderTree, (renderNode) => {
        if (renderNode.kind === "componentInstance") {
          renderedComponents.add(renderNode.componentId);
        }
      });
      graph.addEdge(
        { kind: "contains", from: root, to: viewId },
        {
          kind: "binds",
          from: viewId,
          to: serverStates.has(declaration.data.$refText)
            ? serverStateIdFor(declaration.data.$refText)
            : queryIdFor(declaration.data.$refText),
        },
        ...[...renderedComponents].map(
          (componentId): Edge => ({
            kind: "renders",
            from: viewId,
            to: componentId,
          }),
        ),
      );
    } else if (isLayoutDeclaration(declaration)) {
      const layoutId = layoutIdFor(declaration.name);
      graph.addNode({
        id: layoutId,
        kind: "layout",
        name: declaration.name,
        layoutType: "shell",
        regions: declaration.regions,
      });
      graph.addEdge(
        { kind: "contains", from: root, to: layoutId },
        ...declaration.placements.map(
          (placement): Edge => ({
            kind: "places",
            from: layoutId,
            to: viewIdFor(placement.view.$refText),
            region: placement.region,
          }),
        ),
      );
    } else if (isNavigationDeclaration(declaration)) {
      const navigationId = navigationIdFor(declaration.name);
      graph.addNode({
        id: navigationId,
        kind: "navigation",
        name: declaration.name,
        startRoute: declaration.startRoute,
        presentation: (declaration.presentation ?? "embedded") as "embedded" | "tabs",
        placement: (declaration.placement ?? "top") as "top" | "bottom",
      });
      graph.addEdge(
        { kind: "contains", from: root, to: navigationId },
        {
          kind: "usesLayout",
          from: navigationId,
          to: layoutIdFor(declaration.layout.$refText),
        },
        ...declaration.routes.map(
          (route, order): Edge => ({
            kind: "routes",
            from: navigationId,
            to: viewIdFor(route.view.$refText),
            name: route.name,
            path: route.path,
            ...(route.label === undefined ? {} : { label: route.label }),
            ...(route.isPublic ? { public: true as const } : {}),
            order,
            ...(route.requiredCapability === undefined
              ? {}
              : { requiredCapabilityId: capabilityIdFor(route.requiredCapability.$refText) }),
            tab: route.tab,
            ...(route.tabRoles.length === 0
              ? {}
              : { tabRoleIds: route.tabRoles.map((role) => roleIdFor(role.$refText)) }),
          }),
        ),
      );
    } else if (isAgentDeclaration(declaration)) {
      const id = advancedIdFor("agent", declaration.name);
      graph.addNode({
        id, kind: "agent", name: declaration.name, model: declaration.model,
        instructions: declaration.instructionsText ?? declaration.instructions!,
        ...(declaration.triggers.length === 0 ? {} : { triggerEventIds: declaration.triggers.map((event) => eventIdFor(event.$refText)) }),
        ...(declaration.attachments.length === 0 ? {} : {
          attachments: declaration.attachments.map((attachment) => ({ field: attachment.field, assetId: assetIdFor(attachment.asset.$refText) })),
        }),
        ...(declaration.resultType && declaration.resultAction ? {
          result: { valueType: lowerTypeExpression(declaration.resultType), actionId: actionIdFor(declaration.resultAction.$refText) },
        } : {}),
        reads: declaration.reads.map((entity) => entityIdFor(entity.$refText)),
        tools: declaration.tools.map((tool) => tool.$refText),
        toolIds: declaration.tools.map((tool) => agentToolIdFor(tool.$refText)),
        memory: { kind: declaration.memoryKind, scope: declaration.memoryScope },
        budget: { amount: declaration.budgetAmount, currency: declaration.budgetCurrency, per: declaration.budgetScope },
        capabilityId: capabilityIdFor(declaration.capability.$refText),
        emits: declaration.events.map((event) => eventIdFor(event.$refText)),
        guards: declaration.guards.map((guard) => ({ policy: guard.policy, condition: lowerQueryExpression(guard.condition, baseReferenceScope) })),
      });
      graph.addEdge({ kind: "contains", from: root, to: id });
    } else if (isHandoffDeclaration(declaration)) {
      const id = advancedIdFor("handoff", declaration.name);
      graph.addNode({ id, kind: "handoff", name: declaration.name,
        fromAgentId: advancedIdFor("agent", declaration.source.$refText),
        toAgentId: advancedIdFor("agent", declaration.target.$refText),
        condition: lowerQueryExpression(declaration.condition, baseReferenceScope), transfer: declaration.transfers });
      graph.addEdge({ kind: "contains", from: root, to: id });
    } else if (isProcessDeclaration(declaration)) {
      const id = advancedIdFor("process", declaration.name);
      const scope = new Map(baseReferenceScope);
      for (const parameter of declaration.parameters) scope.set(parameter.name, { kind: "parameter", name: parameter.name, ownerId: id });
      graph.addNode({ id, kind: "process", name: declaration.name,
        parameters: declaration.parameters.map((parameter) => ({ name: parameter.name, valueType: lowerTypeExpression(parameter.valueType) })),
        states: declaration.states, start: declaration.startState,
        transitions: declaration.transitions.map((transition) => ({ from: transition.from, to: transition.to,
          ...(transition.event ? { eventId: eventIdFor(transition.event.$refText) } : {}),
          ...(transition.condition ? { condition: lowerQueryExpression(transition.condition, scope) } : {}),
          ...(transition.operation ? { operation: transition.operation.$refText, operationId: durableOperationIdFor(transition.operation.$refText) } : {}) })),
        timeouts: declaration.timeouts.map((timeout) => ({ state: timeout.state,
          after: { value: timeout.duration.value, unit: timeout.duration.unit as "milliseconds" | "seconds" | "minutes" | "hours" | "days" | "years" },
          operation: timeout.operation.$refText, operationId: durableOperationIdFor(timeout.operation.$refText), goto: timeout.target })),
        compensations: declaration.compensations.map((item) => ({ operation: item.operation.$refText, operationId: durableOperationIdFor(item.operation.$refText), compensateWith: item.compensator.$refText, compensatorId: durableOperationIdFor(item.compensator.$refText) })),
      });
      graph.addEdge({ kind: "contains", from: root, to: id });
    } else if (isConsistencyDeclaration(declaration)) {
      const id = advancedIdFor("consistency", declaration.name);
      graph.addNode({ id, kind: "consistency", name: declaration.name, resourceId: entityIdFor(declaration.resource.$refText),
        invariant: lowerQueryExpression(declaration.invariant, baseReferenceScope),
        concurrency: declaration.concurrency as "optimistic" | "pessimistic", conflictRetries: declaration.retries,
        isolation: declaration.isolation as "serializable" | "snapshot" | "readCommitted", partitionBy: declaration.partition });
      graph.addEdge({ kind: "contains", from: root, to: id });
    } else if (isSagaDeclaration(declaration)) {
      const id = advancedIdFor("saga", declaration.name);
      graph.addNode({ id, kind: "saga", name: declaration.name, steps: declaration.steps.map((step) => ({ operation: step.operation.$refText, operationId: durableOperationIdFor(step.operation.$refText), compensateWith: step.compensator.$refText, compensatorId: durableOperationIdFor(step.compensator.$refText) })) });
      graph.addEdge({ kind: "contains", from: root, to: id });
    } else if (isMigrationDeclaration(declaration)) {
      const id = advancedIdFor("migration", declaration.name);
      const version = (value: string): number => Number(value.replace(/^v/i, ""));
      graph.addNode({ id, kind: "migration", name: declaration.name, fromVersion: version(declaration.fromVersion), toVersion: version(declaration.toVersion),
        additions: declaration.additions.map((addition) => ({ entityId: entityIdFor(addition.entity.$refText), field: addition.field, valueType: lowerTypeExpression(addition.valueType), required: addition.required })),
        backfills: declaration.backfills.map((backfill) => ({ entityId: entityIdFor(backfill.entity.$refText), field: backfill.field, value: lowerQueryExpression(backfill.value, baseReferenceScope) })),
        validations: declaration.validations.map((validation) => lowerQueryExpression(validation, baseReferenceScope)), strategy: declaration.strategy as "expandContract" | "offline" | "rolling" });
      graph.addEdge({ kind: "contains", from: root, to: id });
    } else if (isDeprecationDeclaration(declaration)) {
      const id = advancedIdFor("deprecation", declaration.name);
      graph.addNode({ id, kind: "deprecation", name: declaration.name, entityId: entityIdFor(declaration.entity.$refText), field: declaration.field,
        replacement: { entityId: entityIdFor(declaration.replacementEntity.$refText), field: declaration.replacementField }, removeAfter: declaration.removeAfter });
      graph.addEdge({ kind: "contains", from: root, to: id });
    } else if (isSyncDeclaration(declaration)) {
      const id = advancedIdFor("sync", declaration.name);
      const conflict = declaration.conflictKind === "merge"
        ? { kind: "merge" as const, fields: declaration.mergeFields.map((field) => ({ field: field.field, strategy: field.strategy as "append" | "serverWins" | "clientWins" | "reject" })) }
        : declaration.conflictKind === "lastWriterWins"
          ? { kind: "lastWriterWins" as const, by: declaration.conflictField! }
          : { kind: declaration.conflictKind as "serverWins" | "clientWins" | "reject" };
      graph.addNode({ id, kind: "sync", name: declaration.name, entityId: entityIdFor(declaration.entity.$refText),
        direction: declaration.direction as "bidirectional" | "push" | "pull", local: declaration.local,
        remotePersistenceId: persistenceIdFor(declaration.remote.$refText), conflict,
        tombstones: { retainDays: declaration.tombstoneDays }, scope: lowerQueryExpression(declaration.scope, baseReferenceScope) });
      graph.addEdge({ kind: "contains", from: root, to: id });
    } else if (isCollaborationDeclaration(declaration)) {
      const id = advancedIdFor("collaboration", declaration.name);
      graph.addNode({ id, kind: "collaboration", name: declaration.name, resourceId: entityIdFor(declaration.resource.$refText),
        presence: declaration.presence === "enabled", cursors: declaration.cursors === "enabled", historyRetainDays: declaration.historyDays,
        merge: { kind: declaration.mergeKind as "crdt" | "ot", target: declaration.mergeTarget }, permissionId: permissionIdFor(declaration.permission.$refText) });
      graph.addEdge({ kind: "contains", from: root, to: id });
    } else if (isSpecDeclaration(declaration)) {
      const id = advancedIdFor("spec", declaration.name);
      const scope = new Map(baseReferenceScope); scope.set(declaration.variable, { kind: "local", name: declaration.variable, ownerId: id });
      graph.addNode({ id, kind: "spec", name: declaration.name, quantifier: "forall", variable: declaration.variable,
        entityId: entityIdFor(declaration.entity.$refText), assertion: lowerQueryExpression(declaration.assertion, scope) });
      graph.addEdge({ kind: "contains", from: root, to: id });
    } else if (isSemanticTestDeclaration(declaration)) {
      const id = advancedIdFor("semantic-test", declaration.name);
      const scope = new Map(baseReferenceScope);
      const statements = declaration.statements.map((statement) => {
        if (isTestGivenStatement(statement)) { scope.set(statement.name, { kind: "local", name: statement.name, ownerId: id }); return { kind: "given" as const, name: statement.name, factory: statement.factory, arguments: statement.arguments.map((argument) => ({ name: argument.name, value: lowerQueryExpression(argument.value, scope) })) }; }
        if (isTestWhenStatement(statement)) { const lowered = { kind: "when" as const, name: statement.name, call: statement.call, arguments: statement.arguments.map((argument) => lowerQueryExpression(argument, scope)) }; scope.set(statement.name, { kind: "local", name: statement.name, ownerId: id }); return lowered; }
        if (isTestExpectStatement(statement)) return { kind: "expect" as const, assertion: lowerQueryExpression(statement.assertion, scope) };
        const eventExpectation = statement as import("./generated/ast.js").TestEventExpectStatement;
        return { kind: "expectEvent" as const, eventId: eventIdFor(eventExpectation.event.$refText), count: eventExpectation.count };
      });
      graph.addNode({ id, kind: "semanticTest", name: declaration.name, statements }); graph.addEdge({ kind: "contains", from: root, to: id });
    } else if (isPropertyDeclaration(declaration)) {
      const id = advancedIdFor("property", declaration.name);
      graph.addNode({ id, kind: "property", name: declaration.name, generator: { name: declaration.generatedName, count: declaration.generatedCount, concurrent: declaration.concurrent }, assertion: lowerQueryExpression(declaration.assertion, baseReferenceScope) });
      graph.addEdge({ kind: "contains", from: root, to: id });
    } else if (isObserveDeclaration(declaration)) {
      const id = advancedIdFor("observe", declaration.name);
      const automaticRedactions = new Set([
        ...declaration.redact,
        ...[...classifiedFields.values()].flatMap((fields) => [...fields]),
      ]);
      const classifiedNames = new Set([...classifiedFields.values()].flatMap((fields) => [...fields]));
      const exposedClassifiedField = declaration.metrics.flatMap((metric) => [metric.name, ...(metric.member ? [metric.member] : []), ...metric.dimensions])
        .find((name) => classifiedNames.has(name));
      if (exposedClassifiedField) throw new CompileError([{
        code: "CLASSIFIED_FIELD_OBSERVED",
        message: `Observation ${declaration.name} cannot log classified field ${exposedClassifiedField}`,
      }]);
      graph.addNode({ id, kind: "observe", name: declaration.name, target: declaration.name, trace: declaration.trace,
        metrics: declaration.metrics.map((metric) => ({ name: metric.member ? `${metric.name}.${metric.member}` : metric.name, kind: metric.kind as "histogram" | "counter" | "gauge", dimensions: metric.dimensions })),
        log: { inputs: true, redact: [...automaticRedactions] },
        ...(declaration.alertMetric && declaration.alertOperator && declaration.alertValue !== undefined && declaration.alertDuration
          ? { alert: { metric: declaration.alertMetric, operator: declaration.alertOperator as "<" | "<=" | ">" | ">=" | "==" | "!=", value: declaration.alertValue,
              ...(declaration.alertUnit ? { unit: declaration.alertUnit } : {}),
              for: { value: declaration.alertDuration.value, unit: declaration.alertDuration.unit as "milliseconds" | "seconds" | "minutes" | "hours" | "days" | "years" } } }
          : {}) });
      graph.addEdge({ kind: "contains", from: root, to: id });
    } else if (isPerformanceBudgetDeclaration(declaration)) {
      const id = advancedIdFor("performance-budget", declaration.name);
      graph.addNode({ id, kind: "performanceBudget", name: declaration.name, constraints: declaration.constraints.map((constraint) => ({ metric: constraint.metric,
        ...(constraint.percentile ? { percentile: constraint.percentile } : {}), operator: constraint.operator as "<" | "<=" | ">" | ">=" | "==" | "!=", value: constraint.value,
        ...(constraint.unit ? { unit: constraint.unit } : {}), ...(constraint.scope ? { per: constraint.scope } : {}) })) });
      graph.addEdge({ kind: "contains", from: root, to: id });
    } else if (isClassificationDeclaration(declaration)) {
      const id = advancedIdFor("classification", declaration.name);
      graph.addNode({ id, kind: "classification", name: declaration.name, entityId: entityIdFor(declaration.entity.$refText), field: declaration.field,
        category: declaration.category, residency: declaration.residency,
        retention: { value: declaration.retention.value, unit: declaration.retention.unit as "milliseconds" | "seconds" | "minutes" | "hours" | "days" | "years" },
        encryptionRequired: declaration.encryptionRequired, exportable: declaration.exportable, erasable: declaration.erasable });
      graph.addEdge({ kind: "contains", from: root, to: id });
    } else if (isConsentDeclaration(declaration)) {
      const id = advancedIdFor("consent", declaration.name);
      graph.addNode({ id, kind: "consent", name: declaration.name, principalId: identityIdFor(declaration.principal.$refText), purpose: declaration.purpose,
        fields: declaration.fields.map((field) => ({ entityId: entityIdFor(field.entity.$refText), field: field.field })), revocable: declaration.revocable });
      graph.addEdge({ kind: "contains", from: root, to: id });
    }
  }

  const loweredRelationships: AuthorizationRelationship[] = [
    ...authorizationRelationships.values(),
  ].map((relationship) => {
    const resourceName = relationship.resource.$refText;
    return {
      id: authorizationRelationshipIdFor(relationship.name),
      name: relationship.name,
      resourceEntityId: entityIdFor(resourceName),
      subject: relationship.principal
        ? {
            kind: "principal" as const,
            identityId: identityIdFor(relationship.principal.$refText),
          }
        : {
            kind: "resource" as const,
            entityId: entityIdFor(relationship.subjectResource!.$refText),
          },
      fieldId: fieldIdFor(resourceName, relationship.field),
      fieldName: relationship.field,
      cardinality: relationship.cardinality as "one" | "optionalOne" | "many",
      mutability: relationship.mutability as
        | "immutable"
        | "transferable"
        | "mutable",
      ...(relationship.onCreate
        ? {
            onCreate: relationship.onCreate as "principal" | "input" | "derived",
          }
        : {}),
    };
  });

  const lowerAuthorizationRule = (
    rule: AstAuthorizationRule,
  ): AuthorizationRule => {
    if (isEveryoneAuthorizationRule(rule)) return { kind: "everyone" };
    if (isAuthenticatedAuthorizationRule(rule)) return { kind: "authenticated" };
    if (isRoleAuthorizationRule(rule)) {
      return {
        kind: "role",
        roleId: roleIdFor(rule.role.$refText),
        roleName: rule.role.$refText,
      };
    }
    if (isScopedRoleAuthorizationRule(rule)) {
      return {
        kind: "scopedRole",
        roleId: roleIdFor(rule.role.$refText),
        roleName: rule.role.$refText,
        relationshipId: authorizationRelationshipIdFor(
          rule.relationship.$refText,
        ),
      };
    }
    if (isRelationshipAuthorizationRule(rule)) {
      return {
        kind: "relationship",
        relationshipId: authorizationRelationshipIdFor(
          rule.relationship.$refText,
        ),
      };
    }
    if (isIncludedPermissionAuthorizationRule(rule)) {
      return {
        kind: "permission",
        permissionId: permissionIdFor(rule.permission.$refText),
      };
    }
    if (isRelatedPermissionAuthorizationRule(rule)) {
      return {
        kind: "relatedPermission",
        relationshipId: authorizationRelationshipIdFor(rule.relationship.$refText),
        permissionId: permissionIdFor(rule.permission.$refText),
      };
    }
    const condition = rule as import("./generated/ast.js").ConditionAuthorizationRule;
    return { kind: "condition", expression: lowerQueryExpression(condition.condition) };
  };

  const loweredPermissions: AuthorizationPermission[] = [
    ...permissions.values(),
  ].map((permission) => ({
    id: permissionIdFor(permission.name),
    name: permission.name,
    resourceEntityId: entityIdFor(permission.resource.$refText),
    allows: permission.rules
      .filter((rule) => rule.effect === "allow")
      .map(lowerAuthorizationRule),
    restrictions: permission.restrictions.map((restriction) =>
      lowerQueryExpression(restriction.condition),
    ),
    denies: permission.rules
      .filter((rule) => rule.effect === "deny")
      .map(lowerAuthorizationRule),
    fields: {
      read: permission.hasReadFields ? permission.readFields : null,
      write: permission.hasWriteFields ? permission.writeFields : null,
    },
  }));

  const constantPredicate = (value: boolean): AuthorizationPredicate => ({
    kind: "constant",
    value,
  });
  const expressionPredicate = (
    expression: IrQueryExpression,
  ): AuthorizationPredicate => ({ kind: "expression", expression });
  const permissionById = new Map(
    loweredPermissions.map((permission) => [permission.id, permission]),
  );
  const relationshipById = new Map(
    loweredRelationships.map((relationship) => [relationship.id, relationship]),
  );
  const compileRule = (
    rule: AuthorizationRule,
    trail: ReadonlySet<string>,
  ): AuthorizationPredicate => {
    if (rule.kind === "everyone") return constantPredicate(true);
    if (rule.kind === "authenticated") {
      return expressionPredicate({
        kind: "binary",
        operator: "!=",
        left: { kind: "path", root: "principal", segments: ["id"], target: builtinReference("principal") },
        right: { kind: "literal", value: null },
      });
    }
    if (rule.kind === "role") {
      return expressionPredicate({
        kind: "binary",
        operator: "contains",
        left: { kind: "path", root: "principal", segments: ["roles"], target: builtinReference("principal") },
        right: { kind: "literal", value: rule.roleName },
      });
    }
    if (rule.kind === "scopedRole") {
      const relationship = relationshipById.get(rule.relationshipId);
      return {
        kind: "scopedRole",
        roleName: rule.roleName,
        relationshipId: rule.relationshipId,
        fieldName: relationship?.fieldName ?? rule.relationshipId,
      };
    }
    if (rule.kind === "relationship") {
      const relationship = relationshipById.get(rule.relationshipId)!;
      return expressionPredicate({
        kind: "binary",
        operator: relationship.cardinality === "many" ? "contains" : "==",
        left: {
          kind: "path",
          root: "resource",
          segments: [relationship.fieldName],
          target: builtinReference("resource"),
        },
        right: { kind: "path", root: "principal", segments: ["id"], target: builtinReference("principal") },
      });
    }
    if (rule.kind === "condition") return expressionPredicate(rule.expression);
    if (rule.kind === "relatedPermission") {
      return {
        kind: "related",
        relationshipId: rule.relationshipId,
        predicate: compilePermission(rule.permissionId, trail),
      };
    }
    return compilePermission(rule.permissionId, trail);
  };
  const compilePermission = (
    permissionId: string,
    trail: ReadonlySet<string> = new Set(),
  ): AuthorizationPredicate => {
    if (trail.has(permissionId)) return constantPredicate(false);
    const permission = permissionById.get(permissionId);
    if (!permission) return constantPredicate(false);
    const nextTrail = new Set(trail);
    nextTrail.add(permissionId);
    return {
      kind: "all",
      predicates: [
        {
          kind: "any",
          predicates: permission.allows.map((rule) => compileRule(rule, nextTrail)),
        },
        ...permission.restrictions.map(expressionPredicate),
        {
          kind: "not",
          predicate: {
            kind: "any",
            predicates: permission.denies.map((rule) => compileRule(rule, nextTrail)),
          },
        },
      ],
    };
  };

  const loweredOperations = [...authorizationOperations.values()].map(
    (authorization) => {
      const operationName = authorization.operation.$refText;
      const operationKind = queries.has(operationName) ? "query" as const : "mutation" as const;
      const resourceEntityId = entityIdFor(authorization.resource.$refText);
      return {
        id: authorizationOperationIdFor(authorization.name),
        name: authorization.name,
        operationId:
          operationKind === "query"
            ? queryIdFor(operationName)
            : mutationIdFor(operationName),
        operationKind,
        permissionId: permissionIdFor(authorization.permission.$refText),
        resource:
          authorization.selectorKind === "collection" || authorization.selectorKind === "create"
            ? { kind: authorization.selectorKind, entityId: resourceEntityId }
            : {
                kind: authorization.selectorKind === "parent" ? "parent" as const : "existing" as const,
                entityId: resourceEntityId,
                keyInput: authorization.keyInput!,
              },
        serverAssignments: authorization.assignments.map((assignment) => ({
          relationshipId: authorizationRelationshipIdFor(
            assignment.relationship.$refText,
          ),
          source: "principal" as const,
        })),
        relationshipChanges: authorization.transfers.map((transfer) => ({
          kind: "transfer" as const,
          relationshipId: authorizationRelationshipIdFor(
            transfer.relationship.$refText,
          ),
          input: transfer.input,
        })),
      };
    },
  );

  const visibilityPredicates = loweredOperations
    .filter(
      (operation) =>
        operation.operationKind === "query" && operation.resource.kind === "collection",
    )
    .map((operation) => {
      const query = nodes.find(
        (node): node is Extract<Node, { kind: "query" }> =>
          node.kind === "query" && node.id === operation.operationId,
      );
      return {
        id: `visibility.${slug(operation.name)}`,
        name: `${operation.name}Visibility`,
        queryId: operation.operationId,
        permissionId: operation.permissionId,
        entityId: operation.resource.entityId,
        alias: query?.sourceAlias ?? "resource",
        predicate: compilePermission(operation.permissionId),
      };
    });

  const authenticationDeclaration = authenticationDeclarations[0];
  const authenticationId = authenticationDeclaration
    ? authenticationIdFor(authenticationDeclaration.name)
    : undefined;
  const authenticationProviders: AuthenticationManifest["providers"] = authenticationDeclaration
    ? authenticationDeclaration.providers.map((provider) => {
        if (isPasswordAuthenticationProviderDeclaration(provider)) {
          return {
            kind: "password" as const,
            id: `${authenticationId}.provider.${slug(provider.name)}`,
            name: provider.name,
            identifierClaim: provider.identifier,
            identifierInput: provider.identifierInput as "text" | "email" | "phone",
            requireVerifiedIdentifier: provider.requireVerifiedIdentifier,
            passwordReset: provider.passwordReset,
            minimumLength: provider.minimumLength,
            maximumLength: provider.maximumLength,
          };
        }
        const oidc = provider as import("./generated/ast.js").OidcAuthenticationProviderDeclaration;
        return {
          kind: "oidc" as const,
          id: `${authenticationId}.provider.${slug(oidc.name)}`,
          name: oidc.name,
          issuer: oidc.issuer,
          clientIdConfigurationKey: configurationKey(oidc.clientIdConfigurationKey, "string"),
          clientSecretConfigurationKey: configurationKey(oidc.clientSecretConfigurationKey, "string", true),
          scopes: oidc.scopes,
          accountLinking: "explicit" as const,
        };
      })
    : [];
  const operationParameters = (
    ...parameters: Array<readonly [string, "string" | "password" | "string-record"]>
  ): AuthenticationManifest["operations"][number]["parameters"] => parameters.map(
    ([name, valueType]) => ({ name, valueType, required: true }),
  );
  const authenticationOperations: AuthenticationManifest["operations"] = authenticationDeclaration
    ? [
        ...authenticationProviders.flatMap<AuthenticationManifest["operations"][number]>((provider) => provider.kind === "password"
          ? [
              {
                id: `${authenticationId}.operation.${slug(provider.name)}.sign-up`,
                name: `${provider.name}SignUp`,
                kind: "password-sign-up" as const,
                providerId: provider.id,
                providerName: provider.name,
                authorization: { kind: "public" as const },
                parameters: operationParameters(["identifier", "string"], ["password", "password"]),
                result: "registration" as const,
              },
              {
                id: `${authenticationId}.operation.${slug(provider.name)}.sign-in`,
                name: `${provider.name}SignIn`,
                kind: "password-sign-in" as const,
                providerId: provider.id,
                providerName: provider.name,
                authorization: { kind: "public" as const },
                parameters: operationParameters(["identifier", "string"], ["password", "password"]),
                result: "session" as const,
              },
              ...(provider.requireVerifiedIdentifier ? [{
                id: `${authenticationId}.operation.${slug(provider.name)}.verify-identifier`,
                name: `${provider.name}VerifyIdentifier`,
                kind: "password-verify-identifier" as const,
                providerId: provider.id,
                providerName: provider.name,
                authorization: { kind: "public" as const },
                parameters: operationParameters(["token", "string"]),
                result: "none" as const,
              }] : []),
              ...(provider.passwordReset ? [{
                id: `${authenticationId}.operation.${slug(provider.name)}.request-reset`,
                name: `${provider.name}RequestReset`,
                kind: "password-request-reset" as const,
                providerId: provider.id,
                providerName: provider.name,
                authorization: { kind: "public" as const },
                parameters: operationParameters(["identifier", "string"]),
                result: "none" as const,
              }, {
                id: `${authenticationId}.operation.${slug(provider.name)}.reset`,
                name: `${provider.name}Reset`,
                kind: "password-reset" as const,
                providerId: provider.id,
                providerName: provider.name,
                authorization: { kind: "public" as const },
                parameters: operationParameters(["token", "string"], ["password", "password"]),
                result: "none" as const,
              }] : []),
            ]
          : [{
              id: `${authenticationId}.operation.${slug(provider.name)}.start`,
              name: `${provider.name}Start`,
              kind: "oidc-start" as const,
              providerId: provider.id,
              providerName: provider.name,
              authorization: { kind: "public" as const },
              parameters: operationParameters(["redirectUri", "string"]),
              result: "oidc-authorization" as const,
            }, {
              id: `${authenticationId}.operation.${slug(provider.name)}.callback`,
              name: `${provider.name}Callback`,
              kind: "oidc-callback" as const,
              providerId: provider.id,
              providerName: provider.name,
              authorization: { kind: "public" as const },
              parameters: operationParameters(
                ["redirectUri", "string"],
                ["transaction", "string"],
                ["parameters", "string-record"],
              ),
              result: "session" as const,
            }]),
        {
          id: `${authenticationId}.operation.session.resolve`,
          name: "ResolveSession",
          kind: "session-resolve" as const,
          authorization: { kind: "public" as const },
          parameters: [],
          result: "optional-principal" as const,
        },
        {
          id: `${authenticationId}.operation.session.sign-out`,
          name: "SignOut",
          kind: "session-sign-out" as const,
          authorization: { kind: "public" as const },
          parameters: [],
          result: "none" as const,
        },
      ]
    : [];
  const authentication: AuthenticationManifest | null = authenticationDeclaration
    ? {
        schemaVersion: 1,
        id: authenticationId!,
        name: authenticationDeclaration.name,
        identityId: identityIdFor(authenticationDeclaration.principal.$refText),
        providers: authenticationProviders,
        operations: authenticationOperations,
        ...(authenticationDeclaration.presentation
          ? { presentation: { ...authenticationDeclaration.presentation } }
          : {}),
        session: {
          id: `${authenticationIdFor(authenticationDeclaration.name)}.session.${slug(authenticationDeclaration.session.name)}`,
          name: authenticationDeclaration.session.name,
          transport: authenticationDeclaration.session.transport as "cookie" | "bearer",
          ...(authenticationDeclaration.session.cookieName
            ? { cookieName: authenticationDeclaration.session.cookieName }
            : {}),
          sameSite: authenticationDeclaration.session.sameSite as "strict" | "lax" | "none",
          secure: true,
          httpOnly: true,
          idleTimeoutSeconds: authenticationDeclaration.session.idleTimeoutSeconds,
          absoluteTimeoutSeconds: authenticationDeclaration.session.absoluteTimeoutSeconds,
          rotateOn: authenticationDeclaration.session.rotateOn as Array<
            "login" | "privilegeChange" | "passwordChange"
          >,
        },
      }
    : null;

  const application = parseIr({
    schemaVersion: 1,
    root,
    nodes,
    edges,
    authorization: {
      schemaVersion: 1,
      defaultEffect: "deny",
      relationships: loweredRelationships,
      permissions: loweredPermissions,
      operations: loweredOperations,
      visibilityPredicates,
    },
    authentication,
  });
  return parseIr({
    ...application,
    provider: createProviderIr(application),
  });
}

export function compileProject(source: string): CompiledProject {
  const parsed = syntaxDiagnostics(source);
  if (parsed.diagnostics.length > 0) {
    throw new CompileError(parsed.diagnostics);
  }
  const moduleNames = new Set<string>();
  const modulesByName = new Map(parsed.model.modules.map((module) => [module.name, module]));
  const moduleDiagnostics: CompileDiagnostic[] = [];
  for (const module of parsed.model.modules) {
    if (moduleNames.has(module.name)) moduleDiagnostics.push({ code: "DUPLICATE_MODULE", message: `Duplicate module: ${module.name}` });
    moduleNames.add(module.name);
  }
  const reachableModules = new Set<string>();
  const visitModule = (name: string) => {
    if (reachableModules.has(name)) return;
    if (!moduleNames.has(name)) {
      moduleDiagnostics.push({ code: "UNKNOWN_MODULE_IMPORT", message: `Unknown imported module: ${name}` });
      return;
    }
    reachableModules.add(name);
    for (const imported of modulesByName.get(name)?.imports ?? []) visitModule(imported.module);
  };
  for (const imported of parsed.model.imports) visitModule(imported.module);
  if (moduleDiagnostics.length > 0) throw new CompileError(moduleDiagnostics);

  const declarationsByName = new Map<string, Array<{ owner: string; declaration: Declaration }>>();
  for (const declaration of parsed.model.declarations) declarationsByName.set(declaration.name, [...(declarationsByName.get(declaration.name) ?? []), { owner: "app", declaration }]);
  for (const module of parsed.model.modules) for (const declaration of module.declarations) declarationsByName.set(declaration.name, [...(declarationsByName.get(declaration.name) ?? []), { owner: module.name, declaration }]);
  const collectReferences = (value: unknown, references: Set<string>, seen = new WeakSet<object>()): void => {
    if (!value || typeof value !== "object" || seen.has(value as object)) return;
    seen.add(value as object);
    if ("$refText" in value && typeof (value as { $refText?: unknown }).$refText === "string") {
      references.add((value as { $refText: string }).$refText);
      return;
    }
    for (const [key, child] of Object.entries(value)) if (!key.startsWith("$")) collectReferences(child, references, seen);
  };
  const collectCallableReferences = (value: unknown, references: Set<string>, seen = new WeakSet<object>()): void => {
    if (!value || typeof value !== "object" || seen.has(value as object)) return;
    seen.add(value as object);
    if (isCallExpression(value) && value.callee) {
      references.add(value.callee.$refText);
    }
    for (const [key, child] of Object.entries(value)) if (!key.startsWith("$")) collectCallableReferences(child, references, seen);
  };
  const validateImportsFor = (owner: string, declarations: Declaration[], imports: ReadonlySet<string>) => {
    for (const declaration of declarations) {
      const references = new Set<string>();
      collectReferences(declaration, references);
      for (const reference of references) {
        const candidates = declarationsByName.get(reference) ?? [];
        const local = candidates.filter((candidate) => candidate.owner === owner);
        if (local.length > 0) continue;
        const accessible = candidates.filter((candidate) => candidate.owner !== "app" && imports.has(candidate.owner));
        if (accessible.length > 1) {
          moduleDiagnostics.push({ code: "AMBIGUOUS_MODULE_REFERENCE", message: `${owner} declaration ${declaration.name} has an ambiguous reference to ${reference}` });
          continue;
        }
        if (accessible.length === 0 && candidates.length > 0) {
          moduleDiagnostics.push({ code: "UNIMPORTED_MODULE_REFERENCE", message: `${owner} declaration ${declaration.name} references ${reference} outside its module imports` });
        }
      }
      const callableReferences = new Set<string>();
      collectCallableReferences(declaration, callableReferences);
      for (const reference of callableReferences) {
        const candidates = (declarationsByName.get(reference) ?? []).filter((candidate) =>
          isFunctionDeclaration(candidate.declaration) || isPredicateDeclaration(candidate.declaration) || isExternFunctionDeclaration(candidate.declaration));
        const local = candidates.filter((candidate) => candidate.owner === owner);
        if (local.length > 0) continue;
        const accessible = candidates.filter((candidate) => candidate.owner !== "app" && imports.has(candidate.owner));
        if (accessible.length > 1) {
          moduleDiagnostics.push({ code: "AMBIGUOUS_MODULE_REFERENCE", message: `${owner} declaration ${declaration.name} has an ambiguous callable reference to ${reference}` });
        } else if (accessible.length === 0 && candidates.length > 0) {
          moduleDiagnostics.push({ code: "UNIMPORTED_MODULE_REFERENCE", message: `${owner} declaration ${declaration.name} calls ${reference} outside its module imports` });
        }
      }
    }
  };
  validateImportsFor("app", parsed.model.declarations, new Set(parsed.model.imports.map((item) => item.module)));
  for (const module of parsed.model.modules.filter((item) => reachableModules.has(item.name))) validateImportsFor(module.name, module.declarations, new Set(module.imports.map((item) => item.module)));
  if (moduleDiagnostics.length > 0) throw new CompileError(moduleDiagnostics);

  const reachable = parsed.model.modules.filter((item) => reachableModules.has(item.name));
  const moduleAliases = new Map<Declaration, string>();
  const originalNamesById = new Map<string, string>();
  const occupiedDeclarationNames = new Set(declarationsByName.keys());
  let moduleAliasIndex = 0;
  for (const module of reachable) {
    for (const declaration of module.declarations) {
      declaration.identity ??= `module.${slug(module.name)}.${slug(declaration.$type)}.${slug(declaration.name)}`;
      let alias: string;
      do {
        alias = `__slopmissle_internal_module_declaration_${moduleAliasIndex++}`;
      } while (occupiedDeclarationNames.has(alias));
      occupiedDeclarationNames.add(alias);
      moduleAliases.set(declaration, alias);
      originalNamesById.set(declaration.identity, declaration.name);
    }
  }
  const rewriteReferences = (value: unknown, owner: string, imports: ReadonlySet<string>, seen = new WeakSet<object>()): void => {
    if (!value || typeof value !== "object" || seen.has(value as object)) return;
    seen.add(value as object);
    if ("$refText" in value && typeof (value as { $refText?: unknown }).$refText === "string") {
      const reference = (value as { $refText: string }).$refText;
      const candidates = declarationsByName.get(reference) ?? [];
      const local = candidates.find((candidate) => candidate.owner === owner);
      const imported = candidates.filter((candidate) => candidate.owner !== "app" && imports.has(candidate.owner));
      const selected = local ?? (imported.length === 1 ? imported[0] : undefined);
      const alias = selected && moduleAliases.get(selected.declaration);
      if (alias) (value as { $refText: string }).$refText = alias;
      return;
    }
    for (const [key, child] of Object.entries(value)) if (!key.startsWith("$")) rewriteReferences(child, owner, imports, seen);
  };
  const appImports = new Set(parsed.model.imports.map((item) => item.module));
  for (const declaration of parsed.model.declarations) rewriteReferences(declaration, "app", appImports);
  for (const target of parsed.model.targets) rewriteReferences(target, "app", appImports);
  for (const module of reachable) {
    const imports = new Set(module.imports.map((item) => item.module));
    for (const declaration of module.declarations) rewriteReferences(declaration, module.name, imports);
  }
  for (const [declaration, alias] of moduleAliases) declaration.name = alias;
  for (const module of parsed.model.modules.filter((item) => reachableModules.has(item.name))) {
    for (const declaration of module.declarations) {
      parsed.model.declarations.push(declaration);
    }
  }
  const authenticationDeclarations = parsed.model.declarations.filter(
    isAuthenticationDeclaration,
  );
  if (authenticationDeclarations.length > 1) {
    throw new CompileError([{
      code: "MULTIPLE_AUTHENTICATION_DECLARATIONS",
      message: "An application may declare exactly one authentication boundary",
    }]);
  }
  for (const declaration of authenticationDeclarations) {
    for (const provider of declaration.providers) {
      if (
        isPasswordAuthenticationProviderDeclaration(provider) &&
        !["text", "email", "phone"].includes(provider.identifierInput)
      ) {
        throw new CompileError([{
          code: "INVALID_AUTHENTICATION_IDENTIFIER_INPUT",
          message: `Password provider ${provider.name} has unsupported identifier input ${provider.identifierInput}`,
        }]);
      }
    }
  }

  const styleDiagnostics: CompileDiagnostic[] = [];
  const styleProblem = (code: string, message: string, node: { $cstNode?: { range: { start: { line: number; character: number } } } | undefined }) => {
    const start = node.$cstNode?.range.start;
    styleDiagnostics.push({
      code,
      message,
      ...(start === undefined ? {} : { line: start.line + 1, column: start.character + 1 }),
    });
  };
  for (const declaration of parsed.model.declarations.filter(isDesignStyleDeclaration)) {
    const checkProperties = (properties: typeof declaration.declarations) => {
      for (const property of properties) {
        if (!(designStyleProperties as readonly string[]).includes(property.property)) styleProblem(
          "UNKNOWN_DESIGN_STYLE_PROPERTY",
          `Design style ${declaration.name} sets unknown property ${property.property}; expected one of ${designStyleProperties.join(", ")}`,
          property,
        );
      }
    };
    checkProperties(declaration.declarations);
    for (const state of declaration.states) {
      if (!(designStyleStates as readonly string[]).includes(state.state)) styleProblem(
        "UNKNOWN_DESIGN_STYLE_STATE",
        `Design style ${declaration.name} uses unknown state ${state.state}; expected one of ${designStyleStates.join(", ")}`,
        state,
      );
      checkProperties(state.declarations);
    }
    for (const breakpoint of declaration.breakpoints) checkProperties(breakpoint.declarations);
    for (const part of declaration.parts) {
      if (!(designStyleParts as readonly string[]).includes(part.part)) styleProblem(
        "UNKNOWN_DESIGN_STYLE_PART",
        `Design style ${declaration.name} styles unknown part ${part.part}; expected one of ${designStyleParts.join(", ")}`,
        part,
      );
      checkProperties(part.declarations);
    }
  }
  if (styleDiagnostics.length > 0) throw new CompileError(styleDiagnostics);

  const lowered = lower(parsed.model);
  const restoreModuleNames = (value: unknown, seen = new WeakSet<object>()): void => {
    if (!value || typeof value !== "object" || seen.has(value as object)) return;
    seen.add(value as object);
    const record = value as Record<string, unknown>;
    if (typeof record.id === "string" && typeof record.name === "string" && originalNamesById.has(record.id)) {
      record.name = originalNamesById.get(record.id)!;
    }
    for (const child of Object.values(value)) restoreModuleNames(child, seen);
  };
  restoreModuleNames(lowered);
  const ir = lowered;
  const diagnostics = analyze(ir);
  if (diagnostics.length > 0) throw new CompileError(diagnostics);
  // Every language the application declares must say everything the default
  // one does, so nobody is handed a half-translated screen.
  // `text` is the type of words written for a person; it has its own rules.
  const textDiagnostics = textTypeProblems(ir);
  if (textDiagnostics.length > 0) throw new CompileError(textDiagnostics);
  const translationDiagnostics = translationProblems(ir);
  if (translationDiagnostics.length > 0) throw new CompileError(translationDiagnostics);

  const { targets, diagnostics: targetDiagnostics } = buildTargetProfiles(parsed.model);
  if (targetDiagnostics.length > 0) throw new CompileError(targetDiagnostics);

  return { application: ir, targets };
}

export function compile(source: string): ApplicationIr {
  return compileProject(source).application;
}

export type {
  Declaration,
  DeploymentBinding,
  DeploymentDeclaration,
  DerivedStateDeclaration,
  BuildTarget,
  ActionDeclaration,
  CapabilityDeclaration,
  ComponentDeclaration,
  EffectDeclaration,
  EntityDeclaration,
  EventBinding,
  EventDeclaration,
  EventField,
  FieldDeclaration,
  FunctionDeclaration,
  ExternDeclaration,
  ExternFunctionDeclaration,
  ExternHandlerDeclaration,
  ExternParameter,
  Model,
  IdentityClaim,
  IdentityDeclaration,
  InvariantDeclaration,
  IntegrationDeclaration,
  JobDeclaration,
  JobIntegrationCall,
  LayoutDeclaration,
  LayoutPlacement,
  LocalStateDeclaration,
  LocalStateField,
  MutationAssignment,
  MutationDeclaration,
  MutationInput,
  MutationEmission,
  NavigationDeclaration,
  QueryDeclaration,
  RelationDeclaration,
  PolicyDeclaration,
  PersistenceDeclaration,
  RoleDeclaration,
  RouteDeclaration,
  SessionStateDeclaration,
  ServerStateDeclaration,
  SubscriptionDeclaration,
  TransactionDeclaration,
  TypeDeclaration,
  TypeExpression,
  PrimitiveType,
  NamedType,
  OptionalType,
  ListType,
  ReferenceType,
  ObjectType,
  ObjectTypeField,
  UnionType,
  ViewDataDeclaration,
  ViewDeclaration,
  WorkflowDeclaration,
} from "./generated/ast.js";

export * from "./workspace-model.js";
export * from "./semantic-edits.js";
