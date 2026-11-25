grammar Slopmissle

interface Model {
    name: string
    identity?: string
    declarations: Declaration[]
    imports: ImportDeclaration[]
    modules: ModuleDeclaration[]
    targets: BuildTarget[]
}

interface ImportDeclaration { module: string }
interface ModuleDeclaration {
    name: string
    imports: ImportDeclaration[]
    declarations: Declaration[]
}

interface BuildTarget {
    name: string
    persistence: @PersistenceDeclaration
    dialect: string
    deployment?: @DeploymentDeclaration
    renderer?: string
    host?: string
    template?: string
    designSystem?: @DesignSystemDeclaration
}

type Declaration = LocalizationDeclaration | TranslationDeclaration | McpServerDeclaration | FeatureFlagDeclaration | OutboxDeclaration | ConfigurationDeclaration | TypeDeclaration | TraitDeclaration | EntityDeclaration | RelationDeclaration | InvariantDeclaration | QueryDeclaration | QueryCacheDeclaration | MutationDeclaration | TransactionDeclaration | SubscriptionDeclaration | ActionDeclaration | EventDeclaration | EffectDeclaration | WorkflowDeclaration | ScheduleDeclaration | JobDeclaration | FunctionDeclaration | PredicateDeclaration | ExternFunctionDeclaration | ExternHandlerDeclaration | IntegrationDeclaration | WebhookDeclaration | AuditDeclaration | SearchIndexDeclaration | SearchAdapterDeclaration | VectorIndexDeclaration | EmbeddingProviderDeclaration | VectorAdapterDeclaration | DeploymentDeclaration | AssetDeclaration | BlobStoreDeclaration | BlobAdapterDeclaration | CacheAdapterDeclaration | KeyValueStoreDeclaration | KeyValueAdapterDeclaration | SchedulerAdapterDeclaration | RateLimitDeclaration | IdempotencyPolicyDeclaration | ComponentDeclaration | ViewDeclaration | LayoutDeclaration | NavigationDeclaration | DesignTokenDeclaration | DesignAssetDeclaration | DesignSystemDeclaration | DesignStyleDeclaration | LocalStateDeclaration | DerivedStateDeclaration | SessionStateDeclaration | ServerStateDeclaration | IdentityDeclaration | RoleDeclaration | CapabilityDeclaration | PolicyDeclaration | AuthenticationDeclaration | AuthorizationRelationshipDeclaration | PermissionDeclaration | AuthorizationOperationDeclaration | PersistenceDeclaration | AgentDeclaration | HandoffDeclaration | ProcessDeclaration | ConsistencyDeclaration | SagaDeclaration | MigrationDeclaration | DeprecationDeclaration | SyncDeclaration | CollaborationDeclaration | SpecDeclaration | SemanticTestDeclaration | PropertyDeclaration | ObserveDeclaration | PerformanceBudgetDeclaration | ClassificationDeclaration | ConsentDeclaration;

interface ConfigurationDeclaration {
    name: string
    identity?: string
    valueKind: string
    secret: boolean
    environmentKey?: string
    defaultString?: string
    defaultInteger?: number
    defaultBoolean?: string
    defaultDuration?: DurationLiteral
    environmentScopes: string[]
}

interface FeatureFlagDeclaration {
    name: string
    identity?: string
    valueKind: string
    defaultString?: string
    defaultInteger?: number
    defaultBoolean?: string
    rolloutPercentage: number
    targeting: string
    unavailable: string
    overrides: FeatureEnvironmentOverride[]
}
interface FeatureEnvironmentOverride {
    environment: string
    stringValue?: string
    integerValue?: number
    booleanValue?: string
}

interface OutboxDeclaration {
    name: string
    identity?: string
    persistence: @PersistenceDeclaration
    retries: number
    backoff: string
}

type RuntimeInvocationTarget = QueryDeclaration | ActionDeclaration | JobDeclaration;
type AgentToolDeclaration = QueryDeclaration | MutationDeclaration | ActionDeclaration | JobDeclaration | IntegrationDeclaration | FunctionDeclaration | ExternFunctionDeclaration | ExternHandlerDeclaration;
type DurableOperationDeclaration = MutationDeclaration | ActionDeclaration | JobDeclaration | ExternHandlerDeclaration;

type TypeExpression = PrimitiveType | LiteralType | NamedType | OptionalType | ListType | ReferenceType | ObjectType | UnionType;

interface TypeDeclaration {
    name: string
    identity?: string
    value: TypeExpression
}

interface PrimitiveType {
    primitive: string
}

type LiteralType = StringLiteralType | IntegerLiteralType | DecimalLiteralType | BooleanLiteralType | NullLiteralType;

interface StringLiteralType { value: string }
interface IntegerLiteralType { value: number }
interface DecimalLiteralType { value: number }
interface BooleanLiteralType { value: boolean }
interface NullLiteralType { kind: string }

interface NamedType {
    target: @TypeDeclaration
}

interface OptionalType {
    value: TypeExpression
}

interface ListType {
    item: TypeExpression
}

interface ReferenceType {
    entity: @EntityDeclaration
}

interface ObjectType {
    fields: ObjectTypeField[]
}

interface ObjectTypeField {
    name: string
    valueType: TypeExpression
}

interface UnionType {
    members: TypeExpression[]
}

type ViewDataDeclaration = QueryDeclaration | ServerStateDeclaration;
type AuthorizableDeclaration = MutationDeclaration | QueryDeclaration;

interface EntityDeclaration {
    name: string
    identity?: string
    fields: FieldDeclaration[]
    traits: @TraitDeclaration[]
}

interface TraitDeclaration { name: string identity?: string fields: FieldDeclaration[] }

interface FieldDeclaration {
    name: string
    identity?: string
    valueType: TypeExpression
    required: boolean
}

interface RelationDeclaration {
    name: string
    identity?: string
    source: @EntityDeclaration
    target: @EntityDeclaration
    property: string
    inverse?: string
    cardinality?: string
    joinEntity?: @EntityDeclaration
    required: boolean
}

interface InvariantDeclaration {
    name: string
    identity?: string
    entity: @EntityDeclaration
    field?: string
    operator?: string
    value?: number
    condition?: Expression
    message: string
}

interface QueryDeclaration {
    name: string
    isPublic: boolean
    identity?: string
    parameters: QueryParameter[]
    result?: QueryResult
    entity: @EntityDeclaration
    sourceAlias?: string
    traversals: QueryTraversal[]
    predicate?: Expression
    orderings: QueryOrdering[]
    limit?: Expression
    offset?: Expression
    groups: Expression[]
    selections: QuerySelection[]
    fields: string[]
    capabilities: @CapabilityDeclaration[]
    mcp?: McpExposure
}

// Marks a query or an action as a tool an AI client may call over MCP.
interface McpExposure {
    toolName?: string
    title?: string
    description?: string
    readOnly?: string
    destructive?: string
    idempotent?: string
    capabilities: @CapabilityDeclaration[]
}

interface McpServerDeclaration {
    name: string
    identity?: string
    title?: string
    instructions?: string
}

interface QueryParameter {
    name: string
    valueType: TypeExpression
    defaultValue?: QueryLiteral
}

interface QueryResult {
    cardinality: string
    valueType: TypeExpression
}

interface QueryTraversal {
    path: PathExpression
    alias: string
    optional: boolean
}

interface QueryOrdering {
    expression: Expression
    direction: string
}

interface QuerySelection {
    name: string
    expression: Expression
}

type Expression = BinaryExpression | UnaryExpression | AggregateExpression | CallExpression | ConditionalExpression | ObjectExpression | ListExpression | QueryLiteral | PathExpression;
type CallableDeclaration = FunctionDeclaration | PredicateDeclaration | ExternFunctionDeclaration;

interface BinaryExpression {
    left: Expression
    operator: string
    right: Expression
}

interface UnaryExpression {
    operator: string
    operand: Expression
}

interface AggregateExpression {
    function: string
    operand: Expression
}

interface CallExpression {
    callee?: @CallableDeclaration
    builtin?: string
    actionStateAction?: @ActionDeclaration
    actionStateMember?: string
    arguments: Expression[]
}

interface ConditionalExpression {
    condition: Expression
    whenTrue: Expression
    whenFalse: Expression
}

interface ObjectExpression {
    fields: ExpressionField[]
}

interface ExpressionField {
    name: string
    value: Expression
}

interface ListExpression {
    items: Expression[]
}

type QueryLiteral = StringQueryLiteral | IntegerQueryLiteral | DecimalQueryLiteral | BooleanQueryLiteral | NullLiteral;

interface StringQueryLiteral { value: string }
interface IntegerQueryLiteral { value: number }
interface DecimalQueryLiteral { value: number }
interface BooleanQueryLiteral { value: boolean }
interface NullLiteral { kind: string }

interface MutationDeclaration {
    name: string
    isPublic: boolean
    identity?: string
    parameters: MutationParameter[]
    resultType?: TypeExpression
    transactional: boolean
    statements: MutationStatement[]
    entity?: @EntityDeclaration
    keyInput?: string
    inputs: MutationInput[]
    assignments: MutationAssignment[]
    capabilities: @CapabilityDeclaration[]
    emissions: MutationEmission[]
}

interface MutationParameter {
    name: string
    valueType: TypeExpression
}

type MutationStatement = LetStatement | IfStatement | QueryMutationStatement | CreateStatement | UpdateStatement | DeleteStatement | AssertStatement | InvokeStatement | EmitStatement | ReturnStatement;
type LetValue = QueryMutationStatement | CreateStatement | InvokeStatement | Expression;

interface LetStatement {
    name: string
    value: LetValue
}

interface IfStatement {
    condition: Expression
    then: MutationStatement[]
    otherwise: MutationStatement[]
}

interface QueryMutationStatement {
    query: @QueryDeclaration
    arguments: Expression[]
}

interface CreateStatement {
    entity: @EntityDeclaration
    fields: ExpressionField[]
}

interface UpdateStatement {
    entity: @EntityDeclaration
    key: Expression
    fields: ExpressionField[]
}

interface DeleteStatement {
    entity: @EntityDeclaration
    key: Expression
}

interface AssertStatement {
    condition: Expression
    message: string
}

interface InvokeStatement {
    integration: @IntegrationDeclaration
    operation: string
    arguments: ExpressionField[]
}

interface EmitStatement {
    event: @EventDeclaration
    fields: ExpressionField[]
}

interface ReturnStatement {
    value: Expression
}

interface MutationInput {
    name: string
    valueType: TypeExpression
    required: boolean
}

interface MutationAssignment {
    field: string
    input: string
}

interface MutationEmission {
    event: @EventDeclaration
    bindings: EventBinding[]
}

interface EventBinding {
    field: string
    input: string
}

interface TransactionDeclaration {
    name: string
    identity?: string
    persistence: @PersistenceDeclaration
    mutations: @MutationDeclaration[]
}

interface SubscriptionDeclaration {
    name: string
    identity?: string
    event: @EventDeclaration
}

interface ServerStateDeclaration {
    name: string
    identity?: string
    query: @QueryDeclaration
    subscriptions: @SubscriptionDeclaration[]
}

interface LocalStateDeclaration {
    name: string
    identity?: string
    owner: @ComponentDeclaration
    fields: LocalStateField[]
}

interface LocalStateField {
    name: string
    valueType: TypeExpression
}

interface DerivedStateDeclaration {
    name: string
    identity?: string
    source: @LocalStateDeclaration
    field?: string
    operator?: string
    expression?: Expression
    consumers: @ComponentDeclaration[]
}

interface SessionStateDeclaration {
    name: string
    identity?: string
    principal: @IdentityDeclaration
    roles: @RoleDeclaration[]
}

interface PersistenceDeclaration {
    name: string
    identity?: string
    entities: @EntityDeclaration[]
}

interface ActionDeclaration {
    name: string
    identity?: string
    mutation: @MutationDeclaration
    mcp?: McpExposure
    optimisticState?: @ServerStateDeclaration
    optimisticItemField?: string
    optimisticInput?: string
}

interface EventDeclaration {
    name: string
    identity?: string
    fields: EventField[]
}

interface EventField {
    name: string
    valueType: TypeExpression
    required: boolean
}

interface EffectDeclaration {
    name: string
    identity?: string
    event: @EventDeclaration
    handler?: @ExternHandlerDeclaration
    legacyHandler?: string
}

interface WorkflowDeclaration {
    name: string
    identity?: string
    event?: @EventDeclaration
    jobs: @JobDeclaration[]
    failurePolicy: string
}

interface ScheduleDeclaration {
    name: string
    identity?: string
    timing: string
    expression?: string
    interval?: DurationLiteral
    options: ScheduleOption[]
    workflow: @WorkflowDeclaration
}

type ScheduleOption = ScheduleTimezoneOption | ScheduleMissedRunsOption | ScheduleOverlapOption;
interface ScheduleTimezoneOption { timezone: string }
interface ScheduleMissedRunsOption { missedRuns: string }
interface ScheduleOverlapOption { overlap: string }

interface DurationLiteral {
    value: number
    unit: string
}

interface JobDeclaration {
    name: string
    identity?: string
    handler?: @ExternHandlerDeclaration
    legacyHandler?: string
    retries: number
    backoff: string
    calls: JobIntegrationCall[]
}

type ExternDeclaration = ExternFunctionDeclaration | ExternHandlerDeclaration;

interface FunctionDeclaration {
    name: string
    identity?: string
    parameters: ExternParameter[]
    resultType: TypeExpression
    body: Expression
}

interface PredicateDeclaration {
    name: string
    identity?: string
    parameters: ExternParameter[]
    body: Expression
}

interface ExternFunctionDeclaration {
    name: string
    identity?: string
    parameters: ExternParameter[]
    resultType: TypeExpression
    purity: string
    determinism: string
}

