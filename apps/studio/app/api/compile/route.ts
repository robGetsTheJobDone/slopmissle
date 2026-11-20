/**
 * Compile a `.slop` source into the envelope the studio renders.
 *
 * Node runtime, server only: the compiler is never bundled for the browser.
 * The workspace packages use NodeNext `.js` specifiers that point at `.ts`
 * sources, which webpack resolves through `extensionAlias` in next.config.
 */
import { NextResponse } from "next/server";
import { buildWorkspaceModel } from "@slopmissle/dsl";
import { decompose, explainApp, screensOf, sourceMapOf, studioAppModel } from "@slopmissle/explain";
import type { CompileDiagnostic, CompileEnvelope } from "@slopmissle/explain/envelope";
import { projectMapOf } from "@/lib/project-map";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Last good result per project, so an invalid edit shows stale rather than blank. */
const lastGood = new Map<string, CompileEnvelope>();

export async function POST(request: Request): Promise<NextResponse> {
  const body = (await request.json()) as { project?: string; source?: string; revision?: number };
  if (typeof body.source !== "string") {
    return NextResponse.json({ error: "source must be a string" }, { status: 400 });
  }
  const project = typeof body.project === "string" ? body.project : "untitled";
  const revision = Number.isSafeInteger(body.revision) ? Number(body.revision) : 0;

  const diagnostics: CompileDiagnostic[] = [];
  try {
    const model = buildWorkspaceModel(body.source);
    for (const diagnostic of model.diagnostics) {
      diagnostics.push({
        code: diagnostic.code,
        message: diagnostic.message,
        ...(diagnostic.line === undefined ? {} : { line: diagnostic.line }),
        ...(diagnostic.column === undefined ? {} : { column: diagnostic.column }),
        ...(diagnostic.fix === undefined ? {} : { fix: diagnostic.fix }),
      });
    }
    if (diagnostics.length > 0) throw new Error("source does not compile");

    const decomposition = decompose(model);
    // One lowering: access resolves once and every consumer reads it.
    const app = explainApp(project, model, decomposition);

    const envelope: CompileEnvelope = {
      envelopeVersion: 1,
      revision,
      status: "ok",
      diagnostics: [],
      explain: app.flows,
      studio: studioAppModel(project, app.name, app.flows, app.access, app.findings),
      sourceMap: sourceMapOf(model),
      screens: screensOf(model),
      projectMap: projectMapOf(model),
      names: app.names,
      stale: false,
    };
    lastGood.set(project, envelope);
    return NextResponse.json(envelope);
  } catch (error) {
    if (diagnostics.length === 0) {
      diagnostics.push({
        code: "COMPILE_FAILED",
        message: error instanceof Error ? error.message : String(error),
      });
    }
    // Hold the last good result, but say so, or a person reads a view
    // describing source they have already replaced.
    const previous = lastGood.get(project);
    return NextResponse.json({
      envelopeVersion: 1,
      revision,
      status: "invalid",
      diagnostics,
      explain: previous?.explain ?? [],
      studio: previous?.studio ?? studioAppModel(project, project, []),
      sourceMap: previous?.sourceMap ?? {},
      screens: previous?.screens ?? {},
      projectMap: previous?.projectMap ?? { routes: [], nodes: [], links: [] },
      names: previous?.names ?? {},
      stale: previous !== undefined,
    } satisfies CompileEnvelope);
  }
}
