/**
 * Data access. The studio renders generated JSON and never touches the
 * compiler, so Explain IR is a real boundary rather than an internal detail.
 * Regenerate with `pnpm explain:generate` from the repo root.
 */
import type { ExplainFlow } from "@slopmissle/explain/ir";
import type { StudioAppModel } from "@slopmissle/explain/studio";
import index from "@/data/index.json";

export interface ExplainedApp {
  slug: string;
  name: string;
  flows: ExplainFlow[];
  names: Record<string, string>;
  studio: StudioAppModel;
}

export interface AppSummary {
  slug: string;
  name: string;
  flows: number;
  errors: number;
  counts: StudioAppModel["counts"];
}

export function listApps(): AppSummary[] {
  return index as AppSummary[];
}

export async function explainApp(slug: string): Promise<ExplainedApp> {
  const data = (await import(`@/data/${slug}.json`)) as { default: ExplainedApp };
  return data.default;
}