interface ExternHandlerDeclaration {
    name: string
    identity?: string
    parameters: ExternParameter[]
    resultType: TypeExpression
}

interface ExternParameter { name: string valueType: TypeExpression }

interface IntegrationOperation {
    name: string
    parameters: ExternParameter[]
    resultType?: TypeExpression
}

interface JobIntegrationCall {
    integration: @IntegrationDeclaration
    operation: string
    arguments: ExpressionField[]
}

interface IntegrationDeclaration {
    name: string
    identity?: string
    operations: IntegrationOperation[]
}

interface WebhookDeclaration {
    name: string
    identity?: string
    direction: string
    events: @EventDeclaration[]
    signing: string
    secretConfigurationKeys: string[]
    endpointConfigurationKey?: string
    retries?: number
    backoff?: string
    timeoutDuration?: number
    timeoutUnit?: string
    deadLetter?: string
    replayWindowDuration?: number
    replayWindowUnit?: string
    replayStore?: @KeyValueStoreDeclaration
    replayNamespace?: string
}

interface AuditDeclaration {
    name: string
    identity?: string
    mutations: @MutationDeclaration[]
    actor: string
    subjectInput: string
    retentionDuration: number
    retentionUnit: string
    redactInputs: string[]
    captures: string[]
    unavailable: string
}

interface SearchIndexDeclaration {
    name: string
    identity?: string
    source: @EntityDeclaration
    documentId: string
    fields: SearchIndexField[]
    refreshEvents: @EventDeclaration[]
    consistency: string
}

interface SearchIndexField {
    field: string
    capabilities: string[]
}

interface SearchAdapterDeclaration {
    name: string
    identity?: string
    index: @SearchIndexDeclaration
    protocol: string
    urlConfigurationKey: string
    indexPrefix: string
    authentication: string
    usernameConfigurationKey?: string
    passwordConfigurationKey?: string
}

interface VectorIndexDeclaration {
    name: string
    identity?: string
    source: @EntityDeclaration
    documentId: string
    inputFields: string[]
    dimensions: number
    metric: string
    metadataFields: string[]
    refreshEvents: @EventDeclaration[]
    consistency: string
}

interface EmbeddingProviderDeclaration {
    name: string
    identity?: string
    index: @VectorIndexDeclaration
    protocol: string
    model: string
    dimensions: number
    urlConfigurationKey?: string
    authentication: string
    apiKeyConfigurationKey?: string
}

interface VectorAdapterDeclaration {
    name: string
    identity?: string
    index: @VectorIndexDeclaration
    protocol: string
    urlConfigurationKey: string
    namespace: string
    authentication: string
    apiKeyConfigurationKey?: string
}

interface DeploymentDeclaration {
    name: string
    identity?: string
    environment: string
    bindings: DeploymentBinding[]
    blobBindings: DeploymentBlobBinding[]
    cacheBindings: DeploymentCacheBinding[]
    keyValueBindings: DeploymentKeyValueBinding[]
    schedulerBindings: DeploymentSchedulerBinding[]
    searchBindings: DeploymentSearchBinding[]
    embeddingBindings: DeploymentEmbeddingBinding[]
    vectorBindings: DeploymentVectorBinding[]
}

interface DeploymentSchedulerBinding { adapter: @SchedulerAdapterDeclaration }
interface DeploymentSearchBinding { adapter: @SearchAdapterDeclaration }
interface DeploymentEmbeddingBinding { provider: @EmbeddingProviderDeclaration }
interface DeploymentVectorBinding { adapter: @VectorAdapterDeclaration }

interface DeploymentKeyValueBinding { adapter: @KeyValueAdapterDeclaration }

interface DeploymentCacheBinding {
    adapter: @CacheAdapterDeclaration
}

interface DeploymentBlobBinding {
    adapter: @BlobAdapterDeclaration
}

interface DeploymentBinding {
    integration: @IntegrationDeclaration
    configurationKey: string
}

interface AssetDeclaration {
    name: string
    identity?: string
    content: string
    mediaTypes: string[]
    maximumSize: number
    maximumSizeUnit: string
    access: string
    ownership: string
    scan: string
    retention: string
    retentionDuration?: number
    retentionUnit?: string
}

interface BlobStoreDeclaration {
    name: string
    identity?: string
    assets: @AssetDeclaration[]
    encryption: string
    versioning: string
    transfer: string
}

interface BlobAdapterDeclaration {
    name: string
    identity?: string
    store: @BlobStoreDeclaration
    protocol: string
    endpointConfigurationKey?: string
    regionConfigurationKey?: string
    bucketConfigurationKey?: string
    accessKeyConfigurationKey?: string
    secretKeyConfigurationKey?: string
    pathStyle?: string
    /** For `protocol filesystem`: the configuration key naming the directory. */
    directoryConfigurationKey?: string
}

interface QueryCacheDeclaration {
    name: string
    identity?: string
    query: @QueryDeclaration
    keyFields: string[]
    keyNone: boolean
    ttlDuration: number
    ttlUnit: string
    staleDuration?: number
    staleUnit?: string
    invalidationEvents: @EventDeclaration[]
    stampede: string
}

interface CacheAdapterDeclaration {
    name: string
    identity?: string
    cache: @QueryCacheDeclaration
    protocol: string
    urlConfigurationKey: string
    namespace: string
}

interface KeyValueStoreDeclaration {
    name: string
    identity?: string
    namespaces: string[]
    durability: string
}

interface KeyValueAdapterDeclaration {
    name: string
    identity?: string
    store: @KeyValueStoreDeclaration
    protocol: string
    urlConfigurationKey: string
    prefix: string
}

interface SchedulerAdapterDeclaration {
    name: string
    identity?: string
    protocol: string
    connectionConfigurationKey: string
    options: SchedulerAdapterOption[]
}

type SchedulerAdapterOption = SchedulerPollIntervalOption | SchedulerLeaseOption | SchedulerBatchSizeOption;
interface SchedulerPollIntervalOption { duration: DurationLiteral }
interface SchedulerLeaseOption { duration: DurationLiteral }
interface SchedulerBatchSizeOption { batchSize: number }

interface RateLimitDeclaration {
    name: string
    identity?: string
    target: @RuntimeInvocationTarget
    store: @KeyValueStoreDeclaration
    namespace: string
    key: string
    permits: number
    windowDuration: number
    windowUnit: string
    burst?: number
    unavailable: string
}

interface IdempotencyPolicyDeclaration {
    name: string
    identity?: string
    target: @RuntimeInvocationTarget
    store: @KeyValueStoreDeclaration
    namespace: string
    requirement: string
    retentionDuration: number
    retentionUnit: string
}

interface DesignTokenDeclaration {
    name: string
    identity?: string
    role: string
    category: string
    values: DesignTokenValue[]
}

interface DesignTokenValue {
    mode: string
    stringValue?: string
    numberValue?: number
}

interface DesignAssetDeclaration {
    name: string
    identity?: string
    assetKind: string
    source: string
    alt: string
}

interface DesignSystemDeclaration {
    name: string
    identity?: string
    template: string
    assets: @DesignAssetDeclaration[]
    tokens: @DesignTokenDeclaration[]
    modes: string[]
    defaultMode: string
}

interface DesignStyleDeclaration {
    name: string
    identity?: string
    base?: @DesignStyleDeclaration
    variant?: string
    declarations: DesignStyleProperty[]
    states: DesignStyleState[]
    breakpoints: DesignStyleBreakpoint[]
    parts: DesignStylePart[]
}

interface DesignStylePart {
    part: string
    declarations: DesignStyleProperty[]
}

interface DesignStyleProperty {
    property: string
    token?: @DesignTokenDeclaration
    stringValue?: string
    numberValue?: number
}

interface DesignStyleState {
    state: string
    declarations: DesignStyleProperty[]
}

interface DesignStyleBreakpoint {
    token: @DesignTokenDeclaration
    declarations: DesignStyleProperty[]
}

interface ComponentDeclaration {
    name: string
    identity?: string
    props: ComponentProp[]
    slots: string[]
    variants: string[]
    emittedEvents: @EventDeclaration[]
    renderTree: RenderNode[]
}

interface ComponentProp {
    name: string
    valueType: TypeExpression
}

type RenderNode = StackRenderNode | GridRenderNode | SplitRenderNode | OverlayRenderNode | ScrollRenderNode | SlotRenderNode | ComponentInstance | ConditionalRenderNode | RepeatRenderNode | GestureRenderNode | TextRenderNode | AssetRenderNode | ImageRenderNode | FormRenderNode | ButtonRenderNode | InputRenderNode;
interface GestureRenderNode {
    identity?: string
    gesture: string
    assignments: GestureAssignment[]
    threshold?: number
    spring?: @DesignTokenDeclaration
    duration?: @DesignTokenDeclaration
    follow: string[]
    releases: GestureRelease[]
    children: RenderNode[]
}
interface GestureAssignment { state: @LocalStateDeclaration field: string source: string }
interface GestureRelease { source: string operator: string threshold: number handler: DispatchHandler }

interface StackRenderNode {
    identity?: string
    direction: string
    gap?: number
    padding?: number
    alignment?: string
    appearance?: RenderAppearance
    children: RenderNode[]
}

interface GridRenderNode {
    identity?: string
    columns: number
    gap?: number
    responsiveColumns: ResponsiveColumns[]
    children: RenderNode[]
}

interface ResponsiveColumns {
    breakpoint: string
    columns: number
}

interface SplitRenderNode {
    identity?: string
    ratio?: number
    children: RenderNode[]
}

interface OverlayRenderNode {
    identity?: string
    children: RenderNode[]
}

interface ScrollRenderNode {
    identity?: string
    axis: string
    children: RenderNode[]
}

interface SlotRenderNode {
    identity?: string
    name: string
    fallback: RenderNode[]
}

interface ComponentInstance {
    identity?: string
    component: @ComponentDeclaration
    name: string
    bindings: ComponentBinding[]
    slotFills: SlotFill[]
    children: RenderNode[]
    variants: string[]
}

interface ComponentBinding {
    prop: string
    value: Expression
}

interface SlotFill {
    slot: string
    children: RenderNode[]
}

interface ConditionalRenderNode {
    identity?: string
    condition: Expression
    children: RenderNode[]
    alternate: RenderNode[]
}

interface RepeatRenderNode {
    identity?: string
    item: string
    collection: Expression
    children: RenderNode[]
    loading: RenderNode[]
    empty: RenderNode[]
    error: RenderNode[]
    retryLabel?: string
}

interface TextRenderNode {
    identity?: string
    value: Expression
    appearance?: RenderAppearance
    format?: string
    currency?: string
    locale?: string
}

interface AssetRenderNode {
    identity?: string
    asset: @DesignAssetDeclaration
    appearance?: RenderAppearance
}

interface ImageRenderNode {
    identity?: string
    source: Expression
    alt: Expression
    width?: number
    height?: number
    aspectWidth?: number
    aspectHeight?: number
    fit: string
    appearance?: RenderAppearance
}

interface FormRenderNode {
    identity?: string
    name: string
    title?: string
    action: @ActionDeclaration
    arguments: HandlerArgument[]
    fields: FormField[]
    submitLabel: string
    appearance?: RenderAppearance
}

interface FormField {
    name: string
    input: string
    required: boolean
    label: string
    placeholder?: string
    /** What the field shows before the person edits it. */
    initial?: Expression
    options: string[]
    source?: Expression
    valueField?: string
    displayFields: string[]
    searchFields: string[]
    currency?: string
    asset?: @AssetDeclaration
}

/** Types into one field of the local state the component owns. */
interface InputRenderNode {
    state: @LocalStateDeclaration
    field: string
    identity?: string
    label?: string
    placeholder?: string
    appearance?: RenderAppearance
}

interface ButtonRenderNode {
    identity?: string
    label: string
    action?: @ActionDeclaration
    handler?: RenderHandler
    appearance?: RenderAppearance
    disabledWhen?: Expression
}

interface RenderAppearance {
    variant: string
    tone?: string
    emphasis?: string
    density?: string
}

type RenderHandler = DispatchHandler | NavigateHandler | SetStateHandler | LocaleHandler;

interface DispatchHandler {
    action: @ActionDeclaration
    arguments: HandlerArgument[]
}

interface NavigateHandler {
    route: string
    arguments: HandlerArgument[]
}

interface SetStateHandler {
    state: @LocalStateDeclaration
    field: string
    value: Expression
}

// Switches the language the person reads the app in.
interface LocaleHandler {
    locale: string
}

// The languages an application is offered in. The text written in the
// screens is the default language; every other one needs a translation.
interface LocalizationDeclaration {
    name: string
    identity?: string
    defaultLocale: string
    locales: string[]
}

interface TranslationDeclaration {
    name: string
    identity?: string
    locale: string
    entries: TranslationEntry[]
}

interface TranslationEntry {
    source: string
    target: string
}

interface HandlerArgument {
    name: string
    value: Expression
}

interface PathExpression {
    root: string
    segments: string[]
}

interface IdentityDeclaration {
    name: string
    identity?: string
    claims: IdentityClaim[]
}

interface IdentityClaim {
    name: string
    valueType: TypeExpression
    many: boolean
}

interface RoleDeclaration {
    name: string
    identity?: string
    capabilities: @CapabilityDeclaration[]
}

interface CapabilityDeclaration {
    name: string
    identity?: string
}

interface PolicyDeclaration {
    name: string
    identity?: string
    principal: @IdentityDeclaration
    role: @RoleDeclaration
    resources: @AuthorizableDeclaration[]
}

type AuthenticationProviderDeclaration = PasswordAuthenticationProviderDeclaration | OidcAuthenticationProviderDeclaration;

