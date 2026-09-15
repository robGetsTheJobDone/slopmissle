/**
 * Minimal `.slop` highlighting for CodeMirror.
 *
 * Deliberately a stream tokenizer rather than a Lezer grammar: the compiler is
 * the authority on whether source is valid, and it already returns diagnostics.
 * This only needs to make the file readable while you type.
 */
import { StreamLanguage } from "@codemirror/language";

const declarationKeywords = new Set([
  "app", "type", "trait", "entity", "relation", "invariant", "persistence", "migration",
  "query", "mutation", "action", "event", "subscription", "effect", "workflow", "schedule",
  "job", "outbox", "process", "saga", "transaction", "function", "integration", "webhook",
  "view", "component", "layout", "shellLayout", "navigation", "localState", "derivedState",
  "serverState", "sessionState", "capability", "role", "policy", "permission", "authorization",
  "authentication", "identity", "audit", "consent", "designToken", "designAsset", "designSystem",
  "asset", "target", "deployment", "configuration", "feature", "searchIndex", "vectorIndex",
  "blobStore", "keyValueStore", "queryCache", "rateLimit", "idempotencyPolicy", "test", "spec",
]);

const structureKeywords = new Set([
  "requires", "from", "where", "order", "by", "limit", "offset", "select", "stores", "on",
  "check", "message", "emit", "create", "update", "delete", "let", "return", "assert",
  "dispatch", "repeat", "in", "when", "data", "title", "text", "button", "stack", "grid",
  "vertical", "horizontal", "gap", "padding", "style", "emphasis", "invokes", "refreshOn",
  "grants", "authorizes", "principal", "claim", "role", "region", "place", "route", "at",
  "start", "consistency", "dialect", "persistence", "required", "optional", "ascending",
  "descending", "light", "dark", "category", "environment",
]);

const types = new Set(["string", "integer", "boolean", "decimal", "date", "timestamp", "page", "list", "object", "reference", "union"]);

export const slopLanguage = StreamLanguage.define<{ afterDeclaration: boolean }>({
  name: "slop",
  startState: () => ({ afterDeclaration: false }),
  token(stream, state) {
    if (stream.eatSpace()) return null;
    if (stream.match("//")) { stream.skipToEnd(); return "comment"; }
    if (stream.match(/^"(?:[^"\\]|\\.)*"?/)) return "string";
    if (stream.match(/^\d+(\.\d+)?/)) return "number";

    const word = stream.match(/^[A-Za-z_][\w]*/);
    if (word && word !== true) {
      const value = word[0] ?? "";
      if (declarationKeywords.has(value)) { state.afterDeclaration = true; return "keyword"; }
      if (state.afterDeclaration && /^[A-Z]/.test(value)) { state.afterDeclaration = false; return "typeName"; }
      state.afterDeclaration = false;
      if (types.has(value)) return "typeName";
      if (structureKeywords.has(value)) return "controlKeyword";
      if (/^[A-Z]/.test(value)) return "variableName.special";
      return "variableName";
    }
    stream.next();
    return null;
  },
});
