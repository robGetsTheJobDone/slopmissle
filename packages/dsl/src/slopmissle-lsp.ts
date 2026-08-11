import { AstUtils, CstUtils, GrammarUtils, isReference, type AstNode, type AstNodeDescription, type LangiumDocument, type ReferenceInfo } from "langium";
import {
  AbstractSemanticTokenProvider,
  AbstractFormatter,
  AbstractInlayHintProvider,
  AstNodeHoverProvider,
  DefaultCompletionProvider,
  DefaultNodeKindProvider,
  Formatting,
  type CodeActionProvider,
  type CompletionContext,
  type CompletionValueItem,
  type InlayHintAcceptor,
  type LangiumServices,
  type SignatureHelpProvider,
  type SemanticTokenAcceptor,
} from "langium/lsp";
import {
  CompletionItemKind,
  CodeActionKind,
  InlayHintKind,
  InsertTextFormat,
  SymbolKind,
  type CancellationToken,
  type CodeAction,
  type CodeActionParams,
  type CompletionItem,
  type CompletionList,
  type CompletionParams,
  type SignatureHelp,
  type SignatureHelpParams,
} from "vscode-languageserver";
import { SlopmissleAstReflection } from "./generated/ast.js";

const functionTypes = new Set([
  "ActionDeclaration",
  "AuthorizationOperationDeclaration",
  "ExternFunctionDeclaration",
  "ExternHandlerDeclaration",
  "FunctionDeclaration",
  "JobDeclaration",
  "MutationDeclaration",
  "QueryDeclaration",
]);
const expressionCallableTypes = new Set(["ExternFunctionDeclaration", "FunctionDeclaration"]);

const eventTypes = new Set(["EventDeclaration", "WebhookDeclaration"]);
const namespaceTypes = new Set([
  "Application",
  "DeploymentDeclaration",
  "LayoutDeclaration",
  "ModuleDeclaration",
  "NavigationDeclaration",
  "PersistenceDeclaration",
]);

const astReflection = new SlopmissleAstReflection();

const declarationSnippets: Record<string, { label: string; detail: string; body: string }> = {
  configuration: {
    label: "configuration declaration",
    detail: "Typed environment-scoped configuration",
    body: "configuration ${1:Name}: ${2|string,boolean,integer,url,duration|} key \"${3:ENVIRONMENT_KEY}\" scope ${4:production}",
  },
  feature: {
    label: "feature declaration",
    detail: "Typed feature flag with rollout policy",
    body: "feature ${1:FlagName} {\n\ttype ${2|boolean,string,integer|}\n\tdefault ${3:false}\n\trollout ${4:100} percent\n\tkey ${5|global,principal,tenant|}\n\twhenUnavailable ${6|useDefault,fail|}\n}",
  },
};

const symbolKinds: Record<string, SymbolKind> = {
  Application: SymbolKind.Namespace,
  ModuleDeclaration: SymbolKind.Module,
  EntityDeclaration: SymbolKind.Struct,
  TypeDeclaration: SymbolKind.TypeParameter,
  FieldDeclaration: SymbolKind.Field,
  ObjectTypeField: SymbolKind.Field,
  EventField: SymbolKind.Field,
  ComponentProp: SymbolKind.Property,
  LocalStateField: SymbolKind.Property,
  IdentityClaim: SymbolKind.Property,
  FunctionDeclaration: SymbolKind.Function,
  ExternFunctionDeclaration: SymbolKind.Function,
  ExternHandlerDeclaration: SymbolKind.Function,
  IntegrationOperation: SymbolKind.Method,
  QueryDeclaration: SymbolKind.Function,
  MutationDeclaration: SymbolKind.Function,
  ActionDeclaration: SymbolKind.Method,
  JobDeclaration: SymbolKind.Function,
  EventDeclaration: SymbolKind.Event,
  WebhookDeclaration: SymbolKind.Event,
  SubscriptionDeclaration: SymbolKind.Event,
  ComponentDeclaration: SymbolKind.Interface,
  ViewDeclaration: SymbolKind.Object,
  LayoutDeclaration: SymbolKind.Namespace,
  NavigationDeclaration: SymbolKind.Namespace,
  RoleDeclaration: SymbolKind.EnumMember,
  CapabilityDeclaration: SymbolKind.EnumMember,
  ConfigurationDeclaration: SymbolKind.Constant,
  FeatureFlagDeclaration: SymbolKind.Boolean,
  PersistenceDeclaration: SymbolKind.Namespace,
  DeploymentDeclaration: SymbolKind.Package,
  TargetDeclaration: SymbolKind.Package,
  WorkflowDeclaration: SymbolKind.Object,
  ProcessDeclaration: SymbolKind.Object,
  OutboxDeclaration: SymbolKind.Object,
  ScheduleDeclaration: SymbolKind.Event,
  QueryParameter: SymbolKind.Variable,
  MutationParameter: SymbolKind.Variable,
  MutationInput: SymbolKind.Variable,
  ExternParameter: SymbolKind.Variable,
};