interface PasswordAuthenticationProviderDeclaration {
    name: string
    identifier: string
    identifierInput: string
    requireVerifiedIdentifier: boolean
    passwordReset: boolean
    minimumLength: number
    maximumLength: number
}

interface OidcAuthenticationProviderDeclaration {
    name: string
    issuer: string
    clientIdConfigurationKey: string
    clientSecretConfigurationKey: string
    scopes: string[]
    accountLinking: string
}

interface AuthenticationSessionDeclaration {
    name: string
    transport: string
    cookieName?: string
    sameSite: string
    idleTimeoutSeconds: number
    absoluteTimeoutSeconds: number
    rotateOn: string[]
}

interface AuthenticationPresentationDeclaration {
    brand: string
    signInTitle: string
    signInCopy: string
    signInSubmit: string
    createAccount: string
    signUpTitle: string
    signUpCopy: string
    signUpSubmit: string
    existingAccount: string
    identifierLabel: string
    passwordLabel: string
    signOut: string
}

interface AuthenticationDeclaration {
    name: string
    identity?: string
    principal: @IdentityDeclaration
    providers: AuthenticationProviderDeclaration[]
    presentation?: AuthenticationPresentationDeclaration
    session: AuthenticationSessionDeclaration
}

interface AuthorizationRelationshipDeclaration {
    name: string
    identity?: string
    resource: @EntityDeclaration
    principal?: @IdentityDeclaration
    subjectResource?: @EntityDeclaration
    field: string
    cardinality: string
    mutability: string
    onCreate?: string
}

type AuthorizationRule = EveryoneAuthorizationRule | AuthenticatedAuthorizationRule | RoleAuthorizationRule | ScopedRoleAuthorizationRule | RelationshipAuthorizationRule | ConditionAuthorizationRule | IncludedPermissionAuthorizationRule | RelatedPermissionAuthorizationRule;

interface EveryoneAuthorizationRule { effect: string }
interface AuthenticatedAuthorizationRule { effect: string }
interface RoleAuthorizationRule { effect: string role: @RoleDeclaration }
interface ScopedRoleAuthorizationRule { effect: string role: @RoleDeclaration relationship: @AuthorizationRelationshipDeclaration }
interface RelationshipAuthorizationRule { effect: string relationship: @AuthorizationRelationshipDeclaration }
interface ConditionAuthorizationRule { effect: string condition: Expression }
interface IncludedPermissionAuthorizationRule { effect: string permission: @PermissionDeclaration }
interface RelatedPermissionAuthorizationRule { effect: string relationship: @AuthorizationRelationshipDeclaration permission: @PermissionDeclaration }
interface AuthorizationRestriction { condition: Expression }

interface PermissionDeclaration {
    name: string
    identity?: string
    resource: @EntityDeclaration
    rules: AuthorizationRule[]
    restrictions: AuthorizationRestriction[]
    hasReadFields: boolean
    readFields: string[]
    hasWriteFields: boolean
    writeFields: string[]
}

interface AuthorizationAssignment {
    relationship: @AuthorizationRelationshipDeclaration
}

interface AuthorizationTransfer {
    relationship: @AuthorizationRelationshipDeclaration
    input: string
}

interface AuthorizationOperationDeclaration {
    name: string
    identity?: string
    operation: @AuthorizableDeclaration
    permission: @PermissionDeclaration
    selectorKind: string
    resource: @EntityDeclaration
    keyInput?: string
    assignments: AuthorizationAssignment[]
    transfers: AuthorizationTransfer[]
}

interface ViewDeclaration {
    name: string
    identity?: string
    title: string
    data: @ViewDataDeclaration
    /** Further lists the screen reads, each under its own name. */
    moreData: ViewDataSource[]
    components: @ComponentDeclaration[]
    renderTree: RenderNode[]
}

interface ViewDataSource {
    source: @ViewDataDeclaration
    name: string
}

interface LayoutDeclaration {
    name: string
    identity?: string
    regions: string[]
    placements: LayoutPlacement[]
}

interface LayoutPlacement {
    view: @ViewDeclaration
    region: string
}

interface NavigationDeclaration {
    name: string
    identity?: string
    layout: @LayoutDeclaration
    startRoute: string
    presentation?: string
    placement?: string
    routes: RouteDeclaration[]
}

interface RouteDeclaration {
    name: string
    isPublic: boolean
    path: string
    view: @ViewDeclaration
    label?: string
    requiredCapability?: @CapabilityDeclaration
    tab: boolean
    tabRoles: @RoleDeclaration[]
}

// First-class autonomous execution, durable coordination, evolution, and governance.
interface AgentDeclaration {
    name: string
    identity?: string
    model: string
    instructions?: string
    /** The instructions themselves, written in place. */
    instructionsText?: string
    /** Events that start or continue the agent. */
    triggers: @EventDeclaration[]
    /** Files from the triggering event the agent sees, such as photos. */
    attachments: AgentAttachment[]
    /** The typed answer the agent ends with, handed to an action as its input. */
    resultType?: TypeExpression
    resultAction?: @ActionDeclaration
    reads: @EntityDeclaration[]
    tools: @AgentToolDeclaration[]
    memoryKind: string
    memoryScope: string
    budgetAmount: number
    budgetCurrency: string
    budgetScope: string
    capability: @CapabilityDeclaration
    events: @EventDeclaration[]
    guards: AgentGuard[]
}
interface AgentGuard { policy: string condition: Expression }
interface AgentAttachment { field: string asset: @AssetDeclaration }
interface HandoffDeclaration {
    name: string
    identity?: string
    source: @AgentDeclaration
    target: @AgentDeclaration
    condition: Expression
    transfers: string[]
}
interface ProcessDeclaration {
    name: string
    identity?: string
    parameters: ExternParameter[]
    states: string[]
    startState: string
    transitions: ProcessTransition[]
    timeouts: ProcessTimeout[]
    compensations: ProcessCompensation[]
}
interface ProcessTransition {
    from: string
    to: string
    event?: @EventDeclaration
    condition?: Expression
    operation?: @DurableOperationDeclaration
}
interface ProcessTimeout {
    state: string
    duration: DurationLiteral
    operation: @DurableOperationDeclaration
    target: string
}
interface ProcessCompensation { operation: @DurableOperationDeclaration compensator: @DurableOperationDeclaration }
interface ConsistencyDeclaration {
    name: string
    identity?: string
    resource: @EntityDeclaration
    invariant: Expression
    concurrency: string
    retries: number
    isolation: string
    partition: string
}
interface SagaDeclaration { name: string identity?: string steps: SagaStep[] }
interface SagaStep { operation: @DurableOperationDeclaration compensator: @DurableOperationDeclaration }
interface MigrationDeclaration {
    name: string
    identity?: string
    fromVersion: string
    toVersion: string
    additions: MigrationAdd[]
    backfills: MigrationBackfill[]
    validations: Expression[]
    strategy: string
}
interface MigrationAdd { entity: @EntityDeclaration field: string valueType: TypeExpression required: boolean }
interface MigrationBackfill { entity: @EntityDeclaration field: string value: Expression }
interface DeprecationDeclaration {
    name: string
    identity?: string
    entity: @EntityDeclaration
    field: string
    replacementEntity: @EntityDeclaration
    replacementField: string
    removeAfter: string
}
interface SyncDeclaration {
    name: string
    identity?: string
    entity: @EntityDeclaration
    direction: string
    local: string
    remote: @PersistenceDeclaration
    conflictKind: string
    conflictField?: string
    mergeFields: SyncMergeField[]
    tombstoneDays: number
    scope: Expression
}
interface SyncMergeField { field: string strategy: string }
interface CollaborationDeclaration {
    name: string
    identity?: string
    resource: @EntityDeclaration
    presence: string
    cursors: string
    historyDays: number
    mergeKind: string
    mergeTarget: string
    permission: @PermissionDeclaration
}
interface SpecDeclaration { name: string identity?: string variable: string entity: @EntityDeclaration assertion: Expression }
interface SemanticTestDeclaration { name: string identity?: string statements: SemanticTestStatement[] }
type SemanticTestStatement = TestGivenStatement | TestWhenStatement | TestExpectStatement | TestEventExpectStatement;
interface TestGivenStatement { name: string factory: string arguments: ExpressionField[] }
interface TestWhenStatement { name: string call: string arguments: Expression[] }
interface TestExpectStatement { assertion: Expression emittedEvent?: @EventDeclaration emittedCount?: string }
interface TestEventExpectStatement { event: @EventDeclaration count: string }
interface PropertyDeclaration {
    name: string
    identity?: string
    generatedName: string
    generatedCount: number
    concurrent: number
    assertion: Expression
}
interface ObserveDeclaration {
    name: string
    identity?: string
    trace: string
    metrics: ObserveMetric[]
    redactInputs: boolean
    redact: string[]
    alertMetric?: string
    alertOperator?: string
    alertValue?: number
    alertUnit?: string
    alertDuration?: DurationLiteral
}
interface ObserveMetric { name: string member?: string kind: string dimensions: string[] }
interface PerformanceBudgetDeclaration { name: string identity?: string constraints: BudgetConstraint[] }
interface BudgetConstraint { metric: string percentile?: string operator: string value: number unit?: string scope?: string }
interface ClassificationDeclaration {
    name: string
    identity?: string
    entity: @EntityDeclaration
    field: string
    category: string
    residency: string
    retention: DurationLiteral
    encryptionRequired: boolean
    exportable: boolean
    erasable: boolean
}
interface ConsentDeclaration {
    name: string
    identity?: string
    principal: @IdentityDeclaration
    purpose: string
    fields: ConsentField[]
    revocable: boolean
}
interface ConsentField { entity: @EntityDeclaration field: string }

entry Model returns Model:
    'app' name=Identifier ('identity' identity=STRING)? imports+=ImportDeclaration* (declarations+=Declaration | modules+=ModuleDeclaration)* targets+=BuildTarget*;

ImportDeclaration returns ImportDeclaration: 'import' module=Identifier;

ModuleDeclaration returns ModuleDeclaration:
    'module' name=Identifier '{' imports+=ImportDeclaration* declarations+=Declaration* '}';

BuildTarget returns BuildTarget:
    'target' name=Identifier '{'
        'persistence' persistence=[PersistenceDeclaration:Identifier]
        'dialect' dialect=RelationalDialect
        ('deployment' deployment=[DeploymentDeclaration:Identifier])?
        ('renderer' renderer=STRING)?
        ('host' host=STRING)?
        ('template' template=STRING)?
        ('designSystem' designSystem=[DesignSystemDeclaration:Identifier])?
    '}';

RelationalDialect returns string:
    'postgres' | 'sqlite';

Declaration returns Declaration:
    LocalizationDeclaration | TranslationDeclaration | McpServerDeclaration | FeatureFlagDeclaration | OutboxDeclaration | ConfigurationDeclaration | TypeDeclaration | TraitDeclaration | EntityDeclaration | RelationDeclaration | InvariantDeclaration | QueryDeclaration | QueryCacheDeclaration | MutationDeclaration | TransactionDeclaration | SubscriptionDeclaration | ActionDeclaration | EventDeclaration | EffectDeclaration | WorkflowDeclaration | ScheduleDeclaration | JobDeclaration | FunctionDeclaration | PredicateDeclaration | ExternFunctionDeclaration | ExternHandlerDeclaration | IntegrationDeclaration | WebhookDeclaration | AuditDeclaration | SearchIndexDeclaration | SearchAdapterDeclaration | VectorIndexDeclaration | EmbeddingProviderDeclaration | VectorAdapterDeclaration | DeploymentDeclaration | AssetDeclaration | BlobStoreDeclaration | BlobAdapterDeclaration | CacheAdapterDeclaration | KeyValueStoreDeclaration | KeyValueAdapterDeclaration | SchedulerAdapterDeclaration | RateLimitDeclaration | IdempotencyPolicyDeclaration | ComponentDeclaration | ViewDeclaration | LayoutDeclaration | NavigationDeclaration | DesignTokenDeclaration | DesignAssetDeclaration | DesignSystemDeclaration | DesignStyleDeclaration | LocalStateDeclaration | DerivedStateDeclaration | SessionStateDeclaration | ServerStateDeclaration | IdentityDeclaration | RoleDeclaration | CapabilityDeclaration | PolicyDeclaration | AuthenticationDeclaration | AuthorizationRelationshipDeclaration | PermissionDeclaration | AuthorizationOperationDeclaration | PersistenceDeclaration | AgentDeclaration | HandoffDeclaration | ProcessDeclaration | ConsistencyDeclaration | SagaDeclaration | MigrationDeclaration | DeprecationDeclaration | SyncDeclaration | CollaborationDeclaration | SpecDeclaration | SemanticTestDeclaration | PropertyDeclaration | ObserveDeclaration | PerformanceBudgetDeclaration | ClassificationDeclaration | ConsentDeclaration;

AgentDeclaration returns AgentDeclaration:
    'agent' name=Identifier ('identity' identity=STRING)? '{'
        'model' model=STRING
        'instructions' (instructions=Identifier | instructionsText=STRING)
        ('on' triggers+=[EventDeclaration:Identifier] (',' triggers+=[EventDeclaration:Identifier])*)?
        ('attach' attachments+=AgentAttachment (',' attachments+=AgentAttachment)*)?
        ('returns' resultType=TypeExpression 'into' resultAction=[ActionDeclaration:Identifier])?
        'reads' reads+=[EntityDeclaration:Identifier] (',' reads+=[EntityDeclaration:Identifier])*
        'tools' tools+=[AgentToolDeclaration:Identifier] (',' tools+=[AgentToolDeclaration:Identifier])*
        'memory' memoryKind=FieldName 'scoped' memoryScope=FieldName
        'budget' budgetAmount=NumberValue budgetCurrency=FieldName 'per' budgetScope=FieldName
        'requires' capability=[CapabilityDeclaration:Identifier]
        'emits' events+=[EventDeclaration:Identifier] (',' events+=[EventDeclaration:Identifier])*
        guards+=AgentGuard*
    '}';
