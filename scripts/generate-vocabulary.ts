/**
 * Emit the studio's syntax vocabulary from the grammar.
 *
 *   pnpm vocabulary:generate
 *
 * Checked in so the editor needs no filesystem access, and pinned by a test so
 * it cannot drift from the grammar.
 */
import { writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { grammarVocabulary } from "@slopmissle/explain";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const vocabulary = grammarVocabulary(join(root, "packages/dsl/src/slopmissle.langium"));

const body = `/**
 * Generated from packages/dsl/src/slopmissle.langium. Do not edit.
 * Regenerate with \`pnpm vocabulary:generate\`.
 */
export const slopKeywords = ${JSON.stringify(vocabulary.keywords, null, 2)} as const;

export const slopTypes = ${JSON.stringify(vocabulary.types, null, 2)} as const;
`;

await writeFile(join(root, "apps/studio/lib/vocabulary.generated.ts"), body);
console.log(`vocabulary: ${vocabulary.keywords.length} keywords, ${vocabulary.types.length} types`);