const completionKinds: Partial<Record<SymbolKind, CompletionItemKind>> = {
  [SymbolKind.Namespace]: CompletionItemKind.Module,
  [SymbolKind.Module]: CompletionItemKind.Module,
  [SymbolKind.Struct]: CompletionItemKind.Struct,
  [SymbolKind.TypeParameter]: CompletionItemKind.TypeParameter,
  [SymbolKind.Field]: CompletionItemKind.Field,
  [SymbolKind.Property]: CompletionItemKind.Property,
  [SymbolKind.Function]: CompletionItemKind.Function,
  [SymbolKind.Method]: CompletionItemKind.Method,
  [SymbolKind.Event]: CompletionItemKind.Event,
  [SymbolKind.Interface]: CompletionItemKind.Interface,
  [SymbolKind.Object]: CompletionItemKind.Class,
  [SymbolKind.EnumMember]: CompletionItemKind.EnumMember,
  [SymbolKind.Constant]: CompletionItemKind.Constant,
  [SymbolKind.Boolean]: CompletionItemKind.Value,
  [SymbolKind.Package]: CompletionItemKind.Module,
  [SymbolKind.Variable]: CompletionItemKind.Variable,
};

const nodeType = (node: AstNode | AstNodeDescription): string => "$type" in node ? node.$type : node.type;

export class SlopmissleNodeKindProvider extends DefaultNodeKindProvider {
  override getSymbolKind(node: AstNode | AstNodeDescription): SymbolKind {
    return symbolKinds[nodeType(node)] ?? (nodeType(node).endsWith("Declaration") ? SymbolKind.Class : SymbolKind.Variable);
  }

  override getCompletionItemKind(node: AstNode | AstNodeDescription): CompletionItemKind {
    return completionKinds[this.getSymbolKind(node)] ?? CompletionItemKind.Reference;
  }
}

export class SlopmissleCompletionProvider extends DefaultCompletionProvider {
  protected override createReferenceCompletionItem(node: AstNodeDescription, referenceInfo: ReferenceInfo, context: CompletionContext): CompletionValueItem {
    const item = super.createReferenceCompletionItem(node, referenceInfo, context);
    return { ...item, detail: words(node.type) };
  }

  override async getCompletion(document: LangiumDocument, params: CompletionParams, cancelToken?: CancellationToken): Promise<CompletionList | undefined> {
    const completion = await super.getCompletion(document, params, cancelToken);
    if (!completion) return completion;
    const snippets = completion.items.flatMap((item): CompletionItem[] => {
      const snippet = declarationSnippets[String(item.label)];
      if (!snippet) return [];
      const textEdit = item.textEdit && "newText" in item.textEdit
        ? { ...item.textEdit, newText: snippet.body }
        : undefined;
      return [{
        ...item,
        label: snippet.label,
        filterText: String(item.label),
        detail: snippet.detail,
        kind: CompletionItemKind.Snippet,
        ...(textEdit ? { textEdit } : { insertText: snippet.body }),
        insertTextFormat: InsertTextFormat.Snippet,
        sortText: `0_${String(item.label)}`,
      }];
    });
    return { ...completion, items: [...snippets, ...completion.items] };
  }
}

