/**
 * Detail surface: the one mount that renders whatever `focusFor` routed to.
 *
 * A click used to dispatch a selection and, unless the declaration sat in the
 * open flow's expanded column, produce nothing at all. The fix is not a
 * generic property sheet - that is the inspector that was removed - but the
 * one representation each family deserves: a grid for Rules, a shape for
 * Things, swatches for Look, a form for Plumbing, and the declaration's own
 * source as the fallback that guarantees a click is never dead.
 *
 * Every surface shows the human label primary with the canonical keyword
 * beneath it and the gloss, exactly as the label contract requires, so the
 * vocabulary is the same wherever a person lands.
 *
 * This module renders. It never writes: edits go through `proposals.ts`.
 */
import { flowColumns, type FlowColumn, type FlowDecomposition } from "./flow-model.js";
import { declarationFor, permissionMatrix, requiredCapabilities, type FocusTarget, type PermissionMatrix } from "./focus.js";
import { labelFor, type Label } from "./labels.js";
import { anonymousSubject, parseFields, type FieldShape } from "./safety.js";
import type { WorkspaceDeclaration, WorkspaceModel } from "@slopmissle/dsl";

export const detailSurfaceContractVersion = 1;

/**
 * Shipped as its own stylesheet so `style.css` - owned elsewhere - is
 * untouched. `index.html` and the build copy list are owned elsewhere too, so
 * the link is added on first mount and never duplicated.
 */
export const detailSurfaceStyleHref = "./detail-surface.css";

export function ensureDetailSurfaceStyles(doc: Document = document): void {
  if (doc.querySelector(`link[data-studio-style="detail-surface"]`)) return;
  const link = doc.createElement("link");
  link.rel = "stylesheet";
  link.href = detailSurfaceStyleHref;
  link.dataset["studioStyle"] = "detail-surface";
  doc.head.append(link);
}

/** Everything a surface needs to read, sampled fresh on every render. */
export interface DetailSource {
  model: WorkspaceModel;
  /** Which theme's token values to resolve. Defaults to light. */
  theme?: "light" | "dark" | undefined;
  /** Used by the schema surface to say which flows touch an entity. */
  decomposition?: FlowDecomposition | undefined;
}

export interface DetailSurfaceOptions {
  /** Read the current model, theme and decomposition. Called on every render. */
  source: () => DetailSource;
  /** Label seam, so tests can supply their own table. */
  label?: ((kind: string) => Label) | undefined;
  /** Re-render when this fires. Returns an unsubscribe. */
  subscribe?: ((listener: () => void) => () => void) | undefined;
  /** Open a flow column from a flow target. */
  onOpenFlow?: ((flowId: string, column: FlowColumn) => void) | undefined;
  /** Test seam: skip the stylesheet link. */
  styles?: boolean | undefined;
}

export interface DetailSurface {
  element: HTMLElement;
  /** Render this target. `undefined` empties the surface. */
  show(target: FocusTarget | undefined): void;
  target(): FocusTarget | undefined;
  render(): void;
  dispose(): void;
}

// ---------------------------------------------------------------------------
// Small DOM helpers
// ---------------------------------------------------------------------------

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  value?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}

function row(term: string, value: string): HTMLElement {
  const item = element("div", "detail-row");
  item.append(element("span", "detail-term", term), element("span", "detail-value", value));
  return item;
}

function section(title: string): HTMLElement {
  const node = element("section", "detail-section");
  node.append(element("h4", "detail-section-title", title));
  return node;
}

function propertyText(value: WorkspaceDeclaration["properties"][string] | undefined): string {
  if (Array.isArray(value)) return value.join(", ");
  return value === undefined ? "" : String(value);
}

// ---------------------------------------------------------------------------
// Token values
// ---------------------------------------------------------------------------

/**
 * `designToken X { role "..." category color light "#17231e" dark "#f7f3e9" }`.
 * The workspace model keeps `role` and `category` as properties but the two
 * theme values live in the declaration's own text, so they are read from there
 * - the located declaration only, never the file.
 */
export function parseTokenValues(source: string): { light: string; dark: string } {
  const read = (theme: "light" | "dark"): string => {
    const match = new RegExp(`\\b${theme}\\s+("(?:\\\\.|[^"\\\\])*"|[^\\s{}]+)`).exec(source);
    const raw = match?.[1] ?? "";
    return raw.startsWith('"') ? raw.slice(1, -1).replace(/\\(.)/g, "$1") : raw;
  };
  return { light: read("light"), dark: read("dark") };
}

/** A token value that names a colour can be painted; anything else is text. */
function isColour(value: string): boolean {
  return /^#[0-9a-f]{3,8}$/i.test(value) || /^(rgb|hsl)a?\(/i.test(value);
}

// ---------------------------------------------------------------------------
// Mount
// ---------------------------------------------------------------------------

