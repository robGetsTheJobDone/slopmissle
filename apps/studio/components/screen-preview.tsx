"use client";

import type { ScreenNode, ScreenView } from "@slopmissle/explain/screens";

/**
 * A wireframe of the screen, drawn from its render tree.
 *
 * Structure rather than styling: this shows what is on the screen and how it
 * nests, not what it will look like. A real render needs the design system and
 * the runtime; this needs neither and cannot mislead about either.
 */
type Select = ((stableId: string) => void) | undefined;

const label = (node: ScreenNode): string => {
  const text = node.properties["text"] ?? node.properties["label"] ?? node.properties["title"];
  return typeof text === "string" ? text : "";
};

function Node({ node, onSelect, depth }: { node: ScreenNode; onSelect?: Select; depth: number }) {
  const caption = label(node);
  const row = node.properties["direction"] === "horizontal";
  const emphasis = node.properties["emphasis"];

  if (node.kind === "text") {
    return (
      <button
        type="button"
        onClick={() => onSelect?.(node.stableId)}
        className={`text-left ${emphasis === "high" ? "font-semibold" : emphasis === "low" ? "text-muted" : ""} hover:text-accent`}
      >
        {caption || <span className="text-muted italic">text</span>}
      </button>
    );
  }

  if (node.kind === "button") {
    return (
      <button
        type="button"
        onClick={() => onSelect?.(node.stableId)}
        className="self-start rounded bg-accent px-2.5 py-1 text-xs font-medium text-white"
      >
        {caption || "button"}
      </button>
    );
  }

  if (node.kind === "repeat") {
    return (
      <div className="flex flex-col gap-1 rounded border border-dashed border-rule px-2 py-1.5">
        <button
          type="button"
          onClick={() => onSelect?.(node.stableId)}
          className="self-start font-mono text-[10px] text-muted hover:text-accent"
        >
          one of each
        </button>
        {node.children.map((child) => (
          <Node key={child.stableId} node={child} onSelect={onSelect} depth={depth + 1} />
        ))}
      </div>
    );
  }

  if (node.kind === "instance" || node.kind === "slot") {
    return (
      <button
        type="button"
        onClick={() => onSelect?.(node.stableId)}
        className="self-start rounded border border-dashed border-accent px-2 py-1 font-mono text-[10px] text-accent"
      >
        {node.kind === "slot" ? "slot" : caption || "component"}
      </button>
    );
  }

  // Containers: stack, grid, scroll, form, when.
  return (
    <div
      className={`flex gap-2 ${row ? "flex-row flex-wrap items-baseline" : "flex-col"} ${
        depth === 0 ? "" : "rounded border border-rule px-2 py-1.5"
      }`}
    >
      {node.kind === "when" ? (
        <span className="font-mono text-[10px] text-muted">only sometimes</span>
      ) : null}
      {node.children.map((child) => (
        <Node key={child.stableId} node={child} onSelect={onSelect} depth={depth + 1} />
      ))}
    </div>
  );
}

export function ScreenPreview({
  screen, onSelect,
}: {
  screen: ScreenView;
  onSelect?: Select;
}) {
  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="flex items-baseline gap-2">
        <button
          type="button"
          onClick={() => onSelect?.(screen.stableId)}
          className="font-medium hover:text-accent"
        >
          {screen.title ?? screen.name}
        </button>
        <span className="font-mono text-[10px] text-muted">{screen.kind}</span>
      </figcaption>
      <div className="rounded border border-rule bg-sunk p-3 text-sm">
        {screen.nodes.map((node) => (
          <Node key={node.stableId} node={node} onSelect={onSelect} depth={0} />
        ))}
      </div>
    </figure>
  );
}
