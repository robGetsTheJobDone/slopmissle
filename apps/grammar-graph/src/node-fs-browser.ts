/**
 * Browser stub for `node:fs`, aliased in by build.mjs.
 *
 * The studio bundles `@slopmissle/template-shadcn` so the preview can use the
 * real renderer template package instead of a local mirror. That module also
 * exposes a generator-only asset reader (`shadcnApplicationTemplateTarget`),
 * which is the single `node:fs` consumer and is never reached in the browser.
 */
export function readFileSync(path: unknown): never {
  throw new Error(`readFileSync is unavailable in the studio preview bundle (${String(path)}).`);
}

export default { readFileSync };