export class SlopmissleFormatter extends AbstractFormatter {
  protected format(node: AstNode): void {
    const formatter = this.getNodeFormatter(node);
    formatter.keywords(",").prepend(Formatting.noSpace()).append(Formatting.oneSpace());
    formatter.keywords(":").prepend(Formatting.noSpace()).append(Formatting.oneSpace());
    formatter.keywords("=", "==", "!=", "<", "<=", ">", ">=", "+", "-", "*", "/", "->").surround(Formatting.oneSpace());

    const open = formatter.keyword("{");
    const close = formatter.keyword("}");
    open.prepend(Formatting.oneSpace()).append(Formatting.newLine());
    close.prepend(Formatting.newLine());
    formatter.interior(open, close).prepend(Formatting.indent());

    if (node.$type === "Model") {
      const record = node as AstNode & { declarations?: AstNode[]; modules?: AstNode[]; targets?: AstNode[] };
      formatter.nodes(...(record.declarations ?? []), ...(record.modules ?? []), ...(record.targets ?? []))
        .prepend(Formatting.newLine({ allowMore: true }));
    }
  }
}

function tokenTypeForNode(node: AstNode): string {
  if (functionTypes.has(node.$type)) return "function";
  if (eventTypes.has(node.$type)) return "event";
  if (namespaceTypes.has(node.$type)) return "namespace";
  if (node.$type.includes("Parameter")) return "parameter";
  if (node.$type.includes("Field") || node.$type.includes("Property")) return "property";
  if (node.$type === "TypeDeclaration") return "type";
  if (node.$type.endsWith("Declaration")) return "class";
  return "variable";
}

function tokenTypeForReference(property: string): string {
  if (/event/i.test(property)) return "event";
  if (/handler|function|operation|query|mutation|action|job|workflow/i.test(property)) return "function";
  if (/field|property/i.test(property)) return "property";
  if (/type|entity|source|target|store|persistence|adapter|deployment|component|view|layout/i.test(property)) return "type";
  return "variable";
}

export class SlopmissleSemanticTokenProvider extends AbstractSemanticTokenProvider {
  protected highlightElement(node: AstNode, accept: SemanticTokenAcceptor): void {
    const record = node as AstNode & Record<string, unknown>;
    if (typeof record.name === "string") {
      accept({ node, property: "name" as never, type: tokenTypeForNode(node), modifier: "declaration" });
    }

    for (const [property, value] of Object.entries(record)) {
      if (property.startsWith("$") || property === "name") continue;
      if (isReference(value)) {
        accept({ node, property: property as never, type: tokenTypeForReference(property) });
        continue;
      }
      if (Array.isArray(value)) {
        value.forEach((item, index) => {
          if (isReference(item)) {
            accept({ node, property: property as never, index, type: tokenTypeForReference(property) });
          } else if (typeof item === "string" && property === "states") {
            accept({ node, property: property as never, index, type: "enumMember", modifier: "declaration" });
          }
        });
      }
    }

    for (const property of ["startState", "state", "from", "to", "target"]) {
      if (typeof record[property] === "string") {
        accept({ node, property: property as never, type: "enumMember" });
      }
    }
    for (const property of ["field", "keyField", "documentId"]) {
      if (typeof record[property] === "string") {
        accept({ node, property: property as never, type: "property" });
      }
    }
    if (typeof record.operation === "string") {
      accept({ node, property: "operation" as never, type: "method" });
    }
    if (node.$type === "PrimitiveType" && typeof record.primitive === "string") {
      accept({ node, property: "primitive" as never, type: "type" });
    }
    if (node.$type === "PathExpression" && typeof record.root === "string") {
      accept({ node, property: "root" as never, type: "variable" });
      if (Array.isArray(record.segments)) {
        record.segments.forEach((_, index) => accept({ node, property: "segments" as never, index, type: "property" }));
      }
    }
  }
}