AgentGuard returns AgentGuard: 'guard' policy=Identifier 'when' condition=Expression;
AgentAttachment returns AgentAttachment: field=FieldName 'as' asset=[AssetDeclaration:Identifier];

HandoffDeclaration returns HandoffDeclaration:
    'handoff' name=Identifier ('identity' identity=STRING)? '{'
        'from' source=[AgentDeclaration:Identifier]
        'to' target=[AgentDeclaration:Identifier]
        'when' condition=Expression
        'transfer' transfers+=FieldName (',' transfers+=FieldName)*
    '}';

ProcessDeclaration returns ProcessDeclaration:
    'process' name=Identifier ('identity' identity=STRING)? '(' (parameters+=ExternParameter (',' parameters+=ExternParameter)*)? ')' '{'
        ('state' states+=Identifier)*
        'start' startState=Identifier
        (transitions+=ProcessTransition | timeouts+=ProcessTimeout | compensations+=ProcessCompensation)*
    '}';
ProcessTransition returns ProcessTransition:
    'transition' from=Identifier '->' to=Identifier
        ('on' event=[EventDeclaration:Identifier])?
        ('when' condition=Expression)?
        ('run' operation=[DurableOperationDeclaration:Identifier])?;
ProcessTimeout returns ProcessTimeout:
    'timeout' state=Identifier 'after' duration=DurationLiteral '{' 'run' operation=[DurableOperationDeclaration:Identifier] 'goto' target=Identifier '}';
ProcessCompensation returns ProcessCompensation:
    'compensate' operation=[DurableOperationDeclaration:Identifier] 'with' compensator=[DurableOperationDeclaration:Identifier];

ConsistencyDeclaration returns ConsistencyDeclaration:
    'consistency' name=Identifier ('identity' identity=STRING)? '{'
        'resource' resource=[EntityDeclaration:Identifier]
        'invariant' invariant=Expression
        'concurrency' concurrency=('optimistic' | 'pessimistic')
        'conflict' 'retry' retries=SIGNED_INT
        'isolation' isolation=('serializable' | 'snapshot' | 'readCommitted')
        'partition' 'by' partition=FieldName
    '}';
SagaDeclaration returns SagaDeclaration:
    'saga' name=Identifier ('identity' identity=STRING)? '{' steps+=SagaStep+ '}';
SagaStep returns SagaStep: 'step' operation=[DurableOperationDeclaration:Identifier] 'compensate' compensator=[DurableOperationDeclaration:Identifier];

MigrationDeclaration returns MigrationDeclaration:
    'migration' name=Identifier ('identity' identity=STRING)? 'from' fromVersion=Identifier 'to' toVersion=Identifier '{'
        (additions+=MigrationAdd | backfills+=MigrationBackfill | 'validate' validations+=Expression)*
        'deploy' strategy=Identifier
    '}';
MigrationAdd returns MigrationAdd:
    'add' entity=[EntityDeclaration:Identifier] '.' field=FieldName ':' valueType=TypeExpression required?='required'?;
MigrationBackfill returns MigrationBackfill:
    'backfill' entity=[EntityDeclaration:Identifier] '.' field=FieldName '=' value=Expression;
DeprecationDeclaration returns DeprecationDeclaration:
    'deprecation' name=Identifier ('identity' identity=STRING)? '{'
        'target' entity=[EntityDeclaration:Identifier] '.' field=FieldName
        'replacement' replacementEntity=[EntityDeclaration:Identifier] '.' replacementField=FieldName
        'removeAfter' removeAfter=STRING
    '}';

SyncDeclaration returns SyncDeclaration:
    'sync' name=Identifier ('identity' identity=STRING)? '{'
        'entity' entity=[EntityDeclaration:Identifier]
        'direction' direction=('bidirectional' | 'push' | 'pull')
        'local' local=FieldName
        'remote' remote=[PersistenceDeclaration:Identifier]
        'conflict' conflictKind=FieldName (('by' conflictField=FieldName) | ('{' mergeFields+=SyncMergeField+ '}'))?
        'tombstones' 'retain' tombstoneDays=SIGNED_INT 'days'
        'scope' scope=Expression
    '}';
SyncMergeField returns SyncMergeField: 'field' field=FieldName strategy=FieldName;

CollaborationDeclaration returns CollaborationDeclaration:
    'collaboration' name=Identifier ('identity' identity=STRING)? '{'
        'resource' resource=[EntityDeclaration:Identifier]
        'presence' presence=EnabledValue
        'cursors' cursors=EnabledValue
        'history' 'retained' historyDays=SIGNED_INT 'days'
        'merge' mergeKind=Identifier mergeTarget=FieldName
        'permissions' permission=[PermissionDeclaration:Identifier]
    '}';
EnabledValue returns string: 'enabled' | 'disabled';

SpecDeclaration returns SpecDeclaration:
    'spec' name=Identifier ('identity' identity=STRING)? '{'
        'forall' variable=Identifier ':' entity=[EntityDeclaration:Identifier] '{' 'assert' assertion=Expression '}'
    '}';
SemanticTestDeclaration returns SemanticTestDeclaration:
    'test' name=Identifier ('identity' identity=STRING)? '{' statements+=SemanticTestStatement* '}';
SemanticTestStatement returns SemanticTestStatement: TestGivenStatement | TestWhenStatement | TestExpectStatement | TestEventExpectStatement;
TestGivenStatement returns TestGivenStatement:
    'given' name=FieldName '=' factory=FieldName '(' (arguments+=ExpressionField (',' arguments+=ExpressionField)*)? ')';
TestWhenStatement returns TestWhenStatement:
    'when' name=FieldName '=' call=FieldName '(' (arguments+=Expression (',' arguments+=Expression)*)? ')';
TestExpectStatement returns TestExpectStatement:
    'expect' assertion=Expression;
TestEventExpectStatement returns TestEventExpectStatement:
    'expect' 'event' event=[EventDeclaration:Identifier] 'emitted' count=Identifier;
PropertyDeclaration returns PropertyDeclaration:
    'property' name=Identifier ('identity' identity=STRING)? '{'
        'generate' generatedName=Identifier generatedCount=SIGNED_INT
        'concurrent' concurrent=SIGNED_INT
        'assert' 'always'? assertion=Expression
    '}';

ObserveDeclaration returns ObserveDeclaration:
    'observe' name=Identifier ('identity' identity=STRING)? '{'
        'trace' trace=FieldName
        metrics+=ObserveMetric*
        'log' 'inputs' (redactInputs?='redact' redact+=FieldName (',' redact+=FieldName)*)?
        ('alert' 'when' alertMetric=FieldName alertOperator=ComparisonOperator alertValue=NumberValue (alertUnit=FieldName)? 'for' alertDuration=DurationLiteral)?
    '}';
ObserveMetric returns ObserveMetric:
    'metric' name=FieldName ('.' member=FieldName)? kind=('histogram' | 'counter' | 'gauge') ('by' dimensions+=FieldName (',' dimensions+=FieldName)*)?;
PerformanceBudgetDeclaration returns PerformanceBudgetDeclaration:
    'budget' name=Identifier ('identity' identity=STRING)? '{' constraints+=BudgetConstraint+ '}';
BudgetConstraint returns BudgetConstraint:
    metric=FieldName (percentile=('p90' | 'p95' | 'p99' | 'p100'))? operator=ComparisonOperator value=NumberValue
    (unit=('milliseconds' | 'seconds' | 'kb' | 'mb' | 'usd'))? ('per' scope=('invocation' | 'conversation'))?;
ComparisonOperator returns string: '<' | '<=' | '>' | '>=' | '==' | '!=';
NumberValue returns number: DECIMAL | SIGNED_INT;
RetentionDurationLiteral returns DurationLiteral:
    value=SIGNED_INT unit=('milliseconds' | 'seconds' | 'minutes' | 'hours' | 'days' | 'years');

ClassificationDeclaration returns ClassificationDeclaration:
    'classification' name=Identifier ('identity' identity=STRING)? '{'
        'field' entity=[EntityDeclaration:Identifier] '.' field=FieldName
        'category' category=Identifier
        'residency' residency=Identifier
        'retention' retention=RetentionDurationLiteral
        'encryption' encryptionRequired?='required'
        'exportable' exportable=BooleanLiteralValue
        'erasable' erasable=BooleanLiteralValue
    '}';
ConsentDeclaration returns ConsentDeclaration:
    'consent' name=Identifier ('identity' identity=STRING)? '{'
        'principal' principal=[IdentityDeclaration:Identifier]
        'purpose' purpose=Identifier
        'fields' fields+=ConsentField (',' fields+=ConsentField)*
        revocable?='revocable'
    '}';
ConsentField returns ConsentField: entity=[EntityDeclaration:Identifier] '.' field=FieldName;

TypeDeclaration returns TypeDeclaration:
    'type' name=Identifier ('identity' identity=STRING)? '=' value=TypeExpression;

TypeExpression returns TypeExpression:
    OptionalType | ListType | ReferenceType | ObjectType | UnionType | PrimitiveType | LiteralType | NamedType;

PrimitiveType returns PrimitiveType:
    primitive=PrimitiveTypeName;

PrimitiveTypeName returns string:
    'string' | 'integer' | 'decimal' | 'boolean' | 'date' | 'timestamp' |
    // Words written for a person to read. Translated; never compared or stored.
    'text';

LiteralType returns LiteralType:
    StringLiteralType | DecimalLiteralType | IntegerLiteralType | BooleanLiteralType | NullLiteralType;

StringLiteralType returns StringLiteralType: value=STRING;
IntegerLiteralType returns IntegerLiteralType: value=SIGNED_INT;
DecimalLiteralType returns DecimalLiteralType: value=DECIMAL;
BooleanLiteralType returns BooleanLiteralType:
    {BooleanLiteralType} value=BooleanLiteralValue;
NullLiteralType returns NullLiteralType:
    {NullLiteralType} kind='null';

NamedType returns NamedType:
    target=[TypeDeclaration:Identifier];

OptionalType returns OptionalType:
    'optional' '<' value=TypeExpression '>';

ListType returns ListType:
    'list' '<' item=TypeExpression '>';

ReferenceType returns ReferenceType:
    'reference' '<' entity=[EntityDeclaration:Identifier] '>';

ObjectType returns ObjectType:
    'object' '{' fields+=ObjectTypeField* '}';

ObjectTypeField returns ObjectTypeField:
    name=FieldName ':' valueType=TypeExpression;

UnionType returns UnionType:
    'union' '<' members+=TypeExpression ',' members+=TypeExpression (',' members+=TypeExpression)* '>';

TraitDeclaration returns TraitDeclaration:
    'trait' name=Identifier ('identity' identity=STRING)? '{' fields+=FieldDeclaration+ '}';

EntityDeclaration returns EntityDeclaration:
    'entity' name=Identifier ('identity' identity=STRING)?
    ('with' traits+=[TraitDeclaration:Identifier] (',' traits+=[TraitDeclaration:Identifier])*)? '{'
        fields+=FieldDeclaration*
    '}';

FieldDeclaration returns FieldDeclaration:
    name=FieldName ':' valueType=TypeExpression required?='required'? ('identity' identity=STRING)?;

RelationDeclaration returns RelationDeclaration:
    'relation' name=Identifier ('identity' identity=STRING)? '{'
        'from' source=[EntityDeclaration:Identifier]
        'to' target=[EntityDeclaration:Identifier]
        'as' property=FieldName
        ('inverse' inverse=FieldName)?
        'cardinality' cardinality=('oneToOne' | 'oneToMany' | 'manyToOne' | 'manyToMany')
        ('through' joinEntity=[EntityDeclaration:Identifier])?
        required?='required'?
    '}';

InvariantDeclaration returns InvariantDeclaration:
    'invariant' name=Identifier ('identity' identity=STRING)? '{'
        'on' entity=[EntityDeclaration:Identifier] ('.' field=FieldName)?
        ('check' operator=InvariantOperator value=SIGNED_INT | 'check' condition=Expression)
        'message' message=STRING
    '}';

InvariantOperator returns string:
    'greaterThan' | 'greaterThanOrEqual' | 'lessThan' | 'lessThanOrEqual';

QueryDeclaration returns QueryDeclaration:
    'query' name=Identifier ('identity' identity=STRING)?
    ('(' (parameters+=QueryParameter (',' parameters+=QueryParameter)*)? ')')?
    (':' result=QueryResult)? '{'
        (mcp=McpExposure)?
        // Anyone may run it, signed in or not.
        (isPublic?='public')?
        ('requires' capabilities+=[CapabilityDeclaration:Identifier] (',' capabilities+=[CapabilityDeclaration:Identifier])*)?
        'from' entity=[EntityDeclaration:Identifier] ('as' sourceAlias=FieldName)?
        traversals+=QueryTraversal*
        ('where' predicate=Expression)?
        ('group' 'by' groups+=Expression (',' groups+=Expression)*)?
        ('order' 'by' orderings+=QueryOrdering (',' orderings+=QueryOrdering)*)?
        ('limit' limit=Expression)?
        ('offset' offset=Expression)?
        ('select' fields+=FieldName (',' fields+=FieldName)* | 'select' '{' selections+=QuerySelection+ '}')
    '}';

QueryParameter returns QueryParameter:
    name=FieldName ':' valueType=TypeExpression ('=' defaultValue=QueryLiteral)?;

QueryResult returns QueryResult:
    cardinality=('one' | 'optionalOne' | 'many' | 'page') '<' valueType=TypeExpression '>';

