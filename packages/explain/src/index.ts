/**
 * Explain: compiler truth translated into concepts a person can inspect.
 *
 *   Source DSL -> Compiler IR -> EXPLAIN IR -> projection -> renderer
 *
 * Everything here is pure and DOM-free, so a studio, a CLI or an agent can all
 * consume it. `explain-ir` holds facts and relationships and contains no
 * human-facing sentence; `explain-copy` is one English projection of it.
 */
export * from "./ontology.js";
export * from "./labels.js";
export * from "./flow-model.js";
export * from "./flow-ir.js";
export * from "./explain-ir.js";
export * from "./explain-copy.js";
export * from "./studio-model.js";
export * from "./source-map.js";
export * from "./envelope.js";
export * from "./access.js";
export * from "./explain-app.js";
export * from "./screens.js";
export * from "./grammar-keywords.js";
