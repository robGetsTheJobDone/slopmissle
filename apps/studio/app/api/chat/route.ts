/**
 * Chat: a thin controller over the edit operations phase 04 already proved.
 *
 * Last on purpose. By now it proposes typed operations that go through the
 * same CST engine and the same consequence tiering as a direct gesture, rather
 * than being a second architecture with its own idea of what an edit is.
 *
 * Two rules from the research this implements:
 *   - Re-ground on the MODEL, not the transcript. Multi-turn conversation loses
 *     39% accuracy, almost all of it premature commitment the model never
 *     recovers from, so each proposal is built from current state.
 *   - Every operation it can propose is also a direct control. Given both,
 *     people choose the instrument ~94% of the time.
 */
import { NextResponse } from "next/server";
import { buildWorkspaceModel, semanticEditKinds, type SemanticEditRequest } from "@slopmissle/dsl";
import { decompose, explainApp, studioAppModel } from "@slopmissle/explain";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** What the model is told it may do. Exactly the four gestures, no more. */
const gestureCatalogue = [
  { kind: "addField", use: "add a field to an entity", payload: "{ name, type }" },
  { kind: "setVisibilityPermission", use: "gate an operation behind a capability", payload: "{ property: \"requires\", value }" },
  { kind: "insertRenderNode", use: "add a button or text to a screen", payload: "{ source }" },
  { kind: "connectDeclarations", use: "add a consequence, such as refreshOn", payload: "{ property, value }" },
] as const;

interface Proposal {
  summary: string;
  assumptions: string[];
  operations: SemanticEditRequest[];
}

/**
 * The model is given current state, never a transcript. A declaration list and
 * the four gestures is the whole context it needs to name a target.
 */
function contextFor(source: string, project: string): string {
  const model = buildWorkspaceModel(source);
  const decomposition = decompose(model);
  const app = explainApp(project, model, decomposition);
  const studio = studioAppModel(project, app.name, app.flows, app.access, app.findings);

  const declarations = model.declarations
    .map((declaration) => `${declaration.kind} ${declaration.name} [${declaration.stableId}]`)
    .join("\n");
  const capabilities = model.declarations
    .filter((declaration) => declaration.kind === "capability")
    .map((declaration) => declaration.name);

  return [
    `Application: ${app.name}`,
    `Screens: ${studio.surfaces.map((surface) => surface.ref.name).join(", ") || "none"}`,
    `Capabilities that exist: ${capabilities.join(", ") || "none"}`,
    "",
    "Declarations, with the stable id an operation must target:",
    declarations,
    "",
    "Operations you may propose, and nothing else:",
    ...gestureCatalogue.map((gesture) => `  ${gesture.kind} - ${gesture.use}, payload ${gesture.payload}`),
  ].join("\n");
}

function isAllowed(kind: string): boolean {
  return gestureCatalogue.some((gesture) => gesture.kind === kind) && semanticEditKinds.includes(kind as never);
}

export async function POST(request: Request): Promise<NextResponse> {
  const body = (await request.json()) as { source?: string; prompt?: string; project?: string };
  if (typeof body.source !== "string" || typeof body.prompt !== "string") {
    return NextResponse.json({ error: "source and prompt are required" }, { status: 400 });
  }
  const key = process.env["OPENAI_API_KEY"];
  if (!key) {
    return NextResponse.json(
      { error: "Chat needs OPENAI_API_KEY in the environment. Every operation it would propose is also a direct control." },
      { status: 503 },
    );
  }

  const project = body.project ?? "untitled";
  const context = contextFor(body.source, project);

  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({
        model: process.env["OPENAI_MODEL"] ?? "gpt-4o-mini",
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "You propose typed edits to a Slopmissle application. Reply with JSON: "
              + '{"summary": string, "assumptions": string[], "operations": [{"kind", "targetStableId", "payload"}]}. '
              + "Target declarations only by the stable id given. Propose nothing outside the listed operations. "
              + "If the request cannot be met with them, return an empty operations array and say why in summary.",
          },
          { role: "user", content: `${context}\n\nRequest: ${body.prompt}` },
        ],
      }),
    });

    if (!response.ok) {
      const failure = await response.text();
      return NextResponse.json({ error: `The model refused: ${failure.slice(0, 200)}` }, { status: 502 });
    }

    const completion = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const raw = completion.choices?.[0]?.message?.content ?? "{}";
    const parsed = JSON.parse(raw) as Partial<Proposal>;

    // Anything outside the four gestures is dropped rather than attempted.
    const operations = (parsed.operations ?? [])
      .filter((operation) => isAllowed(String((operation as { kind?: unknown }).kind)))
      .map((operation, index) => ({
        operationId: `chat-${index}`,
        kind: operation.kind,
        targetStableId: operation.targetStableId,
        expectedSourceVersion: 0,
        payload: operation.payload ?? {},
      })) as SemanticEditRequest[];

    return NextResponse.json({
      summary: parsed.summary ?? "",
      assumptions: parsed.assumptions ?? [],
      operations,
      dropped: (parsed.operations ?? []).length - operations.length,
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : String(error) }, { status: 500 });
  }
}