QueryTraversal returns QueryTraversal:
    'traverse' path=PathExpression 'as' alias=FieldName optional?='optional'?;

QueryOrdering returns QueryOrdering:
    expression=Expression direction=('ascending' | 'descending');

QuerySelection returns QuerySelection:
    name=FieldName ':' expression=Expression;

Expression returns Expression:
    OrExpression;

OrExpression returns Expression:
    AndExpression ({BinaryExpression.left=current} operator='or' right=AndExpression)*;

AndExpression returns Expression:
    ComparisonExpression ({BinaryExpression.left=current} operator='and' right=ComparisonExpression)*;

ComparisonExpression returns Expression:
    AdditiveExpression ({BinaryExpression.left=current} operator=('==' | '!=' | '<' | '<=' | '>' | '>=' | 'contains' | 'has' | 'append') right=AdditiveExpression)*;

AdditiveExpression returns Expression:
    MultiplicativeExpression ({BinaryExpression.left=current} operator=('+' | '-') right=MultiplicativeExpression)*;

MultiplicativeExpression returns Expression:
    UnaryExpressionRule ({BinaryExpression.left=current} operator=('*' | '/') right=UnaryExpressionRule)*;

UnaryExpressionRule returns Expression:
    {UnaryExpression} operator=('not' | '-') operand=UnaryExpressionRule | PrimaryExpression;

PrimaryExpression returns Expression:
    AggregateExpression | CallExpression | ConditionalExpression | ObjectExpression | ListExpression | QueryLiteral | PathExpression | '(' Expression ')';

AggregateExpression returns AggregateExpression:
    function=('count' | 'sum' | 'average' | 'minimum' | 'maximum') ('(' operand=Expression ')' | operand=PathExpression);

// Built-in functions over time; see packages/ir/src/time.ts.
BuiltinFunctionName returns string:
    'now' | 'minutesBetween' | 'daysBetween' | 'startOfDay' | 'addDays' | 'addMinutes';

CallExpression returns CallExpression:
    (callee=[CallableDeclaration:Identifier] | builtin=BuiltinFunctionName |
      'actionState' '.' actionStateAction=[ActionDeclaration:Identifier] '.' actionStateMember=FieldName)
    '(' (arguments+=Expression (',' arguments+=Expression)*)? ')';

ConditionalExpression returns ConditionalExpression:
    'if' condition=Expression 'then' whenTrue=Expression 'else' whenFalse=Expression;

ObjectExpression returns ObjectExpression:
    'object' '{' fields+=ExpressionField* '}';

ExpressionField returns ExpressionField:
    name=FieldName ':' value=Expression;

ListExpression returns ListExpression:
    '[' (items+=Expression (',' items+=Expression)*)? ']';

QueryLiteral returns QueryLiteral:
    StringQueryLiteral | DecimalQueryLiteral | IntegerQueryLiteral | BooleanQueryLiteral | NullLiteral;

StringQueryLiteral returns StringQueryLiteral:
    value=STRING;

IntegerQueryLiteral returns IntegerQueryLiteral:
    value=SIGNED_INT;

DecimalQueryLiteral returns DecimalQueryLiteral:
    value=DECIMAL;

BooleanQueryLiteral returns BooleanQueryLiteral:
    {BooleanQueryLiteral} value=BooleanLiteralValue;

NullLiteral returns NullLiteral:
    {NullLiteral} kind='null';

BooleanLiteralValue returns boolean:
    'true' | 'false';

MutationDeclaration returns MutationDeclaration:
    'mutation' name=Identifier ('identity' identity=STRING)?
    ('(' (parameters+=MutationParameter (',' parameters+=MutationParameter)*)? ')')?
    (':' resultType=TypeExpression)? '{'
        (isPublic?='public')?
        ('requires' capabilities+=[CapabilityDeclaration:Identifier] (',' capabilities+=[CapabilityDeclaration:Identifier])*)?
        (
            transactional?='transaction' '{' statements+=MutationStatement+ '}'
            |
            'update' entity=[EntityDeclaration:Identifier] 'by' keyInput=Identifier
            inputs+=MutationInput+
            assignments+=MutationAssignment+
            emissions+=MutationEmission*
        )
    '}';

MutationParameter returns MutationParameter:
    name=FieldName ':' valueType=TypeExpression;

MutationStatement returns MutationStatement:
    LetStatement | IfStatement | QueryMutationStatement | CreateStatement | UpdateStatement | DeleteStatement | AssertStatement | InvokeStatement | EmitStatement | ReturnStatement;

LetStatement returns LetStatement:
    'let' name=FieldName '=' value=LetValue;

IfStatement returns IfStatement:
    'if' condition=Expression '{' then+=MutationStatement+ '}'
    ('else' '{' otherwise+=MutationStatement+ '}')?;

LetValue returns LetValue:
    QueryMutationStatement | CreateStatement | InvokeStatement | Expression;

QueryMutationStatement returns QueryMutationStatement:
    'query' query=[QueryDeclaration:Identifier] '(' (arguments+=Expression (',' arguments+=Expression)*)? ')';

CreateStatement returns CreateStatement:
    'create' entity=[EntityDeclaration:Identifier] '{' fields+=ExpressionField* '}';

UpdateStatement returns UpdateStatement:
    'update' entity=[EntityDeclaration:Identifier] 'by' key=Expression '{' fields+=ExpressionField+ '}';

DeleteStatement returns DeleteStatement:
    'delete' entity=[EntityDeclaration:Identifier] 'by' key=Expression;

AssertStatement returns AssertStatement:
    'assert' condition=Expression 'message' message=STRING;

InvokeStatement returns InvokeStatement:
    'invoke' integration=[IntegrationDeclaration:Identifier] '.' operation=FieldName '{' arguments+=ExpressionField* '}';

EmitStatement returns EmitStatement:
    'emit' event=[EventDeclaration:Identifier] '{' fields+=ExpressionField* '}';

ReturnStatement returns ReturnStatement:
    'return' value=Expression;

MutationInput returns MutationInput:
    'input' name=Identifier ':' valueType=TypeExpression required?='required'?;

MutationAssignment returns MutationAssignment:
    'set' field=FieldName 'from' input=FieldName;

MutationEmission returns MutationEmission:
    'emit' event=[EventDeclaration:Identifier] '{'
        bindings+=EventBinding+
    '}';

EventBinding returns EventBinding:
    field=FieldName 'from' input=FieldName;

TransactionDeclaration returns TransactionDeclaration:
    'transaction' name=Identifier ('identity' identity=STRING)? '{'
        'using' persistence=[PersistenceDeclaration:Identifier]
        'includes' mutations+=[MutationDeclaration:Identifier] (',' mutations+=[MutationDeclaration:Identifier])*
    '}';

SubscriptionDeclaration returns SubscriptionDeclaration:
    'subscription' name=Identifier ('identity' identity=STRING)? '{'
        'on' event=[EventDeclaration:Identifier]
    '}';

ServerStateDeclaration returns ServerStateDeclaration:
    'serverState' name=Identifier ('identity' identity=STRING)? '{'
        'query' query=[QueryDeclaration:Identifier]
        'refreshOn' subscriptions+=[SubscriptionDeclaration:Identifier] (',' subscriptions+=[SubscriptionDeclaration:Identifier])*
    '}';

LocalStateDeclaration returns LocalStateDeclaration:
    'localState' name=Identifier ('identity' identity=STRING)? '{'
        'owner' owner=[ComponentDeclaration:Identifier]
        fields+=LocalStateField+
    '}';

LocalStateField returns LocalStateField:
    'field' name=FieldName ':' valueType=TypeExpression;

DerivedStateDeclaration returns DerivedStateDeclaration:
    'derivedState' name=Identifier ('identity' identity=STRING)? '{'
        ('from' source=[LocalStateDeclaration:Identifier] '.' field=FieldName 'compute' operator='not' | 'from' source=[LocalStateDeclaration:Identifier] 'compute' expression=Expression)
        'exposeTo' consumers+=[ComponentDeclaration:Identifier] (',' consumers+=[ComponentDeclaration:Identifier])*
    '}';

SessionStateDeclaration returns SessionStateDeclaration:
    'sessionState' name=Identifier ('identity' identity=STRING)? '{'
        'principal' principal=[IdentityDeclaration:Identifier]
        'roles' roles+=[RoleDeclaration:Identifier] (',' roles+=[RoleDeclaration:Identifier])*
    '}';

WorkflowDeclaration returns WorkflowDeclaration:
    'workflow' name=Identifier ('identity' identity=STRING)? '{'
        ('on' event=[EventDeclaration:Identifier])?
        'steps' jobs+=[JobDeclaration:Identifier] (',' jobs+=[JobDeclaration:Identifier])*
        'failure' failurePolicy=WorkflowFailurePolicy
    '}';

ScheduleDeclaration returns ScheduleDeclaration:
    'schedule' name=Identifier ('identity' identity=STRING)? '{'
        (timing='cron' expression=STRING | timing='interval' (expression=STRING | interval=DurationLiteral))
        options+=ScheduleOption*
        'fires' workflow=[WorkflowDeclaration:Identifier]
    '}';

ConfigurationDeclaration returns ConfigurationDeclaration:
    'configuration' name=Identifier ('identity' identity=STRING)? ':'
    valueKind=('string' | 'boolean' | 'integer' | 'url' | 'duration')
    secret?='secret'?
    ('key' environmentKey=STRING)?
    ('scope' environmentScopes+=Identifier (',' environmentScopes+=Identifier)*)?
    ('=' (
      defaultString=STRING |
      defaultBoolean=('true' | 'false') |
      defaultDuration=DurationLiteral |
      defaultInteger=SIGNED_INT
    ))?;

FeatureFlagDeclaration returns FeatureFlagDeclaration:
    'feature' name=Identifier ('identity' identity=STRING)? '{'
      'type' valueKind=('boolean' | 'string' | 'integer')
      'default' (defaultString=STRING | defaultInteger=SIGNED_INT | defaultBoolean=('true' | 'false' | 'enabled' | 'disabled'))
      ('environment' overrides+=FeatureEnvironmentOverride)*
      'rollout' rolloutPercentage=SIGNED_INT 'percent'
      'key' targeting=('global' | 'principal' | 'tenant')
      'whenUnavailable' unavailable=('useDefault' | 'fail')
    '}';

FeatureEnvironmentOverride returns FeatureEnvironmentOverride:
    environment=Identifier '=' (stringValue=STRING | integerValue=SIGNED_INT | booleanValue=('true' | 'false' | 'enabled' | 'disabled'));

LocalizationDeclaration returns LocalizationDeclaration:
    'localization' name=Identifier ('identity' identity=STRING)? '{'
        'default' defaultLocale=STRING
        'locales' locales+=STRING (',' locales+=STRING)*
    '}';

// Keyed by the text as written in the default language, so the screens stay
// readable and a string can never drift from its translation key.
TranslationDeclaration returns TranslationDeclaration:
    'translation' name=Identifier ('identity' identity=STRING)? 'for' locale=STRING '{'
        entries+=TranslationEntry*
    '}';

TranslationEntry returns TranslationEntry:
    source=STRING ':' target=STRING;

// One per application: what an AI client is told about the app as a whole.
// Which queries and actions it may call is decided on each of them, with `mcp`.
McpServerDeclaration returns McpServerDeclaration:
    'mcpServer' name=Identifier ('identity' identity=STRING)? '{'
        ('title' title=STRING)?
        ('instructions' instructions=STRING)?
    '}';

// Opt-in: a query or action without this block is never offered as a tool.
McpExposure returns McpExposure:
    {McpExposure} 'mcp' '{'
        ( 'tool' toolName=STRING
        | 'title' title=STRING
        | 'description' description=STRING
        | 'readOnly' readOnly=('true' | 'false')
        | 'destructive' destructive=('true' | 'false')
        | 'idempotent' idempotent=('true' | 'false')
        | 'requires' capabilities+=[CapabilityDeclaration:Identifier] (',' capabilities+=[CapabilityDeclaration:Identifier])*
        )*
    '}';

OutboxDeclaration returns OutboxDeclaration:
    'outbox' name=Identifier ('identity' identity=STRING)? '{'
      'using' persistence=[PersistenceDeclaration:Identifier]
      'retries' retries=SIGNED_INT
      'backoff' backoff=('fixed' | 'exponential')
    '}';

ConfigurationKey returns string:
    STRING | Identifier;

ScheduleOption returns ScheduleOption:
    ScheduleTimezoneOption | ScheduleMissedRunsOption | ScheduleOverlapOption;

ScheduleTimezoneOption returns ScheduleTimezoneOption:
    'timezone' timezone=STRING;

ScheduleMissedRunsOption returns ScheduleMissedRunsOption:
    'missedRuns' missedRuns=('skip' | 'latest' | 'all');

ScheduleOverlapOption returns ScheduleOverlapOption:
    'overlap' overlap=('skip' | 'queue');

WorkflowFailurePolicy returns string:
    'halt' | 'continue';

JobDeclaration returns JobDeclaration:
    'job' name=Identifier ('identity' identity=STRING)? '{'
        'handler' (handler=[ExternHandlerDeclaration:Identifier] | legacyHandler=STRING)
        calls+=JobIntegrationCall*
        'retries' retries=SIGNED_INT
        'backoff' backoff=RetryBackoff
    '}';

JobIntegrationCall returns JobIntegrationCall:
    'call' integration=[IntegrationDeclaration:Identifier] '.' operation=Identifier ('{' arguments+=ExpressionField* '}')?;

IntegrationDeclaration returns IntegrationDeclaration:
    'integration' name=Identifier ('identity' identity=STRING)? '{'
        operations+=IntegrationOperation+
    '}';

