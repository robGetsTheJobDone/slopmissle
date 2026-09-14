/**
 * Semantic copilot: turns a natural-language request into typed semantic edit
 * operations, repairs them against the grammar (`edit-resolution.ts`), and
 * validates the candidate source in the compiler worker before it ever reaches
 * the proposal drawer.
 */
import type { SemanticEditKind, SemanticEditRequest, WorkspaceModel } from "@slopmissle/dsl";
import type { CompilerClient } from "./compiler-client.js";
import type { CompileDiagnostic } from "./compiler-protocol.js";
import { resolveOperations, type ResolvedOperations } from "./edit-resolution.js";
import { errorMessage, type Proposer } from "./proposals.js";
import { missingPayloadFields, numericPayloadFields, semanticEditKinds } from "./semantic-edit-schema.js";
import { ownerDeclaration, type StudioState, type StudioStore } from "./store.js";

export const maximumRepairAttempts = 3;

export interface AiPlan { model: string; summary: string; assumptions: string[]; operations: SemanticEditRequest[] }
export interface AiFeedback { attempt: number; previousPlan?: AiPlan; candidateSource?: string; diagnostics: CompileDiagnostic[] }

export function aiContext(state: StudioState): Record<string, unknown> {
  const { model } = state;
  const selected = ownerDeclaration(model, state.selection.stableId);
  const connected = new Set(model.references.flatMap((reference) =>
    reference.from === selected?.id ? [reference.to] : reference.to === selected?.id ? [reference.from] : []));
  return {
    fileName: state.fileName,
    source: state.source,
    appStableId: model.app?.stableId ?? "app",
    target: state.target,
    selectedStableId: state.selection.stableId ?? null,
    selected: selected ? { stableId: selected.stableId, kind: selected.kind, name: selected.name, source: selected.source } : null,
    connectedDeclarations: model.declarations.filter((declaration) => connected.has(declaration.id))
      .map((declaration) => ({ stableId: declaration.stableId, kind: declaration.kind, name: declaration.name, source: declaration.source })),
    declarations: model.declarations.map((declaration) => ({ stableId: declaration.stableId, kind: declaration.kind, name: declaration.name })),
    renderNodes: model.declarations.flatMap((declaration) => flattenIds(declaration.ui)),
    targets: model.targets.map((target) => ({ name: target.name, dialect: target.dialect, template: target.template })),
  };
}

function flattenIds(nodes: WorkspaceModel["declarations"][number]["ui"]): Array<{ stableId: string; kind: string; path: string }> {
  return nodes.flatMap((node) => [{ stableId: node.stableId, kind: node.kind, path: node.path }, ...flattenIds(node.children)]);
}

/** Validate a planner operation envelope and coerce its numeric payload fields. */
export function planOperation(value: unknown, sourceVersion: number, index: number): SemanticEditRequest {
  if (!value || typeof value !== "object") throw new Error("The planner returned a malformed operation.");
  const record = value as Record<string, unknown>;
  const kind = record.kind as SemanticEditKind;
  if (!semanticEditKinds.includes(kind)) throw new Error(`Unsupported semantic edit kind: ${String(record.kind)}.`);
  if (typeof record.targetStableId !== "string" || !record.targetStableId) throw new Error(`${kind} needs a targetStableId.`);
  const raw = (record.payload && typeof record.payload === "object" ? record.payload : {}) as Record<string, unknown>;
  const payload: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(raw)) {
    if (entry === null || entry === undefined || entry === "") continue;
    payload[key] = (numericPayloadFields as readonly string[]).includes(key) ? Number(entry) : entry;
  }
  const missing = missingPayloadFields(kind, payload);
  if (missing.length) throw new Error(`${kind} requires payload.${missing.join(", payload.")}.`);
  return {
    operationId: typeof record.operationId === "string" && record.operationId ? record.operationId : `plan-${index}-${sourceVersion}`,
    kind,
    targetStableId: record.targetStableId,
    expectedSourceVersion: sourceVersion,
    payload,
  };
}

export function planOperations(plan: { operations?: unknown }, sourceVersion: number): SemanticEditRequest[] {
  if (!Array.isArray(plan.operations) || !plan.operations.length) throw new Error("The AI planner returned no semantic operations.");
  return plan.operations.map((operation, index) => planOperation(operation, sourceVersion, index));
}

export function repairedPlanLabels(model: string, summary: string, attempt: number): { status: string; title: string } {
  const passes = attempt - 1;
  const repaired = passes > 0 ? ` · repaired after ${passes} compiler pass${passes === 1 ? "" : "es"}` : "";
  return {
    status: `${model} produced a compiler-valid plan${repaired}`,
    title: summary || (passes > 0 ? `AI semantic proposal · compiler-repaired in ${attempt} attempts` : "AI semantic proposal"),
  };
}