function words(value: string): string {
  return value
    .replace(/Declaration$/, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase();
}

function referenceText(value: unknown): string | undefined {
  return isReference(value) ? value.$refText : undefined;
}

function namedChildren(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (typeof item !== "object" || item === null) return [];
    const name = (item as Record<string, unknown>).name;
    return typeof name === "string" ? [name] : [];
  });
}

export function renderSlopmissleType(value: unknown): string | undefined {
  if (!value || typeof value !== "object") return undefined;
  const type = value as AstNode & Record<string, unknown>;
  switch (type.$type) {
    case "PrimitiveType": return String(type.primitive);
    case "NamedType": return referenceText(type.target) ?? "unknown";
    case "ReferenceType": return `reference<${referenceText(type.entity) ?? "unknown"}>`;
    case "ListType": return `list<${renderSlopmissleType(type.item) ?? "unknown"}>`;
    case "OptionalType": return `optional<${renderSlopmissleType(type.value) ?? "unknown"}>`;
    case "UnionType": return `union<${Array.isArray(type.members) ? type.members.map((member) => renderSlopmissleType(member) ?? "unknown").join(", ") : ""}>`;
    case "ObjectType": return `object { ${Array.isArray(type.fields) ? type.fields.map((field) => {
      const record = field as Record<string, unknown>;
      return `${String(record.name)}: ${renderSlopmissleType(record.valueType) ?? "unknown"}`;
    }).join(", ") : ""} }`;
    case "StringLiteralType": return JSON.stringify(type.value);
    case "IntegerLiteralType":
    case "DecimalLiteralType":
    case "BooleanLiteralType": return String(type.value);
    case "NullLiteralType": return "null";
    default: return undefined;
  }
}

function parameterSignature(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const parameter = item as Record<string, unknown>;
    if (typeof parameter.name !== "string") return [];
    const suffix = parameter.required === false ? "?" : "";
    return [`${parameter.name}${suffix}: ${renderSlopmissleType(parameter.valueType) ?? "unknown"}`];
  });
}

export function slopmissleAppSignature(node: AstNode): string | undefined {
  const record = node as AstNode & Record<string, unknown>;
  if (typeof record.name !== "string") return undefined;
  const parameters = parameterSignature(record.parameters ?? record.inputs);
  const result = renderSlopmissleType(record.resultType)
    ?? (record.result && typeof record.result === "object" ? renderSlopmissleType((record.result as Record<string, unknown>).valueType) : undefined);
  if (!functionTypes.has(node.$type) && node.$type !== "IntegrationOperation") return undefined;
  return `${record.name}(${parameters.join(", ")})${result ? `: ${result}` : ""}`;
}

