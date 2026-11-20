"use client";

import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { semanticRendererStyleTemplate } from "@slopmissle/renderer";
import { createRendererTemplatePackage } from "@slopmissle/renderer-template";
import { mountReactDomRenderer, type ReactDomRootFactory } from "@slopmissle/react-dom";
import { createRuntimeActionStateStore, createRuntimeMutableReactiveValue, createRuntimePaginatedCollection, createRuntimeReactiveViewModel } from "@slopmissle/runtime";
import type { UiIr, UiNode, UiSurface, UiTheme } from "@slopmissle/ui";

const previewTemplate = createRendererTemplatePackage({
  schemaVersion: 1, id: "studio-semantic-preview", name: "Studio semantic preview", version: "1.0.0",
  compatibility: { rendererContract: 1, uiIr: 1, rendererPlan: 1 }, platforms: ["dom"],
  requiredHostCapabilities: ["accessibility", "actions", "semantic-styling"], dependencies: [],
  catalog: ["container", "text", "image", "control", "form", "component", "slot", "fragment", "collection"].map((component) => ({ component, platforms: ["dom"] })),
  tokenRequirements: [], styleTemplate: semanticRendererStyleTemplate,
});

function visit(value: unknown, callback: (record: Record<string, unknown>) => void): void {
  if (Array.isArray(value)) { value.forEach((item) => visit(item, callback)); return; }
  if (!value || typeof value !== "object") return;
  const record = value as Record<string, unknown>;
  callback(record);
  Object.values(record).forEach((item) => visit(item, callback));
}

function sampleObject(root: string, nodes: readonly UiNode[], seed: string): Record<string, unknown> {
  const row: Record<string, unknown> = { id: seed };
  visit(nodes, (record) => {
    if (record.kind !== "path" || record.root !== root || !Array.isArray(record.segments)) return;
    const segments = record.segments.filter((item): item is string => typeof item === "string");
    let cursor = row;
    segments.forEach((segment, index) => {
      if (index === segments.length - 1) cursor[segment] = segment === "id" ? seed : segment.toLowerCase().includes("active") || segment.toLowerCase().includes("enabled") ? true : `${segment} preview`;
      else { if (!cursor[segment] || typeof cursor[segment] !== "object") cursor[segment] = {}; cursor = cursor[segment] as Record<string, unknown>; }
    });
  });
  return row;
}

export function RenderedFrame({ ui, surface, theme, css, mode, onError }: { ui: UiIr; surface: UiSurface; theme: UiTheme; css: string; mode: string; onError: (error: string) => void }) {
  const frame = useRef<HTMLIFrameElement | null>(null);
  const mountedTarget = useRef<Element | null>(null);
  const [loaded, setLoaded] = useState(0);
  useEffect(() => {
    if (!loaded) return;
    const target = frame.current?.contentDocument?.getElementById("root");
    if (!target) { onError("The preview frame could not be mounted."); return; }
    const collections: Array<ReturnType<typeof createRuntimePaginatedCollection<Record<string, unknown>>>> = [];
    const roots: Record<string, unknown> = {};
    for (const root of surface.roots) {
      if (root.source === "data") {
        const collection = createRuntimePaginatedCollection<Record<string, unknown>>({ id: `preview.${surface.id}.${root.name}`, pageSize: 10, load: async () => ({ items: [sampleObject(root.name, surface.nodes, "preview-1")], pageInfo: { limit: 10, offset: 0, hasMore: false } }) });
        collections.push(collection); roots[root.name] = collection;
      } else if (root.source === "state") roots[root.name] = createRuntimeMutableReactiveValue(sampleObject(root.name, surface.nodes, "preview-state"));
      else roots[root.name] = sampleObject(root.name, surface.nodes, `preview-${root.name}`);
    }
    let disposed = false;
    let renderer: ReturnType<typeof mountReactDomRenderer> | undefined;
    let model: ReturnType<typeof createRuntimeReactiveViewModel> | undefined;
    void Promise.all(collections.map((collection) => collection.loadInitial())).then(() => {
      if (disposed) return;
      model = createRuntimeReactiveViewModel(surface.nodes, { roots: roots as never, components: Object.fromEntries(ui.surfaces.filter((item) => item.kind === "component").map((item) => [item.id, item.nodes])), actionState: createRuntimeActionStateStore() });
      const rootFactory: ReactDomRootFactory = { create: (container) => { const root = createRoot(container as Element); return { render: (node) => root.render(node), unmount: () => root.unmount() }; } };
      renderer = mountReactDomRenderer(model, { surfaceId: surface.id, surfaceName: surface.name, capabilities: ui.capabilities }, target, { dispatch: () => undefined, navigate: () => undefined }, { package_: previewTemplate, theme, mode, rootFactory, navigation: { href: (command) => `#${command.route}`, navigate: () => undefined } });
    }).catch((failure: unknown) => { if (!disposed) onError(failure instanceof Error ? failure.message : "The preview could not render."); });
    return () => {
      disposed = true;
      // React may still be committing the iframe root when a mode change
      // replaces the frame. Release it on the next task, after that commit.
      setTimeout(() => {
        renderer?.dispose();
        model?.dispose();
        collections.forEach((collection) => collection.dispose());
      }, 0);
    };
  }, [loaded]);
  return <iframe ref={frame} title={`${surface.name} rendered preview`} sandbox="allow-same-origin" onLoad={() => {
    const target = frame.current?.contentDocument?.getElementById("root");
    if (target && target !== mountedTarget.current) { mountedTarget.current = target; setLoaded((value) => value + 1); }
  }} srcDoc={`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body><div id="root"></div></body></html>`} className="h-[550px] w-full bg-white" />;
}
