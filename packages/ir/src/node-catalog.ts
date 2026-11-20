import type { NodeKind } from "./index.js";

/** A semantic family used to navigate the complete canonical node vocabulary. */
export type CanonicalNodeFamily =
  | "structural"
  | "domain"
  | "data"
  | "behavior"
  | "interface"
  | "state"
  | "security"
  | "retrieval"
  | "runtime"
  | "operations"
  | "deployment"
  | "agents"
  | "orchestration"
  | "evolution"
  | "collaboration"
  | "verification"
  | "observability"
  | "governance";

/** The architectural job a node performs in the canonical graph. */
export type CanonicalNodeRole =
  | "structural"
  | "portable-intent"
  | "resource-requirement"
  | "operational-policy"
  | "deployment-binding"
  | "verification"
  | "observability"
  | "governance";

/** Whether the node's meaning can be carried independently of a deployment target. */
export type CanonicalNodePortability =
  | "portable"
  | "environment-dependent"
  | "deployment-specific";

/**
 * Support is deliberately staged. In particular, `supported` at one stage does
 * not imply support at any later stage.
 *
 * `not-claimed` is intentionally different from `unsupported`: the catalog is
 * not promising that every target or runtime consumes the node.
 */
export type CanonicalNodeSupportLevel =
  | "supported"
  | "partial"
  | "not-applicable"
  | "not-claimed";

export interface CanonicalNodeSupport {
  readonly schema: CanonicalNodeSupportLevel;
  readonly lowering: CanonicalNodeSupportLevel;
  readonly analysis: CanonicalNodeSupportLevel;
  readonly targetLowering: CanonicalNodeSupportLevel;
  readonly runtimeExecution: CanonicalNodeSupportLevel;
}

export interface CanonicalNodeMetadata {
  readonly family: CanonicalNodeFamily;
  readonly role: CanonicalNodeRole;
  readonly portability: CanonicalNodePortability;
  readonly support: CanonicalNodeSupport;
}

const structuralSupport = {
  schema: "supported",
  lowering: "supported",
  analysis: "supported",
  targetLowering: "partial",
  runtimeExecution: "not-applicable",
} as const satisfies CanonicalNodeSupport;

const executableIntentSupport = {
  schema: "supported",
  lowering: "supported",
  analysis: "supported",
  targetLowering: "partial",
  runtimeExecution: "partial",
} as const satisfies CanonicalNodeSupport;

const declarativeIntentSupport = {
  schema: "supported",
  lowering: "supported",
  analysis: "supported",
  targetLowering: "partial",
  runtimeExecution: "not-claimed",
} as const satisfies CanonicalNodeSupport;

const operationalSupport = {
  schema: "supported",
  lowering: "supported",
  analysis: "supported",
  targetLowering: "partial",
  runtimeExecution: "partial",
} as const satisfies CanonicalNodeSupport;

const deploymentSupport = {
  schema: "supported",
  lowering: "supported",
  analysis: "supported",
  targetLowering: "partial",
  runtimeExecution: "partial",
} as const satisfies CanonicalNodeSupport;

const advancedSupport = {
  schema: "supported",
  lowering: "supported",
  analysis: "partial",
  targetLowering: "not-claimed",
  runtimeExecution: "not-claimed",
} as const satisfies CanonicalNodeSupport;

const metadataSupport = {
  schema: "supported",
  lowering: "supported",
  analysis: "partial",
  targetLowering: "not-applicable",
  runtimeExecution: "not-applicable",
} as const satisfies CanonicalNodeSupport;

/**
 * Exhaustive metadata for the actual canonical `Node` union.
 *
 * This is broader than `applicationIrVocabulary`, which remains the original
 * seven-layer core vocabulary. Adding a new node schema must add an entry here
 * before TypeScript will accept the IR package.
 */
