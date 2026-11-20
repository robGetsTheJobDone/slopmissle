"use client";

import { useCallback, useEffect, useState } from "react";
import type { CompileEnvelope } from "@slopmissle/explain/envelope";
import type { UiIr, UiSurface, UiTheme } from "@slopmissle/ui";
import { RenderedFrame } from "@/components/rendered-frame";

type Select = (id: string) => void;

export function PreviewView({ envelope, onSelect, source, project, origin }: { envelope: CompileEnvelope; onSelect: Select; source: string; project: string; origin: "workspace" | "example" }) {
  const screens = Object.values(envelope.screens).filter((screen) => screen.kind === "view" || screen.kind === "component");
  const [selected, setSelected] = useState<string | undefined>();
  const active = screens.find((screen) => screen.stableId === selected) ?? screens[0];
  const routes = envelope.projectMap.routes.filter((route) => route.viewId === active?.stableId);
  const [mode, setMode] = useState<"light" | "dark">("light");
  const [preview, setPreview] = useState<{ ui: UiIr; surface: UiSurface; theme: UiTheme; css: string; fallbackRoles: string[]; mode: string; source: string } | undefined>();
  const [error, setError] = useState<string | undefined>();
  const [loading, setLoading] = useState(false);
  const renderError = useCallback((message: string) => setError(message), []);
  useEffect(() => {
    if (!active) { setPreview(undefined); return; }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      setError(undefined);
      void fetch("/api/preview", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ source, surfaceId: active.stableId, mode, project, origin }), signal: controller.signal })
        .then(async (response) => {
          const result = (await response.json()) as { ui?: UiIr; surface?: UiSurface; theme?: UiTheme; css?: string; fallbackRoles?: string[]; error?: string };
          if (!response.ok || !result.ui || !result.surface || !result.theme || !result.css) throw new Error(result.error ?? "The preview could not render.");
          setPreview({ ui: result.ui, surface: result.surface, theme: result.theme, css: result.css, fallbackRoles: result.fallbackRoles ?? [], mode, source });
        })
        .catch((failure: unknown) => { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "The preview could not render."); })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [active?.stableId, source, mode, project, origin]);
  return (
    <div className="flex flex-col gap-5">
      <header><h2 className="text-xl font-semibold">Rendered preview</h2><p className="text-sm text-muted">The compiled UI rendered through the React DOM host with this project’s design tokens and appearance.</p></header>
      {screens.length === 0 ? <p className="rounded border border-rule bg-surface p-5 text-sm text-muted">This project has no views or components to preview. It may be a backend or configuration-only app.</p> : null}
      {screens.length > 0 ? <div className="flex flex-wrap items-center gap-2">{screens.map((screen) => <button key={screen.stableId} type="button" onClick={() => setSelected(screen.stableId)} className={`rounded border px-3 py-1.5 text-sm ${active?.stableId === screen.stableId ? "border-accent bg-accent-soft text-accent" : "border-rule bg-surface"}`}>{screen.name}<span className="ml-2 text-xs text-muted">{screen.kind}</span></button>)}<select aria-label="Preview color mode" value={mode} onChange={(event) => setMode(event.target.value as "light" | "dark")} className="ml-auto rounded border border-rule bg-surface px-2 py-1.5 text-sm"><option value="light">Light</option><option value="dark">Dark</option></select></div> : null}
      {active ? <div className="overflow-hidden rounded border border-rule bg-surface"><div className="flex items-center justify-between border-b border-rule px-3 py-2 text-xs text-muted"><button type="button" onClick={() => onSelect(active.stableId)} className="hover:text-accent">{active.title ?? active.name}</button><span>{loading ? "Rendering…" : "React DOM · sample data"}</span></div>{error ? <p className="p-5 text-sm text-bad">{error}</p> : preview && preview.surface.id === active.stableId && preview.mode === mode && preview.source === source ? <RenderedFrame key={`${active.stableId}:${mode}:${envelope.revision}`} ui={preview.ui} surface={preview.surface} theme={preview.theme} css={preview.css} mode={mode} onError={renderError} /> : <p className="p-5 text-sm text-muted">Preparing render…</p>}</div> : null}
      {preview?.fallbackRoles.length ? <p className="text-xs text-muted">Default preview values fill {preview.fallbackRoles.length} semantic token roles this app has not defined.</p> : null}
      {routes.length > 0 ? <p className="text-sm text-muted">Available at {routes.map((route) => route.path).join(", ")}</p> : null}
    </div>
  );
}

