import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { compile } from "@slopmissle/dsl";
import { lowerToUi, type UiIr, type UiSurface, type UiTheme } from "@slopmissle/ui";
import { emitShadcnPreviewStyles } from "@slopmissle/template-shadcn/project-styles";

function visit(value: unknown, visitor: (record: Record<string, unknown>) => void): void {
  if (Array.isArray(value)) { value.forEach((item) => visit(item, visitor)); return; }
  if (!value || typeof value !== "object") return;
  const record = value as Record<string, unknown>;
  visitor(record);
  Object.values(record).forEach((item) => visit(item, visitor));
}

function fallbackValue(role: string): string | number {
  if (role.includes("radius")) return 10;
  if (role.includes("spacing")) return 12;
  if (role.includes("typography")) return "Inter";
  if (role.includes("foreground")) return "#1f2937";
  if (role.includes("background") || role.includes("canvas")) return role.includes("control") || role.includes("accent") ? "#5b2ee5" : "#ffffff";
  return "#dfe3ea";
}

function themeFor(ui: UiIr, mode: string): { theme: UiTheme; fallbackRoles: string[] } {
  const authored = ui.themes[0];
  const roles = new Set<string>();
  ui.surfaces.forEach((surface) => visit(surface.nodes, (record) => {
    const presentation = record.presentation as { tokenRoles?: unknown } | undefined;
    if (Array.isArray(presentation?.tokenRoles)) presentation.tokenRoles.forEach((role) => { if (typeof role === "string") roles.add(role); });
  }));
  const existing = new Set(authored?.tokens.map((token) => token.role) ?? []);
  const fallbackRoles = [...roles].filter((role) => !existing.has(role));
  const theme: UiTheme = {
    id: authored?.id ?? `${ui.applicationId}.preview-theme`,
    name: authored?.name ?? "Preview theme",
    modes: authored?.modes.includes(mode) ? authored.modes : [...new Set([...(authored?.modes ?? []), mode])],
    tokens: [
      ...(authored?.tokens ?? []).map((token) => ({ ...token, values: token.values.some((value) => value.mode === mode) ? token.values : [...token.values, { mode, value: fallbackValue(token.role) }] })),
      ...fallbackRoles.map((role) => ({ id: `preview.${role}`, name: role, role, category: role.includes("spacing") ? "spacing" as const : role.includes("radius") ? "radius" as const : role.includes("typography") ? "typography" as const : "color" as const, values: [{ mode, value: fallbackValue(role) }] })),
    ],
  };
  return { theme, fallbackRoles };
}

function cssFor(ui: UiIr, theme: UiTheme, mode: string): string {
  const variables = theme.tokens.map((token) => {
    const raw = token.values.find((value) => value.mode === mode)?.value;
    const value = typeof raw === "number" && (token.category === "spacing" || token.category === "radius") ? `${raw}px` : String(raw ?? "");
    if (/[;{}<>]/.test(value)) throw new Error(`Unsafe design token ${token.role}`);
    return `--slopmissle-${token.role.replaceAll(".", "-")}:${value}`;
  }).join(";");
  return `:root{${variables}}\n${emitShadcnPreviewStyles(ui, ui.applicationName)}\n` +
    `[data-slopmissle-recipe="control"]{display:inline-flex;align-items:center;justify-content:center;border:0;border-radius:var(--slopmissle-control-radius,10px);padding:10px 14px;background:var(--slopmissle-control-background,#176b45);color:var(--slopmissle-control-foreground,#fff);font-weight:700;text-decoration:none;min-height:40px}` +
    `[data-slopmissle-recipe="control"][data-slopmissle-variant="secondary"]{border:1px solid var(--slopmissle-border-default,#dce5dc);background:var(--slopmissle-surface-card,#fff);color:var(--slopmissle-content-foreground,#17211b)}` +
    `form,[role="group"]{display:grid;gap:16px;padding:24px;border:1px solid var(--slopmissle-border-default,#dce5dc);border-radius:var(--slopmissle-component-radius,18px);background:var(--slopmissle-surface-card,#fff)}` +
    `label{display:grid;gap:6px;font-size:.86rem;font-weight:700;color:var(--slopmissle-content-muted,#637067)}` +
    `input,select{min-height:42px;padding:9px 12px;border:1px solid var(--slopmissle-border-default,#dce5dc);border-radius:var(--slopmissle-control-radius,10px);background:var(--slopmissle-surface-subtle,#f7f9f7);color:var(--slopmissle-content-foreground,#17211b)}` +
    `[data-slopmissle-recipe="collection"]{display:grid;gap:var(--slopmissle-collection-spacing,12px)}img{max-width:100%}`;
}

async function embedAssets(ui: UiIr, project: string, origin: "workspace" | "example"): Promise<void> {
  const root = resolve(process.cwd(), "..", "..", origin === "example" ? "examples" : "workspace", project);
  const tasks: Array<Promise<void>> = [];
  ui.surfaces.forEach((surface) => visit(surface.nodes, (record) => {
    if (record.kind !== "asset" || typeof record.source !== "string" || !record.source.startsWith("./")) return;
    const path = resolve(root, record.source);
    if (!path.startsWith(`${root}${sep}`)) return;
    tasks.push(readFile(path).then((bytes) => {
      const type = extname(path).toLowerCase() === ".svg" ? "image/svg+xml" : extname(path).toLowerCase() === ".png" ? "image/png" : extname(path).toLowerCase() === ".jpg" || extname(path).toLowerCase() === ".jpeg" ? "image/jpeg" : "application/octet-stream";
      record.source = `data:${type};base64,${bytes.toString("base64")}`;
    }).catch(() => undefined));
  }));
  await Promise.all(tasks);
}

export interface RealPreview { ui: UiIr; surface: UiSurface; theme: UiTheme; css: string; mode: string; fallbackRoles: string[]; surfaceName: string }

export async function realPreview(source: string, surfaceId: string, mode: string, project: string, origin: "workspace" | "example"): Promise<RealPreview> {
  const ui = lowerToUi(compile(source));
  const surface: UiSurface | undefined = ui.surfaces.find((candidate) => candidate.id === surfaceId);
  if (!surface) throw new Error("This view is not available in the compiled application.");
  await embedAssets(ui, project, origin);
  const { theme, fallbackRoles } = themeFor(ui, mode);
  return { ui, surface, theme, css: cssFor(ui, theme, mode), mode, fallbackRoles, surfaceName: surface.name };
}