export const canonicalNodeCatalog = {
  application: { family: "structural", role: "structural", portability: "portable", support: structuralSupport },
  field: { family: "structural", role: "structural", portability: "portable", support: structuralSupport },

  type: { family: "domain", role: "portable-intent", portability: "portable", support: declarativeIntentSupport },
  function: { family: "domain", role: "portable-intent", portability: "portable", support: executableIntentSupport },
  entity: { family: "domain", role: "portable-intent", portability: "portable", support: declarativeIntentSupport },
  relation: { family: "domain", role: "portable-intent", portability: "portable", support: declarativeIntentSupport },
  invariant: { family: "domain", role: "portable-intent", portability: "portable", support: declarativeIntentSupport },

  query: { family: "data", role: "portable-intent", portability: "portable", support: executableIntentSupport },
  mutation: { family: "data", role: "portable-intent", portability: "portable", support: executableIntentSupport },
  transaction: { family: "data", role: "portable-intent", portability: "portable", support: executableIntentSupport },
  subscription: { family: "data", role: "portable-intent", portability: "portable", support: executableIntentSupport },

  action: { family: "behavior", role: "portable-intent", portability: "portable", support: executableIntentSupport },
  event: { family: "behavior", role: "portable-intent", portability: "portable", support: executableIntentSupport },
  effect: { family: "behavior", role: "portable-intent", portability: "portable", support: executableIntentSupport },
  workflow: { family: "behavior", role: "portable-intent", portability: "portable", support: executableIntentSupport },

  component: { family: "interface", role: "portable-intent", portability: "portable", support: declarativeIntentSupport },
  layout: { family: "interface", role: "portable-intent", portability: "portable", support: declarativeIntentSupport },
  view: { family: "interface", role: "portable-intent", portability: "portable", support: declarativeIntentSupport },
  navigation: { family: "interface", role: "portable-intent", portability: "portable", support: declarativeIntentSupport },
  designToken: { family: "interface", role: "portable-intent", portability: "portable", support: declarativeIntentSupport },
  designAsset: { family: "interface", role: "portable-intent", portability: "portable", support: declarativeIntentSupport },
  designSystem: { family: "interface", role: "portable-intent", portability: "portable", support: declarativeIntentSupport },
  designStyle: { family: "interface", role: "portable-intent", portability: "portable", support: declarativeIntentSupport },

  localState: { family: "state", role: "portable-intent", portability: "portable", support: executableIntentSupport },
  sessionState: { family: "state", role: "portable-intent", portability: "portable", support: executableIntentSupport },
  derivedState: { family: "state", role: "portable-intent", portability: "portable", support: executableIntentSupport },
  serverState: { family: "state", role: "portable-intent", portability: "portable", support: executableIntentSupport },

  identity: { family: "security", role: "portable-intent", portability: "portable", support: executableIntentSupport },
  role: { family: "security", role: "portable-intent", portability: "portable", support: executableIntentSupport },
  policy: { family: "security", role: "portable-intent", portability: "portable", support: executableIntentSupport },
  capability: { family: "security", role: "portable-intent", portability: "portable", support: executableIntentSupport },

  searchIndex: { family: "retrieval", role: "resource-requirement", portability: "portable", support: operationalSupport },
  vectorIndex: { family: "retrieval", role: "resource-requirement", portability: "portable", support: operationalSupport },
  embeddingProvider: { family: "retrieval", role: "deployment-binding", portability: "deployment-specific", support: deploymentSupport },

  persistence: { family: "runtime", role: "resource-requirement", portability: "portable", support: operationalSupport },
  integration: { family: "runtime", role: "resource-requirement", portability: "environment-dependent", support: operationalSupport },
  externHandler: { family: "runtime", role: "resource-requirement", portability: "environment-dependent", support: operationalSupport },
  externFunction: { family: "runtime", role: "resource-requirement", portability: "environment-dependent", support: operationalSupport },
  blobStore: { family: "runtime", role: "resource-requirement", portability: "portable", support: operationalSupport },
  queryCache: { family: "runtime", role: "resource-requirement", portability: "portable", support: operationalSupport },
  keyValueStore: { family: "runtime", role: "resource-requirement", portability: "portable", support: operationalSupport },
  asset: { family: "runtime", role: "portable-intent", portability: "portable", support: operationalSupport },

  job: { family: "operations", role: "portable-intent", portability: "portable", support: operationalSupport },
  schedule: { family: "operations", role: "operational-policy", portability: "portable", support: operationalSupport },
  configuration: { family: "operations", role: "operational-policy", portability: "environment-dependent", support: operationalSupport },
  featureFlag: { family: "operations", role: "operational-policy", portability: "environment-dependent", support: operationalSupport },
  outbox: { family: "operations", role: "operational-policy", portability: "portable", support: operationalSupport },
  localization: { family: "interface", role: "portable-intent", portability: "portable", support: declarativeIntentSupport },
  translation: { family: "interface", role: "portable-intent", portability: "portable", support: declarativeIntentSupport },
  mcpServer: { family: "operations", role: "operational-policy", portability: "portable", support: operationalSupport },
  rateLimit: { family: "operations", role: "operational-policy", portability: "portable", support: operationalSupport },
  idempotencyPolicy: { family: "operations", role: "operational-policy", portability: "portable", support: operationalSupport },
  webhook: { family: "operations", role: "operational-policy", portability: "environment-dependent", support: operationalSupport },
  audit: { family: "operations", role: "operational-policy", portability: "portable", support: operationalSupport },

  deployment: { family: "deployment", role: "deployment-binding", portability: "deployment-specific", support: deploymentSupport },
  blobAdapter: { family: "deployment", role: "deployment-binding", portability: "deployment-specific", support: deploymentSupport },
  cacheAdapter: { family: "deployment", role: "deployment-binding", portability: "deployment-specific", support: deploymentSupport },
  keyValueAdapter: { family: "deployment", role: "deployment-binding", portability: "deployment-specific", support: deploymentSupport },
  schedulerAdapter: { family: "deployment", role: "deployment-binding", portability: "deployment-specific", support: deploymentSupport },
  searchAdapter: { family: "deployment", role: "deployment-binding", portability: "deployment-specific", support: deploymentSupport },
  vectorAdapter: { family: "deployment", role: "deployment-binding", portability: "deployment-specific", support: deploymentSupport },

  agent: { family: "agents", role: "portable-intent", portability: "portable", support: advancedSupport },
  handoff: { family: "agents", role: "portable-intent", portability: "portable", support: advancedSupport },

  process: { family: "orchestration", role: "portable-intent", portability: "portable", support: operationalSupport },
  consistency: { family: "orchestration", role: "operational-policy", portability: "portable", support: advancedSupport },
  saga: { family: "orchestration", role: "portable-intent", portability: "portable", support: advancedSupport },

  migration: { family: "evolution", role: "operational-policy", portability: "portable", support: advancedSupport },
  deprecation: { family: "evolution", role: "operational-policy", portability: "portable", support: metadataSupport },
  sync: { family: "collaboration", role: "operational-policy", portability: "portable", support: advancedSupport },
  collaboration: { family: "collaboration", role: "portable-intent", portability: "portable", support: advancedSupport },

  spec: { family: "verification", role: "verification", portability: "portable", support: metadataSupport },
  semanticTest: { family: "verification", role: "verification", portability: "portable", support: metadataSupport },
  property: { family: "verification", role: "verification", portability: "portable", support: metadataSupport },

  observe: { family: "observability", role: "observability", portability: "portable", support: metadataSupport },
  performanceBudget: { family: "observability", role: "observability", portability: "portable", support: metadataSupport },

  classification: { family: "governance", role: "governance", portability: "portable", support: metadataSupport },
  consent: { family: "governance", role: "governance", portability: "portable", support: metadataSupport },
} as const satisfies Record<NodeKind, CanonicalNodeMetadata>;