export function mountDetailSurface(host: HTMLElement, options: DetailSurfaceOptions): DetailSurface {
  if (options.styles !== false) ensureDetailSurfaceStyles(host.ownerDocument);
  const label = options.label ?? labelFor;
  let current: FocusTarget | undefined;

  const root = element("div", "detail-surface");
  root.setAttribute("role", "region");
  root.setAttribute("aria-label", "Detail");
  host.replaceChildren(root);

  /** Human phrase primary, canonical keyword beneath it, gloss under both. */
  function header(declaration: WorkspaceDeclaration | undefined, fallbackId: string, note: string): HTMLElement {
    // An id with no declaration behind it is usually a rendered element inside
    // a `repeat` - a runtime instance, not something authored. Fabricating a
    // header for it (asking the label layer for a kind called "declaration",
    // printing the raw instance path as a name) reads as a broken panel.
    // Say what it is instead.
    if (!declaration) return unresolvedHeader(fallbackId);
    const head = element("header", "detail-head");
    const resolved = label(declaration.kind);
    head.append(
      element("strong", "detail-human", resolved.human),
      element("span", "detail-name", declaration.name),
      element("code", "detail-keyword", resolved.keyword),
      element("p", "detail-gloss", resolved.gloss),
      element("p", "detail-note", note),
    );
    return head;
  }

  function unresolvedHeader(fallbackId: string): HTMLElement {
    const head = element("header", "detail-head is-unresolved");
    head.append(
      element("strong", "detail-human", "Nothing to edit here"),
      element(
        "p",
        "detail-gloss",
        "This is a rendered element, not a declaration. Select the component or view that produces it to edit it.",
      ),
      element("code", "detail-unresolved-id", fallbackId),
    );
    return head;
  }

  // ------------------------------------------------------------- matrix ---

  function renderMatrix(target: Extract<FocusTarget, { kind: "matrix" }>, source: DetailSource): HTMLElement {
    const declaration = declarationFor(source.model, target.stableId);
    const matrix: PermissionMatrix = permissionMatrix(source.model);
    const node = element("div", "detail-body detail-matrix");
    node.dataset["subjectKind"] = target.subjectKind;
    node.append(header(declaration, target.stableId, "Who can run what, resolved through roles and policies."));

    // Impossible to miss: the public row comes before the grid, not after it.
    const banner = element("div", "detail-public");
    const names = matrix.publicOperations.map((id) => declarationFor(source.model, id)?.name ?? id);
    if (names.length > 0) {
      banner.classList.add("is-open");
      banner.append(
        element("strong", "detail-public-title", `${names.length} operation${names.length === 1 ? "" : "s"} need no sign-in`),
        element("p", "detail-public-list", names.join(", ")),
        element("p", "detail-public-why", "Anyone on the internet can run these. They require no capability at all."),
      );
    } else {
      banner.classList.add("is-closed");
      banner.append(element("strong", "detail-public-title", "No operation is reachable without signing in"));
    }
    node.append(banner);

    const table = element("table", "detail-grid");
    const head = document.createElement("thead");
    const headRow = document.createElement("tr");
    headRow.append(element("th", "detail-grid-corner", "operation"));
    for (const subject of matrix.subjects) {
      const cell = element("th", "detail-grid-subject", subject);
      cell.scope = "col";
      cell.dataset["subject"] = subject;
      cell.classList.toggle("is-anonymous", subject === anonymousSubject);
      cell.classList.toggle(
        "is-focused",
        target.subjectKind === "role" && declaration?.name === subject,
      );
      headRow.append(cell);
    }
    head.append(headRow);
    table.append(head);

    const publicSet = new Set(matrix.publicOperations);
    const byKey = new Map(matrix.cells.map((cell) => [`${cell.subject} ${cell.operation}`, cell]));
    const body = document.createElement("tbody");
    for (const operation of matrix.operations) {
      const line = document.createElement("tr");
      line.dataset["operation"] = operation.id;
      line.classList.toggle("is-public", publicSet.has(operation.id));
      line.classList.toggle("is-focused", target.subjectKind === "operation" && declaration?.id === operation.id);
      const name = element("th", "detail-grid-operation", operation.name);
      name.scope = "row";
      const operationDeclaration = declarationFor(source.model, operation.id);
      const gated = operationDeclaration ? requiredCapabilities(operationDeclaration) : [];
      name.append(element("span", "detail-grid-requires", gated.length > 0 ? gated.join(", ") : "no capability required"));
      line.append(name);
      for (const subject of matrix.subjects) {
        const cell = byKey.get(`${subject} ${operation.id}`);
        const node2 = element("td", "detail-grid-cell", cell?.allowed ? "yes" : "no");
        node2.dataset["allowed"] = cell?.allowed ? "true" : "false";
        node2.dataset["via"] = cell?.via ?? "";
        node2.title = cell?.via ?? "";
        node2.classList.toggle("is-allowed", Boolean(cell?.allowed));
        node2.classList.toggle("is-anonymous", subject === anonymousSubject);
        line.append(node2);
      }
      body.append(line);
    }
    table.append(body);
    node.append(table);
    return node;
  }

  // ------------------------------------------------------------- schema ---

  function renderSchema(target: Extract<FocusTarget, { kind: "schema" }>, source: DetailSource): HTMLElement {
    const declaration = declarationFor(source.model, target.stableId);
    const node = element("div", "detail-body detail-schema");
    node.append(header(declaration, target.stableId, "The shape this is stored in, and what touches it."));
    if (!declaration) return node;

    const fields: FieldShape[] = [...parseFields(declaration.source).values()];
    const fieldSection = section(`Fields (${fields.length})`);
    if (fields.length === 0) {
      fieldSection.append(element("p", "detail-empty", "no fields"));
    } else {
      const list = element("ul", "detail-fields");
      for (const field of fields) {
        const item = element("li", "detail-field");
        item.dataset["field"] = field.name;
        item.classList.toggle("is-required", field.required);
        item.append(
          element("span", "detail-field-name", field.name),
          element("code", "detail-field-type", field.type),
          element("span", "detail-field-required", field.required ? "required" : field.optional ? "optional" : "nullable"),
        );
        list.append(item);
      }
      fieldSection.append(list);
    }
    node.append(fieldSection);

    const relations = source.model.declarations.filter(
      (entry) =>
        entry.kind === "relation" &&
        (entry.properties["source"] === declaration.name || entry.properties["target"] === declaration.name),
    );
    const relationSection = section(`Relations (${relations.length})`);
    if (relations.length === 0) {
      relationSection.append(element("p", "detail-empty", "no relations"));
    } else {
      const list = element("ul", "detail-relations");
      for (const relation of relations) {
        const item = element("li", "detail-relation");
        item.dataset["stableId"] = relation.stableId;
        item.append(
          element("span", "detail-relation-name", relation.name),
          element(
            "span",
            "detail-relation-shape",
            `${propertyText(relation.properties["source"])} → ${propertyText(relation.properties["target"])} (${propertyText(relation.properties["cardinality"])})`,
          ),
        );
        list.append(item);
      }
      relationSection.append(list);
    }
    node.append(relationSection);

    const flows = (source.decomposition?.flows ?? []).filter((flow) =>
      flow.members.some((member) => member.id === declaration.id),
    );
    const usedBy = section(`Used by (${flows.length})`);
    if (flows.length === 0) usedBy.append(element("p", "detail-empty", "no flow reaches this"));
    else {
      const list = element("ul", "detail-flows");
      for (const flow of flows) {
        const item = element("li", "detail-flow", flow.name);
        item.dataset["flowId"] = flow.id;
        list.append(item);
      }
      usedBy.append(list);
    }
    node.append(usedBy);
    return node;
  }

  // ------------------------------------------------------------- tokens ---

  function renderTokens(target: Extract<FocusTarget, { kind: "tokens" }>, source: DetailSource): HTMLElement {
    const declaration = declarationFor(source.model, target.stableId);
    const theme = source.theme ?? "light";
    const node = element("div", "detail-body detail-tokens");
    node.dataset["theme"] = theme;
    node.append(header(declaration, target.stableId, `Resolved for the ${theme} theme.`));

    const tokens = source.model.declarations.filter((entry) => entry.kind === "designToken");
    const groups = new Map<string, WorkspaceDeclaration[]>();
    for (const token of tokens) {
      const category = propertyText(token.properties["category"]) || "other";
      const bucket = groups.get(category);
      if (bucket) bucket.push(token);
      else groups.set(category, [token]);
    }
    if (groups.size === 0) {
      node.append(element("p", "detail-empty", "no design tokens"));
      return node;
    }
    for (const [category, entries] of groups) {
      const group = section(category);
      group.dataset["category"] = category;
      const list = element("ul", "detail-swatches");
      for (const token of entries) {
        const values = parseTokenValues(token.source);
        const value = theme === "dark" ? values.dark : values.light;
        const item = element("li", "detail-swatch");
        item.dataset["stableId"] = token.stableId;
        item.classList.toggle("is-focused", token.stableId === target.stableId);
        const chip = element("span", "detail-swatch-chip");
        if (isColour(value)) chip.style.background = value;
        else chip.textContent = value || "—";
        item.append(
          chip,
          element("span", "detail-swatch-name", token.name),
          element("code", "detail-swatch-role", propertyText(token.properties["role"])),
          element("span", "detail-swatch-value", value || "—"),
        );
        list.append(item);
      }
      group.append(list);
      node.append(group);
    }
    return node;
  }

  // ------------------------------------------------------------- config ---

  function renderConfig(target: Extract<FocusTarget, { kind: "config" }>, source: DetailSource): HTMLElement {
    const declaration = declarationFor(source.model, target.stableId);
    const node = element("div", "detail-body detail-config");
    node.append(header(declaration, target.stableId, "Runtime wiring, and the environment it needs."));
    if (!declaration) return node;

    const form = element("form", "detail-form");
    form.onsubmit = (event) => event.preventDefault();
    const entries = Object.entries(declaration.properties);
    if (entries.length === 0) {
      form.append(element("p", "detail-empty", "no properties"));
    }
    for (const [name, value] of entries) {
      const field = element("label", "detail-form-field");
      field.append(element("span", "detail-form-label", name));
      const input = document.createElement("input");
      input.type = "text";
      input.name = name;
      input.value = propertyText(value);
      // Read-only: nothing on this surface writes to the source.
      input.readOnly = true;
      field.append(input);
      form.append(field);
    }
    node.append(form);

    // Environment keys come from the target bindings: the adapter this
    // declaration IS, or every adapter a `target` binds.
    const keys: string[] = [];
    for (const target2 of source.model.targets) {
      for (const binding of target2.bindings) {
        if (binding.adapterId !== declaration.id && target2.id !== declaration.id) continue;
        for (const key of binding.environmentKeys) if (!keys.includes(key)) keys.push(key);
      }
    }
    const environment = section(`Environment keys (${keys.length})`);
    if (keys.length === 0) environment.append(element("p", "detail-empty", "no environment keys required"));
    else {
      const list = element("ul", "detail-environment");
      for (const key of keys) list.append(element("li", "detail-environment-key", key));
      environment.append(list);
    }
    node.append(environment);
    return node;
  }

  // ------------------------------------------------------------- source ---

  function renderSource(target: Extract<FocusTarget, { kind: "source" }>, source: DetailSource): HTMLElement {
    const declaration = declarationFor(source.model, target.stableId);
    const node = element("div", "detail-body detail-source");
    node.append(header(declaration, target.stableId, "The declaration as it is written."));
    if (!declaration) {
      node.append(element("p", "detail-empty", `nothing declared for ${target.stableId}`));
      return node;
    }
    const identity = section("Identity");
    identity.append(
      row("stable id", declaration.stableId),
      row("identity", declaration.hasAuthoredIdentity ? "authored" : "derived"),
      row("position", `line ${declaration.span.line}, column ${declaration.span.column}`),
      row("offsets", `${declaration.span.start}–${declaration.span.end}`),
    );
    node.append(identity);
    const pre = element("pre", "detail-source-text");
    pre.append(element("code", "detail-source-code", declaration.source));
    node.append(pre);
    return node;
  }

  // --------------------------------------------------------------- flow ---

  function renderFlow(target: Extract<FocusTarget, { kind: "flow" }>, source: DetailSource): HTMLElement {
    const declaration = declarationFor(source.model, target.stableId);
    const flow = source.decomposition?.flows.find((entry) => entry.id === target.flowId);
    const node = element("div", "detail-body detail-flow");
    node.dataset["flowId"] = target.flowId;
    node.dataset["column"] = target.column;
    node.append(header(declaration, target.stableId, `A step in ${flow?.name ?? target.flowId}.`));
    const open = document.createElement("button");
    open.type = "button";
    open.className = "detail-open-flow";
    open.textContent = `Open ${flow?.name ?? target.flowId} · ${target.column}`;
    open.onclick = () => options.onOpenFlow?.(target.flowId, target.column);
    node.append(open);
    if (flow) {
      const counts = element("div", "detail-flow-columns");
      for (const column of flowColumns) {
        counts.append(row(column, String(flow.byColumn[column].length)));
      }
      node.append(counts);
    }
    return node;
  }

  // -------------------------------------------------------------- render --

  function render(): void {
    root.replaceChildren();
    root.dataset["kind"] = current?.kind ?? "";
    if (!current) return;
    const source = options.source();
    switch (current.kind) {
      case "matrix":
        root.append(renderMatrix(current, source));
        return;
      case "schema":
        root.append(renderSchema(current, source));
        return;
      case "tokens":
        root.append(renderTokens(current, source));
        return;
      case "config":
        root.append(renderConfig(current, source));
        return;
      case "flow":
        root.append(renderFlow(current, source));
        return;
      case "source":
        root.append(renderSource(current, source));
        return;
    }
  }

  const unsubscribe = options.subscribe?.(render);

  return {
    element: root,
    show(next) {
      current = next;
      render();
    },
    target: () => current,
    render,
    dispose() {
      unsubscribe?.();
      current = undefined;
      host.replaceChildren();
    },
  };
}
