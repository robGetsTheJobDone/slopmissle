import Link from "next/link";
import { notFound } from "next/navigation";
import { buildWorkspaceModel } from "@slopmissle/dsl";
import {
  decompose, explainContext, explainFlow, flowIr, sourceMapOf, studioAppModel,
} from "@slopmissle/explain";
import type { CompileEnvelope } from "@slopmissle/explain/envelope";
import { Editor } from "@/components/editor";
import { ProjectError, readProject } from "@/lib/workspace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** First paint compiles on the server, so the studio is never briefly empty. */
function compile(project: string, source: string): CompileEnvelope {
  try {
    const model = buildWorkspaceModel(source);
    if (model.diagnostics.length > 0) throw new Error(model.diagnostics[0]?.message ?? "invalid");
    const decomposition = decompose(model);
    const context = explainContext(model, decomposition);
    const flows = decomposition.flows.map((flow) =>
      explainFlow(flow, flowIr(flow, decomposition, model), decomposition, model, context),
    );
    const names: Record<string, string> = {};
    for (const declaration of model.declarations) names[declaration.stableId] = declaration.name;
    return {
      envelopeVersion: 1, revision: 0, status: "ok", diagnostics: [],
      explain: flows, studio: studioAppModel(project, model.app?.name ?? project, flows),
      sourceMap: sourceMapOf(model), names, stale: false,
    };
  } catch (error) {
    return {
      envelopeVersion: 1, revision: 0, status: "invalid",
      diagnostics: [{ code: "COMPILE_FAILED", message: error instanceof Error ? error.message : String(error) }],
      explain: [], studio: studioAppModel(project, project, []), sourceMap: {}, names: {}, stale: false,
    };
  }
}

export default async function ProjectPage({
  params, searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ origin?: string }>;
}) {
  const { slug } = await params;
  const { origin } = await searchParams;
  const readOnly = origin === "example";

  let source: string;
  try {
    source = await readProject(slug, readOnly ? "example" : "workspace");
  } catch (error) {
    if (error instanceof ProjectError) notFound();
    throw error;
  }

  return (
    <div className="flex h-screen flex-col">
      <header className="flex shrink-0 flex-wrap items-baseline justify-between gap-3 border-b border-rule px-5 py-3">
        <div className="flex items-baseline gap-3">
          <Link href="/" className="font-mono text-[11px] tracking-widest text-muted uppercase hover:text-ink">
            Slopmissle Studio
          </Link>
          <span className="font-medium">{slug}</span>
          {readOnly ? <span className="font-mono text-[10px] text-muted">example</span> : null}
        </div>
      </header>
      <Editor slug={slug} initialSource={source} initialEnvelope={compile(slug, source)} readOnly={readOnly} />
    </div>
  );
}
