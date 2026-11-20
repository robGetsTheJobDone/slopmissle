import type { ApplicationPackageContext } from "@slopmissle/app-generator";
import type { UiNode } from "@slopmissle/ui";

interface NodeSelector {
  selector: string;
  description: string;
}

function attribute(
  name: string,
  value: string,
  operator: "=" | "^=" | "$=" = "=",
): string {
  return `[${name}${operator}${JSON.stringify(value)}]`;
}

function nodeDescription(node: UiNode): string {
  return `${node.kind} · ${node.presentation.recipe}:${node.presentation.variant}`;
}

function collectAuthoredSelectors(nodes: readonly UiNode[], output: NodeSelector[]): void {
  for (const node of nodes) {
    if (node.styleId !== undefined) output.push({
      selector: attribute("data-slopmissle-style-id", node.styleId),
      description: `${node.styleId} · ${nodeDescription(node)}`,
    });
    switch (node.kind) {
      case "container":
        collectAuthoredSelectors(node.children, output);
        break;
      case "conditional":
        node.branches.forEach((branch) => collectAuthoredSelectors(branch, output));
        break;
      case "repeat":
        collectAuthoredSelectors(node.body, output);
        if (node.boundaries !== undefined) {
          collectAuthoredSelectors(node.boundaries.loading, output);
          collectAuthoredSelectors(node.boundaries.empty, output);
          collectAuthoredSelectors(node.boundaries.error, output);
        }
        break;
      case "component":
        collectAuthoredSelectors(node.children, output);
        node.slots.forEach((slot) => collectAuthoredSelectors(slot.children, output));
        break;
      case "slot":
        collectAuthoredSelectors(node.fallback, output);
        break;
      case "control":
      case "asset":
      case "form":
      case "text":
        break;
    }
  }
}

function collectBindings(node: UiNode, output: NodeSelector[]): void {
  if (node.kind === "control") {
    output.push(node.handler.kind === "action"
      ? {
          selector: attribute("data-slopmissle-action-id", node.handler.actionId),
          description: `action · ${node.handler.action}`,
        }
      : node.handler.kind === "navigation" ? {
          selector: attribute("data-slopmissle-route", node.handler.route),
          description: `route · ${node.handler.route}`,
        }
      : node.handler.kind === "locale" ? {
          selector: attribute("data-slopmissle-locale", node.handler.locale),
          description: `language · ${node.handler.locale}`,
        }
      : {
          selector: attribute("data-slopmissle-state-field", `${node.handler.stateId}.${node.handler.field}`),
          description: `state · ${node.handler.field}`,
        });
  } else if (node.kind === "form") {
    output.push({
      selector: attribute("data-slopmissle-form-id", node.formId),
      description: `form · ${node.title ?? node.formId}`,
    }, {
      selector: attribute("data-slopmissle-action-id", node.actionId),
      description: `form action · ${node.action}`,
    });
    node.fields.forEach((field) => output.push({
      selector: `${attribute("data-slopmissle-form-id", node.formId)} ${attribute("data-slopmissle-form-field", field.name)}`,
      description: `form field · ${field.label}`,
    }));
  } else if (node.kind === "component") {
    output.push({
      selector: attribute("data-slopmissle-component-id", node.componentId),
      description: `component · ${node.component}`,
    }, {
      selector: attribute("data-slopmissle-instance-id", node.instanceId),
      description: `component instance · ${node.instanceId}`,
    });
  }
}

function collectRepeatedSelectors(
  nodes: readonly UiNode[],
  prefix: string,
  path: string,
  output: NodeSelector[],
): void {
  nodes.forEach((node, index) => {
    const suffix = `${path}${index}`;
    output.push({
      selector: `${attribute("data-slopmissle-id", prefix, "^=")}${attribute("data-slopmissle-id", `.${suffix}`, "$=")}${attribute("data-slopmissle-variant", node.presentation.variant)}`,
      description: `repeated ${nodeDescription(node)}`,
    });
    collectBindings(node, output);
    switch (node.kind) {
      case "container":
        collectRepeatedSelectors(node.children, prefix, `${suffix}.children.`, output);
        break;
      case "conditional":
        node.branches.forEach((branch) =>
          collectRepeatedSelectors(branch, prefix, `${suffix}.condition.`, output)
        );
        break;
      case "component":
        collectRepeatedSelectors(node.children, prefix, `${suffix}.children.`, output);
        node.slots.forEach((slot) =>
          collectRepeatedSelectors(slot.children, prefix, `${suffix}.slot.${slot.name}.`, output)
        );
        break;
      case "slot":
        collectRepeatedSelectors(node.fallback, prefix, `${suffix}.fallback.`, output);
        break;
      case "repeat":
        output.push({
          selector: attribute("data-slopmissle-id", prefix, "^="),
          description: `nested repeated descendants · item ${node.item}`,
        });
        break;
      case "control":
      case "form":
      case "text":
      case "asset":
        break;
    }
  });
}

