/**
 * Consequence drawer: how a classified edit is presented before it is accepted.
 *
 * Two shapes, never one.
 *
 * `quiet` is one line of plain language with the accept sitting next to it.
 * Additive changes are the overwhelming majority and a ceremony for each one
 * would spend the user's attention on nothing, which is what makes the ceremony
 * worthless when it finally matters.
 *
 * `confirm` is a separate step that names exactly who gained access to what,
 * and it CANNOT be accepted from the click that opened it. The accept control
 * does not exist until the step is open, and once it exists it stays disabled
 * until every named consequence has been ticked individually. That is the
 * forcing function: cognitive forcing is the only intervention measured to
 * actually reduce over-reliance, and it only works when the user has to do
 * something with the content rather than look past it. It is deliberately
 * slightly unpleasant — the designs that worked best in the literature were
 * rated least favourable by the people they helped — which is why it is spent
 * on destructive migrations, widened permissions and new public surface only.
 *
 * A raw diff is never the primary artifact. 61.4% of AI-authored pull requests
 * get no review activity at all; a passive diff is the thing that gets
 * rubber-stamped, so it is not what this surface shows.
 */
import type { ConsequenceReport, DestructiveChange, PermissionGrant, PublicSurfaceChange } from "./safety.js";

export interface ConsequenceHandlers {
  /** Called only when the tier's acceptance conditions are genuinely met. */
  accept(report: ConsequenceReport): void;
  /** Called when the user discards the proposal. */
  reject(report: ConsequenceReport): void;
}

export interface ConsequenceDrawer {
  /** Render a report, or `undefined` to hide the drawer. */
  render(report: ConsequenceReport | undefined): void;
  dispose(): void;
}

/** One thing the user must tick before a `confirm` proposal can be accepted. */
export interface Acknowledgement {
  id: string;
  /** Plain language, naming the subject and the operation. Never a diff line. */
  text: string;
}

function grantText(grant: PermissionGrant): string {
  const who = grant.subjectKind === "anonymous" ? "Anonymous users" : `${grant.subject}`;
  const bound = grant.principals.length > 0 ? ` (signed in as ${grant.principals.join(", ")})` : "";
  return `${who}${bound} can now run ${grant.operationName}, a ${grant.operationKind}.`;
}

function destructiveText(change: DestructiveChange): string {
  switch (change.kind) {
    case "fieldRemoved":
      return `${change.detail} is removed from ${change.subject}. Existing rows lose that value.`;
    case "entityRemoved":
      return `${change.subject} is removed. Every row stored in it goes with it.`;
    case "requiredAdded":
      return `${change.detail} becomes required on ${change.subject}. Existing rows without it stop validating.`;
    case "typeNarrowed":
      return `${change.subject} changes ${change.detail}. Existing values that do not fit are lost.`;
    case "declarationRemoved":
      return `${change.detail} ${change.subject} is removed. Anything referring to it breaks.`;
  }
}

function publicSurfaceText(change: PublicSurfaceChange): string {
  switch (change.kind) {
    case "unauthenticatedRoute":
      return `${change.detail} can be opened without signing in.`;
    case "unauthenticatedOperation":
      return `${change.name} can be run without signing in — it ${change.detail}.`;
    case "webhookReceiver":
      return `${change.name} accepts calls from outside the application.`;
  }
}

/**
 * Every consequence the `confirm` step must name, in the order it is shown.
 * Permissions first: it is the part a person cannot work out from the source.
 */
export function acknowledgements(report: ConsequenceReport): Acknowledgement[] {
  return [
    ...report.permissionsGained.map((grant, index) => ({ id: `permission-${index}`, text: grantText(grant) })),
    ...report.destructive.map((change, index) => ({ id: `destructive-${index}`, text: destructiveText(change) })),
    ...report.publicSurface.map((change, index) => ({ id: `public-${index}`, text: publicSurfaceText(change) })),
  ];
}