IntegrationOperation returns IntegrationOperation:
    'operation' name=Identifier ('(' (parameters+=ExternParameter (',' parameters+=ExternParameter)*)? ')' ':' resultType=TypeExpression)?;

WebhookDeclaration returns WebhookDeclaration:
    'webhook' name=Identifier ('identity' identity=STRING)? '{'
      (
        direction='sends' events+=[EventDeclaration:Identifier] (',' events+=[EventDeclaration:Identifier])*
        'signing' signing='hmacSha256'
        'secrets' secretConfigurationKeys+=ConfigurationKey (',' secretConfigurationKeys+=ConfigurationKey)*
        'endpoint' endpointConfigurationKey=ConfigurationKey
        'retries' retries=SIGNED_INT
        'backoff' backoff=RetryBackoff
        'timeout' timeoutDuration=SIGNED_INT timeoutUnit=('seconds' | 'minutes')
        'deadLetter' deadLetter=('enabled' | 'disabled')
      |
        direction='receives' events+=[EventDeclaration:Identifier] (',' events+=[EventDeclaration:Identifier])*
        'signing' signing='hmacSha256'
        'secrets' secretConfigurationKeys+=ConfigurationKey (',' secretConfigurationKeys+=ConfigurationKey)*
        'replayWindow' replayWindowDuration=SIGNED_INT replayWindowUnit=('seconds' | 'minutes')
        'replayStore' replayStore=[KeyValueStoreDeclaration:Identifier] '.' replayNamespace=Identifier
      )
    '}';

AuditDeclaration returns AuditDeclaration:
    'audit' name=Identifier ('identity' identity=STRING)? '{'
      'records' mutations+=[MutationDeclaration:Identifier] (',' mutations+=[MutationDeclaration:Identifier])*
      'actor' actor='principal'
      'subject' 'input' '.' subjectInput=FieldName
      'retain' retentionDuration=SIGNED_INT retentionUnit=('days' | 'years')
      ('redact' 'input' '.' redactInputs+=FieldName (',' 'input' '.' redactInputs+=FieldName)*)?
      'capture' captures+=('input' | 'result') (',' captures+=('input' | 'result'))*
      'whenUnavailable' unavailable=('allow' | 'deny')
    '}';

SearchIndexDeclaration returns SearchIndexDeclaration:
    'searchIndex' name=Identifier ('identity' identity=STRING)? '{'
      'source' source=[EntityDeclaration:Identifier]
      'documentId' documentId=FieldName
      fields+=SearchIndexField+
      ('refreshOn' refreshEvents+=[EventDeclaration:Identifier] (',' refreshEvents+=[EventDeclaration:Identifier])*)?
      'consistency' consistency='eventual'
    '}';

SearchIndexField returns SearchIndexField:
    'field' field=FieldName capabilities+=('searchable' | 'filterable' | 'sortable' | 'stored')
      (',' capabilities+=('searchable' | 'filterable' | 'sortable' | 'stored'))*;

SearchAdapterDeclaration returns SearchAdapterDeclaration:
    'searchAdapter' name=Identifier ('identity' identity=STRING)? '{'
      'for' index=[SearchIndexDeclaration:Identifier]
      'protocol' protocol='opensearch'
      'url' urlConfigurationKey=ConfigurationKey
      'indexPrefix' indexPrefix=STRING
      'authentication' (
        authentication='none' |
        authentication='basic'
          'username' usernameConfigurationKey=ConfigurationKey
          'password' passwordConfigurationKey=ConfigurationKey
      )
    '}';

VectorIndexDeclaration returns VectorIndexDeclaration:
    'vectorIndex' name=Identifier ('identity' identity=STRING)? '{'
      'source' source=[EntityDeclaration:Identifier]
      'documentId' documentId=FieldName
      'embed' inputFields+=FieldName (',' inputFields+=FieldName)*
      'dimensions' dimensions=SIGNED_INT
      'metric' metric=('cosine' | 'dot' | 'euclidean')
      ('metadata' metadataFields+=FieldName (',' metadataFields+=FieldName)*)?
      ('refreshOn' refreshEvents+=[EventDeclaration:Identifier] (',' refreshEvents+=[EventDeclaration:Identifier])*)?
      'consistency' consistency='eventual'
    '}';

EmbeddingProviderDeclaration returns EmbeddingProviderDeclaration:
    'embeddingProvider' name=Identifier ('identity' identity=STRING)? '{'
      'for' index=[VectorIndexDeclaration:Identifier]
      'protocol' protocol=('local' | 'http' | 'openai')
      'model' model=STRING
      'dimensions' dimensions=SIGNED_INT
      ('url' urlConfigurationKey=ConfigurationKey)?
      'authentication' (
        authentication='none' |
        authentication='apiKey' 'key' apiKeyConfigurationKey=ConfigurationKey
      )
    '}';

VectorAdapterDeclaration returns VectorAdapterDeclaration:
    'vectorAdapter' name=Identifier ('identity' identity=STRING)? '{'
      'for' index=[VectorIndexDeclaration:Identifier]
      'protocol' protocol=('qdrant' | 'pgvector' | 'opensearch')
      'url' urlConfigurationKey=ConfigurationKey
      'namespace' namespace=STRING
      'authentication' (
        authentication='none' |
        authentication='apiKey' 'key' apiKeyConfigurationKey=ConfigurationKey
      )
    '}';

FunctionDeclaration returns FunctionDeclaration:
    'function' name=Identifier ('identity' identity=STRING)?
    '(' (parameters+=ExternParameter (',' parameters+=ExternParameter)*)? ')' ':' resultType=TypeExpression
    '{' 'return' body=Expression '}';

PredicateDeclaration returns PredicateDeclaration:
    'predicate' name=Identifier ('identity' identity=STRING)?
    '(' (parameters+=ExternParameter (',' parameters+=ExternParameter)*)? ')'
    '{' 'return' body=Expression '}';

ExternFunctionDeclaration returns ExternFunctionDeclaration:
    'extern' 'function' name=Identifier ('identity' identity=STRING)?
    '(' (parameters+=ExternParameter (',' parameters+=ExternParameter)*)? ')' ':' resultType=TypeExpression
    'purity' purity=('pure' | 'readonly')
    'determinism' determinism=('deterministic' | 'nondeterministic');

ExternHandlerDeclaration returns ExternHandlerDeclaration:
    'extern' 'handler' name=Identifier ('identity' identity=STRING)?
    '(' (parameters+=ExternParameter (',' parameters+=ExternParameter)*)? ')' ':' resultType=TypeExpression;

ExternParameter returns ExternParameter:
    name=FieldName ':' valueType=TypeExpression;

DeploymentDeclaration returns DeploymentDeclaration:
    'deployment' name=Identifier ('identity' identity=STRING)? '{'
        'environment' environment=FieldName
        (bindings+=DeploymentBinding | blobBindings+=DeploymentBlobBinding | cacheBindings+=DeploymentCacheBinding | keyValueBindings+=DeploymentKeyValueBinding | schedulerBindings+=DeploymentSchedulerBinding | searchBindings+=DeploymentSearchBinding | embeddingBindings+=DeploymentEmbeddingBinding | vectorBindings+=DeploymentVectorBinding)+
    '}';

DeploymentBinding returns DeploymentBinding:
    'bind' integration=[IntegrationDeclaration:Identifier] 'using' configurationKey=ConfigurationKey;

DeploymentBlobBinding returns DeploymentBlobBinding:
    'bindBlob' adapter=[BlobAdapterDeclaration:Identifier];

DeploymentCacheBinding returns DeploymentCacheBinding:
    'bindCache' adapter=[CacheAdapterDeclaration:Identifier];

DeploymentKeyValueBinding returns DeploymentKeyValueBinding:
    'bindKeyValue' adapter=[KeyValueAdapterDeclaration:Identifier];

DeploymentSchedulerBinding returns DeploymentSchedulerBinding:
    'bindScheduler' adapter=[SchedulerAdapterDeclaration:Identifier];

DeploymentSearchBinding returns DeploymentSearchBinding:
    'bindSearch' adapter=[SearchAdapterDeclaration:Identifier];

DeploymentEmbeddingBinding returns DeploymentEmbeddingBinding:
    'bindEmbedding' provider=[EmbeddingProviderDeclaration:Identifier];

DeploymentVectorBinding returns DeploymentVectorBinding:
    'bindVector' adapter=[VectorAdapterDeclaration:Identifier];

AssetDeclaration returns AssetDeclaration:
    'asset' name=Identifier ('identity' identity=STRING)? '{'
        'content' content=('image' | 'video' | 'audio' | 'document' | 'binary')
        'types' mediaTypes+=STRING (',' mediaTypes+=STRING)*
        'maximumSize' maximumSize=SIGNED_INT maximumSizeUnit=('kb' | 'mb' | 'gb')
        'access' access=('public' | 'authenticated' | 'owner')
        'ownership' ownership=('uploader' | 'none')
        'scan' scan=('required' | 'optional' | 'disabled')
        'retention' (retention='permanent' | retention='temporary' retentionDuration=SIGNED_INT retentionUnit=('minutes' | 'hours' | 'days'))
    '}';

BlobStoreDeclaration returns BlobStoreDeclaration:
    'blobStore' name=Identifier ('identity' identity=STRING)? '{'
        'stores' assets+=[AssetDeclaration:Identifier] (',' assets+=[AssetDeclaration:Identifier])*
        'encryption' encryption=('none' | 'managed' | 'required')
        'versioning' versioning=('enabled' | 'disabled')
        'transfer' transfer=('proxy' | 'direct')
    '}';

BlobAdapterDeclaration returns BlobAdapterDeclaration:
    'blobAdapter' name=Identifier ('identity' identity=STRING)? '{'
        'for' store=[BlobStoreDeclaration:Identifier]
        (
          'protocol' protocol='s3'
          ('endpoint' endpointConfigurationKey=ConfigurationKey)?
          'region' regionConfigurationKey=ConfigurationKey
          'bucket' bucketConfigurationKey=ConfigurationKey
          'accessKey' accessKeyConfigurationKey=ConfigurationKey
          'secretKey' secretKeyConfigurationKey=ConfigurationKey
          'pathStyle' pathStyle=('enabled' | 'disabled')
        |
          // Files on the disk of the server itself, for development and single hosts.
          'protocol' protocol='filesystem'
          'directory' directoryConfigurationKey=ConfigurationKey
        )
    '}';

QueryCacheDeclaration returns QueryCacheDeclaration:
    'queryCache' name=Identifier ('identity' identity=STRING)? '{'
        'query' query=[QueryDeclaration:Identifier]
        'key' (keyFields+=FieldName (',' keyFields+=FieldName)* | keyNone?='none')
        'ttl' ttlDuration=SIGNED_INT ttlUnit=('seconds' | 'minutes')
        ('staleWhileRevalidate' staleDuration=SIGNED_INT staleUnit=('seconds' | 'minutes'))?
        ('invalidateOn' invalidationEvents+=[EventDeclaration:Identifier] (',' invalidationEvents+=[EventDeclaration:Identifier])*)?
        'stampede' stampede=('singleFlight' | 'none')
    '}';

CacheAdapterDeclaration returns CacheAdapterDeclaration:
    'cacheAdapter' name=Identifier ('identity' identity=STRING)? '{'
        'for' cache=[QueryCacheDeclaration:Identifier]
        'protocol' protocol='redis'
        'url' urlConfigurationKey=ConfigurationKey
        'namespace' namespace=STRING
    '}';

KeyValueStoreDeclaration returns KeyValueStoreDeclaration:
    'keyValueStore' name=Identifier ('identity' identity=STRING)? '{'
        ('namespace' namespaces+=Identifier)+
        'durability' durability=('ephemeral' | 'recoverable')
    '}';

KeyValueAdapterDeclaration returns KeyValueAdapterDeclaration:
    'keyValueAdapter' name=Identifier ('identity' identity=STRING)? '{'
        'for' store=[KeyValueStoreDeclaration:Identifier]
        'protocol' protocol='redis'
        'url' urlConfigurationKey=ConfigurationKey
        'prefix' prefix=STRING
    '}';

SchedulerAdapterDeclaration returns SchedulerAdapterDeclaration:
    'schedulerAdapter' name=Identifier ('identity' identity=STRING)? '{'
        (
            'protocol' protocol='postgres' 'url' connectionConfigurationKey=ConfigurationKey
            | 'protocol' protocol='sqlite' 'path' connectionConfigurationKey=ConfigurationKey
        )
        options+=SchedulerAdapterOption*
    '}';

SchedulerAdapterOption returns SchedulerAdapterOption:
    SchedulerPollIntervalOption | SchedulerLeaseOption | SchedulerBatchSizeOption;

SchedulerPollIntervalOption returns SchedulerPollIntervalOption:
    'pollInterval' duration=DurationLiteral;

SchedulerLeaseOption returns SchedulerLeaseOption:
    'lease' duration=DurationLiteral;

SchedulerBatchSizeOption returns SchedulerBatchSizeOption:
    'batchSize' batchSize=SIGNED_INT;

DurationLiteral returns DurationLiteral:
    value=SIGNED_INT unit=('milliseconds' | 'seconds' | 'minutes' | 'hours' | 'days');

RateLimitDeclaration returns RateLimitDeclaration:
    'rateLimit' name=Identifier ('identity' identity=STRING)? '{'
        'on' target=[RuntimeInvocationTarget:Identifier]
        'store' store=[KeyValueStoreDeclaration:Identifier] '.' namespace=Identifier
        'key' key=('principal' | 'global')
        'permits' permits=SIGNED_INT 'per' windowDuration=SIGNED_INT windowUnit=('seconds' | 'minutes' | 'hours')
        ('burst' burst=SIGNED_INT)?
        'whenUnavailable' unavailable=('allow' | 'deny')
    '}';