export function describeSlopmissleNode(node: AstNode): string | undefined {
  const record = node as AstNode & Record<string, unknown>;
  const name = typeof record.name === "string" ? record.name : undefined;
  if (!name && !node.$type.endsWith("Declaration")) return undefined;
  const signature = slopmissleAppSignature(node);
  const title = signature
    ? `**${words(node.$type)}** \`${signature}\``
    : name
      ? `**${words(node.$type)}** \`${name}\``
      : `**${words(node.$type)}**`;
  const details: string[] = [];
  if (typeof record.description === "string" && record.description.length > 0) details.push(record.description);
  if (typeof record.identity === "string") details.push(`Stable identity: \`${record.identity}\``);

  const fields = namedChildren(record.fields);
  if (fields.length > 0) details.push(`Fields: ${fields.map((field) => `\`${field}\``).join(", ")}`);
  const parameters = parameterSignature(record.parameters ?? record.inputs);
  if (!signature && parameters.length > 0) details.push(`Parameters: ${parameters.map((parameter) => `\`${parameter}\``).join(", ")}`);
  if (Array.isArray(record.states) && record.states.every((state) => typeof state === "string")) {
    details.push(`States: ${(record.states as string[]).map((state) => `\`${state}\``).join(" → ")}`);
  }

  const source = referenceText(record.source) ?? referenceText(record.entity) ?? referenceText(record.target);
  if (source) details.push(`Uses: \`${source}\``);
  const handler = referenceText(record.handler);
  if (handler) details.push(`Handler: \`${handler}\``);
  const workflow = referenceText(record.workflow);
  if (workflow) details.push(`Workflow: \`${workflow}\``);
  const resultType = renderSlopmissleType(record.resultType);
  if (!signature && resultType) details.push(`Returns: \`${resultType}\``);

  for (const property of ["valueKind", "cardinality", "timing", "expression", "timezone", "protocol", "dialect", "purity", "determinism", "consistency", "backoff"]) {
    const value = record[property];
    if (typeof value === "string" && value.length > 0) details.push(`${words(property)}: \`${value}\``);
  }
  if (typeof record.transactional === "boolean" && record.transactional) details.push("Transactional: `true`");
  if (typeof record.secret === "boolean") details.push(`Secret: \`${String(record.secret)}\``);
  if (typeof record.retries === "number") details.push(`Retries: \`${record.retries}\``);
  if (node.$type === "FeatureFlagDeclaration") {
    const defaultValue = record.defaultString ?? record.defaultInteger ?? record.defaultBoolean;
    if (defaultValue !== undefined) details.push(`Default: \`${String(defaultValue)}\``);
    if (typeof record.rolloutPercentage === "number") details.push(`Rollout: \`${record.rolloutPercentage}%\``);
    if (typeof record.targeting === "string") details.push(`Targeting: \`${record.targeting}\``);
    if (typeof record.unavailable === "string") details.push(`Provider failure: \`${record.unavailable}\``);
    if (Array.isArray(record.overrides) && record.overrides.length > 0) {
      const environments = record.overrides.flatMap((override) => {
        if (!override || typeof override !== "object") return [];
        const environment = (override as Record<string, unknown>).environment;
        return typeof environment === "string" ? [environment] : [];
      });
      if (environments.length > 0) details.push(`Environment overrides: ${environments.map((environment) => `\`${environment}\``).join(", ")}`);
    }
  }
  if (node.$type === "ConfigurationDeclaration") {
    if (typeof record.environmentKey === "string") details.push(`Environment key: \`${record.environmentKey}\``);
    if (Array.isArray(record.environmentScopes) && record.environmentScopes.length > 0) {
      details.push(`Environment scopes: ${(record.environmentScopes as string[]).map((scope) => `\`${scope}\``).join(", ")}`);
    }
    if (record.secret !== true) {
      const defaultValue = record.defaultString ?? record.defaultInteger ?? record.defaultBoolean;
      if (defaultValue !== undefined) details.push(`Default: \`${String(defaultValue)}\``);
    }
  }
  return [title, ...details].join("\n\n");
}

export class SlopmissleHoverProvider extends AstNodeHoverProvider {
  protected getAstNodeHoverContent(node: AstNode): string | undefined {
    return describeSlopmissleNode(node);
  }
}

