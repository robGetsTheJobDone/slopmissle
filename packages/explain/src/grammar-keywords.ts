/**
 * Keywords, read out of the grammar.
 *
 * Both previous editors hand-listed them, so `form`, `field`, `label`,
 * `placeholder` and `submit` rendered as unrecognised text while `entity` and
 * `identity` were coloured. A list maintained by hand drifts from the grammar
 * the moment the grammar changes; this cannot.
 */
import { readFileSync } from "node:fs";

export interface GrammarVocabulary {
  /** Every literal keyword the grammar accepts, longest first. */
  keywords: string[];
  /** Built-in type names, which read differently from keywords. */
  types: string[];
}

/** Types are keywords too, but colouring them alike loses a real distinction. */
const typeNames = new Set([
  "string", "integer", "decimal", "boolean", "date", "timestamp", "duration",
  "json", "uuid", "email", "url", "page", "list", "optional", "reference",
  "union", "object", "enum", "map", "set", "bytes",
]);

export function grammarVocabulary(grammarPath: string): GrammarVocabulary {
  const source = readFileSync(grammarPath, "utf8");
  const found = new Set<string>();

  // Langium writes literal keywords as single-quoted strings in parser rules.
  for (const match of source.matchAll(/'([A-Za-z][A-Za-z0-9_]*)'/g)) {
    const word = match[1];
    if (word) found.add(word);
  }

  const keywords = [...found].filter((word) => !typeNames.has(word));
  const types = [...found].filter((word) => typeNames.has(word));

  // Longest first, so a Monarch rule matches `shellLayout` before `layout`.
  const byLength = (a: string, b: string) => b.length - a.length || a.localeCompare(b);
  return { keywords: keywords.sort(byLength), types: types.sort(byLength) };
}