IdempotencyPolicyDeclaration returns IdempotencyPolicyDeclaration:
    'idempotencyPolicy' name=Identifier ('identity' identity=STRING)? '{'
        'on' target=[RuntimeInvocationTarget:Identifier]
        'store' store=[KeyValueStoreDeclaration:Identifier] '.' namespace=Identifier
        'requirement' requirement=('optional' | 'required')
        'retention' retentionDuration=SIGNED_INT retentionUnit=('hours' | 'days')
    '}';

DesignTokenDeclaration returns DesignTokenDeclaration:
    'designToken' name=Identifier ('identity' identity=STRING)? '{'
        'role' role=STRING
        'category' category=('color' | 'spacing' | 'radius' | 'typography' | 'duration' | 'number')
        values+=DesignTokenValue+
    '}';

DesignTokenValue returns DesignTokenValue:
    mode=Identifier (stringValue=STRING | numberValue=SIGNED_INT);

DesignAssetDeclaration returns DesignAssetDeclaration:
    'designAsset' name=Identifier ('identity' identity=STRING)? '{'
        'kind' assetKind=('logo' | 'icon' | 'illustration' | 'font' | 'texture')
        'source' source=STRING
        'alt' alt=STRING
    '}';

DesignSystemDeclaration returns DesignSystemDeclaration:
    'designSystem' name=Identifier ('identity' identity=STRING)? '{'
        'template' template=STRING
        'assets' assets+=[DesignAssetDeclaration:Identifier] (',' assets+=[DesignAssetDeclaration:Identifier])*
        'tokens' tokens+=[DesignTokenDeclaration:Identifier] (',' tokens+=[DesignTokenDeclaration:Identifier])*
        'modes' modes+=Identifier (',' modes+=Identifier)*
        'default' defaultMode=Identifier
    '}';

// A named look for one authored `style "…"` variant. Property and state names
// are ordinary words here (checked after parsing) so that adding style
// vocabulary never reserves a word authors already use for fields.
DesignStyleDeclaration returns DesignStyleDeclaration:
    'designStyle' name=Identifier ('extends' base=[DesignStyleDeclaration:Identifier])? ('identity' identity=STRING)? '{'
        ('variant' variant=STRING)?
        declarations+=DesignStyleProperty*
        (states+=DesignStyleState | breakpoints+=DesignStyleBreakpoint | parts+=DesignStylePart)*
    '}';

// The insides of a node the host draws itself, such as the inputs of a form.
DesignStylePart returns DesignStylePart:
    'part' part=DesignStylePartName '{' declarations+=DesignStyleProperty+ '}';

DesignStylePartName returns string:
    FieldName | 'input';

DesignStyleProperty returns DesignStyleProperty:
    property=DesignStylePropertyName (token=[DesignTokenDeclaration:Identifier] | stringValue=STRING | numberValue=(DECIMAL | SIGNED_INT));

// Style property names that are already keywords elsewhere must be listed here;
// every other property name arrives through FieldName as a plain word.
DesignStylePropertyName returns string:
    FieldName | 'direction' | 'gap' | 'padding' | 'radius' | 'transition';

DesignStyleState returns DesignStyleState:
    'on' state=FieldName '{' declarations+=DesignStyleProperty+ '}';

DesignStyleBreakpoint returns DesignStyleBreakpoint:
    'at' token=[DesignTokenDeclaration:Identifier] '{' declarations+=DesignStyleProperty+ '}';

RetryBackoff returns string:
    'fixed' | 'exponential';

PersistenceDeclaration returns PersistenceDeclaration:
    'persistence' name=Identifier ('identity' identity=STRING)? '{'
        'stores' entities+=[EntityDeclaration:Identifier] (',' entities+=[EntityDeclaration:Identifier])*
        'consistency' 'transactional'
    '}';

ActionDeclaration returns ActionDeclaration:
    'action' name=Identifier ('identity' identity=STRING)? '{'
        'invokes' mutation=[MutationDeclaration:Identifier]
        (mcp=McpExposure)?
        // Drops the matching item from that list as soon as the action is
        // dispatched; the list reloads if the action fails.
        ('optimistic' 'hide' optimisticState=[ServerStateDeclaration:Identifier]
            'where' optimisticItemField=FieldName '==' optimisticInput=FieldName)?
    '}';

EventDeclaration returns EventDeclaration:
    'event' name=Identifier ('identity' identity=STRING)? '{'
        fields+=EventField*
    '}';

EventField returns EventField:
    name=FieldName ':' valueType=TypeExpression required?='required'?;

EffectDeclaration returns EffectDeclaration:
    'effect' name=Identifier ('identity' identity=STRING)? '{'
        'on' event=[EventDeclaration:Identifier]
        'handler' (handler=[ExternHandlerDeclaration:Identifier] | legacyHandler=STRING)
    '}';

ComponentDeclaration returns ComponentDeclaration:
    'component' name=Identifier ('identity' identity=STRING)?
    ('(' (props+=ComponentProp (',' props+=ComponentProp)*)? ')')? '{'
        ('accepts' 'slot' slots+=Identifier)*
        ('variant' variants+=FieldName)*
        ('emits' emittedEvents+=[EventDeclaration:Identifier] (',' emittedEvents+=[EventDeclaration:Identifier])*)?
        renderTree+=RenderNode+
    '}';

ComponentProp returns ComponentProp:
    name=FieldName ':' valueType=TypeExpression;

RenderNode returns RenderNode:
    StackRenderNode | GridRenderNode | SplitRenderNode | OverlayRenderNode | ScrollRenderNode | SlotRenderNode | ComponentInstance | ConditionalRenderNode | RepeatRenderNode | GestureRenderNode | TextRenderNode | AssetRenderNode | ImageRenderNode | FormRenderNode | ButtonRenderNode | InputRenderNode;

StackRenderNode returns StackRenderNode:
    'stack' direction=('vertical' | 'horizontal')
    ('identity' identity=STRING)?
    ('gap' gap=SIGNED_INT)? ('padding' padding=SIGNED_INT)? ('align' alignment=Alignment)?
    ('style' appearance=RenderAppearance)?
    '{' children+=RenderNode+ '}';

GridRenderNode returns GridRenderNode:
    'grid' 'columns' columns=SIGNED_INT ('identity' identity=STRING)? ('gap' gap=SIGNED_INT)?
    ('responsive' responsiveColumns+=ResponsiveColumns (',' responsiveColumns+=ResponsiveColumns)*)?
    '{' children+=RenderNode+ '}';

ResponsiveColumns returns ResponsiveColumns:
    breakpoint=Identifier ':' columns=SIGNED_INT;

SplitRenderNode returns SplitRenderNode:
    'split' ('identity' identity=STRING)? ('ratio' ratio=SIGNED_INT)? '{' children+=RenderNode+ '}';

OverlayRenderNode returns OverlayRenderNode:
    'overlay' ('identity' identity=STRING)? '{' children+=RenderNode+ '}';

ScrollRenderNode returns ScrollRenderNode:
    'scroll' axis=('vertical' | 'horizontal' | 'both') ('identity' identity=STRING)? '{' children+=RenderNode+ '}';

SlotRenderNode returns SlotRenderNode:
    'slot' name=Identifier ('identity' identity=STRING)? ('{' fallback+=RenderNode* '}')?;

ComponentInstance returns ComponentInstance:
    'instance' component=[ComponentDeclaration:Identifier] 'as' name=FieldName
    ('identity' identity=STRING)?
    ('variant' variants+=FieldName (',' variants+=FieldName)*)? '{'
        bindings+=ComponentBinding*
        slotFills+=SlotFill*
        children+=RenderNode*
    '}';

ComponentBinding returns ComponentBinding:
    'bind' prop=FieldName 'to' value=Expression;

SlotFill returns SlotFill:
    'fill' slot=Identifier '{' children+=RenderNode* '}';

ConditionalRenderNode returns ConditionalRenderNode:
    'when' condition=Expression ('identity' identity=STRING)? '{' children+=RenderNode+ '}'
    ('else' '{' alternate+=RenderNode+ '}')?;

RepeatRenderNode returns RepeatRenderNode:
    'repeat' item=Identifier 'in' collection=Expression ('identity' identity=STRING)? '{' children+=RenderNode+ '}'
    ('loading' '{' loading+=RenderNode+ '}')?
    ('empty' '{' empty+=RenderNode+ '}')?
    ('error' ('retry' retryLabel=STRING)? '{' error+=RenderNode+ '}')?;

GestureRenderNode returns GestureRenderNode:
    'gesture' gesture=('drag' | 'swipe') ('identity' identity=STRING)? '{'
        assignments+=GestureAssignment+
        ('threshold' threshold=NumberValue)?
        ('spring' spring=[DesignTokenDeclaration:Identifier])?
        ('duration' duration=[DesignTokenDeclaration:Identifier])?
        ('follow' follow+=GestureAxis (',' follow+=GestureAxis)*)?
        // Checked in order on release; the first rule that matches dispatches.
        ('on' 'release' 'when' releases+=GestureRelease)*
        'render' children+=RenderNode+
    '}';

GestureAxis returns string:
    'offsetX' | 'offsetY';

GestureAssignment returns GestureAssignment:
    'set' state=[LocalStateDeclaration:Identifier] '.' field=FieldName
    'from' source=('offsetX' | 'offsetY' | 'velocityX' | 'velocityY');

GestureRelease returns GestureRelease:
    source=('offsetX' | 'offsetY' | 'velocityX' | 'velocityY')
    operator=ComparisonOperator threshold=NumberValue '{' handler=DispatchHandler '}';

TextRenderNode returns TextRenderNode:
    'text' value=Expression ('identity' identity=STRING)?
    ('format' format=('date' | 'datetime' | 'money') ('currency' currency=STRING)? ('locale' locale=STRING)?)?
    ('style' appearance=RenderAppearance)?;

AssetRenderNode returns AssetRenderNode:
    'asset' asset=[DesignAssetDeclaration:Identifier] ('identity' identity=STRING)? ('style' appearance=RenderAppearance)?;

ImageRenderNode returns ImageRenderNode:
    'image' source=Expression ('identity' identity=STRING)? 'alt' alt=Expression
    ('width' width=SIGNED_INT)? ('height' height=SIGNED_INT)?
    ('aspect' aspectWidth=SIGNED_INT ':' aspectHeight=SIGNED_INT)?
    ('fit' fit=('cover' | 'contain' | 'fill' | 'none'))?
    ('style' appearance=RenderAppearance)?;

FormRenderNode returns FormRenderNode:
    'form' name=Identifier ('identity' identity=STRING)? ('title' title=STRING)? ('style' appearance=RenderAppearance)? 'dispatch' action=[ActionDeclaration:Identifier]
    // Inputs the form always sends, alongside what its fields hold.
    ('(' (arguments+=HandlerArgument (',' arguments+=HandlerArgument)*)? ')')? '{'
        fields+=FormField+
        'submit' submitLabel=STRING
    '}';

FormField returns FormField:
    'field' name=FieldName (':' (input=('string' | 'integer' | 'boolean' | 'enum' | 'date' | 'timestamp') |
      input='money' 'currency' currency=STRING |
      input='upload' asset=[AssetDeclaration:Identifier] |
      input='lookup' 'from' source=Expression 'select' valueField=FieldName
      'fields' displayFields+=FieldName (',' displayFields+=FieldName)*
      'where' searchFields+=FieldName (',' searchFields+=FieldName)*))?
    // Without `required` the field may be left empty; it then sends null.
    (required?='required')?
    'label' label=STRING ('placeholder' placeholder=STRING)?
    ('initial' initial=Expression)?
    ('options' options+=STRING (',' options+=STRING)*)?;

InputRenderNode returns InputRenderNode:
    'input' state=[LocalStateDeclaration:Identifier] '.' field=FieldName
    ('identity' identity=STRING)?
    ('label' label=STRING)?
    ('placeholder' placeholder=STRING)?
    ('style' appearance=RenderAppearance)?;

ButtonRenderNode returns ButtonRenderNode:
    'button' label=STRING
    ('identity' identity=STRING)?
    ('style' appearance=RenderAppearance)?
    ('disabled' 'when' disabledWhen=Expression)?
    ('dispatches' action=[ActionDeclaration:Identifier] | '{' handler=RenderHandler '}');

RenderAppearance returns RenderAppearance:
    variant=STRING
    ('tone' tone=('neutral' | 'accent' | 'positive' | 'warning' | 'critical'))?
    ('emphasis' emphasis=('low' | 'regular' | 'high'))?
    ('density' density=('compact' | 'comfortable'))?;

RenderHandler returns RenderHandler:
    DispatchHandler | NavigateHandler | SetStateHandler | LocaleHandler;

LocaleHandler returns LocaleHandler:
    'locale' locale=STRING;

DispatchHandler returns DispatchHandler:
    'dispatch' action=[ActionDeclaration:Identifier]
    ('(' (arguments+=HandlerArgument (',' arguments+=HandlerArgument)*)? ')')?;

NavigateHandler returns NavigateHandler:
    'navigate' route=Identifier ('(' (arguments+=HandlerArgument (',' arguments+=HandlerArgument)*)? ')')?;

SetStateHandler returns SetStateHandler:
    'set' state=[LocalStateDeclaration:Identifier] '.' field=FieldName '=' value=Expression;

HandlerArgument returns HandlerArgument:
    name=Identifier ':' value=Expression;

PathExpression returns PathExpression:
    root=QueryPathRoot ('.' segments+=FieldName)*;

Alignment returns string:
    'start' | 'center' | 'end' | 'stretch' | Identifier;