export interface CopilotDependencies {
  store: StudioStore;
  client: CompilerClient;
  proposer: Proposer;
  fetchPlan(body: Record<string, unknown>): Promise<AiPlan>;
}

/** Plan → repair → validate loop. Returns the resolved operations that passed, if any. */
export async function planAndValidate(dependencies: CopilotDependencies, prompt: string): Promise<ResolvedOperations | undefined> {
  const { store, client, proposer } = dependencies;
  const startingVersion = store.getState().sourceVersion;
  let feedback: AiFeedback | undefined;
  for (let attempt = 1; attempt <= maximumRepairAttempts; attempt += 1) {
    const state = store.getState();
    if (state.sourceVersion !== startingVersion) throw new Error("The source changed while the AI was planning. Run the request again.");
    store.dispatch({
      type: "aiStatus",
      status: { tone: "working", text: feedback ? `Compiler rejected attempt ${attempt - 1}. Repairing (${attempt}/${maximumRepairAttempts})…` : `Asking the AI planner (${attempt}/${maximumRepairAttempts})…` },
    });
    const plan = await dependencies.fetchPlan({
      prompt,
      sourceVersion: state.sourceVersion,
      selectedStableId: state.selection.stableId ?? null,
      context: aiContext(state),
      ...(feedback ? { feedback } : {}),
    });
    if (store.getState().sourceVersion !== startingVersion) throw new Error("The source changed while the AI was planning. Run the request again.");
    let resolved: ResolvedOperations | undefined;
    let candidateSource: string | undefined;
    let diagnostics: CompileDiagnostic[] = [];
    try {
      resolved = resolveOperations(state.model, planOperations(plan, state.sourceVersion));
      const edited = await client.edit(state.source, state.sourceVersion, resolved.operations);
      candidateSource = edited.source;
      diagnostics = (await client.compile(edited.source, state.sourceVersion, "ai-validation")).diagnostics;
    } catch (error) {
      diagnostics = [{ code: "SEMANTIC_PATCH_FAILED", message: errorMessage(error) }];
    }
    if (!diagnostics.length && resolved) {
      const labels = repairedPlanLabels(plan.model, plan.summary, attempt);
      const assumptions = [...plan.assumptions, ...resolved.assumptions];
      await proposer.propose(labels.title, "ai", { operations: resolved.operations, assumptions });
      store.dispatch({ type: "aiStatus", status: { tone: "ready", text: labels.status } });
      return { operations: resolved.operations, assumptions };
    }
    feedback = { attempt, previousPlan: plan, ...(candidateSource === undefined ? {} : { candidateSource }), diagnostics };
  }
  throw new Error(`The AI could not repair its proposal after ${maximumRepairAttempts} attempts: ${(feedback?.diagnostics ?? []).map((item) => item.message).join(" · ")}`);
}

export async function fetchAiPlan(body: Record<string, unknown>): Promise<AiPlan> {
  const response = await fetch("/api/ai/plan", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const result = await response.json() as AiPlan & { error?: string };
  if (!response.ok) throw new Error(result.error || `AI request failed (${response.status}).`);
  return result;
}

export interface CopilotElements { prompt: HTMLTextAreaElement; propose: HTMLButtonElement; status: HTMLElement; examples: NodeListOf<HTMLButtonElement> }

export function mountCopilot(dependencies: CopilotDependencies, elements: CopilotElements): { dispose(): void } {
  const { store } = dependencies;
  const run = async () => {
    const prompt = elements.prompt.value.trim();
    if (!prompt) return;
    elements.propose.disabled = true;
    try {
      await planAndValidate(dependencies, prompt);
    } catch (error) {
      store.dispatch({ type: "aiStatus", status: { tone: "error", text: errorMessage(error) } });
    } finally {
      elements.propose.disabled = false;
    }
  };
  const onClick = () => void run();
  elements.propose.addEventListener("click", onClick);
  for (const example of elements.examples) example.onclick = () => { elements.prompt.value = example.dataset.prompt ?? ""; };
  const unsubscribe = store.subscribe((state, previous) => {
    if (state.aiStatus === previous.aiStatus) return;
    elements.status.hidden = !state.aiStatus;
    elements.status.className = `ai-status status-${state.aiStatus?.tone ?? "ready"}`;
    elements.status.textContent = state.aiStatus?.text ?? "";
  });
  return {
    dispose() {
      unsubscribe();
      elements.propose.removeEventListener("click", onClick);
    },
  };
}