function callableFor(node: AstNode, services?: LangiumServices): AstNode | undefined {
  const call = AstUtils.getContainerOfType(node, (candidate): candidate is AstNode & { $type: "CallExpression" } => candidate.$type === "CallExpression");
  if (call) {
    const callee = (call as AstNode & { callee?: { ref?: AstNode; $refText?: string } }).callee;
    const root = AstUtils.findRootNode(call);
    // Parser-only tests and other detached AST consumers have no document, so
    // asking Langium's lazy reference to link would only log an error. Resolve
    // locally in that case; real workspace documents use the linked identity.
    if ((root as AstNode & { $document?: unknown }).$document && callee?.ref) return callee.ref;
    const name = callee?.$refText;
    if (!name) return undefined;
    const local = AstUtils.streamAst(root).find((candidate) => {
      const record = candidate as AstNode & Record<string, unknown>;
      return expressionCallableTypes.has(candidate.$type) && record.name === name;
    });
    if (local || !services) return local;
    const description = services.shared.workspace.IndexManager.allElements().find((candidate) => expressionCallableTypes.has(candidate.type) && candidate.name === name);
    if (!description) return undefined;
    const document = services.shared.workspace.LangiumDocuments.getDocument(description.documentUri);
    return document ? services.workspace.AstNodeLocator.getAstNode(document.parseResult.value, description.path) : undefined;
  }
  const queryCall = AstUtils.getContainerOfType(node, (candidate): candidate is AstNode & { $type: "QueryMutationStatement" } => candidate.$type === "QueryMutationStatement");
  const query = queryCall ? (queryCall as AstNode & { query?: { ref?: AstNode } }).query?.ref : undefined;
  return query;
}

function activeParameter(node: AstNode, document: LangiumDocument, offset: number): number {
  const call = AstUtils.getContainerOfType(node, (candidate): candidate is AstNode => candidate.$type === "CallExpression" || candidate.$type === "QueryMutationStatement");
  if (!call?.$cstNode) return 0;
  const text = document.textDocument.getText().slice(call.$cstNode.offset, offset);
  const opening = text.indexOf("(");
  if (opening < 0) return 0;
  let depth = 0;
  let parameter = 0;
  let quote: string | undefined;
  for (const character of text.slice(opening + 1)) {
    if (quote) {
      if (character === quote) quote = undefined;
      continue;
    }
    if (character === '"' || character === "'") { quote = character; continue; }
    if (character === "(" || character === "[" || character === "{") depth += 1;
    else if (character === ")" || character === "]" || character === "}") depth = Math.max(0, depth - 1);
    else if (character === "," && depth === 0) parameter += 1;
  }
  return parameter;
}

export class SlopmissleSignatureHelpProvider implements SignatureHelpProvider {
  readonly signatureHelpOptions = { triggerCharacters: ["("], retriggerCharacters: [","] };

  constructor(private readonly services?: LangiumServices) {}

  provideSignatureHelp(document: LangiumDocument, params: SignatureHelpParams, _cancelToken?: CancellationToken): SignatureHelp | undefined {
    const cst = document.parseResult.value.$cstNode;
    if (!cst) return undefined;
    const offset = document.textDocument.offsetAt(params.position);
    const leaf = CstUtils.findLeafNodeAtOffset(cst, offset);
    if (!leaf) return undefined;
    const callable = callableFor(leaf.astNode, this.services);
    if (!callable) return undefined;
    const signature = slopmissleAppSignature(callable);
    if (!signature) return undefined;
    const record = callable as AstNode & Record<string, unknown>;
    const parameters = parameterSignature(record.parameters ?? record.inputs);
    return {
      signatures: [{
        label: signature,
        parameters: parameters.map((label) => ({ label })),
        ...(describeSlopmissleNode(callable) ? { documentation: describeSlopmissleNode(callable)! } : {}),
      }],
      activeSignature: 0,
      activeParameter: Math.min(activeParameter(leaf.astNode, document, offset), Math.max(0, parameters.length - 1)),
    };
  }
}

export class SlopmissleInlayHintProvider extends AbstractInlayHintProvider {
  constructor(private readonly services?: LangiumServices) { super(); }

  computeInlayHint(node: AstNode, accept: InlayHintAcceptor): void {
    if (node.$type !== "CallExpression" && node.$type !== "QueryMutationStatement") return;
    const callable = callableFor(node, this.services);
    if (!callable) return;
    const call = node as AstNode & Record<string, unknown>;
    const declaration = callable as AstNode & Record<string, unknown>;
    const arguments_ = Array.isArray(call.arguments) ? call.arguments : [];
    const parameters = Array.isArray(declaration.parameters)
      ? declaration.parameters
      : Array.isArray(declaration.inputs)
        ? declaration.inputs
        : [];
    arguments_.forEach((argument, index) => {
      const parameter = parameters[index] as Record<string, unknown> | undefined;
      const argumentNode = argument as AstNode;
      if (typeof parameter?.name !== "string" || !argumentNode.$cstNode) return;
      accept({
        position: argumentNode.$cstNode.range.start,
        label: `${parameter.name}:`,
        kind: InlayHintKind.Parameter,
        paddingRight: true,
      });
    });
  }
}