QueryPathRoot returns string:
    ID | ESCAPED_ID | 'data' | 'state' | 'session' | 'route' | 'principal' | 'resource' | 'where' | 'group' | 'order' | 'limit' |
    'offset' | 'select' | 'from' | 'as' | 'traverse' | 'optional' | 'ascending' |
    'descending' | 'one' | 'optionalOne' | 'many' | 'page' | 'owner' | 'status' |
    'total' | 'reference' | 'enabled' | 'disabled' | 'loading' | 'empty' | 'error' | 'retry' |
    'url' | 'path' | 'budget' | 'event' | 'result' | 'format' | 'currency' | 'locale' |
    'mcp' | 'tool' | 'description' | 'readOnly' | 'destructive' | 'idempotent' |
    'localization' | 'translation' | 'locales';

FieldName returns string:
    ID | ESCAPED_ID | 'initial' | 'compact' | 'comfortable' | 'where' | 'group' | 'order' | 'limit' | 'offset' | 'select' | 'from' |
    'as' | 'traverse' | 'optional' | 'ascending' | 'descending' | 'one' |
    'optionalOne' | 'many' | 'page' | 'or' | 'and' | 'contains' | 'not' |
    'count' | 'sum' | 'average' | 'minimum' | 'maximum' | 'true' | 'false' |
    'null' | 'owner' | 'field' | 'compute' | 'exposeTo' | 'transaction' |
    'create' | 'update' | 'delete' | 'assert' | 'invoke' | 'emit' | 'return' |
    'let' | 'query' | 'message' | 'reference' | 'status' | 'total' | 'principal' |
    'resource' | 'relationship' | 'permission' | 'authorization' |
    'subject' | 'cardinality' | 'mutability' | 'onCreate' | 'immutable' |
    'transferable' | 'mutable' | 'everyone' | 'authenticated' | 'restrict' |
    'related' | 'scoped' | 'read' | 'fields' | 'write' | 'collection' |
    'role' | 'parent' | 'assign' | 'transfer' | 'enabled' | 'disabled' |
    'loading' | 'empty' | 'error' | 'retry' | 'url' | 'path' | 'state' | 'secret' |
    'local' | 'remote' | 'budget' | 'category' | 'text' | 'conversation' |
    'sqlite' | 'duration' | 'failures' | 'reason' | 'result' | 'event' |
    'milliseconds' | 'seconds' | 'minutes' | 'hours' | 'days' | 'years' |
    'usd' | 'kb' | 'percent' | 'invocation' | 'merge' | 'has' | 'append' | 'metadata' |
    'label' | 'placeholder' | 'submit' | 'form' | 'style' | 'tokens' | 'modes' |
    'default' | 'assets' | 'kind' | 'source' | 'alt' | 'designSystem' | 'enum' | 'options' | 'approve' | 'reject' | 'roles' |
    'logo' | 'icon' | 'illustration' | 'font' | 'texture' | 'format' | 'currency' | 'locale' |
    // Everyday content words that happen to be keywords elsewhere in the
    // grammar. A field called `title` or `date` is far more common than a
    // collision here, and backticks remain the escape hatch for the rest.
    'title' | 'content' | 'date' | 'type' | 'image' | 'video' | 'color' |
    'key' | 'password' | 'public' | 'height' | 'width' | 'step' | 'data' | 'part' | 'follow' | 'hide' |
    'mcp' | 'tool' | 'description' | 'readOnly' | 'destructive' | 'idempotent' |
    'localization' | 'translation' | 'locales';

Identifier returns string:
    ID | ESCAPED_ID;

terminal DECIMAL returns number: /[+-]?\d+\.\d+/;

IdentityDeclaration returns IdentityDeclaration:
    'identity' name=Identifier ('identity' identity=STRING)? '{'
        claims+=IdentityClaim*
    '}';

IdentityClaim returns IdentityClaim:
    'claim' name=ClaimName ':' valueType=TypeExpression many?='many'?;

ClaimName returns string:
    FieldName;

RoleDeclaration returns RoleDeclaration:
    'role' name=Identifier ('identity' identity=STRING)? '{'
        ('grants' capabilities+=[CapabilityDeclaration:Identifier] (',' capabilities+=[CapabilityDeclaration:Identifier])*)?
    '}';

CapabilityDeclaration returns CapabilityDeclaration:
    'capability' name=Identifier ('identity' identity=STRING)?;

PolicyDeclaration returns PolicyDeclaration:
    'policy' name=Identifier ('identity' identity=STRING)? '{'
        'principal' principal=[IdentityDeclaration:Identifier]
        'role' role=[RoleDeclaration:Identifier]
        'authorizes' resources+=[AuthorizableDeclaration:Identifier] (',' resources+=[AuthorizableDeclaration:Identifier])*
    '}';

AuthenticationDeclaration returns AuthenticationDeclaration:
    'authentication' name=Identifier ('identity' identity=STRING)? '{'
        'principal' principal=[IdentityDeclaration:Identifier]
        providers+=AuthenticationProviderDeclaration+
        presentation=AuthenticationPresentationDeclaration?
        session=AuthenticationSessionDeclaration
    '}';

AuthenticationPresentationDeclaration returns AuthenticationPresentationDeclaration:
    'presentation' '{'
        'brand' brand=STRING
        'signInTitle' signInTitle=STRING
        'signInCopy' signInCopy=STRING
        'signInSubmit' signInSubmit=STRING
        'createAccount' createAccount=STRING
        'signUpTitle' signUpTitle=STRING
        'signUpCopy' signUpCopy=STRING
        'signUpSubmit' signUpSubmit=STRING
        'existingAccount' existingAccount=STRING
        'identifierLabel' identifierLabel=STRING
        'passwordLabel' passwordLabel=STRING
        'signOut' signOut=STRING
    '}';

AuthenticationProviderDeclaration returns AuthenticationProviderDeclaration:
    PasswordAuthenticationProviderDeclaration | OidcAuthenticationProviderDeclaration;

PasswordAuthenticationProviderDeclaration returns PasswordAuthenticationProviderDeclaration:
    'provider' 'password' name=Identifier '{'
        'identifier' identifier=ClaimName
        'input' identifierInput=Identifier
        requireVerifiedIdentifier?='verifyIdentifier'?
        passwordReset?='passwordReset'?
        'minimumLength' minimumLength=SIGNED_INT
        'maximumLength' maximumLength=SIGNED_INT
    '}';

OidcAuthenticationProviderDeclaration returns OidcAuthenticationProviderDeclaration:
    'provider' 'oidc' name=Identifier '{'
        'issuer' issuer=STRING
        'clientId' clientIdConfigurationKey=ConfigurationKey
        'clientSecret' clientSecretConfigurationKey=ConfigurationKey
        'scopes' scopes+=STRING (',' scopes+=STRING)*
        'accountLinking' accountLinking='explicit'
    '}';

AuthenticationSessionDeclaration returns AuthenticationSessionDeclaration:
    'session' name=Identifier '{'
        'transport' transport=('cookie' | 'bearer')
        ('cookieName' cookieName=STRING)?
        'sameSite' sameSite=('strict' | 'lax' | 'none')
        'idleTimeoutSeconds' idleTimeoutSeconds=SIGNED_INT
        'absoluteTimeoutSeconds' absoluteTimeoutSeconds=SIGNED_INT
        'rotateOn' rotateOn+=('login' | 'privilegeChange' | 'passwordChange')
            (',' rotateOn+=('login' | 'privilegeChange' | 'passwordChange'))*
    '}';

AuthorizationRelationshipDeclaration returns AuthorizationRelationshipDeclaration:
    'relationship' name=Identifier ('identity' identity=STRING)? '{'
        'resource' resource=[EntityDeclaration:Identifier]
        ('subject' 'principal' principal=[IdentityDeclaration:Identifier] | 'subject' 'resource' subjectResource=[EntityDeclaration:Identifier])
        'field' field=FieldName
        'cardinality' cardinality=('one' | 'optionalOne' | 'many')
        'mutability' mutability=('immutable' | 'transferable' | 'mutable')
        ('onCreate' onCreate=('principal' | 'input' | 'derived'))?
    '}';

AuthorizationRule returns AuthorizationRule:
    EveryoneAuthorizationRule | AuthenticatedAuthorizationRule | RoleAuthorizationRule |
    ScopedRoleAuthorizationRule | RelationshipAuthorizationRule | ConditionAuthorizationRule | IncludedPermissionAuthorizationRule |
    RelatedPermissionAuthorizationRule;

EveryoneAuthorizationRule returns EveryoneAuthorizationRule:
    effect=('allow' | 'deny') 'everyone';

AuthenticatedAuthorizationRule returns AuthenticatedAuthorizationRule:
    effect=('allow' | 'deny') 'authenticated';

RoleAuthorizationRule returns RoleAuthorizationRule:
    effect=('allow' | 'deny') 'role' role=[RoleDeclaration:Identifier];

ScopedRoleAuthorizationRule returns ScopedRoleAuthorizationRule:
    effect=('allow' | 'deny') 'scoped' 'role' role=[RoleDeclaration:Identifier]
    'by' relationship=[AuthorizationRelationshipDeclaration:Identifier];

RelationshipAuthorizationRule returns RelationshipAuthorizationRule:
    effect=('allow' | 'deny') 'relationship' relationship=[AuthorizationRelationshipDeclaration:Identifier];

ConditionAuthorizationRule returns ConditionAuthorizationRule:
    effect=('allow' | 'deny') 'when' condition=Expression;

IncludedPermissionAuthorizationRule returns IncludedPermissionAuthorizationRule:
    effect=('allow' | 'deny') 'permission' permission=[PermissionDeclaration:Identifier];

RelatedPermissionAuthorizationRule returns RelatedPermissionAuthorizationRule:
    effect=('allow' | 'deny') 'related' relationship=[AuthorizationRelationshipDeclaration:Identifier]
    'permission' permission=[PermissionDeclaration:Identifier];

AuthorizationRestriction returns AuthorizationRestriction:
    'restrict' 'when' condition=Expression;

PermissionDeclaration returns PermissionDeclaration:
    'permission' name=Identifier ('identity' identity=STRING)? 'on' resource=[EntityDeclaration:Identifier] '{'
        (rules+=AuthorizationRule | restrictions+=AuthorizationRestriction)*
        (hasReadFields?='read' 'fields' '[' (readFields+=FieldName (',' readFields+=FieldName)*)? ']')?
        (hasWriteFields?='write' 'fields' '[' (writeFields+=FieldName (',' writeFields+=FieldName)*)? ']')?
    '}';

AuthorizationAssignment returns AuthorizationAssignment:
    'assign' relationship=[AuthorizationRelationshipDeclaration:Identifier] 'from' 'principal';

AuthorizationTransfer returns AuthorizationTransfer:
    'transfer' relationship=[AuthorizationRelationshipDeclaration:Identifier] 'to' input=FieldName;

AuthorizationOperationDeclaration returns AuthorizationOperationDeclaration:
    'authorization' name=Identifier ('identity' identity=STRING)? '{'
        'operation' operation=[AuthorizableDeclaration:Identifier]
        'permission' permission=[PermissionDeclaration:Identifier]
        (selectorKind='collection' resource=[EntityDeclaration:Identifier] |
         // The operation makes a new record; its permission is checked against
         // the inputs and the fields its assignments fill.
         selectorKind='create' resource=[EntityDeclaration:Identifier] |
         selectorKind='resource' resource=[EntityDeclaration:Identifier] 'by' keyInput=FieldName |
         selectorKind='parent' resource=[EntityDeclaration:Identifier] 'by' keyInput=FieldName)
        assignments+=AuthorizationAssignment*
        transfers+=AuthorizationTransfer*
    '}';

ViewDeclaration returns ViewDeclaration:
    'view' name=Identifier ('identity' identity=STRING)? '{'
        'title' title=STRING
        'data' data=[ViewDataDeclaration:Identifier]
        ('data' moreData+=ViewDataSource)*
        (('renders' components+=[ComponentDeclaration:Identifier] (',' components+=[ComponentDeclaration:Identifier])*) | renderTree+=RenderNode+)?
    '}';

ViewDataSource returns ViewDataSource:
    source=[ViewDataDeclaration:Identifier] 'as' name=FieldName;

LayoutDeclaration returns LayoutDeclaration:
    ('shellLayout' | 'layout') name=Identifier ('identity' identity=STRING)? '{'
        ('region' regions+=Identifier)+
        placements+=LayoutPlacement+
    '}';

LayoutPlacement returns LayoutPlacement:
    'place' view=[ViewDeclaration:Identifier] 'in' region=Identifier;

NavigationDeclaration returns NavigationDeclaration:
    'navigation' name=Identifier ('identity' identity=STRING)? '{'
        'layout' layout=[LayoutDeclaration:Identifier]
        'start' startRoute=Identifier
        ('presentation' presentation=('embedded' | 'tabs') placement=('top' | 'bottom'))?
        routes+=RouteDeclaration+
    '}';

RouteDeclaration returns RouteDeclaration:
    'route' name=Identifier 'at' path=STRING 'view' view=[ViewDeclaration:Identifier]
    ('label' label=STRING)?
    // Reachable without signing in.
    (isPublic?='public')?
    ('requires' requiredCapability=[CapabilityDeclaration:Identifier])?
    (tab?='tab' ('for' tabRoles+=[RoleDeclaration:Identifier] (',' tabRoles+=[RoleDeclaration:Identifier])*)?)?;

hidden terminal WS: /\s+/;
hidden terminal COMMENT: /#[^\n\r]*/;
terminal ID: /[A-Za-z][A-Za-z0-9_]*/;
terminal ESCAPED_ID: /`[A-Za-z][A-Za-z0-9_]*`/;
terminal SIGNED_INT returns number: /-?[0-9]+/;
terminal STRING: /"(\\.|[^"\\])*"/;