function collectNodeSelectors(
  nodes: readonly UiNode[],
  path: string,
  output: NodeSelector[],
): void {
  nodes.forEach((node, index) => {
    const id = `${path}.${index}`;
    output.push({
      selector: attribute("data-slopmissle-id", id),
      description: nodeDescription(node),
    });
    collectBindings(node, output);

    switch (node.kind) {
      case "container":
        collectNodeSelectors(node.children, `${id}.children`, output);
        break;
      case "control":
      case "asset":
        break;
      case "form":
        break;
      case "repeat": {
        const repeatedPrefix = `${id}.repeat.`;
        output.push({
          selector: attribute("data-slopmissle-id", repeatedPrefix, "^="),
          description: `repeated descendants · item ${node.item}`,
        });
        collectRepeatedSelectors(node.body, repeatedPrefix, "", output);
        node.boundaries?.loading.forEach((child, childIndex) => output.push({
          selector: attribute("data-slopmissle-id", `${id}.boundary.loading.${childIndex}`),
          description: `loading boundary · ${nodeDescription(child)}`,
        }));
        node.boundaries?.empty.forEach((child, childIndex) => output.push({
          selector: attribute("data-slopmissle-id", `${id}.boundary.empty.${childIndex}`),
          description: `empty boundary · ${nodeDescription(child)}`,
        }));
        node.boundaries?.error.forEach((child, childIndex) => output.push({
          selector: attribute("data-slopmissle-id", `${id}.boundary.error.${childIndex}`),
          description: `error boundary · ${nodeDescription(child)}`,
        }));
        break;
      }
      case "conditional":
        node.branches.forEach((branch) =>
          collectNodeSelectors(branch, `${id}.condition`, output)
        );
        break;
      case "component":
        collectNodeSelectors(node.children, `${id}.children`, output);
        node.slots.forEach((slot) =>
          collectNodeSelectors(slot.children, `${id}.slot.${slot.name}`, output)
        );
        break;
      case "slot":
        collectNodeSelectors(node.fallback, `${id}.fallback`, output);
        break;
      case "text":
        break;
    }
  });
}

export function emitReactDomSelectorMap(context: ApplicationPackageContext): string {
  const sections = context.ui.surfaces.map((surface) => {
    const authored: NodeSelector[] = [];
    const selectors: NodeSelector[] = [];
    collectAuthoredSelectors(surface.nodes, authored);
    collectNodeSelectors(surface.nodes, surface.id, selectors);
    const unique = [...new Map(selectors.map((entry) => [entry.selector, entry])).values()];
    const canonical = unique.filter((entry) => !entry.selector.includes("data-slopmissle-id"));
    const structural = unique.filter((entry) => entry.selector.includes("data-slopmissle-id"));
    const emit = (entries: readonly NodeSelector[]) => entries.flatMap((entry) => [
      `/* ${entry.description} */`,
      `${entry.selector} {}`,
    ]);
    return [
      `/* Surface: ${surface.name} (${surface.id}) */`,
      "",
      "/* AUTHORED SELECTORS — stable names from `identity` in app.slop. Prefer these. */",
      ...emit(authored),
      "",
      "/* GRAPH BINDINGS — stable selectors for actions, forms, routes, and components. */",
      ...emit(canonical),
      "",
      "/* DEBUGGING APPENDIX — generated structural paths. Do not use for durable styling. */",
      `${attribute("data-slopmissle-id", `${surface.id}.`, "^=")} {}`,
      ...emit(structural),
    ].join("\n");
  });

  return [
    `/* CSS identity map for ${context.applicationName}. Generated; do not edit. */`,
    "/* Copy authored or graph selectors into styles.css; keep project-owned declarations there. */",
    "",
    ...sections,
    "",
  ].join("\n\n");
}
