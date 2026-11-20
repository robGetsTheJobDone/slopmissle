import { NextResponse } from "next/server";
import { buildWorkspaceModel } from "@slopmissle/dsl";
import { starterSource } from "@/lib/starter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<NextResponse> {
  const body = (await request.json()) as { prompt?: string };
  if (typeof body.prompt !== "string" || !body.prompt.trim()) return NextResponse.json({ error: "Describe the app you want to create." }, { status: 400 });
  const key = process.env["OPENAI_API_KEY"];
  if (!key) return NextResponse.json({ error: "AI creation needs OPENAI_API_KEY in the Studio environment." }, { status: 503 });
  try {
    let feedback = "";
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const response = await fetch("https://api.openai.com/v1/responses", {
        method: "POST",
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
        body: JSON.stringify({
          model: process.env["OPENAI_MODEL"] ?? "gpt-4o-mini",
          store: false,
          instructions: "Write one complete, syntactically valid Slopmissle .slop application. Output only source code, with no markdown. Use the supplied starter as the syntax reference. Keep the application small and coherent. Do not invent grammar features absent from the example.",
          input: `Request: ${body.prompt}\n\nSyntax reference:\n${starterSource}${feedback}`,
        }),
      });
      if (!response.ok) return NextResponse.json({ error: "The AI service could not generate a draft." }, { status: 502 });
      const result = (await response.json()) as { output?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }> };
      const source = result.output?.flatMap((item) => item.content ?? []).filter((item) => item.type === "output_text").map((item) => item.text ?? "").join("\n").trim() ?? "";
      const model = buildWorkspaceModel(source);
      if (source && model.diagnostics.length === 0 && model.app) return NextResponse.json({ source, name: model.app.name });
      feedback = `\n\nThe previous draft had compiler diagnostics. Repair these while preserving the request:\n${model.diagnostics.slice(0, 5).map((diagnostic) => diagnostic.message).join("\n")}`;
    }
    return NextResponse.json({ error: "AI could not produce a valid .slop draft for that request. Try a narrower description." }, { status: 422 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : String(error) }, { status: 500 });
  }
}