function button(className: string, label: string): HTMLButtonElement {
  const element = document.createElement("button");
  element.type = "button";
  element.className = className;
  element.textContent = label;
  return element;
}

/**
 * Mount the drawer into an existing element (the `#consequence-drawer` mount
 * point). The drawer owns everything inside that element and nothing outside it.
 */
export function mountConsequenceDrawer(element: HTMLElement, handlers: ConsequenceHandlers): ConsequenceDrawer {
  /** True only once the confirm step has been opened by its own click. */
  let stepOpen = false;

  function clear(): void {
    element.replaceChildren();
    element.hidden = true;
    element.removeAttribute("data-tier");
    element.removeAttribute("data-step");
  }

  function headline(report: ConsequenceReport): HTMLParagraphElement {
    const line = document.createElement("p");
    line.className = "consequence-line";
    line.dataset.tier = report.tier;
    line.textContent = report.line;
    return line;
  }

  function discard(report: ConsequenceReport): HTMLButtonElement {
    const control = button("consequence-discard", "Discard");
    control.dataset.action = "discard";
    control.addEventListener("click", () => handlers.reject(report));
    return control;
  }

  function renderQuiet(report: ConsequenceReport): void {
    const actions = document.createElement("div");
    actions.className = "consequence-actions";
    const accept = button("consequence-accept", "Accept");
    accept.dataset.action = "accept";
    accept.addEventListener("click", () => handlers.accept(report));
    actions.append(accept, discard(report));
    element.append(headline(report), actions);
  }

  function renderStep(report: ConsequenceReport): void {
    stepOpen = true;
    element.dataset.step = "open";
    const step = document.createElement("div");
    step.className = "consequence-step";
    step.dataset.testid = "consequence-step";

    const heading = document.createElement("h3");
    heading.className = "consequence-step-heading";
    heading.textContent = report.permissionsGained.length > 0
      ? "Who gains access to what"
      : "What this removes";
    step.append(heading);

    const list = document.createElement("ul");
    list.className = "consequence-items";
    const boxes: HTMLInputElement[] = [];
    for (const item of acknowledgements(report)) {
      const row = document.createElement("li");
      const label = document.createElement("label");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.dataset.acknowledge = item.id;
      const copy = document.createElement("span");
      copy.textContent = item.text;
      label.append(box, copy);
      row.append(label);
      list.append(row);
      boxes.push(box);
    }
    step.append(list);

    const actions = document.createElement("div");
    actions.className = "consequence-actions";
    const accept = button("consequence-accept", "I understand — apply this");
    accept.dataset.action = "accept";
    // Created disabled. The click that opened this step cannot reach it, and
    // neither can a second click until every consequence above is ticked.
    accept.disabled = true;
    accept.addEventListener("click", () => {
      if (!stepOpen || accept.disabled) return;
      handlers.accept(report);
    });
    const settle = (): void => {
      accept.disabled = boxes.some((box) => !box.checked);
    };
    for (const box of boxes) box.addEventListener("change", settle);
    settle();
    actions.append(accept, discard(report));
    step.append(actions);
    element.append(step);
  }

  function renderConfirm(report: ConsequenceReport): void {
    const actions = document.createElement("div");
    actions.className = "consequence-actions";
    const review = button("consequence-review", "Show what changes");
    review.dataset.action = "review";
    review.addEventListener("click", () => {
      if (stepOpen) return;
      review.disabled = true;
      renderStep(report);
    });
    actions.append(review, discard(report));
    element.append(headline(report), actions);
  }

  function render(report: ConsequenceReport | undefined): void {
    stepOpen = false;
    clear();
    if (!report) return;
    element.hidden = false;
    element.dataset.tier = report.tier;
    if (report.tier === "quiet") renderQuiet(report);
    else renderConfirm(report);
  }

  render(undefined);

  return {
    render,
    dispose() {
      clear();
    },
  };
}