function slug(value: string): string {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase();
}

export function stableIdentityFor(node: AstNode): string | undefined {
  const record = node as AstNode & Record<string, unknown>;
  const properties = astReflection.getTypeMetaData(node.$type).properties;
  if (!("identity" in properties) || !("name" in properties) || typeof record.name !== "string" || typeof record.identity === "string") return undefined;
  const prefix = node.$type === "Model" ? "app" : slug(node.$type.replace(/Declaration$/, ""));
  return `${prefix}.${slug(record.name)}`;
}

export class SlopmissleCodeActionProvider implements CodeActionProvider {
  getCodeActions(document: LangiumDocument, params: CodeActionParams, _cancelToken?: CancellationToken): CodeAction[] | undefined {
    const actions: CodeAction[] = [];
    const text = document.textDocument.getText();
    for (const diagnostic of params.context.diagnostics) {
      const offset = document.textDocument.offsetAt(diagnostic.range.start);
      const linePrefix = text.slice(text.lastIndexOf("\n", Math.max(0, offset - 1)) + 1, offset);
      if (/:\s*$/u.test(linePrefix)) {
        actions.push({
          title: "Use string as the missing field type",
          kind: CodeActionKind.QuickFix,
          diagnostics: [diagnostic],
          isPreferred: true,
          edit: { changes: { [params.textDocument.uri]: [{ range: { start: diagnostic.range.start, end: diagnostic.range.start }, newText: "string " }] } },
        });
      }
    }

    const structuralText = text.replace(/"(?:\\.|[^"\\])*"/gu, "\"\"").replace(/#.*$/gmu, "");
    const missingBraces = Math.max(0, [...structuralText].filter((character) => character === "{").length - [...structuralText].filter((character) => character === "}").length);
    if (params.context.diagnostics.length > 0 && missingBraces > 0) {
      const end = document.textDocument.positionAt(text.length);
      actions.push({
        title: `Insert ${missingBraces === 1 ? "missing closing brace" : `${missingBraces} missing closing braces`}`,
        kind: CodeActionKind.QuickFix,
        diagnostics: params.context.diagnostics,
        edit: { changes: { [params.textDocument.uri]: [{ range: { start: end, end }, newText: `${text.endsWith("\n") ? "" : "\n"}${"}\n".repeat(missingBraces)}` }] } },
      });
    }

    const root = document.parseResult.value.$cstNode;
    if (!root) return actions.length > 0 ? actions : undefined;
    const leaf = CstUtils.findLeafNodeAtOffset(root, document.textDocument.offsetAt(params.range.start));
    if (!leaf) return actions.length > 0 ? actions : undefined;
    const declaration = AstUtils.getContainerOfType(leaf.astNode, (candidate): candidate is AstNode => stableIdentityFor(candidate) !== undefined);
    if (!declaration) return actions.length > 0 ? actions : undefined;
    const identity = stableIdentityFor(declaration);
    const nameNode = GrammarUtils.findNodeForProperty(declaration.$cstNode, "name");
    if (!identity || !nameNode) return actions.length > 0 ? actions : undefined;
    actions.push({
      title: `Add stable identity \"${identity}\"`,
      kind: CodeActionKind.RefactorRewrite,
      edit: {
        changes: {
          [params.textDocument.uri]: [{ range: { start: nameNode.range.end, end: nameNode.range.end }, newText: ` identity \"${identity}\"` }],
        },
      },
    });
    return actions;
  }
}
