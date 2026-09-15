/** Run one behavior against a real in-memory database. */
import { NextResponse } from "next/server";
import { buildWorkspaceModel } from "@slopmissle/dsl";
import { decompose, explainApp, studioAppModel } from "@slopmissle/explain";
import { runBehavior } from "@/lib/run";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<NextResponse> {
  const body = (await request.json()) as { source?: string; behavior?: string; project?: string };
  if (typeof body.source !== "string" || typeof body.behavior !== "string") {
    return NextResponse.json({ error: "source and behavior are required" }, { status: 400 });
  }
  try {
    const model = buildWorkspaceModel(body.source);
    const decomposition = decompose(model);
    const app = explainApp(body.project ?? "untitled", model, decomposition);
    const studio = studioAppModel(body.project ?? "untitled", app.name, app.flows, app.access, app.findings);
    const behavior = studio.behaviors.find((candidate) => candidate.ref.stableId === body.behavior);
    if (!behavior) return NextResponse.json({ error: "No behavior with that id." }, { status: 404 });
    return NextResponse.json(runBehavior(body.source, app, behavior));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : String(error) }, { status: 400 });
  }
}