export function RoutesView({ envelope, onSelect }: { envelope: CompileEnvelope; onSelect: Select }) {
  const routes = envelope.projectMap.routes;
  return <div className="flex flex-col gap-5">
    <header><h2 className="text-xl font-semibold">Routing</h2><p className="text-sm text-muted">Routes declared by navigation in the parsed application model.</p></header>
    {routes.length === 0 ? <p className="rounded border border-rule bg-surface p-5 text-sm text-muted">No routes are declared in this project.</p> : <div className="overflow-x-auto rounded border border-rule bg-surface"><table className="w-full text-left text-sm"><thead className="bg-sunk text-xs text-muted"><tr><th className="p-3">Path</th><th className="p-3">Route</th><th className="p-3">View</th><th className="p-3">Entry</th><th className="p-3">Access</th></tr></thead><tbody>{routes.map((route) => <tr key={`${route.name}:${route.path}`} className="border-t border-rule"><td className="p-3 font-mono">{route.path}</td><td className="p-3">{route.label ?? route.name}{route.tab ? <span className="ml-2 rounded bg-accent-soft px-1.5 py-0.5 text-[10px] text-accent">tab</span> : null}</td><td className="p-3"><button type="button" onClick={() => route.viewId && onSelect(route.viewId)} className="hover:text-accent">{route.viewName}</button></td><td className="p-3">{route.start ? "Start" : ""}</td><td className="p-3">{route.requiredCapability ?? "No route gate"}</td></tr>)}</tbody></table></div>}
  </div>;
}

export function GraphView({ envelope, onSelect }: { envelope: CompileEnvelope; onSelect: Select }) {
  const nodes = envelope.projectMap.nodes;
  const links = envelope.projectMap.links;
  const [kind, setKind] = useState("all");
  const kinds = [...new Set(nodes.map((node) => node.kind))];
  const visible = nodes.filter((node) => kind === "all" || node.kind === kind).slice(0, 24);
  const visibleIds = new Set(visible.map((node) => node.id));
  const incoming = new Map<string, number>();
  const outgoing = new Map<string, number>();
  for (const link of links) { incoming.set(link.to, (incoming.get(link.to) ?? 0) + 1); outgoing.set(link.from, (outgoing.get(link.from) ?? 0) + 1); }
  return <div className="flex flex-col gap-5">
    <header><h2 className="text-xl font-semibold">Project graph</h2><p className="text-sm text-muted">Declarations and typed references from the compiler model. Select a node to locate its source.</p></header>
    <select value={kind} onChange={(event) => setKind(event.target.value)} className="w-fit rounded border border-rule bg-surface px-3 py-2 text-sm"><option value="all">All kinds</option>{kinds.map((item) => <option key={item} value={item}>{item}</option>)}</select>
    {visible.length > 0 ? <div className="overflow-x-auto rounded border border-rule bg-surface p-3"><svg viewBox={`0 0 900 ${Math.ceil(visible.length / 3) * 105 + 20}`} className="min-w-[700px]" role="img" aria-label="Declaration dependency graph">
      <defs><marker id="graph-arrow" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0 0 L7 3.5 L0 7" fill="var(--color-muted)" /></marker></defs>
      {links.filter((link) => visibleIds.has(link.from) && visibleIds.has(link.to)).map((link, index) => {
        const from = visible.findIndex((node) => node.id === link.from);
        const to = visible.findIndex((node) => node.id === link.to);
        const x1 = 25 + (from % 3) * 300 + 230, y1 = 20 + Math.floor(from / 3) * 105 + 32;
        const x2 = 25 + (to % 3) * 300, y2 = 20 + Math.floor(to / 3) * 105 + 32;
        return <path key={`${link.from}:${link.to}:${index}`} d={`M ${x1} ${y1} C ${(x1 + x2) / 2} ${y1}, ${(x1 + x2) / 2} ${y2}, ${x2} ${y2}`} stroke="var(--color-muted)" strokeOpacity="0.45" fill="none" markerEnd="url(#graph-arrow)"><title>{link.kind}</title></path>;
      })}
      {visible.map((node, index) => <g key={node.id} onClick={() => onSelect(node.id)} className="cursor-pointer"><rect x={25 + (index % 3) * 300} y={20 + Math.floor(index / 3) * 105} width="230" height="65" rx="8" fill="var(--color-sunk)" stroke="var(--color-rule)" /><text x={38 + (index % 3) * 300} y={45 + Math.floor(index / 3) * 105} fill="var(--color-ink)" fontSize="14">{node.name.length > 26 ? `${node.name.slice(0, 23)}…` : node.name}</text><text x={38 + (index % 3) * 300} y={66 + Math.floor(index / 3) * 105} fill="var(--color-muted)" fontSize="10">{node.kind} · {incoming.get(node.id) ?? 0} in · {outgoing.get(node.id) ?? 0} out</text></g>)}
    </svg></div> : null}
    {nodes.length > visible.length ? <p className="text-xs text-muted">Showing {visible.length} of {nodes.length} declarations. Filter by kind to narrow the graph.</p> : null}
  </div>;
}
